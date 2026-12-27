const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const root = path.join(__dirname, '..')
const base = path.join(root, 'miniprogram')

function evaluate(file, imports = {}, extras = {}) {
  const source = ts.transpileModule(fs.readFileSync(path.join(base, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const context = {
    exports: {},
    require(name) {
      assert.ok(name in imports, `unexpected import ${name} from ${file}`)
      return imports[name]
    },
    ...extras,
  }
  vm.runInNewContext(source, context)
  return context.exports
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

function instantiate(config) {
  const page = {
    ...config,
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.')
        let target = this.data
        for (const part of parts.slice(0, -1)) target = target[part]
        target[parts[parts.length - 1]] = value
      }
    },
  }
  for (const [key, value] of Object.entries(config)) {
    if (typeof value === 'function') page[key] = value.bind(page)
  }
  return page
}

const sessionModel = evaluate('models/session.ts', {})
const courtModel = evaluate('models/court.ts', {})
const sessionService = evaluate('services/session-service.ts', {
  '../models/session': sessionModel,
  './session-api-service': {},
})

const config = {
  categories: [
    { value: 1, label: '日常球局' },
    { value: 2, label: '训练' },
    { value: 3, label: '比赛' },
  ],
  subCategoryOptions: {
    1: [{ value: 1, label: '单打' }, { value: 2, label: '双打' }],
    2: [{ value: 21, label: '发球' }, { value: 30, label: '拉球' }],
    3: [{ value: 1, label: '单打' }, { value: 2, label: '双打' }],
  },
  matchRanks: [{ value: 1, label: '冠军' }],
}

const baseSettings = {
  signature: '',
  defaultCourtName: '',
  defaultCourtLocation: null,
  defaultDurationMinutes: 120,
  defaultCategory: 0,
  defaultSubCategory: 0,
  defaultCost: 0,
}

;(async () => {
// user-settings service normalizes and passes through the new fields.
{
  const calls = []
  const responses = [
    { signature: 'hi', defaultCategory: 3, defaultSubCategory: 1, defaultCost: 80.5 },
    {},
    { defaultCategory: 0, defaultSubCategory: 0, defaultCost: 0 },
  ]
  const service = evaluate('services/user-settings-service.ts', {
    './auth-service': { ensureLogin: async () => {} },
    './request': {
      request: async (options) => {
        calls.push(options)
        return responses.shift()
      },
    },
  })
  const loaded = await service.getUserSettingsFromApi()
  assert.equal(loaded.defaultCategory, 3)
  assert.equal(loaded.defaultSubCategory, 1)
  assert.equal(loaded.defaultCost, 80.5)
  const empty = await service.getUserSettingsFromApi()
  assert.equal(empty.defaultCategory, 0)
  assert.equal(empty.defaultSubCategory, 0)
  assert.equal(empty.defaultCost, 0)
  const updated = await service.updateUserSettingsFromApi({ defaultCategory: 3, defaultSubCategory: 1, defaultCost: 80 })
  assert.deepEqual(calls[2].data, { defaultCategory: 3, defaultSubCategory: 1, defaultCost: 80 })
  assert.equal(updated.defaultCost, 0)
  assert.equal(calls[2].method, 'PUT')
}

// Settings page markup keeps the required order and popup controls.
{
  const wxml = fs.readFileSync(path.join(root, 'miniprogram/pages/settings/settings.wxml'), 'utf8')
  const cardStart = wxml.indexOf('记录偏好')
  const cardEnd = wxml.indexOf('showCourtEditor', cardStart)
  const card = wxml.slice(cardStart, cardEnd)
  const courtIndex = card.indexOf('默认球场')
  const typeIndex = card.indexOf('默认类型')
  const durationIndex = card.indexOf('默认时长')
  const costIndex = card.indexOf('默认花费')
  assert.ok(courtIndex >= 0 && typeIndex > courtIndex, 'default type sits after default court')
  assert.ok(durationIndex > typeIndex, 'default duration sits after default type')
  assert.ok(costIndex > durationIndex, 'default cost sits after default duration')
  assert.match(card, /class="setting-label">默认类型<\/text>[\s\S]*?新增记录时自动带入/)
  assert.match(card, /class="setting-label">默认花费<\/text>[\s\S]*?新增记录时自动带入/)
  assert.match(card, /bindtap="openTypeEditor"/)
  assert.match(card, /bindtap="openCostEditor"/)
  assert.match(card, /configStatus === 'error'[\s\S]*?retrySessionConfig/)
  assert.doesNotMatch(card, /默认类型[\s\S]*?未设置/)
  assert.doesNotMatch(card, /默认花费[\s\S]*?未设置/)
  const durationPopup = wxml.slice(wxml.indexOf('showDurationEditor'), wxml.indexOf('showTypeEditor'))
  assert.match(durationPopup, /settings-popup-title">默认时长/)
  assert.match(durationPopup, /bindtap="selectDurationNone">未设置<\/button>/)
  const typePopup = wxml.slice(wxml.indexOf('showTypeEditor'), wxml.indexOf('showCostEditor'))
  assert.match(typePopup, /settings-popup-title">默认类型/)
  assert.match(typePopup, /selectTypeDraftCategory/)
  assert.match(typePopup, /selectTypeDraftSubCategory/)
  assert.doesNotMatch(typePopup, /未设置/)
  assert.doesNotMatch(typePopup, /clearTypeDraft/)
  assert.match(typePopup, /bindtap="saveType"[\s\S]*?loading="\{\{isSavingType\}\}"[\s\S]*?disabled="\{\{isSavingType\}\}"/)
  const costPopup = wxml.slice(wxml.indexOf('showCostEditor'))
  assert.match(costPopup, /settings-popup-title">默认花费/)
  assert.match(costPopup, /\[50, 80, 100, 150\]/)
  assert.match(costPopup, /selectCostPreset/)
  assert.doesNotMatch(costPopup, /未设置/)
  assert.doesNotMatch(costPopup, /selectCostNone/)
  assert.match(costPopup, /type="digit"/)
  assert.match(costPopup, /cost-input-unit">元/)
  assert.match(costPopup, /bindtap="saveCost"[\s\S]*?loading="\{\{isSavingCost\}\}"[\s\S]*?disabled="\{\{isSavingCost\}\}"/)
}

// Settings card: lightweight glass surface, tightened rhythm, AA copy and 44px touch targets.
{
  const wxml = fs.readFileSync(path.join(root, 'miniprogram/pages/settings/settings.wxml'), 'utf8')
  const wxss = fs.readFileSync(path.join(root, 'miniprogram/pages/settings/settings.wxss'), 'utf8')
  const readRule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = wxss.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))
    assert.ok(match, `missing style rule ${selector}`)
    return match[1]
  }
  const rpx = (value) => {
    if (value === '0') return 0
    const match = value.match(/^([\d.]+)rpx$/)
    assert.ok(match, `expected rpx value, got ${value}`)
    return Number(match[1])
  }
  const padding = (rule) => {
    const match = rule.match(/padding:\s*([^;]+);/)
    assert.ok(match, 'rule declares padding')
    const parts = match[1].trim().split(/\s+/)
    if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]]
    if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]]
    if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]]
    return parts.slice(0, 4)
  }
  const paddingRpx = (rule) => padding(rule).map(rpx)
  const property = (rule, name) => {
    const match = rule.match(new RegExp(`${name}:\\s*([^;]+);`))
    assert.ok(match, `rule declares ${name}`)
    return match[1].trim()
  }
  const parseColor = (value) => {
    const hex = value.match(/^#([0-9a-f]{6})$/i)
    if (hex) {
      return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16))
    }
    const rgba = value.match(/^rgba?\(([^)]+)\)$/i)
    if (rgba) {
      const channels = rgba[1].split(',').map((part) => part.trim())
      const color = channels.slice(0, 3).map(Number)
      if (channels.length > 3) color.push(Number(channels[3]))
      return color
    }
    assert.fail(`unsupported color ${value}`)
  }
  const blend = (fg, bg) => {
    const alpha = fg.length > 3 ? fg[3] : 1
    return [0, 1, 2].map((i) => fg[i] * alpha + bg[i] * (1 - alpha))
  }
  const luminance = (color) => {
    const channel = (value) => {
      const normalized = value / 255
      return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4)
    }
    const [r, g, b] = color.map(channel)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const l1 = luminance(a)
    const l2 = luminance(b)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }

  const card = readRule('.settings-card')
  const cardPadding = paddingRpx(card)
  assert.ok(cardPadding[0] <= 20 && cardPadding[1] <= 24 && cardPadding[2] <= 8, 'card padding is tightened')
  assert.equal(rpx(property(card, 'border-radius')), 28, 'card radius joins the page card system')
  assert.match(card, /backdrop-filter:\s*blur\(20px\)/, 'card keeps the page glass blur')
  assert.match(card, /box-shadow:\s*inset 0 0 0 1rpx rgba\(255,\s*255,\s*255,\s*0\.76\)/, 'card uses a fine inner stroke instead of a thick white block')
  const cardBgValue = property(card, 'background')
  const cardBgMatch = cardBgValue.match(/^rgba\(\s*255,\s*255,\s*255,\s*([\d.]+)\s*\)$/)
  assert.ok(cardBgMatch, `card background must be translucent white, got ${cardBgValue}`)
  const cardAlpha = Number(cardBgMatch[1])
  assert.ok(cardAlpha > 0 && cardAlpha <= 0.5, 'outer card background is lighter than the old 0.72 white block')
  assert.equal((wxml.match(/class="settings-card"/g) || []).length, 1, 'preferences stay in a single outer glass group')

  const cardHead = readRule('.card-head')
  const cardHeadPadding = paddingRpx(cardHead)
  assert.ok(cardHeadPadding[2] <= 4, 'card head bottom spacing is tightened')

  const courtPreference = readRule('.court-preference')
  const courtPreferencePadding = paddingRpx(courtPreference)
  assert.ok(courtPreferencePadding[0] <= 16 && courtPreferencePadding[2] <= 16, 'court preference vertical padding is tightened')
  assert.match(courtPreference, /border-bottom:\s*1rpx solid rgba\(13,\s*23,\s*40,\s*0\.08\)/, 'court preference keeps a subtle divider')

  const row = readRule('.setting-row')
  const rowPadding = paddingRpx(row)
  assert.ok(rowPadding[0] <= 20 && rowPadding[2] <= 20, 'setting row vertical padding is tightened')
  assert.equal(rpx(property(row, 'min-height')), 104, 'setting rows keep a 44px tap target on 320px screens')
  assert.equal(property(row, 'box-sizing'), 'border-box')
  assert.doesNotMatch(row, /background:/, 'rows stay flat instead of becoming extra cards')
  assert.match(readRule('.setting-row + .setting-row'), /border-top:\s*1rpx solid rgba\(13,\s*23,\s*40,\s*0\.08\)/)

  const courtSelection = readRule('.settings-page .court-selection')
  const courtSelectionPadding = paddingRpx(courtSelection)
  assert.match(courtSelection, /width:\s*100%/)
  assert.equal(rpx(property(courtSelection, 'min-height')), 104, 'court selection keeps a 44px tap target on 320px screens')
  assert.equal(property(courtSelection, 'box-sizing'), 'border-box')
  assert.equal(rpx(property(courtSelection, 'border-radius')), 20, 'court selection radius stays inside the card radius')
  const selectionBgMatch = property(courtSelection, 'background').match(/^rgba\(\s*255,\s*255,\s*255,\s*([\d.]+)\s*\)$/)
  assert.ok(selectionBgMatch && Number(selectionBgMatch[1]) <= 0.6, 'court selection keeps a light glass surface')
  assert.match(readRule('.court-selection-name'), /word-break:\s*break-all/)
  assert.match(readRule('.court-selection-address'), /word-break:\s*break-all/)
  assert.match(readRule('.setting-copy'), /min-width:\s*0/)
  assert.match(readRule('.setting-value'), /text-overflow:\s*ellipsis/)

  const pageRule = readRule('.settings-page')
  const gradient = [...property(pageRule, 'background').matchAll(/#[0-9a-f]{6}/gi)].map((match) => parseColor(match[0]))
  assert.ok(gradient.length >= 2, 'settings page keeps its warm gradient background')
  const darkestWarm = gradient.reduce((darkest, color) => (luminance(color) < luminance(darkest) ? color : darkest), gradient[0])
  const cardBg = blend([255, 255, 255, cardAlpha], darkestWarm)
  const selectionAlpha = Number(selectionBgMatch[1])
  const selectionBg = blend([255, 255, 255, selectionAlpha], cardBg)
  const assertAA = (selector, background) => {
    const rule = readRule(selector)
    const color = parseColor(property(rule, 'color'))
    const ratio = contrast(blend(color, background), background)
    assert.ok(ratio >= 4.5, `${selector} copy contrast ${ratio.toFixed(2)} meets AA`)
  }
  assertAA('.card-title', cardBg)
  assertAA('.setting-label', cardBg)
  assertAA('.setting-sub', cardBg)
  assertAA('.setting-value', cardBg)
  assertAA('.setting-inline-error-text', cardBg)
  assertAA('.setting-inline-retry', cardBg)
  assertAA('.court-selection-address', cardBg)
  assertAA('.court-selection-hint', cardBg)
  assertAA('.court-selection-name', selectionBg)
  assertAA('.court-selection-empty', selectionBg)

  // 750rpx maps to the viewport width; check both 320px and 375px screens.
  const pageHorizontalPadding = Number((property(pageRule, 'padding').match(/^([\d.]+)rpx/) || [])[1])
  const cardHorizontalPadding = cardPadding[1]
  const rowHorizontalPadding = rowPadding[1]
  const rowContentWidthRpx = 750 - pageHorizontalPadding * 2 - cardHorizontalPadding * 2 - rowHorizontalPadding * 2
  const labelFont = rpx(property(readRule('.setting-label'), 'font-size'))
  const subRule = readRule('.setting-sub')
  const subFont = rpx(property(subRule, 'font-size'))
  const subLineHeight = Number(property(subRule, 'line-height'))
  const copyGap = rpx(property(readRule('.setting-copy'), 'gap'))
  const arrowFont = rpx(property(readRule('.setting-arrow'), 'font-size'))
  const rowGap = rpx(property(row, 'gap'))
  const valueMax = rpx(property(readRule('.setting-value-wrap'), 'max-width'))
  const copyMinimumRpx = Math.max(4 * labelFont, 9 * subFont)
  assert.ok(copyMinimumRpx + valueMax + arrowFont + rowGap * 2 <= rowContentWidthRpx, 'setting rows fit within the card on narrow screens')
  const rowHeightRpx = Math.max(104, labelFont * 1.2 + copyGap + subFont * subLineHeight + rowPadding[0] + rowPadding[2])
  const courtContentWidthRpx = 750 - pageHorizontalPadding * 2 - cardHorizontalPadding * 2 - courtPreferencePadding[1] - courtPreferencePadding[3]
  const selectionWidthRpx = courtContentWidthRpx - courtSelectionPadding[1] - courtSelectionPadding[3]
  assert.ok(selectionWidthRpx > 0, 'court selection stays inside the card')
  for (const viewportPx of [320, 375]) {
    const rpxToPx = viewportPx / 750
    assert.ok(rowContentWidthRpx * rpxToPx > 0, `row content width positive at ${viewportPx}px`)
    assert.ok(rowHeightRpx * rpxToPx >= 44, `setting row height ${(rowHeightRpx * rpxToPx).toFixed(1)}px >= 44px at ${viewportPx}px`)
    assert.ok(104 * rpxToPx >= 44, `court selection height ${(104 * rpxToPx).toFixed(1)}px >= 44px at ${viewportPx}px`)
    assert.ok(selectionWidthRpx * rpxToPx > 0, `court selection width positive at ${viewportPx}px`)
    assert.ok(
      (rowContentWidthRpx - valueMax - arrowFont - rowGap * 2) >= copyMinimumRpx,
      `copy keeps needed width at ${viewportPx}px`,
    )
  }
}

function loadSettingsPage(handlers) {
  let pageConfig
  const toasts = []
  evaluate('pages/settings/settings.ts', {
    '../../models/court': courtModel,
    '../../models/session': sessionModel,
    '../../services/location-service': {
      chooseCourtLocation: async () => ({ status: 'cancelled' }),
      showCourtLocationFailure() {},
    },
    '../../services/auth-service': { requireLoginPage: () => false },
    '../../services/session-config-service': { getSessionConfigFromApi: handlers.getConfig },
    '../../services/session-service': sessionService,
    '../../services/user-settings-service': {
      getUserSettingsFromApi: handlers.getSettings,
      updateUserSettingsFromApi: handlers.updateSettings,
    },
  }, {
    Page(value) { pageConfig = value },
    wx: {
      showToast(options) { toasts.push(options.title) },
      showModal() {},
      navigateBack() {},
    },
  })
  return { page: instantiate(pageConfig), toasts }
}

// Settings page: config failure does not block other preferences and retry works.
{
  const configDeferred = deferred()
  const settingsDeferred = deferred()
  let configPromise = configDeferred.promise
  let settingsPromise = settingsDeferred.promise
  const { page, toasts } = loadSettingsPage({
    getConfig: () => configPromise,
    getSettings: () => settingsPromise,
    updateSettings: async () => baseSettings,
  })
  const loading = page.refreshSettings()
  configDeferred.reject(new Error('offline'))
  settingsDeferred.resolve({ ...baseSettings, defaultCourtName: '奥森' })
  await loading
  await flush()
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadFailed, false)
  assert.equal(page.data.configStatus, 'error')
  assert.equal(page.data.defaultCourtName, '奥森')
  assert.equal(page.data.defaultTypeText, '日常球局 · 双打')
  assert.equal(page.data.defaultCostText, '0 元')
  assert.equal(toasts.length, 0, 'config failure uses inline retry instead of global toast')

  configPromise = Promise.resolve(config)
  page.retrySessionConfig()
  await flush()
  assert.equal(page.data.configStatus, 'ready')
  assert.deepEqual(JSON.parse(JSON.stringify(page.data.categoryOptions)), config.categories)
  assert.equal(page.data.defaultTypeText, '日常球局 · 双打')
}

