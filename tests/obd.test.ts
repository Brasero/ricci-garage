import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { codes, filterEntries, obdDate } from '../src/atelier/catalogue'
import { byCode, diagnostic, extractCodes, previousCodes, type Diagnostic } from '../src/atelier/obd'
import { summaries } from '../src/atelier/obdFrench'

describe('Diagnostic dans la documentation', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('repère les codes connus dans le brouillon, une seule fois et sans confondre les identifiants longs', () => {
    expect(extractCodes('P-0420 / p 0420 / P0420-00, U0100\nB0001 P1234 XP0301 P0300A')).toEqual(['P0420', 'U0100', 'B0001'])
  })

  it('garde la dernière mention par code et écarte les interventions supprimées, en cours ou sur un autre véhicule', () => {
    const visit = { id: '1', vehicleId: 'A', description: 'P0420', notes: 'U0100', startAt: 10, deletedAt: null }
    expect(
      previousCodes(
        [
          { ...visit, id: '2', notes: '', startAt: 25 },
          visit,
          { ...visit, id: '3', description: 'P0301', startAt: 26, deletedAt: 54 },
          { ...visit, id: '4', notes: 'P0302', startAt: 27, vehicleId: 'B' },
          { ...visit, id: '5', description: 'P0299', startAt: 28 },
        ],
        'A',
        '5',
      ),
    ).toEqual([
      ['P0420', 25],
      ['U0100', 10],
    ])
  })

  it('trouve une synthèse par symptôme ou cause en français, y compris sans accents', () => {
    expect(filterEntries(codes, 'demarrage froid').map((c) => c.id)).toContain('P0380')
    expect(filterEntries(codes, 'sonde lambda aval').map((c) => c.id)).toContain('P0420')
    expect(Object.keys(summaries).every((id) => byCode.has(id))).toBe(true)
    expect(summaries.P0312.causes).toContain('cylindre 12')
  })

  it('associe exactement une fiche à chaque libellé et ne référence que des codes disponibles', () => {
    const directory = new URL('../src/atelier/obd/', import.meta.url)
    const seen = new Set<string>()
    for (const file of readdirSync(directory).filter((name) => name.endsWith('.json.gz'))) {
      const bytes = readFileSync(new URL(file, directory))
      const family: { date: string; entries: Record<string, Diagnostic> } = JSON.parse(gunzipSync(bytes).toString())
      expect(family.date).toBe(obdDate)
      expect(bytes.length).toBeLessThanOrEqual(2 * 1024 * 1024)
      for (const [id, entry] of Object.entries(family.entries)) {
        if (
          seen.has(id) ||
          file !== id.slice(0, 2) + '.json.gz' ||
          !byCode.has(id) ||
          !entry.description.trim() ||
          entry.related.some((other) => other === id || !byCode.has(other)) ||
          [...entry.causes, ...entry.symptoms].some((text) => !text.trim())
        )
          throw new Error('Données OBD invalides pour ' + id)
        seen.add(id)
      }
    }
    expect(seen.size).toBe(codes.length)
  })

  it('mutualise la décompression et permet une nouvelle tentative après une erreur de chargement', async () => {
    const bytes = readFileSync(new URL('../src/atelier/obd/P0.json.gz', import.meta.url))
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(bytes)))
    vi.stubGlobal('fetch', request)
    await expect(diagnostic('P1234')).rejects.toThrow('inconnu')
    await expect(diagnostic('P0420')).rejects.toThrow('indisponibles')
    const [item, empty] = await Promise.all([diagnostic('P0420'), diagnostic('P0FFF')])
    expect(request).toHaveBeenCalledTimes(2)
    expect(item.related).toContain('P0430')
    expect(empty.causes).toEqual([])
    expect(empty.symptoms).toEqual([])
  })

  it('refuse une version différente et accepte une réponse déjà décompressée', async () => {
    const data = { description: 'Test', symptoms: [], causes: [], related: [] }
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ date: '2000-01-01', entries: { U0100: data } }))
      .mockResolvedValueOnce(Response.json({ date: obdDate, entries: { U0100: data } }))
    vi.stubGlobal('fetch', request)
    await expect(diagnostic('U0100')).rejects.toThrow('incompatible')
    expect(await diagnostic('U0100')).toEqual(data)
  })
})
