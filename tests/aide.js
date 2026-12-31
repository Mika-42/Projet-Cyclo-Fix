// Outils communs aux tests d’intégration : base de test, clients isolés, serveur réel.
const crypto = require('node:crypto')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const net = require('node:net')
const path = require('node:path')
const {setTimeout: sleep} = require('node:timers/promises')

const csrfIn = html => html.match(/name="_csrf" value="([^"]+)"/)[1]
const newEmail = () => crypto.randomUUID() + '@example.test'
const cookie = (response, name) => (response.headers['set-cookie'] || []).find(c => c.startsWith(name + '='))

// GET pour obtenir le jeton CSRF avec les cookies du client, puis POST
async function post(agent, url, data, source = url) {
  const _csrf = csrfIn((await agent.get(source)).text)
  return agent.post(url).type('form').send({...data, _csrf})
}

// Lance src/server.js dans un vrai processus, pour tester un redémarrage
async function startServer(env) {
  const probe = net.createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const {port} = probe.address()
  probe.close()
  await once(probe, 'close')
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')],
    {env: {...env, NODE_ENV: 'test', PORT: String(port)}, stdio: 'ignore'})
  const base = 'http://127.0.0.1:' + port
  async function stop() {
    if (child.exitCode !== null || child.signalCode) return
    const stopped = once(child, 'exit')
    child.kill()
    await stopped
  }
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    if (await fetch(base).catch(() => null)) return {base, stop}
    await sleep(100)
  }
  await stop()
  throw Error('Le serveur de test n’a pas démarré')
}

module.exports = {csrfIn, newEmail, cookie, post, startServer}
