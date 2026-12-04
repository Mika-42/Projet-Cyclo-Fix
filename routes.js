const express = require('express');
const crypto = require('crypto');
const { promisify } = require('util');
const db = require('./db');
const L = require('./lib');

const r = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const regen = (req) => promisify(req.session.regenerate.bind(req.session))();
const save = (req) => promisify(req.session.save.bind(req.session))();

const requireAuth = (req, res, next) => {
  if (res.locals.user) return next();
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  res.redirect('/login');
};
const guestOnly = (req, res, next) => (res.locals.user ? res.redirect('/account') : next());
const closeOtherSessions = (userId, keepSid) =>
  db.query(`DELETE FROM session WHERE sess->>'userId' = $1 AND sid <> $2`, [String(userId), keepSid || '']);

r.get('/', (req, res) => res.render('index'));

// ---- Inscription
r.get('/register', guestOnly, (req, res) => res.render('register', { errors: [], form: {} }));
r.post('/register', guestOnly, wrap(async (req, res) => {
  const form = { firstName: String(req.body.firstName || '').trim(), lastName: String(req.body.lastName || '').trim(),
    email: L.normEmail(req.body.email) };
  const errors = [];
  if (!form.firstName) errors.push('Le prénom est obligatoire.');
  if (!form.lastName) errors.push('Le nom est obligatoire.');
  if (!form.email) errors.push("L'email est obligatoire.");
  else if (!L.EMAIL_RE.test(form.email)) errors.push("L'email n'est pas valide.");
  errors.push(...L.passwordErrors(req.body.password, req.body.password2));
  if (!errors.length) {
    try {
      const { rows } = await db.query(
        'INSERT INTO users (first_name, last_name, email, password_hash) VALUES ($1,$2,$3,$4) RETURNING id',
        [form.firstName, form.lastName, form.email, await L.hash(req.body.password)]);
      await regen(req);
      req.session.userId = rows[0].id;
      await save(req);
      return res.redirect('/account');
    } catch (e) {
      if (e.code !== '23505') throw e;
      errors.push('Un compte existe déjà avec cet email.');
    }
  }
  res.status(400).render('register', { errors, form });
}));

// ---- Connexion
r.get('/login', guestOnly, (req, res) => res.render('login', { errors: [], email: '' }));
r.post('/login', guestOnly, wrap(async (req, res) => {
  const email = L.normEmail(req.body.email);
  const { rows } = await db.query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
  const ok = await L.compare(req.body.password, rows[0] ? rows[0].password_hash : L.DUMMY_HASH); // même durée dans tous les cas
  if (!rows[0] || !ok) return res.status(401).render('login', { errors: ['Email ou mot de passe incorrect.'], email });
  const returnTo = L.safeReturn(req.session.returnTo);
  await regen(req);
  req.session.userId = rows[0].id;
  await save(req);
  res.redirect(returnTo || '/account');
}));

// ---- Espace client
r.get('/account', requireAuth, (req, res) => res.render('account'));

// ---- Déconnexion : la session est détruite côté serveur (un cookie recopié ne sert plus à rien)
r.post('/logout', wrap(async (req, res) => {
  await regen(req);
  req.session.flash = 'Vous êtes déconnecté.';
  await save(req);
  res.redirect('/login');
}));

// ---- Changer son mot de passe
r.get('/password', requireAuth, (req, res) => res.render('password', { errors: [] }));
r.post('/password', requireAuth, wrap(async (req, res) => {
  const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [res.locals.user.id]);
  const errors = [];
  if (!(await L.compare(req.body.current, rows[0].password_hash))) errors.push('Le mot de passe actuel est incorrect.');
  errors.push(...L.passwordErrors(req.body.password, req.body.password2));
  if (errors.length) return res.status(400).render('password', { errors });
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await L.hash(req.body.password), res.locals.user.id]);
  await closeOtherSessions(res.locals.user.id, req.sessionID);
  req.session.flash = 'Mot de passe modifié. Vos autres connexions ont été fermées.';
  res.redirect('/account');
}));

// ---- Mot de passe oublié : 1) demander un code
const FORGOT_MSG = 'Si un compte existe avec cet email, un code a été créé. Appelez-nous au 03 84 00 00 00.';
r.get('/forgot', guestOnly, (req, res) => res.render('forgot', { message: null, email: '' }));
r.post('/forgot', guestOnly, wrap(async (req, res) => {
  const email = L.normEmail(req.body.email);
  const { rows } = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (rows[0]) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await db.query(
      `INSERT INTO reset_codes (user_id, code, expires_at, attempts) VALUES ($1,$2, now() + interval '15 minutes', 0)
       ON CONFLICT (user_id) DO UPDATE SET code = $2, expires_at = now() + interval '15 minutes', attempts = 0`,
      [rows[0].id, code]);
  }
  res.render('forgot', { message: FORGOT_MSG, email }); // même réponse dans tous les cas
}));

// ---- 2) taper le code et le nouveau mot de passe
r.get('/reset', guestOnly, (req, res) => res.render('reset', { errors: [], email: L.normEmail(req.query.email) }));
r.post('/reset', guestOnly, wrap(async (req, res) => {
  const email = L.normEmail(req.body.email);
  const code = String(req.body.code || '').trim();
  const errors = L.passwordErrors(req.body.password, req.body.password2);
  if (errors.length) return res.status(400).render('reset', { errors, email });
  const bad = () => res.status(400).render('reset', { errors: ['Code invalide ou expiré.'], email });
  const { rows } = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (!rows[0]) return bad();
  // Usage unique : la vérification et la suppression se font en une seule requête
  const used = await db.query(
    'DELETE FROM reset_codes WHERE user_id = $1 AND code = $2 AND expires_at > now() AND attempts < 5 RETURNING user_id',
    [rows[0].id, code]);
  if (!used.rowCount) {
    // 5 essais ratés maximum par code (6 chiffres seraient sinon devinables)
    await db.query('UPDATE reset_codes SET attempts = attempts + 1 WHERE user_id = $1', [rows[0].id]);
    return bad();
  }
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await L.hash(req.body.password), rows[0].id]);
  await closeOtherSessions(rows[0].id);
  req.session.flash = 'Mot de passe changé, connectez-vous.';
  res.redirect('/login');
}));

module.exports = r;
