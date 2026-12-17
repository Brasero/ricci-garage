import { useState } from 'react'
import { brands } from '../../shared/brands'
import type { Vehicle } from '../../shared/types'
import { Field } from '../components/ui'
import { db } from '../db'

export const lastVehicleKey = 'atelier:dernier-vehicule'
export const profileKey = (id: string) => 'atelier:profil:' + id
export type Profile = Pick<Vehicle, 'marque' | 'modele'>

export function vehicleContext(vehicle: Vehicle, profile?: Profile): Vehicle {
  return {
    ...vehicle,
    marque: vehicle.marque?.trim() || profile?.marque || '',
    modele: vehicle.modele?.trim() || profile?.modele || '',
  }
}

export function VehicleDetails({ vehicle, change }: { vehicle: Vehicle; change?: () => void }) {
  const [message, setMessage] = useState('')
  const model = [vehicle.marque, vehicle.modele].filter(Boolean).join(' ')
  const items = [
    ['la plaque', vehicle.plate],
    ['le VIN', vehicle.vin],
    ['le modèle', model],
  ]
  return (
    <div className="card">
      <div className="card-main">
        <div className="library-feeds">
          <strong>{model || 'Véhicule du garage'}</strong>
          {change && (
            <button className="link" onClick={change}>
              Changer
            </button>
          )}
        </div>
        <span>
          {[vehicle.plate, vehicle.motorisationDetail, vehicle.miseEnCirculation?.split('-').reverse().join('/')]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {vehicle.vin && <span>VIN {vehicle.vin}</span>}
        <div className="library-sources">
          {items.map(
            ([name, value]) =>
              value && (
                <button
                  key={name}
                  className="link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(value)
                      setMessage('Copié · ' + value)
                    } catch {
                      setMessage('Copiez manuellement ' + value)
                    }
                  }}
                >
                  Copier {name}
                </button>
              ),
          )}
        </div>
        {message && <span role="status">{message}</span>}
      </div>
    </div>
  )
}

export function MissingDetails({ original, vehicle }: { original: Vehicle; vehicle: Vehicle }) {
  const [make, setMake] = useState(vehicle.marque)
  const [model, setModel] = useState(vehicle.modele)
  const [message, setMessage] = useState('')
  if (original.marque?.trim() && original.modele?.trim()) return null
  return (
    <details>
      <summary>Compléter les filtres de ce véhicule</summary>
      <p>
        La recherche par plaque ou VIN se limite aux fiches du garage. Renseignez les informations manquantes une fois sur cet
        appareil.
      </p>
      {!original.marque?.trim() && (
        <Field label="Marque">
          <select value={make} onChange={(e) => setMake(e.target.value)}>
            <option value="">Toutes les marques</option>
            {brands.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </Field>
      )}
      {!original.modele?.trim() && (
        <Field label="Modèle">
          <input value={model} onChange={(e) => setModel(e.target.value)} />
        </Field>
      )}
      <button
        className="btn soft"
        onClick={async () => {
          try {
            await db.meta.put({
              key: profileKey(vehicle.id),
              value: { marque: original.marque?.trim() ? '' : make, modele: original.modele?.trim() ? '' : model.trim() },
            })
            setMessage('Filtres enregistrés.')
          } catch {
            setMessage('Impossible d’enregistrer les filtres.')
          }
        }}
      >
        Mémoriser
      </button>
      <span role="status">{message}</span>
    </details>
  )
}
