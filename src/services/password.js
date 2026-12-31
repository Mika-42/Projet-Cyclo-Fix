// Seul module qui utilise Argon2. Ne journalise ni mot de passe ni empreinte.
const crypto = require('node:crypto')
const argon = require('argon2')

// Argon2id, 64 Mio, 3 passes, 4 voies (second profil recommandé par la RFC 9106).
// Le sel aléatoire est généré par la bibliothèque et rangé dans l'empreinte.
const options = {type: argon.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4}

const hashPassword = password => argon.hash(password, options)

// Empreinte fictive, préparée une seule fois au chargement, avec les mêmes paramètres
const dummy = hashPassword(crypto.randomBytes(32))

// Sans empreinte (adresse inconnue), vérifie contre l'empreinte fictive puis refuse
async function verifyPassword(hash, password) {
  if (typeof password !== 'string') return false
  try {
    const ok = await argon.verify(hash || await dummy, password)
    return Boolean(hash) && ok
  } catch {
    console.error('Vérification de mot de passe impossible')
    return false
  }
}

module.exports = {hashPassword, verifyPassword}
