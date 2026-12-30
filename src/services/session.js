const crypto = require('node:crypto')
const sessions = require('../db/sessions')
const {options} = require('./csrf')
const digest = token => crypto.createHash('sha256').update(token).digest('hex')
async function load(req,res,next) {
  const sid = req.cookies.sid
  if (typeof sid === 'string' && /^[a-f0-9]{64}$/.test(sid)) {
    req.tokenHash = digest(sid)
    req.user = res.locals.user = await sessions.findValidSession(req.tokenHash)
  }
  next()
}
async function create(client,id,previous) {
  const token = crypto.randomBytes(32).toString('hex')
  if (previous) await sessions.deleteSession(previous,client)
  await sessions.createSession(id,digest(token),client)
  return token
}
function connect(res,token,destination) {
  res.cookie('sid',token,{...options,maxAge:7200000})
  res.redirect(303,destination)
}
module.exports = {load,create,connect}
