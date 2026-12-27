import { getAdminPermissionsFromApi } from '../../services/auth-service'
import { getAdminAnalyticsFromApi, type AdminAnalyticsDay } from '../../services/admin-analytics-api-service'

interface AnalyticsRow extends AdminAnalyticsDay {
  label: string
  count: number
  barHeight: number
}

interface GrowthPoint {
  date: string
  label: string
  cumulativeUsers: number
  signupCount: number
  lineBottom: number
  segmentAngle: number
  signupHeight: number
  showLabel: boolean
  isStart: boolean
}

type MetricKey = 'newUsers' | 'newSessions' | 'newRackets' | 'newShoes' | 'newStringingRecords' | 'unregisteredOpeners'

const metricOptions: Array<{ key: MetricKey; label: string }> = [
  { key: 'newSessions', label: '打球记录' },
  { key: 'newRackets', label: '球拍' },
  { key: 'newShoes', label: '球鞋' },
  { key: 'newStringingRecords', label: '穿线' },
  { key: 'unregisteredOpeners', label: '未注册打开' },
]

const makeChartRows = (days: AdminAnalyticsDay[], metric: MetricKey): AnalyticsRow[] => {
  const recent = days.slice(-14)
  const max = Math.max(1, ...recent.map((day) => day[metric]))
  return recent.map((day) => {
    const count = day[metric]
    return {
      ...day,
      label: day.date.slice(5),
      count,
      barHeight: count === 0 ? 4 : Math.max(12, Math.round(count / max * 130)),
    }
  })
}

const makeGrowthPoints = (
  days: AdminAnalyticsDay[],
  usersAtStart: number,
  rangeDays: number,
  plotWidth: number,
): GrowthPoint[] => {
  const buckets: Array<{ date: string; signupCount: number; cumulativeUsers: number }> = []
  if (rangeDays === 90) {
    for (let index = 0; index < days.length; index += 7) {
      const group = days.slice(index, index + 7)
      const last = group[group.length - 1]
      if (!last) continue
      buckets.push({
        date: group[0].date,
        signupCount: group.reduce((sum, day) => sum + day.newUsers, 0),
        cumulativeUsers: Number.isFinite(last.cumulativeUsers) ? last.cumulativeUsers : usersAtStart,
      })
    }
  } else {
    days.forEach((day) => buckets.push({
      date: day.date,
      signupCount: day.newUsers,
      cumulativeUsers: Number.isFinite(day.cumulativeUsers) ? day.cumulativeUsers : usersAtStart,
    }))
  }

  const points = [
    { date: 'start', label: '期初', signupCount: 0, cumulativeUsers: usersAtStart, isStart: true },
    ...buckets.map((bucket) => ({
      ...bucket,
      label: bucket.date.slice(5),
      isStart: false,
    })),
  ]
  const values = points.map((point) => point.cumulativeUsers)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const xDistance = plotWidth / Math.max(1, points.length)
  const barMax = Math.max(1, ...points.map((point) => point.signupCount))
  const labelInterval = rangeDays === 30 ? 5 : rangeDays === 90 ? 2 : 1

  return points.map((point, index) => {
    const next = points[index + 1]
    const lineBottom = span === 0 ? 62 : 18 + Math.round((point.cumulativeUsers - min) / span * 88)
    const nextBottom = next
      ? (span === 0 ? 62 : 18 + Math.round((next.cumulativeUsers - min) / span * 88))
      : lineBottom
    return {
      ...point,
      lineBottom,
      segmentAngle: next ? Math.atan2(lineBottom - nextBottom, xDistance) * 180 / Math.PI : 0,
      signupHeight: point.isStart || point.signupCount === 0
        ? 3
        : Math.max(9, Math.round(point.signupCount / barMax * 48)),
      showLabel: point.isStart || index % labelInterval === 0 || index === points.length - 1,
    }
  })
}

const beijingDate = (now: number, offsetDays: number) =>
  new Date(now + (8 + offsetDays * 24) * 3600000).toISOString().slice(0, 10)

const makeActivity = (days: AdminAnalyticsDay[]) => {
  const counts = days.map(day => day.dailyActiveUsers)
  const complete = counts.slice(0, -1).filter((n): n is number => typeof n === 'number')
  const max = Math.max(1, ...counts.map(n => n ?? 0))
  return {
    today: counts[counts.length - 1] ?? '—',
    average: complete.length ? (complete.reduce((sum, n) => sum + n, 0) / complete.length).toFixed(1) : '—',
    rows: days.map(({ date, dailyActiveUsers: n }) => ({
      date,
      label: date.slice(5),
      value: n ?? '—',
      height: n ? Math.max(5, Math.round(n / max * 126)) : 0,
    })),
  }
}

