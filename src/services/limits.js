// Limiteurs par IP, placés avant toute recherche par adresse. Compteurs en mémoire.
const {rateLimit} = require('express-rate-limit')
const {rateLimits} = require('../config')

const message = 'Trop de tentatives. Réessayez plus tard.'
function limiter(name) {
  const values = rateLimits()
  return rateLimit({
    windowMs: values.windowMs,
    limit: values[name],
    handler: (req, res) => {
      res.status(429)
      if (req.path.startsWith('/api/')) return res.json({error: message})
      res.render('error', {title: message})
    }
  })
}
module.exports = {limiter}
