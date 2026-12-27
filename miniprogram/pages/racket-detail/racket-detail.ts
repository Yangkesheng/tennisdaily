import type { Racket, StringingRecord, StringingUsageSession } from '../../models/racket'
import { deleteStringingRecordFromApi, getRacketDetailFromApi } from '../../services/racket-api-service'
import { formatChartDuration, formatStringingDuration } from '../../utils/stringing-usage'

const racketStatuses = {
  1: { label: '主力', className: 'primary' },
  2: { label: '在用', className: 'active' },
  3: { label: '退役', className: 'retired' },
} as const

interface StringingSpec {
  axis: '' | '竖线' | '横线'
  name: string
  gauge: string
  tension: string
}

interface StringingRecordView extends StringingRecord {
  isCurrent: boolean
  specs: StringingSpec[]
  usage: { hours: number; minutes: number } | null
}

const formatGauge = (mm?: number | null) => mm ? `${mm.toFixed(2)} mm` : ''

const getStringingSpecs = (record: StringingRecord): StringingSpec[] => {
  const { lines, stringName, verticalTension, horizontalTension } = record
  const main = lines?.main
  const cross = lines?.cross
  if (main && cross && (main.name !== cross.name || main.diameterMm !== cross.diameterMm)) {
    return [
      { axis: '竖线', name: main.name, gauge: formatGauge(main.diameterMm), tension: verticalTension ? `${verticalTension} 磅` : '' },
      { axis: '横线', name: cross.name, gauge: formatGauge(cross.diameterMm), tension: horizontalTension ? `${horizontalTension} 磅` : '' },
    ]
  }

  const tension = [verticalTension && `竖 ${verticalTension}`, horizontalTension && `横 ${horizontalTension}`]
    .filter(Boolean).join(' / ')
  return [{
    axis: '',
    name: main?.name || stringName,
    gauge: formatGauge(main?.diameterMm),
    tension: tension ? `${tension} 磅` : '',
  }]
}

interface StringingUsageBar extends StringingUsageSession {
  dateText: string
  timeText: string
  durationText: string
  height: number
  accessibilityLabel: string
}

interface RacketDetailData {
  racketId: number
  racket: Racket | null
  stringingRecords: StringingRecordView[]
  stringingUsageBars: StringingUsageBar[]
  stringingDurationText: string
  statusLabel: string
  statusClass: string
  purchasePriceText: string
  touchStartX: number
  touchStartY: number
  openedRecordId: number
  isSwipeAction: boolean
}

