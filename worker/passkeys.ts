import { Hono, type Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'

export interface Access { DB: D1Database; APP_PASSWORD?: string }
type Bindings = { Bindings: Access }
const auth = new Hono<Bindings>()
const session = '__Host-rg_session'
const flow = '__Host-rg_flow'
const options = { secure: true, httpOnly: true, sameSite: 'Strict', path: '/' } as const
const lifetime = 8 * 3600
const token = () => crypto.randomUUID() + crypto.randomUUID()
const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).join(',')

async function remaining<E extends Access>(c: Context<{ Bindings: E }>) {
  const value = getCookie(c, session)
  if (!value) return 0
  const row = await c.env.DB.prepare('SELECT expires FROM web_sessions WHERE token=?')
    .bind(await digest(value)).first<{expires: number}>()
  return row ? Math.max(0, row.expires - Date.now()) : 0
}

export async function active<E extends Access>(c: Context<{ Bindings: E }>) {
  return (await remaining(c)) > 0
}

auth.get('/status', async c => c.json({
  remainingMs: await remaining(c),
  enrolled: !!await c.env.DB.prepare('SELECT 1 FROM passkeys LIMIT 1').first(),
  configured: !!c.env.APP_PASSWORD,
}))

auth.post('/logout', async c => {
  const value = getCookie(c, session)
  if (value) await c.env.DB.prepare('DELETE FROM web_sessions WHERE token=?').bind(await digest(value)).run()
  deleteCookie(c, session, options)
  return c.json({ ok: true })
})

auth.post('/options', async c => {
  const { DB, APP_PASSWORD } = c.env
  const body = await c.req.json().catch(() => null)
  const rpID = new URL(c.req.url).hostname
  const now = Date.now()
  let mode = 'login'
  if (body?.register) {
    if (await DB.prepare('SELECT 1 FROM passkeys LIMIT 1').first()) {
      if (!await active(c)) return c.json({ error: 'unauthorized' }, 401)
      mode = 'add'
    } else {
      if (!APP_PASSWORD || typeof body.code !== 'string') return c.json({ error: 'unavailable' }, 403)
      const ip = c.req.header('cf-connecting-ip') ?? 'local'
      const [, , count] = await DB.batch([
        DB.prepare('DELETE FROM login_attempts WHERE at<?').bind(now - 900000),
        DB.prepare('INSERT INTO login_attempts(ip,at) VALUES (?,?)').bind(ip, now),
        DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip=?').bind(ip),
      ])
      if (Number((count.results[0] as {n:number}).n) > 5) return c.json({ error: 'locked' }, 429)
      if (await digest(body.code) !== await digest(APP_PASSWORD)) return c.json({ error: 'invalid' }, 403)
      mode = 'first'
    }
  }
  const data = mode === 'login'
    ? await generateAuthenticationOptions({ rpID, userVerification: 'required' })
    : await generateRegistrationOptions({
        rpID, rpName: 'Ricci Garage', userName: 'Garage', userDisplayName: 'Mitch depann', userID: new Uint8Array(new TextEncoder().encode('ricci-garage')),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: (await DB.prepare('SELECT id FROM passkeys').all<{id:string}>()).results,
      })
  const id = token()
  await DB.batch([
    DB.prepare('DELETE FROM web_challenges WHERE expires<=?').bind(now),
    DB.prepare('DELETE FROM web_sessions WHERE expires<=?').bind(now),
    DB.prepare('INSERT INTO web_challenges VALUES (?,?,?,?)').bind(id, data.challenge, mode, now + 180000),
  ])
  setCookie(c, flow, id, { ...options, maxAge: 180 })
  return c.json(data)
})

auth.post('/verify', async c => {
  const db = c.env.DB
  const id = getCookie(c, flow)
  const fail = () => c.json({ error: 'invalid' }, 401)
  if (!id) return fail()
  const pending = await db.prepare('DELETE FROM web_challenges WHERE token=? AND expires>? RETURNING challenge,mode')
    .bind(id, Date.now()).first<{ challenge: string; mode: string }>()
  deleteCookie(c, flow, options)
  if (!pending) return fail()
  const url = new URL(c.req.url)
  const expected = { expectedOrigin: url.origin, expectedRPID: url.hostname, expectedChallenge: pending.challenge, requireUserVerification: true }
  const response = await c.req.json().catch(() => null)
  if (typeof response?.id !== 'string') return fail()
  if (pending.mode === 'login') {
    const row = await db.prepare('SELECT * FROM passkeys WHERE id=?').bind(response.id)
      .first<{id:string; public_key:string; counter:number}>()
    if (!row) return fail()
    const result = await verifyAuthenticationResponse({ ...expected, response, credential: {
      id: row.id, counter: row.counter, publicKey: Uint8Array.from(atob(row.public_key), ch => ch.charCodeAt(0)),
    }}).catch(() => null)
    if (!result?.verified) return fail()
    const update = await db.prepare('UPDATE passkeys SET counter=? WHERE id=? AND counter=?')
      .bind(result.authenticationInfo.newCounter, row.id, row.counter).run()
    if (!update.meta.changes) return fail()
  } else {
    if (pending.mode === 'add' && !await active(c)) return fail()
    const result = await verifyRegistrationResponse({ ...expected, response }).catch(() => null)
    if (!result?.verified || !result.registrationInfo) return fail()
    const key = result.registrationInfo.credential
    const saved = await db.prepare('INSERT OR IGNORE INTO passkeys SELECT ?,?,? WHERE ?=1 OR NOT EXISTS (SELECT 1 FROM passkeys)')
      .bind(key.id, btoa(String.fromCharCode(...key.publicKey)), key.counter, pending.mode === 'add' ? 1 : 0).run()
    if (!saved.meta.changes) return fail()
    if (pending.mode === 'add') return c.json({ ok: true })
  }
  const value = token()
  await db.prepare('INSERT INTO web_sessions VALUES (?,?)').bind(await digest(value), Date.now() + lifetime * 1000).run()
  setCookie(c, session, value, { ...options, maxAge: lifetime })
  return c.json({ ok: true })
})

export default auth
