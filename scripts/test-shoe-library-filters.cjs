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

const seriesCatalog = [
  { id: 11, brandId: 1, gender: 1, name: 'Air Zoom' },
  { id: 12, brandId: 1, gender: 2, name: 'Air Max' },
  { id: 21, brandId: 2, gender: 1, name: 'Barricade' },
  { id: 22, brandId: 2, gender: 1, name: 'Ubersonic' },
  { id: 23, brandId: 2, gender: 2, name: 'Avacourt' },
]
let stats = [
  {
    brandId: 1,
    brand: 'Nike',
    count: 2,
    series: {
      '1': [{ seriesId: 11, series: 'Air Zoom', count: 2 }],
      '2': [{ seriesId: 12, series: 'Air Max', count: 1 }],
    },
  },
  {
    brandId: 2,
    brand: 'Adidas',
    count: 4,
    series: {
      '1': [{ seriesId: 21, series: 'Barricade', count: 3 }, { seriesId: 22, series: 'Ubersonic', count: 1 }],
      '2': [{ seriesId: 23, series: 'Avacourt', count: 2 }],
    },
  },
  { brandId: 3, brand: 'Asics', count: 0, series: {} },
]

const requests = []
const seriesRequests = []
const toasts = []
const routes = []
const storage = {}
const auth = { ensureLogin: async () => {}, getAdminPermissionsFromApi: async () => ({ isAdmin: true }) }

function request({ url }) {
  if (url === '/api/shoe-library/stats') return Promise.resolve(stats)
  if (url.startsWith('/api/shoe-series')) {
    seriesRequests.push(url)
    const query = new URLSearchParams(url.split('?')[1] || '')
    const brandId = Number(query.get('brandId'))
    const gender = Number(query.get('gender'))
    return Promise.resolve(
      seriesCatalog
        .filter((item) => item.brandId === brandId && (!gender || item.gender === gender))
        .reverse(),
    )
  }
  return new Promise((resolve, reject) => requests.push({ url, resolve, reject }))
}

const service = evaluate('services/shoe-api-service.ts', {
  './auth-service': auth,
  './request': { request },
})

let config
evaluate(
  'pages/shoe-library/shoe-library.ts',
  {
    '../../services/auth-service': auth,
    '../../services/shoe-api-service': service,
  },
  {
    Component(value) { config = value },
    wx: {
      showToast: (options) => toasts.push(options.title),
      navigateTo: ({ url }) => routes.push(url),
      getStorageSync: (key) => storage[key] || '',
      setStorageSync: (key, value) => { storage[key] = value },
    },
  },
)

const makePage = () => ({ ...config.methods, data: { ...config.data }, setData(patch) { Object.assign(this.data, patch) } })
const tick = () => new Promise((resolve) => setImmediate(resolve))
const flush = async () => { for (let i = 0; i < 8; i++) await tick() }
const event = (index) => ({ currentTarget: { dataset: { index } } })
const items = (ids) => [
  {
    brandId: 1,
    brand: 'Test',
    items: ids.map((id) => ({ id, brand: 'Test', model: `Test ${id}`, colorway: 'Black', series: 'Series', imageUrl: '' })),
  },
]