Page({
  data: {
    racketId: 0,
    racket: null,
    stringingRecords: [],
    stringingUsageBars: [],
    stringingDurationText: '',
    statusLabel: '',
    statusClass: '',
    purchasePriceText: '0.00',
    touchStartX: 0,
    touchStartY: 0,
    openedRecordId: 0,
    isSwipeAction: false,
  } as RacketDetailData,
  onLoad(options: { id?: string }) {
    const racketId = Number(options.id) || 0
    this.setData({ racketId })
  },
  onShow() {
    if (this.data.racketId) {
      this.loadDetail()
    }
  },
  onShareAppMessage() {
    const racketName = this.data.racket?.name

    return {
      title: racketName ? `我的 ${racketName}` : '我的网球装备',
      path: this.data.racketId ? `/pages/racket-detail/racket-detail?id=${this.data.racketId}` : '/pages/rackets/rackets',
    }
  },
  onShareTimeline() {
    const racketName = this.data.racket?.name

    return {
      title: racketName ? `我的 ${racketName}` : '我的网球装备',
      query: this.data.racketId ? `id=${this.data.racketId}` : '',
    }
  },
  async loadDetail() {
    if (!this.data.racketId) {
      return
    }

    try {
      const detail = await getRacketDetailFromApi(this.data.racketId)
      const racket = detail.racket
      const status = racketStatuses[racket.status]
      const sessions = detail.stringingUsageSessions || []
      const maxMinutes = sessions.reduce((max, session) => Math.max(max, session.durationMinutes), 1)
      this.setData({
        racket,
        stringingRecords: detail.stringingRecords.map((record, index) => ({
          ...record,
          isCurrent: index === 0 && status.className !== 'retired',
          specs: getStringingSpecs(record),
          usage: Number.isFinite(record.usageMinutes)
            ? { hours: Math.floor(record.usageMinutes / 60), minutes: record.usageMinutes % 60 }
            : null,
        })),
        stringingUsageBars: sessions.map((session) => ({
          ...session,
          dateText: session.date.slice(5, 10).replace('-', '/'),
          timeText: session.date.slice(11, 16),
          durationText: formatChartDuration(session.durationMinutes),
          height: session.durationMinutes / maxMinutes * 150,
          accessibilityLabel: `${session.date}，${formatStringingDuration(session.durationMinutes)}`,
        })),
        stringingDurationText: formatStringingDuration(racket.afterStringingUsageMinutes),
        openedRecordId: 0,
        isSwipeAction: false,
        statusLabel: status.label,
        statusClass: status.className,
        purchasePriceText: racket.purchasePrice.toFixed(2),
      })
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '详情加载失败',
        icon: 'none',
      })
    }
  },
  goStringing() {
    if (!this.data.racket) {
      return
    }

    wx.navigateTo({
      url: `/pages/stringing-edit/stringing-edit?id=${this.data.racket.id}&name=${encodeURIComponent(this.data.racket.name)}`,
    })
  },
  previewRacketImage() {
    const imageUrl = this.data.racket?.imageUrl
    if (!imageUrl) {
      return
    }

    wx.previewImage({
      urls: [imageUrl],
      current: imageUrl,
      showmenu: false,
    })
  },
  onRecordTouchStart(event: WechatMiniprogram.TouchEvent) {
    const touch = event.touches[0]
    if (!touch) {
      return
    }

    this.setData({
      touchStartX: touch.clientX,
      touchStartY: touch.clientY,
      isSwipeAction: false,
    })
  },
  onRecordTouchEnd(event: WechatMiniprogram.TouchEvent) {
    const touch = event.changedTouches[0]
    const recordId = Number(event.currentTarget.dataset.id) || 0
    if (!touch || !recordId) {
      return
    }

    const deltaX = touch.clientX - this.data.touchStartX
    const deltaY = touch.clientY - this.data.touchStartY
    if (Math.abs(deltaY) > 50 || Math.abs(deltaX) < 60) {
      return
    }

    this.setData({
      openedRecordId: deltaX < 0 ? recordId : 0,
      isSwipeAction: true,
    })
  },
  editStringingRecord(event: WechatMiniprogram.TouchEvent) {
    const recordId = Number(event.currentTarget.dataset.id) || 0
    if (this.data.isSwipeAction) {
      this.setData({ isSwipeAction: false })
      return
    }
    if (this.data.openedRecordId) {
      this.setData({ openedRecordId: 0 })
      return
    }
    if (!this.data.racket || !recordId) {
      return
    }

    const record = this.data.stringingRecords.find((item) => item.id === recordId)
    if (!record) {
      return
    }

    const query = [
      `id=${this.data.racket.id}`,
      `name=${encodeURIComponent(this.data.racket.name)}`,
      `recordId=${record.id}`,
      `stringName=${encodeURIComponent(record.stringName)}`,
      `storeName=${encodeURIComponent(record.storeName || '')}`,
      `verticalTension=${encodeURIComponent(`${record.verticalTension || ''}`)}`,
      `horizontalTension=${encodeURIComponent(`${record.horizontalTension || ''}`)}`,
      `cost=${encodeURIComponent(`${record.cost || ''}`)}`,
      `stringDate=${encodeURIComponent(record.stringDate || '')}`,
    ].join('&')

    wx.navigateTo({
      url: `/pages/stringing-edit/stringing-edit?${query}`,
    })
  },
  deleteStringingRecord(event: WechatMiniprogram.TouchEvent) {
    const recordId = Number(event.currentTarget.dataset.id) || 0
    if (!this.data.racketId || !recordId) {
      return
    }

    wx.showModal({
      title: '删除穿线记录',
      content: '删除后不会在穿线记录中显示',
      confirmText: '删除',
      confirmColor: '#d93025',
      success: async (res) => {
        if (!res.confirm) {
          return
        }

        try {
          await deleteStringingRecordFromApi(this.data.racketId, recordId)
          wx.showToast({ title: '已删除', icon: 'success' })
          this.setData({ openedRecordId: 0 })
          this.loadDetail()
        } catch (error) {
          wx.showToast({
            title: error instanceof Error ? error.message : '删除失败',
            icon: 'none',
          })
        }
      },
    })
  },
  goEdit() {
    if (!this.data.racketId) {
      return
    }

    wx.navigateTo({
      url: `/pages/racket-edit/racket-edit?id=${this.data.racketId}`,
    })
  },
})
