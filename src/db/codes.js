const {pool} = require('./index')
async function find(email,db=pool) {
  const {rows:[row]} = await db.query(
    'SELECT c.* FROM password_reset_codes c JOIN users u ON u.id=c.user_id WHERE email=$1 AND attempts<5 AND expires_at>clock_timestamp()',[email])
  return row || null
}
// Appeler sous transaction après verrouillage de l'utilisateur.
async function lock(id,db) {
  const {rows:[row]} = await db.query(
    'SELECT *, attempts<5 AND expires_at>clock_timestamp() AS active FROM password_reset_codes WHERE user_id=$1 FOR UPDATE',[id])
  return row || null
}
const replace = (id,encrypted,nonce,tag,db) => db.query(`
  INSERT INTO password_reset_codes(user_id,code_ciphertext,code_nonce,code_tag,created_at,expires_at,attempts)
  SELECT $1::integer,$2,$3,$4,statement_timestamp(),statement_timestamp()+interval '15 minutes',0 WHERE $1::integer IS NOT NULL
  ON CONFLICT(user_id) DO UPDATE SET code_ciphertext=excluded.code_ciphertext,
    code_nonce=excluded.code_nonce,code_tag=excluded.code_tag,created_at=excluded.created_at,
    expires_at=excluded.expires_at,attempts=0`,[id,encrypted,nonce,tag])
const remove = (id,db) => db.query('DELETE FROM password_reset_codes WHERE user_id=$1',[id])
const fail = (id,db) => db.query('UPDATE password_reset_codes SET attempts=attempts+1 WHERE user_id=$1 AND attempts<5',[id])
module.exports = {find,lock,replace,remove,fail}
