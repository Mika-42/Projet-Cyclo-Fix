const router = require('express').Router()
const argon = require('argon2')
const {pool,transaction} = require('../db')
const {passwordErrors} = require('../services/validation')

async function replace(client,id,hash,keep = null) {
  await client.query('UPDATE users SET password_hash=$2 WHERE id=$1',[id,hash])
  await client.query('DELETE FROM password_reset_codes WHERE user_id=$1',[id])
  await client.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash IS DISTINCT FROM $2',[id,keep])
}

router.post('/change-password',async (req,res) => {
  const {id} = req.user
  const {currentPassword,newPassword} = req.body
  const errors = passwordErrors(req.body)
  const fail = () => res.status(400).render('change',{errors})
  if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length>256)
    errors.currentPassword = 'Saisissez le mot de passe actuel.'
  if (Object.keys(errors).length) return fail()
  const {rows:[user]} = await pool.query('SELECT password_hash FROM users WHERE id=$1',[id])
  if (!user || !await argon.verify(user.password_hash,currentPassword)) {
    errors.currentPassword = 'Mot de passe actuel incorrect.'
    return fail()
  }
  const hash = await argon.hash(newPassword,{type:argon.argon2id})
  const changed = await transaction(async client => {
    const locked = await client.query('SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE',[id,user.password_hash])
    if (!locked.rowCount) return false
    const session = await client.query('SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>clock_timestamp() FOR UPDATE',[id,req.tokenHash])
    if (!session.rowCount) return false
    await replace(client,id,hash,req.tokenHash)
    return true
  })
  if (!changed) return res.redirect(303,'/login')
  res.redirect(303,'/account?info=password-changed')
})
module.exports = router
