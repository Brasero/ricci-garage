import { describe, expect, it } from 'vitest'
import { guidesFor } from '../src/atelier/catalogue'
import { editions, interactiveGuide, noticeModels, preferredKey } from '../src/atelier/notices'
import renaultDacia from '../src/atelier/renault-dacia.json'
import catalogue from '../src/atelier/notices.json'

const notices = (make: string, model: string, date = '') => guidesFor(make, model, date).filter((g) => g.edition)
describe('Sélection des notices constructeur', () => {
  it('ne propose le guide interactif Citroën que si le navigateur prend en charge XSLT', () => {
    const url = catalogue.find((row) => row.brand === 'Citroën' && row.web)!.web!
    expect(interactiveGuide('Citroën', url, false)).toBeUndefined()
    expect(interactiveGuide('Citroën', url, true)).toBe(url)
    expect(notices('Citroën', 'C3 III', '2021-06-01')[0].url).toMatch(/\.pdf$/)
  })

  it('limite les liens aux domaines officiels et contrôle chaque période', () => {
    const sites: Record<string, string> = {
      Renault: 'https://www.user-manual.renault.com/sites/renault/files/',
      Dacia: 'https://www.user-manual.dacia.com/sites/dacia/files/',
      Peugeot: 'https://public.servicebox.peugeot.com/APddb/modeles/',
      Citroën: 'https://service.citroen.com/ACddb/modeles/',
      DS: 'https://service.dsautomobiles.com/DSddb/modeles/',
    }
    expect(catalogue.length).toBeGreaterThan(200)
    expect(new Set(catalogue.map((row) => row.pdf)).size).toBe(catalogue.length)
    expect(renaultDacia.length).toBeGreaterThan(130)
    for (const row of [...catalogue, ...renaultDacia]) {
      expect(new URL(row.pdf).href.startsWith(sites[row.brand])).toBe(true)
      expect(row.pdf).toMatch(/\.pdf$/i)
      if ('web' in row && row.web) expect(new URL(row.web).href.startsWith(sites[row.brand])).toBe(true)
      expect(new Date(row.from).toISOString().slice(0, 10)).toBe(row.from)
      if (row.to) {
        expect(new Date(row.to).toISOString().slice(0, 10)).toBe(row.to)
        expect(row.to >= row.from).toBe(true)
      }
    }
  })
  it('trouve chaque édition au début de sa période en utilisant sa marque et son modèle', () => {
    for (const entry of editions) {
      const label = [entry.model, entry.edition?.generation].filter(Boolean).join(' ')
      expect(
        notices(entry.brand!, label, entry.edition!.from).some((n) => n.id === entry.id),
        entry.title,
      ).toBe(true)
    }
  })
  it('sépare les générations connues, sans prendre la cylindrée pour une génération', () => {
    const date = '2021-05-04'
    expect(notices('Peugeot', '208 1.2 PureTech', date).map((g) => g.edition?.generation)).toEqual(['II', 'I'])
    expect(notices('Peugeot', '208 II 1,2 PureTech', date)).toHaveLength(1)
    expect(notices('Peugeot', '208 2', date)[0].edition?.generation).toBe('II')
    expect(notices('Peugeot', '208 II', '2018-01-01')).toHaveLength(0)
    expect(notices('Peugeot', 'e-208 II', date)[0].edition?.from).toBe('2020-12-01')
    expect(notices('Peugeot', '2008', date).every((g) => g.model === '2008')).toBe(true)
    expect(notices('Renault', 'Clio V phase 1')).toHaveLength(1)
  })
  it('distingue phases, générations accolées et modèles numériques Renault', () => {
    expect(notices('Renault', 'Clio5 1.5 dCi', '2023-06-01').map((g) => g.edition?.phase)).toEqual([1])
    expect(notices('Renault', 'Clio V', '2023-06-02').map((g) => g.edition?.phase)).toEqual([2])
    expect(notices('Renault', 'Clio V ph.1', '2023-06-02')).toHaveLength(0)
    expect(notices('Renault', 'ClioIV ph2').map((g) => g.model)).toEqual(['Clio'])
    expect(notices('Renault', 'Megane 4', '2025-01-31').map((g) => g.model)).toEqual(['Mégane'])
    expect(notices('Renault', 'Renault 5 E-Tech', '2025-01-31').map((g) => g.model)).toEqual(['5'])
    expect(notices('Renault', 'R4', '2025-01-31').map((g) => g.model)).toEqual(['4'])
    expect(notices('Renault', 'Clio 1.5 dCi', '2021-01-01')[0].edition?.generation).toBe('V')
  })
  it('conserve les périodes Dacia qui se chevauchent sauf si la génération est renseignée', () => {
    const date = '2024-06-02'
    expect(notices('Dacia', 'Duster', date).map((g) => g.edition?.generation)).toEqual(['III', 'II'])
    expect(notices('Dacia', 'Duster2', date).map((g) => g.edition?.generation)).toEqual(['II'])
    expect(notices('Dacia', 'Sandero Stepway 3', '2022-01-01').map((g) => g.edition?.generation)).toEqual(['III'])
    expect(notices('Dacia', 'Logan MCV')[0].edition?.variant).toBe('MCV')
  })
  it('classe les variantes selon le moteur de la fiche et respecte la version explicite', () => {
    const date = '2026-03-10'
    const variants = (motor: 'electrique' | 'diesel') =>
      guidesFor('Renault', 'Kangoo III', date, motor)
        .filter((g) => g.edition)
        .map((g) => g.edition?.variant)
    expect(variants('electrique')).toEqual(['E-Tech électrique', 'thermique'])
    expect(variants('diesel')).toEqual(['thermique', 'E-Tech électrique'])
    expect(notices('Renault', 'Kangoo III dCi', date).map((g) => g.edition?.variant)).toEqual(['thermique'])
    expect(notices('Renault', 'Kangoo Z.E.').map((g) => g.edition?.variant)).toEqual(['Z.E.'])
    expect(notices('Renault', 'Kangoo E-Tech', date).map((g) => g.edition?.variant)).toEqual(['E-Tech électrique'])
    expect(notices('Renault', 'Kadjar 2').map((g) => g.edition?.phase)).toEqual([2])
    expect(notices('Renault', 'Mégane III Cabriolet').map((g) => g.edition?.variant)).toEqual(['Cabriolet'])
  })
  it('applique les deux bornes et garde les autres éditions si la date est absente', () => {
    expect(notices('Peugeot', '208 II', '2023-10-31')[0].edition?.from).toBe('2020-12-01')
    expect(notices('Peugeot', '208 II', '2023-11-01')[0].edition?.from).toBe('2023-11-01')
    expect(notices('Peugeot', '208 II').length).toBeGreaterThan(1)
    expect(notices('Peugeot', '208 II', '2021')).toEqual(notices('Peugeot', '208 II'))
  })
  it('distingue les variantes proches et les noms de marques abrégés', () => {
    const models = (name: string) => new Set(notices('CITROEN', name).map((n) => n.model))
    expect(models('C3 Air Cross')).toEqual(new Set(['C3 Aircross']))
    expect(models('C3Picasso')).toEqual(new Set(['C3 Picasso']))
    expect(models('C4 Cactus')).toEqual(new Set(['C4 Cactus']))
    expect(models('C4 SpaceTourer')).toEqual(new Set())
    expect(models('C4 X')).toEqual(new Set())
    expect(models('C3 III')).toEqual(new Set(['C3']))
    expect(notices('DS Automobiles', 'DS7 Crossback', '2021-06-01')).toHaveLength(1)
    expect(notices('DS', '7', '2021-06-01')).toHaveLength(1)
    expect(noticeModels('Citroën')).toContain('Jumper')
    expect(noticeModels('Peugeot')).not.toContain('Jumper')
  })
  it('préserve les favoris Clio et sépare les préférences entre véhicules', () => {
    expect(notices('Renault', 'Clio 5', '2024-01-01')[0].id).toBe('notice-clio-5-2023-06-02')
    expect(preferredKey('A')).not.toBe(preferredKey('B'))
  })
})
