import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { useEffect, useState, type ReactNode } from 'react'
import { Logo } from './components/Icon'
import { startSync } from './sync'

type Status = { remainingMs: number; enrolled: boolean; configured: boolean }

async function request(path: string, data?: unknown) {
  const res = await fetch('/api/auth/' + path, data === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  if (res.status === 429) throw new Error('Trop de tentatives. Réessayez dans 15 minutes.')
  if (res.status === 403) throw new Error('Code refusé. Vérifiez le code du garage.')
  if (!res.ok) throw new Error('Vérification impossible. Actualisez la page et réessayez.')
  return res.json()
}

function KeyForm({ mode }: { mode: 'first' | 'login' | 'add' }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [code, setCode] = useState('')
  if (!browserSupportsWebAuthn()) return <p>Ouvrez cette page en HTTPS dans un navigateur compatible avec les clés d’accès.</p>
  async function run() {
    setBusy(true)
    setMessage('')
    try {
      const optionsJSON = await request('options', { register: mode !== 'login', code })
      setCode('')
      const response = mode === 'login' ? await startAuthentication({ optionsJSON }) : await startRegistration({ optionsJSON })
      await request('verify', response)
      if (mode === 'add') setMessage('Clé d’accès ajoutée.')
      else location.reload()
    } catch (e) {
      setMessage(e instanceof DOMException ? 'Opération annulée ou clé indisponible. Réessayez.' :
        e instanceof Error && !(e instanceof TypeError) ? e.message : 'Vérifiez votre connexion internet.')
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={e => { e.preventDefault(); void run() }}>
    {mode === 'first' && <label className="field">Code actuel du garage
      <input type="password" autoComplete="current-password" required value={code} onChange={e => setCode(e.target.value)} />
    </label>}
    <button className="btn primary big" disabled={busy}>{busy ? 'Vérification…' : mode === 'login' ? 'Se connecter avec une passkey' : mode === 'first' ? 'Créer ma passkey' : 'Ajouter une passkey'}</button>
    {message && <p role="status">{message}</p>}
  </form>
}

export function AccessSettings() {
  const [error, setError] = useState(false)
  return <>
    <h2>Clés d’accès</h2>
    <div className="panel">
      <KeyForm mode="add" />
      <button className="btn" onClick={async () => {
        try {
          await request('logout', {})
          try { localStorage.setItem('rg_logout', String(Date.now())) } catch { /* stockage indisponible */ }
          location.reload()
        } catch { setError(true) }
      }}>Se déconnecter</button>
      {error && <p role="alert">Déconnexion impossible. Vérifiez la connexion internet.</p>}
    </div>
  </>
}

let started = false
export function AccessGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    let expires = 0
    let timer: number | undefined
    const check = () => request('status').then((s: Status) => {
      if (cancelled) return
      setStatus(s)
      setFailed(false)
      window.clearTimeout(timer)
      expires = Date.now() + s.remainingMs
      if (s.remainingMs) timer = window.setTimeout(() => setStatus({ ...s, remainingMs: 0 }), s.remainingMs)
      if (s.remainingMs && !started) {
        started = true
        startSync()
      }
    }).catch(() => { if (!cancelled) setFailed(true) })
    void check()
    const refresh = () => {
      if (document.hidden || !started) return
      if (Date.now() >= expires) setStatus(s => s && { ...s, remainingMs: 0 })
      void check()
    }
    const logout = (e: StorageEvent) => { if (e.key === 'rg_logout') location.reload() }
    const poll = setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', logout)
    return () => {
      cancelled = true
      clearInterval(poll)
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('storage', logout)
    }
  }, [])
  if (status?.remainingMs) return children
  return <main style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 20 }}>
    <section className="panel" style={{ width: 'min(100%, 390px)', padding: 28 }}>
      <Logo size={48} />
      <h1 style={{ margin: 0 }}>Mitch depann</h1>
      {failed ? <><p>Connexion internet nécessaire pour ouvrir le garage.</p><button className="btn" onClick={() => location.reload()}>Réessayer</button></>
        : !status ? <p>Vérification de la session…</p>
        : status.enrolled ? <><p>Utilisez votre empreinte, votre visage, le code de votre appareil ou une clé de sécurité.</p><KeyForm mode="login" /></>
        : status.configured ? <><p>Confirmez le code du garage pour enregistrer votre première clé d’accès.</p><KeyForm mode="first" /></>
        : <p>Première connexion indisponible. Le propriétaire doit configurer APP_PASSWORD dans Cloudflare.</p>}
    </section>
  </main>
}
