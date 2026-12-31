const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const request = require('supertest')

const skip = !process.env.DATABASE_URL_TEST && 'DATABASE_URL_TEST absente'

test('Cookies, CSRF, concurrence, transaction et limites', {skip}, async t => {
  process.env.RESET_CODE_KEY = crypto.randomBytes(32).toString('base64')
  process.env.RATE_LIMIT_LOGIN = '3'
  process.env.RATE_LIMIT_FORGOT = '5'
  process.env.RATE_LIMIT_RESET = '30'
  const app = require('../src/app')
  const {pool} = require('../src/db')
  const codes = require('../src/services/codes')
  const email = crypto.randomUUID() + '@example.test'
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE email=$1', [email])
    await pool.end()
  })
  await require('../src/db/migrate')()

  const csrf = async (agent, path) => (await agent.get(path)).text.match(/name="_csrf" value="([^"]+)"/)[1]
  const post = async (agent, path, data) => {
    const _csrf = await csrf(agent, path) // avant agent.post, qui fige les cookies
    return agent.post(path).type('form').send({...data, _csrf})
  }
  const password = 'Depart123456', next = 'Suivant123456'
  const account = {email, firstName: 'Zoé', lastName: 'Test', password, confirmPassword: password}

  const a = request.agent(app), b = request.agent(app)
  const both = await Promise.all([post(a, '/register', account), post(b, '/register', account)])
  assert.deepEqual(both.map(r => r.status).sort(), [303, 409])

  // Jeton d'un autre navigateur : refusé
  const other = await csrf(request.agent(app), '/forgot-password')
  await a.get('/forgot-password')
  await a.post('/forgot-password').type('form').send({email, _csrf: other}).expect(403)

  // Cookie inconnu : effacé, et le formulaire reste utilisable
  const stale = await request(app).get('/login').set('Cookie', 'sid=' + '0'.repeat(64)).expect(200)
  assert.ok(stale.headers['set-cookie'].some(c => c.startsWith('sid=;')))

  const c = request.agent(app)
  await post(c, '/forgot-password', {email})
  const {rows: [row]} = await pool.query(
    'SELECT c.* FROM password_reset_codes c JOIN users u ON u.id=user_id WHERE email=$1', [email])
  const reset = {email, code: codes.decrypt(row), newPassword: next, confirmPassword: next}

  // Panne pendant la transaction : rien ne change
  const connect = pool.connect
  const mock = t.mock.method(pool, 'connect', async () => {
    const client = await connect()
    const query = client.query, release = client.release
    client.query = (text, values) => String(text).startsWith('DELETE FROM sessions')
      ? Promise.reject(new Error('panne simulée')) : query.call(client, text, values)
    client.release = error => {
      client.query = query
      client.release = release
      release.call(client, error)
    }
    return client
  })
  t.mock.method(console, 'error', () => {})
  assert.equal((await post(c, '/reset-password', reset)).status, 500)
  mock.mock.restore()
  assert.equal((await pool.query('SELECT 1 FROM password_reset_codes WHERE user_id=$1', [row.user_id])).rowCount, 1)

  // Deux réinitialisations simultanées : une seule réussit
  const d = request.agent(app)
  const race = await Promise.all([post(c, '/reset-password', reset), post(d, '/reset-password', reset)])
  assert.deepEqual(race.map(r => r.status).sort(), [303, 400])
  assert.equal(race.find(r => r.status === 303).headers.location, '/login?info=password-reset')

  // Limite de connexion : même réponse pour toute adresse
  const e = request.agent(app)
  for (let i = 0; i < 3; i++)
    assert.equal((await post(e, '/login', {email, password})).status, 401)
  for (const address of [email, 'inconnu@example.test']) {
    const limited = await post(e, '/login', {email: address, password: next})
    assert.equal(limited.status, 429)
    assert.match(limited.text, /Trop de tentatives/)
  }
})
