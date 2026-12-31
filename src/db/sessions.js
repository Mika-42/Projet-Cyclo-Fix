// Seul endroit qui écrit du SQL sur la table sessions. La base ne reçoit que des empreintes SHA-256.
// Le dernier argument, facultatif, est le client d'une transaction en cours.
const {pool} = require('./index')

// created_at et expires_at (created_at + 2 h) viennent des valeurs par défaut de la table
async function createSession(userId, tokenHash, db = pool) {
  await db.query('INSERT INTO sessions(token_hash,user_id) VALUES ($1,$2)', [tokenHash, userId])
}

// Renvoie le client de la session, ou null si elle est inconnue ou expirée
async function findValidSession(tokenHash, db = pool) {
  const {rows} = await db.query(
    `SELECT u.id,u.first_name,u.last_name,u.email,u.created_at
     FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at>now()`, [tokenHash])
  return rows[0] || null
}

// Dans une transaction : verrouille la session. clock_timestamp() et non now(), car la
// transaction a pu attendre un verrou après son début.
async function lockValidSession(userId, tokenHash, db) {
  const {rowCount} = await db.query(
    'SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND expires_at>clock_timestamp() FOR UPDATE',
    [userId, tokenHash])
  return rowCount === 1
}

async function deleteSession(tokenHash, db = pool) {
  await db.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash])
}

async function deleteOtherSessions(userId, keptTokenHash, db = pool) {
  // IS DISTINCT FROM : sans empreinte à garder, tout est révoqué (avec <>, rien ne le serait)
  await db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash IS DISTINCT FROM $2', [userId, keptTokenHash])
}

async function deleteUserSessions(userId, db = pool) {
  await db.query('DELETE FROM sessions WHERE user_id=$1', [userId])
}

module.exports = {createSession, findValidSession, lockValidSession, deleteSession, deleteOtherSessions, deleteUserSessions}
