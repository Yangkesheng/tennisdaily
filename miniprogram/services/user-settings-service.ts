import type { CourtLocation } from '../models/court'
import type { UpdateUserSettingsPayload, UserSettings } from '../models/user-settings'
import { ensureLogin } from './auth-service'
import { request } from './request'

interface ApiUserSettings {
  signature?: string | null
  defaultCourtName?: string | null
  defaultCourtLocation: CourtLocation | null
  defaultDurationMinutes?: number | null
  defaultCategory?: number | null
  defaultSubCategory?: number | null
  defaultCost?: number | null
}

const normalizeSettings = (settings: ApiUserSettings | null | undefined): UserSettings => ({
  signature: settings?.signature || '',
  defaultCourtName: settings?.defaultCourtName || '',
  defaultCourtLocation: settings?.defaultCourtLocation || null,
  defaultDurationMinutes: typeof settings?.defaultDurationMinutes === 'number' ? settings.defaultDurationMinutes : 0,
  defaultCategory: typeof settings?.defaultCategory === 'number' ? settings.defaultCategory : 0,
  defaultSubCategory: typeof settings?.defaultSubCategory === 'number' ? settings.defaultSubCategory : 0,
  defaultCost: typeof settings?.defaultCost === 'number' ? settings.defaultCost : 0,
})

export const getUserSettingsFromApi = async (): Promise<UserSettings> => {
  await ensureLogin()
  const settings = await request<ApiUserSettings | null>({
    url: '/api/user-settings',
  })

  return normalizeSettings(settings)
}

export const updateUserSettingsFromApi = async (payload: UpdateUserSettingsPayload): Promise<UserSettings> => {
  await ensureLogin()
  const settings = await request<ApiUserSettings | null>({
    url: '/api/user-settings',
    method: 'PUT',
    data: payload,
  })

  return normalizeSettings(settings)
}