Component({
  data: {
    loading: true,
    rangeDays: 30,
    rangeLabel: '最近 30 天',
    rangeCaption: '近 30 天 · 北京时间',
    generatedAt: '',
    totalUsers: 0,
    errorText: '',
    showDefinitions: false,
    metricKey: 'newSessions' as MetricKey,
    metricLabel: '打球记录',
    metricOptions,
    rawDays: [] as AdminAnalyticsDay[],
    newUsers: 0,
    newSessions: 0,
    newRackets: 0,
    newStringingRecords: 0,
    newShoes: 0,
    unregisteredOpeners: 0,
    activity: makeActivity([]),
    usersAtStart: 0,
    usersAtEnd: 0,
    netGrowthLabel: '+0',
    growthAvailable: false,
    growthChartWidth: '100%',
    growthPoints: [] as GrowthPoint[],
    barRows: [] as AnalyticsRow[],
  },
  lifetimes: {
    attached() {
      void this.loadAnalytics()
    },
  },
  methods: {
    async loadAnalytics() {
      this.setData({ loading: true, errorText: '' })
      try {
        const permission = await getAdminPermissionsFromApi()
        if (!permission.isAdmin) {
          wx.showToast({ title: '无权查看数据看板', icon: 'none' })
          wx.navigateBack()
          return
        }
        const now = Date.now()
        const result = await getAdminAnalyticsFromApi(beijingDate(now, 1 - this.data.rangeDays), beijingDate(now, 0))
        const viewportWidth = wx.getSystemInfoSync().windowWidth * 2
        const plotWidth = Math.max(500, viewportWidth - 96)
        const growthPlotWidth = this.data.rangeDays === 30 ? Math.max(plotWidth, 1050) : plotWidth
        const totals = result.days.reduce((acc, day) => ({
          newUsers: acc.newUsers + day.newUsers,
          newSessions: acc.newSessions + day.newSessions,
          newRackets: acc.newRackets + day.newRackets,
          newStringingRecords: acc.newStringingRecords + day.newStringingRecords,
          newShoes: acc.newShoes + day.newShoes,
        }), { newUsers: 0, newSessions: 0, newRackets: 0, newStringingRecords: 0, newShoes: 0 })
        // Older deployed API versions may omit cumulative-user fields. Never let
        // undefined/null values enter chart geometry or arithmetic.
        const growthAvailable = Number.isFinite(result.usersAtStart)
          && Number.isFinite(result.usersAtEnd)
          && result.days.every((day) => Number.isFinite(day.cumulativeUsers))
        const usersAtStart = growthAvailable ? result.usersAtStart : 0
        const usersAtEnd = growthAvailable ? result.usersAtEnd : 0
        const netGrowth = usersAtEnd - usersAtStart
        this.setData({
          ...totals,
          activity: makeActivity(result.days),
          totalUsers: result.totalUsers,
          usersAtStart,
          usersAtEnd,
          growthAvailable,
          netGrowthLabel: growthAvailable ? `${netGrowth >= 0 ? '+' : ''}${netGrowth}` : '待更新',
          unregisteredOpeners: result.unregisteredOpeners,
          rawDays: result.days,
          growthPoints: makeGrowthPoints(result.days, usersAtStart, this.data.rangeDays, growthPlotWidth),
          growthChartWidth: `${growthPlotWidth}rpx`,
          barRows: makeChartRows(result.days, this.data.metricKey),
          generatedAt: result.generatedAt,
        })
      } catch (error) {
        this.setData({ errorText: error instanceof Error ? error.message : '看板暂时无法加载' })
      } finally {
        this.setData({ loading: false })
      }
    },
    selectMetric(event: WechatMiniprogram.TouchEvent) {
      const metric = String(event.currentTarget.dataset.metric) as MetricKey
      const option = metricOptions.find((item) => item.key === metric)
      if (!option || metric === this.data.metricKey) return
      this.setData({
        metricKey: metric,
        metricLabel: option.label,
        barRows: makeChartRows(this.data.rawDays, metric),
      })
    },
    toggleDefinitions() {
      this.setData({ showDefinitions: !this.data.showDefinitions })
    },
    async selectRange(event: WechatMiniprogram.TouchEvent) {
      const days = Number(event.currentTarget.dataset.days)
      if (this.data.loading || ![7, 30, 90].includes(days) || days === this.data.rangeDays) return
      this.setData({ rangeDays: days, rangeLabel: `最近 ${days} 天`, rangeCaption: `近 ${days} 天 · 北京时间` })
      await this.loadAnalytics()
    },
  },
})
