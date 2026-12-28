const argon = require('argon2')
const crypto = require('node:crypto')
const hash = password => argon.hash(password,{type:argon.argon2id})
const fallback = hash(crypto.randomBytes(32))
async function verify(stored,password) {
  if (typeof password !== 'string' || password.length > 256) return false
  try {
    const matches = await argon.verify(stored || await fallback,password)
    return Boolean(stored && matches)
  } catch {
    // Une empreinte détériorée ne doit pas révéler le compte.
    await argon.verify(await fallback,password)
    return false
  }
}
module.exports = {hash,verify}
