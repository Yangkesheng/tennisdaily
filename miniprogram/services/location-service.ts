import { roundCoordinate, trimCourtText, validateCourt, type CourtLocation, type CourtSnapshot } from '../models/court'

export type LocationResult =
  | { status: 'selected'; court: CourtSnapshot }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string; reason?: LocationFailureReason }

export type LocationFailureReason = 'permission' | 'privacy' | 'configuration' | 'unsupported' | 'systemLocation' | 'network' | 'unknown'

export const classifyLocationFailure = (error: unknown, stage: 'privacy' | 'chooseLocation'): Extract<LocationResult, { status: 'failed' }> => {
  const record = error && typeof error === 'object' ? error as { errMsg?: unknown; errCode?: unknown; errno?: unknown; message?: unknown } : {}
  const text = typeof record.errMsg === 'string' ? record.errMsg : typeof record.message === 'string' ? record.message : ''
  let reason: LocationFailureReason = 'unknown'
  let message = '暂时无法打开地图，请稍后重试，也可以手动填写球场。'
  if (/requiredPrivateInfos|permission value|api.*(?:scope|permission)|no permission to call|not declared in.*app\.json/i.test(text)) {
    reason = 'configuration'
    message = '地图接口配置或开通权限尚未就绪，请检查小程序后台的位置接口权限及配置；暂时可手动填写球场。'
  }
  if (record.errno === 112 || record.errCode === 112 || /not declared.*privacy|privacy.*not declared/i.test(text)) {
    reason = 'configuration'
    message = '地图选场尚未完成隐私配置，请联系开发者处理；可先手动填写球场。'
  } else if (/privacy|隐私/i.test(text) || stage === 'privacy') {
    reason = 'privacy'
    message = '地图选场的隐私授权未完成，请检查微信后台隐私保护指引是否已声明位置信息，并在同意授权后重试。'
  } else if (/system.*(?:permission|location)|location.*(?:disabled|switch)|系统.*定位/i.test(text)) {
    reason = 'systemLocation'
    message = '系统定位服务或微信的位置权限不可用，请在设备系统设置中检查后重试，也可以手动填写。'
  } else if (reason === 'unknown' && /auth(?:orize)?[ :_-]*(?:deny|denied)|user.*(?:deny|denied)|scope\.userLocation/i.test(text)) {
    reason = 'permission'
    message = '尚未允许使用位置信息，可以前往小程序设置检查授权，或继续手动填写球场。'
  } else if (reason === 'unknown' && /not support|not a function|unsupported/i.test(text)) {
    reason = 'unsupported'
    message = '当前微信或开发者工具不支持地图选场，请升级后重试，或手动填写球场。'
  } else if (reason === 'unknown' && /network|timeout|timed out/i.test(text)) {
    reason = 'network'
    message = '地图服务连接失败，请检查网络后重试，也可以手动填写球场。'
  }
  // Never print raw platform errors: they can contain unexpected payloads.
  console.warn('court-location failed', { stage, reason,
    errCode: typeof record.errCode === 'number' ? record.errCode : typeof record.errno === 'number' ? record.errno : undefined })
  return { status: 'failed', message, reason }
}

export const showCourtLocationFailure = (failure: Extract<LocationResult, { status: 'failed' }>): void => {
  const canOpenSettings = failure.reason === 'permission'
  wx.showModal({ title: '地图选场暂不可用', content: failure.message,
    showCancel: canOpenSettings, confirmText: canOpenSettings ? '检查授权' : '知道了',
    cancelText: '手动填写',
    success: (result) => {
      if (canOpenSettings && result.confirm) wx.openSetting({})
    },
  })
}

const coordinateValue = (value: unknown): number => {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
}

// The bundled WeChat typings identify chooseLocation coordinates as GCJ-02.
export const chooseCourtLocation = (current: CourtLocation | null): Promise<LocationResult> => new Promise((resolve) => {
  const unavailable = (error: unknown = { errMsg: 'unsupported' }) => resolve(classifyLocationFailure(error, 'chooseLocation'))
  if (typeof wx.chooseLocation !== 'function') {
    unavailable()
    return
  }
  const open = () => {
    try {
      wx.chooseLocation({
        ...(current ? { latitude: current.latitude, longitude: current.longitude } : {}),
        success: (res) => {
          const latitude = coordinateValue(res.latitude)
          const longitude = coordinateValue(res.longitude)
          const court: CourtSnapshot = {
            courtName: trimCourtText(res.name || ''),
            courtLocation: { address: trimCourtText(res.address || ''), latitude, longitude, coordinateSystem: 'gcj02' },
          }
          const message = validateCourt(court)
          if (!court.courtName || message) {
            resolve({ status: 'failed', message: message || '未获取到球场名称，请手动填写' })
            return
          }
          court.courtLocation!.latitude = roundCoordinate(latitude)
          court.courtLocation!.longitude = roundCoordinate(longitude)
          resolve({ status: 'selected', court })
        },
        fail: (error) => resolve(/\bcancel\b/i.test(error.errMsg || '')
          ? { status: 'cancelled' }
          : classifyLocationFailure(error, 'chooseLocation')),
      })
    } catch (error) {
      unavailable(error)
    }
  }
  try {
    if (typeof wx.requirePrivacyAuthorize === 'function') {
      wx.requirePrivacyAuthorize({
        success: open,
        fail: (error) => resolve(classifyLocationFailure(error, 'privacy')),
      })
    } else {
      open()
    }
  } catch (error) {
    unavailable(error)
  }
})
