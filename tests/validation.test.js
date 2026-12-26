const test = require('node:test')
const assert = require('node:assert/strict')
const {registration,validateEmail,validatePassword} = require('../src/services/validation')
test('Inscription et limites', () => {
  const password = ' 123456789'
  const body = {firstName:' Éric ',lastName:'Démo',email:' A@B.FR ',password,confirmPassword:password}
  assert.deepEqual(registration(body), {values:{firstName:'Éric',lastName:'Démo',email:'a@b.fr'},errors:{}})
  for (const v of [null, [], '123456789','abcdefghij']) assert.equal(validatePassword(v),false)
  for (const v of ['foo', 'a@b', 'a..b@test.fr',{}]) assert.equal(validateEmail(v),false)
  assert.ok(registration({...body,firstName:' '}).errors.firstName)
  assert.ok(registration({...body,confirmPassword:'123456789'}).errors.confirmPassword)
})
