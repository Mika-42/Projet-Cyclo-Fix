const {pool} = require('./index')
const create = (userId,hash,db=pool) => db.query(
  'INSERT INTO sessions(token_hash,user_id) VALUES ($1,$2)',[hash,userId])
async function find(hash,db=pool) {
  const {rows:[row]} = await db.query(
    'SELECT id,first_name,last_name,email,u.created_at FROM users u JOIN sessions s ON u.id=s.user_id WHERE token_hash=$1 AND expires_at>clock_timestamp()',[hash])
  return row || null
}
const remove = (hash,db=pool) => db.query('DELETE FROM sessions WHERE token_hash=$1',[hash])
const removeOthers = (id,hash,db=pool) => db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[id,hash])
const removeAll = (id,db=pool) => db.query('DELETE FROM sessions WHERE user_id=$1',[id])
module.exports = {create,find,remove,removeOthers,removeAll}
