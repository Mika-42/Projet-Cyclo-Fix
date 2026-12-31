// Seul endroit qui lit les variables d'environnement. Les messages citent les noms, jamais les valeurs.
const { Client } = require('pg')

class ConfigError extends Error {
  constructor(problems) {
    super('Configuration invalide : ' + problems.join(' ; '))
    this.name = 'ConfigError'
  }
}

const isProduction = (env = process.env) => env.NODE_ENV === 'production'
// NODE_TEST_CONTEXT est posée par « node --test » dans les processus de test
const isTest = (env = process.env) => env.NODE_ENV === 'test' || Boolean(env.NODE_TEST_CONTEXT)
const csrfSecret = (env = process.env) => env.CSRF_SECRET || ''
const counterKey = (env = process.env) => env.COUNTER_KEY || ''

function resetCodeKey(env = process.env) {
  const raw = env.RESET_CODE_KEY || ''
  const bytes = Buffer.from(raw, 'base64')
  if (bytes.length !== 32 || bytes.toString('base64') !== raw)
    throw new ConfigError(['RESET_CODE_KEY doit être le Base64 de 32 octets'])
  return bytes
}

// Base réellement visée par pg (les paramètres de l'URL peuvent changer l'hôte ou le port)
function target(url) {
  if (!/^postgres(ql)?:\/\/[^/?#]*\/[^?#]+/.test(url || '')) return null
  try {
    const { host, port, database } = new Client({ connectionString: url })
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)
    return { server: `${local ? 'localhost' : host.toLowerCase()}:${port}`, database }
  } catch {
    return null
  }
}

function databaseProblems(env) {
  const problems = []
  const app = target(env.DATABASE_URL)
  const test = target(env.DATABASE_URL_TEST)
  if (!isTest(env) && !app) problems.push('DATABASE_URL absente ou invalide')
  if (isTest(env) && !env.DATABASE_URL_TEST) problems.push('DATABASE_URL_TEST absente')
  if (env.DATABASE_URL_TEST) {
    if (!test) problems.push('DATABASE_URL_TEST invalide')
    else if (!test.database.endsWith('_test'))
      problems.push('DATABASE_URL_TEST doit désigner une base dont le nom finit par _test')
    else if (!isTest(env) && app && app.server === test.server && app.database === test.database)
      problems.push('DATABASE_URL et DATABASE_URL_TEST désignent la même base')
  }
  return problems
}

// En test, seule DATABASE_URL_TEST est utilisée, sans repli sur la base de l'application
function databaseUrl(env = process.env) {
  const problems = databaseProblems(env)
  if (problems.length) throw new ConfigError(problems)
  return isTest(env) ? env.DATABASE_URL_TEST : env.DATABASE_URL
}

// Limites par IP (CF-25) : valeurs par défaut, modifiables dans .env
const limitNames = {
  windowMs: ['RATE_LIMIT_WINDOW_MS', 900000], login: ['RATE_LIMIT_LOGIN', 20],
  forgot: ['RATE_LIMIT_FORGOT', 5], reset: ['RATE_LIMIT_RESET', 30], counter: ['RATE_LIMIT_COUNTER', 60]
}
function rateLimits(env = process.env) {
  const values = {}, problems = []
  for (const [key, [name, fallback]] of Object.entries(limitNames)) {
    values[key] = Number(env[name] || fallback)
    if (!Number.isInteger(values[key]) || values[key] < 1 || values[key] > 2147483647)
      problems.push(name + ' doit être un entier positif')
  }
  if (problems.length) throw new ConfigError(problems)
  return values
}

// Validation complète, faite au démarrage du serveur
function loadConfig(env = process.env) {
  const problems = databaseProblems(env)
  const port = Number(env.PORT || 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT invalide')
  if (!['development', 'test', 'production'].includes(env.NODE_ENV || 'development'))
    problems.push('NODE_ENV doit valoir development, test ou production')
  for (const name of ['COUNTER_KEY', 'CSRF_SECRET'])
    if ((env[name] || '').length < 32) problems.push(name + ' absente ou de moins de 32 caractères')
  try {
    resetCodeKey(env)
  } catch {
    problems.push('RESET_CODE_KEY doit être le Base64 de 32 octets')
  }
  try {
    rateLimits(env)
  } catch (error) {
    problems.push(error.message.replace('Configuration invalide : ', ''))
  }
  if (problems.length) throw new ConfigError(problems)
  return Object.freeze({ port })
}

module.exports = { ConfigError, isProduction, isTest, csrfSecret, counterKey, resetCodeKey, rateLimits, databaseUrl, loadConfig }
