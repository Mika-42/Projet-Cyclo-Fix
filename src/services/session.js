const crypto = require('node:crypto')
const {pool} = require('../db')
const {options} = require('./csrf')
const digest = token => crypto.createHash('sha256').update(token).digest('hex')
async function load(req,res,next) {
  const sid = req.cookies.sid
  if (typeof sid === 'string' && /^[a-f0-9]{64}$/.test(sid)) {
    req.tokenHash = digest(sid)
    const result = await pool.query(
      'SELECT id,first_name,last_name,email,u.created_at FROM users u JOIN sessions s ON u.id=s.user_id WHERE token_hash=$1 AND expires_at>now()',
      [req.tokenHash])
    req.user = res.locals.user = result.rows[0] || null
  }
  next()
}
async function create(client,id,previous) {
  const token = crypto.randomBytes(32).toString('hex')
  if (previous) await client.query('DELETE FROM sessions WHERE token_hash=$1',[previous])
  await client.query('INSERT INTO sessions(token_hash,user_id) VALUES ($1,$2)',[digest(token),id])
  return token
}
function connect(res,token,destination) {
  res.cookie('sid',token,{...options,maxAge:7200000})
  res.redirect(303,destination)
}
module.exports = {load,create,connect}
