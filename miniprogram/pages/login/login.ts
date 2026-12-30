import { ensurePrivacyAuthorized, getCurrentUserFromApi, getToken, loginWithWechat, updateUserProfile } from '../../services/auth-service'
import { trackAppOpen } from '../../services/app-analytics-service'
import {
  getPrivacyNeedAuthorization,
  markPrivacyAcceptedLocally,
  openOfficialPrivacyContract,
  rejectPendingPrivacyAuthorization,
  requestNativePrivacyAuthorization,
  resolvePendingPrivacyAuthorization,
  subscribePrivacyPrompt,
} from '../../services/privacy-service'

const MAX_NICKNAME_LENGTH = 20
const AGREEMENT_SHAKE_DURATION_MS = 420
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
  needsPrivacyAuth: boolean
  agreed: boolean
  agreementHighlight: boolean
  agreementShake: boolean
  nickname: string
  nicknameLength: number
  nicknameError: string
  isNicknameFocused: boolean
}

interface LoginInstanceExtras {
  nicknameInputValue: string
  agreementShakeTimer?: ReturnType<typeof setTimeout>
  unsubscribePrivacyPrompt?: () => void
}

interface NicknameInputEvent {
  detail: {
    value: string
  }
}

const getNicknameLength = (value: string): number => {
  return Math.min(MAX_NICKNAME_LENGTH, Array.from(value).length)
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof Error && error.message) {
    return error.message
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message) {
      return message
    }
  }
  return fallback
}

