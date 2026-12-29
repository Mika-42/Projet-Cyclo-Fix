const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const request = require('supertest')
test('Compte, sessions concurrentes, comptoir et récupération', {skip:!process.env.DATABASE_URL_TEST},async t => {
  assert.notEqual(process.env.DATABASE_URL_TEST,process.env.DATABASE_URL)
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST
  const key = process.env.COUNTER_KEY = crypto.randomBytes(32).toString('hex')
  process.env.RESET_CODE_KEY = crypto.randomBytes(32).toString('base64')
  const app = require('../src/app')
  const {pool} = require('../src/db')
  const email = crypto.randomUUID()+'@example.test'
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE email=$1',[email])
    await pool.end()
  })
  await require('../src/db/migrate')()
  const a = request.agent(app), b = request.agent(app)
  const password = 'Test 123456'
  const form = async (agent,path,data,status,source=path) => {
    const page = await agent.get(source).expect(200)
    const token = page.text.match(/name="_csrf" value="([^"]+)"/)[1]
    return agent.post(path).type('form').send({...data,_csrf:token}).expect(status)
  }
  const register = {email:' '+email.toUpperCase()+' ',firstName:'Éric',lastName:'<Test>',password,confirmPassword:password}
  const bad = await form(a,'/register',{...register,lastName:''},400)
  assert.ok(!bad.text.includes(password))
  const created = await form(a,'/register',register,303)
  const cookie = created.headers['set-cookie'].find(s=>s.startsWith('sid='))
  assert.match(cookie,/HttpOnly/)
  assert.match(cookie,/SameSite=Lax/)
  await a.get('/account').expect(200).expect(/&lt;Test&gt;/).expect('Cache-Control','no-store')
  assert.match((await form(b,'/register',register,409)).text,/Un compte existe déjà avec cet email\./)
  await form(b,'/login',{email,password},303)
  const change = {currentPassword:password,newPassword:'Nouveau1234',confirmPassword:'Nouveau1234'}
  await form(a,'/change-password',{...change,currentPassword:'erreur'},400)
  await b.get('/account').expect(200)
  await form(a,'/change-password',change,303)
  await a.get('/account').expect(200)
  await b.get('/account').expect(302)
  await form(b,'/login',{email,password},401)
  await form(b,'/login',{email,password:change.newPassword},303)
  await form(b,'/logout',{},303,'/account')
  await b.get('/account').expect(302)
  await a.get('/account').expect(200)
  const counter = status => request(app).post('/api/counter/reset-code').set('X-Counter-Key',key).send({email}).expect(status)
  await counter(404)
  const unknown = await form(b,'/forgot-password',{email:'unknown-'+email},303)
  const ask = () => form(b,'/forgot-password',{email},303)
  assert.equal((await ask()).headers.location,unknown.headers.location)
  const first = (await counter(200)).body.code
  await ask()
  const {code,expiresAt} = (await counter(200)).body
  assert.match(code,/^[0-9]{6}$/)
  assert.notEqual(code,first)
  assert.ok(Date.parse(expiresAt)>Date.now())
  const reset = {email,code,newPassword:password,confirmPassword:password}
  const submit = (value,status) => form(b,'/reset-password',{...reset,code:value},status)
  for (let i=0;i<5;i++) await submit(first,400)
  await counter(404)
  await ask()
  await pool.query('UPDATE password_reset_codes SET expires_at=now() WHERE user_id=(SELECT id FROM users WHERE email=$1)',[email])
  await counter(404)
  await ask()
  const active = (await counter(200)).body.code
  await submit(active,303)
  await submit(active,400)
  await counter(404)
  await request(app).get('/account').set('Cookie',cookie.split(';')[0]).expect(302)
  await b.get('/account').expect(302)
  await form(b,'/login',{email,password},303)
  await pool.query('UPDATE sessions SET expires_at=now() WHERE user_id=(SELECT id FROM users WHERE email=$1)',[email])
  await b.get('/account').expect(302)
})
