import { ensurePrivacyAuthorized, getCurrentUserFromApi, getToken, loginWithWechat, updateUserProfile } from '../../services/auth-service'
import { trackAppOpen } from '../../services/app-analytics-service'

const PRIVACY_ACCEPTED_STORAGE_KEY = 'privacy_policy_accepted_20261117'
const MAX_NICKNAME_LENGTH = 20
const GUEST_ACCESSIBLE_ROUTES = new Set([
  'pages/index/index',
  'pages/calendar/calendar',
  'pages/profile/profile',
  'pages/feedback/feedback',
  'pages/privacy/privacy',
])

const normalizeRoute = (route?: string) => (route || '').replace(/^\/+/, '')

const leaveLoginPage = (options?: {
  guestFallback?: boolean
  complete?: () => void
}) => {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  const previousRoute = pages.length > 1 ? normalizeRoute(pages[pages.length - 2]?.route) : ''
  const canNavigateBack = pages.length > 1
    && previousRoute !== ''
    && previousRoute !== 'pages/login/login'
    && (!options?.guestFallback || GUEST_ACCESSIBLE_ROUTES.has(previousRoute))

  if (canNavigateBack) {
    wx.navigateBack({
      delta: 1,
      success: () => {
        options?.complete?.()
      },
      fail: () => {
        wx.switchTab({
          url: '/pages/index/index',
          complete: options?.complete,
        })
      },
    })
    return
  }

  wx.switchTab({
    url: '/pages/index/index',
    complete: options?.complete,
  })
}

interface LoginData {
  isLoggingIn: boolean
  isSavingNickname: boolean
  needsNickname: boolean
  nickname: string
  nicknameLength: number
  nicknamePreviewChar: string
  nicknameError: string
  isNicknameFocused: boolean
  showPrivacyDialog: boolean
}

interface NicknameInputEvent {
  detail: {
    value: string
  }
}

const getNicknamePreviewChar = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'T'
  }
  return Array.from(trimmed)[0] || 'T'
}

const getNicknameLength = (value: string): number => {
  return Math.min(MAX_NICKNAME_LENGTH, Array.from(value).length)
}

Component<LoginData, {}, WechatMiniprogram.IAnyObject, { nicknameInputValue: string }>({
  data: {
    isLoggingIn: false,
    isSavingNickname: false,
    needsNickname: false,
    nickname: '',
    nicknameLength: 0,
    nicknamePreviewChar: 'T',
    nicknameError: '',
    isNicknameFocused: false,
    showPrivacyDialog: false,
  } as LoginData,
  pageLifetimes: {
    show() {
      if (this.data.isLoggingIn || this.data.isSavingNickname) {
        this.setData({
          isLoggingIn: false,
          isSavingNickname: false,
        })
      }
      this.enterHomeIfLoggedIn()
    },
  },
  methods: {
    async enterHomeIfLoggedIn() {
      if (!getToken()) {
        return
      }

      try {
        const user = await getCurrentUserFromApi()
        if (!user.nickname) {
          this.nicknameInputValue = ''
          this.setData({
            needsNickname: true,
            nickname: '',
            nicknameLength: 0,
            nicknamePreviewChar: 'T',
            nicknameError: '',
            isNicknameFocused: false,
          })
          return
        }

        leaveLoginPage()
      } catch {
        // token 无效时停留登录页，用户重新点击微信快捷登录
      }
    },
    async onLogin() {
      if (this.data.isLoggingIn) {
        return
      }

      if (wx.getStorageSync(PRIVACY_ACCEPTED_STORAGE_KEY) !== '1') {
        this.setData({
          showPrivacyDialog: true,
        })
        return
      }

      this.setData({ isLoggingIn: true })

      try {
        await loginWithWechat()
        void trackAppOpen()
        const user = await getCurrentUserFromApi()

        if (!user.nickname) {
          this.nicknameInputValue = ''
          this.setData({
            isLoggingIn: false,
            needsNickname: true,
            nickname: '',
            nicknameLength: 0,
            nicknamePreviewChar: 'T',
            nicknameError: '',
            isNicknameFocused: false,
          })
          wx.showToast({
            title: '请设置昵称',
            icon: 'none',
          })
          return
        }

        wx.showToast({
          title: '登录成功',
          icon: 'success',
        })
        leaveLoginPage({
          complete: () => {
            this.setData({ isLoggingIn: false })
          },
        })
      } catch (error) {
        this.setData({ isLoggingIn: false })
        wx.showToast({
          title: error instanceof Error ? error.message : '登录失败，请重试',
          icon: 'none',
        })
      }
    },
    onNicknameFocus() {
      this.setData({ isNicknameFocused: true })
    },
    onNicknameInput(event: NicknameInputEvent) {
      const value = event.detail.value
      this.nicknameInputValue = value
      const patch: Partial<LoginData> = {
        nickname: value,
        nicknameLength: getNicknameLength(value),
        nicknamePreviewChar: getNicknamePreviewChar(value),
      }
      if (this.data.nicknameError && value.trim()) {
        patch.nicknameError = ''
      }
      this.setData(patch)
    },
    syncNicknameValue(event: NicknameInputEvent) {
      const value = event.detail.value
      this.nicknameInputValue = value
      this.setData({
        nickname: value,
        nicknameLength: getNicknameLength(value),
        nicknamePreviewChar: getNicknamePreviewChar(value),
        nicknameError: value.trim() ? '' : this.data.nicknameError,
      })
    },
    onNicknameBlur(event: NicknameInputEvent) {
      const value = event.detail.value
      this.nicknameInputValue = value
      this.setData({
        nickname: value,
        nicknameLength: getNicknameLength(value),
        nicknamePreviewChar: getNicknamePreviewChar(value),
        nicknameError: value.trim() ? '' : this.data.nicknameError,
        isNicknameFocused: false,
      })
    },
    clearNickname() {
      if (this.data.isSavingNickname) {
        return
      }
      this.nicknameInputValue = ''
      this.setData({
        nickname: '',
        nicknameLength: 0,
        nicknamePreviewChar: 'T',
        nicknameError: '',
      })
    },
    onAcceptPrivacy() {
      this.setData({
        showPrivacyDialog: false,
      })
      this.onLogin()
    },
    onRejectPrivacy() {
      this.setData({
        showPrivacyDialog: false,
      })
      wx.showToast({
        title: '已取消登录，可继续浏览体验',
        icon: 'none',
      })
    },
    backToExperience() {
      leaveLoginPage({
        guestFallback: !this.data.needsNickname,
      })
    },
    openPrivacyPolicy() {
      wx.navigateTo({
        url: '/pages/privacy/privacy',
      })
    },
    async enterWithNickname() {
      if (this.data.isSavingNickname) {
        return
      }

      const nickname = (this.nicknameInputValue || this.data.nickname).trim()
      if (!nickname) {
        this.setData({
          nicknameError: '请输入昵称',
        })
        wx.showToast({
          title: '请输入昵称',
          icon: 'none',
        })
        return
      }

      this.setData({
        isSavingNickname: true,
        nicknameError: '',
      })

      try {
        await ensurePrivacyAuthorized()
        await updateUserProfile({
          nickname,
          avatarUrl: '',
        })
        wx.showToast({
          title: '欢迎上场',
          icon: 'success',
        })
        leaveLoginPage({
          complete: () => {
            this.setData({ isSavingNickname: false })
          },
        })
      } catch (error) {
        this.setData({ isSavingNickname: false })
        wx.showToast({
          title: error instanceof Error ? error.message : '保存失败，请重试',
          icon: 'none',
        })
      }
    },
  },
})
