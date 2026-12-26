for (const name of ['DATABASE_URL','CSRF_SECRET','COUNTER_KEY']) {
  if (!process.env[name] || (name !== 'DATABASE_URL' && process.env[name].length < 32))
    throw Error('Configuration invalide : '+name)
}
require('./services/codes').key()
require('./app').listen(Number(process.env.PORT || 3000))
