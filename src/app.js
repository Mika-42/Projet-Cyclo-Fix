const express = require('express')
const path = require('node:path')
const app = express()
app.disable('x-powered-by')
const helmet = require('helmet')
app.use(helmet({contentSecurityPolicy:{directives:{upgradeInsecureRequests:null,scriptSrc:["'self'"]}},strictTransportSecurity:process.env.NODE_ENV==='production'}))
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
const spec = require('./openapi')
app.get('/api-docs/openapi.json',(req,res) => res.json(spec))
app.use('/api-docs', swagger.serve, swagger.setup(spec,{swaggerOptions:{validatorUrl:null,persistAuthorization:false}}))
app.use(require('cookie-parser')())
app.use(require('./services/session').load)
const {requireAuth} = require('./services/access')
app.all(['/account','/change-password'],requireAuth)
app.use(require('./services/csrf').csrf)
app.use((req,res,next) => { req.body ??= {}; next() })
app.use(require('./routes/auth'))
app.use(require('./routes/password'))
app.get('/register', (req,res) => res.render('register'))
app.get('/', (req,res) => res.render('home'))
app.get("/account", (req,res) => res.render("account", {notice:req.query.info === "password-changed" ? "Mot de passe modifié." : ""}))
app.get("/change-password", (req,res) => res.render("change"))
function problem(req,res,status) {
  const title = status === 404 ? 'Page introuvable' : status === 400 ? 'Requête invalide' : 'Erreur du serveur'
  res.status(status).set('Cache-Control','no-store')
  if (req.path.startsWith('/api/')) return res.json({error:title})
  res.render('error',{title})
}
app.use((req,res) => problem(req,res,404))
app.use((err,req,res,next) => {
  if (res.headersSent) return res.end()
  const status = err.status >= 400 && err.status < 500 ? 400 : 500
  if (status === 500) console.error('Erreur interne Cyclo’Fix')
  problem(req,res,status)
})
module.exports = app
