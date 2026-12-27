import type { CourtLocation } from './court'
export interface UserSettings {
  signature: string
  defaultCourtName: string
  defaultCourtLocation: CourtLocation | null
  defaultDurationMinutes: number
  defaultCategory: number
  defaultSubCategory: number
  defaultCost: number
}
export type UpdateUserSettingsPayload = {
  signature?: string
  defaultDurationMinutes?: number
  defaultCost?: number
} & ({ defaultCourtName: string; defaultCourtLocation: CourtLocation | null }
  | { defaultCourtName?: never; defaultCourtLocation?: never })
  & ({ defaultCategory: number; defaultSubCategory: number }
  | { defaultCategory?: never; defaultSubCategory?: never })
