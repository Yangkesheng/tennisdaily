import type { RacketLibraryItem, RacketLibraryStatsBrand, RacketSeries } from '../../models/racket'
import { getAdminPermissionsFromApi } from '../../services/auth-service'
import { getRacketLibraryStatsFromApi, listRacketLibraryItemsFromApi } from '../../services/racket-api-service'

interface RacketLibraryData {
  brands: RacketLibraryStatsBrand[]
  activeBrand: RacketLibraryStatsBrand | null
  activeSeries: RacketSeries | null
  visibleItems: RacketLibraryItem[]
  loadingBrands: boolean
  loadingItems: boolean
  requestId: number
  showFilters: boolean
  isAdmin: boolean
}

const encode = (value: string | number) => {
  return encodeURIComponent(`${value}`)
}

const itemCache: Record<string, RacketLibraryItem[]> = {}
let skipRefreshOnReturn = false

Component({
  data: {
    brands: [],
    activeBrand: null,
    activeSeries: null,
    visibleItems: [],
    loadingBrands: false,
    loadingItems: false,
    requestId: 0,
    showFilters: false,
    isAdmin: false,
  } as RacketLibraryData,
  lifetimes: {
    attached() {
      this.loadLibrary()
      this.loadAdminStatus()
    },
  },
  pageLifetimes: {
    show() {
      // 从“新增球拍”页返回时，球拍库数据没有变化，不重新请求刷新，
      // 避免系列展示因刷新被清空。
      if (skipRefreshOnReturn) {
        skipRefreshOnReturn = false
        return
      }

      // 管理员也可能刚为原本为空的球拍库添加了第一个品牌。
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
      const { activeBrand: brand, activeSeries: series } = this.data
      const params = [
        brand ? `brandId=${brand.id}` : '',
        series ? `seriesId=${series.id}` : '',
      ]
        .filter(Boolean)
        .join('&')

      this.closeFilters()
      wx.navigateTo({
        url: `/pages/admin-racket-edit/admin-racket-edit${params ? `?${params}` : ''}`,
      })
    },
    async loadLibrary(refresh = false) {
      if (this.data.loadingBrands) {
        return
      }

      this.setData({
        loadingBrands: true,
      })

      try {
        const brands = (await getRacketLibraryStatsFromApi()).filter((item) => item.id > 0)
        // 刷新时按 ID 保留当前品牌和系列选择。原品牌已下架时，回到首品牌的首系列。
        const { activeBrand, activeSeries } = this.data
        const retainedBrand = refresh && activeBrand ? brands.find((item) => item.id === activeBrand.id) : undefined
        const brand = retainedBrand || brands[0]
        const series = retainedBrand
          ? retainedBrand.series.find((item) => item.id === activeSeries?.id)
          : brand?.series[0]
        this.setData({ brands, activeBrand: brand || null, activeSeries: series || null })
      } catch (error) {
        if (!refresh) {
          wx.showToast({
            title: error instanceof Error ? error.message : '球拍品牌加载失败',
            icon: 'none',
          })
          return
        }
      } finally {
        this.setData({
          loadingBrands: false,
        })
      }

      for (const key of Object.keys(itemCache)) delete itemCache[key]
      this.loadItems()
    },
    async loadItems() {
      // 命中缓存或品牌列表变空时，也要使在途请求失效。
      const requestId = this.data.requestId + 1
      const brandId = this.data.activeBrand?.id
      if (!brandId) {
        this.setData({ requestId, loadingItems: false, visibleItems: [] })
        return
      }

      const seriesId = this.data.activeSeries?.id || 0
      const cacheKey = `${brandId}-${seriesId}`
      const cachedItems = itemCache[cacheKey]
      this.setData({
        requestId,
        loadingItems: !cachedItems,
        visibleItems: cachedItems || [],
      })
      if (cachedItems) return

      try {
        const items = await listRacketLibraryItemsFromApi(brandId, seriesId || undefined)
        if (this.data.requestId !== requestId) return
        itemCache[cacheKey] = items
        this.setData({ visibleItems: items })
      } catch (error) {
        if (this.data.requestId !== requestId) return
        wx.showToast({
          title: error instanceof Error ? error.message : '球拍库加载失败',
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
      this.loadItems()
    },
    selectBrand(event: WechatMiniprogram.TouchEvent) {
      const brand = this.data.brands[Number(event.currentTarget.dataset.index)]
      if (!brand || brand.id === this.data.activeBrand?.id) return
      this.setData({ activeBrand: brand, activeSeries: brand.series[0] || null })
      this.loadItems()
    },
    selectSeries(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const series = this.data.activeBrand?.series[index]
      if (!series || series.id === this.data.activeSeries?.id) return
      this.setData({ activeSeries: series })
      this.loadItems()
    },
    selectRacket(event: WechatMiniprogram.TouchEvent) {
      const index = Number(event.currentTarget.dataset.index)
      const item = this.data.visibleItems[index]

      if (!item) {
        return
      }

      skipRefreshOnReturn = true
      wx.navigateTo({
        url:
          `/pages/racket-edit/racket-edit?libraryId=${item.id}` +
          `&brand=${encode(item.brand)}` +
          `&model=${encode(item.model)}` +
          `&imageUrl=${encode(item.imageUrl)}` +
          `&weight=${item.weight}` +
          `&headSize=${item.headSize}`,
        fail: () => {
          skipRefreshOnReturn = false
        },
      })
    },
    onShareAppMessage() {
      return {
        title: '网球拍图鉴',
        path: '/pages/racket-library/racket-library',
      }
    },
    onShareTimeline() {
      return {
        title: '网球拍图鉴',
      }
    },
  },
})
