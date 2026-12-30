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
const loginWxml = fs.readFileSync(path.join(loginDir, 'login.wxml'), 'utf8')
const loginWxss = fs.readFileSync(path.join(loginDir, 'login.wxss'), 'utf8')
const loginTs = fs.readFileSync(path.join(loginDir, 'login.ts'), 'utf8')

// 0. Zero em-dash / en-dash check across modified login/profile files
for (const [name, content] of [
  ['profile.ts', profileTs],
  ['login.wxml', loginWxml],
  ['login.wxss', loginWxss],
  ['login.ts', loginTs],
]) {
  assert.ok(!/[—–]/.test(content), `${name} must not contain em-dash or en-dash characters`)
}

// 1. Static WXML / WXSS checks for profile guest header and contrast
const guestHeaderMatch = profileWxml.match(/<view[\s\S]*?wx:if="\{\{!isLoggedIn\}\}"[\s\S]*?<\/view>\s*<view wx:else class="profile-header">/)
assert.ok(guestHeaderMatch, 'profile.wxml splits guest and logged-in header branches')
const guestHeader = guestHeaderMatch[0]
assert.match(guestHeader, /class="profile-header profile-header--guest"/, 'guest header has dedicated class')
assert.match(guestHeader, /hover-class="profile-header-pressed"/, 'guest header provides press feedback')
assert.match(guestHeader, /bindtap="goLogin"/, 'tapping guest header triggers goLogin')
assert.match(guestHeader, /class="avatar-button avatar-button--login"/, 'guest avatar button has login modifier')
assert.match(guestHeader, /hover-class="avatar-button-pressed"/, 'guest avatar button has press feedback')
assert.match(guestHeader, /catchtap="goLogin"/, 'tapping guest avatar triggers goLogin without double firing')
assert.match(guestHeader, /aria-label="点击登录"/, 'guest avatar exposes 点击登录 accessible label')
assert.match(guestHeader, /<text class="avatar-login-line">点击<\/text>/, 'guest avatar displays 点击 on line 1')
assert.match(guestHeader, /<text class="avatar-login-line">登录<\/text>/, 'guest avatar displays 登录 on line 2')
assert.ok(!/未登录|同步|云端/.test(guestHeader), 'guest header avoids extra boilerplate copy')

assert.match(profileWxml, /bindtap="goUserProfile"/, 'logged-in header keeps goUserProfile tap')
assert.match(profileWxml, /user\.avatarUrl/, 'logged-in header keeps user avatar rendering')
assert.match(profileWxml, /user\.nickname \|\| '我的'/, 'logged-in header keeps nickname fallback')

assert.match(profileWxml, /含穿线\s*¥\{\{dashboard\.totalCostText\}\}\s*<\/text>/, 'racket subtotal includes stringing')
assert.match(profileWxml, /双\s*·\s*¥\{\{shoeDashboard\.shoeCostText\}\}/, 'shoe row shows purchase cost')
assert.match(profileWxml, /class="gear-total-value">\s*¥\{\{gearTotalCostText\}\}/, 'gear header shows the combined total')

// WCAG AA contrast verification helper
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

