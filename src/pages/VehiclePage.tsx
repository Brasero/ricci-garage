import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { checkPlate, couldBecomePlate, detectPlate, PLATE_FORMATS_HELP, validateVin } from '../../shared/plate'
import { MOTORISATIONS, type Motorisation, type Vehicle } from '../../shared/types'
import { db, type Row } from '../db'
import { computeTotals, formatEuros } from '../../shared/money'
import { echeanceName } from './AgendaPage'
import { fmtDateTime, StatusBadge } from '../components/ui'
import { fullName, findVehiclesByPlate, saveVehicle, setVehicleArchived, type VehicleInput } from '../repo'
import { FicheButton } from '../components/FicheButton'
import { Icon } from '../components/Icon'
import { ClientPicker, DateBox, EmptyState, Field, PlateBadge, StaleBanner } from '../components/ui'
import { useToast } from '../components/Toast'
import { useGoBack } from '../useGoBack'
import { useStaleGuard } from '../useStaleGuard'

const BRANDS = ['Alfa Romeo', 'Audi', 'BMW', 'Citroën', 'Cupra', 'Dacia', 'DS', 'Fiat', 'Ford', 'Honda', 'Hyundai', 'Jeep', 'Kia', 'Land Rover', 'Mazda', 'Mercedes-Benz', 'Mini', 'Mitsubishi', 'Nissan', 'Opel', 'Peugeot', 'Porsche', 'Renault', 'Seat', 'Skoda', 'Smart', 'Suzuki', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo']

export function VehiclePage() {
  const { id } = useParams()
  const loaded = useLiveQuery(async () => ({ v: id ? await db.vehicles.get(id) : undefined }), [id])
  if (id && !loaded) return <p className="empty">Chargement…</p>
  if (id && !loaded?.v) return <p className="empty">Véhicule introuvable. <Link to="/vehicules">Retour</Link></p>
  return <VehicleForm key={loaded?.v?.id ?? 'new'} existing={loaded?.v} />
}

const toForm = (v: Vehicle | undefined, clientId: string): VehicleInput => ({
  clientId: v?.clientId ?? clientId,
  marque: v?.marque ?? '',
  modele: v?.modele ?? '',
  motorisation: v?.motorisation ?? 'essence',
  motorisationDetail: v?.motorisationDetail ?? '',
  country: v?.country ?? 'FR',
  plate: v?.plate ?? '',
  couleur: v?.couleur ?? '',
  miseEnCirculation: v?.miseEnCirculation ?? '',
  vin: v?.vin ?? '',
  km: v?.km ?? null,
  dernierCT: v?.dernierCT ?? '',
  notes: v?.notes ?? '',
})

function VehicleForm({ existing }: { existing?: Row<Vehicle> }) {
  const nav = useNavigate()
  const goBack = useGoBack('/vehicules')
  const toast = useToast()
  const [params] = useSearchParams()
  const [f, setF] = useState<VehicleInput>(() => toForm(existing, params.get('client') ?? ''))
  const guard = useStaleGuard(existing, (v) => {
    setF(toForm(v, ''))
    setErrors({})
    setDupes([])
  })
  const [errors, setErrors] = useState<Partial<Record<keyof VehicleInput, string>>>({})
  const [dupes, setDupes] = useState<Row<Vehicle>[]>([])
  const clients = useLiveQuery(() => db.clients.toArray(), [], [])
  const history = useLiveQuery(
    async () => (existing ? (await db.interventions.where('vehicleId').equals(existing.id).filter((i) => !i.deletedAt).toArray()).sort((a, b) => b.startAt - a.startAt) : []),
    [existing?.id],
    [],
  )
  const echeances = useLiveQuery(
    async () => (existing ? (await db.echeances.where('vehicleId').equals(existing.id).filter((e) => !e.deletedAt).toArray()).sort((a, b) => (a.dateDue ?? '9999').localeCompare(b.dateDue ?? '9999')) : []),
    [existing?.id],
    [],
  )
  const nameOf = (cid: string) => fullName(clients.find((c) => c.id === cid))

  const patch = <K extends keyof VehicleInput>(k: K, v: VehicleInput[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    guard.markTouched()
    setDupes([])
  }
  const text = (k: 'marque' | 'modele' | 'motorisationDetail' | 'plate' | 'couleur' | 'miseEnCirculation' | 'vin' | 'dernierCT' | 'notes') =>
    (e: { target: { value: string } }) => patch(k, e.target.value)

  // Détection automatique : le pays suit le format de la plaque saisie ; on ne signale une erreur que si aucun format ne peut correspondre.
  const detected = detectPlate(f.plate)
  const plateImpossible = !!f.plate.trim() && !detected && !couldBecomePlate(f.plate)
  const onPlate = (value: string) => {
    patch('plate', value)
    const d = detectPlate(value)
    if (d) patch('country', d.country)
    setErrors((p) => ({ ...p, plate: undefined }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!f.clientId) errs.clientId = 'Choisissez le propriétaire.'
    if (!f.marque.trim()) errs.marque = 'La marque est obligatoire.'
    if (!f.modele.trim()) errs.modele = 'Le modèle est obligatoire.'
    const pv = checkPlate(f.plate)
    if (!pv.ok) errs.plate = pv.error
    if (f.vin.trim() && !validateVin(f.vin)) errs.vin = 'N° de châssis invalide (17 caractères, sans I, O ni Q).'
    if (f.km !== null && (!Number.isFinite(f.km) || f.km < 0)) errs.km = 'Kilométrage invalide.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    if (dupes.length === 0) {
      const found = await findVehiclesByPlate(f.plate, existing?.id)
      if (found.length) {
        setDupes(found)
        return
      }
    }
    const id = await saveVehicle({ ...f, country: pv.ok ? pv.plate.country : f.country }, existing)
    if (existing) guard.saved((await db.vehicles.get(id))!.updatedAt)
    toast('Véhicule enregistré')
    goBack() // toujours la page précédente
  }

  async function toggleArchive() {
    if (!existing) return
    if (!window.confirm('Archiver ce véhicule ? (récupérable depuis la corbeille)')) return
    await setVehicleArchived(existing.id, true)
    nav('/vehicules', { replace: true })
  }

  const owner = existing ? clients.find((c) => c.id === existing.clientId) : undefined

  const form = (
    <form onSubmit={submit} noValidate className="form">
      <div className="panel">
        <h3><Icon name="users" size={18} /> Propriétaire</h3>
        <ClientPicker value={f.clientId} onChange={(cid) => patch('clientId', cid)} error={errors.clientId} />
        {f.clientId && <Link className="link" to={`/clients/${f.clientId}`}>Voir la fiche du propriétaire <Icon name="chevron-right" size={14} /></Link>}
      </div>

      <div className="panel">
        <h3><Icon name="car" size={18} /> Immatriculation</h3>
        <Field
          label="Immatriculation *"
          error={errors.plate ?? (plateImpossible ? `Format non reconnu. Formats acceptés — ${PLATE_FORMATS_HELP}.` : undefined)}
          hint="Le pays (France ou Luxembourg) est détecté automatiquement d'après le format."
        >
          <input className="plate-input" value={f.plate} onChange={(e) => onPlate(e.target.value)} autoCapitalize="characters" autoComplete="off" />
        </Field>
        {detected && (
          <div className="plate-detect" role="status">
            <PlateBadge vehicle={{ plate: detected.formatted, country: detected.country }} />
            <span>
              <strong>{detected.country === 'LU' ? 'Luxembourg' : 'France'}</strong> détecté
              {detected.kind === 'FNI' ? ' (ancien format)' : ''}
            </span>
          </div>
        )}
      </div>

      <div className="panel">
        <h3><Icon name="wrench" size={18} /> Véhicule</h3>
        <Field label="Marque *" error={errors.marque}>
          <input list="brands" value={f.marque} onChange={text('marque')} />
          <datalist id="brands">{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
        </Field>
        <Field label="Modèle *" error={errors.modele}>
          <input value={f.modele} onChange={text('modele')} />
        </Field>
        <Field label="Motorisation *">
          <select value={f.motorisation} onChange={(e) => patch('motorisation', e.target.value as Motorisation)}>
            {MOTORISATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Précision moteur" hint="Ex. 1.5 dCi 110 ch">
          <input value={f.motorisationDetail} onChange={text('motorisationDetail')} />
        </Field>
        <Field label="Couleur">
          <input value={f.couleur} onChange={text('couleur')} />
        </Field>
      </div>

      <div className="panel">
        <h3><Icon name="clock" size={18} /> Suivi</h3>
        <Field label="1ʳᵉ mise en circulation">
          <input type="date" value={f.miseEnCirculation} onChange={text('miseEnCirculation')} />
        </Field>
        <Field label="Kilométrage actuel" error={errors.km}>
          <input type="number" inputMode="numeric" min={0} value={f.km ?? ''} onChange={(e) => patch('km', e.target.value === '' ? null : Number(e.target.value))} />
        </Field>
        <Field label="Dernier contrôle technique">
          <input type="date" value={f.dernierCT} onChange={text('dernierCT')} />
        </Field>
        <Field label="N° de châssis (VIN)" error={errors.vin}>
          <input value={f.vin} onChange={text('vin')} autoCapitalize="characters" maxLength={17} />
        </Field>
        <Field label="Notes">
          <textarea rows={3} value={f.notes} onChange={text('notes')} />
        </Field>
      </div>

      {dupes.length > 0 && (
        <div className="warning" role="alert">
          <strong>Cette plaque existe déjà :</strong>
          <ul>
            {dupes.map((d) => (
              <li key={d.id}>
                <Link to={`/vehicules/${d.id}`}>{d.marque} {d.modele}</Link> · {nameOf(d.clientId)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button className="btn primary big" type="submit">{dupes.length > 0 ? 'Enregistrer quand même' : 'Enregistrer'}</button>
    </form>
  )

  if (!existing) {
    return (
      <>
        <h1>Nouveau véhicule</h1>
        {form}
      </>
    )
  }

  const motor = MOTORISATIONS.find((m) => m[0] === existing.motorisation)?.[1]
  const facts: [string, string][] = (
    [
      ['Kilométrage', existing.km != null ? `${existing.km.toLocaleString('fr-FR')} km` : ''],
      ['Motorisation', [motor, existing.motorisationDetail].filter(Boolean).join(' · ')],
      ['Dernier CT', existing.dernierCT ? new Date(`${existing.dernierCT}T12:00:00`).toLocaleDateString('fr-FR') : ''],
      ['Mise en circulation', existing.miseEnCirculation ? new Date(`${existing.miseEnCirculation}T12:00:00`).toLocaleDateString('fr-FR') : ''],
      ['Couleur', existing.couleur],
      ['N° de châssis', existing.vin],
    ] as [string, string][]
  ).filter(([, v]) => v.trim())

  return (
    <>
      <div className="hero">
        <div className="hero-main">
          <PlateBadge vehicle={existing} large />
          <h1>{existing.marque} {existing.modele}</h1>
          <span className="sub">
            {owner ? <Link to={`/clients/${owner.id}`}>{fullName(owner)}</Link> : '—'}
          </span>
        </div>
      </div>
      <div className="actions fill">
        <Link className="btn primary" to={`/interventions/nouveau?vehicule=${existing.id}`}><Icon name="wrench" size={18} /> Nouvelle intervention</Link>
        <FicheButton vehicle={existing} owner={owner} />
      </div>
      {guard.stale && <StaleBanner onReload={guard.reloadNow} onKeep={guard.keepMine} />}
      {facts.length > 0 && (
        <div className="facts">
          {facts.map(([label, value]) => (
            <div className="fact" key={label}><span>{label}</span><b>{value}</b></div>
          ))}
        </div>
      )}

      <div className="section-head">
        <h2>Historique<span className="count">{history.length}</span></h2>
        <Link className="btn soft" to={`/interventions/nouveau?vehicule=${existing.id}`}>+ Nouvelle intervention</Link>
      </div>
      {history.map((i) => (
        <Link key={i.id} to={`/interventions/${i.id}`} className="card clickable">
          <DateBox ms={i.startAt} />
          <div className="card-main">
            <strong>{i.description || 'Intervention sans description'}</strong>
            <span className="muted">{i.km != null ? `${i.km.toLocaleString('fr-FR')} km` : fmtDateTime(i.startAt)}</span>
          </div>
          <div className="side">
            <StatusBadge statut={i.statut} />
            <span>{formatEuros(computeTotals(i.pieces, i.mainOeuvreCts).totalCts)}</span>
          </div>
        </Link>
      ))}
      {history.length === 0 && <EmptyState icon="wrench">Aucune intervention pour ce véhicule.</EmptyState>}

      <div className="section-head">
        <h2>Échéances<span className="count">{echeances.length}</span></h2>
        <Link className="btn soft" to={`/echeances/nouveau?vehicule=${existing.id}`}>+ Échéance</Link>
      </div>
      {echeances.map((e) => (
        <Link key={e.id} to={`/echeances/${e.id}`} className="card clickable">
          <span className="avatar av-2" aria-hidden><Icon name="clock" size={20} /></span>
          <div className="card-main">
            <strong>{echeanceName(e)}</strong>
            <span className="muted">{[e.dateDue ? new Date(`${e.dateDue}T12:00:00`).toLocaleDateString('fr-FR') : '', e.kmDue != null ? `${e.kmDue.toLocaleString('fr-FR')} km` : ''].filter(Boolean).join(' · ')}</span>
          </div>
          {e.statut === 'faite' ? <span className="status terminee">Faite</span> : <span className="status en_cours">À faire</span>}
        </Link>
      ))}
      {echeances.length === 0 && <EmptyState icon="clock">Aucune échéance (contrôle technique, vidange…).</EmptyState>}

      <h2>Modifier la fiche</h2>
      {form}

      {existing.ownerHistory.length > 0 && (
        <>
          <h2>Anciens propriétaires</h2>
          <ul className="plain">
            {[...existing.ownerHistory].reverse().map((h, i) => (
              <li key={i}>{nameOf(h.clientId)} <span className="muted">· jusqu'au {new Date(h.until).toLocaleDateString('fr-FR')}</span></li>
            ))}
          </ul>
        </>
      )}
      <button className="btn danger" type="button" onClick={toggleArchive}>Archiver ce véhicule</button>
    </>
  )
}
