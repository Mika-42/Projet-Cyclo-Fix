const express = require('express')
const crypto = require('node:crypto')
const {limit} = require('../services/limits')
const records = require('../db/codes')
const {normalizeEmail,validateEmail} = require('../services/validation')
const {decrypt} = require('../services/codes')
const digest = key => crypto.createHash('sha256').update(key).digest()
function authorize(req,res,next) {
  const expected = process.env.COUNTER_KEY
  if (!expected || !crypto.timingSafeEqual(digest(req.get('X-Counter-Key') || ''),digest(expected)))
    return res.status(401).json({error:'Accès refusé.'})
  next()
}
async function read(req,res) {
  const email = normalizeEmail(req.body?.email)
  if (!validateEmail(email)) return res.status(400).json({error:'Adresse invalide.'})
  const row = await records.find(email)
  if (!row) return res.status(404).json({error:'Aucun code actif.'})
  res.json({code:decrypt(row),expiresAt:row.expires_at.toISOString()})
}
module.exports = [limit('COUNTER',true),authorize,express.json({limit:'4kb'}),read]
