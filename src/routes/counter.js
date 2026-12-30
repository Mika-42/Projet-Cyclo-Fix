const express = require('express')
const crypto = require('node:crypto')
const {rateLimit} = require('express-rate-limit')
const {pool} = require('../db')
const {counterKey} = require('../config')
const {normalizeEmail,validateEmail} = require('../services/validation')
const {decrypt} = require('../services/codes')
const digest = key => crypto.createHash('sha256').update(key).digest()
function authorize(req,res,next) {
  const expected = counterKey()
  if (!expected || !crypto.timingSafeEqual(digest(req.get('X-Counter-Key') || ''),digest(expected)))
    return res.status(401).json({error:'Accès refusé.'})
  next()
}
const limit = rateLimit({limit:60,windowMs:900000,message:{error:'Trop de tentatives.'}})
async function read(req,res) {
  const email = normalizeEmail(req.body?.email)
  if (!validateEmail(email)) return res.status(400).json({error:'Adresse invalide.'})
  const {rows:[row]} = await pool.query(`
    SELECT c.* FROM password_reset_codes c JOIN users u ON u.id=c.user_id
    WHERE email=$1 AND attempts<5 AND expires_at>clock_timestamp()`,[email])
  if (!row) return res.status(404).json({error:'Aucun code actif.'})
  res.json({code:decrypt(row),expiresAt:row.expires_at.toISOString()})
}
module.exports = [limit,authorize,express.json({limit:'4kb'}),read]
