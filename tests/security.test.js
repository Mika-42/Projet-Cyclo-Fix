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
test('Jeton CSRF modifié et issu d’un autre navigateur',async () => {
  const a = request.agent(app), b = request.agent(app)
  const page = await a.get('/register').expect(200)
  const token = page.text.match(/name="_csrf" value="([^"]+)"/)[1]
  await b.get('/register').expect(200)
  await b.post('/register').type('form').send({_csrf:token}).expect(403)
  await a.post('/register').type('form').send({_csrf:'0'.repeat(64)}).expect(403)
  await a.post('/register').type('form').send({_csrf:token}).expect(400)
})
test('Page de connexion : destinations et messages autorisés',async () => {
  await request(app).get('/login?returnTo=%2Fchange-password').expect(/value="\/change-password"/)
  await request(app).get('/login?info=logout').expect(/Vous êtes déconnecté/)
  await request(app).get('/login?info=password-reset').expect(/Mot de passe changé, connectez-vous\./)
  const page = await request(app).get('/login?info=message-non-autorise').expect(200)
  require('node:assert/strict').ok(!page.text.includes('message-non-autorise'))
})
test('La déconnexion ne peut pas être effectuée par GET',async () => {
  await request(app).get('/logout').expect(404)
})
test('Formulaires de récupération accessibles et sans secrets',async () => {
  await request(app).get('/forgot-password?info=code-requested').expect(/Si un compte existe avec cet email, un code a été créé\. Appelez-nous au 03 84 00 00 00\./)
  await request(app).get('/reset-password').expect(/inputmode="numeric" pattern="\[0-9\]\{6\}"/)
})
test('Contrat JSON OpenAPI des routes privées et du comptoir',async () => {
  const assert = require('node:assert/strict')
  const {body} = await request(app).get('/api-docs/openapi.json').expect(200)
  assert.equal(body.components.securitySchemes.counterKey.name,'X-Counter-Key')
  assert.equal(body.components.securitySchemes.clientSession.name,'sid')
  assert.deepEqual(body.paths['/account'].get.security,[{clientSession:[]}])
  assert.deepEqual(body.paths['/change-password'].post.security,[{clientSession:[]}])
  assert.deepEqual(body.paths[api].post.security,[{counterKey:[]}])
  for (const status of [200,400,401,404,429]) assert.ok(body.paths[api].post.responses[status])
})
