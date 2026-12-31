// CF-18 : inscription, connexion, session et déconnexion, sur l’application et PostgreSQL réels.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const request = require('supertest')
const argon = require('argon2')
const {csrfIn, newEmail, cookie, post, startServer} = require('./aide')

const skip = !process.env.DATABASE_URL_TEST && 'DATABASE_URL_TEST absente'

test('Inscription, connexion, session et déconnexion', {skip}, async t => {
  for (const name of ['COUNTER_KEY', 'CSRF_SECRET', 'RESET_CODE_KEY'])
    process.env[name] = crypto.randomBytes(32).toString('base64')
  process.env.RATE_LIMIT_LOGIN = '100'
  const app = require('../src/app')
  const {pool} = require('../src/db')
  const emails = []
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE email=ANY($1)', [emails])
    await pool.end()
  })
  await require('../src/db/migrate')()

  const client = () => request.agent(app)
  const password = 'Depart123456'
  function account() {
    const email = newEmail()
    emails.push(email)
    return {firstName: 'Zoé', lastName: 'Martin', email, password, confirmPassword: password}
  }
  const count = async email => (await pool.query(
    'SELECT count(DISTINCT u.id)::int users, count(s.*)::int sessions FROM users u LEFT JOIN sessions s ON s.user_id=u.id WHERE email=$1',
    [email])).rows[0]

  await t.test('accueil et formulaires', async () => {
    await request(app).get('/').expect(200)
    for (const url of ['/register', '/login']) {
      const page = await request(app).get(url).expect(200)
      assert.ok(csrfIn(page.text))
    }
  })

  await t.test('saisie refusée : 400, rien en base, secrets non réaffichés', async () => {
    const base = account()
    const cases = [
      {firstName: ''},
      {password: 'Court1', confirmPassword: 'Court1'},
      {password: 'SansChiffreIci', confirmPassword: 'SansChiffreIci'},
      {confirmPassword: 'Different123456'}
    ]
    for (const change of cases) {
      const data = {...base, ...change}
      const response = await post(client(), '/register', data)
      assert.equal(response.status, 400)
      assert.ok(response.text.includes(`value="${base.email}"`))
      assert.ok(response.text.includes('value="Martin"'))
      assert.ok(!response.text.includes(data.password))
      assert.equal(cookie(response, 'sid'), undefined)
      assert.deepEqual(await count(base.email), {users: 0, sessions: 0})
    }
  })

  const data = account()
  await t.test('inscription valide puis doublon, même avec une autre casse', async () => {
    const agent = client()
    const response = await post(agent, '/register', data)
    assert.equal(response.status, 303)
    assert.equal(response.headers.location, '/account')
    assert.match(cookie(response, 'sid'), /Max-Age=7200;.*Path=\/;.*HttpOnly;.*SameSite=Lax/)
    const {rows: [row]} = await pool.query('SELECT * FROM users WHERE email=$1', [data.email])
    assert.equal(row.first_name, 'Zoé')
    assert.match(row.password_hash, /^\$argon2id\$/)
    const page = await agent.get('/account').expect(200)
    for (const text of ['Zoé', 'Martin', data.email, row.created_at.toLocaleDateString('fr-FR')])
      assert.ok(page.text.includes(text), text)
    assert.ok(!page.text.includes(password) && !page.text.includes(row.password_hash))
    const again = await post(client(), '/register', {...data, email: '  ' + data.email.toUpperCase() + ' '})
    assert.equal(again.status, 409)
    assert.ok(again.text.includes('Un compte existe déjà avec cet email.'))
    assert.equal((await count(data.email)).users, 1)
  })

  await t.test('adresse inconnue et mauvais mot de passe : indiscernables', async t => {
    const verify = t.mock.method(argon, 'verify')
    const pages = []
    for (const email of [data.email, newEmail()]) {
      const response = await post(client(), '/login', {email, password: 'Mauvais123456'})
      assert.equal(response.status, 401)
      assert.equal(cookie(response, 'sid'), undefined)
      assert.ok(response.text.includes('Email ou mot de passe incorrect.'))
      pages.push(response.text.replace(email, '').replace(csrfIn(response.text), ''))
    }
    assert.equal(pages[0], pages[1])
    // L’adresse inconnue déclenche aussi une vérification Argon2id (empreinte fictive)
    assert.equal(verify.mock.callCount(), 2)
    assert.match(verify.mock.calls[1].arguments[0], /^\$argon2id\$v=19\$m=65536,t=3,p=4\$/)
  })

  await t.test('retour vers la page demandée, destination externe ignorée', async () => {
    const agent = client()
    const redirect = await agent.get('/change-password').expect(302)
    assert.equal(redirect.headers.location, '/login?returnTo=%2Fchange-password')
    const login = await post(agent, '/login', {email: data.email.toUpperCase(), password, returnTo: '/change-password'}, redirect.headers.location)
    assert.equal(login.headers.location, '/change-password')
    for (const returnTo of ['https://example.org', '//example.org', '/\\example.org', '/account/../x']) {
      const response = await post(client(), '/login', {email: data.email, password, returnTo})
      assert.equal(response.headers.location, '/account')
    }
  })

  await t.test('expiration, redémarrage et déconnexion', async () => {
    const a = client(), b = client()
    const login = await post(a, '/login', {email: data.email, password})
    const copied = cookie(login, 'sid').split(';')[0]
    const second = await post(b, '/login', {email: data.email, password})
    const other = cookie(second, 'sid').split(';')[0]
    assert.notEqual(copied, other)

    const account = (server, sid) => fetch(server.base + '/account', {headers: {cookie: sid}, redirect: 'manual'})
    for (let start = 0; start < 2; start++) { // deux processus successifs, même base
      const server = await startServer(process.env)
      try {
        assert.equal((await account(server, copied)).status, 200)
      } finally {
        await server.stop()
      }
    }

    // GET ne déconnecte pas ; POST sans jeton : 403 sans effet
    await a.get('/logout').expect(404)
    await a.post('/logout').type('form').send({}).expect(403)
    await a.get('/account').expect(200)

    const logout = await post(a, '/logout', {}, '/account')
    assert.equal(logout.status, 303)
    assert.equal(logout.headers.location, '/login?info=logout')
    assert.ok(cookie(logout, 'sid').startsWith('sid=;'))
    await a.get(logout.headers.location).expect(200).expect(/Vous êtes déconnecté/)
    await request(app).get('/account').set('Cookie', copied).expect(302)
    await b.get('/account').expect(200)

    await pool.query("UPDATE sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
      [crypto.createHash('sha256').update(other.slice(4)).digest('hex')])
    await request(app).get('/account').set('Cookie', other).expect(302)
  })
})
