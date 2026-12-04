require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const swaggerUi = require('swagger-ui-express');
const db = require('./db');

for (const k of ['DATABASE_URL', 'SESSION_SECRET']) {
  if (!process.env[k]) { console.error(`Variable manquante : ${k} (voir .env.example)`); process.exit(1); }
}

const app = express();
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(require('./swagger')));
app.use(express.json());
app.use('/api', require('./api')); // authentifié par clé, sans cookie ni CSRF

app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: 'cyclofix.sid',
  store: new PgStore({ pool: db.pool }), // connexions gardées en base : elles survivent à un redémarrage
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 2 * 60 * 60 * 1000 } // 2 h
}));

app.use(async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store'); // le bouton « retour » ne ré-affiche pas l'espace après déconnexion
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
    res.locals.csrf = req.session.csrf;
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    res.locals.user = null;
    if (req.session.userId) {
      const { rows } = await db.query('SELECT id, first_name, last_name, email, created_at FROM users WHERE id = $1', [req.session.userId]);
      if (rows[0]) res.locals.user = rows[0]; else delete req.session.userId;
    }
    if (req.method === 'POST') {
      const a = Buffer.from(String(req.body._csrf || '')), b = Buffer.from(req.session.csrf);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).render('error', { message: 'Formulaire expiré ou invalide. Revenez en arrière et réessayez.' });
      }
    }
    next();
  } catch (e) { next(e); }
});

app.use(require('./routes'));
app.use((req, res) => res.status(404).render('error', { message: 'Page introuvable.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).render('error', { message: 'Une erreur est survenue. Réessayez plus tard.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Cyclo'Fix : http://localhost:${port}`));
