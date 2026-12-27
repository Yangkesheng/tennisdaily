const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function evaluate(file, imports, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../miniprogram', file), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  })
  const context = { exports: {}, require: (name) => imports[name], ...globals }
  vm.runInNewContext(outputText, context)
  return context.exports
}

let stats = [
  { brandId: 1, brand: 'Wilson', series: [{ seriesId: 11, series: 'Blade' }] },
  { brandId: 2, brand: 'HEAD', series: [{ seriesId: 21, series: 'Speed' }, { seriesId: 22, series: 'Boom' }] },
  { brandId: 3, brand: 'Prince', series: [] },
]
const requests = []
const toasts = []
const routes = []
const auth = { ensureLogin: async () => {}, getAdminPermissionsFromApi: async () => ({ isAdmin: true }) }
const service = evaluate('services/racket-api-service.ts', {
  './auth-service': auth,
  './request': {
    request({ url }) {
      if (url.endsWith('/stats')) return Promise.resolve(stats)
      return new Promise((resolve, reject) => requests.push({ url, resolve, reject }))
    },
  },
})
let config
evaluate('pages/racket-library/racket-library.ts', {
  '../../services/auth-service': auth,
  '../../services/racket-api-service': service,
}, {
  Component(value) { config = value },
  wx: { showToast: (options) => toasts.push(options.title), navigateTo: ({ url }) => routes.push(url) },
})
const makePage = () => ({ ...config.methods, data: { ...config.data }, setData(patch) { Object.assign(this.data, patch) } })
const tick = () => new Promise((resolve) => setImmediate(resolve))
const event = (index) => ({ currentTarget: { dataset: { index } } })
const items = (id) => [{ brand: 'Test', items: [{ id, model: 'Test ' + id }] }]

async function run() {
  const page = makePage()
  config.lifetimes.attached.call(page)
  config.pageLifetimes.show.call(page)
  await tick()
  assert.equal(requests[0].url, '/api/racket-library?brandId=1&seriesId=11')
  requests[0].resolve(items(1))
  await tick()

  page.openFilters()
  page.selectBrand(event(1))
  assert.equal(page.data.activeSeries.id, 21)
  page.selectSeries(event(1))
  assert.equal(page.data.showFilters, true)
  page.closeFilters()
  await tick()
  assert.equal(page.data.showFilters, false)
  assert.equal(requests[2].url, '/api/racket-library?brandId=2&seriesId=22')
  requests[2].resolve(items(2))
  await tick()
  requests[1].resolve(items(3))
  await tick()
  assert.equal(page.data.visibleItems[0].id, 2, 'a slower first series must not replace the last selection')

  page.openFilters()
  page.selectBrand(event(1))
  assert.equal(page.data.activeBrand.id, 2)
  assert.equal(page.data.activeSeries.id, 22)
  assert.equal(requests.length, 3, 'tapping the selected brand keeps its series')
  page.clearSeries()
  page.selectSeries(event(1))
  await tick()
  assert.equal(requests[3].url, '/api/racket-library?brandId=2')
  assert.equal(page.data.loadingItems, false, 'cached selection ends loading immediately')
  requests[3].reject(new Error('stale request'))
  await tick()
  assert.equal(page.data.visibleItems[0].id, 2)
  assert.deepEqual(toasts, [])

  page.goAdminEdit()
  assert.equal(routes[0], '/pages/admin-racket-edit/admin-racket-edit?brandId=2&seriesId=22')
  stats[1].series.reverse()
  stats.reverse()
  config.pageLifetimes.show.call(page)
  await tick()
  assert.equal(requests[4].url, '/api/racket-library?brandId=2&seriesId=22')
  requests[4].resolve(items(4))
  await tick()
  page.selectRacket(event(0))
  assert.match(routes[1], /racket-edit\?libraryId=4&brand=Test&model=Test%204/)
  config.pageLifetimes.show.call(page)
  await tick()
  assert.equal(requests.length, 5, 'returning from add racket keeps the list')

  // 清空系列或重复点选品牌都不能切换到跨品牌列表。
  page.openFilters()
  page.clearSeries()
  page.clearSeries()
  page.selectBrand(event(1))
  assert.equal(page.data.showFilters, true)
  page.closeFilters()
  await tick()
  assert.equal(requests.length, 6)
  assert.equal(requests[5].url, '/api/racket-library?brandId=2')
  requests[5].resolve([...items(5), ...items(6)])
  await tick()
  page.openFilters()
  assert.equal(page.data.activeBrand.id, 2)
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.visibleItems.length, 2)
  page.goAdminEdit()
  assert.equal(routes[2], '/pages/admin-racket-edit/admin-racket-edit?brandId=2')
  config.pageLifetimes.show.call(page)
  await tick()
  assert.equal(requests[6].url, '/api/racket-library?brandId=2', 'refresh preserves all series within the brand')
  requests[6].resolve(items(7))
  await tick()

  // 没有系列的品牌仍可单独查询。
  page.openFilters()
  page.selectBrand(event(0))
  page.clearSeries()
  await tick()
  assert.equal(page.data.activeBrand.id, 3)
  assert.equal(page.data.activeSeries, null)
  assert.equal(requests[7].url, '/api/racket-library?brandId=3')
  requests[7].resolve([])
  await tick()
  assert.equal(page.data.visibleItems.length, 0)

  // 原品牌消失时选择新的第一组。品牌全部消失时，忽略在途响应。
  stats = stats.slice(1)
  config.pageLifetimes.show.call(page)
  await tick()
  assert.equal(requests[8].url, '/api/racket-library?brandId=2&seriesId=22')
  stats = []
  config.pageLifetimes.show.call(page)
  await tick()
  requests[8].resolve(items(8))
  await tick()
  assert.equal(page.data.activeBrand, null)
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.loadingItems, false)
  assert.equal(page.data.visibleItems.length, 0)
  assert.equal(requests.length, 9)

  const empty = makePage()
  config.lifetimes.attached.call(empty)
  await tick()
  empty.openFilters()
  empty.clearSeries()
  empty.closeFilters()
  assert.equal(empty.data.activeBrand, null)
  assert.equal(empty.data.visibleItems.length, 0)
  assert.equal(requests.length, 9, 'no unfiltered request when stats are empty')
  empty.goAdminEdit()
  assert.equal(routes[3], '/pages/admin-racket-edit/admin-racket-edit')
  stats = [{ brandId: 4, brand: 'YONEX', series: [{ seriesId: 41, series: 'VCORE' }] }]
  config.pageLifetimes.show.call(empty)
  await tick()
  assert.equal(requests[9].url, '/api/racket-library?brandId=4&seriesId=41')
  requests[9].resolve(items(9))
  await tick()
  assert.equal(empty.data.visibleItems[0].id, 9)
  assert.ok(requests.every(({ url }) => /\?brandId=[1-9]\d*(&|$)/.test(url)))
  assert.deepEqual(toasts, [])
  console.log('Racket library filter behavior checks passed')
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
