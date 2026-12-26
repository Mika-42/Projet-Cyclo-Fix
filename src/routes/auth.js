const router = require('express').Router()
const argon = require('argon2')
const {pool,transaction} = require('../db')
const session = require('../services/session')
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
module.exports = router
