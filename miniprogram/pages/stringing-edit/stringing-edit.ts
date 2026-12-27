import { type CourtLocation, recentCourtShortcuts } from '../../models/court'
import { chooseCourtLocation, showCourtLocationFailure } from '../../services/location-service'
import { TennisStringSelection, StringingLines, sameStringChoice, toStringingChoice } from '../../models/tennis-string'
import { createStringingRecordFromApi, updateStringingRecordFromApi, getRacketDetailFromApi, getLatestStringingFromApi, getRecentStringingStoresFromApi, type StringingStore } from '../../services/racket-api-service'
import { getTodayText } from '../../services/session-service'

const hourOptions = Array.from({ length: 24 }, (_, index) => `${index}`)

const getCurrentHourText = () => {
  const now = new Date()
  return `${now.getHours()}`
}

interface StringingDraft {
  storeLocation: CourtLocation | null
  storeName: string
  verticalTension: number
  horizontalTension: number
  cost: number
  stringDate: string
  stringTime: string
}

const emptyChoice = (): TennisStringSelection => ({ stringId: null, variantId: null, name: '', diameterMm: null })
const manualLines = (name: string): StringingLines => ({ main: { ...emptyChoice(), name }, cross: { ...emptyChoice(), name } })
type LatestStringing = NonNullable<Awaited<ReturnType<typeof getLatestStringingFromApi>>>
interface StringingEditData {
  recentStores: StringingStore[]
  choosingLocation: boolean
  storesLoading: boolean
  storesError: boolean
  pageAlive: boolean
  latestConfig: LatestStringing | null
  latestLoading: boolean
  latestError: string
  applyingLatest: boolean
  mainGaugeText: string
  crossGaugeText: string
  pickerStringId: number
  stringMinute: string
  initialized: boolean
  loadingRecord: boolean
  loadError: string
  lines: StringingLines
  hybrid: boolean
  pickerVisible: boolean
  activeAxis: 'main' | 'cross'
  racketId: number
  recordId: number
  racketName: string
  pageTitle: string
  hourOptions: string[]
  hourIndex: number
  verticalTensionText: string
  horizontalTensionText: string
  costText: string
  draft: StringingDraft
  saving: boolean
  horizontalTensionEdited: boolean
}

interface InputEvent {
  detail: {
    value: string
  }
}

interface PickerChangeEvent {
  detail: {
    value: string
  }
}

