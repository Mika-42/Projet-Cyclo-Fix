// Exécuter sur une base CI jetable, après installation des dépendances.
const {spawn,execFileSync} = require('node:child_process')
const {randomBytes} = require('node:crypto')
const assert = require('node:assert/strict')
const {once} = require('node:events')
const sleep = require('node:timers/promises').setTimeout
const base = 'http://127.0.0.1:3081'
const secret = () => randomBytes(32).toString('base64')
const env = {...process.env,NODE_ENV:'test',PORT:'3081',DATABASE_URL:require('../src/config').testDatabase(),
  COUNTER_KEY:secret(),CSRF_SECRET:secret(),RESET_CODE_KEY:secret()}
async function withServer(work) {
  const child = spawn(process.execPath,['src/server.js'],{env,stdio:'inherit'})
  try {
    for (let i=0;i<80;i++) {
      if (child.exitCode !== null) throw Error('Échec du démarrage')
      const response = await fetch(base).catch(()=>null)
      if (response?.ok) return await work()
      await sleep(100)
    }
    throw Error('Délai de démarrage dépassé')
  } finally {
    if (child.exitCode === null) {
      const stopped = once(child,'exit')
      child.kill()
      await stopped
    }
  }
}
async function run() {
  assert.ok(env.DATABASE_URL && env.DATABASE_URL !== process.env.DATABASE_URL)
  for (const script of ['db:migrate','seed']) execFileSync('npm',['run',script],{env})
  const cookie = await withServer(async () => {
    const page = await fetch(base+'/login')
    const browser = page.headers.get('set-cookie').split(';')[0]
    const _csrf = (await page.text()).match(/name="_csrf" value="([^"]+)"/)[1]
    const result = await fetch(base+'/login',{method:'POST',headers:{cookie:browser},redirect:'manual',
      body:new URLSearchParams({_csrf,email:'alice@example.test',password:'Alice2026demo'})})
    assert.equal(result.status,303)
    return browser+'; '+result.headers.get('set-cookie').split(';')[0]
  })
  await withServer(async () => {
    const options = {headers:{cookie},redirect:'manual'}
    const account = await fetch(base+'/account',options)
    assert.equal(account.status,200)
    const _csrf = (await account.text()).match(/name="_csrf" value="([^"]+)"/)[1]
    const result = await fetch(base+'/logout',{...options,method:'POST',body:new URLSearchParams({_csrf})})
    assert.equal(result.status,303)
    assert.equal((await fetch(base+'/account',options)).status,302)
  })
  console.log('Redémarrage et révocation du cookie copié OK')
}
run().catch(error=>{console.error(error.message);process.exit(1)})
