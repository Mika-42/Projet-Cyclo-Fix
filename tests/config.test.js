const test = require('node:test')
const assert = require('node:assert/strict')
const cfg = require('../src/config')
test('Configuration et séparation des bases', () => {
  process.env.DATABASE_URL = 'postgres://localhost/cyclofix'
  process.env.DATABASE_URL_TEST = 'postgres://other@localhost/cyclofix?application_name=test'
  assert.throws(cfg.testDatabase,/base distincte/)
  process.env.DATABASE_URL_TEST = 'postgres://localhost/cyclofix_test'
  assert.equal(cfg.testDatabase(), process.env.DATABASE_URL_TEST)
  process.env.CSRF_SECRET = 'x'.repeat(32)
  process.env.COUNTER_KEY = 'y'.repeat(32)
  process.env.RESET_CODE_KEY = Buffer.alloc(32).toString('base64')
  assert.deepEqual(cfg.validateStartup(),{port:3000})
  process.env.RESET_CODE_KEY = 'incorrect'
  assert.throws(cfg.validateStartup,/RESET_CODE_KEY/)
})
