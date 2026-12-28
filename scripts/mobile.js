const {chromium} = require('playwright-core')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
async function run() {
  process.env.DATABASE_URL = require('../src/config').testDatabase()
  process.env.NODE_ENV = 'test'
  const key = process.env.COUNTER_KEY = crypto.randomBytes(32).toString('hex')
  process.env.RESET_CODE_KEY = crypto.randomBytes(32).toString('base64')
  const app = require('../src/app')
  const {pool} = require('../src/db')
  await require('../src/db/migrate')()
  const browser = await chromium.launch({channel:'chrome'})
  const server = app.listen(0,'127.0.0.1')
  const email = crypto.randomUUID()+'@example.test'
  try {
    await require('node:events').once(server,'listening')
    const page = await browser.newPage({viewport:{width:360,height:800}})
    const base = 'http://127.0.0.1:'+server.address().port
    async function check(path) {
      const result = await page.goto(base+path)
      assert.equal(result.status(),200)
      assert.equal(page.url(),base+path)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
      console.log('360 px OK',path)
    }
    for (const path of ['/','/login','/forgot-password','/reset-password','/register']) await check(path)
    for (const [name,value] of Object.entries({email,firstName:'Alice',lastName:'Démo',password:'Mobile12345',confirmPassword:'Mobile12345'}))
      await page.fill('#'+name,value)
    await page.click('main button')
    await page.waitForURL(base+'/account')
    await check('/account')
    await check('/change-password')
    await page.click('nav button')
    await page.getByText('Vous êtes déconnecté').waitFor()
    await page.goto(base+'/forgot-password')
    await page.fill('#email',email)
    await page.click('main button')
    await page.waitForURL(base+'/forgot-password?info=code-requested')
    const operation = page.locator('.opblock').filter({hasText:'/api/counter/reset-code'})
    async function openDocs() {
      await page.goto(base+'/api-docs/')
      await operation.locator('.opblock-summary').click()
      await operation.getByRole('button',{name:'Try it out'}).click()
      await operation.locator('textarea').fill(JSON.stringify({email}))
    }
    await openDocs()
    async function execute(expected) {
      const response = page.waitForResponse(r=>r.url()===base+'/api/counter/reset-code' && r.request().method()==='POST')
      await operation.getByRole('button',{name:'Execute'}).click()
      const result = await response
      assert.equal(result.status(),expected)
      assert.equal(result.headers()['cache-control'],'no-store')
      return result.json()
    }
    await execute(401)
    const authorize = async value => {
      await operation.locator('.authorization__btn').click()
      const dialog = page.locator('.dialog-ux')
      const section = dialog.locator('.auth-container').filter({hasText:'counterKey'})
      await section.locator('input').fill(value)
      try {
        await dialog.locator('button.authorize').click({timeout:5000})
        await dialog.locator('button.btn-done, button.close-modal').first().click({timeout:5000})
      } catch (error) {
        console.log('Boutons Swagger :',await dialog.locator('button').evaluateAll(buttons=>buttons.map(b=>({label:b.textContent.trim(),className:b.className,aria:b.getAttribute('aria-label')}))))
        throw error
      }
    }
    await authorize('not-the-key')
    await execute(401)
    await openDocs()
    await authorize(key)
    const active = await execute(200)
    assert.match(active.code,/^[0-9]{6}$/)
    assert.ok(Date.parse(active.expiresAt)>Date.now())
    await pool.query('UPDATE password_reset_codes SET expires_at=now() WHERE user_id=(SELECT id FROM users WHERE email=$1)',[email])
    await execute(404)
    console.log('Swagger : 401 sans clé et clé incorrecte, 200 avec code actif, 404 après expiration')

  } finally {
    await browser.close()
    server.close()
    await pool.query('DELETE FROM users WHERE email=$1',[email])
    await pool.end()
  }
}
run().catch(error=>{console.error(error.message);process.exit(1)})
