const test = require('node:test')
const assert = require('node:assert/strict')
const argon = require('argon2')
const {hashPassword, verifyPassword} = require('../src/services/password')

const password = 'Exemple-2026-test'
const params = hash => hash.split('$').slice(1, 4).join('$')

test('deux empreintes diffèrent et ne contiennent pas le mot de passe', async () => {
  const [a, b] = await Promise.all([hashPassword(password), hashPassword(password)])
  assert.notEqual(a, b)
  assert.equal(params(a), 'argon2id$v=19$m=65536,t=3,p=4')
  assert.ok(!a.includes(password))
  assert.equal(await verifyPassword(a, password), true)
  assert.equal(await verifyPassword(a, password + 'x'), false)
})

test('adresse inconnue : une vérification de même coût, sans nouveau hachage', async t => {
  const real = await hashPassword(password)
  await verifyPassword(undefined, password)
  const verify = t.mock.method(argon, 'verify')
  const hash = t.mock.method(argon, 'hash')
  assert.equal(await verifyPassword(undefined, password), false)
  assert.equal(verify.mock.callCount(), 1)
  assert.equal(params(verify.mock.calls[0].arguments[0]), params(real))
  assert.equal(hash.mock.callCount(), 0)
})

test('empreinte illisible : refus, sans fuite dans le journal', async t => {
  const log = t.mock.method(console, 'error', () => {})
  assert.equal(await verifyPassword('$argon2id$abime', password), false)
  for (const call of log.mock.calls) assert.deepEqual(call.arguments, ['Vérification de mot de passe impossible'])
})
