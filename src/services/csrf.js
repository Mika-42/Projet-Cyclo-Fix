const crypto = require('node:crypto')
const {csrfSecret,isProduction} = require('../config')
const options = {httpOnly:true, sameSite:'lax', secure:isProduction(), path:'/'}
const ephemeral = crypto.randomBytes(32)
function csrf(req,res,next) {
  const secret = csrfSecret() || ephemeral
  let nonce = req.cookies.browser
  if (!nonce) {
    nonce = crypto.randomBytes(32).toString('hex')
    res.cookie('browser',nonce,options)
  }
  const token = crypto.createHmac('sha256',secret)
    .update(JSON.stringify([nonce,req.cookies.sid || ''])).digest('hex')
  res.locals.csrf = token
  if (req.method === 'POST' && req.body?._csrf !== token) return res.status(403).send('Formulaire expiré.')
  next()
}
module.exports = {csrf,options}
