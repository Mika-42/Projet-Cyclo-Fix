const crypto = require('node:crypto')
const options = {httpOnly:true, sameSite:'lax', secure:process.env.NODE_ENV === 'production', path:'/'}
const ephemeral = crypto.randomBytes(32)
function csrf(req,res,next) {
  const secret = process.env.CSRF_SECRET || ephemeral
  let nonce = req.cookies.browser
  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) {
    nonce = crypto.randomBytes(32).toString('hex')
    res.cookie('browser',nonce,options)
  }
  const token = crypto.createHmac('sha256',secret)
    .update(JSON.stringify([nonce,req.sessionTokenHash || ''])).digest('hex')
  res.locals.csrf = token
  if (req.method === 'POST') {
    const supplied = req.body?._csrf
    if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied) ||
        !crypto.timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(token,'hex')))
      return res.status(403).render('error',{title:'Formulaire expiré.'})
  }
  next()
}
module.exports = {csrf,options}
