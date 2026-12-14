export type Country = 'FR' | 'LU'

/** Majuscules, uniquement lettres et chiffres : `ab-123-cd` → `AB123CD`. */
export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

const FR_SIV = /^[A-Z]{2}\d{3}[A-Z]{2}$/
// Ancien format FNI : 1 à 4 chiffres, 1 à 3 lettres, département (2 chiffres, 2A/2B, ou 971…976)
const FR_FNI = /^(\d{1,4})([A-Z]{1,3})(\d{2}|2A|2B|97[1-6])$/
const LU = /^[A-Z]{2}\d{4}$/

export type PlateKind = 'SIV' | 'FNI' | 'LU'

export interface PlateInfo {
  country: Country
  kind: PlateKind
  normalized: string
  /** Affichage lisible : AB-123-CD, 123 ABC 45, AB 1234. */
  formatted: string
}

/**
 * Reconnaît une plaque complète et en déduit le pays d'après son format. Les formats français (SIV, FNI) et luxembourgeois
 * s'excluent mutuellement (longueur et position des chiffres) : il n'y a jamais d'ambiguïté. `null` = ne correspond à aucun format.
 */
export function detectPlate(input: string): PlateInfo | null {
  const p = normalizePlate(input)
  if (FR_SIV.test(p)) return { country: 'FR', kind: 'SIV', normalized: p, formatted: `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}` }
  if (LU.test(p)) return { country: 'LU', kind: 'LU', normalized: p, formatted: `${p.slice(0, 2)} ${p.slice(2)}` }
  const m = FR_FNI.exec(p)
  if (m) return { country: 'FR', kind: 'FNI', normalized: p, formatted: `${m[1]} ${m[2]} ${m[3]}` }
  return null
}

export function detectCountry(input: string): Country | null {
  return detectPlate(input)?.country ?? null
}

/** Début de saisie : la plaque pourrait-elle encore devenir valide en continuant à taper ? (sert au message en direct) */
const PREFIXES = [
  /^[A-Z]{0,2}$/, // début d'une plaque SIV ou luxembourgeoise
  /^[A-Z]{2}\d{1,3}$/,
  /^[A-Z]{2}\d{3}[A-Z]{1,2}$/,
  /^[A-Z]{2}\d{1,4}$/,
  /^\d{1,4}([A-Z]{1,3}(\d{0,2}|2[AB]|97[1-6]?)?)?$/, // ancien format FNI
]
export function couldBecomePlate(input: string): boolean {
  const p = normalizePlate(input)
  return PREFIXES.some((re) => re.test(p))
}

export const PLATE_FORMATS_HELP = 'France : AB-123-CD (ou ancien format 123 ABC 45) · Luxembourg : AB 1234'

/** Accepte toute plaque française ou luxembourgeoise ; ne refuse que les formats qui ne correspondent à rien. */
export function checkPlate(input: string): { ok: true; plate: PlateInfo } | { ok: false; error: string } {
  if (!normalizePlate(input)) return { ok: false, error: "L'immatriculation est obligatoire." }
  const plate = detectPlate(input)
  if (plate) return { ok: true, plate }
  return { ok: false, error: `Format non reconnu. Formats acceptés — ${PLATE_FORMATS_HELP}.` }
}

/** La plaque est-elle valide pour CE pays ? (contrôle d'un fichier importé, par exemple) */
export function validatePlate(country: Country, input: string): { ok: true } | { ok: false; error: string } {
  if (!normalizePlate(input)) return { ok: false, error: "L'immatriculation est obligatoire." }
  const d = detectPlate(input)
  if (d && d.country === country) return { ok: true }
  return country === 'LU'
    ? { ok: false, error: 'Plaque luxembourgeoise : 2 lettres puis 4 chiffres (ex. AB 1234).' }
    : { ok: false, error: 'Plaque française : format AB-123-CD (ou ancien format 123 ABC 45).' }
}

/** Affichage lisible d'une plaque (selon son format réel ; sans format reconnu, la plaque normalisée). */
export function formatPlate(_country: Country, input: string): string {
  return detectPlate(input)?.formatted ?? normalizePlate(input)
}

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/
export function validateVin(input: string): boolean {
  return VIN.test(input.toUpperCase().replace(/\s+/g, ''))
}
