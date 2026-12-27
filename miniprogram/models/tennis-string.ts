export interface TennisStringVariant { id: number; diameterMm: number }
export interface TennisString {
 id: number; brand: string; model: string; nameZh: string
 material: string; sourceUrl: string; variants: TennisStringVariant[]
}
export interface TennisStringPage { items: TennisString[]; page: number; pageSize: number; total: number }
export interface TennisStringSelection {
 stringId: number | null; variantId: number | null
 name: string; diameterMm: number | null; color?: string; isSelectable?: boolean
}

export interface StringingLines { main: TennisStringSelection; cross: TennisStringSelection }
export interface StringingChoicePayload { stringId: number | null; variantId: number | null; customName: string; customDiameterMm: number | null; color: string }
export const toStringingChoice = (line: TennisStringSelection): StringingChoicePayload => ({
 stringId: line.stringId, variantId: line.variantId, customName: line.stringId === null ? line.name : '', customDiameterMm: line.stringId === null ? line.diameterMm : null, color: line.color || '',
})
export const sameStringChoice = (a: TennisStringSelection, b: TennisStringSelection) =>
 a.stringId === b.stringId && a.variantId === b.variantId && a.name === b.name && a.diameterMm === b.diameterMm && (a.color || '') === (b.color || '')
