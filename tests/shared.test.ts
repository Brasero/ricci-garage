import { describe, expect, it } from 'vitest'
import { checkPlate, couldBecomePlate, detectCountry, detectPlate, formatPlate, normalizePlate, validatePlate, validateVin } from '../shared/plate'
import { normalizePhone, validateEmail, validatePhone } from '../shared/phone'
import { searchAll } from '../shared/search'
import { deviceAccepts, serverAccepts } from '../shared/sync'
import type { Client, Vehicle } from '../shared/types'

describe('plaques', () => {
  it('normalise', () => {
    expect(normalizePlate('ab-123-cd')).toBe('AB123CD')
    expect(normalizePlate(' ab 1234 ')).toBe('AB1234')
  })
  it('LU : 2 lettres + 4 chiffres', () => {
    expect(validatePlate('LU', 'AB 1234').ok).toBe(true)
    expect(validatePlate('LU', 'ab1234').ok).toBe(true)
    for (const bad of ['A 1234', 'AB 123', 'AB 12345', 'ABC 123', '1234 AB', 'AB-123-CD', '']) {
      expect(validatePlate('LU', bad).ok, bad).toBe(false)
    }
  })
  it('FR : SIV et ancien format', () => {
    expect(validatePlate('FR', 'AB-123-CD').ok).toBe(true)
    expect(validatePlate('FR', 'ab123cd').ok).toBe(true)
    expect(validatePlate('FR', '123 ABC 45').ok).toBe(true)
    expect(validatePlate('FR', '1234 AB 2A').ok).toBe(true)
    for (const bad of ['AB 1234', 'A-123-CD', 'AB-12-CD', 'AB-123-C', '']) {
      expect(validatePlate('FR', bad).ok, bad).toBe(false)
    }
  })
  it('formate', () => {
    expect(formatPlate('FR', 'ab123cd')).toBe('AB-123-CD')
    expect(formatPlate('LU', 'ab1234')).toBe('AB 1234')
    expect(formatPlate('FR', '123abc45')).toBe('123 ABC 45')
    expect(formatPlate('FR', '1234ab2a')).toBe('1234 AB 2A')
  })
  it("détecte le pays d'après le format, sans ambiguïté", () => {
    expect(detectCountry('AB 1234')).toBe('LU')
    expect(detectCountry('ab1234')).toBe('LU')
    expect(detectCountry(' ab-1234 ')).toBe('LU')
    expect(detectCountry('AB-123-CD')).toBe('FR')
    expect(detectCountry('ab123cd')).toBe('FR')
    expect(detectCountry('123 ABC 45')).toBe('FR')
    expect(detectCountry('1234 AB 2A')).toBe('FR')
    expect(detectCountry('12 A 971')).toBe('FR')
    expect(detectPlate('ab123cd')).toMatchObject({ country: 'FR', kind: 'SIV', formatted: 'AB-123-CD' })
    expect(detectPlate('123abc45')).toMatchObject({ country: 'FR', kind: 'FNI', formatted: '123 ABC 45' })
    expect(detectPlate('ab1234')).toMatchObject({ country: 'LU', kind: 'LU', formatted: 'AB 1234' })
  })
  it('les formats français et luxembourgeois ne se chevauchent jamais (essais aléatoires)', () => {
    const alphabet = 'AB2C9D1E7FG0'.split('')
    let seed = 12345
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
    let seen = { FR: 0, LU: 0 }
    for (let i = 0; i < 40000; i++) {
      const len = 4 + Math.floor(rnd() * 5)
      let s = ''
      for (let k = 0; k < len; k++) s += alphabet[Math.floor(rnd() * alphabet.length)]
      const fr = validatePlate('FR', s).ok
      const lu = validatePlate('LU', s).ok
      expect(fr && lu, s).toBe(false)
      if (fr) seen.FR++
      if (lu) seen.LU++
    }
    expect(seen.FR).toBeGreaterThan(20)
    expect(seen.LU).toBeGreaterThan(20)
  })
  it('checkPlate : accepte tout format reconnu, ne refuse que le reste', () => {
    for (const ok of ['AB 1234', 'ab1234', 'AB-123-CD', '123 ABC 45', '1234 AB 2B']) expect(checkPlate(ok).ok, ok).toBe(true)
    const luCheck = checkPlate('ab 1234')
    expect(luCheck.ok && luCheck.plate.country).toBe('LU')
    for (const bad of ['', 'AB 123', 'AB 12345', 'ABC 123', 'ABC-123-DE', 'A-123-CD', 'AB-12-CD', '1234', '12-AB', 'AB1234CD', 'ZZ ZZ ZZ']) {
      expect(checkPlate(bad).ok, bad).toBe(false)
    }
    const empty = checkPlate('  ')
    expect(!empty.ok && empty.error).toMatch(/obligatoire/)
    const bad = checkPlate('XYZ')
    expect(!bad.ok && bad.error).toMatch(/Format non reconnu/)
  })
  it("couldBecomePlate : signale seulement ce qui ne pourra jamais devenir une plaque", () => {
    for (const ok of ['', 'A', 'AB', 'AB1', 'AB12', 'AB123', 'AB123C', 'AB1234', '1', '123', '123A', '123AB', '123ABC', '123ABC4', '1234AB2', '1234AB2A', '12A97']) {
      expect(couldBecomePlate(ok), ok).toBe(true)
    }
    for (const dead of ['ABC', 'ABCD', 'AB12345', 'AB123CDE', '12345', 'AB1234C', 'A1', '1234ABCD', '123ABC999']) {
      expect(couldBecomePlate(dead), dead).toBe(false)
    }
  })
  it('VIN', () => {
    expect(validateVin('WVWZZZ1JZXW000001')).toBe(true)
    expect(validateVin('WVWZZZ1JZXW00000I')).toBe(false) // I interdit
    expect(validateVin('123')).toBe(false)
  })
})

