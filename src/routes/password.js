const router = require('express').Router()
const passwords = require('../services/password')
const {timingSafeEqual} = require('node:crypto')
const {pool,transaction} = require('../db')
const sessions = require('../services/session')
const records = require('../db/codes')
const {passwordErrors} = require('../services/validation')

async function replace(client,id,hash,keep = null) {
  await client.query('UPDATE users SET password_hash=$2 WHERE id=$1',[id,hash])
  await records.remove(id,client)
  if (keep) await sessions.revokeOthers(id,keep,client)
  else await sessions.revokeAll(id,client)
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
  if (!user || !await passwords.verify(user.password_hash,currentPassword)) {
    errors.currentPassword = 'Mot de passe actuel incorrect.'
    return fail()
  }
  const hash = await passwords.hash(newPassword)
  const changed = await transaction(async client => {
    const locked = await client.query('SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE',[id,user.password_hash])
    if (!locked.rowCount) return false
    const session = await client.query('SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>clock_timestamp() FOR UPDATE',[id,req.sessionTokenHash])
    if (!session.rowCount) return false
    await replace(client,id,hash,req.sessionTokenHash)
    return true
  })
  if (!changed) return res.redirect(303,'/login')
  res.redirect(303,'/account?info=password-changed')
})

const codes = require('../services/codes')
const {normalizeEmail,validateEmail} = require('../services/validation')
const {rateLimit} = require('express-rate-limit')
const limit = n => rateLimit({windowMs:900000,limit:n,message:'Trop de tentatives.'})
router.get('/forgot-password',(req,res) => {
  const notice = req.query.info === 'code-requested' ?
    'Si un compte existe avec cet email, un code a été créé. Appelez-nous au 03 84 00 00 00.' : ''
  res.render('recover',{notice,reset:false})
})
router.post('/forgot-password',limit(5),async (req,res) => {
  const email = normalizeEmail(req.body.email)
  if (!validateEmail(email)) return res.status(400).render('recover',{reset:false,values:{email},errors:{email:'Adresse invalide.'}})
  await codes.requestCode(email)
  res.redirect(303,'/forgot-password?info=code-requested')
})
router.get('/reset-password',(req,res) => res.render('recover',{reset:true}))
router.post('/reset-password',limit(30),async (req,res) => {
  const {code,newPassword} = req.body
  const email = normalizeEmail(req.body.email)
  const errors = passwordErrors(req.body)
  const fail = () => res.status(400).render('recover',{reset:true,errors,values:{email}})
  const invalid = 'Code invalide ou expiré.'
  if (!validateEmail(email)) errors.email = 'Adresse invalide.'
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) errors.code = invalid
  if (Object.keys(errors).length) return fail()
  const hash = await passwords.hash(newPassword)
  const ok = await transaction(async client => {
    const {id,row} = await codes.lock(client,email)
    if (!row) return false
    if (!timingSafeEqual(Buffer.from(codes.decrypt(row)),Buffer.from(code))) {
      await records.fail(id,client)
      return false
    }
    await replace(client,id,hash)
    return id
  })
  if (!ok) {
    errors.code = invalid
    return fail()
  }
  if (req.user?.id === ok) sessions.clearCookie(res)
  res.redirect(303,'/login?info=password-reset')
})
module.exports = router
