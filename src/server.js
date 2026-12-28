const {validateStartup} = require('./config')
const {pool} = require('./db')
async function start() {
  const {port} = validateStartup()
  await pool.query('SELECT 1')
  const server = require('./app').listen(port)
  server.on('error', () => {
    console.error('Impossible de démarrer le serveur.')
    pool.end().finally(() => {process.exitCode = 1})
  })
  const stop = () => server.close(() => pool.end())
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
}
start().catch(async error => {
  console.error(error.message.startsWith('Configuration invalide :') ? error.message : 'Connexion PostgreSQL indisponible.')
  await pool.end()
  process.exitCode = 1
})