function checkStaticFiles() {
  const dir = path.join(__dirname, '../miniprogram/pages/shoe-library')
  const wxml = fs.readFileSync(path.join(dir, 'shoe-library.wxml'), 'utf8')
  const wxss = fs.readFileSync(path.join(dir, 'shoe-library.wxss'), 'utf8')
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'shoe-library.json'), 'utf8'))

  assert.match(wxml, /class="library-screen"/, 'page root must be a flex screen')
  assert.match(wxml, /scroll-y="\{\{!showFilters\}\}"/, 'main list scroll must stop while filters are open')
  assert.match(wxml, /class="filter-layer \{\{showFilters \? 'is-open' : ''\}\}"/)
  assert.match(wxml, /class="filter-mask" catchtap="closeFilters" catchtouchmove="noop"/)
  assert.match(wxml, /class="filter-drawer"/)
  assert.match(wxml, /<text class="filter-title">筛选<\/text>/)
  assert.ok(
    wxml.includes("{{genderLabels[activeGenderIndex]}} · {{activeBrand.name}} · {{activeSeries ? activeSeries.name : '全部系列'}}"),
    'filter summary must show gender, brand and series',
  )
  assert.ok(
    wxml.includes("'筛选，已选' + genderLabels[activeGenderIndex] + '，' + activeBrand.name + (activeSeries ? '，' + activeSeries.name : '')"),
    'nav filter aria-label must read gender, brand and series',
  )
  assert.match(wxml, /class="filter-close"[^>]*bindtap="closeFilters"/)
  assert.ok(!wxml.includes('slot="right"'), 'legacy right-side gender picker must be removed')
  assert.ok(!wxml.includes('onGenderChange'), 'gender interaction must move into the drawer')

  const genderStart = wxml.indexOf('<text class="filter-label">性别</text>')
  const brandStart = wxml.indexOf('<text class="filter-label">品牌</text>')
  const seriesStart = wxml.indexOf('<text class="filter-label">系列</text>')
  assert.ok(genderStart > 0 && brandStart > genderStart && seriesStart > brandStart)
  const genderBlock = wxml.slice(genderStart, brandStart)
  assert.match(genderBlock, /wx:for="\{\{genderOptions\}\}"/)
  assert.match(genderBlock, /bindtap="selectGender"/)
  const brandBlock = wxml.slice(brandStart, seriesStart)
  assert.match(brandBlock, /wx:for="\{\{brands\}\}"/)
  assert.match(brandBlock, /bindtap="selectBrand"/)
  assert.ok(!brandBlock.includes('全部'), 'brand group must not contain 全部')
  assert.ok(!/bindtap="clearBrand"/.test(wxml), 'brand must be required with no clear action')
  const seriesBlock = wxml.slice(seriesStart, wxml.indexOf('<view wx:if="{{isAdmin}}"'))
  assert.match(seriesBlock, /bindtap="clearSeries"[^>]*>全部</)
  assert.match(seriesBlock, /wx:for="\{\{series\}\}"/)
  assert.match(seriesBlock, /bindtap="selectSeries"/)

  assert.match(wxml, /<button class="filter-clear"[^>]*disabled="\{\{!activeSeries\}\}"[^>]*bindtap="clearSeries">清空系列<\/button>/)
  assert.match(wxml, /<button class="filter-done"[^>]*bindtap="closeFilters">完成<\/button>/)
  const adminIndex = wxml.indexOf('bindtap="goAdminEdit"')
  const actionsIndex = wxml.indexOf('class="filter-actions"')
  assert.ok(adminIndex > seriesStart && adminIndex < actionsIndex, 'admin entry stays at the bottom of drawer content')
  assert.match(wxml, /wx:if="\{\{isAdmin\}\}" class="admin-option"[^>]*bindtap="goAdminEdit">＋ 新增鞋款/)

  assert.equal(json.disableScroll, true, 'page json must disable native scroll')
  assert.match(wxss, /\.library-screen\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*height:\s*100vh;/)
  assert.match(wxss, /\.library-page\s*\{[^}]*min-height:\s*0;/)
  assert.match(wxss, /min-height:\s*44px;/)
  assert.match(wxss, /env\(safe-area-inset-bottom\)/)
  assert.match(wxss, /\.filter-layer\s*\{[\s\S]*?pointer-events:\s*none;/)
}

