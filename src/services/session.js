const crypto = require('node:crypto')
const sessions = require('../db/sessions')
const {transaction} = require('../db')
const {options} = require('./csrf')
const digest = token => crypto.createHash('sha256').update(token).digest('hex')
const clearCookie = res => res.clearCookie('sid',options)
async function load(req,res,next) {
  req.user = res.locals.user = null
  req.sessionTokenHash = null
  const sid = req.cookies.sid
  if (typeof sid === 'string' && /^[a-f0-9]{64}$/.test(sid)) {
    const hash = digest(sid)
    const user = await sessions.find(hash)
    if (user) {
      req.sessionTokenHash = hash
      req.user = res.locals.user = user
    }
  }
  if (sid !== undefined && !req.user) clearCookie(res)
  next()
}
async function create(client,id,previous) {
  const token = crypto.randomBytes(32).toString('hex')
  if (previous) await sessions.remove(previous,client)
  await sessions.create(id,digest(token),client)
  return token
}
async function createIfUnchanged(user,previous) {
  return transaction(async client => {
    const locked = await client.query('SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE',[user.id,user.password_hash])
    if (locked.rowCount) return create(client,user.id,previous)
  })
}
function connect(res,token,destination) {
  res.cookie('sid',token,{...options,maxAge:7200000})
  res.redirect(303,destination)
}
const revokeCurrent = (hash,db) => hash ? sessions.remove(hash,db) : Promise.resolve()
const revokeOthers = sessions.removeOthers
const revokeAll = sessions.removeAll
module.exports = {load,create,createIfUnchanged,connect,clearCookie,revokeCurrent,revokeOthers,revokeAll}
