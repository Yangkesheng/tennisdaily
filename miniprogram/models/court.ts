export interface CourtLocation {
  address: string
  latitude: number
  longitude: number
  coordinateSystem: 'gcj02'
}
export interface CourtSnapshot {
  courtName: string
  courtLocation: CourtLocation | null
}
export interface CourtRecommendationItem extends CourtSnapshot { key: string }
export interface CourtRecommendations {
  latestCourt: CourtSnapshot | null
  recentCourts: CourtSnapshot[]
}
export type CourtSource = 'empty' | 'default' | 'latest' | 'recent' | 'map' | 'manual'
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export const trimCourtText = (value: string): string => value.replace(/^[\s\u0085]+|[\s\u0085]+$/gu, '')
export const roundCoordinate = (value: number): number => {
  const rounded = Math.sign(value) * Math.round(Math.abs(value) * 1e7) / 1e7
  return rounded === 0 ? 0 : rounded
}
export const copyCourt = (court: CourtSnapshot): CourtSnapshot => ({
  courtName: trimCourtText(court.courtName),
  courtLocation: court.courtLocation ? { ...court.courtLocation } : null,
})
export const sameCourt = (a: CourtSnapshot, b: CourtSnapshot): boolean => {
  if (trimCourtText(a.courtName) !== trimCourtText(b.courtName)) return false
  const x = a.courtLocation
  const y = b.courtLocation
  if (!x || !y) return x === y
  return trimCourtText(x.address) === trimCourtText(y.address)
    && roundCoordinate(x.latitude) === roundCoordinate(y.latitude)
    && roundCoordinate(x.longitude) === roundCoordinate(y.longitude)
    && x.coordinateSystem === y.coordinateSystem
}
export const visibleCourts = (courts: CourtSnapshot[], current: CourtSnapshot): CourtRecommendationItem[] =>
  courts.filter((court) => !sameCourt(court, current)).slice(0, 3).map((court) => ({
    ...copyCourt(court),
    key: JSON.stringify([trimCourtText(court.courtName), court.courtLocation]),
  }))

// Recommendations arrive in most-recent-use order. Never inject settings into history.
export const recentCourtShortcuts = (courts: CourtSnapshot[], defaultCourt: CourtSnapshot): CourtRecommendationItem[] => {
  const distinct: CourtSnapshot[] = []
  courts.forEach((court) => {
    if (!trimCourtText(court.courtName)) return
    const isDefault = sameCourt(court, defaultCourt)
      || ((!court.courtLocation || !defaultCourt.courtLocation)
        && trimCourtText(court.courtName) === trimCourtText(defaultCourt.courtName))
    if (isDefault || distinct.some((item) => sameCourt(item, court))) return
    distinct.push(court)
  })
  return distinct.slice(0, 3).map((court) => ({ ...copyCourt(court),
    key: JSON.stringify([trimCourtText(court.courtName), court.courtLocation]) }))
}

export const validateCourt = (court: CourtSnapshot): string => {
  if (Array.from(trimCourtText(court.courtName)).length > 128) return '球场名称最多 128 字'
  const l = court.courtLocation
  if (!l) return ''
  if (Array.from(l.address).length > 512) return '球场地址最多 512 字'
  if (!trimCourtText(court.courtName) || !Number.isFinite(l.latitude) || !Number.isFinite(l.longitude)
    || l.latitude < -90 || l.latitude > 90 || l.longitude < -180 || l.longitude > 180
    || l.coordinateSystem !== 'gcj02') return '球场位置信息有误，请重新选择'
  return ''
}
export interface InitialCourtState {
  isEditing: boolean
  touched: boolean
  resolved: boolean
  settingsStatus: LoadStatus
  defaultCourt: CourtSnapshot
  recommendationsStatus: LoadStatus
  latestCourt: CourtSnapshot | null
}
export const initialCourt = (state: InitialCourtState): { court: CourtSnapshot; source: CourtSource } | null => {
  if (state.isEditing || state.touched || state.resolved || state.settingsStatus !== 'ready') return null
  if (state.defaultCourt.courtName) return { court: copyCourt(state.defaultCourt), source: 'default' }
  if (state.recommendationsStatus !== 'ready') return null
  return state.latestCourt
    ? { court: copyCourt(state.latestCourt), source: 'latest' }
    : { court: { courtName: '', courtLocation: null }, source: 'empty' }
}
