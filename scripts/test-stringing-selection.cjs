const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const assert = require('node:assert/strict')
const ts = require('typescript')
const base = path.resolve(__dirname, '../miniprogram')
function evaluate(file, imports, extras = {}) {
 const source = ts.transpileModule(fs.readFileSync(path.join(base, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
 const context = { exports: {}, require(name) { if (!(name in imports)) throw new Error(name); return imports[name] }, ...extras }
 vm.runInNewContext(source, context)
 return context.exports
}
const model = evaluate('models/tennis-string.ts', {})
const manual = { stringId: null, variantId: null, name: 'Legacy name', diameterMm: null }
assert.equal(model.toStringingChoice(manual).customName, 'Legacy name')
assert.equal(model.toStringingChoice({ ...manual, stringId: 1, name: 'Untrusted label' }).customName, '')
assert.equal(model.sameStringChoice(manual, { ...manual }), true)
// Manual entry accepts an optional diameter and keeps it in the write payload.
let pickerConfig, selected, toast = ''
evaluate('components/string-picker/string-picker.ts', { '../../services/string-library-api-service': {} }, {
 Component(value) { pickerConfig = value }, clearTimeout() {},
 wx: { hideKeyboard() {}, showToast(options) { toast = options.title } },
})
const picker = { data: JSON.parse(JSON.stringify(pickerConfig.data)), properties: { visible: true },
 setData(patch) { Object.assign(this.data, patch) }, triggerEvent(name, value) { if (name === 'select') selected = value } }
for (const [name, fn] of Object.entries(pickerConfig.methods)) picker[name] = fn.bind(picker)
picker.manual(); assert.equal(picker.data.manualEntering, true)
picker.cancelManual(); assert.equal(selected, undefined)
picker.manual(); picker.data.manualName = '  Custom line  '; picker.data.manualDiameter = '1.25'; picker.confirmManual()
assert.equal(selected.name, 'Custom line'); assert.equal(selected.diameterMm, 1.25)
assert.equal(model.toStringingChoice(selected).customDiameterMm, 1.25)
for (const invalid of ['0', '3', '1.255', 'abc', '-1', '1e0']) {
 selected = undefined; picker.data.manualDiameter = invalid; picker.confirmManual(); assert.equal(selected, undefined)
}
picker.data.manualDiameter = ''; picker.confirmManual(); assert.equal(selected.diameterMm, null)
assert.equal(model.sameStringChoice(manual, { ...manual, diameterMm: 1.25 }), false)
// Index zero is a real brand; clearing only removes the brand condition.
assert.equal(picker.data.brandIndex, -1)
picker.data.brands = ['Babolat', 'HEAD']
let brandLoads = 0
picker.load = () => { brandLoads++ }
picker.onBrand({ currentTarget: { dataset: { index: 0 } } })
assert.equal(picker.data.brandIndex, 0)
assert.equal(picker.data.brandsExpanded, false)
assert.equal(brandLoads, 1)
picker.data.keyword = 'RPM'
picker.clearBrand()
assert.equal(picker.data.brandIndex, -1)
assert.equal(picker.data.keyword, 'RPM')
assert.equal(picker.data.scrollTop, 0)
assert.equal(brandLoads, 2)
picker.clearBrand(); assert.equal(brandLoads, 2)
let config, requests = 0, mapResult = { status: 'cancelled' }
const courts = evaluate('models/court.ts', {})
const location = { address: '门店地址', latitude: 34, longitude: 108, coordinateSystem: 'gcj02' }
const api = { createStringingRecordFromApi: async () => { requests++; throw new Error('offline') } }
evaluate('pages/stringing-edit/stringing-edit.ts', {
 '../../models/tennis-string': model,
 '../../models/court': courts,
 '../../services/location-service': { chooseCourtLocation: async () => mapResult, showCourtLocationFailure() {} },
 '../../services/string-library-api-service': {},
 '../../services/session-service': { getTodayText: () => '2026-10-21' },
 '../../services/racket-api-service': api,
}, { Component(value) { config = value }, wx: { showToast() {}, showModal({ success }) { success({ confirm: false }) } } })
const page = { data: JSON.parse(JSON.stringify(config.data)), setData(patch) { for (const [key, value] of Object.entries(patch)) { const parts = key.split('.'); let target = this.data; for (const part of parts.slice(0, -1)) target = target[part]; target[parts.at(-1)] = value } } }
for (const [name, fn] of Object.entries(config.methods)) page[name] = fn.bind(page)
page.data.draft.cost = 125
page.data.draft.storeName = 'Keep this'
page.onSelectString({ detail: manual })
assert.equal(page.data.lines.main.name, 'Legacy name')
assert.equal(page.data.lines.cross.name, 'Legacy name')
assert.equal(page.data.draft.cost, 125)
page.data.hybrid = true
page.data.activeAxis = 'cross'
page.onSelectString({ detail: { ...manual, name: 'Cross only' } })
assert.equal(page.data.lines.main.name, 'Legacy name')
assert.equal(page.data.lines.cross.name, 'Cross only')
page.toggleHybrid()
assert.equal(page.data.hybrid, true, 'cancelling replacement must preserve hybrid')
page.data.initialized = true
page.loadRoute()
assert.equal(page.data.draft.storeName, 'Keep this')
page.data.racketId = 1
page.data.saving = true
;(async () => {
 page.data.saving = false
 page.data.draft.stringDate = '2026-10-27'; page.data.draft.stringTime = '19'; page.data.stringMinute = '30'; page.data.hourIndex = 19
 page.data.latestConfig = { stringName: 'Previous', lines: { main: { ...manual, diameterMm: 1.25 }, cross: { ...manual, name: 'Cross', diameterMm: 1.30 } }, storeName: 'Previous shop', cost: 0, verticalTension: 52, horizontalTension: 50 }
 await page.applyLatestConfig()
 assert.equal(page.data.lines.main.diameterMm, 1.25)
 assert.equal(page.data.lines.cross.diameterMm, 1.30)
 assert.equal(page.data.hybrid, true)
 assert.equal(page.data.draft.storeName, 'Keep this', 'reusing configuration must not copy location')
 assert.equal(page.data.draft.cost, 0)
 assert.equal(page.data.costText, '0')
 assert.equal(page.data.draft.verticalTension, 52)
 assert.equal(page.data.draft.horizontalTension, 50)
 assert.equal(page.data.draft.stringDate, '2026-10-27')
 assert.equal(page.data.draft.stringTime, '19')
 assert.equal(page.data.stringMinute, '30')
 assert.equal(page.data.hourIndex, 19)
 assert.equal(page.data.applyingLatest, false)
 assert.equal(config.data.draft.storeName, '', 'new record starts empty')
 assert.equal(config.data.draft.storeLocation, null)
 await page.chooseStore(); assert.equal(page.data.draft.storeName, 'Keep this', 'cancel preserves original')
 mapResult = { status: 'selected', court: { courtName: '地图店铺', courtLocation: location } }
 await page.chooseStore(); assert.equal(page.data.draft.storeLocation.address, '门店地址')
 page.data.choosingLocation = true; await page.submitStringing(); assert.equal(requests, 0)
 page.data.choosingLocation = false
 page.data.recentStores = [{ storeName: '最近店铺', storeLocation: location }]
 page.chooseRecentStore({currentTarget:{dataset:{index:0}}}); assert.equal(page.data.draft.storeName, '最近店铺')
 page.clearStore(); assert.equal(page.data.draft.storeName, ''); assert.equal(page.data.draft.storeLocation, null)
 page.data.saving = true

 await page.submitStringing()
 assert.equal(requests, 0, 'in-flight submit must be ignored')
 page.data.saving = false
 await page.submitStringing()
 assert.equal(requests, 1)
 assert.equal(page.data.saving, false, 'failure must allow retry')
 assert.equal(page.data.lines.cross.name, 'Cross', 'failure must retain draft')
 console.log('Stringing selection behavior checks passed')
})().catch(error => { console.error(error); process.exitCode = 1 })
