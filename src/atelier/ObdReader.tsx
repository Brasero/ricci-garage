import { useEffect, useState } from 'react'
import type { Vehicle } from '../../shared/types'
import { ReaderDialog } from '../components/DocumentationButton'
import { Icon } from '../components/Icon'
import { obdDate } from './catalogue'
import { byCode, diagnostic, type Diagnostic } from './obd'
import { summaries } from './obdFrench'

type Props = {
  code: string
  vehicle?: Vehicle
  close: () => void
  favorites: Set<string>
  toggle: (id: string) => void
}

export function ObdReader({ code, vehicle, close, favorites, toggle }: Props) {
  const [trail, setTrail] = useState([code])
  const id = trail[trail.length - 1]
  const entry = byCode.get(id)!
  const previous = trail[trail.length - 2]
  return (
    <ReaderDialog key={id} title={'Diagnostic · ' + id} close={close}>
      <div className="obd-reader">
        {previous && (
          <button className="link" onClick={() => setTrail(trail.slice(0, -1))}>
            <Icon name="arrow-left" size={16} /> Retour à {previous}
          </button>
        )}
        <div className="library-feeds">
          <span className="eyebrow">
            {vehicle ? [vehicle.marque, vehicle.modele, vehicle.plate].filter(Boolean).join(' · ') : 'Code générique'}
          </span>
          <button type="button" className="link" aria-pressed={favorites.has(id)} onClick={() => toggle(id)}>
            <Icon name="star" size={18} />
            {favorites.has(id) ? 'En favori' : 'Ajouter aux favoris'}
          </button>
        </div>
        <h1>{entry.title}</h1>
        <p className="warning">
          Pistes génériques à confirmer avec la procédure du constructeur. Un code seul ne permet pas de désigner une pièce à
          remplacer.
        </p>
        <DiagnosticBody code={id} navigate={(next) => setTrail([...trail, next])} />
        <p className="hint">Source communautaire OBDex · {obdDate.split('-').reverse().join('/')} · CC0</p>
      </div>
    </ReaderDialog>
  )
}

function DiagnosticBody({ code, navigate }: { code: string; navigate: (code: string) => void }) {
  const [detail, setDetail] = useState<Diagnostic>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const summary = summaries[code]
  useEffect(() => {
    let active = true
    diagnostic(code)
      .then((data) => {
        if (active) setDetail(data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [code, attempt])

  const original = detail && (
    <div lang="en">
      <p>{detail.description}</p>
      {detail.symptoms.length > 0 && (
        <>
          <h2 lang="fr">Symptômes possibles</h2>
          <ul>
            {detail.symptoms.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      )}
      {detail.causes.length > 0 && (
        <>
          <h2 lang="fr">Causes possibles</h2>
          <ul>
            {detail.causes.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
  return (
    <>
      {summary && (
        <section>
          <h2>Symptômes possibles</h2>
          <p>{summary.symptoms}</p>
          <h2>Causes possibles</h2>
          <p>{summary.causes}</p>
        </section>
      )}
      {failed ? (
        <div role="alert">
          <p>La fiche détaillée est indisponible. Reconnectez-vous pour actualiser les données de l’application.</p>
          <button
            className="btn soft"
            onClick={() => {
              setFailed(false)
              setAttempt(attempt + 1)
            }}
          >
            Réessayer
          </button>
        </div>
      ) : !detail ? (
        <p role="status">Ouverture de la fiche…</p>
      ) : summary ? (
        <details>
          <summary>Fiche complète en anglais</summary>
          {original}
        </details>
      ) : (
        <section>
          <h2>Fiche en anglais</h2>
          {original}
        </section>
      )}
      {!!detail?.related.length && (
        <section>
          <h2>Codes associés</h2>
          <div className="obd-buttons">
            {detail.related.map((id) => (
              <button key={id} className="btn soft" title={byCode.get(id)?.title} onClick={() => navigate(id)}>
                {id}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