const profileDarkBlock = profileWxss.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)?.[0] || ''
const darkBg = profileDarkBlock.match(/--profile-login-avatar-bg:\s*(#[0-9a-fA-F]{6})/)?.[1]
const darkInk = profileDarkBlock.match(/--profile-login-avatar-ink:\s*(#[0-9a-fA-F]{6})/)?.[1]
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

// 1b. Static WXML / WXSS checks for minimalist WeChat-login page
assert.match(loginWxml, /<navigation-bar[\s\S]*?back="\{\{true\}\}"[\s\S]*?delta="\{\{0\}\}"[\s\S]*?bindback="backToExperience"/, 'login page keeps transparent back arrow routed through backToExperience')
const appIconMatches = loginWxml.match(/<image[\s\S]*?class="brand-icon"[\s\S]*?src="\/assets\/app-icon\.png"[\s\S]*?mode="aspectFit"/g) || []
assert.equal(appIconMatches.length, 2, 'both Stage 1 login and Stage 2 nickname hero render official Mini Program icon image')
assert.ok(!/brand-mark/.test(loginWxml), 'login page removes old CSS T brand-mark placeholder')
assert.ok(!/\.brand-mark/.test(loginWxss), 'login styles remove old CSS T brand-mark placeholder')
assert.ok(!/identity-avatar/.test(loginWxml), 'Stage 2 nickname hero removes old pale-blue T identity-avatar circle')
assert.ok(!/\.identity-avatar/.test(loginWxss), 'login styles remove old identity-avatar circle rules')
assert.match(loginWxss, /\.brand-icon\s*\{[\s\S]*?border-radius:\s*50%[\s\S]*?background:\s*transparent/, 'brand icon keeps transparent circular framing without blue box')
assert.match(loginWxml, /<input[\s\S]*?class="nickname-input"[\s\S]*?type="nickname"[\s\S]*?bindinput="onNicknameInput"[\s\S]*?bindchange="syncNicknameValue"[\s\S]*?bindblur="onNicknameBlur"/, 'Stage 2 nickname input enables WeChat native nickname picker with input/change/blur sync')
const appIconPath = path.join(root, 'miniprogram/assets/app-icon.png')
assert.ok(fs.existsSync(appIconPath) && fs.statSync(appIconPath).size > 0, 'miniprogram/assets/app-icon.png asset exists')
assert.match(loginWxml, /TENNIS DAY/, 'login page displays TENNIS DAY brand name')
assert.ok(!/记录每一次上场/.test(loginWxml), 'login page omits redundant hero slogan')
assert.ok(!/《用户协议》/.test(loginWxml), 'login page does not render dead user agreement link')
assert.ok(!/<privacy-dialog/.test(loginWxml), 'login page does not stack redundant custom privacy-dialog popup')
assert.ok(!/open-type="getPhoneNumber"/.test(loginWxml), 'login page must not expose getPhoneNumber on personal-entity Mini Program')
assert.ok(!/bindgetphonenumber/.test(loginWxml), 'login page must not bind getPhoneNumber callback')
assert.ok(!/手机号快捷登录/.test(loginWxml), 'login page must not display phone quick-login copy')

const buttonElements = Array.from(loginWxml.matchAll(/<button\b[\s\S]*?<\/button>/g), (m) => m[0])
const agreedLoginButton = buttonElements.find((el) => /wx:if="\{\{agreed\}\}"/.test(el))
const unagreedLoginButton = buttonElements.find((el) => /wx:else/.test(el) && /bindtap="onWechatLogin"/.test(el))
assert.ok(agreedLoginButton, 'agreed primary WeChat login button branch exists')
assert.ok(unagreedLoginButton, 'unagreed primary WeChat login button branch exists')
assert.match(agreedLoginButton, /id="login-agree-btn"/, 'agreed login button declares stable id for agreePrivacyAuthorization')
assert.match(agreedLoginButton, /open-type="agreePrivacyAuthorization"/, 'agreed login button grants native WeChat privacy authorization')
assert.match(agreedLoginButton, /bindagreeprivacyauthorization="onAgreePrivacyAuthorization"/, 'agreed login button binds agreePrivacyAuthorization handler')
assert.match(agreedLoginButton, /bindtap="onWechatLogin"/, 'agreed login button keeps bindtap fallback')
assert.match(agreedLoginButton, /loading="\{\{isLoggingIn\}\}"/, 'agreed login button binds loading state')
assert.match(agreedLoginButton, /disabled="\{\{isLoggingIn\}\}"/, 'agreed login button binds disabled state')
assert.match(agreedLoginButton, /微信一键登录/, 'agreed login button shows 微信一键登录')
assert.ok(!/open-type="agreePrivacyAuthorization"/.test(unagreedLoginButton), 'unagreed login button MUST NOT expose agreePrivacyAuthorization')
assert.match(unagreedLoginButton, /bindtap="onWechatLogin"/, 'unagreed login button intercepts tap before login')
assert.match(unagreedLoginButton, /微信一键登录/, 'unagreed login button shows 微信一键登录')
assert.match(loginWxml, /id="stage2-privacy-agree-btn"[\s\S]*?open-type="agreePrivacyAuthorization"[\s\S]*?bindagreeprivacyauthorization="onStage2AgreePrivacy"/, 'Stage 2 provides on-demand native privacy authorization button when needed')

assert.match(loginWxml, /暂不登录/, 'login page secondary button provides guest exit')
assert.match(loginWxml, /我已阅读、理解并明确同意/, 'login page agreement row displays consent copy')
assert.match(loginWxml, /catchtap="openPrivacyPolicy"[\s\S]*?《隐私保护指引》/, 'login page links 《隐私保护指引》 with catchtap')
assert.match(loginWxml, /aria-role="checkbox"/, 'agreement control exposes checkbox accessibility role')
assert.match(loginWxss, /--login-capsule-radius:\s*999rpx/, 'login buttons use full-capsule 999rpx radius')
assert.match(loginWxss, /\.login-actions \.primary-button/, 'primary button overrides WeChat v2 default button sizing')
assert.match(loginWxss, /\.login-actions \.secondary-button/, 'secondary button overrides WeChat v2 default button sizing')
assert.match(loginWxss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'login page respects prefers-reduced-motion')

const extractToken = (block, token) => block.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`))?.[1]
const loginLightBlock = loginWxss.split('@media (prefers-color-scheme: dark)')[0]
const loginDarkBlock = loginWxss.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)?.[0] || ''

for (const [mode, block] of [['light', loginLightBlock], ['dark', loginDarkBlock]]) {
  const bg = extractToken(block, '--login-bg')
  const accent = extractToken(block, '--login-accent')
  const onAccent = extractToken(block, '--login-on-accent')
  const secBg = extractToken(block, '--login-secondary-bg')
  const secInk = extractToken(block, '--login-secondary-ink')
  const muted = extractToken(block, '--login-muted')
  const error = extractToken(block, '--login-error')
  assert.ok(bg && accent && onAccent && secBg && secInk && muted && error, `${mode} login tokens exist`)
  assert.ok(contrastRatio(accent, onAccent) >= 4.5, `${mode} primary button contrast >= 4.5 (${contrastRatio(accent, onAccent).toFixed(2)})`)
  assert.ok(contrastRatio(secBg, secInk) >= 4.5, `${mode} secondary button contrast >= 4.5 (${contrastRatio(secBg, secInk).toFixed(2)})`)
  assert.ok(contrastRatio(bg, muted) >= 4.5, `${mode} agreement copy contrast >= 4.5 (${contrastRatio(bg, muted).toFixed(2)})`)
  assert.ok(contrastRatio(bg, accent) >= 4.5, `${mode} agreement link contrast >= 4.5 (${contrastRatio(bg, accent).toFixed(2)})`)
  assert.ok(contrastRatio(bg, error) >= 4.5, `${mode} error text contrast >= 4.5 (${contrastRatio(bg, error).toFixed(2)})`)
}

// 2. Runtime behavior & state-machine tests for pages/profile/profile.ts (Step 1 modal)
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
    modals: [],
    navigateTo: [],
    toasts: [],
    apis: [],
  }
  let nextModalAction = 'confirm' // 'confirm' | 'cancel' | 'pending'
  let pendingModalOpts = null

  const sampleUser = {
    id: 7,
    phone: '13800138000',
    maskedPhone: '138****8000',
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
    racketCostText: '2600.00',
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
      showModal(opts) {
        calls.modals.push({
          title: opts.title,
          content: opts.content,
          cancelText: opts.cancelText,
          confirmText: opts.confirmText,
          confirmColor: opts.confirmColor,
        })
        if (nextModalAction === 'pending') {
          pendingModalOpts = opts
          return
        }
        const confirmed = nextModalAction === 'confirm'
        opts.success?.({ confirm: confirmed, cancel: !confirmed })
        opts.complete?.()
      },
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

  // Case A: Entering profile while unlogged stays on profile with zero API calls, zero modals, zero redirects
  show()
  await flush()
  assert.equal(instance.data.isLoggedIn, false)
  assert.equal(instance.data.user, null)
  assert.equal(calls.modals.length, 0)
  assert.equal(calls.redirectToLogin, 0)
  assert.equal(calls.apis.length, 0)
  assert.equal(calls.toasts.length, 0)
  assert.equal(calls.navigateTo.length, 0)

  // Case B1: Tapping login avatar / guest header goes straight to login page with zero confirmation modal
  instance.goLogin()
  assert.equal(calls.modals.length, 0)
  assert.equal(calls.redirectToLogin, 1)

  // Case B2: Tapping login avatar again still routes straight to login with zero modal
  instance.goLogin()
  assert.equal(calls.modals.length, 0)
  assert.equal(calls.redirectToLogin, 2)

  // Case C: Unlogged taps on login-required entries show Step 1 modal first without pushing empty subpages
  nextModalAction = 'cancel'
  instance.goUserProfile()
  assert.equal(calls.modals.length, 1)
  assert.deepEqual(calls.modals[0], {
    title: '您还未登录',
    content: '请先登录再进行操作',
    cancelText: '取消',
    confirmText: '立即登录',
    confirmColor: '#285aa6',
  })
  assert.equal(calls.redirectToLogin, 2)

  instance.goRecords()
  instance.goRackets()
  instance.goShoes()
  instance.goSettings()
  instance.goAdminAnalytics()
  assert.equal(calls.modals.length, 6)
  assert.equal(calls.redirectToLogin, 2)
  assert.equal(calls.navigateTo.length, 0)

  // Rapid double tap on guarded entry while modal is open does not open duplicate modals
  nextModalAction = 'pending'
  instance.goRackets()
  instance.goRackets()
  assert.equal(calls.modals.length, 7)
  pendingModalOpts.success?.({ confirm: false, cancel: true })
  pendingModalOpts.complete?.()
  pendingModalOpts = null
  assert.equal(calls.redirectToLogin, 2)

  nextModalAction = 'confirm'
  instance.goRackets()
  assert.equal(calls.modals.length, 8)
  assert.equal(calls.redirectToLogin, 3)
  assert.equal(calls.navigateTo.length, 0)

  // Case D: Unlogged taps on guest-safe entries work without modal or redirect
  instance.goPrivacy()
  instance.goFeedback()
  instance.toggleExpenseVisible()
  assert.equal(calls.modals.length, 8)
  assert.equal(calls.redirectToLogin, 3)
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
  assert.equal(instance.data.dashboard.racketCostText, '2600.00')
  assert.equal(instance.data.dashboard.stringingCostText, '400.00')
  assert.equal(instance.data.dashboard.totalCostText, '3000.00')
  assert.equal(instance.data.shoeDashboard.shoeCostText, '899.00')
  assert.equal(instance.data.gearTotalCostText, '3899')
  assert.equal(instance.data.isAdmin, true)
  assert.equal(calls.toasts.length, 0)

  // Without stringing, the racket subtotal equals the purchase cost and the gear total keeps cents.
  nextApiBehavior = (name, value) => name === 'rackets' ? {
    ...value,
    racketCost: 2600.25, racketCostText: '2600.25',
    stringingCost: 0, stringingCostText: '0.00',
    totalCost: 2600.25, totalCostText: '2600.25',
  } : value
  await instance.refreshDashboard()
  nextApiBehavior = null
  assert.equal(instance.data.dashboard.totalCostText, '2600.25')
  assert.equal(instance.data.gearTotalCostText, '3499.25')

  // Case F: Logged-in taps navigate directly to subpages with zero modals; goLogin is a no-op
  calls.navigateTo.length = 0
  instance.goLogin()
  instance.goUserProfile()
  instance.goRackets()
  instance.goShoes()
  instance.goRecords()
  instance.goSettings()
  assert.equal(calls.modals.length, 8)
  assert.equal(calls.redirectToLogin, 3)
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
  assert.equal(instance.data.dashboard.totalCostText, '0.00')
  assert.equal(instance.data.gearTotalCostText, '0')
  assert.equal(instance.data.isAdmin, false)
  assert.equal(calls.apis.length, 0)
  assert.equal(calls.redirectToLogin, 3)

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

// 3. Runtime behavior tests for pages/login/login.ts (WeChat login + consent + agreePrivacyAuthorization + double-submit + Stage 2 nickname + navigation)
const mountLogin = ({
  pageStack,
  userNickname = '费德勒',
  navigateBackFails = false,
  wechatLoginError = null,
  deferWechatLogin = false,
  needPrivacyAuthorization = false,
}) => {
  let config
  let token = ''
  const navEvents = []
  const toasts = []
  const storage = {}
  const events = []
  const resolvedPrivacyButtons = []
  let rejectedPrivacyCount = 0
  let requestedNativePrivacyCount = 0
  let vibrated = 0
  let wechatLoginCount = 0
  let releaseDeferredLogin = null
  let scheduledTimers = []
  let privacySubscriber = null

  const code = transpile(loginTs)
  const mod = { exports: {} }
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    setTimeout(fn, delay) {
      const id = scheduledTimers.length + 1
      scheduledTimers.push({ id, fn, delay, cleared: false })
      return id
    },
    clearTimeout(id) {
      const entry = scheduledTimers.find((item) => item.id === id)
      if (entry) {
        entry.cleared = true
      }
    },
    require(id) {
      if (id === '../../services/auth-service') {
        return {
          ensurePrivacyAuthorized: async () => {
            events.push({ type: 'ensurePrivacyAuthorized' })
          },
          getCurrentUserFromApi: async () => {
            events.push({ type: 'getCurrentUserFromApi' })
            return {
              id: 1,
              phone: '',
              maskedPhone: '',
              nickname: userNickname,
              avatarUrl: '',
            }
          },
          getToken: () => token,
          loginWithWechat: async () => {
            wechatLoginCount += 1
            events.push({ type: 'loginWithWechat' })
            if (deferWechatLogin) {
              await new Promise((resolve) => {
                releaseDeferredLogin = resolve
              })
            }
            if (wechatLoginError) {
              throw new Error(wechatLoginError)
            }
            token = 'new-wechat-token'
            return {
              token,
              userId: 1,
              openid: 'wx-openid-1',
            }
          },
          updateUserProfile: async (p) => ({ id: 1, nickname: p.nickname, avatarUrl: '' }),
        }
      }
      if (id === '../../services/app-analytics-service') {
        return { trackAppOpen: async () => { events.push({ type: 'trackAppOpen' }) } }
      }
      if (id === '../../services/privacy-service') {
        return {
          getPrivacyNeedAuthorization: async () => needPrivacyAuthorization,
          markPrivacyAcceptedLocally: () => {
            storage.privacy_policy_accepted_20261117 = '1'
            events.push({ type: 'setStorageSync', key: 'privacy_policy_accepted_20261117', value: '1' })
          },
          openOfficialPrivacyContract: async () => false,
          rejectPendingPrivacyAuthorization: () => {
            rejectedPrivacyCount += 1
          },
          requestNativePrivacyAuthorization: () => {
            requestedNativePrivacyCount += 1
          },
          resolvePendingPrivacyAuthorization: (buttonId) => {
            resolvedPrivacyButtons.push(buttonId)
            storage.privacy_policy_accepted_20261117 = '1'
          },
          subscribePrivacyPrompt: (cb) => {
            privacySubscriber = cb
            return () => {
              if (privacySubscriber === cb) {
                privacySubscriber = null
              }
            }
          },
        }
      }
      throw new Error(`Unexpected require: ${id}`)
    },
    getCurrentPages: () => pageStack.map((route) => ({ route })),
    wx: {
      getStorageSync: (key) => storage[key] || '',
      setStorageSync: (key, value) => {
        storage[key] = value
        events.push({ type: 'setStorageSync', key, value })
      },
      vibrateShort: () => { vibrated += 1 },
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
    agreementShakeTimer: undefined,
    unsubscribePrivacyPrompt: undefined,
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch) { Object.assign(this.data, patch) },
  }
  return {
    instance,
    navEvents,
    toasts,
    storage,
    events,
    getVibrated: () => vibrated,
    getWechatLoginCount: () => wechatLoginCount,
    getResolvedPrivacyButtons: () => resolvedPrivacyButtons,
    getRejectedPrivacyCount: () => rejectedPrivacyCount,
    getRequestedNativePrivacyCount: () => requestedNativePrivacyCount,
    triggerNeedPrivacy: () => privacySubscriber?.(),
    releaseLogin: () => {
      if (releaseDeferredLogin) {
        const fn = releaseDeferredLogin
        releaseDeferredLogin = null
        fn()
      }
    },
    runTimers: () => {
      for (const timer of scheduledTimers) {
        if (!timer.cleared) {
          timer.cleared = true
          timer.fn()
        }
      }
    },
    hide: () => config.pageLifetimes.hide.call(instance),
    detach: () => config.lifetimes.detached.call(instance),
    setToken: (v) => { token = v },
  }
}

const runLoginTests = async () => {
  // Unchecked agreement blocks WeChat login, highlights & shakes agreement row, vibrates, and shows toast
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
    })
    assert.equal(ctx.instance.data.agreed, false)
    await ctx.instance.onWechatLogin()
    assert.equal(ctx.getWechatLoginCount(), 0)
    assert.equal(ctx.storage.privacy_policy_accepted_20261117, undefined)
    assert.equal(ctx.instance.data.isLoggingIn, false)
    assert.equal(ctx.instance.data.agreementHighlight, true)
    assert.equal(ctx.instance.data.agreementShake, true)
    assert.equal(ctx.getVibrated(), 1)
    assert.deepEqual(ctx.toasts, ['请先阅读并同意《隐私保护指引》'])

    // Shake animation resets after timer fires
    ctx.runTimers()
    assert.equal(ctx.instance.data.agreementShake, false)
    assert.equal(ctx.instance.data.agreementHighlight, true)

    // Checking agreement clears highlight
    ctx.instance.toggleAgreement()
    assert.equal(ctx.instance.data.agreed, true)
    assert.equal(ctx.instance.data.agreementHighlight, false)

    // Privacy policy link opens /pages/privacy/privacy fallback without untoggling agreement
    await ctx.instance.openPrivacyPolicy()
    assert.deepEqual(ctx.navEvents, [{ type: 'navigateTo', url: '/pages/privacy/privacy' }])
    assert.equal(ctx.instance.data.agreed, true)
  }

  // Both bindagreeprivacyauthorization and bindtap firing on the same tap (either order) invoke loginWithWechat ONCE
  for (const order of ['agree-first', 'tap-first']) {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      deferWechatLogin: true,
    })
    ctx.instance.toggleAgreement()
    let pending
    if (order === 'agree-first') {
      ctx.instance.onAgreePrivacyAuthorization()
      pending = ctx.instance.onWechatLogin()
    } else {
      pending = ctx.instance.onWechatLogin()
      ctx.instance.onAgreePrivacyAuthorization()
    }
    assert.equal(ctx.instance.data.isLoggingIn, true, `${order}: sets isLoggingIn synchronously`)
    assert.equal(ctx.getWechatLoginCount(), 1, `${order}: must not double-submit loginWithWechat`)
    assert.deepEqual(ctx.getResolvedPrivacyButtons(), ['login-agree-btn'], `${order}: resolves native privacy button`)
    ctx.releaseLogin()
    await pending
    await flush()
    assert.equal(ctx.instance.data.isLoggingIn, false)
    assert.deepEqual(ctx.navEvents, [{ type: 'navigateBack', delta: 1 }])
  }

  // Direct-to-Stage-2 when WeChat needAuthorization is true shows inline privacy prompt and resolves with stage2 buttonId
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      userNickname: '',
      needPrivacyAuthorization: true,
    })
    ctx.setToken('existing-token')
    await ctx.instance.enterHomeIfLoggedIn()
    await flush()
    assert.equal(ctx.instance.data.needsNickname, true)
    assert.equal(ctx.instance.data.needsPrivacyAuth, true)
    assert.equal(ctx.getRequestedNativePrivacyCount(), 1)
    ctx.instance.onStage2AgreePrivacy()
    ctx.instance.onStage2AgreePrivacy()
    assert.equal(ctx.instance.data.needsPrivacyAuth, false)
    assert.deepEqual(ctx.getResolvedPrivacyButtons(), ['stage2-privacy-agree-btn'])
  }

  // Checked agreement + user taps 微信一键登录 -> calls loginWithWechat -> getCurrentUserFromApi -> navigateBack to profile
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
    })
    ctx.instance.toggleAgreement()
    await ctx.instance.onWechatLogin()
    assert.equal(ctx.getWechatLoginCount(), 1)
    assert.equal(ctx.storage.privacy_policy_accepted_20261117, '1')
    assert.deepEqual(ctx.events.map((e) => e.type), [
      'setStorageSync',
      'loginWithWechat',
      'trackAppOpen',
      'getCurrentUserFromApi',
    ])
    assert.deepEqual(ctx.navEvents, [{ type: 'navigateBack', delta: 1 }])
    assert.equal(ctx.instance.data.isLoggingIn, false)
    assert.deepEqual(ctx.toasts, ['登录成功'])
  }

  // Double-submit guard prevents duplicate loginWithWechat calls while a request is in flight
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      deferWechatLogin: true,
    })
    ctx.instance.toggleAgreement()
    const first = ctx.instance.onWechatLogin()
    assert.equal(ctx.instance.data.isLoggingIn, true)
    await ctx.instance.onWechatLogin()
    assert.equal(ctx.getWechatLoginCount(), 1)
    ctx.releaseLogin()
    await first
    assert.equal(ctx.instance.data.isLoggingIn, false)
    assert.deepEqual(ctx.navEvents, [{ type: 'navigateBack', delta: 1 }])
  }

  // Backend loginWithWechat error resets loading state and displays clear Chinese error message
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      wechatLoginError: '微信登录凭证无效，请重试',
    })
    ctx.instance.toggleAgreement()
    await ctx.instance.onWechatLogin()
    assert.equal(ctx.getWechatLoginCount(), 1)
    assert.equal(ctx.instance.data.isLoggingIn, false)
    assert.deepEqual(ctx.toasts, ['微信登录凭证无效，请重试'])
    assert.equal(ctx.navEvents.length, 0)
  }

  // New user without nickname enters nickname setup stage, then navigates back to profile (supports WeChat nickname picker via blur/change)
  {
    const { instance, navEvents, toasts } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      userNickname: '',
    })
    instance.toggleAgreement()
    await instance.onWechatLogin()
    assert.equal(instance.data.needsNickname, true)
    assert.equal(instance.data.isLoggingIn, false)
    assert.equal(navEvents.length, 0)
    assert.deepEqual(toasts, ['请设置昵称'])
    // Submitting empty nickname sets inline error
    await instance.enterWithNickname()
    assert.equal(instance.data.nicknameError, '请输入昵称')
    // Picking WeChat nickname via bindchange / bindblur syncs nickname, length, and clears error
    instance.syncNicknameValue({ detail: { value: '微信昵称测试' } })
    assert.equal(instance.data.nickname, '微信昵称测试')
    assert.equal(instance.data.nicknameLength, 6)
    assert.equal(instance.data.nicknameError, '')
    instance.onNicknameBlur({ detail: { value: '纳达尔' } })
    assert.equal(instance.data.nickname, '纳达尔')
    assert.equal(instance.data.nicknameLength, 3)
    assert.equal(instance.data.isNicknameFocused, false)
    await instance.enterWithNickname()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
    assert.equal(instance.data.isSavingNickname, false)
  }

  // Guest clicks 暂不登录 or nav back arrow from profile -> navigateBack to profile (no loop)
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
    instance.toggleAgreement()
    await instance.onWechatLogin()
    assert.equal(instance.data.needsNickname, true)
    instance.backToExperience()
    assert.deepEqual(navEvents, [{ type: 'navigateBack', delta: 1 }])
  }

  // Direct launch on login page (stack length 1) -> switchTab to index
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/login/login'],
    })
    instance.toggleAgreement()
    await instance.onWechatLogin()
    assert.deepEqual(navEvents, [{ type: 'switchTab', url: '/pages/index/index' }])
  }

  // navigateBack failure falls back to switchTab index and resets loading flag
  {
    const { instance, navEvents } = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
      navigateBackFails: true,
    })
    instance.toggleAgreement()
    await instance.onWechatLogin()
    assert.deepEqual(navEvents, [
      { type: 'navigateBack', delta: 1 },
      { type: 'switchTab', url: '/pages/index/index' },
    ])
    assert.equal(instance.data.isLoggingIn, false)
  }

  // Page hide / detach cleans up pending shake state safely
  {
    const ctx = mountLogin({
      pageStack: ['pages/profile/profile', 'pages/login/login'],
    })
    await ctx.instance.onWechatLogin()
    assert.equal(ctx.instance.data.agreementShake, true)
    ctx.hide()
    assert.equal(ctx.instance.data.agreementShake, false)
    ctx.detach()
  }
}

// 4. Runtime tests for Fix 1 (logout clears local token on API failure) and Fix 2 (analytics identify 401 does not hijack navigation)
const requestTs = fs.readFileSync(path.join(root, 'miniprogram/services/request.ts'), 'utf8')
const authServiceTs = fs.readFileSync(path.join(root, 'miniprogram/services/auth-service.ts'), 'utf8')
const analyticsServiceTs = fs.readFileSync(path.join(root, 'miniprogram/services/app-analytics-service.ts'), 'utf8')
const userProfileTs = fs.readFileSync(path.join(root, 'miniprogram/pages/user-profile/user-profile.ts'), 'utf8')
const userProfileWxml = fs.readFileSync(path.join(root, 'miniprogram/pages/user-profile/user-profile.wxml'), 'utf8')
const userProfileWxss = fs.readFileSync(path.join(root, 'miniprogram/pages/user-profile/user-profile.wxss'), 'utf8')
const privacyDialogWxml = fs.readFileSync(path.join(root, 'miniprogram/components/privacy-dialog/privacy-dialog.wxml'), 'utf8')
const privacyServiceTs = fs.readFileSync(path.join(root, 'miniprogram/services/privacy-service.ts'), 'utf8')

// 4.0 Regression check: user-profile bottom sheet close button must beat WeChat style:v2 button:not([size='mini']) specificity (0,1,1), nickname input enables WeChat nickname picker, and privacy-dialog uses open-type="agreePrivacyAuthorization"
{
  const closeButtonMatches = userProfileWxml.match(/class="nickname-popup-close\b/g) || []
  assert.equal(closeButtonMatches.length, 2, 'both nickname and signature sheets render .nickname-popup-close')
  assert.match(userProfileWxss, /\.nickname-popup-header\s+\.nickname-popup-close\s*\{[\s\S]*?width:\s*88rpx;[\s\S]*?min-width:\s*0;[\s\S]*?margin:\s*0\s+-18rpx\s+0\s+0;[\s\S]*?padding:\s*0;/, 'sheet close button uses 2-class selector with explicit width/margin/padding to override WeChat v2 default button centering')
  assert.match(userProfileWxml, /<input[\s\S]*?class="nickname-popup-input"[\s\S]*?type="nickname"[\s\S]*?bindinput="onNicknameInput"[\s\S]*?bindchange="syncNicknameValue"[\s\S]*?bindblur="syncNicknameValue"/, 'user-profile nickname edit input enables WeChat native nickname picker')
  assert.match(userProfileWxml, /<privacy-dialog[\s\S]*?visible="\{\{showPrivacyDialog\}\}"[\s\S]*?bindaccept="onAcceptPrivacy"[\s\S]*?bindreject="onRejectPrivacy"/, 'user-profile mounts privacy-dialog for on-demand privacy authorization')
  assert.match(privacyDialogWxml, /id="privacy-agree-btn"[\s\S]*?open-type="agreePrivacyAuthorization"[\s\S]*?bindagreeprivacyauthorization="onAgreePrivacyAuthorization"/, 'privacy-dialog agree button uses WeChat native agreePrivacyAuthorization')
}

const loadRequestModule = ({
  useCloudContainer = false,
  storage = {},
  currentRoute = 'pages/index/index',
  onRequest,
}) => {
  const navigations = []
  const mod = { exports: {} }
  vm.runInNewContext(transpile(requestTs), {
    module: mod,
    exports: mod.exports,
    console: { log() {}, warn() {}, error() {} },
    getCurrentPages: () => [{ route: currentRoute }],
    require(id) {
      if (id === './api-config') {
        return {
          API_BASE_URL: 'https://example.test',
          CLOUD_ENV: 'env-test',
          CLOUD_SERVICE: 'svc-test',
          TOKEN_STORAGE_KEY: 'token',
          USE_CLOUD_CONTAINER: useCloudContainer,
        }
      }
      throw new Error(`Unexpected require in request.ts: ${id}`)
    },
    wx: {
      getStorageSync: (key) => storage[key] || '',
      removeStorageSync: (key) => { delete storage[key] },
      navigateTo: (opts) => {
        navigations.push(opts.url)
        opts.complete?.()
      },
      request: (opts) => onRequest(opts),
      cloud: {
        callContainer: (opts) => onRequest(opts),
      },
    },
  })
  return { request: mod.exports.request, navigations }
}

const runLogoutAndAnalyticsTests = async () => {
  // 4a. logoutFromApi clears local token even when /api/auth/logout fails
  {
    const storage = { token: 'active-token' }
    const requestCalls = []
    const mod = { exports: {} }
    vm.runInNewContext(transpile(authServiceTs), {
      module: mod,
      exports: mod.exports,
      getCurrentPages: () => [{ route: 'pages/user-profile/user-profile' }],
      require(id) {
        if (id === './api-config') {
          return { TOKEN_STORAGE_KEY: 'token' }
        }
        if (id === './request') {
          return {
            request: async (opts) => {
              requestCalls.push(opts)
              throw new Error('网络连接失败')
            },
          }
        }
        throw new Error(`Unexpected require in auth-service.ts: ${id}`)
      },
      wx: {
        getStorageSync: (key) => storage[key] || '',
        setStorageSync: (key, value) => { storage[key] = value },
        removeStorageSync: (key) => { delete storage[key] },
        navigateTo() {},
      },
    })

    await assert.rejects(() => mod.exports.logoutFromApi(), /网络连接失败/)
    assert.equal(requestCalls.length, 1)
    assert.equal(requestCalls[0].url, '/api/auth/logout')
    assert.equal(requestCalls[0].skipAuthRedirect, true)
    assert.equal(storage.token, undefined, 'logoutFromApi must clear local token even when API fails')
  }

  // 4b. user-profile.ts logout defensively clears local token on API failure before redirecting to login
  {
    const storage = { token: 'stale-session-token' }
    const redirects = []
    let pageConfig
    vm.runInNewContext(transpile(userProfileTs), {
      module: { exports: {} },
      exports: {},
      console: { error() {} },
      Page(config) { pageConfig = config },
      require(id) {
        if (id === '../../services/auth-service') {
          return {
            clearToken: () => { delete storage.token },
            ensurePrivacyAuthorized: async () => {},
            getCurrentUserFromApi: async () => null,
            logoutFromApi: async () => { throw new Error('服务暂时不可用') },
            requireLoginPage: () => false,
            updateUserProfile: async () => null,
          }
        }
        if (id === '../../services/avatar-upload-service') {
          return {
            deleteAvatarFromCloudStorage: async () => {},
            prepareAvatarForUpload: async (p) => p,
            uploadAvatarToCloudStorage: async () => '',
          }
        }
        if (id === '../../services/user-settings-service') {
          return {
            getUserSettingsFromApi: async () => ({ signature: '' }),
            updateUserSettingsFromApi: async () => ({ signature: '' }),
          }
        }
        if (id === '../../services/privacy-service') {
          return {
            getPrivacyNeedAuthorization: async () => false,
            requestNativePrivacyAuthorization: () => {},
            subscribePrivacyPrompt: () => () => {},
          }
        }
        throw new Error(`Unexpected require in user-profile.ts: ${id}`)
      },
      wx: {
        showModal(opts) {
          opts.success?.({ confirm: true, cancel: false })
        },
        redirectTo(opts) {
          redirects.push(opts.url)
        },
        showToast() {},
      },
    })

    const pageInstance = {
      ...pageConfig,
      data: JSON.parse(JSON.stringify(pageConfig.data)),
      setData(patch) { Object.assign(this.data, patch) },
    }
    pageInstance.logout()
    await flush()
    assert.equal(storage.token, undefined, 'user-profile logout must clear token even if logoutFromApi throws')
    assert.deepEqual(redirects, ['/pages/login/login'])
  }

  // 4b2. user-profile.ts openNicknameEditor requests privacy dialog first when needAuthorization=true, then opens nickname sheet on accept
  {
    let needAuth = true
    let requestedNative = 0
    const toasts = []
    let pageConfig
    vm.runInNewContext(transpile(userProfileTs), {
      module: { exports: {} },
      exports: {},
      console: { error() {} },
      Page(config) { pageConfig = config },
      require(id) {
        if (id === '../../services/auth-service') {
          return {
            clearToken: () => {},
            ensurePrivacyAuthorized: async () => {},
            getCurrentUserFromApi: async () => null,
            logoutFromApi: async () => {},
            requireLoginPage: () => false,
            updateUserProfile: async () => null,
          }
        }
        if (id === '../../services/avatar-upload-service') {
          return {
            deleteAvatarFromCloudStorage: async () => {},
            prepareAvatarForUpload: async (p) => p,
            uploadAvatarToCloudStorage: async () => '',
          }
        }
        if (id === '../../services/user-settings-service') {
          return {
            getUserSettingsFromApi: async () => ({ signature: '' }),
            updateUserSettingsFromApi: async () => ({ signature: '' }),
          }
        }
        if (id === '../../services/privacy-service') {
          return {
            getPrivacyNeedAuthorization: async () => needAuth,
            requestNativePrivacyAuthorization: () => { requestedNative += 1 },
            subscribePrivacyPrompt: () => () => {},
          }
        }
        throw new Error(`Unexpected require in user-profile.ts: ${id}`)
      },
      wx: {
        showToast: (opts) => { toasts.push(opts.title) },
      },
    })

    const pageInstance = {
      ...pageConfig,
      data: {
        ...JSON.parse(JSON.stringify(pageConfig.data)),
        user: { id: 1, nickname: '原昵称', avatarUrl: '' },
      },
      setData(patch) { Object.assign(this.data, patch) },
    }
    await pageInstance.openNicknameEditor()
    assert.equal(pageInstance.data.showPrivacyDialog, true)
    assert.equal(pageInstance.data.showNicknameEditor, false)
    assert.equal(requestedNative, 1)

    pageInstance.onAcceptPrivacy()
    assert.equal(pageInstance.data.showPrivacyDialog, false)
    assert.equal(pageInstance.data.showNicknameEditor, true)
    assert.equal(pageInstance.data.nicknameDraft, '原昵称')

    // Reject path stays off nickname sheet and notifies user
    pageInstance.setData({ showNicknameEditor: false })
    await pageInstance.openNicknameEditor()
    pageInstance.onRejectPrivacy()
    assert.equal(pageInstance.data.showPrivacyDialog, false)
    assert.equal(pageInstance.data.showNicknameEditor, false)
    assert.deepEqual(toasts, ['同意隐私保护指引后可使用微信昵称'])

    // Once authorized, opens nickname sheet directly without dialog
    needAuth = false
    await pageInstance.openNicknameEditor()
    assert.equal(pageInstance.data.showPrivacyDialog, false)
    assert.equal(pageInstance.data.showNicknameEditor, true)
  }

  // 4b3. privacy-service.ts handles onNeedPrivacyAuthorization exposure, agree buttonId resolution, disagree, and safe fallback without subscriber
  {
    let registeredListener = null
    const storage = {}
    const mod = { exports: {} }
    vm.runInNewContext(transpile(privacyServiceTs), {
      module: mod,
      exports: mod.exports,
      wx: {
        setStorageSync: (k, v) => { storage[k] = v },
        getPrivacySetting: (opts) => opts.success({ needAuthorization: true }),
        onNeedPrivacyAuthorization: (cb) => { registeredListener = cb },
        requirePrivacyAuthorize: (opts) => { opts?.success?.() },
      },
    })

    assert.equal(await mod.exports.getPrivacyNeedAuthorization(), true)
    let promptShown = 0
    const unsubscribe = mod.exports.subscribePrivacyPrompt(() => { promptShown += 1 })
    assert.equal(typeof registeredListener, 'function')

    const agreePayloads = []
    registeredListener((payload) => agreePayloads.push({ ...payload }))
    assert.equal(promptShown, 1)
    assert.deepEqual(agreePayloads, [{ event: 'exposureAuthorization' }])

    mod.exports.resolvePendingPrivacyAuthorization('privacy-agree-btn')
    assert.deepEqual(agreePayloads, [
      { event: 'exposureAuthorization' },
      { event: 'agree', buttonId: 'privacy-agree-btn' },
    ])
    assert.equal(storage.privacy_policy_accepted_20261117, '1')

    const disagreePayloads = []
    registeredListener((payload) => disagreePayloads.push({ ...payload }))
    mod.exports.rejectPendingPrivacyAuthorization()
    assert.deepEqual(disagreePayloads, [
      { event: 'exposureAuthorization' },
      { event: 'disagree' },
    ])

    // Unsubscribed page must not hang onNeedPrivacyAuthorization
    unsubscribe()
    const unmountedPayloads = []
    registeredListener((payload) => unmountedPayloads.push({ ...payload }))
    assert.deepEqual(unmountedPayloads, [{ event: 'disagree' }])
  }

  // 4c. request.ts skipAuthRedirect=true on 401 clears stale token without navigating (both wx.request and cloud.callContainer)
  for (const useCloudContainer of [false, true]) {
    const storage = { token: 'expired-token' }
    const { request, navigations } = loadRequestModule({
      useCloudContainer,
      storage,
      onRequest: (opts) => {
        opts.success({ data: { code: 40101, message: 'unauthorized', data: null } })
      },
    })

    await assert.rejects(
      () => request({ url: '/api/analytics/app-open/identify', method: 'POST', skipAuthRedirect: true }),
      /登录已过期/,
    )
    assert.equal(navigations.length, 0, `skipAuthRedirect must not redirect on 401 (cloud=${useCloudContainer})`)
    assert.equal(storage.token, undefined, `skipAuthRedirect must clear matching stale token (cloud=${useCloudContainer})`)
  }

  // 4d. request.ts skipAuthRedirect=true does NOT wipe a newer token written while an old request was in flight
  {
    const storage = { token: 'old-expired-token' }
    let respond
    const { request, navigations } = loadRequestModule({
      useCloudContainer: false,
      storage,
      onRequest: (opts) => {
        respond = () => opts.success({ data: { code: 40101, message: 'unauthorized', data: null } })
      },
    })

    const pending = request({ url: '/api/analytics/app-open/identify', method: 'POST', skipAuthRedirect: true })
    storage.token = 'fresh-login-token'
    respond()
    await assert.rejects(() => pending, /登录已过期/)
    assert.equal(navigations.length, 0)
    assert.equal(storage.token, 'fresh-login-token', 'in-flight 401 must not clobber a newer token')
  }

  // 4e. Normal authenticated request without skipAuthRedirect still clears token and redirects to /pages/login/login on 401
  {
    const storage = { token: 'expired-token' }
    const { request, navigations } = loadRequestModule({
      useCloudContainer: false,
      storage,
      onRequest: (opts) => {
        opts.success({ data: { code: 40101, message: 'unauthorized', data: null } })
      },
    })

    await assert.rejects(() => request({ url: '/api/home/summary' }), /登录已过期/)
    assert.equal(storage.token, undefined)
    assert.deepEqual(navigations, ['/pages/login/login'])
  }

  // 4f. trackAppOpen (App.onShow) with expired token receives 401 -> stays silent, clears stale token, zero redirects, zero toasts
  {
    const storage = {
      privacy_policy_accepted_20261117: '1',
      analytics_installation_id: '0123456789abcdef0123456789abcdef',
      token: 'expired-token',
    }
    const toasts = []
    const { request, navigations } = loadRequestModule({
      useCloudContainer: false,
      storage,
      onRequest: (opts) => {
        opts.success({ data: { code: 40101, message: 'unauthorized', data: null } })
      },
    })

    const mod = { exports: {} }
    vm.runInNewContext(transpile(analyticsServiceTs), {
      module: mod,
      exports: mod.exports,
      console: { warn() {} },
      require(id) {
        if (id === './api-config') {
          return { TOKEN_STORAGE_KEY: 'token' }
        }
        if (id === './request') {
          return { request }
        }
        throw new Error(`Unexpected require in app-analytics-service.ts: ${id}`)
      },
      wx: {
        getStorageSync: (key) => storage[key] || '',
        setStorageSync: (key, value) => { storage[key] = value },
        showToast: (opts) => { toasts.push(opts.title) },
      },
    })

    await mod.exports.trackAppOpen()
    assert.equal(navigations.length, 0, 'App.onShow analytics identify 401 must not redirect guest to login')
    assert.equal(toasts.length, 0, 'App.onShow analytics identify 401 must stay silent')
    assert.equal(storage.token, undefined, 'App.onShow analytics identify 401 must clear stale token')
  }
}

;(async () => {
  await runProfileTests()
  await runLoginTests()
  await runLogoutAndAnalyticsTests()
  console.log('Profile guest login, direct login tap, logout token cleanup, and analytics 401 checks passed')
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
