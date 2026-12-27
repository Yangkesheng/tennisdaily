import { searchTennisStrings, getTennisStringBrands } from '../../services/string-library-api-service'
import { TennisString, TennisStringSelection } from '../../models/tennis-string'
interface PickerItem extends Omit<TennisString, 'variants'> { variants: Array<TennisString['variants'][number] & { diameterText: string }> }
const displayDiameter = (value: number | null) => value === null ? '线径未记录' : `${value.toFixed(2)} mm`
interface SelectionEvent { currentTarget: { dataset: { index: number; variant?: number } } }
Component({
 properties: {
  stringId: { type: Number, value: 0 },
  recentError: { type: String, value: '' },
  visible: { type: Boolean, value: false, observer(value: boolean) { if (value) { this.invalidate(); this.setData({ manualEntering: false, keyword: '', brandIndex: -1, brandsExpanded: true, scrollTop: 0, searchFocused: false, keyboardHeight: 0, items: [], page: 0, total: 0, error: '' }); this.load(false); this.loadBrands() } else this.invalidate() } },
  recent: { type: Array, value: [] as TennisStringSelection[], observer(value: TennisStringSelection[]) { this.setData({ recentChoices: value.map(item => ({ ...item, diameterText: displayDiameter(item.diameterMm) })) }) } },
 },
 data: { manualName: '', manualDiameter: '', manualEntering: false, brands: [] as string[], brandIndex: -1, brandsExpanded: true, keyword: '', items: [] as PickerItem[], recentChoices: [] as Array<TennisStringSelection & { diameterText: string }>, searchFocused: false, keyboardHeight: 0, scrollTop: 0, loading: false, error: '', page: 0, total: 0, requestId: 0, timer: 0 },
 lifetimes: { detached() { this.invalidate() } },
 methods: {
  invalidate() { clearTimeout(this.data.timer); this.setData({ requestId: this.data.requestId + 1, loading: false }) },
  close() { this.invalidate(); this.setData({ searchFocused: false, keyboardHeight: 0 }); wx.hideKeyboard(); this.triggerEvent('close') },
  swallow() {},
  onKeyboardHeight(event: WechatMiniprogram.CustomEvent<{ height: number }>) { this.setData({ keyboardHeight: Math.max(0, event.detail.height) }) },
  searchNow() { this.invalidate(); this.setData({ scrollTop: 0 }); this.load(false) },
  clearSearch() { this.invalidate(); this.setData({ keyword: '', items: [], page: 0, total: 0, scrollTop: 0 }); this.load(false) },
  onInput(event: WechatMiniprogram.Input) {
   this.invalidate()
   this.setData({ keyword: event.detail.value, scrollTop: 0, items: [], page: 0, total: 0, error: '' })
   const timer = setTimeout(() => this.load(false), 300)
   this.setData({ timer })
  },
  async load(more = false) {
   if (this.data.loading || (more && this.data.items.length >= this.data.total)) return
   const requestId = this.data.requestId + 1
   const page = more ? this.data.page + 1 : 1
   this.setData({ loading: true, error: '', requestId })
   try {
    const result = await searchTennisStrings(this.data.keyword.trim(), page, this.data.brandIndex >= 0 ? this.data.brands[this.data.brandIndex] : '', this.data.keyword.trim() ? 0 : this.properties.stringId)
    if (this.data.requestId !== requestId) return
    const items: PickerItem[] = result.items.map(item => ({ ...item, variants: item.variants.map(variant => ({ ...variant, diameterText: variant.diameterMm.toFixed(2) })) }))
    this.setData({ items: more ? this.data.items.concat(items) : items, page, total: result.total })
   } catch (error) {
    if (this.data.requestId === requestId) this.setData({ error: error instanceof Error ? error.message : '加载失败，请重试' })
   } finally {
    if (this.data.requestId === requestId) this.setData({ loading: false })
   }
  },
  async loadBrands() {
   try { const brands = await getTennisStringBrands(); this.setData({ brands }) } catch (_) { /* Search and manual selection remain available. */ }
  },
  clearBrand() {
   if (this.data.brandIndex < 0) return
   this.invalidate()
   this.setData({ brandIndex: -1, brandsExpanded: false, scrollTop: 0, items: [], page: 0, total: 0 })
   this.load(false)
  },
  toggleBrands() { this.setData({ brandsExpanded: !this.data.brandsExpanded }) },
  onBrand(event: WechatMiniprogram.TouchEvent) {
   const brandIndex = Number(event.currentTarget.dataset.index)
   if (!Number.isInteger(brandIndex) || brandIndex < 0 || brandIndex >= this.data.brands.length) return
   if (brandIndex === this.data.brandIndex) { this.setData({ brandsExpanded: false }); return }
   this.invalidate()
   this.setData({ brandIndex, brandsExpanded: false, scrollTop: 0, items: [], page: 0, total: 0 })
   this.load(false)
  },
  retryRecent() { this.triggerEvent('retryrecent') },
  retry() { this.load(this.data.page > 0) },
  more() { this.load(true) },
  select(event: SelectionEvent) {
   const item = this.data.items[Number(event.currentTarget.dataset.index)]
   if (!item) return
   const variant = item.variants.find(v => v.id === Number(event.currentTarget.dataset.variant))
   this.choose({ stringId: item.id, variantId: variant ? variant.id : null, name: item.brand + ' ' + item.model, diameterMm: variant ? variant.diameterMm : null })
  },
  selectRecent(event: SelectionEvent) {
   const item = this.properties.recent[Number(event.currentTarget.dataset.index)] as TennisStringSelection | undefined
   if (!item) return
   if (item.isSelectable === false) {
    wx.showModal({ title: '球线已下架', content: '是否仅使用历史名称作为手动记录？', success: result => {
     if (result.confirm) this.choose({ stringId: null, variantId: null, name: item.name, diameterMm: null, color: item.color })
    } })
    return
   }
   this.choose(item)
  },
  manual() {
   this.setData({ manualEntering: true, manualName: this.data.keyword.trim(), manualDiameter: '', searchFocused: false })
   wx.hideKeyboard()
  },
  cancelManual() { this.setData({ manualEntering: false, keyboardHeight: 0 }); wx.hideKeyboard() },
  onManualName(event: WechatMiniprogram.Input) { this.setData({ manualName: event.detail.value }) },
  onManualDiameter(event: WechatMiniprogram.Input) { this.setData({ manualDiameter: event.detail.value }) },
  confirmManual() {
   const name = this.data.manualName.trim()
   if (!name) { wx.showToast({ title: '请输入球线名称', icon: 'none' }); return }
   if (Array.from(name).length > 100) { wx.showToast({ title: '球线名称不能超过100字', icon: 'none' }); return }
   const value = this.data.manualDiameter.trim()
   const diameterMm = value ? Number(value) : null
   if (value && (!/^\d+(\.\d{1,2})?$/.test(value) || !Number.isFinite(diameterMm) || Number(diameterMm) < 0.5 || Number(diameterMm) > 2)) {
    wx.showToast({ title: '线径需为0.50至2.00 mm', icon: 'none' }); return
   }
   this.choose({ stringId: null, variantId: null, name, diameterMm })
  },
  choose(selection: TennisStringSelection) { this.invalidate(); this.setData({ searchFocused: false, keyboardHeight: 0 }); wx.hideKeyboard(); this.triggerEvent('select', selection) },
 },
})
