// Index de liens uniquement. Les textes et les PDF restent chez les constructeurs.
import { rename, writeFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'

const sources = [
  [
    'Peugeot',
    'https://public.servicebox.peugeot.com/APddb/modeles/',
    {
      '108_108': ['108'],
      '2008_2008': ['2008', 'I'],
      p24: ['2008', 'II'],
      '208_208': ['208', 'I'],
      p21: ['208', 'II'],
      '3008_p84': ['3008', 'II'],
      p64: ['3008', 'III'],
      '308n_308': ['308', 'II'],
      p512: ['308', 'III'],
      p54: ['408'],
      '5008_5008n': ['5008', 'II'],
      r823: ['508', 'II'],
      boxer_boxer: ['Boxer'],
      expert_expert3vu: ['Expert', 'III'],
      expert_expert3vp: ['Traveller'],
    },
  ],
  [
    'Citroën',
    'https://service.citroen.com/ACddb/modeles/',
    {
      o2c: ['Ami'],
      c1_c1n: ['C1', 'II'],
      c3_c3n: ['C3', 'II'],
      c3_c3n2: ['C3', 'III'],
      cc21eu: ['C3', 'IV'],
      a88: ['C3 Aircross', 'I'],
      cc24eu: ['C3 Aircross', 'II'],
      c3picasso_c3picasso: ['C3 Picasso'],
      c4_c4n: ['C4', 'II'],
      c41: ['C4', 'III'],
      c4c_c4c: ['C4 Cactus'],
      c4picasso_c4pn: ['C4 Picasso', 'II'],
      c84: ['C5 Aircross', 'I'],
      cr3: ['C5 Aircross', 'II'],
      e43: ['C5 X'],
      jumper_jumper: ['Jumper'],
      jumpy_jumpy3vu: ['Jumpy', 'III'],
      jumpy_jumpy3vp: ['SpaceTourer'],
    },
  ],
  [
    'DS',
    'https://service.dsautomobiles.com/DSddb/modeles/',
    {
      d34: ['DS 3'],
      'ds4.d4/d41': ['DS 4', 'II'],
      x74: ['DS 7'],
      x83: ['DS 9'],
    },
  ],
]

async function request(url, method = 'GET') {
  // Un seul appel à la fois par portail. Ni cookies, ni données du garage.
  await pause(300)
  const response = await fetch(url, { method, signal: AbortSignal.timeout(15000), redirect: 'error' })
  if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + url)
  return response
}

function iso(date) {
  if (date === '∞') return ''
  const value = date.split('/').reverse().join('-')
  if (new Date(value).toISOString().slice(0, 10) !== value) throw new Error('Date incorrecte : ' + date)
  return value
}

async function edition(base, mode, model, variant, ref) {
  const folder = model + '/' + variant + '/' + ref + '/fr_fr/'
  let pdf, web
  // Le type déclaré dans la liste peut différer du lecteur publié (Boxer de 2024).
  const page = await (await request(base + folder + 'index.html')).text()
  if (page.includes('pdfsimple') || mode === 'pdfsimple') {
    const file = page.match(/\bsrc\s*=\s*["'](?:\.\/)?([\w.-]+\.pdf)[#'"]/i)?.[1]
    if (file) pdf = folder + file
  } else {
    const { documentation_path: directory } = await (await request(base + folder + 'ddbViewerParams.json')).json()
    if (!/^eGuide_[\w.-]+$/.test(directory)) throw new Error('Dossier eGuide non reconnu : ' + folder)
    const path = model + '/' + directory + '/'
    const meta = await (await request(base + path + 'vehicule.xml')).text()
    const file = meta.match(/<pdfddb\s+lang="fr-FR">\s*([\w.-]+\.pdf)\s*<\/pdfddb>/i)?.[1]
    if (file) pdf = path + 'pdfs/' + file
    if (page.includes('eguide_search') && page.includes('doc-content')) web = folder + 'index.html'
  }
  if (!pdf) throw new Error('Pas de PDF français pour ' + folder)
  const headers = (await request(base + pdf, 'HEAD')).headers
  if (
    !headers.get('content-type')?.startsWith('application/pdf') ||
    headers.has('x-frame-options') ||
    /frame-ancestors/i.test(headers.get('content-security-policy') ?? '') ||
    /attachment/i.test(headers.get('content-disposition') ?? '')
  )
    throw new Error('Lecture intégrée indisponible : ' + pdf)
  return { pdf: base + pdf, web: web && base + web }
}

async function catalogue([brand, base, models]) {
  const xml = await (await request(new URL('../interface/hard_divs/carnav_fr_fr.xml', base))).text()
  const links =
    /dCar\('(pdfsimple|eGuide)','([\w.-]+)','([\w-]+)','([\w-]+)',[^>]*>\s*(\d{2}\/\d{2}\/\d{4})\s*-\s*(∞|\d{2}\/\d{2}\/\d{4})\s*<\/a>/g
  const entries = []
  const missing = new Set(Object.keys(models))
  for (const [, mode, model, variant, ref, start, end] of xml.matchAll(links)) {
    const key = Object.hasOwn(models, model + '/' + variant) ? model + '/' + variant : variant
    if (!Object.hasOwn(models, key)) continue
    missing.delete(key)
    const [name, generation] = models[key]
    const from = iso(start),
      to = iso(end)
    if (to && to < from) throw new Error('Intervalle invalide : ' + variant + ' ' + ref)
    try {
      const files = await edition(base, mode, model, variant, ref)
      entries.push({ brand, model: name, generation, from, to, ...files })
    } catch (error) {
      console.warn(brand, variant, ref, error.message, error.cause?.message ?? '')
      if (error.name === 'TypeError' || error.name === 'TimeoutError' || /HTTP (429|5\d\d)/.test(error.message)) throw error
    }
  }
  if (missing.size) throw new Error('Variantes manquantes : ' + [...missing].join(', '))
  console.log(brand, entries.length, 'éditions')
  return entries
}

const rows = (await Promise.all(sources.map(catalogue))).flat()
if (rows.length < 150 || new Set(rows.map((r) => r.pdf)).size !== rows.length)
  throw new Error('Vérifier le catalogue avant de remplacer les notices.')
const target = new URL('../src/atelier/notices.json', import.meta.url)
const temp = new URL('./notices.json.tmp', target)
await writeFile(temp, '[\n' + rows.map((row) => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n')
await rename(temp, target)
