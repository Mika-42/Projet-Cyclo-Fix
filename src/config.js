function invalid(name) {
  throw new Error('Configuration invalide : '+name)
}
function integer(name, fallback, min, max) {
  const raw = process.env[name]
  const value = raw === undefined || raw === '' ? fallback : Number(raw)
  if (!Number.isSafeInteger(value) || value < min || value > max) invalid(name)
  return value
}
function databaseName(raw, name) {
  try {
    const url = new URL(raw)
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2)
      invalid(name)
    return decodeURIComponent(url.pathname.slice(1))
  } catch {
    invalid(name)
  }
}
function testDatabase() {
  const test = process.env.DATABASE_URL_TEST
  const name = databaseName(test,'DATABASE_URL_TEST')
  // Refuser aussi deux URL de la même base qui diffèrent seulement par le rôle ou les options.
  if (process.env.DATABASE_URL && databaseName(process.env.DATABASE_URL,'DATABASE_URL') === name)
    invalid('DATABASE_URL_TEST (base distincte requise)')
  return test
}
function resetKey() {
  const raw = process.env.RESET_CODE_KEY || ''
  const bytes = Buffer.from(raw,'base64')
  if (bytes.length !== 32 || bytes.toString('base64') !== raw) invalid('RESET_CODE_KEY')
  return bytes
}
function secret(name) {
  const value = process.env[name]
  if (!value || value.length < 32) invalid(name)
  return value
}
function validateStartup() {
  databaseName(process.env.DATABASE_URL,'DATABASE_URL')
  secret('COUNTER_KEY')
  secret('CSRF_SECRET')
  resetKey()
  return {port:integer('PORT',3000,1,65535)}
}
module.exports = {integer,testDatabase,resetKey,validateStartup}
