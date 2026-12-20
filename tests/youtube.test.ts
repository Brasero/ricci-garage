import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { youtubeId } from '../src/atelier/youtube'
import { exportAll, importAll } from '../src/backup'
import { db } from '../src/db'
import { saveVehicle, updateVehicleVideo, type VehicleInput } from '../src/repo'

vi.mock('../src/sync', () => ({ requestSync: vi.fn() }))
const id = 'aB2_4-67890'

it('reconnaît les liens YouTube partagés sans les paramètres de suivi', () => {
  for (const link of [
    'https://youtu.be/' + id + '?si=test', 'www.youtube.com/watch?v=' + id + '&t=35',
    'https://m.youtube.com/shorts/' + id, 'https://youtube.com/live/' + id, 'youtube-nocookie.com/embed/' + id,
  ]) expect(youtubeId(link)).toBe(id)
})

it('rejette les autres domaines, playlists et identifiants invalides', () => {
  for (const link of ['youtube.com.example.org/watch?v=' + id, 'youtube.com/playlist?list=' + id,
    'youtu.be/abc', 'javascript:alert(1)', 'https://youtube.com@evil.example/' + id]) expect(youtubeId(link)).toBeNull()
})

it('conserve les vidéos par véhicule lors des modifications et sauvegardes', async () => {
  const car: VehicleInput = {
    clientId: crypto.randomUUID(), marque: 'Renault', modele: 'Clio', country: 'FR', plate: 'AB-123-CD',
    motorisation: 'diesel', motorisationDetail: '', couleur: '', miseEnCirculation: '', vin: '', km: null, dernierCT: '', notes: '',
  }
  const first = await saveVehicle(car)
  const other = await saveVehicle({ ...car, plate: 'EF-456-GH' })
  await updateVehicleVideo(first, id, 'Freins')
  await expect(updateVehicleVideo(first, id, 'Doublon')).rejects.toThrow('déjà liée')
  await saveVehicle({ ...car, notes: 'Révisé' }, await db.vehicles.get(first))
  expect((await db.vehicles.get(other))?.youtubeVideos).toBeUndefined()
  const backup = await exportAll()
  await db.vehicles.clear()
  await importAll(backup)
  expect(await db.vehicles.get(first)).toMatchObject({ youtubeVideos: [{ id, title: 'Freins' }], dirty: 1 })
  await updateVehicleVideo(first, id, null)
  expect((await db.vehicles.get(first))?.youtubeVideos).toEqual([])
})
