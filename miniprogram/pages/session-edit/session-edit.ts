import { copyCourt, initialCourt, trimCourtText, validateCourt, recentCourtShortcuts, type CourtRecommendations, type CourtRecommendationItem, type CourtSnapshot, type CourtSource, type LoadStatus } from '../../models/court'
import { chooseCourtLocation, showCourtLocationFailure } from '../../services/location-service'
import { getCourtRecommendationsFromApi } from '../../services/session-api-service'
import type { MatchRank, MatchRankOption, SessionCategory, SessionCategoryOption, SessionDraft, SessionSubCategory, SessionSubCategoryOption } from '../../models/session'
import {
  SESSION_CATEGORY_OPTIONS,
  SESSION_SUB_CATEGORY_OPTIONS,
  getDefaultSubCategory,
  getSessionTypeFromCategory,
  isMatchCategory,
} from '../../models/session'
import type { Racket } from '../../models/racket'
import type { Shoe } from '../../models/shoe'
import type { UserSettings } from '../../models/user-settings'
import { getSessionConfigFromApi } from '../../services/session-config-service'
import { listMyRacketsFromApi } from '../../services/racket-api-service'
import { listShoesFromApi } from '../../services/shoe-api-service'
import { getUserSettingsFromApi } from '../../services/user-settings-service'
import {
  createDefaultSessionDraft,
  createSessionStartText,
  getCurrentTimeText,
  getSessionDateText,
  getSessionTimeText,
  getSessionByIdFromApi,
  saveSessionToApi,
  updateSessionToApi,
} from '../../services/session-service'