// Settings page: unset preferences display defaults, popups preselect/prefill, and default saves submit 0.
{
  const writes = []
  let current = { ...baseSettings, defaultDurationMinutes: 0 }
  const { page } = loadSettingsPage({
    getConfig: async () => config,
    getSettings: async () => ({ ...current }),
    updateSettings: async (payload) => {
      writes.push(JSON.parse(JSON.stringify(payload)))
      current = { ...current, ...payload }
      return { ...current }
    },
  })
  await page.refreshSettings()
  await flush()
  assert.equal(page.data.defaultTypeText, '日常球局 · 双打')
  assert.equal(page.data.defaultCostText, '0 元')
  assert.equal(page.data.defaultDurationText, '未设置（默认 120）')
  assert.equal(page.data.defaultCategory, 0)
  assert.equal(page.data.defaultSubCategory, 0)
  assert.equal(page.data.defaultCost, 0)

  assert.equal(typeof page.clearTypeDraft, 'undefined')
  assert.equal(typeof page.selectCostNone, 'undefined')
  assert.equal(typeof page.selectDurationNone, 'function')

  page.openTypeEditor()
  assert.equal(page.data.showTypeEditor, true)
  assert.equal(page.data.typeDraftCategory, 1, 'unset type preselects daily category')
  assert.equal(page.data.typeDraftSubCategory, 2, 'unset type preselects doubles')
  assert.deepEqual(page.data.typeDraftSubOptions.map((option) => option.value), [1, 2])
  await page.saveType()
  assert.deepEqual(writes[0], { defaultCategory: 0, defaultSubCategory: 0 }, 'saving default type submits 0/0')
  assert.equal(page.data.showTypeEditor, false)
  assert.equal(page.data.defaultTypeText, '日常球局 · 双打')
  assert.equal(page.data.defaultCategory, 0)
  assert.equal(page.data.defaultSubCategory, 0)

  page.openCostEditor()
  assert.equal(page.data.showCostEditor, true)
  assert.equal(page.data.costDraft, '0', 'unset cost prefills 0')
  await page.saveCost()
  assert.deepEqual(writes[1], { defaultCost: 0 }, 'saving 0 cost submits 0')
  assert.equal(page.data.showCostEditor, false)
  assert.equal(page.data.defaultCostText, '0 元')
  page.data.costDraft = ''
  await page.saveCost()
  assert.deepEqual(writes[2], { defaultCost: 0 }, 'empty cost also submits 0')
  assert.equal(page.data.defaultCostText, '0 元')
}

