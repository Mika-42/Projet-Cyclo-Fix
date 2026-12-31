const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')

const skip = !process.env.DATABASE_URL_TEST && 'DATABASE_URL_TEST absente'

test('Codes de récupération en base', {skip}, async t => {
  process.env.RESET_CODE_KEY ||= crypto.randomBytes(32).toString('base64')
  const {pool, transaction} = require('../src/db')
  const codes = require('../src/services/codes')
  const migrate = require('../src/db/migrate')
  const ids = []
  async function user() {
    const email = crypto.randomBytes(16).toString('hex') + '@example.test'
    const {rows: [row]} = await pool.query(
      'INSERT INTO users(first_name,last_name,email,password_hash) VALUES ($1,$2,$3,$4) RETURNING id',
      ['Test', 'Code', email, 'inutilisé'])
    ids.push(row.id)
    return {id: row.id, email}
  }
  const rows = async id => (await pool.query('SELECT * FROM password_reset_codes WHERE user_id=$1', [id])).rows
  const active = email => transaction(async client => (await codes.lock(client, email)).row)
  t.after(async () => {
    await pool.query('DELETE FROM users WHERE id=ANY($1)', [ids])
    await pool.end()
  })
  await migrate()

  await t.test('une seconde demande remplace la première', async () => {
    const {id, email} = await user()
    await codes.requestCode(email)
    const [first] = await rows(id)
    await pool.query('UPDATE password_reset_codes SET attempts=3 WHERE user_id=$1', [id])
    await codes.requestCode(email)
    const all = await rows(id)
    assert.equal(all.length, 1)
    assert.notEqual(codes.decrypt(all[0]), codes.decrypt(first))
    assert.equal(all[0].attempts, 0)
  })

  await t.test('des demandes simultanées laissent un seul enregistrement', async () => {
    const {id, email} = await user()
    await Promise.all([1, 2, 3, 4, 5].map(() => codes.requestCode(email)))
    assert.equal((await rows(id)).length, 1)
  })

  await t.test('zéros initiaux, chiffrement, échéance et compteur persistés', async t => {
    const {id, email} = await user()
    t.mock.method(crypto, 'randomInt', () => 42)
    await codes.requestCode(email)
    const [row] = await rows(id)
    assert.equal(codes.decrypt(row), '000042')
    assert.equal(row.code_ciphertext.includes('000042'), false)
    assert.equal(row.code_nonce.length, 12)
    assert.equal(row.code_tag.length, 16)
    assert.equal(row.expires_at - row.created_at, 15 * 60 * 1000)
    assert.equal(row.attempts, 0)
  })

  await t.test('expiré ou bloqué : plus lisible', async () => {
    const {id, email} = await user()
    await codes.requestCode(email)
    assert.ok(await active(email))
    await pool.query('UPDATE password_reset_codes SET attempts=5 WHERE user_id=$1', [id])
    assert.equal(await active(email), undefined)
    await pool.query('UPDATE password_reset_codes SET attempts=0, expires_at=now() WHERE user_id=$1', [id])
    assert.equal(await active(email), undefined)
  })

  await t.test('lié à un utilisateur, supprimé avec lui', async () => {
    await assert.rejects(pool.query(
      "INSERT INTO password_reset_codes(user_id,code_ciphertext,code_nonce,code_tag,expires_at) VALUES (2147483647,'','','',now())"),
      {code: '23503'})
    const {id, email} = await user()
    await codes.requestCode(email)
    await pool.query('DELETE FROM users WHERE id=$1', [id])
    assert.equal((await rows(id)).length, 0)
  })

  await t.test('relancer la migration conserve les données', async () => {
    const {id, email} = await user()
    await codes.requestCode(email)
    const before = await rows(id)
    await migrate()
    assert.deepEqual(await rows(id), before)
  })
})
