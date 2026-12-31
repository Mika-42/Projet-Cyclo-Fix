const {chromium} = require('playwright-core')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
async function run() {
  assert.ok(process.env.DATABASE_URL_TEST && process.env.DATABASE_URL_TEST !== process.env.DATABASE_URL)
  process.env.NODE_ENV = 'test'
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST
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
    await page.goto(base+'/api-docs/')
    await page.getByText('/api/counter/reset-code',{exact:true}).first().waitFor({timeout:10000})
    console.log('Swagger OK')
  } finally {
    await browser.close()
    server.close()
    await pool.query('DELETE FROM users WHERE email=$1',[email])
    await pool.end()
  }
}
run().catch(error=>{console.error(error.message);process.exit(1)})
