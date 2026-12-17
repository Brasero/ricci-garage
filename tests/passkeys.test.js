import { expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import worker from '../worker/index'

const origin = 'https://garage.test'
const hash = data => createHash('sha256').update(data).digest()
const b64 = data => Buffer.from(data).toString('base64url')
const cookie = res => res.headers.get('set-cookie').split(';')[0]

function fixture() {
  const db = new DatabaseSync(':memory:')
  for (const file of ['0001_init', '0004_passkeys']) db.exec(readFileSync('migrations/' + file + '.sql', 'utf8'))
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      let args = []
      return {
        bind(...values) { args = values; return this },
        first: () => stmt.get(...args),
        all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      }
    },
    batch: queries => queries.map(q => q.all()),
  }
  return (path, body, session = '') => worker.fetch(new Request(origin + '/api/' + path, {
    headers: { cookie: session, origin, 'content-type': 'application/json' },
    method: body ? 'POST' : 'GET', body: JSON.stringify(body),
  }), { DB, APP_PASSWORD: 'test' })
}

it('protège toutes les données et limite les essais du premier code', async () => {
  const api = fixture()
  for (const route of ['sync', 'photos/invalid', 'mail/status', 'gcal/status', 'mail/test', 'gcal/sync']) {
    expect((await api(route, ['sync','mail/test','gcal/sync'].includes(route) ? {} : undefined)).status).toBe(401)
  }
  for (let i = 0; i < 6; i++) {
    expect((await api('auth/options', { register: true, code: 'wrong' })).status).toBe(i < 5 ? 403 : 429)
  }
})

it('inscrit une clé ES256, ferme la session, vérifie la signature et interdit le rejeu', async () => {
  const api = fixture()
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const cose = isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x,'base64url')], [-3, Buffer.from(y,'base64url')]]))
  const id = randomBytes(32)
  const credential = { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {} }
  const rp = hash('garage.test')
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin }))
  const setup = { register: true, code: 'test' }
  const first = await api('auth/options', setup)
  const { challenge } = await first.json()
  const authData = Buffer.concat([rp, Buffer.from([69]), Buffer.alloc(21), Buffer.from([32]), id, cose])
  const attestationObject = isoCBOR.encode(new Map([['fmt','none'], ['attStmt', new Map()], ['authData', authData]]))
  const created = await api('auth/verify', { ...credential, response: {
    clientDataJSON: b64(client('webauthn.create', challenge)), attestationObject: b64(attestationObject),
  } }, cookie(first))
  expect(created.status).toBe(200)
  const session = created.headers.getSetCookie().find(s => s.startsWith('__Host-rg_session=')).split(';')[0]
  expect((await (await api('auth/status', undefined, session)).json()).remainingMs).toBeGreaterThan(0)
  expect((await api('auth/options', setup)).status).toBe(401)
  expect((await api('photos/invalid', undefined, session)).status).toBe(400)
  await api('auth/logout', {}, session)
  expect((await api('photos/invalid', undefined, session)).status).toBe(401)
  const login = await api('auth/options', {})
  const data = client('webauthn.get', (await login.json()).challenge)
  const assertion = Buffer.concat([rp, Buffer.from([5,0,0,0,1])])
  const response = { ...credential, response: {
    clientDataJSON: b64(data), authenticatorData: b64(assertion),
    signature: b64(sign('sha256', Buffer.concat([assertion, hash(data)]), privateKey)),
  } }
  expect((await api('auth/verify', response, cookie(login))).status).toBe(200)
  expect((await api('auth/verify', response, cookie(login))).status).toBe(401)
})
