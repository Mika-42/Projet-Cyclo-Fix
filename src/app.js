const express = require('express')
const path = require('node:path')
const app = express()
app.disable('x-powered-by')
app.set('view engine', 'ejs')
app.set('views', path.resolve(__dirname, '../views'))
app.use(express.static(path.resolve(__dirname, '../public')))
app.locals.user = null
app.locals.csrf = ''
app.locals.notice = ''
app.locals.errors = {}
app.locals.values = {}
app.use((req,res,next) => { res.set('Cache-Control','no-store'); next() })
app.post("/api/counter/reset-code",...require("./routes/counter"))
app.use(express.urlencoded({extended:false,limit:"16kb"}))
const swagger = require('swagger-ui-express')
app.use('/api-docs', swagger.serve, swagger.setup(require('./openapi'),{swaggerOptions:{validatorUrl:null}}))
app.use(require('cookie-parser')())
app.use(require('./services/session').load)
const {requireAuth} = require('./services/access')
app.all(['/account','/change-password'],requireAuth)
app.use(require('./services/csrf').csrf)
app.use(require('./routes/auth'))
app.use(require('./routes/password'))
app.get('/register', (req,res) => res.render('register'))
app.get('/', (req,res) => res.render('home'))
app.get("/account", (req,res) => res.render("account", {notice:req.query.info === "password-changed" ? "Mot de passe modifié." : ""}))
app.get("/change-password", (req,res) => res.render("change"))
module.exports = app
