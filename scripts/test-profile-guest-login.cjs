const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const root = path.join(__dirname, '..')
const profileDir = path.join(root, 'miniprogram/pages/profile')
const loginDir = path.join(root, 'miniprogram/pages/login')

const profileWxml = fs.readFileSync(path.join(profileDir, 'profile.wxml'), 'utf8')
const profileWxss = fs.readFileSync(path.join(profileDir, 'profile.wxss'), 'utf8')
const profileTs = fs.readFileSync(path.join(profileDir, 'profile.ts'), 'utf8')
const loginTs = fs.readFileSync(path.join(loginDir, 'login.ts'), 'utf8')

// 1. Static WXML / WXSS checks for guest header, contrast, geometry, and copy restraint
const guestHeaderMatch = profileWxml.match(/<view[\s\S]*?wx:if="\{\{!isLoggedIn\}\}"[\s\S]*?<\/view>\s*<view wx:else class="profile-header">/)
assert.ok(guestHeaderMatch, 'profile.wxml splits guest and logged-in header branches')
const guestHeader = guestHeaderMatch[0]
assert.match(guestHeader, /class="profile-header profile-header--guest"/, 'guest header has dedicated class')
assert.match(guestHeader, /hover-class="profile-header-pressed"/, 'guest header provides press feedback')
assert.match(guestHeader, /bindtap="goLogin"/, 'tapping guest header navigates to login')
assert.match(guestHeader, /class="avatar-button avatar-button--login"/, 'guest avatar button has login modifier')
assert.match(guestHeader, /hover-class="avatar-button-pressed"/, 'guest avatar button has press feedback')
assert.match(guestHeader, /catchtap="goLogin"/, 'tapping guest avatar navigates to login without double firing')
assert.match(guestHeader, /aria-label="点击登录"/, 'guest avatar exposes 点击登录 accessible label')
assert.match(guestHeader, /<text class="avatar-login-line">点击<\/text>/, 'guest avatar displays 点击 on line 1')
assert.match(guestHeader, /<text class="avatar-login-line">登录<\/text>/, 'guest avatar displays 登录 on line 2')
assert.ok(!/未登录|同步|云端/.test(guestHeader), 'guest header avoids extra boilerplate copy')

assert.match(profileWxml, /bindtap="goUserProfile"/, 'logged-in header keeps goUserProfile tap')
assert.match(profileWxml, /user\.avatarUrl/, 'logged-in header keeps user avatar rendering')
assert.match(profileWxml, /user\.nickname \|\| '我的'/, 'logged-in header keeps nickname fallback')

// WCAG AA contrast verification for light and dark login avatar palettes
const hexToLuminance = (hex) => {
  const clean = hex.replace('#', '')
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}
const contrastRatio = (a, b) => {
  const l1 = Math.max(hexToLuminance(a), hexToLuminance(b))
  const l2 = Math.min(hexToLuminance(a), hexToLuminance(b))
  return (l1 + 0.05) / (l2 + 0.05)
}

