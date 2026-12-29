const {pool,transaction} = require('../src/db')
const {registration} = require('../src/services/validation')
const argon = require('argon2')
async function seed() {
  if (!['development','test'].includes(process.env.NODE_ENV) || !process.env.DATABASE_URL)
    throw Error('Base de démonstration requise en development ou test.')
  await transaction(async client => {
    for (const firstName of ['Alice','Baptiste']) {
      const email = firstName.toLowerCase()+'@example.test'
      const password = firstName+'2026demo'
      const {errors} = registration({firstName,lastName:'Démo',email,password,confirmPassword:password})
      if (Object.keys(errors).length) throw Error('Compte de démonstration invalide')
      const hash = await argon.hash(password,{type:argon.argon2id})
      await client.query('INSERT INTO users(first_name,last_name,email,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING',
        [firstName,'Démo',email,hash])
    }
  })
}
if (require.main === module) seed().finally(() => pool.end())
module.exports = seed
