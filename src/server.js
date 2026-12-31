const { loadConfig, ConfigError } = require('./config')

async function main() {
  const { port } = loadConfig()
  const { pool } = require('./db')
  await pool.query('SELECT 1')
  const server = require('./app').listen(port, error => {
    if (error) return fail(error)
    console.log('Cyclo’Fix écoute sur le port ' + port)
  })
  function stop() {
    setTimeout(() => process.exit(1), 10000).unref()
    server.close(() => pool.end())
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}

// Ni le message ni la pile d'une erreur inconnue : ils peuvent contenir l'URL
function fail(error) {
  console.error(error instanceof ConfigError ? error.message
    : 'Démarrage impossible (' + (error.code || 'erreur inconnue') + '). Vérifiez PostgreSQL, DATABASE_URL et PORT.')
  process.exit(1)
}

main().catch(fail)
