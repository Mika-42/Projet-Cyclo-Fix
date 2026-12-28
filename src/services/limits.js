const {rateLimit} = require('express-rate-limit')
const {integer} = require('../config')
const defaults = {LOGIN:20,FORGOT:5,RESET:30,COUNTER:60}
function limit(kind,json=false) {
  return rateLimit({
    windowMs:integer('RATE_WINDOW_MS',900000,1,86400000),
    limit:integer('RATE_'+kind,defaults[kind],1,100000),
    standardHeaders:'draft-7',
    legacyHeaders:false,
    validate:{xForwardedForHeader:false},
    message:json?{error:'Trop de tentatives.'}:'Trop de tentatives.'
  })
}
module.exports = {limit}