// Settings page: when config lacks the default combination, default display and popup use the first legal combination.
{
  const configWithoutDefault = {
    categories: [
      { value: 2, label: '训练' },
      { value: 3, label: '比赛' },
    ],
    subCategoryOptions: {
      2: [{ value: 21, label: '发球' }],
      3: [{ value: 1, label: '单打' }],
    },
    matchRanks: [],
  }
  const writes = []
  let current = { ...baseSettings }
  const { page } = loadSettingsPage({
    getConfig: async () => configWithoutDefault,
    getSettings: async () => ({ ...current }),
    updateSettings: async (payload) => {
      writes.push(JSON.parse(JSON.stringify(payload)))
      current = { ...current, ...payload }
      return { ...current }
    },
  })
  await page.refreshSettings()
  await flush()
  assert.equal(page.data.defaultTypeText, '训练 · 发球')
  page.openTypeEditor()
  assert.equal(page.data.showTypeEditor, true)
  assert.equal(page.data.typeDraftCategory, 2)
  assert.equal(page.data.typeDraftSubCategory, 21)
  assert.deepEqual(page.data.typeDraftSubOptions.map((option) => option.value), [21])
  await page.saveType()
  assert.deepEqual(writes[0], { defaultCategory: 2, defaultSubCategory: 21 })
  assert.equal(page.data.defaultTypeText, '训练 · 发球')
  assert.equal(page.data.defaultCategory, 2)
  assert.equal(page.data.defaultSubCategory, 21)
}

