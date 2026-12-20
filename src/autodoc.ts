import type { Piece } from '../shared/types'

export const autodocHome = 'https://www.auto-doc.fr/'

export function autodocSearch(term: string) {
  const keyword = term.trim()
  return keyword ? autodocHome + 'search?keyword=' + encodeURIComponent(keyword) : autodocHome
}

export const categories = [
  ['Freinage', 'plaquettes de frein'],
  ['Vidange', 'kit de vidange'],
  ['Distribution', 'kit de distribution'],
  ['Suspension', 'amortisseur'],
  ['Filtres', 'filtre'],
  ['Embrayage', 'kit embrayage'],
] as const

export function partKeyword(part: Pick<Piece, 'reference' | 'designation'>) {
  return part.reference.trim() || part.designation.trim()
}
