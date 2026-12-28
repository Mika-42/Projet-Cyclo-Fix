const test = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const {setTimeout:sleep} = require('node:timers/promises')
test('Limite d’IP configurable, refus 429 puis réouverture',async () => {
  process.env.RATE_WINDOW_MS = '500'
  for (const kind of ['LOGIN','FORGOT','RESET','COUNTER']) process.env['RATE_'+kind] = '1'
  const app = require('../src/app')
  const agent = request.agent(app)
  // Les entrées invalides permettent de vérifier chaque limite sans accéder à la DB.
  for (const path of ['/login','/forgot-password','/reset-password']) {
    const page = await agent.get(path).expect(200)
    const _csrf = page.text.match(/name="_csrf" value="([^"]+)"/)[1]
    await agent.post(path).type('form').send({_csrf,email:'abc'}).expect(400)
    await agent.post(path).set('X-Forwarded-For','1.2.3.4').type('form').send({_csrf,email:'other'}).expect(429)
    await sleep(650)
    await agent.post(path).type('form').send({_csrf,email:'abc'}).expect(400)
  }
  await request(app).post('/api/counter/reset-code').send({}).expect(401)
  const limited = await request(app).post('/api/counter/reset-code').send({}).expect(429)
  assert.deepEqual(limited.body,{error:'Trop de tentatives.'})
  await sleep(650)
  await request(app).post('/api/counter/reset-code').send({}).expect(401)
})
