const test = require('node:test')
const assert = require('node:assert/strict')
const passwords = require('../src/services/password')
test('Argon2id salé et comparaison réelle ou fictive',async () => {
  const password = 'Test 123456'
  const a = await passwords.hash(password), b = await passwords.hash(password)
  assert.match(a,/^\$argon2id\$/)
  assert.notEqual(a,b)
  assert.ok(!a.includes(password))
  assert.ok(await passwords.verify(a,password))
  assert.equal(await passwords.verify(a,'Incorrect123'),false)
  assert.equal(await passwords.verify(null,password),false)
  assert.equal(await passwords.verify('malformed',password),false)
})
