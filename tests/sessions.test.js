const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')

const skip = !process.env.DATABASE_URL_TEST && 'DATABASE_URL_TEST absente'
const hash = () => crypto.randomBytes(32).toString('hex')

test('Sessions en base', {skip}, async t => {
  const {pool, transaction} = require('../src/db')
  const sessions = require('../src/db/sessions')
  const migrate = require('../src/db/migrate')
  const ids = []
  async function user() {
    const {rows: [row]} = await pool.query(
      'INSERT INTO users(first_name,last_name,email,password_hash) VALUES ($1,$2,$3,$4) RETURNING id',
      ['Test', 'Session', hash() + '@example.test', 'inutilisé'])
    ids.push(row.id)
    return row.id
  }
  const found = async h => (await sessions.findValidSession(h))?.id ?? null
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE id=ANY($1)', [ids])
    await pool.end()
  })
  await migrate()

  await t.test('deux sessions coexistent, pour deux heures', async () => {
    const id = await user(), a = hash(), b = hash()
    await sessions.createSession(id, a)
    await sessions.createSession(id, b)
    assert.equal(await found(a), id)
    assert.equal(await found(b), id)
    const {rows: [row]} = await pool.query(
      'SELECT extract(epoch FROM expires_at-created_at)::int AS duree FROM sessions WHERE token_hash=$1', [a])
    assert.equal(row.duree, 7200)
  })

  await t.test('expirée, atteinte, supprimée ou inconnue : refusée', async () => {
    const id = await user(), a = hash()
    await sessions.createSession(id, a)
    // now() est figé dans une transaction : permet de tester l'échéance exacte
    await transaction(async client => {
      await client.query('UPDATE sessions SET expires_at=now() WHERE token_hash=$1', [a])
      assert.equal(await sessions.findValidSession(a, client), null)
    })
    await pool.query("UPDATE sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1", [a])
    assert.equal(await found(a), null)
    await pool.query("UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE token_hash=$1", [a])
    await sessions.deleteSession(a)
    assert.equal(await found(a), null)
    assert.equal(await found(hash()), null)
  })

  await t.test('révocation des autres, puis de toutes', async () => {
    const id = await user(), other = await user(), a = hash(), b = hash(), c = hash()
    await sessions.createSession(id, a)
    await sessions.createSession(id, b)
    await sessions.createSession(other, c)
    await sessions.deleteOtherSessions(id, a)
    assert.equal(await found(a), id)
    assert.equal(await found(b), null)
    await sessions.deleteUserSessions(id)
    assert.equal(await found(a), null)
    assert.equal(await found(c), other)
  })

  await t.test('une transaction annulée ne laisse rien', async () => {
    const id = await user(), a = hash()
    await assert.rejects(transaction(async client => {
      await sessions.createSession(id, a, client)
      throw new Error('annulation')
    }), /annulation/)
    assert.equal(await found(a), null)
  })

  await t.test('migration relançable et clés étrangères', async () => {
    const id = await user(), a = hash()
    await sessions.createSession(id, a)
    await migrate()
    assert.equal(await found(a), id)
    await assert.rejects(sessions.createSession(2147483647, hash()), {code: '23503'})
    await pool.query('DELETE FROM users WHERE id=$1', [id])
    const {rowCount} = await pool.query('SELECT 1 FROM sessions WHERE token_hash=$1', [a])
    assert.equal(rowCount, 0)
  })
})