describe('téléphone / email', () => {
  it('normalise et valide', () => {
    expect(normalizePhone('+352 621 123 456')).toBe('+352621123456')
    expect(normalizePhone('0033 6 12 34 56 78')).toBe('+33612345678')
    expect(normalizePhone('06 12 34 56 78')).toBe('0612345678')
    expect(validatePhone('06 12 34 56 78').ok).toBe(true)
    expect(validatePhone('123').ok).toBe(false)
    expect(validatePhone('').ok).toBe(false)
  })
  it('email', () => {
    expect(validateEmail('a@b.lu')).toBe(true)
    expect(validateEmail('a@b')).toBe(false)
  })
})

const now = 1_000
const client = (id: string, nom: string, prenom: string, telephone = '0612345678'): Client => ({
  id, nom, prenom, telephone, email: '', notes: '', createdAt: now, updatedAt: now, deletedAt: null,
})
const vehicle = (id: string, clientId: string, marque: string, modele: string, plate: string): Vehicle => ({
  id, clientId, marque, modele, motorisation: 'diesel', motorisationDetail: '', country: 'FR',
  plate, plateNorm: normalizePlate(plate), couleur: '', miseEnCirculation: '', vin: '', km: null,
  dernierCT: '', notes: '', ownerHistory: [], createdAt: now, updatedAt: now, deletedAt: null,
})

describe('recherche globale', () => {
  const clients = [client('c1', 'Dupont', 'Éloïse'), client('c2', 'Martin', 'Paul', '+352 621 123 456')]
  const vehicles = [
    vehicle('v1', 'c1', 'Volkswagen', 'Golf', 'AB-123-CD'),
    vehicle('v2', 'c2', 'Renault', 'Clio', 'XY 9876'),
  ]
  const ids = (q: string) => searchAll(q, clients, vehicles).vehicles.map((h) => h.vehicle.id)

  it('par plaque, avec ou sans séparateurs', () => {
    expect(ids('ab123cd')).toEqual(['v1'])
    expect(ids('AB-123-CD')).toEqual(['v1'])
    expect(ids('xy 9876')).toEqual(['v2'])
  })
  it('retrouve une fiche par VIN seul ou combiné au modèle', () => {
    const cars = [{ ...vehicles[0], vin: 'WVWZZZ1KZBW000001', plate: '', plateNorm: '' }, vehicles[1]]
    const hits = (q: string) => searchAll(q, clients, cars).vehicles.map((h) => h.vehicle.id)
    expect(hits('wvwzzz1kzbw000001')).toEqual(['v1'])
    expect(hits('Golf 000001')).toEqual(['v1'])
    expect(hits('Clio 000001')).toEqual([])
  })
  it('par marque et modèle', () => {
    expect(ids('golf')).toEqual(['v1'])
    expect(ids('renault clio')).toEqual(['v2'])
  })
  it('par propriétaire, accents et ordre indifférents', () => {
    expect(ids('eloise')).toEqual(['v1'])
    expect(ids('paul martin')).toEqual(['v2'])
    expect(ids('dupont golf')).toEqual(['v1'])
  })
  it('par téléphone', () => {
    expect(ids('621123')).toEqual(['v2'])
  })
  it('ignore les archivés', () => {
    const archived = clients.map((c) => (c.id === 'c1' ? { ...c, deletedAt: 5 } : c))
    expect(searchAll('golf', archived, vehicles).vehicles).toEqual([])
  })
  it('requête vide', () => {
    expect(ids('  ')).toEqual([])
  })
})

