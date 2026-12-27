import type { Racket, StringHealthState } from '../models/racket'

interface StringingAdvice {
  text: string
  tone: 'good' | 'watch' | 'replace'
}

const adviceByState: Record<StringHealthState, StringingAdvice> = {
  fresh: { text: '下次上场时留意击球手感', tone: 'good' },
  peak: { text: '手感稳定可继续使用', tone: 'good' },
  good: { text: '留意弹性和控球变化', tone: 'good' },
  decline: { text: '若手感下降，可考虑重穿', tone: 'watch' },
  dead: { text: '若控球或舒适度下降，可安排重穿', tone: 'replace' },
  expired: { text: '建议结合手感安排重穿', tone: 'replace' },
}

export const formatStringingDuration = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (!hours) return `${remainder} 分钟`
  return remainder ? `${hours} 小时 ${remainder} 分` : `${hours} 小时`
}

export const formatChartDuration = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (!hours) return `${remainder}m`
  return remainder ? `${hours}h${remainder}m` : `${hours}h`
}

const formatStringingAge = (date: string): string => {
  if (!date) return ''

  const [year, month, day] = date.slice(0, 10).split('-').map(Number)
  const dayMs = 86_400_000
  const shanghaiOffsetMs = 8 * 3_600_000
  const today = Math.floor((Date.now() + shanghaiOffsetMs) / dayMs)
  const stringingDay = Date.UTC(year, month - 1, day) / dayMs
  const days = today - stringingDay
  if (!Number.isFinite(days) || days < 0) return ''
  return days === 0 ? '今天穿线' : `已穿 ${days} 天`
}

export const createStringingUsageView = (racket: Racket) => {
  const sessions = racket.recentStringingUsage || []
  const minutesByDay = new Map<string, number>()
  for (const session of sessions) {
    const day = session.date.slice(0, 10)
    minutesByDay.set(day, (minutesByDay.get(day) || 0) + session.durationMinutes)
  }
  const days = Array.from(minutesByDay)
  const maxMinutes = Math.max(1, ...minutesByDay.values())
  const state = racket.stringHealth?.state
  const bars = days.map(([day, minutes], index) => ({
    day,
    height: Math.max(4, Math.round(minutes / maxMinutes * 36)),
    dateText: day.slice(5).replace('-', '/'),
    durationText: formatChartDuration(minutes),
    isLatest: index === days.length - 1,
  }))
  const visibleBars = 6
  const latestBars = bars.slice(-visibleBars)
  const earlierBars = bars.slice(0, -visibleBars)

  return {
    totalText: formatStringingDuration(racket.afterStringingUsageMinutes),
    ageText: formatStringingAge(racket.lastStringDate),
    latestBars,
    earlierBars,
    dayCount: bars.length,
    canSwipe: bars.length > visibleBars,
    advice: state ? adviceByState[state] || null : null,
  }
}
