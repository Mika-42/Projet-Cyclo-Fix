const crypto = require('node:crypto')
const sessions = require('../db/sessions')
const {options} = require('./csrf')

const digest = token => crypto.createHash('sha256').update(token).digest('hex')
const setCookie = (res, token) => res.cookie('sid', token, {...options, maxAge: 7200000})
const clearCookie = res => res.clearCookie('sid', options)

async function load(req, res, next) {
  const sid = req.cookies.sid
  if (sid === undefined) return next()
  if (typeof sid === 'string' && /^[a-f0-9]{64}$/.test(sid)) {
    const hash = digest(sid)
    const user = await sessions.findValidSession(hash)
    if (user) {
      req.sessionTokenHash = hash
      req.user = res.locals.user = user
      return next()
    }
  }
  // Cookie invalide ou expiré : visiteur anonyme. Retiré aussi de la demande,
  // sinon le jeton CSRF de la page serait lié à un cookie que l'on efface.
  clearCookie(res)
  delete req.cookies.sid
  next()
}
async function create(client, id, previous) {
  const token = crypto.randomBytes(32).toString('hex')
  if (previous) await sessions.deleteSession(previous, client)
  await sessions.createSession(id, digest(token), client)
  return token
}
function connect(res, token, destination) {
  setCookie(res, token)
  res.redirect(303, destination)
}
// Le dernier argument, facultatif, est le client d'une transaction
const revokeCurrent = (tokenHash, client) => sessions.deleteSession(tokenHash, client)
const revokeOthers = (userId, keptHash, client) => sessions.deleteOtherSessions(userId, keptHash, client)
const revokeAll = (userId, client) => sessions.deleteUserSessions(userId, client)

module.exports = {load, create, connect, setCookie, clearCookie, revokeCurrent, revokeOthers, revokeAll}
