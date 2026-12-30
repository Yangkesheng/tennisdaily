import type { PersonalRecords } from '../../models/records'
import type { RacketDashboard } from '../../models/racket'
import type { ShoeStats } from '../../models/shoe'
import { getAdminPermissionsFromApi, getCurrentUserFromApi, getToken, redirectToLogin, type UserProfile } from '../../services/auth-service'
import { getPersonalRecordsFromApi } from '../../services/records-api-service'
import { getRacketStatsFromApi } from '../../services/racket-api-service'
import { getShoeStatsFromApi } from '../../services/shoe-api-service'
import { getUserSettingsFromApi } from '../../services/user-settings-service'

interface ProfileData {
  isLoggedIn: boolean
  user: UserProfile | null
  signature: string
  isExpenseVisible: boolean
  streakDays: number
  streakVisible: boolean
  playingYearsText: string
  totalCount: number
  totalHoursText: string
  totalCostText: string
  championCount: number
  dashboard: RacketDashboard
  shoeDashboard: ShoeStats
  gearTotalCostText: string
  isAdmin: boolean
}

const createEmptyRacketDashboard = (): RacketDashboard => ({
  racketCount: 0,
  racketCost: 0,
  stringingCost: 0,
  totalCost: 0,
  racketCostText: '0.00',
  stringingCostText: '0.00',
  totalCostText: '0.00',
})

const createEmptyShoeDashboard = (): ShoeStats => ({
  shoeCount: 0,
  shoeCost: 0,
  totalCost: 0,
  shoeCostText: '0.00',
  totalCostText: '0.00',
})

const createGuestDashboardState = () => ({
  isLoggedIn: false,
  user: null,
  signature: '',
  streakDays: 0,
  streakVisible: false,
  playingYearsText: '',
  totalCount: 0,
  totalHoursText: '0.0',
  totalCostText: '0',
  championCount: 0,
  dashboard: createEmptyRacketDashboard(),
  shoeDashboard: createEmptyShoeDashboard(),
  gearTotalCostText: '0',
  isAdmin: false,
})

let profileRefreshSeq = 0
let isLoginModalOpen = false

const promptLoginModal = () => {
  if (isLoginModalOpen) {
    return
  }

  isLoginModalOpen = true
  wx.showModal({
    title: '您还未登录',
    content: '请先登录再进行操作',
    cancelText: '取消',
    confirmText: '立即登录',
    confirmColor: '#285aa6',
    success: (res) => {
      isLoginModalOpen = false
      if (res.confirm) {
        redirectToLogin()
      }
    },
    fail: () => {
      isLoginModalOpen = false
    },
    complete: () => {
      isLoginModalOpen = false
    },
  })
}

const formatMoneyText = (value: number, fractionDigits = 1) => {
  if (!value) {
    return '0'
  }

  return Number.isInteger(value) ? `${value}` : value.toFixed(fractionDigits)
}

const getPlayingYearsText = (value?: number | null) => {
  if (!value || value < 190000) {
    return ''
  }

  const startYear = Math.floor(value / 100)
  const startMonth = value % 100
  const now = new Date()
  let totalMonths = (now.getFullYear() - startYear) * 12 + (now.getMonth() + 1 - startMonth)
  if (totalMonths < 0) {
    totalMonths = 0
  }

  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  if (years <= 0 && months <= 0) {
    return ''
  }
  return months > 0 ? `${years} 年 ${months} 个月` : `${years} 年`
}

const buildRecordsView = (records: PersonalRecords) => {
  return {
    streakDays: records.currentStreakDays,
    streakVisible: records.currentStreakDays > 0,
    totalCount: records.totalCount,
    totalHoursText: (records.totalMinutes / 60).toFixed(1),
    totalCostText: formatMoneyText(records.totalCost),
    championCount: records.championCount,
  }
}

Component({
  data: {
    ...createGuestDashboardState(),
    isExpenseVisible: true,
  } as ProfileData,
  pageLifetimes: {
    show() {
      this.refreshDashboard()
    },
  },
  methods: {
    async refreshDashboard() {
      const requestSeq = ++profileRefreshSeq

      if (!getToken()) {
        this.setData(createGuestDashboardState())
        return
      }

      if (!this.data.isLoggedIn) {
        this.setData({ isLoggedIn: true })
      }

      try {
        const [records, dashboard, shoeDashboard, user, settings, permissions] = await Promise.all([
          getPersonalRecordsFromApi(),
          getRacketStatsFromApi(),
          getShoeStatsFromApi(),
          getCurrentUserFromApi(),
          getUserSettingsFromApi(),
          getAdminPermissionsFromApi().catch(() => ({ isAdmin: false })),
        ])

        if (requestSeq !== profileRefreshSeq || !getToken()) {
          return
        }

        this.setData({
          ...buildRecordsView(records),
          isLoggedIn: true,
          user,
          signature: settings.signature || '',
          playingYearsText: getPlayingYearsText(user.startPlayingDate),
          dashboard,
          shoeDashboard,
          gearTotalCostText: formatMoneyText(dashboard.totalCost + shoeDashboard.totalCost, 2),
          isAdmin: permissions.isAdmin,
        })
      } catch (error) {
        if (requestSeq !== profileRefreshSeq) {
          return
        }

        if (!getToken()) {
          this.setData(createGuestDashboardState())
          return
        }

        wx.showToast({
          title: error instanceof Error ? error.message : '服务暂时不可用',
          icon: 'none',
        })
      }
    },
    toggleExpenseVisible() {
      this.setData({
        isExpenseVisible: !this.data.isExpenseVisible,
      })
    },
    goLogin() {
      if (getToken()) {
        return
      }

      redirectToLogin()
    },
    ensureUserLoggedIn() {
      if (getToken()) {
        return true
      }

      promptLoginModal()
      return false
    },
    goRecords() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({
        url: '/pages/records/records',
      })
    },
    goShoes() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({
        url: '/pages/shoes/shoes',
      })
    },
    goRackets() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({
        url: '/pages/rackets/rackets',
      })
    },
    goUserProfile() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({
        url: '/pages/user-profile/user-profile',
      })
    },
    goFeedback() {
      wx.navigateTo({
        url: '/pages/feedback/feedback',
      })
    },
    goPrivacy() {
      wx.navigateTo({
        url: '/pages/privacy/privacy',
      })
    },
    goSettings() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({
        url: '/pages/settings/settings',
      })
    },
    goAdminAnalytics() {
      if (!this.ensureUserLoggedIn()) {
        return
      }

      wx.navigateTo({ url: '/pages/admin-analytics/admin-analytics' })
    },
    onShareAppMessage() {
      return {
        title: '我的网球日记',
        path: '/pages/profile/profile',
      }
    },
    onShareTimeline() {
      return {
        title: '我的网球日记',
      }
    },
  },
})
