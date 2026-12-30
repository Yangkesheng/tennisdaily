export const PRIVACY_ACCEPTED_STORAGE_KEY = 'privacy_policy_accepted_20261117'

export type PrivacyResolvePayload =
  | { event: 'agree'; buttonId: string }
  | { event: 'disagree' }
  | { event: 'exposureAuthorization' }

export type PrivacyResolver = (payload: PrivacyResolvePayload) => void

interface PrivacySettingResult {
  needAuthorization?: boolean
  privacyContractName?: string
}

interface WechatPrivacyApi {
  getPrivacySetting?: (options: {
    success?: (res: PrivacySettingResult) => void
    fail?: (err: unknown) => void
  }) => void
  onNeedPrivacyAuthorization?: (callback: (resolve: PrivacyResolver, eventInfo?: { referrer?: string }) => void) => void
  openPrivacyContract?: (options?: {
    success?: () => void
    fail?: (err: unknown) => void
  }) => void
  requirePrivacyAuthorize?: (options?: {
    success?: () => void
    fail?: (err: unknown) => void
  }) => void
}

const getWechatPrivacyApi = (): WechatPrivacyApi => {
  return wx as unknown as WechatPrivacyApi
}

let isListenerRegistered = false
const promptHandlers: Array<() => void> = []
let pendingResolvers: PrivacyResolver[] = []

const flushResolvers = (payload: PrivacyResolvePayload) => {
  if (pendingResolvers.length === 0) {
    return
  }
  const resolvers = pendingResolvers
  pendingResolvers = []
  for (const resolve of resolvers) {
    try {
      resolve(payload)
    } catch {
      // 忽略已过期或重复回调的 resolver
    }
  }
}

const ensurePrivacyListenerRegistered = () => {
  if (isListenerRegistered) {
    return
  }
  const api = getWechatPrivacyApi()
  if (typeof api.onNeedPrivacyAuthorization !== 'function') {
    return
  }

  isListenerRegistered = true
  api.onNeedPrivacyAuthorization((resolve) => {
    const activeHandler = promptHandlers[promptHandlers.length - 1]
    if (!activeHandler) {
      try {
        resolve({ event: 'disagree' })
      } catch {
        // 忽略 resolver 异常
      }
      return
    }

    pendingResolvers.push(resolve)
    try {
      resolve({ event: 'exposureAuthorization' })
    } catch {
      // 部分基础库或模拟环境不要求曝光回执
    }
    activeHandler()
  })
}

export const markPrivacyAcceptedLocally = () => {
  wx.setStorageSync(PRIVACY_ACCEPTED_STORAGE_KEY, '1')
}

export const getPrivacyNeedAuthorization = (): Promise<boolean> => {
  return new Promise((resolve) => {
    const api = getWechatPrivacyApi()
    if (typeof api.getPrivacySetting !== 'function') {
      resolve(false)
      return
    }

    api.getPrivacySetting({
      success: (res) => {
        resolve(Boolean(res?.needAuthorization))
      },
      fail: () => {
        resolve(false)
      },
    })
  })
}

export const openOfficialPrivacyContract = (): Promise<boolean> => {
  return new Promise((resolve) => {
    const api = getWechatPrivacyApi()
    if (typeof api.openPrivacyContract !== 'function') {
      resolve(false)
      return
    }

    api.openPrivacyContract({
      success: () => resolve(true),
      fail: () => resolve(false),
    })
  })
}

export const subscribePrivacyPrompt = (onNeedAuthorization: () => void): (() => void) => {
  ensurePrivacyListenerRegistered()
  promptHandlers.push(onNeedAuthorization)

  return () => {
    const index = promptHandlers.lastIndexOf(onNeedAuthorization)
    if (index >= 0) {
      promptHandlers.splice(index, 1)
    }
  }
}

export const requestNativePrivacyAuthorization = () => {
  ensurePrivacyListenerRegistered()
  const api = getWechatPrivacyApi()
  if (typeof api.requirePrivacyAuthorize !== 'function') {
    return
  }

  api.requirePrivacyAuthorize({
    success: () => {},
    fail: () => {},
  })
}

export const resolvePendingPrivacyAuthorization = (buttonId: string) => {
  markPrivacyAcceptedLocally()
  flushResolvers({
    event: 'agree',
    buttonId,
  })
}

export const rejectPendingPrivacyAuthorization = () => {
  flushResolvers({
    event: 'disagree',
  })
}
