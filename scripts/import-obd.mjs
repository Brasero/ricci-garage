// Import volontaire hors build. Seuls les libellés génériques sont distribués.
import { writeFile, rename } from 'node:fs/promises'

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
const date = new Date(meta.generated_at).toISOString().slice(0, 10)
const output = new URL('../src/atelier/obdex.tsv', import.meta.url)
const temp = new URL('./obdex.tsv.tmp', output)
await writeFile(temp, [date, ...rows.sort(), ''].join('\n'))
await rename(temp, output)
console.log(rows.length, 'codes OBDex du', date)