const lightBg = profileWxss.match(/--profile-login-avatar-bg:\s*(#[0-9a-fA-F]{6})/)?.[1]
const lightInk = profileWxss.match(/--profile-login-avatar-ink:\s*(#[0-9a-fA-F]{6})/)?.[1]
assert.ok(lightBg && lightInk, 'light theme login avatar tokens exist')
assert.ok(contrastRatio(lightBg, lightInk) >= 4.5, `light avatar contrast meets WCAG AA (${contrastRatio(lightBg, lightInk).toFixed(2)})`)

const darkBlock = profileWxss.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)?.[0] || ''
const darkBg = darkBlock.match(/--profile-login-avatar-bg:\s*(#[0-9a-fA-F]{6})/)?.[1]
const darkInk = darkBlock.match(/--profile-login-avatar-ink:\s*(#[0-9a-fA-F]{6})/)?.[1]
assert.ok(darkBg && darkInk, 'dark theme login avatar tokens exist')
assert.ok(contrastRatio(darkBg, darkInk) >= 4.5, `dark avatar contrast meets WCAG AA (${contrastRatio(darkBg, darkInk).toFixed(2)})`)

// Circle fit check for 2x2 点击/登录 at normal and +30% accessibility text scale
const avatarDiameterRpx = 144
const radiusRpx = avatarDiameterRpx / 2
const borderRpx = 4
const innerRadiusRpx = radiusRpx - borderRpx
for (const scale of [1, 1.3]) {
  const fontRpx = 28 * scale
  const letterSpacingRpx = 2
  const lineWidthRpx = 2 * fontRpx + letterSpacingRpx
  const totalHeightRpx = 2 * fontRpx * 1.2 + 4
  const halfHeightRpx = totalHeightRpx / 2
  assert.ok(halfHeightRpx < innerRadiusRpx, `two lines fit vertically at scale ${scale}`)
  const chordWidthRpx = 2 * Math.sqrt(innerRadiusRpx ** 2 - halfHeightRpx ** 2)
  assert.ok(lineWidthRpx + 12 <= chordWidthRpx, `two characters keep circular margin at scale ${scale}`)
}

// 2. Runtime behavior & state-machine tests for pages/profile/profile.ts
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText

const mountProfile = (deps) => {
  let config
  const code = transpile(profileTs)
  const mod = { exports: {} }
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require(id) {
      if (id in deps.modules) {
        return deps.modules[id]
      }
      throw new Error(`Unexpected require: ${id}`)
    },
    wx: deps.wx,
    Component(value) { config = value },
  })
  const instance = {
    ...config.methods,
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch) { Object.assign(this.data, patch) },
  }
  return {
    instance,
    show: () => config.pageLifetimes.show.call(instance),
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const runProfileTests = async () => {
  let token = ''
  const calls = {
    redirectToLogin: 0,
    navigateTo: [],
    toasts: [],
    apis: [],
  }
  const sampleUser = {
    id: 7,
    phone: '',
    maskedPhone: '',
    nickname: '费德勒',
    avatarUrl: 'https://example.com/avatar.png',
    startPlayingDate: 202305,
    createdAt: '',
    updatedAt: '',
  }
  const sampleRecords = {
    currentStreakDays: 3,
    totalCount: 18,
    totalMinutes: 1800,
    totalCost: 1250,
    championCount: 2,
  }
  const sampleRackets = {
    racketCount: 2,
    racketCost: 2600,
    stringingCost: 400,
    totalCost: 3000,
    racketCostText: '3000.00',
    stringingCostText: '400.00',
    totalCostText: '3000.00',
  }
  const sampleShoes = {
    shoeCount: 1,
    shoeCost: 899,
    totalCost: 899,
    shoeCostText: '899.00',
    totalCostText: '899.00',
  }

  let nextApiBehavior = null
  const trackApi = (name, value) => async () => {
    calls.apis.push(name)
    if (nextApiBehavior) {
      return nextApiBehavior(name, value)
    }
    return value
  }

  const { instance, show } = mountProfile({
    wx: {
      navigateTo(opts) { calls.navigateTo.push(opts.url) },
      showToast(opts) { calls.toasts.push(opts.title) },
    },
    modules: {
      '../../services/auth-service': {
        getToken: () => token,
        redirectToLogin: () => { calls.redirectToLogin += 1 },
        getCurrentUserFromApi: trackApi('user', sampleUser),
        getAdminPermissionsFromApi: trackApi('admin', { isAdmin: true }),
      },
      '../../services/records-api-service': {
        getPersonalRecordsFromApi: trackApi('records', sampleRecords),
      },
      '../../services/racket-api-service': {
        getRacketStatsFromApi: trackApi('rackets', sampleRackets),
      },
      '../../services/shoe-api-service': {
        getShoeStatsFromApi: trackApi('shoes', sampleShoes),
      },
      '../../services/user-settings-service': {
        getUserSettingsFromApi: trackApi('settings', { signature: '每天一盘' }),
      },
    },
  })

  // Case A: Entering profile while unlogged stays on profile with zero API calls, zero redirects, zero toasts
  show()
  await flush()
  assert.equal(instance.data.isLoggedIn, false)
  assert.equal(instance.data.user, null)
  assert.equal(calls.redirectToLogin, 0)
  assert.equal(calls.apis.length, 0)
  assert.equal(calls.toasts.length, 0)
  assert.equal(calls.navigateTo.length, 0)

  // Case B: Tapping login avatar redirects to login
  instance.goLogin()
  assert.equal(calls.redirectToLogin, 1)

  // Case C: Unlogged taps on login-required entries redirect to login directly without pushing empty subpages
  instance.goUserProfile()
  instance.goRecords()
  instance.goRackets()
  instance.goShoes()
  instance.goSettings()
  instance.goAdminAnalytics()
  assert.equal(calls.redirectToLogin, 7)
  assert.equal(calls.navigateTo.length, 0)

  // Case D: Unlogged taps on guest-safe entries work without redirecting
  instance.goPrivacy()
  instance.goFeedback()
  instance.toggleExpenseVisible()
  assert.equal(calls.redirectToLogin, 7)
  assert.deepEqual(calls.navigateTo, ['/pages/privacy/privacy', '/pages/feedback/feedback'])
  assert.equal(instance.data.isExpenseVisible, false)

  // Case E: After login returns to profile, onShow loads user data and switches to logged-in view
  token = 'jwt-token'
  show()
  await flush()
  assert.equal(instance.data.isLoggedIn, true)
  assert.equal(instance.data.user.nickname, '费德勒')
  assert.equal(instance.data.signature, '每天一盘')
  assert.equal(instance.data.totalCount, 18)
  assert.equal(instance.data.totalHoursText, '30.0')
  assert.equal(instance.data.gearTotalCostText, '3899')
  assert.equal(instance.data.isAdmin, true)
  assert.equal(calls.toasts.length, 0)

  // Case F: Logged-in taps navigate directly to subpages
  calls.navigateTo.length = 0
  instance.goUserProfile()
  instance.goRackets()
  instance.goShoes()
  instance.goRecords()
  instance.goSettings()
  assert.equal(calls.redirectToLogin, 7)
  assert.deepEqual(calls.navigateTo, [
    '/pages/user-profile/user-profile',
    '/pages/rackets/rackets',
    '/pages/shoes/shoes',
    '/pages/records/records',
    '/pages/settings/settings',
  ])

  // Case G: Returning after logout resets all stale user data cleanly
  token = ''
  calls.apis.length = 0
  show()
  await flush()
  assert.equal(instance.data.isLoggedIn, false)
  assert.equal(instance.data.user, null)
  assert.equal(instance.data.signature, '')
  assert.equal(instance.data.totalCount, 0)
  assert.equal(instance.data.gearTotalCostText, '0')
  assert.equal(instance.data.isAdmin, false)
  assert.equal(calls.apis.length, 0)
  assert.equal(calls.redirectToLogin, 7)

  // Case H: 401 clears token during refresh -> resets to guest state without error toast
  token = 'expired-token'
  nextApiBehavior = () => {
    token = ''
    throw new Error('登录已过期')
  }
  show()
  await flush()
  assert.equal(instance.data.isLoggedIn, false)
  assert.equal(instance.data.user, null)
  assert.equal(calls.toasts.length, 0)

  // Case I: Stale async response after logout does not overwrite guest state
  token = 'jwt-token'
  let releasePending
  nextApiBehavior = (name, value) => {
    if (name === 'user') {
      return new Promise((resolve) => {
        releasePending = () => resolve(value)
      })
    }
    return value
  }
  show()
  await flush()
  token = ''
  show()
  await flush()
  releasePending()
  await flush()
  assert.equal(instance.data.isLoggedIn, false)
  assert.equal(instance.data.user, null)
}

// 3. Runtime behavior tests for pages/login/login.ts return navigation
const mountLogin = ({ pageStack, userNickname = '费德勒', navigateBackFails = false }) => {
  let config
  let token = ''
  const navEvents = []
  const toasts = []
  const storage = { privacy_policy_accepted_20261117: '1' }

  const code = transpile(loginTs)
  const mod = { exports: {} }
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require(id) {
      if (id === '../../services/auth-service') {
        return {
          ensurePrivacyAuthorized: async () => {},
          getCurrentUserFromApi: async () => ({ id: 1, nickname: userNickname, avatarUrl: '' }),
          getToken: () => token,
          loginWithWechat: async () => { token = 'new-token'; return { token, userId: 1, openid: 'o' } },
          updateUserProfile: async (p) => ({ id: 1, nickname: p.nickname, avatarUrl: '' }),
        }
      }
      if (id === '../../services/app-analytics-service') {
        return { trackAppOpen: async () => {} }
      }
      throw new Error(`Unexpected require: ${id}`)
    },
    getCurrentPages: () => pageStack.map((route) => ({ route })),
    wx: {
      getStorageSync: (key) => storage[key] || '',
      showToast: (opts) => { toasts.push(opts.title) },
      navigateBack: (opts) => {
        navEvents.push({ type: 'navigateBack', delta: opts.delta })
        if (navigateBackFails) {
          opts.fail?.()
        } else {
          opts.success?.()
        }
      },
      switchTab: (opts) => {
        navEvents.push({ type: 'switchTab', url: opts.url })
        opts.complete?.()
      },
      navigateTo: (opts) => {
        navEvents.push({ type: 'navigateTo', url: opts.url })
      },
    },
    Component(value) { config = value },
  })
  const instance = {
    ...config.methods,
    nicknameInputValue: '',
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch) { Object.assign(this.data, patch) },
  }
  return { instance, navEvents, toasts, setToken: (v) => { token = v } }
}

const runLoginTests = async () => {
  // Login from profile -> navigateBack to profile
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
    })
    await instance.onLogin()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
    assert.equal(instance.data.isLoggingIn, false)
  }

  // New user sets nickname after coming from profile -> navigateBack to profile
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      userNickname: '',
    })
    await instance.onLogin()
    assert.equal(instance.data.needsNickname, true)
    assert.equal(navEvents.length, 0)
    instance.onNicknameInput({ detail: { value: '纳达尔' } })
    await instance.enterWithNickname()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
    assert.equal(instance.data.isSavingNickname, false)
  }

  // Guest clicks 暂不登录 from profile -> navigateBack to profile (no loop)
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
    })
    instance.backToExperience()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
  }

  // Guest clicks 暂不登录 from login-gated subpage -> switchTab to index (prevents redirect loop)
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/records/records', 'pages/login/login'],
    })
    instance.backToExperience()
    assert.deepEqual(navEvents, [{ type: 'switchTab', url: '/pages/index/index' }])
  }

  // Logged-in user skips nickname (暂不设置) from login-gated subpage -> navigateBack to subpage
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/records/records', 'pages/login/login'],
      userNickname: '',
    })
    await instance.onLogin()
    assert.equal(instance.data.needsNickname, true)
    instance.backToExperience()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
  }

  // Direct launch on login page (stack length 1) -> switchTab to index
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/login/login'],
    })
    await instance.onLogin()
    assert.deepEqual(navEvents, [{ type: 'switchTab', url: '/pages/index/index' }])
  }

  // navigateBack failure falls back to switchTab index and resets loading flag
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      navigateBackFails: true,
    })
    await instance.onLogin()
    assert.deepEqual(navEvents, [
      { type: 'navigateBack', delta: 1 },
      { type: 'switchTab', url: '/pages/index/index' },
    ])
    assert.equal(instance.data.isLoggingIn, false)
  }
}

;(async () => {
  await runProfileTests()
  await runLoginTests()
  console.log('Profile guest login and return navigation checks passed')
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
