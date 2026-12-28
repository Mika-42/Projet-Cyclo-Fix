const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const request = require('supertest')
test('Récupération concurrente et rollback PostgreSQL, code à zéro initial',{skip:!process.env.DATABASE_URL_TEST},async t => {
  process.env.DATABASE_URL = require('../src/config').testDatabase()
  process.env.NODE_ENV = 'test'
  const key = process.env.COUNTER_KEY = crypto.randomBytes(32).toString('hex')
  process.env.RESET_CODE_KEY = crypto.randomBytes(32).toString('base64')
  process.env.RATE_FORGOT = '20'
  const app = require('../src/app')
  const {pool,transaction} = require('../src/db')
  const records = require('../src/db/codes')
  const passwords = require('../src/services/password')
  const email = crypto.randomUUID()+'@example.test'
  const old = 'Original1234', next = 'Nouveau5678'
  await require('../src/db/migrate')()
  t.after(async () => {await pool.query('DELETE FROM users WHERE email=$1',[email]);await pool.end()})
  const a = request.agent(app), b = request.agent(app), c = request.agent(app)
  const form = async (agent,path,data) => {
    const page = await agent.get(path).expect(200)
    return agent.post(path).type('form').send({...data,_csrf:page.text.match(/name="_csrf" value="([^"]+)"/)[1]})
  }
  assert.equal((await form(a,'/register',{email,firstName:'A',lastName:'B',password:old,confirmPassword:old})).status,303)
  assert.equal((await form(b,'/login',{email,password:old})).status,303)
  const {rows:[user]} = await pool.query('SELECT * FROM users WHERE email=$1',[email])
  const count = async () => (await pool.query('SELECT 1 FROM sessions WHERE user_id=$1',[user.id])).rowCount
  assert.equal(await count(),2)
  const ask = await form(c,'/forgot-password',{email})
  assert.equal(ask.status,303)
  const notice = await c.get(ask.headers.location).expect(200)
  assert.match(notice.text,/Si un compte existe avec cet email, un code a été créé\. Appelez-nous au 03 84 00 00 00\./)
  // Fixture chiffrée à zéro initial, via les mêmes contraintes de stockage.
  const code = '000123'
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm',Buffer.from(process.env.RESET_CODE_KEY,'base64'),nonce)
  cipher.setAAD(Buffer.from(String(user.id)))
  const ciphertext = Buffer.concat([cipher.update(code),cipher.final()])
  await transaction(async client => {
    await require('../src/services/codes').lock(client,email)
    await records.replace(user.id,ciphertext,nonce,cipher.getAuthTag(),client)
  })
  const counter = (supplied=key,body={email})=>request(app).post('/api/counter/reset-code').set('X-Counter-Key',supplied).send(body)
  await counter('wrong').expect(401)
  await counter(key,{email:'invalid'}).expect(400)
  const first = await counter().expect(200).expect('Cache-Control','no-store')
  assert.equal(first.body.code,code)
  assert.deepEqual((await counter().expect(200)).body,first.body)
  const reset = {email,code,newPassword:next,confirmPassword:next}
  const bad = await form(c,'/reset-password',{...reset,code:'000124'})
  assert.equal(bad.status,400)
  assert.match(bad.text,/Code invalide ou expiré\./)
  assert.equal((await records.find(email)).attempts,1)
  assert.equal(await count(),2)
  // Simuler une erreur SQL après UPDATE users. Le rollback doit restaurer l'empreinte, le code et les sessions.
  const remove = records.remove
  records.remove = (id,client) => client.query('SELECT 1/0')
  try {
    assert.equal((await form(c,'/reset-password',reset)).status,500)
  } finally { records.remove = remove }
  assert.equal((await pool.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0].password_hash,user.password_hash)
  assert.equal(await count(),2)
  assert.equal((await counter().expect(200)).body.code,code)
  const race = await Promise.all([form(a,'/reset-password',reset),form(b,'/reset-password',reset)])
  assert.deepEqual(race.map(r=>r.status).sort(),[303,400])
  const success = race.find(r=>r.status===303)
  assert.equal(success.headers.location,'/login?info=password-reset')
  assert.ok(success.headers['set-cookie'].some(c=>c.startsWith('sid=;')))
  await c.get(success.headers.location).expect(/Mot de passe changé, connectez-vous\./)
  assert.equal(await count(),0)
  await counter().expect(404)
  await a.get('/account').expect(302)
  await b.get('/account').expect(302)
  assert.equal((await form(c,'/login',{email,password:old})).status,401)
  assert.equal((await form(c,'/login',{email,password:next})).status,303)
  assert.ok(await passwords.verify((await pool.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0].password_hash,next))
  assert.equal(await require('../src/services/session').createIfUnchanged(user,null),undefined)
})
