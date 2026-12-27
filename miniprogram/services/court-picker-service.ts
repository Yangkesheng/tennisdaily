import { copyCourt, sameCourt, validateCourt, type CourtLocation, type CourtSnapshot } from '../models/court'
import { chooseCourtLocation, type LocationResult } from './location-service'
import { listSessionsPageRemote } from './session-api-service'

// Slice before filtering: older records must not fill gaps in the latest three.
export const recentMapCourts = (records: CourtSnapshot[]): CourtSnapshot[] => {
  const courts: CourtSnapshot[] = []
  records.slice(0, 3).forEach((record) => {
    if (record.courtLocation && !validateCourt(record) && !courts.some((court) => sameCourt(court, record))) {
      courts.push(copyCourt(record))
    }
  })
  return courts
}

export const chooseCourtWithHistory = async (current: CourtLocation | null): Promise<LocationResult> => {
  let courts: CourtSnapshot[]
  try {
    const result = await listSessionsPageRemote({ page: 1, pageSize: 3 })
    courts = recentMapCourts(result.list)
  } catch {
    wx.showToast({ title: '最近球场加载失败，可继续地图选场', icon: 'none' })
    return chooseCourtLocation(current)
  }
  if (!courts.length) return chooseCourtLocation(current)
  return new Promise((resolve) => {
    wx.navigateTo({
      url: '/pages/court-map/court-map',
      events: {
        courtSelected: (court: CourtSnapshot) => resolve({ status: 'selected', court: copyCourt(court) }),
        courtCancelled: () => resolve({ status: 'cancelled' }),
      },
      success: ({ eventChannel }) => eventChannel.emit('initializeCourts', { courts, current }),
      fail: () => resolve({ status: 'failed', message: '暂时无法打开选场页面，请稍后重试' }),
    })
  })
}