// Settings page: display values, modal interactions, validation and duplicate protection.
{
  let current = {
    ...baseSettings,
    defaultCategory: 3,
    defaultSubCategory: 1,
    defaultCost: 80,
  }
  const writes = []
  let updateDeferred = null
  const { page, toasts } = loadSettingsPage({
    getConfig: async () => config,
    getSettings: async () => ({ ...current }),
    updateSettings: async (payload) => {
      writes.push(JSON.parse(JSON.stringify(payload)))
      if (updateDeferred) await updateDeferred.promise
      current = { ...current, ...payload }
      return { ...current }
    },
  })
  await page.refreshSettings()
  await flush()
  assert.equal(page.data.defaultTypeText, '比赛 · 单打')
  assert.equal(page.data.defaultCostText, '80 元')
  assert.equal(page.data.defaultCost, 80)

  page.openTypeEditor()
  assert.equal(page.data.showTypeEditor, true)
  assert.equal(page.data.typeDraftCategory, 3)
  assert.equal(page.data.typeDraftSubCategory, 1)
  page.selectTypeDraftCategory({ currentTarget: { dataset: { category: 2 } } })
  assert.equal(page.data.typeDraftCategory, 2)
  assert.equal(page.data.typeDraftSubCategory, 21, 'switching category selects its first sub category')
  assert.deepEqual(page.data.typeDraftSubOptions.map((option) => option.value), [21, 30])
  page.selectTypeDraftSubCategory({ currentTarget: { dataset: { subCategory: 30 } } })
  assert.equal(page.data.typeDraftSubCategory, 30)
  updateDeferred = deferred()
  const firstSave = page.saveType()
  assert.equal(page.data.isSavingType, true)
  await page.saveType()
  assert.equal(writes.length, 1, 'saving state prevents duplicate submissions')
  assert.deepEqual(writes[0], { defaultCategory: 2, defaultSubCategory: 30 })
  assert.equal(page.data.showTypeEditor, true, 'editor stays open while saving')
  page.closeTypeEditor()
  assert.equal(page.data.showTypeEditor, true, 'editor cannot close while saving')
  updateDeferred.resolve()
  await firstSave
  assert.equal(page.data.isSavingType, false)
  assert.equal(page.data.showTypeEditor, false)
  assert.equal(page.data.defaultTypeText, '训练 · 拉球')
  updateDeferred = null

  page.openTypeEditor()
  assert.equal(page.data.typeDraftCategory, 2)
  assert.equal(page.data.typeDraftSubCategory, 30)
  page.selectTypeDraftCategory({ currentTarget: { dataset: { category: 1 } } })
  assert.equal(page.data.typeDraftSubCategory, 1, 'switching to daily selects its first sub category')
  page.selectTypeDraftSubCategory({ currentTarget: { dataset: { subCategory: 2 } } })
  await page.saveType()
  assert.deepEqual(writes[1], { defaultCategory: 0, defaultSubCategory: 0 }, 'saving default combination submits 0/0')
  assert.equal(page.data.defaultTypeText, '日常球局 · 双打')
  assert.equal(page.data.defaultCategory, 0)
  assert.equal(page.data.defaultSubCategory, 0)

  page.openTypeEditor()
  assert.equal(page.data.typeDraftCategory, 1, 'reopening unset type preselects default combination')
  assert.equal(page.data.typeDraftSubCategory, 2)
  page.closeTypeEditor()
  page.data.typeDraftCategory = 99
  page.data.typeDraftSubCategory = 1
  await page.saveType()
  assert.equal(writes.length, 2, 'invalid type draft is rejected before request')
  assert.equal(toasts[toasts.length - 1], '默认类型无效')
  page.data.typeDraftCategory = 0
  page.data.typeDraftSubCategory = 0
  await page.saveType()
  assert.equal(writes.length, 2, 'empty type draft is rejected before request')
  assert.equal(toasts[toasts.length - 1], '默认类型无效')

  page.openCostEditor()
  assert.equal(page.data.showCostEditor, true)
  assert.equal(page.data.costDraft, '80')
  page.selectCostPreset({ currentTarget: { dataset: { amount: 150 } } })
  assert.equal(page.data.costDraft, '150')
  page.onCostInput({ detail: { value: '80.5' } })
  updateDeferred = deferred()
  const firstCostSave = page.saveCost()
  assert.equal(page.data.isSavingCost, true)
  await page.saveCost()
  assert.equal(writes.length, 3, 'cost save also prevents duplicate submissions')
  assert.deepEqual(writes[2], { defaultCost: 80.5 })
  updateDeferred.resolve()
  await firstCostSave
  assert.equal(page.data.isSavingCost, false)
  assert.equal(page.data.defaultCostText, '80.5 元')
  updateDeferred = null

  for (const invalid of ['-1', '9999.999', '1.234', 'abc', '10000', '1e2']) {
    page.data.costDraft = invalid
    await page.saveCost()
  }
  assert.equal(writes.length, 3, 'invalid cost inputs do not trigger requests')
  assert.equal(toasts[toasts.length - 1], '默认花费需在 0-9999.99 元之间，最多两位小数')

  page.data.costDraft = ''
  await page.saveCost()
  assert.deepEqual(writes[3], { defaultCost: 0 })
  assert.equal(page.data.defaultCostText, '0 元')
  assert.equal(page.data.defaultCost, 0)

  page.openCostEditor()
  assert.equal(page.data.costDraft, '0', 'reopening unset cost prefills 0')
  await page.saveCost()
  assert.deepEqual(writes[4], { defaultCost: 0 })
  assert.equal(page.data.defaultCostText, '0 元')
}

