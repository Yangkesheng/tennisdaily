import type { ShoeBrand, ShoeLibraryItem, ShoeSeries } from '../../models/shoe'
import { getAdminPermissionsFromApi } from '../../services/auth-service'
import { getShoeLibraryStatsFromApi, listShoeLibraryItemsFromApi, listShoeSeriesFromApi, mapShoeBrands } from '../../services/shoe-api-service'

interface ShoeLibraryItemView extends ShoeLibraryItem {}

interface ShoeLibraryData {
  brands: ShoeBrand[]
  series: ShoeSeries[]
  activeBrand: ShoeBrand | null
  activeSeries: ShoeSeries | null
  genderOptions: { value: number; label: string }[]
  genderLabels: string[]
  activeGenderIndex: number
  activeGender: number
  visibleItems: ShoeLibraryItemView[]
  loadingBrands: boolean
  loadingItems: boolean
  requestId: number
  showFilters: boolean
  isAdmin: boolean
}

const genderOptions = [
  { value: 1, label: '男款' },
  { value: 2, label: '女款' },
]
const genderLabels = genderOptions.map((item) => item.label)
const GENDER_STORAGE_KEY = 'shoeLibraryGender'

const encode = (value: string | number) => {
  return encodeURIComponent(`${value}`)
}

const createItemView = (item: ShoeLibraryItem): ShoeLibraryItemView => {
  return {
    ...item,
  }
}

const buildSeries = (rawSeries: ShoeSeries[], brands: ShoeBrand[], brandId: number): ShoeSeries[] => {
  const brandStats = brands.find((item) => item.id === brandId)
  const seriesCounts = new Map<string, number>()
  for (const [genderKey, statsSeries] of Object.entries(brandStats?.series || {})) {
    for (const statsItem of statsSeries) {
      seriesCounts.set(`${genderKey}-${statsItem.seriesId}`, statsItem.count)
    }
  }
  return rawSeries
    .map((item) => ({ ...item, count: seriesCounts.get(`${item.gender}-${item.id}`) || 0 }))
    .sort((a, b) => b.count - a.count)
}

const seriesCache: Record<string, ShoeSeries[]> = {}
const itemCache: Record<string, ShoeLibraryItemView[]> = {}
let skipRefreshOnReturn = false

