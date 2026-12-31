const router = require('express').Router()
const {hashPassword,verifyPassword} = require('../services/password')
const {pool,transaction} = require('../db')
const session = require('../services/session')
const {registration} = require('../services/validation')

router.post('/register',async (req,res) => {
  const {errors,values} = registration(req.body)
  if (Object.keys(errors).length) return res.status(400).render('register',{errors,values})
  const hash = await hashPassword(req.body.password)
  const token = await transaction(async client => {
    const user = await client.query(
      'INSERT INTO users(first_name,last_name,email,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id',
      [values.firstName,values.lastName,values.email,hash])
    if (user.rowCount) return session.create(client,user.rows[0].id,req.sessionTokenHash)
  })
  if (!token) return res.status(409).render('register',{values,errors:{email:'Un compte existe déjà avec cet email.'}})
  session.connect(res,token,'/account')
})

const {destination} = require('../services/access')
const {normalizeEmail,validateEmail} = require('../services/validation')
const {limiter} = require('../services/limits')
router.get('/login',(req,res) => {
  const notice = req.query.info === 'logout' ? 'Vous êtes déconnecté' :
    req.query.info === 'password-reset' ? 'Mot de passe changé, connectez-vous.' : ''
  res.render('login',{notice,returnTo:destination(req.query.returnTo)})
})
router.post('/login',limiter('login'),async (req,res) => {
  const {email,password,returnTo} = req.body
  const values = {email:normalizeEmail(email)}
  function fail(status) {
    res.status(status).render('login',{returnTo:destination(returnTo),values,errors:{email:'Email ou mot de passe incorrect.'}})
  }
  if (!validateEmail(email) || typeof password !== 'string' || !password || password.length>256) return fail(400)
  const {rows:[user]} = await pool.query('SELECT id,password_hash FROM users WHERE email=$1',[values.email])
  if (!await verifyPassword(user?.password_hash,password)) return fail(401)
  const token = await transaction(async client => {
    const locked = await client.query('SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE',[user.id,user.password_hash])
    if (locked.rowCount) return session.create(client,user.id,req.sessionTokenHash)
  })
  if (!token) return fail(401)
  session.connect(res,token,destination(returnTo))
})
router.post('/logout',async (req,res) => {
  if (req.sessionTokenHash) await session.revokeCurrent(req.sessionTokenHash)
  session.clearCookie(res)
  res.redirect(303,'/login?info=logout')
})
module.exports = router