function loadSessionEditPage({ onSave, getSessionById } = {}) {
  let pageConfig
  const toasts = []
  let configHandler = async () => config
  let settingsHandler = async () => baseSettings
  evaluate('pages/session-edit/session-edit.ts', {
    '../../models/court': courtModel,
    '../../models/session': sessionModel,
    '../../services/location-service': {
      chooseCourtLocation: async () => ({ status: 'cancelled' }),
      showCourtLocationFailure() {},
    },
    '../../services/session-api-service': {
      getCourtRecommendationsFromApi: async () => ({ latestCourt: null, recentCourts: [] }),
    },
    '../../services/session-config-service': {
      getSessionConfigFromApi: () => configHandler(),
    },
    '../../services/racket-api-service': { listMyRacketsFromApi: async () => [] },
    '../../services/shoe-api-service': { listShoesFromApi: async () => [] },
    '../../services/user-settings-service': {
      getUserSettingsFromApi: () => settingsHandler(),
    },
    '../../services/session-service': {
      ...sessionService,
      getSessionByIdFromApi: (...args) => getSessionById ? getSessionById(...args) : Promise.resolve(null),
      saveSessionToApi: async (draft) => { if (onSave) onSave(JSON.parse(JSON.stringify(draft))) },
      updateSessionToApi: async (id, draft) => { if (onSave) onSave({ id, draft: JSON.parse(JSON.stringify(draft)) }) },
    },
  }, {
    Page(value) { pageConfig = value },
    wx: {
      showToast(options) { toasts.push(options.title) },
      hideKeyboard() {},
      navigateBack() {},
    },
  })
  return {
    newPage() { return instantiate(pageConfig) },
    setConfig(fn) { configHandler = fn },
    setSettings(fn) { settingsHandler = fn },
    toasts,
  }
}