async function run() {
  checkStaticFiles()

  const page = makePage()
  config.lifetimes.attached.call(page)
  config.pageLifetimes.show.call(page)
  await flush()

  // 默认首品牌、首系列（按数量排序），且只按当前性别请求系列。
  assert.equal(page.data.activeBrand.id, 1, 'defaults to first brand')
  assert.equal(page.data.activeBrand.name, 'Nike')
  assert.equal(page.data.activeSeries.id, 11, 'defaults to first series')
  assert.equal(page.data.series.length, 1)
  assert.equal(page.data.activeGender, 1)
  assert.equal(page.data.activeGenderIndex, 0)
  assert.deepEqual(seriesRequests, ['/api/shoe-series?brandId=1&gender=1'])
  assert.equal(requests[0].url, '/api/shoe-library?brandId=1&seriesId=11&gender=1')
  requests[0].resolve(items([1]))
  await flush()
  assert.equal(page.data.visibleItems[0].id, 1)

  // 抽屉打开、选中品牌保持系列、完成后收起，重开回显当前条件。
  page.openFilters()
  assert.equal(page.data.showFilters, true)
  page.selectBrand(event(0))
  assert.equal(page.data.activeBrand.id, 1)
  assert.equal(page.data.activeSeries.id, 11)
  assert.equal(requests.length, 1, 'tapping selected brand keeps current series')
  page.closeFilters()
  assert.equal(page.data.showFilters, false)
  page.openFilters()
  assert.equal(page.data.showFilters, true)
  assert.equal(page.data.activeBrand.id, 1, 'reopening keeps brand')
  assert.equal(page.data.activeSeries.id, 11, 'reopening keeps series')
  assert.equal(page.data.activeGender, 1, 'reopening keeps gender')

  // 切品牌重置系列并回到新品牌首系列。
  page.selectBrand(event(1))
  assert.equal(page.data.activeBrand.id, 2)
  assert.equal(page.data.activeSeries, null, 'switching brand resets series')
  assert.equal(page.data.series.length, 0)
  await flush()
  assert.equal(seriesRequests[1], '/api/shoe-series?brandId=2&gender=1')
  assert.equal(requests[1].url, '/api/shoe-library?brandId=2&seriesId=21&gender=1')
  assert.equal(page.data.activeSeries.id, 21, 'defaults to the first series of the new brand')
  assert.equal(page.data.series.length, 2)
  assert.equal(page.data.series[0].id, 21, 'series are ordered by count')

  // 较慢的旧系列请求不能覆盖最后选择。
  page.selectSeries(event(1))
  assert.equal(page.data.activeSeries.id, 22)
  await flush()
  assert.equal(requests[2].url, '/api/shoe-library?brandId=2&seriesId=22&gender=1')
  requests[2].resolve(items([2]))
  await flush()
  requests[1].resolve(items([3]))
  await flush()
  assert.equal(page.data.visibleItems[0].id, 2, 'a slower earlier series must not replace the last selection')

  // 清空系列保留品牌，回到品牌全部系列；重复清空或再点当前品牌不重复请求。
  page.clearSeries()
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.activeBrand.id, 2)
  await flush()
  assert.equal(requests[3].url, '/api/shoe-library?brandId=2&gender=1')
  assert.equal(page.data.loadingItems, true)
  const requestCountAfterClear = requests.length
  page.clearSeries()
  page.selectBrand(event(1))
  assert.equal(page.data.showFilters, true)
  assert.equal(page.data.activeBrand.id, 2)
  assert.equal(page.data.activeSeries, null)
  assert.equal(requests.length, requestCountAfterClear, 'repeated clear or current brand must not refetch')
  requests[3].resolve(items([5, 6]))
  await flush()
  assert.equal(page.data.visibleItems.length, 2)

  // 命中缓存的选择立即结束加载，不发起新请求。
  page.selectSeries(event(1))
  assert.equal(page.data.activeSeries.id, 22)
  assert.equal(page.data.loadingItems, false, 'cached selection ends loading immediately')
  assert.equal(page.data.visibleItems[0].id, 2)
  assert.equal(requests.length, requestCountAfterClear)
  page.clearSeries()
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.loadingItems, false, 'cached clear ends loading immediately')
  assert.equal(page.data.visibleItems[0].id, 5)
  assert.equal(requests.length, requestCountAfterClear)

  // 性别切换会重置系列、按新性别重新拉取，并持久化到 storage。
  page.selectSeries(event(1))
  assert.equal(page.data.activeSeries.id, 22)
  page.selectGender(event(1))
  assert.equal(page.data.activeGender, 2)
  assert.equal(page.data.activeGenderIndex, 1)
  assert.equal(page.data.activeSeries, null, 'switching gender resets series')
  assert.equal(page.data.series.length, 0)
  assert.equal(storage.shoeLibraryGender, 2, 'gender is persisted')
  await flush()
  assert.equal(seriesRequests[2], '/api/shoe-series?brandId=2&gender=2')
  assert.equal(requests[4].url, '/api/shoe-library?brandId=2&seriesId=23&gender=2')
  assert.equal(page.data.activeSeries.id, 23)
  requests[4].resolve(items([4]))
  await flush()
  assert.equal(page.data.visibleItems[0].id, 4)

  // 没有系列的品牌：进入“全部系列”，清空系列不请求，底部按钮由 activeSeries 控制禁用。
  page.selectBrand(event(2))
  assert.equal(page.data.activeBrand.id, 3)
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.series.length, 0)
  await flush()
  assert.equal(seriesRequests[3], '/api/shoe-series?brandId=3&gender=2')
  assert.equal(requests[5].url, '/api/shoe-library?brandId=3&gender=2')
  const noSeriesRequestCount = requests.length
  page.clearSeries()
  assert.equal(requests.length, noSeriesRequestCount, 'no series means clearSeries is a no-op')
  requests[5].resolve(items([9]))
  await flush()
  assert.equal(page.data.activeBrand.id, 3)
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.series.length, 0)
  assert.equal(page.data.loadingItems, false)
  assert.equal(page.data.visibleItems[0].id, 9)

  // 管理员入口带上当前筛选并关闭抽屉。
  page.goAdminEdit()
  assert.equal(routes[0], '/pages/admin-shoe-edit/admin-shoe-edit?brandId=3&brand=Asics&gender=2')
  assert.equal(page.data.showFilters, false)

  // 从新增鞋款页返回时不刷新。
  page.openFilters()
  page.selectShoe(event(0))
  assert.equal(routes[1], '/pages/shoe-edit/shoe-edit?libraryId=9&brand=Test&model=Test%209&colorway=Black&imageUrl=')
  const beforeReturn = requests.length
  config.pageLifetimes.show.call(page)
  await flush()
  assert.equal(requests.length, beforeReturn, 'returning from add shoe keeps the list')

  // 刷新保留已选品牌和“全部系列”状态，并清理缓存重新请求。
  config.pageLifetimes.show.call(page)
  await flush()
  assert.equal(seriesRequests.at(-1), '/api/shoe-series?brandId=3&gender=2')
  assert.equal(requests[6].url, '/api/shoe-library?brandId=3&gender=2')
  assert.equal(page.data.activeBrand.id, 3)
  assert.equal(page.data.activeSeries, null, 'refresh preserves all series within the brand')
  requests[6].resolve(items([8]))
  await flush()
  assert.equal(page.data.visibleItems[0].id, 8)

  // 原品牌消失时回到新首品牌的首系列。
  stats = stats.filter((item) => item.brandId !== 3)
  config.pageLifetimes.show.call(page)
  await flush()
  assert.equal(seriesRequests.at(-1), '/api/shoe-series?brandId=1&gender=2')
  assert.equal(requests[7].url, '/api/shoe-library?brandId=1&seriesId=12&gender=2')
  assert.equal(page.data.activeBrand.id, 1)
  assert.equal(page.data.activeSeries.id, 12)
  requests[7].resolve(items([7]))
  await flush()
  assert.equal(page.data.visibleItems[0].id, 7)

  // 品牌全部消失时清空状态并忽略在途响应。
  const pendingBeforeEmpty = requests.length
  page.selectBrand(event(1))
  await flush()
  const pendingBrandRequest = requests[pendingBeforeEmpty]
  assert.equal(pendingBrandRequest.url, '/api/shoe-library?brandId=2&seriesId=23&gender=2')
  stats = []
  config.pageLifetimes.show.call(page)
  await flush()
  pendingBrandRequest.resolve(items([99]))
  await flush()
  assert.equal(page.data.activeBrand, null)
  assert.equal(page.data.activeSeries, null)
  assert.equal(page.data.series.length, 0)
  assert.equal(page.data.loadingItems, false)
  assert.equal(page.data.visibleItems.length, 0)

  // 空库首次打开不发起无品牌请求；管理员新增首品牌后返回可刷新出来。
  const empty = makePage()
  config.lifetimes.attached.call(empty)
  await flush()
  assert.equal(empty.data.activeBrand, null)
  assert.equal(empty.data.visibleItems.length, 0)
  const beforeEmptyRefresh = requests.length
  stats = [
    {
      brandId: 4,
      brand: 'YONEX',
      count: 1,
      series: { '2': [{ seriesId: 41, series: 'Eclipsion', count: 1 }] },
    },
  ]
  seriesCatalog.push({ id: 41, brandId: 4, gender: 2, name: 'Eclipsion' })
  config.pageLifetimes.show.call(empty)
  await flush()
  assert.equal(empty.data.activeBrand.id, 4)
  assert.equal(empty.data.activeSeries.id, 41)
  assert.equal(empty.data.activeSeries.name, 'Eclipsion')
  assert.equal(empty.data.activeGender, 2, 'stored gender survives a new page instance')
  assert.equal(empty.data.activeGenderIndex, 1)
  assert.equal(storage.shoeLibraryGender, 2)
  assert.equal(requests.length, beforeEmptyRefresh + 1)
  assert.equal(requests.at(-1).url, '/api/shoe-library?brandId=4&seriesId=41&gender=2')
  requests.at(-1).resolve(items([11]))
  await flush()
  assert.equal(empty.data.visibleItems[0].id, 11)

  assert.ok(requests.every(({ url }) => /\?brandId=[1-9]\d*/.test(url) && /gender=[12]/.test(url)))
  assert.ok(seriesRequests.every((url) => /^\/api\/shoe-series\?brandId=[1-9]\d*&gender=[12]$/.test(url)))
  assert.deepEqual(toasts, [])
  console.log('Shoe library filter behavior checks passed')
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
