const express = require('express')
const path = require('node:path')
const app = express()
app.disable('x-powered-by')
app.set('view engine', 'ejs')
app.set('views', path.resolve(__dirname, '../views'))
app.use(express.static(path.resolve(__dirname, '../public')))
app.use(express.urlencoded({extended:false, limit:'16kb'}))
app.locals.user = null
app.locals.csrf = ''
app.locals.notice = ''
app.locals.errors = {}
app.locals.values = {}
app.use(require('cookie-parser')())
app.use(require('./services/csrf').csrf)
app.use(require('./services/session').load)
app.use(require('./routes/auth'))
app.get('/register', (req,res) => res.render('register'))
app.get('/', (req,res) => res.render('home'))
module.exports = app