Component<LoginData, {}, WechatMiniprogram.IAnyObject, LoginInstanceExtras>({
  data: {
    isLoggingIn: false,
    isSavingNickname: false,
    needsNickname: false,
    needsPrivacyAuth: false,
    agreed: false,
    agreementHighlight: false,
    agreementShake: false,
    nickname: '',
    nicknameLength: 0,
    nicknameError: '',
    isNicknameFocused: false,
  } as LoginData,
  lifetimes: {
    detached() {
      this.clearAgreementShakeTimer()
      this.cleanupPrivacySubscription()
    },
  },
  pageLifetimes: {
    show() {
      if (this.data.isLoggingIn || this.data.isSavingNickname || this.data.agreementShake) {
        this.clearAgreementShakeTimer()
        this.setData({
          isLoggingIn: false,
          isSavingNickname: false,
          agreementShake: false,
        })
      }
      if (this.data.needsNickname) {
        this.ensureStage2PrivacySubscription()
        void this.checkStage2PrivacyAuthorization()
      }
      this.enterHomeIfLoggedIn()
    },
    hide() {
      this.clearAgreementShakeTimer()
      this.cleanupPrivacySubscription()
      if (this.data.agreementShake) {
        this.setData({ agreementShake: false })
      }
    },
  },
  methods: {
    clearAgreementShakeTimer() {
      if (this.agreementShakeTimer !== undefined) {
        clearTimeout(this.agreementShakeTimer)
        this.agreementShakeTimer = undefined
      }
    },
    cleanupPrivacySubscription() {
      if (this.unsubscribePrivacyPrompt) {
        this.unsubscribePrivacyPrompt()
        this.unsubscribePrivacyPrompt = undefined
      }
    },
    ensureStage2PrivacySubscription() {
      if (this.unsubscribePrivacyPrompt) {
        return
      }
      this.unsubscribePrivacyPrompt = subscribePrivacyPrompt(() => {
        if (!this.data.needsPrivacyAuth) {
          this.setData({ needsPrivacyAuth: true })
        }
      })
    },
    async checkStage2PrivacyAuthorization() {
      const needAuth = await getPrivacyNeedAuthorization()
      if (!this.data.needsNickname) {
        return
      }
      if (needAuth) {
        this.ensureStage2PrivacySubscription()
        this.setData({ needsPrivacyAuth: true })
        requestNativePrivacyAuthorization()
      } else if (this.data.needsPrivacyAuth) {
        this.setData({ needsPrivacyAuth: false })
      }
    },
    onStage2AgreePrivacy() {
      if (!this.data.needsPrivacyAuth) {
        return
      }
      this.setData({ needsPrivacyAuth: false })
      resolvePendingPrivacyAuthorization('stage2-privacy-agree-btn')
    },
    onStage2RejectPrivacy() {
      this.setData({ needsPrivacyAuth: false })
      rejectPendingPrivacyAuthorization()
    },
    notifyAgreementRequired() {
      this.clearAgreementShakeTimer()
      this.setData({
        agreementHighlight: true,
        agreementShake: true,
      })

      if (typeof wx.vibrateShort === 'function') {
        try {
          wx.vibrateShort({ type: 'light' })
        } catch {
          // 部分环境不支持轻震动时忽略
        }
      }

      wx.showToast({
        title: '请先阅读并同意《隐私保护指引》',
        icon: 'none',
      })

      this.agreementShakeTimer = setTimeout(() => {
        this.agreementShakeTimer = undefined
        if (this.data.agreementShake) {
          this.setData({ agreementShake: false })
        }
      }, AGREEMENT_SHAKE_DURATION_MS)
    },
    toggleAgreement() {
      if (this.data.isLoggingIn) {
        return
      }
      const nextAgreed = !this.data.agreed
      if (nextAgreed) {
        this.clearAgreementShakeTimer()
      }
      this.setData({
        agreed: nextAgreed,
        agreementHighlight: nextAgreed ? false : this.data.agreementHighlight,
        agreementShake: false,
      })
    },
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
            nicknameError: '',
            isNicknameFocused: false,
          })
          this.ensureStage2PrivacySubscription()
          void this.checkStage2PrivacyAuthorization()
          return
        }

        leaveLoginPage()
      } catch {
        // token 无效时停留登录页，用户重新点击微信一键登录
      }
    },
    onAgreePrivacyAuthorization() {
      if (!this.data.agreed) {
        return
      }
      resolvePendingPrivacyAuthorization('login-agree-btn')
      void this.onWechatLogin()
    },
    async onWechatLogin() {
      if (this.data.isLoggingIn) {
        return
      }

      if (!this.data.agreed) {
        this.notifyAgreementRequired()
        return
      }

      this.clearAgreementShakeTimer()
      this.setData({
        isLoggingIn: true,
        agreementHighlight: false,
        agreementShake: false,
      })

      try {
        markPrivacyAcceptedLocally()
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
            nicknameError: '',
            isNicknameFocused: false,
          })
          this.ensureStage2PrivacySubscription()
          void this.checkStage2PrivacyAuthorization()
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
          title: getErrorMessage(error, '登录失败，请重试'),
          icon: 'none',
        })
      }
    },
    onNicknameFocus() {
      this.setData({ isNicknameFocused: true })
    },
    onNicknameInput(event: NicknameInputEvent) {
      const value = event.detail?.value ?? ''
      this.nicknameInputValue = value
      const patch: Partial<LoginData> = {
        nickname: value,
        nicknameLength: getNicknameLength(value),
      }
      if (this.data.nicknameError && value.trim()) {
        patch.nicknameError = ''
      }
      this.setData(patch)
    },
    syncNicknameValue(event: NicknameInputEvent) {
      const value = event.detail?.value ?? ''
      this.nicknameInputValue = value
      this.setData({
        nickname: value,
        nicknameLength: getNicknameLength(value),
        nicknameError: value.trim() ? '' : this.data.nicknameError,
      })
    },
    onNicknameBlur(event: NicknameInputEvent) {
      const value = event.detail?.value ?? ''
      this.nicknameInputValue = value
      this.setData({
        nickname: value,
        nicknameLength: getNicknameLength(value),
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
        nicknameError: '',
      })
    },
    backToExperience() {
      leaveLoginPage({
        guestFallback: !this.data.needsNickname,
      })
    },
    async openPrivacyPolicy() {
      const opened = await openOfficialPrivacyContract()
      if (!opened) {
        wx.navigateTo({
          url: '/pages/privacy/privacy',
        })
      }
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
          title: getErrorMessage(error, '保存失败，请重试'),
          icon: 'none',
        })
      }
    },
  },
})
