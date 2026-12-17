import auth, { active, type Access } from './passkeys'
import { Hono } from 'hono'
import { serverAccepts } from '../shared/sync'
import type { RecordKind, SyncChange, SyncRequest, SyncResponse } from '../shared/types'
import { sendMail, type MailEnv } from './mail'
import { getGcalStatus, parseServiceAccount, runGcalSync, type GcalEnv } from './gcal'
import { getStatus, loadAll, mailConfigured, runReminders } from './reminders'
import { sniffImage } from './photos'

interface Env extends Access, Partial<MailEnv>, Partial<Omit<GcalEnv, 'DB'>> {
  DB: D1Database
  /** Bucket R2 des photos (images compressées, ≤ 1 Mo). */
  PHOTOS: R2Bucket
  ASSETS: Fetcher
}

const KINDS: RecordKind[] = ['client', 'vehicle', 'intervention', 'photo', 'rdv', 'echeance', 'settings']
const MAX_PHOTO_BYTES = 1_500_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_DATA_BYTES = 20_000
const MAX_CHANGES_PER_REQUEST = 200
const PAGE_SIZE = 500

/** Même valeur que dans wrangler.jsonc : synchronisation Google Agenda, 5 minutes après chaque vérification des rappels. */
const GCAL_CRON = '5,20,35,50 * * * *'

const app = new Hono<{ Bindings: Env }>()

// Protection CSRF : les écritures doivent être du JSON (un formulaire d'un autre site ne peut pas l'envoyer).
app.use('/api/*', async (c, next) => {
  if (c.req.method === 'POST' && !c.req.header('content-type')?.startsWith('application/json')) {
    return c.json({ error: 'bad_content_type' }, 415)
  }
  await next()
})

app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const origin = c.req.header('Origin')
  if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: 'origin' }, 403)
  await next()
})
app.route('/api/auth', auth)
app.use('/api/*', async (c, next) => {
  if (!await active(c)) return c.json({ error: 'unauthorized' }, 401)
  await next()
})

function parseChange(raw: unknown): SyncChange | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !UUID.test(r.id)) return null
  if (!KINDS.includes(r.kind as RecordKind)) return null
  if (typeof r.updatedAt !== 'number' || !Number.isFinite(r.updatedAt)) return null
  if (r.deletedAt !== null && (typeof r.deletedAt !== 'number' || !Number.isFinite(r.deletedAt))) return null
  if (!r.data || typeof r.data !== 'object' || Array.isArray(r.data)) return null
  if (JSON.stringify(r.data).length > MAX_DATA_BYTES) return null
  return { id: r.id, kind: r.kind as RecordKind, updatedAt: r.updatedAt, deletedAt: r.deletedAt as number | null, data: r.data as Record<string, unknown> }
}

app.post('/api/sync', async (c) => {
  const body = await c.req.json<Partial<SyncRequest>>().catch(() => null)
  if (!body || typeof body.cursor !== 'number' || !Array.isArray(body.changes)) return c.json({ error: 'bad_request' }, 400)
  if (body.changes.length > MAX_CHANGES_PER_REQUEST) return c.json({ error: 'too_many_changes' }, 413)
  const changes = body.changes.map(parseChange)
  if (changes.some((x) => x === null)) return c.json({ error: 'invalid_change' }, 400)

  const db = c.env.DB
  if (changes.length) {
    // Un seul « lot » : tout est appliqué ou rien (transaction D1).
    const ids = (changes as SyncChange[]).map((x) => x.id)
    const existing = await db
      .prepare(`SELECT id, updated_at FROM records WHERE id IN (${ids.map(() => '?').join(',')})`)
      .bind(...ids)
      .all<{ id: string; updated_at: number }>()
    const known = new Map(existing.results.map((r) => [r.id, r.updated_at]))
    const stmts: D1PreparedStatement[] = []
    for (const ch of changes as SyncChange[]) {
      if (!serverAccepts(known.get(ch.id) ?? null, ch.updatedAt)) continue
      stmts.push(db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'seq'"))
      stmts.push(
        db
          .prepare(
            `INSERT INTO records (id, kind, data, updated_at, deleted_at, seq)
             VALUES (?1, ?2, ?3, ?4, ?5, (SELECT v FROM meta WHERE k = 'seq'))
             ON CONFLICT(id) DO UPDATE SET
               kind = excluded.kind, data = excluded.data, updated_at = excluded.updated_at,
               deleted_at = excluded.deleted_at, seq = excluded.seq
             WHERE excluded.updated_at >= records.updated_at`,
          )
          .bind(ch.id, ch.kind, JSON.stringify(ch.data), ch.updatedAt, ch.deletedAt),
      )
    }
    if (stmts.length) await db.batch(stmts)
  }

  const { results } = await db
    .prepare('SELECT id, kind, data, updated_at, deleted_at, seq FROM records WHERE seq > ? ORDER BY seq LIMIT ?')
    .bind(body.cursor, PAGE_SIZE + 1)
    .all<{ id: string; kind: RecordKind; data: string; updated_at: number; deleted_at: number | null; seq: number }>()
  const hasMore = results.length > PAGE_SIZE
  const page = results.slice(0, PAGE_SIZE)
  const res: SyncResponse = {
    changes: page.map((r) => ({
      id: r.id,
      kind: r.kind,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
      data: JSON.parse(r.data) as Record<string, unknown>,
      seq: r.seq,
    })),
    cursor: page.length ? page[page.length - 1].seq : body.cursor,
    hasMore,
  }
  return c.json(res)
})

app.put('/api/photos/:id', async (c) => {
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json({ error: 'bad_id' }, 400)
  const declared = Number(c.req.header('content-length') ?? 0)
  if (declared > MAX_PHOTO_BYTES) return c.json({ error: 'too_large' }, 413)
  const buf = await c.req.arrayBuffer()
  if (buf.byteLength === 0) return c.json({ error: 'empty' }, 400)
  if (buf.byteLength > MAX_PHOTO_BYTES) return c.json({ error: 'too_large' }, 413)
  const mime = sniffImage(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))
  if (!mime) return c.json({ error: 'not_an_image' }, 415)
  const key = `photos/${id}`
  // Les photos sont immuables : si elle existe déjà (envoi répété), rien à refaire.
  if (!(await c.env.PHOTOS.head(key))) await c.env.PHOTOS.put(key, buf, { httpMetadata: { contentType: mime } })
  return c.json({ ok: true })
})

