const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const root = path.join(__dirname, '..')
const pageDir = path.join(root, 'miniprogram/pages/session-list')
const wxml = fs.readFileSync(path.join(pageDir, 'session-list.wxml'), 'utf8')
const css = fs.readFileSync(path.join(pageDir, 'session-list.wxss'), 'utf8')
const appCss = fs.readFileSync(path.join(root, 'miniprogram/app.wxss'), 'utf8')

const nav = wxml.match(/<navigation-bar[\s\S]*?<\/navigation-bar>/)?.[0] || ''
assert.match(nav, /title="打球记录"/)
assert.match(nav, /back="\{\{true\}\}"/)
assert.ok(!nav.includes('has-right-slot'), 'navigation bar no longer reserves a right slot')
assert.ok(!nav.includes('slot="right"'), 'settings gear is not in the navigation bar right slot')
assert.ok(!nav.includes('header-settings-icon'), 'navigation bar carries no settings gear')
assert.ok(!nav.includes('openDisplaySettings'), 'navigation bar has no settings action')
const headerStart = wxml.indexOf('<view class="list-header">')
const headerEnd = wxml.indexOf('<view wx:if="{{sessions.length}}" class="session-list">', headerStart)
assert.ok(headerStart >= 0 && headerEnd > headerStart, 'list header sits above the session list')
const header = wxml.slice(headerStart, headerEnd)
assert.match(header, /class="list-header-main"/, 'date title and subtitle share the left column')
assert.match(header, /class="list-title">\{\{routeDateFilter \|\| titleText\}\}<\/text>/)
assert.match(header, /wx:if="\{\{routeDateFilter && hasLoadedDay\}\}" class="list-subtitle secondary-copy">共 \{\{total\}\} 场<\/text>/)
const gear = header.match(/<button[^>]*class="[^"]*header-settings-icon[^"]*"[^>]*>/)?.[0] || ''
assert.ok(gear, 'settings gear lives in the list header')
assert.match(gear, /class="icon-touch-target header-settings-icon"/)
assert.match(gear, /hover-class="control-pressed"/)
assert.match(gear, /aria-label="设置记录显示内容"/)
assert.match(gear, /bindtap="openDisplaySettings"/, 'settings gear keeps opening the display settings sheet')
assert.ok(header.indexOf('class="list-header-main"') < header.indexOf('header-settings-icon'), 'gear sits on the right side of the first row')
assert.ok(headerStart > wxml.indexOf('</navigation-bar>'), 'header is part of the scrollable page content')
assert.ok(!wxml.includes('add-day-session'), 'inline add-day button is removed')
const scrollOpen = wxml.match(/<scroll-view[^>]*>/)?.[0] || ''
assert.match(scrollOpen, /bindscroll="onFabActivate"/)
assert.match(scrollOpen, /bindtouchstart="onFabActivate"/)
const fab = wxml.match(/<button[^>]*class="fab[^"]*"[^>]*>/)?.[0] || ''
assert.match(fab, /wx:if="\{\{routeDateFilter\}\}"/, 'FAB only shows in single-day mode')
assert.match(fab, /fab-shown/)
assert.ok(!fab.includes('fab--home'), 'session-list has no tabBar, keep default FAB bottom')
assert.ok(wxml.indexOf(fab) > wxml.indexOf('</scroll-view>'), 'FAB sits outside scroll-view')
assert.ok(wxml.indexOf('list-scroll-end') < wxml.indexOf('</scroll-view>'), 'scroll tail sits inside scroll-view')

