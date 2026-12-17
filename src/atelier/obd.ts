import type { Intervention } from '../../shared/types'
import { codes, obdDate } from './catalogue'

export type Diagnostic = {
  description: string
  symptoms: string[]
  causes: string[]
  related: string[]
}
type Family = { date: string; entries: Record<string, Diagnostic> }

export const byCode = new Map(codes.map((entry) => [entry.id, entry]))
const files = import.meta.glob<string>('./obd/*.json.gz', { eager: true, query: '?url', import: 'default' })

// Une seule famille en mémoire. Les autres restent compressées dans le cache de la PWA.
let current: { url: string; data: Promise<Family> } | undefined
async function readFamily(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Données OBD indisponibles')
  // Selon les en-têtes HTTP, le navigateur peut avoir déjà décompressé le fichier.
  const bytes = new Uint8Array(await response.arrayBuffer())
  const stream = new Blob([bytes]).stream()
  const decoded = bytes[0] === 31 && bytes[1] === 139 ? stream.pipeThrough(new DecompressionStream('gzip')) : stream
  const family: Family = await new Response(decoded).json()
  if (family.date !== obdDate) throw new Error('Version OBD incompatible')
  return family
}

export async function diagnostic(code: string): Promise<Diagnostic> {
  const url = files['./obd/' + code.slice(0, 2) + '.json.gz']
  if (!byCode.has(code) || !url) throw new Error('Code inconnu')
  if (current?.url !== url) current = { url, data: readFamily(url) }
  const pending = current
  try {
    const data = (await pending.data).entries[code]
    if (!data) throw new Error('Fiche manquante')
    return data
  } catch (error) {
    if (current === pending) current = undefined
    throw error
  }
}

export function extractCodes(text: string) {
  const ids = new Set<string>()
  for (const match of text.toUpperCase().matchAll(/\b([BCPU])[ -]?([0-3][0-9A-F]{3})\b/g)) {
    const id = match[1] + match[2]
    if (byCode.has(id)) ids.add(id)
  }
  return [...ids]
}

type Visit = Pick<Intervention, 'id' | 'vehicleId' | 'deletedAt' | 'description' | 'notes' | 'startAt'>
export function previousCodes(visits: Visit[], vehicleId: string, excludeId?: string) {
  const last = new Map<string, number>()
  for (const visit of visits) {
    if (visit.vehicleId !== vehicleId || visit.deletedAt !== null || visit.id === excludeId) continue
    for (const id of extractCodes(visit.description + '\n' + visit.notes)) {
      if (!last.has(id) || last.get(id)! < visit.startAt) last.set(id, visit.startAt)
    }
  }
  return [...last].sort((a, b) => b[1] - a[1])
}