describe('fusion', () => {
  it('serveur : le plus récent gagne, égalité idempotente', () => {
    expect(serverAccepts(null, 1)).toBe(true)
    expect(serverAccepts(5, 6)).toBe(true)
    expect(serverAccepts(5, 5)).toBe(true)
    expect(serverAccepts(5, 4)).toBe(false)
  })
  it('appareil : garde le local en attente plus récent', () => {
    expect(deviceAccepts(undefined, 1)).toBe(true)
    expect(deviceAccepts({ updatedAt: 9, dirty: 1 }, 5)).toBe(false)
    expect(deviceAccepts({ updatedAt: 9, dirty: 1 }, 9)).toBe(true)
    expect(deviceAccepts({ updatedAt: 9, dirty: 0 }, 5)).toBe(true)
  })
})

import { computeTotals, eurosToInput, formatDuree, formatEuros, parseEuros } from '../shared/money'
import { searchInterventions } from '../shared/search'
import type { Intervention } from '../shared/types'

describe('montants', () => {
  it('lit les euros en centimes', () => {
    expect(parseEuros('12,50')).toBe(1250)
    expect(parseEuros('12.5')).toBe(1250)
    expect(parseEuros('1 200,5 €')).toBe(120050)
    expect(parseEuros('0,1')).toBe(10)
    expect(parseEuros('')).toBeNull()
    expect(parseEuros('abc')).toBeNull()
    expect(parseEuros('-5')).toBeNull()
    expect(parseEuros('1,234')).toBeNull()
  })
  it('affiche', () => {
    expect(eurosToInput(1250)).toBe('12,50')
    expect(eurosToInput(null)).toBe('')
    expect(formatEuros(1250).replace(/\s/g, ' ')).toMatch(/12,50 €/)
  })
  it('calcule totaux et marge (pièces à la vente + main d’œuvre libre)', () => {
    const t = computeTotals(
      [
        { designation: 'Filtre', reference: 'F1', quantite: 1, prixAchatCts: 800, prixVenteCts: 1500 },
        { designation: 'Huile', reference: '', quantite: 4.5, prixAchatCts: 900, prixVenteCts: 1400 },
      ],
      6000,
    )
    expect(t.piecesVenteCts).toBe(1500 + 6300)
    expect(t.piecesAchatCts).toBe(800 + 4050)
    expect(t.margePiecesCts).toBe(7800 - 4850)
    expect(t.totalCts).toBe(7800 + 6000)
    expect(computeTotals([], null).totalCts).toBe(0)
  })
  it('durée', () => {
    expect(formatDuree(135)).toBe('2 h 15')
    expect(formatDuree(45)).toBe('45 min')
    expect(formatDuree(120)).toBe('2 h')
    expect(formatDuree(null)).toBe('—')
  })
})

describe('recherche interventions', () => {
  const inter = (id: string, vehicleId: string, description: string, piece = ''): Intervention => ({
    id, vehicleId, startAt: 1, dureeMin: null, km: null, type: 'vidange', description,
    pieces: piece ? [{ designation: piece, reference: '', quantite: 1, prixAchatCts: 0, prixVenteCts: 0 }] : [],
    mainOeuvreCts: null, statut: 'terminee', notes: '', createdAt: 1, updatedAt: 1, deletedAt: null,
  })
  const cs = [client('c1', 'Dupont', 'Éloïse')]
  const vs = [vehicle('v1', 'c1', 'Volkswagen', 'Golf', 'AB-123-CD')]
  it('trouve par description, pièce et véhicule', () => {
    const list = [inter('i1', 'v1', 'Remplacement courroie', 'Kit distribution'), inter('i2', 'v1', 'Vidange moteur')]
    const ids = (q: string) => searchInterventions(q, list, vs, cs).map((h) => h.intervention.id)
    expect(ids('courroie')).toEqual(['i1'])
    expect(ids('distribution')).toEqual(['i1'])
    expect(ids('moteur golf')).toEqual(['i2'])
    expect(ids('ab123cd').sort()).toEqual(['i1', 'i2'])
  })
  it('ignore archivés', () => {
    expect(searchInterventions('golf', [{ ...inter('i1', 'v1', 'x'), deletedAt: 3 }], vs, cs)).toEqual([])
  })
})
