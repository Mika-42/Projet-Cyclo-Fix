// CF-25 et CF-26 : changement et récupération du mot de passe de bout en bout.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const {setTimeout: sleep} = require('node:timers/promises')
const request = require('supertest')
const {newEmail, cookie, post, startServer} = require('./aide')

const skip = !process.env.DATABASE_URL_TEST && 'DATABASE_URL_TEST absente'
const confirmation = 'Si un compte existe avec cet email, un code a été créé. Appelez-nous au 03 84 00 00 00.'

test('Changement, récupération, comptoir et limites', {skip}, async t => {
  const key = process.env.COUNTER_KEY = crypto.randomBytes(32).toString('hex')
  for (const name of ['CSRF_SECRET', 'RESET_CODE_KEY'])
    process.env[name] = crypto.randomBytes(32).toString('base64')
  // Seuils larges et fenêtre courte ; les limites elles-mêmes sont testées à la fin
  const windowMs = 3000
  Object.assign(process.env, {RATE_LIMIT_WINDOW_MS: '900000', RATE_LIMIT_LOGIN: '100',
    RATE_LIMIT_FORGOT: '100', RATE_LIMIT_RESET: '100', RATE_LIMIT_COUNTER: '100'})
  const app = require('../src/app')
  const {pool} = require('../src/db')
  const codes = require('../src/services/codes')
  const argon = require('argon2')
  const emails = []
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE email=ANY($1)', [emails])
    await pool.end()
  })
  await require('../src/db/migrate')()

  const client = () => request.agent(app)
  const first = 'Depart123456', second = 'Suivant123456'
  async function register() {
    const email = newEmail(), agent = client()
    emails.push(email)
    const response = await post(agent, '/register', {firstName: 'A', lastName: 'B', email, password: first, confirmPassword: first})
    assert.equal(response.status, 303)
    return {email, agent, sid: cookie(response, 'sid').split(';')[0]}
  }
  const login = (email, password) => post(client(), '/login', {email, password})
  const counter = (email, header = key) =>
    request(app).post('/api/counter/reset-code').set('X-Counter-Key', header).send({email})
  const reset = (email, code, password = second, confirmPassword = password) =>
    post(client(), '/reset-password', {email, code, newPassword: password, confirmPassword})
  const state = async email => (await pool.query(
    `SELECT u.password_hash, c.attempts, c.expires_at,
      (SELECT count(*)::int FROM sessions s WHERE s.user_id=u.id) sessions
     FROM users u LEFT JOIN password_reset_codes c ON c.user_id=u.id WHERE email=$1`, [email])).rows[0]
  const wrong = code => String((Number(code) + 1) % 1000000).padStart(6, '0')

  await t.test('changement : refus sans effet, puis session courante seule conservée', async () => {
    const {email, agent} = await register()
    const other = cookie(await login(email, first), 'sid').split(';')[0]
    const before = await state(email)
    const change = {currentPassword: first, newPassword: second, confirmPassword: second}
    for (const bad of [{currentPassword: 'faux'}, {newPassword: 'court1', confirmPassword: 'court1'}, {confirmPassword: first}]) {
      assert.equal((await post(agent, '/change-password', {...change, ...bad})).status, 400)
      assert.deepEqual(await state(email), before)
    }
    const expiry = async () => (await pool.query(
      'SELECT max(expires_at) e FROM sessions s JOIN users u ON u.id=s.user_id WHERE email=$1', [email])).rows[0].e
    const response = await post(agent, '/change-password', change)
    assert.equal(response.headers.location, '/account?info=password-changed')
    await agent.get(response.headers.location).expect(200).expect(/Mot de passe modifié\./)
    await request(app).get('/account').set('Cookie', other).expect(302)
    assert.equal((await state(email)).sessions, 1)
    assert.ok(await expiry() <= new Date(Date.now() + 7200000))
    assert.equal((await login(email, first)).status, 401)
  })

  await t.test('demande : même réponse pour une adresse connue ou inconnue', async () => {
    const {email} = await register()
    for (const address of [email, newEmail()]) {
      const agent = client()
      const response = await post(agent, '/forgot-password', {email: address})
      assert.equal(response.status, 303)
      assert.equal(response.headers.location, '/forgot-password?info=code-requested')
      const page = await agent.get(response.headers.location)
      assert.ok(page.text.includes(confirmation))
      assert.ok(!page.text.includes(address))
    }
  })

  await t.test('comptoir : 401, 400, 404, puis lecture sans consommation', async t => {
    const {email} = await register()
    await request(app).post('/api/counter/reset-code').send({email}).expect(401)
    await counter(email, 'fausse').expect(401)
    await counter('invalide').expect(400)
    await counter(email).expect(404)
    t.mock.method(crypto, 'randomInt', () => 123) // zéros en tête
    await post(client(), '/forgot-password', {email})
    const a = await counter(email).expect(200).expect('Cache-Control', 'no-store')
    const b = await counter(email).expect(200)
    assert.equal(a.body.code, '000123')
    assert.deepEqual(a.body, b.body)
    assert.equal(a.body.expiresAt, new Date(a.body.expiresAt).toISOString())
    assert.ok(Date.parse(a.body.expiresAt) - Date.now() <= 15 * 60000)
    assert.equal((await reset(email, '000123')).status, 303)
    await counter(email).expect(404)
  })

  await t.test('refus uniformes, sans effet et sans secret réaffiché', async () => {
    const {email} = await register()
    await codes.requestCode(email)
    const {body: {code}} = await counter(email)
    const before = await state(email)
    for (const [address, value] of [[email, wrong(code)], [newEmail(), code], [email, '123'], [email, '12345a']]) {
      const response = await reset(address, value)
      assert.equal(response.status, 400)
      assert.ok(response.text.includes('Code invalide ou expiré.'))
      assert.ok(!response.text.includes(second))
      assert.ok(!response.text.includes(`value="${value}"`))
    }
    assert.equal((await reset(email, code, 'sanschiffre!')).status, 400)
    assert.equal((await reset(email, code, second, first)).status, 400)
    const after = await state(email)
    assert.equal(after.password_hash, before.password_hash)
    assert.equal(after.sessions, before.sessions)
    assert.equal(after.attempts, 1) // seul le code bien formé mais faux est compté
    assert.equal(+after.expires_at, +before.expires_at) // un essai ne prolonge rien

    await pool.query('UPDATE password_reset_codes c SET expires_at=now() FROM users u WHERE u.id=c.user_id AND email=$1', [email])
    assert.equal((await reset(email, code)).status, 400) // expiré
    await counter(email).expect(404)
  })

  await t.test('cinq erreurs parallèles et compteur conservé après redémarrage', async () => {
    const {email} = await register()
    await codes.requestCode(email)
    const {body: {code}} = await counter(email)
    for (let i = 0; i < 2; i++) await reset(email, wrong(code))
    const server = await startServer(process.env)
    try {
      const response = await fetch(server.base + '/api/counter/reset-code', {method: 'POST',
        headers: {'X-Counter-Key': key, 'content-type': 'application/json'}, body: JSON.stringify({email})})
      assert.equal(response.status, 200)
      assert.equal((await state(email)).attempts, 2)
    } finally {
      await server.stop()
    }
    await Promise.all([1, 2, 3].map(() => reset(email, wrong(code))))
    assert.equal((await state(email)).attempts, 5)
    assert.equal((await reset(email, code)).status, 400)
    await counter(email).expect(404)
    await codes.requestCode(email)
    assert.equal((await state(email)).attempts, 0)
  })

  await t.test('succès : toutes les sessions fermées, aucune connexion automatique', async () => {
    const {email, sid} = await register()
    await codes.requestCode(email)
    const {body: {code}} = await counter(email)
    const response = await reset(email, code)
    assert.equal(response.status, 303)
    assert.equal(response.headers.location, '/login?info=password-reset')
    assert.equal(cookie(response, 'sid'), undefined)
    await request(app).get(response.headers.location).expect(/Mot de passe changé, connectez-vous\./)
    await request(app).get('/account').set('Cookie', sid).expect(302)
    assert.equal((await state(email)).sessions, 0)
    assert.equal((await reset(email, code)).status, 400)
    assert.equal((await login(email, first)).status, 401)
    assert.equal((await login(email, second)).status, 303)
  })

  await t.test('connexion concurrente : l’ancienne empreinte n’ouvre pas de session', async t => {
    const {email} = await register()
    const newHash = await argon.hash(second, {type: argon.argon2id})
    const sessions = (await state(email)).sessions
    const verify = argon.verify
    // Le mot de passe change entre la vérification et la création de la session
    t.mock.method(argon, 'verify', async (...args) => {
      const ok = await verify(...args)
      await pool.query('UPDATE users SET password_hash=$2 WHERE email=$1', [email, newHash])
      return ok
    })
    const response = await login(email, first)
    assert.equal(response.status, 401)
    assert.equal(cookie(response, 'sid'), undefined)
    assert.equal((await state(email)).sessions, sessions)
  })

  await t.test('limite de demandes : 429 sans effet, puis retour à la normale', async () => {
    const {email} = await register()
    const server = await startServer({...process.env, RATE_LIMIT_FORGOT: '2', RATE_LIMIT_RESET: '2',
      RATE_LIMIT_WINDOW_MS: String(windowMs)})
    try {
      const page = await fetch(server.base + '/forgot-password')
      const browser = page.headers.get('set-cookie').split(';')[0]
      const _csrf = (await page.text()).match(/name="_csrf" value="([^"]+)"/)[1]
      const send = (path, data) => fetch(server.base + path, {method: 'POST', redirect: 'manual',
        headers: {cookie: browser}, body: new URLSearchParams({_csrf, ...data})})
      const ask = address => send('/forgot-password', {email: address})
      for (let i = 0; i < 2; i++) assert.equal((await ask(newEmail())).status, 303)
      const limited = []
      for (const address of [email, newEmail()]) {
        const response = await ask(address)
        assert.equal(response.status, 429)
        limited.push(await response.text())
      }
      assert.equal(limited[0], limited[1])
      assert.equal((await state(email)).attempts, null) // aucun code créé
      const data = {email, code: '000000', newPassword: second, confirmPassword: second}
      for (let i = 0; i < 2; i++) assert.equal((await send('/reset-password', data)).status, 400)
      assert.equal((await send('/reset-password', data)).status, 429)
      await sleep(windowMs + 200)
      assert.equal((await ask(email)).status, 303)
      assert.equal((await state(email)).attempts, 0)
    } finally {
      await server.stop()
    }
  })
})
