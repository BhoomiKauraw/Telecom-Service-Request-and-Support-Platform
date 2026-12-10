import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'

process.env.NODE_ENV = 'production'
process.env.CLIENT_URL = 'http://localhost:5173'

const clientIndexPath = fileURLToPath(new URL('../../client/dist/index.html', import.meta.url))
const [{ default: app }, { attachSocketServer, closeSocketServer }] = await Promise.all([
  import('../src/app.js'),
  import('../src/realtime/socketServer.js'),
])

let server
let baseUrl

before(async () => {
  server = createServer(app)
  attachSocketServer(server)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
    server.listen(0, '127.0.0.1')
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await closeSocketServer()
})

test(
  'production serves the built SPA, keeps API errors as JSON, and exposes Socket.IO',
  { skip: !existsSync(clientIndexPath) },
  async () => {
    for (const path of ['/', '/login', '/admin', '/staff', '/dashboard']) {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { accept: 'text/html' },
      })
      assert.equal(response.status, 200, path)
      assert.match(response.headers.get('content-type'), /text\/html/)
      assert.match(await response.text(), /<div id="root">/)
    }

    const apiNotFound = await fetch(`${baseUrl}/api/route-that-does-not-exist`, {
      headers: { accept: 'text/html' },
    })
    assert.equal(apiNotFound.status, 404)
    assert.match(apiNotFound.headers.get('content-type'), /application\/json/)
    assert.equal((await apiNotFound.json()).message, 'Route not found')

    const socketHandshake = await fetch(
      `${baseUrl}/api/socket.io/?EIO=4&transport=polling`,
      { headers: { origin: process.env.CLIENT_URL } },
    )
    assert.equal(socketHandshake.status, 200)
    assert.match(await socketHandshake.text(), /^0\{/)
  },
)
