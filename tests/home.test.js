const test = require('node:test')
const request = require('supertest')
const app = require('../src/app')
test('Accueil EJS', async () => {
  await request(app).get('/').expect(200).expect('Content-Type', /html/).expect(/Cyclo’Fix/)
})