Component({
  data: {
    recentStores: [], choosingLocation: false, storesLoading: false, storesError: false, pageAlive: true,
    mainGaugeText: '', crossGaugeText: '', pickerStringId: 0, stringMinute: '00', initialized: false, loadingRecord: false, loadError: '', lines: manualLines(''), hybrid: false,
    pickerVisible: false, activeAxis: 'main', latestConfig: null, latestLoading: false, latestError: '', applyingLatest: false,
    racketId: 0,
    recordId: 0,
    racketName: '',
    pageTitle: '穿线',
    verticalTensionText: '',
    horizontalTensionText: '',
    costText: '',
    draft: {
      storeName: '', storeLocation: null,
      verticalTension: 0,
      horizontalTension: 0,
      cost: 0,
      stringDate: getTodayText(),
      stringTime: getCurrentHourText(),
    },
    hourOptions,
    hourIndex: Number(getCurrentHourText()),
    saving: false,
    horizontalTensionEdited: false,
  } as StringingEditData,
  lifetimes: { detached() { this.setData({ pageAlive: false }) } },
  observers: {
    'lines.main.diameterMm, lines.cross.diameterMm'(main: number | null, cross: number | null) {
      this.setData({ mainGaugeText: main ? `${main.toFixed(2)} mm` : '', crossGaugeText: cross ? `${cross.toFixed(2)} mm` : '' })
    },
  },
  pageLifetimes: {
    show() {
      this.loadRoute()
    },
  },
  methods: {
    loadRoute() {
      if (this.data.initialized) return
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1] as WechatMiniprogram.Page.Instance<WechatMiniprogram.IAnyObject, WechatMiniprogram.IAnyObject> & {
        options?: {
          id?: string
          recordId?: string
          name?: string
          stringName?: string
          verticalTension?: string
          horizontalTension?: string
          cost?: string
          stringDate?: string
        }
      }
      const options = currentPage.options || {}
      const racketId = Number(options.id) || 0
      const recordId = Number(options.recordId) || 0

      if (!racketId) {
        return
      }

      const stringDateTime = decodeURIComponent(options.stringDate || '')
      const [stringDateText = '', stringTimeText = `${getCurrentHourText()}:00`] = stringDateTime.split(' ')
      const stringDate = stringDateText || getTodayText()
      const stringHour = stringTimeText.split(':')[0] || getCurrentHourText()
      const verticalTensionText = decodeURIComponent(options.verticalTension || '')
      const horizontalTensionText = decodeURIComponent(options.horizontalTension || '')
      const costText = decodeURIComponent(options.cost || '')

      this.setData({
        initialized: true,
        racketId,
        recordId,
        racketName: decodeURIComponent(options.name || ''),
        pageTitle: recordId ? '编辑穿线' : '穿线',
        verticalTensionText,
        horizontalTensionText,
        costText,
        draft: {
          storeName: '', storeLocation: null,
          verticalTension: Number(verticalTensionText) || 0,
          horizontalTension: Number(horizontalTensionText) || 0,
          cost: Number(costText) || 0,
          stringDate,
          stringTime: `${Number(stringHour) || 0}`,
        },
        hourIndex: Number(stringHour) || 0,
        horizontalTensionEdited: Boolean(horizontalTensionText),
      })
      this.loadRemoteConfig()
      this.loadLatestConfig()
      this.loadRecentStores()
    },
    async loadLatestConfig() {
      if (this.data.recordId || this.data.latestLoading) return
      this.setData({ latestLoading: true, latestError: '' })
      try { this.setData({ latestConfig: await getLatestStringingFromApi(this.data.racketId) }) }
      catch (_) { this.setData({ latestError: '最近一次加载失败，点击重试' }) }
      finally { this.setData({ latestLoading: false }) }
    },
    async applyLatestConfig() {
      const record = this.data.latestConfig
      if (!record || this.data.applyingLatest || this.data.saving) return
      this.setData({ applyingLatest: true })
      try {
        let lines = record.lines || manualLines(record.stringName)
        if (lines.main.isSelectable === false || lines.cross.isSelectable === false) {
          const result = await wx.showModal({ title: '最近球线已下架', content: '是否保留名称和线径，作为手动球线填入？' })
          if (!result.confirm) return
          const manual = (line: TennisStringSelection): TennisStringSelection => line.isSelectable === false ? { ...line, stringId: null, variantId: null, isSelectable: true } : line
          lines = { main: manual(lines.main), cross: manual(lines.cross) }
        }
        this.setData({
          lines: { main: { ...lines.main }, cross: { ...lines.cross } },
          hybrid: !sameStringChoice(lines.main, lines.cross),
          'draft.cost': record.cost,
          'draft.verticalTension': record.verticalTension || 0, 'draft.horizontalTension': record.horizontalTension || 0,
          verticalTensionText: record.verticalTension == null ? '' : String(record.verticalTension),
          horizontalTensionText: record.horizontalTension == null ? '' : String(record.horizontalTension),
          costText: String(record.cost), horizontalTensionEdited: true,
        })
        wx.showToast({ title: '已填入，穿线时间保持不变', icon: 'none' })
      } finally { this.setData({ applyingLatest: false }) }
    },
    async loadRemoteConfig() {
      if (!this.data.recordId) return
      this.setData({ loadingRecord: true, loadError: '' })
      try {
        if (this.data.recordId) {
          const detail = await getRacketDetailFromApi(this.data.racketId)
          const record = detail.stringingRecords.find(item => item.id === this.data.recordId)
          if (!record) throw new Error('穿线记录不存在')
          const lines = record.lines || manualLines(record.stringName)
          const [date, time = '00:00'] = record.stringDate.split(' ')
          const [hour, minute = '00'] = time.split(':')
          this.setData({ lines, hybrid: !sameStringChoice(lines.main, lines.cross),
            'draft.storeName': record.storeName, 'draft.storeLocation': record.storeLocation, 'draft.cost': record.cost,
            'draft.verticalTension': record.verticalTension, 'draft.horizontalTension': record.horizontalTension,
            'draft.stringDate': date, 'draft.stringTime': String(Number(hour)), stringMinute: minute,
            hourIndex: Number(hour), verticalTensionText: String(record.verticalTension || ''),
            horizontalTensionText: String(record.horizontalTension || ''), costText: String(record.cost), horizontalTensionEdited: true })
        }
      } catch (error) {
        this.setData({ loadError: error instanceof Error ? error.message : '加载失败' })
      } finally { this.setData({ loadingRecord: false }) }
    },
    openPicker(event: WechatMiniprogram.TouchEvent) {
      this.setData({ pickerVisible: true, pickerStringId: Number(event.currentTarget.dataset.stringId) || 0, activeAxis: event.currentTarget.dataset.axis === 'cross' ? 'cross' : 'main' })
    },
    closePicker() { this.setData({ pickerVisible: false }) },
    onSelectString(event: WechatMiniprogram.CustomEvent<TennisStringSelection>) {
      const lines = { ...this.data.lines, [this.data.activeAxis]: event.detail }
      if (!this.data.hybrid) lines.cross = lines.main
      this.setData({ lines, pickerVisible: false })
    },
    toggleHybrid() {
      if (!this.data.hybrid) { this.setData({ hybrid: true }); return }
      const apply = () => this.setData({ hybrid: false, 'lines.cross': { ...this.data.lines.main } })
      if (sameStringChoice(this.data.lines.main, this.data.lines.cross)) { apply(); return }
      wx.showModal({ title: '改为横竖同线', content: '将横线改为竖线配置，是否继续？', success: result => { if (result.confirm) apply() } })
    },
    async loadRecentStores() {
      if (this.data.storesLoading) return
      this.setData({ storesLoading: true, storesError: false })
      try {
        const stores = await getRecentStringingStoresFromApi()
        if (!this.data.pageAlive) return
        const courts = recentCourtShortcuts(stores.filter(store => store.storeLocation).map(store => ({ courtName: store.storeName, courtLocation: store.storeLocation })), { courtName: '', courtLocation: null })
        this.setData({ recentStores: courts.map(court => ({ storeName: court.courtName, storeLocation: court.courtLocation })) })
      } catch {
        if (this.data.pageAlive) this.setData({ storesError: true })
      } finally {
        if (this.data.pageAlive) this.setData({ storesLoading: false })
      }
    },
    async chooseStore() {
      if (this.data.saving || this.data.choosingLocation || this.data.loadingRecord) return
      this.setData({ choosingLocation: true })
      try {
        const result = await chooseCourtLocation(this.data.draft.storeLocation)
        if (!this.data.pageAlive) return
        if (result.status === 'selected') {
          if (Array.from(result.court.courtName).length > 100) {
            wx.showToast({ title: '场所名称最多 100 字，请重新选择', icon: 'none' }); return
          }
          this.setData({ 'draft.storeName': result.court.courtName, 'draft.storeLocation': result.court.courtLocation })
        }
        if (result.status === 'failed') showCourtLocationFailure(result)
      } finally {
        if (this.data.pageAlive) this.setData({ choosingLocation: false })
      }
    },
    chooseRecentStore(event: WechatMiniprogram.TouchEvent) {
      if (this.data.saving || this.data.choosingLocation || this.data.loadingRecord) return
      const store = this.data.recentStores[Number(event.currentTarget.dataset.index)]
      if (store) this.setData({ 'draft.storeName': store.storeName, 'draft.storeLocation': store.storeLocation ? { ...store.storeLocation } : null })
    },
    clearStore() {
      if (!this.data.saving && !this.data.choosingLocation && !this.data.loadingRecord) this.setData({ 'draft.storeName': '', 'draft.storeLocation': null })
    },
    onVerticalTensionInput(event: InputEvent) {
      const inputValue = event.detail.value
      const verticalTension = Number(inputValue) || 0
      const updateData: WechatMiniprogram.IAnyObject = {
        verticalTensionText: inputValue,
        'draft.verticalTension': verticalTension,
      }

      if (!this.data.horizontalTensionEdited) {
        updateData.horizontalTensionText = inputValue
        updateData['draft.horizontalTension'] = verticalTension
      }

      this.setData(updateData)
    },
    onHorizontalTensionInput(event: InputEvent) {
      const inputValue = event.detail.value
      this.setData({
        horizontalTensionText: inputValue,
        'draft.horizontalTension': Number(inputValue) || 0,
        horizontalTensionEdited: true,
      })
    },
    onCostInput(event: InputEvent) {
      const inputValue = event.detail.value
      this.setData({
        costText: inputValue,
        'draft.cost': Number(inputValue) || 0,
      })
    },
    onDateChange(event: PickerChangeEvent) {
      this.setData({
        'draft.stringDate': event.detail.value,
      })
    },
    onTimeChange(event: PickerChangeEvent) {
      const hourIndex = Number(event.detail.value) || 0
      this.setData({
        hourIndex,
        'draft.stringTime': this.data.hourOptions[hourIndex] || '0',
        stringMinute: '00',
      })
    },
    async submitStringing() {
      if (this.data.saving || this.data.choosingLocation || this.data.loadingRecord || (this.data.recordId && this.data.loadError)) return
      if (this.data.draft.storeName && !this.data.draft.storeLocation) { wx.showToast({ title: '请从地图选择穿线地点', icon: 'none' }); return }
      if (!this.data.racketId) {
        wx.showToast({
          title: '球拍不存在',
          icon: 'none',
        })
        return
      }

      const stringHour = this.data.draft.stringTime.padStart(2, '0')
      const draft = {
        ...this.data.draft,
        lines: { main: toStringingChoice(this.data.lines.main), cross: toStringingChoice(this.data.lines.cross) },
        storeName: this.data.draft.storeName.trim(),
        stringDate: `${this.data.draft.stringDate} ${stringHour}:${this.data.stringMinute}`,
      }

      if (!this.data.lines.main.name || !this.data.lines.cross.name) {
        wx.showToast({
          title: '请填写球线',
          icon: 'none',
        })
        return
      }

      if (this.data.saving) {
        return
      }

      this.setData({
        saving: true,
      })

      try {
        if (this.data.recordId) {
          await updateStringingRecordFromApi(this.data.racketId, this.data.recordId, draft)
        } else {
          await createStringingRecordFromApi(this.data.racketId, draft)
        }
        wx.showToast({
          title: this.data.recordId ? '已保存' : '已记录',
          icon: 'success',
          complete: () => {
            wx.navigateBack()
          },
        })
      } catch (error) {
        this.setData({ saving: false })
        wx.showToast({
          title: error instanceof Error ? error.message : '保存失败',
          icon: 'none',
        })
      }
    },
  },
})
