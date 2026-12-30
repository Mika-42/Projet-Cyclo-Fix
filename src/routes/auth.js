const router = require('express').Router()
const argon = require('argon2')
const {pool,transaction} = require('../db')
const session = require('../services/session')
const sessions = require('../db/sessions')
const {registration} = require('../services/validation')

router.post('/register',async (req,res) => {
  const {errors,values} = registration(req.body)
  if (Object.keys(errors).length) return res.status(400).render('register',{errors,values})
  const hash = await argon.hash(req.body.password,{type:argon.argon2id})
  const token = await transaction(async client => {
    const user = await client.query(
      'INSERT INTO users(first_name,last_name,email,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id',
      [values.firstName,values.lastName,values.email,hash])
    if (user.rowCount) return session.create(client,user.rows[0].id,req.tokenHash)
  })
  if (!token) return res.status(409).render('register',{values,errors:{email:'Un compte existe déjà avec cet email.'}})
  session.connect(res,token,'/account')
})

const {destination} = require('../services/access')
const {normalizeEmail,validateEmail} = require('../services/validation')
const {options} = require('../services/csrf')
const {rateLimit} = require('express-rate-limit')
const fallback = argon.hash(require('node:crypto').randomBytes(32))
router.get('/login',(req,res) => {
  const notice = req.query.info === 'logout' ? 'Vous êtes déconnecté' :
    req.query.info === 'reset' ? 'Mot de passe changé, connectez-vous.' : ''
  res.render('login',{notice,returnTo:destination(req.query.returnTo)})
})
router.post('/login',rateLimit({windowMs:900000,limit:20,message:'Trop de tentatives.'}),async (req,res) => {
  const {email,password,returnTo} = req.body
  const values = {email:normalizeEmail(email)}
  function fail(status) {
    res.status(status).render('login',{returnTo:destination(returnTo),values,errors:{email:'Email ou mot de passe incorrect.'}})
  }
  if (!validateEmail(email) || typeof password !== 'string' || !password || password.length>256) return fail(400)
  const {rows:[user]} = await pool.query('SELECT id,password_hash FROM users WHERE email=$1',[values.email])
  if (!await argon.verify(user?.password_hash || await fallback,password) || !user) return fail(401)
  const token = await transaction(async client => {
    const locked = await client.query('SELECT id FROM users WHERE id=$1 AND password_hash=$2 FOR UPDATE',[user.id,user.password_hash])
    if (locked.rowCount) return session.create(client,user.id,req.tokenHash)
  })
  if (!token) return fail(401)
  session.connect(res,token,destination(returnTo))
})
router.post('/logout',async (req,res) => {
  if (req.tokenHash) await sessions.deleteSession(req.tokenHash)
  res.clearCookie('sid',options)
  res.redirect(303,'/login?info=logout')
})
module.exports = router
