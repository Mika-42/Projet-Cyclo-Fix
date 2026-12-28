const crypto = require('node:crypto')
const {transaction} = require('../db')
const records = require('../db/codes')

const {resetKey:key} = require('../config')
function decrypt(row) {
  const cipher = crypto.createDecipheriv('aes-256-gcm',key(),row.code_nonce)
  cipher.setAAD(Buffer.from(String(row.user_id)))
  cipher.setAuthTag(row.code_tag)
  return Buffer.concat([cipher.update(row.code_ciphertext),cipher.final()]).toString()
}
async function lock(client,email) {
  const {rows:[user]} = await client.query('SELECT id FROM users WHERE email=$1 FOR UPDATE',[email])
  const row = await records.lock(user?.id,client)
  return {id:user?.id,row:row?.active ? row : null,previous:row}
}
async function requestCode(email) {
  await transaction(async client => {
    const {id,previous:row} = await lock(client,email)
    const previous = row && decrypt(row)
    let code
    do { code = String(crypto.randomInt(1000000)).padStart(6,'0') } while (code === previous)
    const nonce = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm',key(),nonce)
    cipher.setAAD(Buffer.from(String(id)))
    const encrypted = Buffer.concat([cipher.update(code),cipher.final()])
    await records.replace(id,encrypted,nonce,cipher.getAuthTag(),client)
  })
}
module.exports = {requestCode,lock,decrypt,key}