const listHeaderRule = css.match(/\.list-header\s*\{[^}]*\}/)?.[0] || ''
assert.match(listHeaderRule, /display:\s*flex/)
assert.match(listHeaderRule, /flex-direction:\s*row/, 'date title and gear share one row')
assert.match(listHeaderRule, /flex-wrap:\s*nowrap/)
assert.match(listHeaderRule, /align-items:\s*flex-start/)
assert.match(listHeaderRule, /justify-content:\s*space-between/)
const headerMainRule = css.match(/\.list-header-main\s*\{[^}]*\}/)?.[0] || ''
assert.match(headerMainRule, /flex:\s*1/)
assert.match(headerMainRule, /min-width:\s*0/)
assert.match(headerMainRule, /flex-direction:\s*column/)
const titleRule = css.match(/\.list-title\s*\{[^}]*\}/)?.[0] || ''
assert.match(titleRule, /display:\s*block/)
assert.match(titleRule, /overflow:\s*hidden/)
assert.match(titleRule, /text-overflow:\s*ellipsis/)
assert.match(titleRule, /white-space:\s*nowrap/, 'date title stays on one line')
assert.match(titleRule, /height:\s*44px/)
assert.match(titleRule, /line-height:\s*44px/, 'title row matches the 44px gear touch target')
const subtitleRule = css.match(/\.list-subtitle\s*\{[^}]*\}/)?.[0] || ''
assert.match(subtitleRule, /display:\s*block/)
assert.match(subtitleRule, /margin-top:\s*8rpx/)
assert.ok(wxml.indexOf('class="list-title"') < wxml.indexOf('class="list-subtitle'), 'subtitle stays under the date title')
assert.ok(!css.includes('.add-day-session'))
const gearRule = css.match(/\.header-settings-icon\s*\{[^}]*\}/)?.[0] || ''
assert.match(gearRule, /flex:\s*none/)
assert.match(gearRule, /width:\s*44px/)
assert.match(gearRule, /min-width:\s*44px/)
assert.match(gearRule, /max-width:\s*44px/)
assert.match(gearRule, /height:\s*44px/)
assert.match(gearRule, /min-height:\s*44px/)
assert.match(gearRule, /max-height:\s*44px/)
assert.match(gearRule, /margin:\s*0/)
assert.match(gearRule, /margin-left:\s*auto/, 'gear is pushed to the right edge')
assert.match(gearRule, /padding:\s*0/)
assert.match(css, /\.icon-touch-target\.header-settings-icon\s*\{/, 'combined selector must beat WeChat default button sizing')

const navCss = fs.readFileSync(path.join(root, 'miniprogram/components/navigation-bar/navigation-bar.wxss'), 'utf8')
const navWxml = fs.readFileSync(path.join(root, 'miniprogram/components/navigation-bar/navigation-bar.wxml'), 'utf8')
const navCenter = navCss.match(/\.weui-navigation-bar__center\s*\{[^}]*\}/)?.[0] || ''
assert.match(navCenter, /min-width:\s*0/)
assert.match(navCenter, /white-space:\s*nowrap/, 'navigation title must stay on one line')
const navTitle = navCss.match(/\.weui-navigation-bar__title\s*\{[^}]*\}/)?.[0] || ''
assert.match(navTitle, /white-space:\s*nowrap/)
assert.match(navTitle, /overflow:\s*hidden/)
assert.match(navWxml, /class="weui-navigation-bar__title"/)
const navRight = navCss.match(/\.weui-navigation-bar__right\s*\{[^}]*\}/)?.[0] || ''
assert.match(navRight, /flex:\s*none/, 'right slot must not be squeezed or push into the title')
assert.match(navRight, /display:\s*flex/)
assert.match(navRight, /align-items:\s*center/)
assert.match(navRight, /justify-content:\s*center/)
assert.ok(navCss.match(/\.weui-navigation-bar__left\s*\{[^}]*flex:\s*none/), 'left slot keeps a fixed width')
assert.match(navCss, /\.weui-navigation-bar__inner\.has-right-slot\s+\.weui-navigation-bar__left\s*\{[^}]*width:\s*48px/, 'component keeps right-slot capability for shared use')

const scrollEnd = css.match(/\.list-scroll-end\s*\{[^}]*\}/)?.[0] || ''
assert.match(scrollEnd, /height:\s*148rpx/)
const fabRule = appCss.match(/\.fab\s*\{[^}]*\}/)?.[0] || ''
assert.match(fabRule, /position:\s*fixed/)
assert.match(fabRule, /height:\s*88rpx/)
assert.match(fabRule, /bottom:\s*calc\(64rpx \+ env\(safe-area-inset-bottom\)\)/)
const pageBottomPadding = Number(css.match(/\.list-page\s*\{[^}]*padding:\s*(\d+)rpx/)?.[1] || 0)
assert.ok(pageBottomPadding + 148 >= 64 + 88, 'scroll tail clears the FAB')

// Page logic: show/hide/reset timer, single-day guard, settings and create action.
const timers = []
let nextTimerId = 1
const clock = {
  setTimeout(fn, ms) {
    const timer = { id: nextTimerId++, fn, ms, cleared: false }
    timers.push(timer)
    return timer.id
  },
  clearTimeout(id) {
    const timer = timers.find((item) => item.id === id)
    if (timer) timer.cleared = true
  },
}
let config
const wxStub = {
  getWindowInfo: () => ({ windowWidth: 375 }),
  showToast() {},
  navigateTo(options) { wxStub.navigated = options.url },
}
const tsCode = fs.readFileSync(path.join(pageDir, 'session-list.ts'), 'utf8')
const { outputText } = ts.transpileModule(tsCode, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})
vm.runInNewContext(outputText, {
  exports: {},
  wx: wxStub,
  Page(value) { config = value },
  setTimeout: clock.setTimeout,
  clearTimeout: clock.clearTimeout,
  require(name) {
    if (name === '../../utils/session-display') {
      return { SESSION_DISPLAY_FIELD_OPTIONS: [], loadVisibleDisplayFields: () => ['startTime'], saveVisibleDisplayFields() {} }
    }
    if (name === '../../services/session-service') {
      return { deleteSessionFromApi: async () => {}, listSessionsByDateFromApi: async () => [], listSessionsPageFromApi: async () => ({}) }
    }
    throw new Error(`unexpected require: ${name}`)
  },
})
const page = {
  ...config,
  data: JSON.parse(JSON.stringify(config.data)),
  setData(patch) { Object.assign(this.data, patch) },
}
for (const [key, value] of Object.entries(config)) {
  if (typeof value === 'function') page[key] = value.bind(page)
}
let refreshes = 0
page.refreshSessions = () => { refreshes++ }

