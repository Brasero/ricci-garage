import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PIECE_STATUS, type Piece } from '../../shared/types'
import { autodocHome, autodocSearch, categories, partKeyword } from '../autodoc'
import { db } from '../db'
import { ReaderDialog } from './DocumentationButton'
import { Icon } from './Icon'

const external = { target: '_blank', rel: 'noopener noreferrer' }
type Part = Pick<Piece, 'reference' | 'designation' | 'suivi'>

function Copy({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState('')
  return <button type="button" className="btn" onClick={async () => {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('Copié')
    } catch {
      window.prompt('Copiez ce texte manuellement', value)
    }
  }} onBlur={() => setMessage('')}>{message || 'Copier ' + label}</button>
}

export function PartSearch({ part }: { part: Part }) {
  const term = partKeyword(part)
  if (!term) return null
  return <div className="parts-actions">
    <a className="btn soft" href={autodocSearch(term)} {...external}>
      <Icon name="external" size={16} /> Chercher sur AUTODOC
    </a>
    <Copy key={term} value={term} label={part.reference.trim() ? 'la référence' : 'le nom'} />
  </div>
}

export function AutodocButton({ vehicleId, parts }: { vehicleId: string; parts: Part[] }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="btn soft" type="button" onClick={() => setOpen(true)}>
      <Icon name="cart" size={18} /> Pièces AUTODOC
    </button>
    {open && <ReaderDialog title="Pièces AUTODOC France" close={() => setOpen(false)}>
      <PartFinder key={vehicleId} vehicleId={vehicleId} parts={parts} />
    </ReaderDialog>}
  </>
}

function PartFinder({ vehicleId, parts }: { vehicleId: string; parts: Part[] }) {
  const vehicle = useLiveQuery(() => db.vehicles.get(vehicleId), [vehicleId])
  const [query, setQuery] = useState('')
  const tracked = parts.filter(p => p.suivi && Object.hasOwn(PIECE_STATUS, p.suivi) && p.suivi !== 'installee' && partKeyword(p))
  return <div className="parts-finder">
    {vehicle && <section className="panel">
      <h3>{vehicle.marque} {vehicle.modele} · {vehicle.motorisationDetail || vehicle.motorisation}</h3>
      <div className="parts-actions"><strong>{vehicle.plate}</strong><Copy value={vehicle.plate} label="la plaque" /></div>
      {vehicle.vin && <div className="parts-actions"><span>{vehicle.vin}</span><Copy value={vehicle.vin} label="le VIN" /></div>}
    </section>}
    <section className="panel">
      <label className="field">Référence ou nom de pièce
        <input type="search" value={query} placeholder="Ex. HU 716/2 x" onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation()
            if (query.trim()) window.open(autodocSearch(query), '_blank', 'noopener,noreferrer')
          } }} />
      </label>
      <PartSearch part={{ designation: '', reference: query }} />
      <div className="parts-actions">
        {categories.map(([label, keyword]) => <a key={label} onClick={() => setQuery(keyword)} className="btn soft" href={autodocSearch(keyword)} {...external}>{label}</a>)}
      </div>
      <p className="hint">Seul le terme recherché est transmis. Sélectionnez le véhicule et vérifiez la compatibilité sur AUTODOC avant de commander. Si la recherche ne s’ouvre pas, copiez la référence et collez-la sur le site.</p>
      <a className="btn primary" href={autodocHome} {...external}>Ouvrir AUTODOC France <Icon name="external" size={16} /></a>
    </section>
    {tracked.length > 0 && <section className="panel">
      <h3>Pièces en suivi</h3>
      {tracked.map((p, index) => <div className="piece" key={index}>
        <strong>{[p.designation, p.reference].filter(Boolean).join(' · ')}</strong>
        <span className="part-state" data-state={p.suivi}>{p.suivi && PIECE_STATUS[p.suivi]}</span>
        <PartSearch part={p} />
      </div>)}
    </section>}
  </div>
}
