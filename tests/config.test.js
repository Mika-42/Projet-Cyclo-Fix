const test = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { loadConfig, databaseUrl } = require('../src/config')
const { createDatabase } = require('../src/db')

const key = () => randomBytes(32).toString('base64')
const app = 'postgres://u:fictif@localhost:5432/cyclofix'
const valid = { DATABASE_URL: app, DATABASE_URL_TEST: app + '_test', COUNTER_KEY: key(), CSRF_SECRET: key(), RESET_CODE_KEY: key() }

test('configuration valide', () => assert.equal(loadConfig(valid).port, 3000))

test('clé absente ou invalide : le nom est cité, pas la valeur', () => {
  for (const name of ['COUNTER_KEY', 'CSRF_SECRET', 'RESET_CODE_KEY', 'DATABASE_URL'])
    for (const value of ['', 'valeur-secrete'])
      assert.throws(() => loadConfig({ ...valid, [name]: value }),
        error => error.message.includes(name) && !error.message.includes('valeur-secrete'))
})

test('les tests ne peuvent pas viser la base de l’application', () => {
  const env = { ...valid, NODE_ENV: 'test' }
  assert.equal(databaseUrl(env), app + '_test')
  for (const url of ['', app, 'postgres://autre@127.0.0.1/cyclofix'])
    assert.throws(() => databaseUrl({ ...env, DATABASE_URL_TEST: url }), /DATABASE_URL_TEST/)
  assert.throws(() => loadConfig({ ...valid, DATABASE_URL: app + '_test' }), /même base/)
})

test('base inaccessible : erreur à la première requête, pas au chargement', async () => {
  const { pool } = createDatabase(() => 'postgres://u:fictif@127.0.0.1:1/absente_test')
  await assert.rejects(pool.query('SELECT 1'), { code: 'ECONNREFUSED' })
  await pool.end()
})