page.data.routeDateFilter = '2024-05-20'
page.onShow()
assert.equal(refreshes, 1)
assert.equal(page.data.fabShown, true, 'day page shows FAB on show')
assert.equal(timers.at(-1).ms, 3000)
const firstTimer = timers.at(-1)
page.onFabActivate()
assert.equal(firstTimer.cleared, true, 'scroll/touch resets idle timer')
const secondTimer = timers.at(-1)
assert.notEqual(secondTimer.id, firstTimer.id)
assert.equal(secondTimer.ms, 3000)
secondTimer.fn()
assert.equal(page.data.fabShown, false, 'FAB fades out after idle timeout')
page.onFabActivate()
const hiddenTimer = timers.at(-1)
page.onHide()
assert.equal(hiddenTimer.cleared, true, 'hide clears timer')
page.onFabActivate()
const unloadTimer = timers.at(-1)
page.onUnload()
assert.equal(unloadTimer.cleared, true, 'unload clears timer')

page.data.routeDateFilter = ''
page.data.fabShown = false
const before = timers.length
page.onFabActivate()
page.onShow()
assert.equal(timers.length, before, 'non-day mode never schedules FAB timer')
assert.equal(page.data.fabShown, false)

page.data.routeDateFilter = '2024-05-20'
page.openDisplaySettings()
assert.equal(page.data.showDisplaySettings, true)
page.goCreateDaySession()
assert.equal(wxStub.navigated, '/pages/session-edit/session-edit?date=2024-05-20')

// Navigation title and content header geometry at 320/375 widths.
const navFile = path.join(root, 'miniprogram/components/navigation-bar/navigation-bar.ts')
const navCode = ts.transpileModule(fs.readFileSync(navFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText
function measureNav(width, menuLeft = width - 94) {
  const menu = { left: menuLeft, right: width - 7, top: 48, bottom: 80, height: 32 }
  let navConfig
  const wx = {
    getWindowInfo: () => ({ windowWidth: width, statusBarHeight: 44, safeArea: { top: 44 } }),
    getDeviceInfo: () => ({ platform: 'ios' }),
    getMenuButtonBoundingClientRect: () => menu,
  }
  vm.runInNewContext(navCode, {
    wx,
    Component(value) { navConfig = value },
    setTimeout() { return 1 },
    clearTimeout() {},
  })
  const bar = { ...navConfig.methods, data: { ...navConfig.data }, setData(patch) { Object.assign(this.data, patch) }, triggerEvent() {} }
  navConfig.lifetimes.attached.call(bar)
  navConfig.lifetimes.ready.call(bar)
  return { ...bar.data, menu }
}
const TITLE_WIDTH = 4 * Number(navCenter.match(/font-size:\s*(\d+)px/)?.[1] || 17)
const GEAR_WIDTH = Number(gearRule.match(/width:\s*(\d+)px/)?.[1] || 44)
const navCases = [
  [320, 320 - 94],
  [375, 375 - 94],
]
for (const [width, menuLeft] of navCases) {
  const { topInset, barHeight, menuSpace, menu } = measureNav(width, menuLeft)
  const rightEdge = width - menuSpace
  const centerWidth = width - menuSpace - menuSpace
  const titleCenter = menuSpace + centerWidth / 2
  assert.ok(topInset >= 44, `${width}px: navigation title stays below status bar`)
  assert.ok(rightEdge <= menu.left, `${width}px: content never overlaps WeChat capsule`)
  assert.ok(centerWidth >= TITLE_WIDTH, `${width}px/${menuLeft}: title fits on a single line between the left reservation and capsule lane`)
  assert.ok(Math.abs(titleCenter - width / 2) <= 2, `${width}px/${menuLeft}: title stays horizontally centered`)
  assert.ok(barHeight >= 44, `${width}px: 44px touch target fits navigation bar`)
}

// Content header: gear sits on the right of the date row at 320/375 widths without wrapping the date.
const pagePaddingRpx = Number(css.match(/\.list-page\s*\{[^}]*padding:\s*(\d+)rpx/)?.[1] || 0)
const headerGapRpx = Number(listHeaderRule.match(/gap:\s*(\d+)rpx/)?.[1] || 0)
const titleFontRpx = Number(titleRule.match(/font-size:\s*(\d+)rpx/)?.[1] || 0)
for (const width of [320, 375]) {
  const rpxToPx = width / 750
  const contentWidth = width - 2 * pagePaddingRpx * rpxToPx
  const gap = headerGapRpx * rpxToPx
  const titleAvailable = contentWidth - GEAR_WIDTH - gap
  const dateWidth = '2024-05-20'.length * titleFontRpx * rpxToPx * 0.7
  assert.ok(titleAvailable >= dateWidth, `${width}px: date title fits beside the gear on one line`)
  assert.ok(GEAR_WIDTH + gap + dateWidth <= contentWidth, `${width}px: gear and date stay in the same row`)
  assert.ok(GEAR_WIDTH === 44, `${width}px: gear keeps its 44px touch target`)
}
console.log('Session list FAB timing, header gear and navigation title layout checks passed')
