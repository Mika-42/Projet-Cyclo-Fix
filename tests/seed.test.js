const test = require('node:test')
const assert = require('node:assert/strict')
test('Deux exécutions du seed préservent les comptes', {skip:!process.env.DATABASE_URL_TEST},async t => {
  process.env.DATABASE_URL = require('../src/config').testDatabase()
  process.env.NODE_ENV = 'test'
  process.env.NODE_ENV = 'test'
  const {pool} = require('../src/db')
  t.after(() => pool.end())
  await require('../src/db/migrate')()
  const seed = require('../scripts/seed')
  const read = async () => (await pool.query("SELECT * FROM users WHERE email IN ('alice@example.test','baptiste@example.test') ORDER BY id")).rows
  await seed()
  const before = await read()
  assert.equal(before.length,2)
  await seed()
  assert.deepEqual(await read(),before)
})