// New record: waits for both config and settings; settings first then config.
{
  const configDeferred = deferred()
  const settingsDeferred = deferred()
  let saved = null
  const harness = loadSessionEditPage({ onSave: (draft) => { saved = draft } })
  harness.setConfig(() => configDeferred.promise)
  harness.setSettings(() => settingsDeferred.promise)
  const page = harness.newPage()
  page.onLoad({ date: '2026-12-24' })
  assert.equal(page.data.isPageReady, true)
  assert.ok(page.data.draft.date.startsWith('2026-12-24 '))
  assert.equal(page.data.costInput, '')

  settingsDeferred.resolve({
    ...baseSettings,
    defaultCategory: 3,
    defaultSubCategory: 1,
    defaultCost: 80,
  })
  await flush()
  assert.equal(page.data.draft.category, 1, 'type preference waits for session config')
  assert.equal(page.data.isMatchType, false)
  assert.equal(page.data.costInput, '80')
  assert.equal(page.data.draft.cost, 80)

  configDeferred.resolve(config)
  await flush()
  assert.equal(page.data.draft.category, 3)
  assert.equal(page.data.draft.subCategory, 1)
  assert.equal(page.data.draft.type, 'singlesMatch')
  assert.equal(page.data.draft.matchRank, 0)
  assert.equal(page.data.isMatchType, true)
  assert.deepEqual(page.data.subCategoryOptions.map((option) => option.label), ['单打', '双打'])
  assert.ok(page.data.draft.date.startsWith('2026-12-24 '), 'date entry preserved')

  await page.submitSession()
  assert.ok(saved)
  assert.equal(saved.category, 3)
  assert.equal(saved.subCategory, 1)
  assert.equal(saved.type, 'singlesMatch')
  assert.equal(saved.cost, 80)
}

