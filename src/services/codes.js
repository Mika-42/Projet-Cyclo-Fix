const crypto = require('node:crypto')
const {transaction} = require('../db')
const {resetCodeKey: key} = require('../config')

function decrypt(row) {
  const cipher = crypto.createDecipheriv('aes-256-gcm',key(),row.code_nonce)
  cipher.setAAD(Buffer.from(String(row.user_id)))
  cipher.setAuthTag(row.code_tag)
  return Buffer.concat([cipher.update(row.code_ciphertext),cipher.final()]).toString()
}
// Comparaison à temps constant
function matches(row,code) {
  const expected = Buffer.from(decrypt(row)), given = Buffer.from(String(code))
  return expected.length === given.length && crypto.timingSafeEqual(expected,given)
}
async function lock(client,email) {
  const {rows:[user]} = await client.query('SELECT id FROM users WHERE email=$1 FOR UPDATE',[email])
  const {rows:[row]} = await client.query(
    'SELECT * FROM password_reset_codes WHERE user_id=$1 AND attempts<5 AND expires_at>clock_timestamp() FOR UPDATE',[user?.id])
  return {id:user?.id,row}
}
async function requestCode(email) {
  await transaction(async client => {
    const {id,row} = await lock(client,email)
    const previous = row && decrypt(row)
    let code
    do { code = String(crypto.randomInt(1000000)).padStart(6,'0') } while (code === previous)
    const nonce = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm',key(),nonce)
    cipher.setAAD(Buffer.from(String(id)))
    const encrypted = Buffer.concat([cipher.update(code),cipher.final()])
    await client.query(`
      INSERT INTO password_reset_codes(user_id,code_ciphertext,code_nonce,code_tag,created_at,expires_at,attempts)
      SELECT $1::integer,$2,$3,$4,clock_timestamp(),clock_timestamp()+interval '15 minutes',0 WHERE $1::integer IS NOT NULL
      ON CONFLICT(user_id) DO UPDATE SET code_ciphertext=excluded.code_ciphertext,
        code_nonce=excluded.code_nonce,code_tag=excluded.code_tag,created_at=excluded.created_at,
        expires_at=excluded.expires_at,attempts=0`,[id,encrypted,nonce,cipher.getAuthTag()])
  })
}
module.exports = {requestCode,lock,decrypt,matches,key}
