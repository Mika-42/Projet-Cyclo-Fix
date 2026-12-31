// Double soumission signée : cookie « aléa.signature », champ lié à cet aléa et à la session
const crypto = require('node:crypto')
const {csrfSecret, isProduction} = require('../config')
const options = {httpOnly: true, sameSite: 'lax', secure: isProduction(), path: '/'}
const ephemeral = crypto.randomBytes(32)

const sign = value => crypto.createHmac('sha256', csrfSecret() || ephemeral).update(value).digest('hex')
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
function csrf(req, res, next) {
  let [nonce, signature] = String(req.cookies.browser || '').split('.')
  if (!nonce || !same(signature, sign('cookie:' + nonce))) {
    nonce = crypto.randomBytes(32).toString('hex')
    res.cookie('browser', nonce + '.' + sign('cookie:' + nonce), options)
  }
  const token = sign(JSON.stringify([nonce, req.cookies.sid || '']))
  res.locals.csrf = token
  if (req.method === 'POST' && !same(req.body?._csrf, token))
    return res.status(403).render('error', {title: 'Formulaire expiré.'})
  next()
}
module.exports = {csrf, options}
