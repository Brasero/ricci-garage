import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { autodocSearch, categories, partKeyword } from '../src/autodoc'
import { PIECE_STATUS, type Piece } from '../shared/types'
import { db } from '../src/db'
import { saveIntervention } from '../src/repo'
import { exportAll, importAll } from '../src/backup'

vi.mock('../src/sync', () => ({ requestSync: vi.fn() }))

const part = { designation: 'Filtre à huile', reference: ' HU 716/2 x & kit #1 ', quantite: 1, prixAchatCts: 100, prixVenteCts: 250 }

it('transmet uniquement la référence ou la désignation en son absence', () => {
  const data = { ...part, vin: 'VIN privé', plate: 'AA-123-BB' }
  const link = new URL(autodocSearch(partKeyword(data)))
  expect(link.origin + link.pathname).toBe('https://www.auto-doc.fr/search')
  expect([...link.searchParams]).toEqual([['keyword', part.reference.trim()]])
  expect(partKeyword({ ...data, reference: ' ' })).toBe(part.designation)
  expect(autodocSearch('  ')).toBe('https://www.auto-doc.fr/')
  for (const [, keyword] of categories) expect(new URL(autodocSearch(keyword)).searchParams.get('keyword')).toBe(keyword)
})

it('conserve les quatre statuts et les anciennes lignes lors de la restauration', async () => {
  const states = Object.keys(PIECE_STATUS) as (keyof typeof PIECE_STATUS)[]
  const pieces: Piece[] = [...states.map(suivi => ({ ...part, suivi })), part]
  const id = await saveIntervention({
    vehicleId: crypto.randomUUID(), pieces, description: 'Entretien', type: 'vidange', startAt: Date.now(),
    dureeMin: null, statut: 'en_cours', mainOeuvreCts: null, km: null, notes: '',
  })
  const backup = await exportAll()
  await db.interventions.clear()
  await importAll(backup)
  const row = await db.interventions.get(id)
  expect(row?.pieces.map(p => p.suivi)).toEqual(['a_commander', 'commandee', 'recue', 'installee', undefined])
  expect(row?.dirty).toBe(1)
})
