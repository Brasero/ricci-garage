import { rename, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

// Identifiants des éditions sélectionnées dans les rubriques /fr/notices des deux marques.
// Les dates et liens viennent exclusivement des fiches officielles /fr/notice/{id}/pdf.
const groups = {
  Renault: [
    ['4', [25177, 15235, 29773, 35007], undefined, undefined, 'E-Tech électrique'],
    ['5', [25175, 16049, 14143, 21912, 29627], undefined, undefined, 'E-Tech électrique'],
    ['Arkana', [28231, 16436, 22058, 30306]],
    ['Austral', [23993, 17797, 14580, 30588, 31220]],
    ['Captur', [18808], 'I', 1],
    ['Captur', [20549], 'I', 2],
    ['Captur', [18535], 'II', 1],
    ['Captur', [26054, 26222, 25575, 25576, 29011], 'II', 2],
    ['Clio', [889], 'III', 1],
    ['Clio', [866], 'III', 2],
    ['Clio', [867], 'IV', 1],
    ['Clio', [9378], 'IV', 2],
    ['Clio', [18147], 'V', 1],
    ['Clio', [20010, 13326, 17627, 24599], 'V', 2],
    ['Clio', [15688, 23247, 35163], 'VI'],
    ['Espace', [880], 'IV', 4],
    ['Espace', [13481], 'V', 1],
    ['Espace', [26386, 21759, 14748, 23579, 31686], 'VI'],
    ['Express', [10183, 15104, 18012, 24468, 30305]],
    ['Kadjar', [18281], 'I', 1],
    ['Kadjar', [18407], 'I', 2],
    ['Kangoo', [8529], 'II', 2],
    ['Kangoo', [875], 'II', undefined, 'Be Bop'],
    ['Kangoo', [24216], 'II', undefined, 'Z.E.'],
    ['Kangoo', [9855, 20807, 30134, 34212], 'III', undefined, 'thermique'],
    ['Kangoo', [12941, 29341, 33485], 'III', undefined, 'E-Tech électrique'],
    ['Koleos', [872], 'I', 2],
    ['Koleos', [18673], 'II'],
    ['Laguna', [891], 'III', 2],
    ['Laguna', [864], 'III'],
    ['Master', [20176], 'III', 1],
    ['Master', [9492, 12661, 22207, 25036], 'IV'],
    ['Mégane', [863], 'III', 1],
    ['Mégane', [865], 'III', 2],
    ['Mégane', [871], 'III', 2, 'Cabriolet'],
    ['Mégane', [5361], 'IV', 1],
    ['Mégane', [20663], 'IV', 2],
    ['Mégane', [27005, 27161, 27317, 15384], 'V', undefined, 'E-Tech électrique'],
    ['Rafale', [14420, 30755, 32981]],
    ['Scénic', [874], 'III', 1],
    ['Scénic', [873], 'III', 2],
    ['Scénic', [18917], 'IV'],
    ['Scénic', [28357, 28505, 12508, 21411, 28857, 33904], 'V', undefined, 'E-Tech électrique'],
    ['Symbioz', [27872, 16279, 22439, 29178]],
    ['Talisman', [19181]],
    ['Trafic', [20312], 'III', 1],
    ['Trafic', [9105, 14902, 24753, 33288], 'III', 2],
    ['Twingo', [868], 'II', 2],
    ['Twingo', [19540], 'III', 2],
    ['Twingo', [23089, 25035], 'IV', undefined, 'E-Tech électrique'],
    ['Zoé', [19697]],
    ['Zoé', [19797], undefined, 2],
  ],
  Dacia: [
    ['Bigster', [1393, 2838, 3819]],
    ['Dokker', [21]],
    ['Duster', [11], 'I', 2],
    ['Duster', [12], 'II'],
    ['Duster', [1234, 3273, 4161], 'III'],
    ['Jogger', [3045, 2367, 4452]],
    ['Lodgy', [13]],
    ['Logan', [17], 'I', 2],
    ['Logan', [15], 'I', 2, 'MCV'],
    ['Logan', [1756, 2684, 4630], 'III'],
    ['Sandero', [20], 'II', 1],
    ['Sandero', [16], 'II', 2],
    ['Sandero', [4030, 4028, 4027, 1607, 2528], 'III'],
    ['Spring', [9, 4323, 3434, 3692]],
    ['Striker', [4916, 5082]],
  ],
}

async function request(url, method = 'GET') {
  await wait(350)
  const response = await fetch(url, { method, signal: AbortSignal.timeout(32000), redirect: 'error' })
  if (!response.ok) throw Error(url + ' : HTTP ' + response.status)
  return response
}

function words(value) {
  return value
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
}

async function collect(brand, models) {
  const site = brand.toLowerCase()
  const origin = 'https://www.user-manual.' + site + '.com'
  const rows = []
  for (const [model, ids, generation, phase, variant] of models) {
    for (const sourceId of ids) {
      const source = origin + '/fr/notice/' + sourceId + '/pdf'
      const html = await (await request(source)).text()
      const title = html.match(/<h1[^>]*>([^<]+)<\/h1>/i)?.[1]
      if (!title || !words(title).includes(words(model)[0])) throw Error('Modèle à vérifier sur ' + source)
      const dates = Array.from(html.matchAll(/<time datetime="([0-9-]+)T/g), (m) => m[1])
      const [from, to = ''] = dates
      const path = html.match(/<iframe[^>]+src="(\/sites\/[^"]+\.pdf)"/i)?.[1]
      if (
        !from ||
        dates.length > 2 ||
        (to ? from > to : !html.includes("aujourd'hui")) ||
        dates.some((d) => new Date(d).toISOString().slice(0, 10) !== d)
      )
        throw Error('Période à vérifier sur ' + source)
      if (!path) throw Error('PDF absent sur ' + source)
      const url = new URL(path, origin)
      if (url.origin !== origin || !url.pathname.startsWith('/sites/' + site + '/files/'))
        throw Error('Lien inattendu sur ' + source)
      const { headers } = await request(url.href, 'HEAD')
      if (
        !headers.get('content-type')?.startsWith('application/pdf') ||
        headers.has('x-frame-options') ||
        /attachment/i.test(headers.get('content-disposition')) ||
        /frame-ancestors/i.test(headers.get('content-security-policy'))
      )
        throw Error('Lecture intégrée à vérifier sur ' + source)
      rows.push({ brand, model, generation, phase, variant, sourceId, from, to, pdf: url.href })
    }
  }
  return rows
}

const rows = (await Promise.all(Object.entries(groups).map(([brand, models]) => collect(brand, models)))).flat()
const output = new URL('../src/atelier/renault-dacia.json', import.meta.url)
const tmp = new URL(output.href + '.tmp')
await writeFile(tmp, '[\n  ' + rows.map((row) => JSON.stringify(row)).join(',\n  ') + '\n]\n')
await rename(tmp, output)
console.log(rows.length + ' éditions vérifiées')