app.get('/api/photos/:id', async (c) => {
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json({ error: 'bad_id' }, 400)
  const obj = await c.env.PHOTOS.get(`photos/${id}`)
  if (!obj) return c.json({ error: 'not_found' }, 404)
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})

// État de l'envoi d'emails (affiché dans les Réglages).
app.get('/api/mail/status', async (c) => {
  const recent = await c.env.DB.prepare('SELECT sent_at, to_addr, subject FROM reminder_log ORDER BY sent_at DESC LIMIT 5').all()
  return c.json({ configured: mailConfigured(c.env), lastRun: await getStatus(c.env.DB), recent: recent.results })
})

// Google Agenda (sens unique : application → Google).
app.get('/api/gcal/status', async (c) => {
  const sa = parseServiceAccount(c.env.GOOGLE_SA_JSON)
  const { settings } = await loadAll(c.env.DB)
  const pending = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM gcal_sync').first<{ n: number }>()
  return c.json({ configured: !!sa, serviceAccountEmail: sa?.client_email ?? null, calendarId: settings.googleCalendarId, synced: pending?.n ?? 0, lastRun: await getGcalStatus(c.env.DB) })
})

app.post('/api/gcal/sync', async (c) => {
  const status = await runGcalSync(c.env as GcalEnv)
  return c.json({ ok: !!status && !status.error, status })
})

// Email de test vers l'adresse du récapitulatif : sert à vérifier la configuration SMTP (Gmail).
app.post('/api/mail/test', async (c) => {
  if (!mailConfigured(c.env)) return c.json({ error: 'smtp_not_configured' }, 503)
  const { settings } = await loadAll(c.env.DB)
  try {
    await sendMail(c.env as MailEnv, {
      fromName: settings.garageNom,
      to: settings.emailRecap,
      replyTo: settings.garageEmail || undefined,
      subject: `Test d'envoi — ${settings.garageNom}`,
      text: "Si vous lisez ce message, l'envoi d'emails fonctionne.",
      html: "<p>Si vous lisez ce message, l'envoi d'emails fonctionne.</p>",
    })
    return c.json({ ok: true })
  } catch (e) {
    return c.json({ error: 'send_failed', detail: e instanceof Error ? e.message : String(e) }, 502)
  }
})

app.notFound(async (c) => c.json({ error: 'not_found' }, 404))

// Une route d'API inconnue répond 404 en JSON (et ne retombe jamais sur les fichiers de l'application).
app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404))

app.all('*', async (c) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.text('Method Not Allowed', 405)
  const res = await c.env.ASSETS.fetch(c.req.raw)
  const out = new Response(res.body, res)
  out.headers.set('X-Content-Type-Options', 'nosniff')
  out.headers.set('Referrer-Policy', 'no-referrer')
  out.headers.set('X-Frame-Options', 'DENY')
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
})

export default {
  fetch: app.fetch,
  // Déclenché par le cron de wrangler.jsonc (toutes les 15 minutes).
  scheduled(controller, env, ctx) {
    // Deux déclencheurs décalés (wrangler.jsonc) : chacun dispose de son propre budget de sous-requêtes.
    ctx.waitUntil(controller.cron === GCAL_CRON ? runGcalSync(env as GcalEnv) : runReminders(env))
  },
} satisfies ExportedHandler<Env>