// New record: config first then settings; illegal sub category falls back to first option.
{
  const configDeferred = deferred()
  const settingsDeferred = deferred()
  const harness = loadSessionEditPage()
  harness.setConfig(() => configDeferred.promise)
  harness.setSettings(() => settingsDeferred.promise)
  const page = harness.newPage()
  page.onLoad({})
  configDeferred.resolve(config)
  await flush()
  assert.equal(page.data.sessionConfigReady, true)
  assert.equal(page.data.draft.category, 1)
  assert.equal(page.data.draft.subCategory, 2)

  settingsDeferred.resolve({
    ...baseSettings,
    defaultCategory: 3,
    defaultSubCategory: 99,
    defaultCost: 80.5,
  })
  await flush()
  assert.equal(page.data.draft.category, 3)
  assert.equal(page.data.draft.subCategory, 1, 'invalid sub category falls back to the category first option')
  assert.equal(page.data.draft.type, 'singlesMatch')
  assert.equal(page.data.isMatchType, true)
  assert.equal(page.data.costInput, '80.5')
  assert.equal(page.data.draft.cost, 80.5)
}

// New record: unset preferences keep the current defaults.
{
  const harness = loadSessionEditPage()
  harness.setConfig(async () => config)
  harness.setSettings(async () => baseSettings)
  const page = harness.newPage()
  page.onLoad({})
  await flush()
  assert.equal(page.data.draft.category, 1)
  assert.equal(page.data.draft.subCategory, 2)
  assert.equal(page.data.draft.type, 'doubles')
  assert.equal(page.data.costInput, '')
  assert.equal(page.data.draft.cost, 0)
}

// New record: default combination preference keeps the default type and empty cost.
{
  const harness = loadSessionEditPage()
  harness.setConfig(async () => config)
  harness.setSettings(async () => ({
    ...baseSettings,
    defaultCategory: 1,
    defaultSubCategory: 2,
    defaultCost: 0,
  }))
  const page = harness.newPage()
  page.onLoad({})
  await flush()
  assert.equal(page.data.draft.category, 1)
  assert.equal(page.data.draft.subCategory, 2)
  assert.equal(page.data.draft.type, 'doubles')
  assert.equal(page.data.costInput, '')
  assert.equal(page.data.draft.cost, 0)
}

// New record: config without the default combination falls back to its first legal combination.
{
  const configWithoutDefault = {
    categories: [
      { value: 2, label: '训练' },
      { value: 3, label: '比赛' },
    ],
    subCategoryOptions: {
      2: [{ value: 21, label: '发球' }],
      3: [{ value: 1, label: '单打' }],
    },
    matchRanks: [],
  }
  const harness = loadSessionEditPage()
  harness.setConfig(async () => configWithoutDefault)
  harness.setSettings(async () => ({
    ...baseSettings,
    defaultCategory: 1,
    defaultSubCategory: 2,
    defaultCost: 0,
  }))
  const page = harness.newPage()
  page.onLoad({})
  await flush()
  assert.equal(page.data.draft.category, 2)
  assert.equal(page.data.draft.subCategory, 21)
  assert.equal(page.data.draft.type, 'training')
  assert.equal(page.data.isMatchType, false)
  assert.equal(page.data.costInput, '')
  assert.equal(page.data.draft.cost, 0)
}

// New record: touched type and cost are not overwritten by late async preferences.
{
  const configDeferred = deferred()
  const settingsDeferred = deferred()
  const harness = loadSessionEditPage()
  harness.setConfig(() => configDeferred.promise)
  harness.setSettings(() => settingsDeferred.promise)
  const page = harness.newPage()
  page.onLoad({})
  configDeferred.resolve(config)
  await flush()
  page.selectCategory({ currentTarget: { dataset: { category: 2 } } })
  page.selectSubCategory({ currentTarget: { dataset: { subCategory: 30 } } })
  page.onCostInput({ detail: { value: '35' } })
  assert.equal(page.typeTouched, true)
  assert.equal(page.costTouched, true)
  settingsDeferred.resolve({
    ...baseSettings,
    defaultCategory: 3,
    defaultSubCategory: 1,
    defaultCost: 80,
  })
  await flush()
  assert.equal(page.data.draft.category, 2)
  assert.equal(page.data.draft.subCategory, 30)
  assert.equal(page.data.draft.type, 'training')
  assert.equal(page.data.isMatchType, false)
  assert.equal(page.data.costInput, '35')
  assert.equal(page.data.draft.cost, 35)
}

