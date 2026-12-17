import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, Suspense, useRef, useState } from 'react'
import { ReaderDialog } from '../components/DocumentationButton'
import { Icon } from '../components/Icon'
import { db, type Manual } from '../db'
import { normalizeText } from '../../shared/text'

const PdfReader = lazy(() => import('./PdfReader'))

export function Manuals({ vehicleId, query }: { vehicleId: string; query: string }) {
  const manuals = useLiveQuery(() => db.manuals.where('vehicleId').equals(vehicleId).toArray(), [vehicleId], [])
  const [reading, setReading] = useState<Manual>()
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  async function add(file: File) {
    setError('')
    try {
      if (!(await file.slice(0, 1024).text()).includes('%PDF-')) {
        setError('Choisissez un fichier PDF.')
        return
      }
      const manual = { id: crypto.randomUUID(), vehicleId, name: file.name, file }
      await db.manuals.add(manual)
      setReading(manual)
    } catch {
      setError('Impossible de conserver ce fichier. Vérifiez l’espace disponible sur l’appareil.')
    }
  }

  return (
    <section className="manuals">
      <div className="library-feeds">
        <strong>PDF du véhicule</strong>
        <button className="btn soft" onClick={() => input.current?.click()}>
          Ajouter un PDF
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void add(file)
            e.target.value = ''
          }}
        />
      </div>
      <p className="hint">Vos manuels et schémas autorisés restent sur cet appareil, sans sauvegarde. Conservez les originaux.</p>
      {error && <p role="alert">{error}</p>}
      {manuals
        .filter((m) => normalizeText(m.name).includes(normalizeText(query)))
        .map((m) => (
          <button key={m.id} className="link" onClick={() => setReading(m)}>
            <Icon name="book" size={17} />
            {m.name}
          </button>
        ))}
      {reading && (
        <ReaderDialog title={reading.name} close={() => setReading(undefined)}>
          <Suspense fallback={<p role="status">Ouverture…</p>}>
            <PdfReader manual={reading} />
          </Suspense>
          <button
            className="link"
            onClick={async () => {
              if (!confirm('Supprimer ce PDF de cet appareil ?')) return
              try {
                await db.manuals.delete(reading.id)
                setReading(undefined)
                setError('')
              } catch {
                setError('Suppression impossible.')
                setReading(undefined)
              }
            }}
          >
            Supprimer de l’appareil
          </button>
        </ReaderDialog>
      )}
    </section>
  )
}
