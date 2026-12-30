import { TOKEN_STORAGE_KEY } from './api-config'
import { request } from './request'

const INSTALLATION_ID_KEY = 'analytics_installation_id'
const PRIVACY_ACCEPTED_KEY = 'privacy_policy_accepted_20261117'

const getInstallationId = (): string => {
  let id = wx.getStorageSync(INSTALLATION_ID_KEY) as string
  if (id && /^[a-f0-9]{32}$/.test(id)) {
    return id
  }

  id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  wx.setStorageSync(INSTALLATION_ID_KEY, id)
  return id
}

export const trackAppOpen = async (): Promise<void> => {
  if (!wx.getStorageSync(PRIVACY_ACCEPTED_KEY)) {
    return
  }

  try {
    const installationId = getInstallationId()
    if (wx.getStorageSync(TOKEN_STORAGE_KEY)) {
      await request<{ identified: boolean }>({
        url: '/api/analytics/app-open/identify',
        method: 'POST',
        data: { installationId },
        skipAuthRedirect: true,
      })
      return
    }
    await request<{ accepted: boolean }>({
      url: '/api/analytics/app-open',
      method: 'POST',
      data: { installationId },
      auth: false,
    })
  } catch (error) {
    // Analytics is best effort and must not interrupt app startup or login.
    console.warn('app open analytics unavailable')
  }
}