// New record: returning from preferences refreshes untouched fields, keeps touched ones.
{
  let settings = {
    ...baseSettings,
    defaultCategory: 1,
    defaultSubCategory: 2,
    defaultCost: 0,
  }
  const harness = loadSessionEditPage()
  harness.setConfig(async () => config)
  harness.setSettings(async () => ({ ...settings }))
  const page = harness.newPage()
  page.routeOptions = {}
  page.onLoad({})
  await flush()
  assert.equal(page.data.draft.category, 1)
  assert.equal(page.data.draft.subCategory, 2)
  assert.equal(page.data.costInput, '')

  settings = { ...baseSettings, defaultCategory: 3, defaultSubCategory: 1, defaultCost: 80 }
  page.returningFromPreferences = true
  page.onShow()
  await flush()
  await flush()
  assert.equal(page.data.draft.category, 3)
  assert.equal(page.data.draft.subCategory, 1)
  assert.equal(page.data.draft.type, 'singlesMatch')
  assert.equal(page.data.isMatchType, true)
  assert.equal(page.data.costInput, '80')
  assert.equal(page.data.draft.cost, 80)

  page.selectCategory({ currentTarget: { dataset: { category: 2 } } })
  page.onCostInput({ detail: { value: '25' } })
  settings = { ...baseSettings, defaultCategory: 3, defaultSubCategory: 2, defaultCost: 150 }
  page.returningFromPreferences = true
  page.onShow()
  await flush()
  await flush()
  assert.equal(page.data.draft.category, 2, 'touched type is kept after returning')
  assert.equal(page.data.draft.subCategory, 21)
  assert.equal(page.data.costInput, '25', 'touched cost is kept after returning')
  assert.equal(page.data.draft.cost, 25)

  const resetHarness = loadSessionEditPage()
  let resetSettings = { ...baseSettings, defaultCategory: 3, defaultSubCategory: 1, defaultCost: 80 }
  resetHarness.setConfig(async () => config)
  resetHarness.setSettings(async () => ({ ...resetSettings }))
  const resetPage = resetHarness.newPage()
  resetPage.routeOptions = {}
  resetPage.onLoad({})
  await flush()
  assert.equal(resetPage.data.draft.category, 3)
  assert.equal(resetPage.data.costInput, '80')
  resetSettings = { ...baseSettings }
  resetPage.returningFromPreferences = true
  resetPage.onShow()
  await flush()
  await flush()
  assert.equal(resetPage.data.draft.category, 1, 'clearing preference restores default type')
  assert.equal(resetPage.data.draft.subCategory, 2)
  assert.equal(resetPage.data.costInput, '', 'clearing preference restores empty cost')
  assert.equal(resetPage.data.draft.cost, 0)
}

// Edit mode: preferences are never applied.
{
  const session = {
    id: '42',
    date: '2026-12-20 08:00',
    durationMinutes: 90,
    rating: 4,
    courtName: '',
    courtLocation: null,
    partner: '',
    type: 'doublesMatch',
    category: 3,
    subCategory: 2,
    matchRank: 1,
    cost: 55,
    racketId: 0,
    racketName: '',
    shoeId: 0,
    shoeName: '',
    note: '',
  }
  let saved = null
  const harness = loadSessionEditPage({
    getSessionById: async () => session,
    onSave: (draft) => { saved = draft },
  })
  harness.setConfig(async () => config)
  harness.setSettings(async () => ({
    ...baseSettings,
    defaultCategory: 1,
    defaultSubCategory: 1,
    defaultCost: 80,
  }))
  const page = harness.newPage()
  page.routeOptions = { id: '42' }
  page.onLoad({ id: '42' })
  await flush()
  await flush()
  assert.equal(page.data.sessionId, '42')
  assert.equal(page.data.titleText, '编辑')
  assert.equal(page.data.draft.category, 3)
  assert.equal(page.data.draft.subCategory, 2)
  assert.equal(page.data.draft.type, 'doublesMatch')
  assert.equal(page.data.costInput, '55')
  assert.equal(page.data.draft.cost, 55)

  await page.loadUserSettings()
  await flush()
  assert.equal(page.data.draft.category, 3, 'edit mode ignores type preference')
  assert.equal(page.data.draft.subCategory, 2)
  assert.equal(page.data.costInput, '55', 'edit mode ignores cost preference')
  assert.equal(page.data.draft.cost, 55)
  await page.submitSession()
  assert.ok(saved)
  assert.equal(saved.id, '42')
  assert.equal(saved.draft.category, 3)
  assert.equal(saved.draft.cost, 55)
}

console.log('record preferences checks passed')
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