interface SessionEditData {
  draft: SessionDraft
  startDate: string
  startTime: string
  hourOptions: string[]
  hourIndex: number
  minuteOptions: string[]
  minuteIndex: number
  minuteInput: string
  costInput: string
  customDuration: string
  isCustomDuration: boolean
  isMatchType: boolean
  isPageReady: boolean
  ratingText: string
  ratingTexts: string[]
  saving: boolean
  sessionId: string
  categoryOptions: SessionCategoryOption[]
  subCategoryOptions: SessionSubCategoryOption[]
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>
  matchRankOptions: MatchRankOption[]
  sessionConfigReady: boolean
  titleText: string
  selectableRackets: Racket[]
  racketNames: string[]
  racketPickerIndex: number
  selectableShoes: Shoe[]
  shoeNames: string[]
  shoePickerIndex: number
  userSettings: UserSettings | null
  choosingLocation: boolean
  courtTouched: boolean
  courtAutoResolved: boolean
  courtSource: CourtSource
  settingsStatus: LoadStatus
  recommendationsStatus: LoadStatus
  courtRecommendations: CourtRecommendations
  visibleRecentCourts: CourtRecommendationItem[]
  showCourtPicker: boolean
  courtNameInput: string
  courtInputEdited: boolean
  courtKeyboardHeight: number
  courtPickerOptions: CourtRecommendationItem[]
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

const defaultDraft = createDefaultSessionDraft()

const getRacketDisplayName = (racket: Racket) => {
  return racket.name || racket.model || racket.brand || '未命名球拍'
}

const getRacketPickerIndex = (rackets: Racket[], racketId: number) => {
  return Math.max(0, rackets.findIndex((racket) => racket.id === racketId))
}

const getRacketPickerNames = (rackets: Racket[], selectedRacketId: number) => {
  return rackets.map((racket) => {
    const name = getRacketDisplayName(racket)

    return racket.id === selectedRacketId ? `${name} ✓` : name
  })
}

const getPrimaryRacket = (rackets: Racket[]) => {
  return rackets.find((racket) => racket.status === 1) || null
}

const applyUserSettingsToDraft = (draft: SessionDraft, settings: UserSettings | null): SessionDraft => {
  if (!settings) {
    return draft
  }

  const next = { ...draft }
  if (settings.defaultDurationMinutes > 0) {
    next.durationMinutes = settings.defaultDurationMinutes
  }
  return next
}

const formatCostInput = (cost: number) => {
  if (!Number.isFinite(cost) || cost <= 0) {
    return ''
  }

  return `${Number(cost.toFixed(2))}`
}

const getFallbackTypeSelection = (
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
) => {
  const categories = categoryOptions.length ? categoryOptions : SESSION_CATEGORY_OPTIONS
  const subCategoryMap = Object.keys(subCategoryOptionsMap).length ? subCategoryOptionsMap : SESSION_SUB_CATEGORY_OPTIONS
  const defaultSubCategories = subCategoryMap[defaultDraft.category] || []
  if (defaultSubCategories.some((option) => option.value === defaultDraft.subCategory)) {
    return { category: defaultDraft.category, subCategory: defaultDraft.subCategory }
  }

  for (const category of categories) {
    const firstSubCategory = (subCategoryMap[category.value] || [])[0]
    if (firstSubCategory) {
      return { category: category.value, subCategory: firstSubCategory.value }
    }
  }

  return { category: defaultDraft.category, subCategory: defaultDraft.subCategory }
}

const isDefaultTypeSelection = (category: number, subCategory: number) => {
  return category === defaultDraft.category && subCategory === defaultDraft.subCategory
}

const applyTypePreferenceToDraft = (
  draft: SessionDraft,
  settings: UserSettings | null,
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
): SessionDraft => {
  if (!settings || !categoryOptions.length) {
    return draft
  }

  const hasPreference = (settings.defaultCategory > 0 || settings.defaultSubCategory > 0)
    && !isDefaultTypeSelection(settings.defaultCategory, settings.defaultSubCategory)
  let category: SessionCategory
  let subCategory: SessionSubCategory
  if (!hasPreference) {
    const fallback = getFallbackTypeSelection(categoryOptions, subCategoryOptionsMap)
    category = fallback.category
    subCategory = fallback.subCategory
  } else {
    const fallback = getFallbackTypeSelection(categoryOptions, subCategoryOptionsMap)
    const preferredCategoryValid = settings.defaultCategory > 0 && !!subCategoryOptionsMap[settings.defaultCategory]
    category = preferredCategoryValid ? settings.defaultCategory : fallback.category
    const subCategories = subCategoryOptionsMap[category] || []
    subCategory = subCategories.some((option) => option.value === settings.defaultSubCategory)
      ? settings.defaultSubCategory
      : getDefaultSubCategory(category, categoryOptions, subCategoryOptionsMap)
  }

  return {
    ...draft,
    category,
    subCategory,
    type: getSessionTypeFromCategory(category, subCategory),
    matchRank: isMatchCategory(category) ? draft.matchRank : 0,
  }
}

const getShoeDisplayName = (shoe: Shoe) => {
  return shoe.name || shoe.model || shoe.brand || '未命名球鞋'
}

const getShoePickerIndex = (shoes: Shoe[], shoeId: number) => {
  return Math.max(0, shoes.findIndex((shoe) => shoe.id === shoeId))
}

const getShoePickerNames = (shoes: Shoe[], selectedShoeId: number) => {
  return shoes.map((shoe) => {
    const name = getShoeDisplayName(shoe)

    return shoe.id === selectedShoeId ? `${name} ✓` : name
  })
}

const getPrimaryShoe = (shoes: Shoe[]) => {
  return shoes.find((shoe) => shoe.status === 1) || null
}

const hourOptions = Array.from({ length: 24 }, (_, index) => `${index}`.padStart(2, '0'))
const minuteOptions = ['00', '15', '30', '45']

const getHourText = (timeText: string) => {
  return (timeText || getCurrentTimeText()).slice(0, 2)
}

const getMinuteText = (timeText: string) => {
  return (timeText || getCurrentTimeText()).slice(3, 5)
}

const getHourIndex = (timeText: string) => {
  return Math.max(0, hourOptions.indexOf(getHourText(timeText)))
}

const getMinuteIndex = (timeText: string) => {
  return Math.max(0, minuteOptions.indexOf(getMinuteText(timeText)))
}

const createTimeText = (hourText: string, minuteText: string) => {
  const hour = `${Number(hourText) || 0}`.padStart(2, '0')
  const minuteNumber = Math.min(59, Math.max(0, Number(minuteText) || 0))
  const minute = `${minuteNumber}`.padStart(2, '0')

  return `${hour}:${minute}`
}

const createTimeState = (timeText: string) => {
  return {
    startTime: timeText,
    hourIndex: getHourIndex(timeText),
    minuteIndex: getMinuteIndex(timeText),
    minuteInput: getMinuteText(timeText),
  }
}

const formatDurationHours = (durationMinutes: number) => {
  const hours = durationMinutes / 60
  return Number.isInteger(hours) ? `${hours}` : `${Number(hours.toFixed(1))}`
}

const createTypeState = (draft: SessionDraft, subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>) => {
  return {
    subCategoryOptions: subCategoryOptionsMap[draft.category] || [],
    isMatchType: isMatchCategory(draft.category),
  }
}

const applyConfigToDraft = (
  draft: SessionDraft,
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
): SessionDraft => {
  const category = subCategoryOptionsMap[draft.category] ? draft.category : categoryOptions[0]?.value || draft.category
  const subCategoryOptions = subCategoryOptionsMap[category] || []
  const hasSubCategory = subCategoryOptions.some((option) => option.value === draft.subCategory)
  const subCategory = hasSubCategory ? draft.subCategory : getDefaultSubCategory(category, categoryOptions, subCategoryOptionsMap)

  return {
    ...draft,
    category,
    subCategory,
    type: getSessionTypeFromCategory(category, subCategory),
    matchRank: isMatchCategory(category) ? draft.matchRank : 0,
  }
}

Page({
  data: {
    draft: defaultDraft,
    startDate: getSessionDateText(defaultDraft.date),
    ...createTimeState(getSessionTimeText(defaultDraft.date)),
    hourOptions,
    minuteOptions,
    costInput: '',
    customDuration: '',
    isCustomDuration: false,
    isMatchType: false,
    isPageReady: false,
    ratingText: '中规中矩吧',
    ratingTexts: ['网球满天飞', '状态有些迷', '中规中矩吧', '甜区率很高', '今天我是阿卡'],
    saving: false,
    sessionId: '',
    categoryOptions: SESSION_CATEGORY_OPTIONS,
    subCategoryOptions: SESSION_SUB_CATEGORY_OPTIONS[defaultDraft.category],
    subCategoryOptionsMap: SESSION_SUB_CATEGORY_OPTIONS,
    matchRankOptions: [],
    sessionConfigReady: false,
    titleText: '记录',
    selectableRackets: [],
    racketNames: [],
    racketPickerIndex: 0,
    selectableShoes: [],
    shoeNames: [],
    shoePickerIndex: 0,
    userSettings: null,
    choosingLocation: false,
    courtTouched: false,
    courtAutoResolved: false,
    courtSource: 'empty',
    settingsStatus: 'idle',
    recommendationsStatus: 'idle',
    courtRecommendations: { latestCourt: null, recentCourts: [] },
    visibleRecentCourts: [],
    showCourtPicker: false,
    courtNameInput: '',
    courtInputEdited: false,
    courtKeyboardHeight: 0,
    courtPickerOptions: [],
  } as SessionEditData,
  pageAlive: true,
  routeLoading: false,
  durationTouched: false,
  typeTouched: false,
  costTouched: false,
  returningFromPreferences: false,
  racketSelectionTouched: false,
  shoeSelectionTouched: false,
  routeOptions: {} as { id?: string; date?: string },
  onLoad(options: { id?: string; date?: string }) {
    this.pageAlive = true
    this.routeOptions = options
    this.setData({ sessionId: options.id || '' })
    this.loadRouteSession(options)
    this.loadSessionConfig()
    if (!options.id) {
      this.loadUserSettings()
      this.loadCourtRecommendations()
    }
  },
  onShow() {
    if (this.returningFromPreferences) {
      this.returningFromPreferences = false
      this.loadUserSettings()
    }
    this.loadSelectableRackets()
    this.loadSelectableShoes()
  },
  goRecordPreferences() {
    if (this.routeOptions.id || this.data.saving || this.data.choosingLocation) return
    wx.navigateTo({
      url: '/pages/settings/settings',
      success: () => { this.returningFromPreferences = true },
    })
  },
  onUnload() { this.pageAlive = false },
  retryRouteSession() { this.loadRouteSession(this.routeOptions) },
  async loadCourtRecommendations() {
    if (this.data.recommendationsStatus === 'loading') return
    this.setData({ recommendationsStatus: 'loading' })
    try {
      const courtRecommendations = await getCourtRecommendationsFromApi()
      if (!this.pageAlive) return
      this.setData({ courtRecommendations, recommendationsStatus: 'ready' })
      this.tryApplyInitialCourt()
      this.refreshCourtRecommendations()
    } catch {
      if (this.pageAlive) this.setData({ recommendationsStatus: 'error' })
    }
  },
  tryApplyInitialCourt() {
    if (this.data.saving || this.data.choosingLocation || this.data.showCourtPicker) return
    const next = initialCourt({
      isEditing: !!this.routeOptions.id,
      touched: this.data.courtTouched,
      resolved: this.data.courtAutoResolved,
      settingsStatus: this.data.settingsStatus,
      defaultCourt: {
        courtName: this.data.userSettings?.defaultCourtName || '',
        courtLocation: this.data.userSettings?.defaultCourtLocation || null,
      },
      recommendationsStatus: this.data.recommendationsStatus,
      latestCourt: this.data.courtRecommendations.latestCourt,
    })
    if (!next) return
    this.applyCourt(next.court, next.source, false)
    this.setData({ courtAutoResolved: true })
  },
  refreshCourtRecommendations() {
    const settings = this.data.userSettings
    this.setData({ visibleRecentCourts: recentCourtShortcuts(this.data.courtRecommendations.recentCourts, {
      courtName: settings?.defaultCourtName || '', courtLocation: settings?.defaultCourtLocation || null,
    }) })
    this.refreshCourtPickerOptions()
  },
  applyCourt(value: CourtSnapshot, source: CourtSource, touched = true) {
    const court = copyCourt(value)
    this.setData({ 'draft.courtName': court.courtName, 'draft.courtLocation': court.courtLocation,
      courtSource: source, courtTouched: this.data.courtTouched || touched })
    this.refreshCourtRecommendations()
  },
  async chooseCourt() {
    if (this.data.saving || this.data.choosingLocation || !this.data.isPageReady) return
    if (typeof wx.hideKeyboard === 'function') wx.hideKeyboard()
    this.setData({ choosingLocation: true })
    try {
      const result = await chooseCourtLocation(this.data.draft.courtLocation)
      if (!this.pageAlive) return
      if (result.status === 'selected') {
        this.applyCourt(result.court, 'map')
        this.setData({ showCourtPicker: false })
      }
      if (result.status === 'failed') showCourtLocationFailure(result)
    } finally {
      if (this.pageAlive) { this.setData({ choosingLocation: false }); this.tryApplyInitialCourt() }
    }
  },
  openCourtPicker() {
    if (this.data.saving || this.data.choosingLocation || !this.data.isPageReady) return
    this.setData({ showCourtPicker: true, courtNameInput: this.data.draft.courtName, courtInputEdited: false, courtKeyboardHeight: 0 })
    this.refreshCourtPickerOptions()
  },
  closeCourtPicker() {
    if (this.data.choosingLocation) return
    this.setData({ showCourtPicker: false })
    this.tryApplyInitialCourt()
  },
  noop() {},
  applyTypePreferences(settings?: UserSettings | null) {
    if (this.routeOptions.id || this.data.saving || this.typeTouched) return
    const userSettings = settings || this.data.userSettings
    if (!this.data.sessionConfigReady || !userSettings) return
    const draft = applyTypePreferenceToDraft(
      this.data.draft,
      userSettings,
      this.data.categoryOptions,
      this.data.subCategoryOptionsMap,
    )

    this.setData({
      'draft.category': draft.category,
      'draft.subCategory': draft.subCategory,
      'draft.type': draft.type,
      'draft.matchRank': draft.matchRank,
      subCategoryOptions: this.data.subCategoryOptionsMap[draft.category] || [],
      isMatchType: isMatchCategory(draft.category),
    })
  },
  applyCostPreferences(settings?: UserSettings | null) {
    if (this.routeOptions.id || this.data.saving || this.costTouched) return
    const userSettings = settings || this.data.userSettings
    if (!userSettings) return
    const defaultCost = userSettings.defaultCost > 0 ? userSettings.defaultCost : 0
    if (defaultCost > 0) {
      this.setData({
        costInput: formatCostInput(defaultCost),
        'draft.cost': defaultCost,
      })
      return
    }

    this.setData({
      costInput: '',
      'draft.cost': 0,
    })
  },
  refreshCourtPickerOptions() {
    const keyword = this.data.courtInputEdited ? trimCourtText(this.data.courtNameInput).toLowerCase() : ''
    this.setData({ courtPickerOptions: this.data.visibleRecentCourts.filter((court) => !keyword
      || court.courtName.toLowerCase().includes(keyword) || (court.courtLocation?.address || '').toLowerCase().includes(keyword)) })
  },
  onCourtKeyboardHeightChange(event: { detail: { height: number } }) {
    if (this.data.showCourtPicker && this.pageAlive) this.setData({ courtKeyboardHeight: Math.max(0, event.detail.height || 0) })
  },
  onCourtNameInput(event: InputEvent) {
    if (this.data.choosingLocation) return
    this.setData({ courtNameInput: event.detail.value, courtInputEdited: true, courtTouched: true })
    this.refreshCourtPickerOptions()
  },
  clearCourtNameInput() {
    if (this.data.choosingLocation) return
    this.setData({ courtNameInput: '', courtInputEdited: true, courtTouched: true })
    this.refreshCourtPickerOptions()
  },
  confirmCourtName() {
    if (this.data.choosingLocation || this.data.saving) return
    const courtName = trimCourtText(this.data.courtNameInput)
    const court = { courtName, courtLocation: courtName && courtName === trimCourtText(this.data.draft.courtName) ? this.data.draft.courtLocation : null }
    const message = validateCourt(court)
    if (message) { wx.showToast({ title: message, icon: 'none' }); return }
    this.applyCourt(court, courtName ? (court.courtLocation ? this.data.courtSource : 'manual') : 'empty')
    this.setData({ showCourtPicker: false })
  },
  chooseRecentShortcut(event: WechatMiniprogram.TouchEvent) {
    if (this.data.saving || this.data.choosingLocation || !this.data.isPageReady) return
    const court = this.data.visibleRecentCourts[Number(event.currentTarget.dataset.index)]
    if (court) this.applyCourt(court, 'recent')
  },
  chooseRecentCourt(event: WechatMiniprogram.TouchEvent) {
    if (this.data.saving || this.data.choosingLocation) return
    const court = this.data.courtPickerOptions[Number(event.currentTarget.dataset.index)]
    if (court) {
      this.applyCourt(court, 'recent')
      this.setData({ showCourtPicker: false })
    }
  },
  clearCourt() {
    if (!this.data.saving && !this.data.choosingLocation) {
      this.applyCourt({ courtName: '', courtLocation: null }, 'empty')
      this.setData({ showCourtPicker: false })
    }
  },
  async loadSessionConfig() {
    try {
      const config = await getSessionConfigFromApi()
      if (!this.pageAlive) return
      const draft = applyConfigToDraft(this.data.draft, config.categories, config.subCategoryOptions)

      this.setData({
        categoryOptions: config.categories,
        subCategoryOptionsMap: config.subCategoryOptions,
        matchRankOptions: config.matchRanks.filter((rank) => rank.value !== 0),
        sessionConfigReady: true,
        draft,
        ...createTypeState(draft, config.subCategoryOptions),
      })
      this.applyTypePreferences()
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '类型配置加载失败',
        icon: 'none',
      })
    }
  },
  async loadUserSettings() {
    if (this.data.settingsStatus === 'loading') return
    this.setData({ settingsStatus: 'loading' })
    try {
      const settings = await getUserSettingsFromApi()
      if (!this.pageAlive) return
      this.setData({ userSettings: settings, settingsStatus: 'ready', courtAutoResolved: false })
      this.refreshCourtRecommendations()
      if (!this.data.saving && !this.durationTouched && !this.routeOptions.id) {
        const minutes = settings.defaultDurationMinutes || defaultDraft.durationMinutes
        const preset = [60, 120, 180].includes(minutes)
        this.setData({ 'draft.durationMinutes': minutes, customDuration: preset ? '' : formatDurationHours(minutes), isCustomDuration: !preset })
      }
      this.applyTypePreferences(settings)
      this.applyCostPreferences(settings)
      this.tryApplyInitialCourt()
    } catch {
      if (this.pageAlive) this.setData({ settingsStatus: 'error' })
    }
  },
  async loadSelectableRackets() {
    try {
      const rackets = await listMyRacketsFromApi()
      if (!this.pageAlive) return
      const shouldUsePrimaryRacket = !this.data.sessionId && !this.data.draft.racketId && !this.racketSelectionTouched
      const primaryRacket = shouldUsePrimaryRacket ? getPrimaryRacket(rackets) : null
      const selectedRacketId = primaryRacket ? primaryRacket.id : this.data.draft.racketId
      const selectedRacketName = primaryRacket ? getRacketDisplayName(primaryRacket) : this.data.draft.racketName
      const racketPickerIndex = getRacketPickerIndex(rackets, selectedRacketId)

      this.setData({
        selectableRackets: rackets,
        racketNames: getRacketPickerNames(rackets, selectedRacketId),
        racketPickerIndex,
        'draft.racketId': selectedRacketId,
        'draft.racketName': selectedRacketName,
      })
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '球拍加载失败',
        icon: 'none',
      })
    }
  },
  async loadSelectableShoes() {
    try {
      const shoes = await listShoesFromApi(false)
      if (!this.pageAlive) return
      const shouldUsePrimaryShoe = !this.data.sessionId && !this.data.draft.shoeId && !this.shoeSelectionTouched
      const primaryShoe = shouldUsePrimaryShoe ? getPrimaryShoe(shoes) : null
      const selectedShoeId = primaryShoe ? primaryShoe.id : this.data.draft.shoeId
      const selectedShoeName = primaryShoe ? getShoeDisplayName(primaryShoe) : this.data.draft.shoeName
      const shoePickerIndex = getShoePickerIndex(shoes, selectedShoeId)

      this.setData({
        selectableShoes: shoes,
        shoeNames: getShoePickerNames(shoes, selectedShoeId),
        shoePickerIndex,
        'draft.shoeId': selectedShoeId,
        'draft.shoeName': selectedShoeName,
      })
    } catch (error) {
      wx.showToast({
        title: error instanceof Error ? error.message : '球鞋加载失败',
        icon: 'none',
      })
    }
  },
  async loadRouteSession(routeOptions?: { id?: string; date?: string }) {
    if (this.routeLoading) return
    const options = routeOptions || {}

    if (options.id && options.id === this.data.sessionId && this.data.isPageReady) {
      return
    }

    if (!options.id && this.data.isPageReady && !this.data.sessionId) {
      return
    }

    this.setData({
      isPageReady: false,
    })

    if (!options.id && options.date) {
      const draft = createDefaultSessionDraft()
      const startTime = getCurrentTimeText()
      let configuredDraft = applyUserSettingsToDraft(applyConfigToDraft({
        ...draft,
        date: createSessionStartText(options.date, startTime),
      }, this.data.categoryOptions, this.data.subCategoryOptionsMap), this.data.userSettings)
      if (this.data.sessionConfigReady) {
        configuredDraft = applyTypePreferenceToDraft(configuredDraft, this.data.userSettings, this.data.categoryOptions, this.data.subCategoryOptionsMap)
      }
      const defaultCost = this.data.userSettings?.defaultCost || 0
      if (defaultCost > 0) {
        configuredDraft = { ...configuredDraft, cost: defaultCost }
      }
      const durationMinutes = configuredDraft.durationMinutes

      this.setData({
        draft: configuredDraft,
        startDate: options.date,
        ...createTimeState(startTime),
        costInput: formatCostInput(defaultCost),
        customDuration: durationMinutes === 60 || durationMinutes === 120 || durationMinutes === 180 ? '' : formatDurationHours(durationMinutes),
        isCustomDuration: durationMinutes !== 60 && durationMinutes !== 120 && durationMinutes !== 180,
        ...createTypeState(configuredDraft, this.data.subCategoryOptionsMap),
        isPageReady: true,
        ratingText: this.data.ratingTexts[configuredDraft.rating - 1],
        sessionId: '',
        titleText: '记录',
      })

      return
    }

    if (!options.id) {
      let draft = applyUserSettingsToDraft(applyConfigToDraft(createDefaultSessionDraft(), this.data.categoryOptions, this.data.subCategoryOptionsMap), this.data.userSettings)
      if (this.data.sessionConfigReady) {
        draft = applyTypePreferenceToDraft(draft, this.data.userSettings, this.data.categoryOptions, this.data.subCategoryOptionsMap)
      }
      const defaultCost = this.data.userSettings?.defaultCost || 0
      if (defaultCost > 0) {
        draft = { ...draft, cost: defaultCost }
      }
      const durationMinutes = draft.durationMinutes

      this.setData({
        draft,
        startDate: getSessionDateText(draft.date),
        ...createTimeState(getSessionTimeText(draft.date)),
        costInput: formatCostInput(defaultCost),
        customDuration: durationMinutes === 60 || durationMinutes === 120 || durationMinutes === 180 ? '' : formatDurationHours(durationMinutes),
        isCustomDuration: durationMinutes !== 60 && durationMinutes !== 120 && durationMinutes !== 180,
        ...createTypeState(draft, this.data.subCategoryOptionsMap),
        isPageReady: true,
        ratingText: this.data.ratingTexts[draft.rating - 1],
        sessionId: '',
        titleText: '记录',
      })

      return
    }

    let session = null
    this.routeLoading = true

    try {
      session = await getSessionByIdFromApi(options.id)
      this.routeLoading = false
      if (!this.pageAlive) return
    } catch (error) {
      this.routeLoading = false
      if (!this.pageAlive) return
      wx.showToast({
        title: error instanceof Error ? error.message : '记录加载失败',
        icon: 'none',
      })
      return
    }

    if (!session) {
      return
    }

    const loadedDraft: SessionDraft = {
      date: session.date,
      durationMinutes: session.durationMinutes,
      rating: session.rating || 3,
      courtName: session.courtName || '',
      courtLocation: session.courtLocation,
      partner: session.partner || '',
      type: session.type || '',
      category: session.category,
      subCategory: session.subCategory,
      matchRank: session.matchRank || 0,
      cost: session.cost || 0,
      racketId: session.racketId || 0,
      racketName: session.racketName || '',
      shoeId: session.shoeId || 0,
      shoeName: session.shoeName || '',
      note: session.note || '',
    }
    const draft = this.data.sessionConfigReady ? applyConfigToDraft(loadedDraft, this.data.categoryOptions, this.data.subCategoryOptionsMap) : loadedDraft

    this.setData({
      draft,
      startDate: getSessionDateText(session.date),
      ...createTimeState(getSessionTimeText(session.date)),
      ratingText: this.data.ratingTexts[(session.rating || 3) - 1],
      costInput: session.cost ? `${session.cost}` : '',
      customDuration: session.durationMinutes === 60 || session.durationMinutes === 120 || session.durationMinutes === 180 ? '' : formatDurationHours(session.durationMinutes),
      isCustomDuration: session.durationMinutes !== 60 && session.durationMinutes !== 120 && session.durationMinutes !== 180,
      subCategoryOptions: this.data.subCategoryOptionsMap[draft.category] || [],
      isMatchType: isMatchCategory(draft.category),
      isPageReady: true,
      sessionId: options.id,
      titleText: '编辑',
      racketNames: getRacketPickerNames(this.data.selectableRackets, draft.racketId),
      racketPickerIndex: getRacketPickerIndex(this.data.selectableRackets, draft.racketId),
      shoeNames: getShoePickerNames(this.data.selectableShoes, draft.shoeId),
      shoePickerIndex: getShoePickerIndex(this.data.selectableShoes, draft.shoeId),
    })
  },
  selectCategory(event: WechatMiniprogram.TouchEvent) {
    this.typeTouched = true
    const category = Number(event.currentTarget.dataset.category) as SessionCategory
    const subCategory = getDefaultSubCategory(category, this.data.categoryOptions, this.data.subCategoryOptionsMap)
    const isMatchType = isMatchCategory(category)

    this.setData({
      'draft.category': category,
      'draft.subCategory': subCategory,
      'draft.type': getSessionTypeFromCategory(category, subCategory),
      'draft.matchRank': isMatchType ? this.data.draft.matchRank : 0,
      subCategoryOptions: this.data.subCategoryOptionsMap[category] || [],
      isMatchType,
    })
  },
  selectSubCategory(event: WechatMiniprogram.TouchEvent) {
    this.typeTouched = true
    const subCategory = Number(event.currentTarget.dataset.subCategory) as SessionSubCategory
    const category = this.data.draft.category

    this.setData({
      'draft.subCategory': subCategory,
      'draft.type': getSessionTypeFromCategory(category, subCategory),
    })
  },
  selectMatchRank(event: WechatMiniprogram.TouchEvent) {
    const rank = Number(event.currentTarget.dataset.rank) as MatchRank

    this.setData({
      'draft.matchRank': rank,
    })
  },
  onDurationInput(event: InputEvent) {
      this.durationTouched = true
      const durationHours = Number(event.detail.value) || 0
      const durationMinutes = Math.round(durationHours * 60)

      this.setData({
        customDuration: event.detail.value,
        isCustomDuration: !!event.detail.value,
        'draft.durationMinutes': durationMinutes,
      })
    },
    selectSixtyMinutes() {
      this.durationTouched = true
      this.setData({
        'draft.durationMinutes': 60,
        customDuration: '',
        isCustomDuration: false,
      })
    },
    selectOneTwentyMinutes() {
      this.durationTouched = true
      this.setData({
        'draft.durationMinutes': 120,
        customDuration: '',
        isCustomDuration: false,
      })
    },
    selectThreeHours() {
      this.durationTouched = true
      this.setData({
        'draft.durationMinutes': 180,
        customDuration: '',
        isCustomDuration: false,
      })
    },
    selectRating(event: WechatMiniprogram.TouchEvent) {
      const rating = Number(event.currentTarget.dataset.rating) || 3

      this.setData({
        'draft.rating': rating,
        ratingText: this.data.ratingTexts[rating - 1],
      })
    },
    onDateChange(event: PickerChangeEvent) {
      const startDate = event.detail.value

      this.setData({
        startDate,
        'draft.date': createSessionStartText(startDate, this.data.startTime),
      })
    },
    onHourChange(event: PickerChangeEvent) {
      const hourIndex = Number(event.detail.value) || 0
      const startTime = createTimeText(this.data.hourOptions[hourIndex] || '00', this.data.minuteInput)

      this.setData({
        ...createTimeState(startTime),
        'draft.date': createSessionStartText(this.data.startDate, startTime),
      })
    },
    onMinuteChange(event: PickerChangeEvent) {
      const minuteIndex = Number(event.detail.value) || 0
      const minuteInput = this.data.minuteOptions[minuteIndex] || '00'
      const startTime = createTimeText(getHourText(this.data.startTime), minuteInput)

      this.setData({
        ...createTimeState(startTime),
        'draft.date': createSessionStartText(this.data.startDate, startTime),
      })
    },
    onMinuteInput(event: InputEvent) {
      const minuteInput = event.detail.value.slice(0, 2)
      const startTime = createTimeText(getHourText(this.data.startTime), minuteInput)

      this.setData({
        startTime,
        minuteInput,
        minuteIndex: getMinuteIndex(startTime),
        'draft.date': createSessionStartText(this.data.startDate, startTime),
      })
    },
    onPartnerInput(event: InputEvent) {
      this.setData({
        'draft.partner': event.detail.value,
      })
    },
    onCostInput(event: InputEvent) {
      this.costTouched = true
      this.setData({
        costInput: event.detail.value,
        'draft.cost': Number(event.detail.value) || 0,
      })
    },
    onRacketChange(event: PickerChangeEvent) {
      if (this.data.saving) return
      const index = Number(event.detail.value)
      const racket = this.data.selectableRackets[index]

      if (!racket) {
        return
      }

      this.racketSelectionTouched = true
      this.setData({
        'draft.racketId': racket.id,
        'draft.racketName': getRacketDisplayName(racket),
        racketNames: getRacketPickerNames(this.data.selectableRackets, racket.id),
        racketPickerIndex: index,
      })
    },
    onShoeChange(event: PickerChangeEvent) {
      if (this.data.saving) return
      const index = Number(event.detail.value)
      const shoe = this.data.selectableShoes[index]

      if (!shoe) {
        return
      }

      this.shoeSelectionTouched = true
      this.setData({
        'draft.shoeId': shoe.id,
        'draft.shoeName': getShoeDisplayName(shoe),
        shoeNames: getShoePickerNames(this.data.selectableShoes, shoe.id),
        shoePickerIndex: index,
      })
    },
  clearRacketSelection() {
    if (this.data.saving) return
    this.racketSelectionTouched = true
    this.setData({
      'draft.racketId': 0,
      'draft.racketName': '',
      racketNames: getRacketPickerNames(this.data.selectableRackets, 0),
      racketPickerIndex: 0,
    })
  },
  clearShoeSelection() {
    if (this.data.saving) return
    this.shoeSelectionTouched = true
    this.setData({
      'draft.shoeId': 0,
      'draft.shoeName': '',
      shoeNames: getShoePickerNames(this.data.selectableShoes, 0),
      shoePickerIndex: 0,
    })
  },
  async submitSession() {
    if (this.data.saving || this.data.choosingLocation || this.data.showCourtPicker || !this.data.isPageReady || !this.data.sessionConfigReady) {
      return
    }
    const courtError = validateCourt(this.data.draft)
    if (courtError) { wx.showToast({ title: courtError, icon: 'none' }); return }

    this.setData({
      saving: true,
    })

    try {
      if (this.data.sessionId) {
        await updateSessionToApi(this.data.sessionId, this.data.draft)
      } else {
        await saveSessionToApi(this.data.draft)
      }

      wx.showToast({
        title: this.data.sessionId ? '已保存' : '已记录',
        icon: 'success',
        complete: () => {
          wx.navigateBack()
        },
      })
    } catch (error) {
      this.setData({
        saving: false,
      })
      wx.showToast({
        title: error instanceof Error ? error.message : '保存失败',
        icon: 'none',
      })
    }
  },
})