Component({
  data: {
    brands: [],
    series: [],
    activeBrand: null,
    activeSeries: null,
    genderOptions,
    genderLabels,
    activeGenderIndex: 0,
    activeGender: 1,
    visibleItems: [],
    loadingBrands: false,
    loadingItems: false,
    requestId: 0,
    showFilters: false,
    isAdmin: false,
  } as ShoeLibraryData,
  lifetimes: {
    attached() {
      const cachedGender = Number(wx.getStorageSync(GENDER_STORAGE_KEY)) || 0
      const cachedGenderIndex = genderOptions.findIndex((item) => item.value === cachedGender)
      if (cachedGenderIndex >= 0) {
        this.setData({
          activeGender: cachedGender,
          activeGenderIndex: cachedGenderIndex,
        })
      }
      this.loadLibrary()
      this.loadAdminStatus()
    },
  },
  pageLifetimes: {
    show() {
      // 从“新增球鞋”页返回时，球鞋库数据没有变化，不重新请求刷新，
      // 避免页面被刷新。
      if (skipRefreshOnReturn) {
        skipRefreshOnReturn = false
        return
      }

      // 管理员也可能刚为原本为空的球鞋库添加了第一个品牌。
      this.loadLibrary(true)
    },
  },
  methods: {
    async loadAdminStatus() {
      try {
        const permissions = await getAdminPermissionsFromApi()
        this.setData({
          isAdmin: permissions.isAdmin,
        })
      } catch (error) {
        this.setData({
          isAdmin: false,
        })
      }
    },
    goAdminEdit() {
      const { activeBrand: brand, activeSeries: series, activeGender } = this.data
      const params = [
        brand ? `brandId=${brand.id}` : '',
        brand ? `brand=${encode(brand.name)}` : '',
        series ? `seriesId=${series.id}` : '',
        series ? `series=${encode(series.name)}` : '',
        `gender=${activeGender}`,
      ]
        .filter(Boolean)
        .join('&')

      this.closeFilters()
      wx.navigateTo({
        url: `/pages/admin-shoe-edit/admin-shoe-edit${params ? `?${params}` : ''}`,
      })
    },
    async loadLibrary(refresh = false) {
      if (this.data.loadingBrands) {
        return
      }

      this.setData({
        loadingBrands: true,
      })

      let retainsSelection = false
      try {
        const stats = await getShoeLibraryStatsFromApi()
        const brands = mapShoeBrands(stats).filter((item) => item.id > 0)
        // 刷新时按 ID 保留当前品牌和系列选择。原品牌已下架时，回到首品牌的首系列。
        const currentBrand = this.data.activeBrand
        const retainedBrand = refresh && currentBrand ? brands.find((item) => item.id === currentBrand.id) : undefined
        const brand = retainedBrand || brands[0] || null
        retainsSelection = !!retainedBrand
        this.setData({
          brands,
          activeBrand: brand,
          activeSeries: retainsSelection ? this.data.activeSeries : null,
        })
      } catch (error) {
        if (!refresh) {
          wx.showToast({
            title: error instanceof Error ? error.message : '球鞋品牌加载失败',
            icon: 'none',
          })
          return
        }
        // 刷新品牌列表失败不阻塞，当前品牌条目仍继续刷新。
        retainsSelection = !!this.data.activeBrand
      } finally {
        this.setData({
          loadingBrands: false,
        })
      }

      if (refresh) {
        for (const key of Object.keys(seriesCache)) delete seriesCache[key]
        for (const key of Object.keys(itemCache)) delete itemCache[key]
      }
      this.loadItems(retainsSelection ? 'keep' : 'first')
    },
    async loadItems(mode: 'first' | 'keep' = 'first') {
      const requestId = this.data.requestId + 1
      const brand = this.data.activeBrand
      const gender = this.data.activeGender
      const previousSeries = this.data.activeSeries
      if (!brand) {
        this.setData({ requestId, loadingItems: false, series: [], activeSeries: null, visibleItems: [] })
        return
      }

      this.setData({ requestId, loadingItems: true, visibleItems: [] })
      try {
        const seriesCacheKey = `${brand.id}-${gender}`
        let rawSeries = seriesCache[seriesCacheKey]
        if (!rawSeries) {
          rawSeries = await listShoeSeriesFromApi(brand.id, gender || undefined)
          seriesCache[seriesCacheKey] = rawSeries
          if (this.data.requestId !== requestId) return
        }

        const series = buildSeries(rawSeries, this.data.brands, brand.id)
        const activeSeries =
          mode === 'keep'
            ? (previousSeries ? series.find((item) => item.id === previousSeries.id) || null : null)
            : (series[0] || null)
        const seriesId = activeSeries?.id || 0
        const cacheKey = `${brand.id}-${gender}-${seriesId}`
        const cachedItems = itemCache[cacheKey]
        if (cachedItems) {
          this.setData({ series, activeSeries, loadingItems: false, visibleItems: cachedItems })
          return
        }

        this.setData({ series, activeSeries })
        const items = await listShoeLibraryItemsFromApi(brand.id, seriesId || undefined, gender || undefined)
        if (this.data.requestId !== requestId) return
        itemCache[cacheKey] = items.map(createItemView)
        this.setData({ visibleItems: itemCache[cacheKey] })
      } catch (error) {
        if (this.data.requestId !== requestId) return
        wx.showToast({
          title: error instanceof Error ? error.message : '球鞋库加载失败',
          icon: 'none',
        })
      } finally {
        if (this.data.requestId === requestId) {
          this.setData({
            loadingItems: false,
          })
        }
      }
    },
    openFilters() {
      this.setData({ showFilters: true })
    },
    closeFilters() {
      this.setData({ showFilters: false })
    },
    noop() {},
    clearSeries() {
      if (!this.data.activeSeries) return
      this.setData({ activeSeries: null })
      this.loadItems('keep')
    },
    selectBrand(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const brand = this.data.brands[index]
      if (!brand || brand.id === this.data.activeBrand?.id) return
      this.setData({ activeBrand: brand, activeSeries: null, series: [], visibleItems: [] })
      this.loadItems('first')
    },
    selectSeries(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const series = this.data.series[index]
      if (!series || series.id === this.data.activeSeries?.id) return
      this.setData({ activeSeries: series })
      this.loadItems('keep')
    },
    selectGender(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const gender = genderOptions[index]?.value
      const brand = this.data.activeBrand
      if (gender === undefined || gender === this.data.activeGender || !brand) return
      this.setData({
        activeGenderIndex: index,
        activeGender: gender,
        activeSeries: null,
        series: [],
        visibleItems: [],
      })
      wx.setStorageSync(GENDER_STORAGE_KEY, gender)
      this.loadItems('first')
    },
    selectShoe(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const item = this.data.visibleItems[index]

      if (!item) {
        return
      }

      skipRefreshOnReturn = true
      wx.navigateTo({
        url:
          `/pages/shoe-edit/shoe-edit?libraryId=${item.id}` +
          `&brand=${encode(item.brand)}` +
          `&model=${encode(item.model)}` +
          `&colorway=${encode(item.colorway)}` +
          `&imageUrl=${encode(item.imageUrl)}`,
        fail: () => {
          skipRefreshOnReturn = false
        },
      })
    },
    onShareAppMessage() {
      return {
        title: '网球鞋图鉴',
        path: '/pages/shoe-library/shoe-library',
      }
    },
    onShareTimeline() {
      return {
        title: '网球鞋图鉴',
      }
    },
  },
})
