import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { codes, filterEntries, guides, guidesFor } from '../src/atelier/catalogue'
import { campaigns, feedKey, parseFeed, refresh } from '../src/atelier/recalls'
import { db } from '../src/db'

describe('Bibliothèque hors ligne', () => {
  it('trouve le code lu sur la valise malgré espaces, tirets et casse', () => {
    expect(codes.length).toBeGreaterThan(9000)
    expect(filterEntries(codes, 'p-0420').map((x) => x.id)).toEqual(['P0420'])
    expect(filterEntries(codes, 'P 0420')[0].title).toContain('catalyseur')
    expect(filterEntries(codes, 'debitmetre').map((x) => x.id)).toContain('P0101')
  })

  it('propose la notice correspondant à la première immatriculation quand le constructeur publie ses périodes', () => {
    const editions = (date: string, model = 'Clio V') =>
      guidesFor('Renault', model, date)
        .filter((g) => g.edition)
        .map((g) => g.edition?.from)
    expect(editions('2025-03-16')).toEqual(['2023-06-02'])
    expect(editions('2025-03-17')).toEqual(['2025-03-17'])
    expect(editions('2026-03-17', 'Clio V 1.5 dCi')).toEqual(['2026-03-17'])
    expect(editions('2021-01-02')).toEqual(['2018-12-18'])
    expect(editions('2026-04-15', 'Clio VI')).toEqual(['2026-01-12'])
    expect(editions('')).toHaveLength(5)
    expect(guidesFor('Tesla', 'Modèle 3')[0].id).toBe('tesla-3')
  })

  it('isole marque et modèle, tout en gardant les sources multimarques', () => {
    const ids = (make: string, model: string) => guidesFor(make, model).map((r) => r.id)
    expect(ids('VW', 'Golf VII')).toContain('model-vw/golf')
    expect(ids('CITROEN', 'C3')).toContain('model-citroen/c3')
    expect(ids('Peugeot', '2008')).not.toContain('model-peugeot/208')
    expect(ids('Renault', 'Clio V')).not.toContain('model-renault/megane')
    expect(ids('Inconnue', '')).toContain('hella')
    expect(new Set(guides.map((x) => x.id)).size).toBe(guides.length)
  })
})

const european = {
  alert_number: 'SR/00746/26',
  product_brand: 'Renault',
  product_name: 'CLIO V',
  alert_date: '2026-03-13',
  alert_type: ['Blessures'],
  rapex_url: 'https://ec.europa.eu/safety-gate-alerts/screen/webReport/alertDetail/123',
}
const french = {
  numero_fiche: 'sr/00746/26',
  date_publication: '2026-05-12T08:21:39+00:00',
  marque_produit: 'renault',
  modeles_ou_references: 'clio v',
  lien_vers_la_fiche_rappel: 'https://rappel.conso.gouv.fr/fiche-rappel/47607/rapex',
}

describe('Alertes publiques', () => {
  afterEach(async () => {
    vi.unstubAllGlobals()
    await db.meta.clear()
  })

  it('regroupe les références communes sans perdre les alertes exclusives à une source', () => {
    const eu = parseFeed('Safety Gate', [european, { ...european, alert_number: 'A/2', product_name: 'Scénic' }])
    const fr = parseFeed('RappelConso', [french, { ...french, numero_fiche: 'Z/1', marque_produit: 'VW' }])
    const list = campaigns(eu, fr, 'Renault', 'Clio 5')
    expect(list).toHaveLength(2)
    expect(list[0].also?.url).toBe(french.lien_vers_la_fiche_rappel)
    expect(list[0].suggested).toBe(true)
    expect(list[1].suggested).toBe(false)
    expect(campaigns(eu, fr, 'Volkswagen', 'Golf').map((r) => r.ref)).toEqual(['Z/1'])
  })

  it('conserve le motif, le code et les mesures pour la lecture hors connexion', () => {
    const eu = parseFeed('Safety Gate', [{ ...european, product_recall_code: '0F30', measures_country: ['A', 'B'] }])
    const fr = parseFeed('RappelConso', [{ ...french, motif_rappel: 'Un défaut', conduites_a_tenir_par_le_consommateur: 'A|B' }])
    const [entry] = campaigns(eu, fr, 'Renault', 'Clio')
    expect(entry.fields).toEqual([
      ['Code de campagne', '0F30'],
      ['Mesures', 'A\nB'],
    ])
    expect(entry.also?.fields).toEqual([
      ['Motif du rappel', 'Un défaut'],
      ['Conduite à tenir', 'A\nB'],
    ])
  })

  it('écarte les liens tiers et les lignes sans référence', () => {
    expect(parseFeed('Safety Gate', [{ ...european, rapex_url: 'https://ec.europa.eu.example.org/1' }, {}])).toEqual([])
    expect(parseFeed('RappelConso', [{ ...french, lien_vers_la_fiche_rappel: 'javascript:alert(1)' }])).toEqual([])
  })

  it('mutualise les téléchargements et garde le dernier relevé si le suivant est inutilisable', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json([french]))
      .mockResolvedValueOnce(Response.json([]))
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', request)
    const snapshot = () => db.meta.get(feedKey('RappelConso'))
    await Promise.all([refresh('RappelConso', false), refresh('RappelConso', false)])
    const saved = await snapshot()
    expect(saved?.value).toMatchObject({ rows: [{ ref: 'SR/00746/26' }] })
    await refresh('RappelConso', false)
    expect(request).toHaveBeenCalledTimes(1)
    await expect(refresh('RappelConso', true)).rejects.toThrow('incomplet')
    await expect(refresh('RappelConso', true)).rejects.toThrow('offline')
    expect(await snapshot()).toEqual(saved)
  })
})
