import { type CourtLocation, type CourtSnapshot } from '../../models/court'
import { chooseCourtLocation, showCourtLocationFailure } from '../../services/location-service'

interface MapMarker {
  id: number
  latitude: number
  longitude: number
  title: string
  iconPath: string
  width: number
  height: number
  callout: { content: string; display: 'ALWAYS'; padding: number; borderRadius: number }
}

Page({
  data: {
    courts: [] as CourtSnapshot[],
    markers: [] as MapMarker[],
    points: [] as { latitude: number; longitude: number }[],
    latitude: 0,
    longitude: 0,
    selectedIndex: 0,
    choosingLocation: false,
    returning: false,
    ready: false,
  },
  current: null as CourtLocation | null,
  alive: true,
  delivered: false,
  onLoad() {
    this.alive = true
    this.getOpenerEventChannel().on('initializeCourts', (payload: { courts: CourtSnapshot[]; current: CourtLocation | null }) => {
      if (!this.alive) return
      this.current = payload.current
      const courts = payload.courts.filter((court) => court.courtLocation)
      const markers: MapMarker[] = courts.map((court, index) => ({
        id: index, latitude: court.courtLocation!.latitude, longitude: court.courtLocation!.longitude,
        title: court.courtName, iconPath: '/assets/court-pin.png', width: 28, height: 36,
        callout: { content: court.courtName, display: 'ALWAYS', padding: 8, borderRadius: 8 },
      }))
      if (!markers.length) return
      this.setData({ courts, markers, points: markers.map(({ latitude, longitude }) => ({ latitude, longitude })),
        latitude: markers[0].latitude, longitude: markers[0].longitude, ready: true })
    })
  },
  onUnload() {
    this.alive = false
    if (!this.delivered && !this.data.returning) this.getOpenerEventChannel().emit('courtCancelled')
  },
  selectMarker(event: WechatMiniprogram.CustomEvent<{ markerId: number }>) {
    if (this.data.choosingLocation || this.data.returning) return
    const index = event.detail.markerId
    if (this.data.courts[index]) this.setData({ selectedIndex: index })
  },
  selectCourt(event: WechatMiniprogram.TouchEvent) {
    if (this.data.choosingLocation || this.data.returning) return
    const index = Number(event.currentTarget.dataset.index)
    const court = this.data.courts[index]
    if (court && court.courtLocation) this.setData({ selectedIndex: index,
      latitude: court.courtLocation.latitude, longitude: court.courtLocation.longitude })
  },
  confirmCourt() {
    if (this.data.choosingLocation || this.data.returning) return
    const court = this.data.courts[this.data.selectedIndex]
    if (court) this.finish(court)
  },
  finish(court: CourtSnapshot) {
    if (!this.alive || this.data.returning) return
    this.setData({ returning: true })
    // Deliver only after navigation succeeds, so a failed back can be retried.
    const channel = this.getOpenerEventChannel()
    wx.navigateBack({
      success: () => { this.delivered = true; channel.emit('courtSelected', court) },
      fail: () => { if (this.alive) this.setData({ returning: false }) },
    })
  },
  async searchCourt() {
    if (this.data.choosingLocation || this.data.returning) return
    this.setData({ choosingLocation: true })
    try {
      const result = await chooseCourtLocation(this.current)
      if (!this.alive) return
      if (result.status === 'selected') this.finish(result.court)
      if (result.status === 'failed') showCourtLocationFailure(result)
    } finally {
      if (this.alive) this.setData({ choosingLocation: false })
    }
  },
})
