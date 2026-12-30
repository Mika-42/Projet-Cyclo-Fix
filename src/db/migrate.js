const fs = require('node:fs/promises')
const {pool, transaction} = require('./index')
const {ConfigError} = require('../config')
async function migrate() {
  const files = (await fs.readdir(__dirname)).filter(f => f.endsWith('.sql')).sort()
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(42601)')
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)')
    for (const name of files) {
      const row = await client.query('INSERT INTO migrations VALUES ($1) ON CONFLICT DO NOTHING', [name])
      if (row.rowCount) await client.query(await fs.readFile(__dirname + '/' + name, 'utf8'))
    }
  })
}
if (require.main === module) {
  migrate().catch(error => {
    console.error(error instanceof ConfigError ? error.message : 'Migration impossible (' + (error.code || 'erreur inconnue') + ')')
    process.exitCode = 1
  }).finally(() => pool.end())
}
module.exports = migrate
