const test = require('node:test')
const request = require('supertest')
const app = require('../src/app')
const api = '/api/counter/reset-code'
test('Accès et protection des formulaires',async () => {
  await request(app).get('/account').expect(302).expect('location','/login?returnTo=%2Faccount')
  await request(app).post('/change-password').expect(303).expect('location','/login')
  for (const path of ['register','login','logout','forgot-password','reset-password'])
    await request(app).post('/'+path).expect(403)
  await request(app).get('/login?returnTo=https://example.org').expect(/value="\/account"/)
  await request(app).get('/inconnue').expect(404).expect(/Page introuvable/).expect('cache-control','no-store')
  await request(app).get('/api-docs/').expect(200).expect(/swagger-ui/)
})
test('Autorisation du comptoir avant analyse JSON',async () => {
  const key = require('node:crypto').randomBytes(32).toString('hex')
  process.env.COUNTER_KEY = key
  await request(app).post(api).type('json').send('{').expect(401).expect('cache-control','no-store')
  await request(app).post(api).set('X-Counter-Key',key).type('json').send('{').expect(400,{error:'Requête invalide'})
  await request(app).post(api).set('X-Counter-Key',key).send({email:[]}).expect(400)
})
