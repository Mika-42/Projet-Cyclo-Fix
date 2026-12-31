const { Pool } = require('pg')
const { databaseUrl } = require('../config')

// getUrl n'est appelée qu'à la première requête : charger l'application n'exige pas de base
function createDatabase(getUrl) {
  let real, ending
  function get() {
    if (!real) {
      real = new Pool({ connectionString: getUrl(), connectionTimeoutMillis: 5000 })
      // Sans écouteur, la coupure d'une connexion inactive arrêterait le serveur
      real.on('error', error => console.error('Connexion PostgreSQL perdue', error.code || ''))
    }
    return real
  }
  const pool = {
    query: async (text, values) => get().query(text, values),
    connect: async () => get().connect(),
    end: () => ending ??= real ? real.end() : Promise.resolve()
  }
  async function transaction(work) {
    const client = await pool.connect()
    let broken
    try {
      await client.query('BEGIN')
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      // Si ROLLBACK échoue aussi, on garde l'erreur d'origine et on jette la connexion
      await client.query('ROLLBACK').catch(failure => { broken = failure })
      throw error
    } finally {
      client.release(broken)
    }
  }
  return { pool, transaction }
}

module.exports = { ...createDatabase(() => databaseUrl()), createDatabase }
