// Import volontaire hors build. Les données restent disponibles hors ligne.
import { gzipSync } from 'node:zlib'
import { mkdir, writeFile, rename, readdir, unlink } from 'node:fs/promises'

const base = 'https://foerbsnavi.github.io/OBDex/'
async function download(file) {
  const response = await fetch(base + file, { signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw new Error(file + ' HTTP ' + response.status)
  return response.json()
}
const [meta, codes] = await Promise.all(['meta.json', 'generic.min.json'].map(download))
if (meta.license !== 'CC0-1.0' || !Array.isArray(codes) || codes.length !== meta.counts.generic.total || codes.length < 9000)
  throw new Error('Vérifier la licence et la taille de la base OBDex.')
const seen = new Set()
const rows = codes.map(({ code, title }) => {
  if (
    !/^[BCPU][0-3][0-9A-F]{3}$/.test(code) ||
    seen.has(code) ||
    typeof title.en !== 'string' ||
    !title.en.trim() ||
    /[\r\n\t]/.test(title.en)
  )
    throw new Error('Entrée OBDex invalide ou dupliquée : ' + code)
  seen.add(code)
  return code + '\t' + title.en.trim()
})
// Une archive gzip par famille évite de charger toutes les fiches en mémoire.
const families = new Map()
function text(value, code) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Texte manquant pour ' + code)
  return value.trim()
}
for (const item of codes) {
  const { code, description, symptoms = [], common_causes = [], related_codes = [] } = item
  const prefix = code.slice(0, 2)
  if (!families.has(prefix)) families.set(prefix, {})
  const entry = {
    description: text(description.en, code),
    symptoms: symptoms.map((s) => text(s.en, code)),
    causes: common_causes.map((c) => text(c.label.en, code)),
    related: [...new Set(related_codes.filter((other) => other !== code && seen.has(other)))],
  }
  families.get(prefix)[code] = entry
}
const date = new Date(meta.generated_at).toISOString().slice(0, 10)
const output = new URL('../src/atelier/obdex.tsv', import.meta.url)
const temp = new URL('./obdex.tsv.tmp', output)
await writeFile(temp, [date, ...rows.sort(), ''].join('\n'))
const folder = new URL('./obd/', output)
await mkdir(folder, { recursive: true })
for (const [prefix, entries] of families) {
  const data = gzipSync(JSON.stringify({ date, entries }), { level: 9 })
  if (data.length > 2 * 1024 * 1024) throw new Error('Archive trop volumineuse pour le précache : ' + prefix)
  await writeFile(new URL(prefix + '.json.gz.tmp', folder), data)
}
for (const prefix of families.keys()) {
  await rename(new URL(prefix + '.json.gz.tmp', folder), new URL(prefix + '.json.gz', folder))
}
for (const file of await readdir(folder)) {
  if (/^[BCPU][0-3]\.json\.gz$/.test(file) && !families.has(file.slice(0, 2))) await unlink(new URL(file, folder))
}
await rename(temp, output)
console.log(rows.length, 'codes OBDex du', date)
