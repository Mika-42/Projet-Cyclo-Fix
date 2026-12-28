const test = require('node:test')
const assert = require('node:assert/strict')
const {randomUUID,createHash} = require('node:crypto')
const request = require('supertest')
test('Inscription concurrente, connexion, CSRF, expiration et déconnexion', {skip:!process.env.DATABASE_URL_TEST},async t => {
  process.env.DATABASE_URL = require('../src/config').testDatabase()
  process.env.NODE_ENV = 'test'
  const {pool} = require('../src/db')
  const app = require('../src/app')
  const email = randomUUID()+'@example.test'
  const password = 'Test 123456'
  const input = {email,firstName:'Matis',lastName:'Démo',password,confirmPassword:password}
  await require('../src/db/migrate')()
  t.after(async () => {await pool.query('DELETE FROM users WHERE email=$1',[email]);await pool.end()})
  const a = request.agent(app), b = request.agent(app)
  const csrf = async (agent,path) => (await agent.get(path).expect(200)).text.match(/name="_csrf" value="([^"]+)"/)[1]
  const send = async (agent,path,data,source=path) => {
    const _csrf = await csrf(agent,source)
    return agent.post(path).type('form').send({...data,_csrf})
  }
  await a.get('/').expect(200)
  await a.get('/change-password').expect(302).expect('location','/login?returnTo=%2Fchange-password')
  for (const data of [{...input,firstName:''},{...input,password:'1234',confirmPassword:'1234'},{...input,password:'abcdefghij',confirmPassword:'abcdefghij'},{...input,confirmPassword:'Different123'}]) {
    const response = await send(a,'/register',data)
    assert.equal(response.status,400)
    assert.ok(!response.text.includes(password))
    assert.ok(!response.headers['set-cookie']?.some(c=>c.startsWith('sid=')))
  }
  assert.equal((await pool.query('SELECT 1 FROM users WHERE email=$1',[email])).rowCount,0)
  const results = await Promise.all([send(a,'/register',input),send(b,'/register',{...input,email:email.toUpperCase()})])
  assert.deepEqual(results.map(r=>r.status).sort(),[303,409])
  const winner = results[0].status===303?a:b, loser = winner===a?b:a
  const created = results.find(r=>r.status===303)
  assert.equal(created.headers.location,'/account')
  assert.match(results.find(r=>r.status===409).text,/Un compte existe déjà avec cet email\./)
  const cookie = created.headers['set-cookie'].find(c=>c.startsWith('sid=')).split(';')[0]
  const tokenHash = createHash('sha256').update(cookie.slice(4)).digest('hex')
  const {rows:[user]} = await pool.query('SELECT * FROM users WHERE email=$1',[email])
  assert.match(user.password_hash,/^\$argon2id\$/)
  assert.ok(await require('../src/services/password').verify(user.password_hash,password))
  const {rows:[session]} = await pool.query('SELECT * FROM sessions WHERE user_id=$1',[user.id])
  assert.equal(session.token_hash,tokenHash)
  assert.equal(session.expires_at-session.created_at,7200000)
  assert.ok(!JSON.stringify(session).includes(cookie.slice(4)))
  for (const data of [{email,password:'Wrong12345'},{email:'unknown-'+email,password}]) {
    const response = await send(loser,'/login',data)
    assert.equal(response.status,401)
    assert.match(response.text,/Email ou mot de passe incorrect\./)
    assert.ok(!response.headers['set-cookie']?.some(c=>c.startsWith('sid=')))
  }
  const login = await send(loser,'/login',{email:email.toUpperCase(),password,returnTo:'/change-password'})
  assert.equal(login.status,303)
  assert.equal(login.headers.location,'/change-password')
  await loser.get('/change-password').expect(200)
  await winner.get('/account').expect(200).expect(/Matis Démo/)
  await winner.get('/logout').expect(404)
  await winner.get('/account').expect(200)
  await winner.post('/logout').expect(403)
  await winner.get('/account').expect(200)
  const logout = await send(winner,'/logout',{},'/account')
  assert.equal(logout.status,303)
  assert.equal(logout.headers.location,'/login?info=logout')
  await winner.get(logout.headers.location).expect(/Vous êtes déconnecté/)
  await request(app).get('/account').set('Cookie',cookie).expect(302)
  await loser.get('/account').expect(200)
  await pool.query('UPDATE sessions SET expires_at=now() WHERE user_id=$1',[user.id])
  const expired = await loser.get('/account').expect(302)
  assert.ok(expired.headers['set-cookie'].some(c=>c.startsWith('sid=;')))
})
