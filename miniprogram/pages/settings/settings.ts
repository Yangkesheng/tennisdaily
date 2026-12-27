import { trimCourtText, validateCourt, type CourtLocation } from '../../models/court'
import { chooseCourtLocation, showCourtLocationFailure } from '../../services/location-service'
import type { UserSettings } from '../../models/user-settings'
import {
  SESSION_CATEGORY_OPTIONS,
  SESSION_SUB_CATEGORY_OPTIONS,
  type SessionCategoryOption,
  type SessionSubCategoryOption,
} from '../../models/session'
import { requireLoginPage } from '../../services/auth-service'
import { getSessionConfigFromApi } from '../../services/session-config-service'
import { createDefaultSessionDraft } from '../../services/session-service'
import { getUserSettingsFromApi, updateUserSettingsFromApi } from '../../services/user-settings-service'

type ConfigStatus = 'idle' | 'loading' | 'ready' | 'error'

interface SettingsData {
  loading: boolean
  loadFailed: boolean
  defaultCourtName: string
  defaultCourtLocation: CourtLocation | null
  courtLocationDraft: CourtLocation | null
  choosingLocation: boolean
  defaultDurationMinutes: number
  defaultDurationText: string
  showCourtEditor: boolean
  courtDraft: string
  isSavingCourt: boolean
  showDurationEditor: boolean
  durationDraft: string
  isSavingDuration: boolean
  defaultCategory: number
  defaultSubCategory: number
  defaultTypeText: string
  categoryOptions: SessionCategoryOption[]
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>
  configStatus: ConfigStatus
  showTypeEditor: boolean
  typeDraftCategory: number
  typeDraftSubCategory: number
  typeDraftSubOptions: SessionSubCategoryOption[]
  isSavingType: boolean
  defaultCost: number
  defaultCostText: string
  showCostEditor: boolean
  costDraft: string
  isSavingCost: boolean
}

interface InputEvent {
  detail: {
    value: string
  }
}

const getDurationText = (minutes: number) => {
  if (!minutes) {
    return '未设置（默认 120）'
  }

  return `${minutes} 分钟`
}

const formatCostText = (cost: number) => {
  if (!Number.isFinite(cost) || cost <= 0) {
    return '0'
  }

  return `${Number(cost.toFixed(2))}`
}

const defaultSessionDraft = createDefaultSessionDraft()

const hasConfiguredSubCategories = (subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>) => {
  return Object.keys(subCategoryOptionsMap).length > 0
}

const getFallbackTypeSelection = (
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
) => {
  const categories = categoryOptions.length ? categoryOptions : SESSION_CATEGORY_OPTIONS
  const subCategoryMap = hasConfiguredSubCategories(subCategoryOptionsMap) ? subCategoryOptionsMap : SESSION_SUB_CATEGORY_OPTIONS
  const defaultSubCategories = subCategoryMap[defaultSessionDraft.category] || []
  if (defaultSubCategories.some((option) => option.value === defaultSessionDraft.subCategory)) {
    return { category: defaultSessionDraft.category, subCategory: defaultSessionDraft.subCategory }
  }

  for (const category of categories) {
    const firstSubCategory = (subCategoryMap[category.value] || [])[0]
    if (firstSubCategory) {
      return { category: category.value, subCategory: firstSubCategory.value }
    }
  }

  return { category: defaultSessionDraft.category, subCategory: defaultSessionDraft.subCategory }
}

const isDefaultTypeSelection = (category: number, subCategory: number) => {
  return category === defaultSessionDraft.category && subCategory === defaultSessionDraft.subCategory
}

const getTypeLabel = (
  category: number,
  subCategory: number,
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
) => {
  const categories = categoryOptions.length ? categoryOptions : SESSION_CATEGORY_OPTIONS
  const subCategoryMap = hasConfiguredSubCategories(subCategoryOptionsMap) ? subCategoryOptionsMap : SESSION_SUB_CATEGORY_OPTIONS
  const categoryLabel = categories.find((option) => option.value === category)?.label || ''
  const subCategoryLabel = (subCategoryMap[category] || []).find((option) => option.value === subCategory)?.label || ''

  return categoryLabel && subCategoryLabel ? `${categoryLabel} · ${subCategoryLabel}` : ''
}

const resolveDefaultTypeText = (
  defaultCategory: number,
  defaultSubCategory: number,
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
) => {
  if (defaultCategory > 0 && defaultSubCategory > 0) {
    const configuredLabel = getTypeLabel(defaultCategory, defaultSubCategory, categoryOptions, subCategoryOptionsMap)
    if (configuredLabel) {
      return configuredLabel
    }
  }

  const fallback = getFallbackTypeSelection(categoryOptions, subCategoryOptionsMap)
  const fallbackLabel = getTypeLabel(fallback.category, fallback.subCategory, categoryOptions, subCategoryOptionsMap)

  return fallbackLabel || '日常球局 · 双打'
}

const getCostText = (cost: number) => {
  return `${formatCostText(cost)} 元`
}

const buildView = (
  settings: UserSettings,
  categoryOptions: SessionCategoryOption[],
  subCategoryOptionsMap: Record<number, SessionSubCategoryOption[]>,
) => ({
  defaultCourtName: settings.defaultCourtName || '',
  defaultCourtLocation: settings.defaultCourtLocation,
  defaultDurationMinutes: settings.defaultDurationMinutes || 0,
  defaultDurationText: getDurationText(settings.defaultDurationMinutes || 0),
  defaultCategory: settings.defaultCategory || 0,
  defaultSubCategory: settings.defaultSubCategory || 0,
  defaultTypeText: resolveDefaultTypeText(settings.defaultCategory || 0, settings.defaultSubCategory || 0, categoryOptions, subCategoryOptionsMap),
  defaultCost: settings.defaultCost > 0 ? settings.defaultCost : 0,
  defaultCostText: getCostText(settings.defaultCost > 0 ? settings.defaultCost : 0),
})

Page({
  data: {
    loading: true,
    loadFailed: false,
    defaultCourtName: '',
    defaultCourtLocation: null,
    courtLocationDraft: null,
    choosingLocation: false,
    defaultDurationMinutes: 0,
    defaultDurationText: '未设置（默认 120）',
    showCourtEditor: false,
    courtDraft: '',
    isSavingCourt: false,
    showDurationEditor: false,
    durationDraft: '',
    isSavingDuration: false,
    defaultCategory: 0,
    defaultSubCategory: 0,
    defaultTypeText: '日常球局 · 双打',
    categoryOptions: [],
    subCategoryOptionsMap: {},
    configStatus: 'idle',
    showTypeEditor: false,
    typeDraftCategory: 0,
    typeDraftSubCategory: 0,
    typeDraftSubOptions: [],
    isSavingType: false,
    defaultCost: 0,
    defaultCostText: '0 元',
    showCostEditor: false,
    costDraft: '',
    isSavingCost: false,
  } as SettingsData,
  pageAlive: true,
  refreshVersion: 0,
  onShow() {
    if (
      !this.data.choosingLocation
      && !this.data.showCourtEditor
      && !this.data.showDurationEditor
      && !this.data.showTypeEditor
      && !this.data.showCostEditor
      && !this.data.isSavingCourt
      && !this.data.isSavingDuration
      && !this.data.isSavingType
      && !this.data.isSavingCost
    ) this.refreshSettings()
  },
  onUnload() { this.pageAlive = false; this.refreshVersion++ },
  async refreshSettings() {
    if (requireLoginPage()) {
      return
    }

    const version = ++this.refreshVersion
    this.setData({
      loading: true,
      loadFailed: false,
    })
    this.loadSessionConfig()

    try {
      const settings = await getUserSettingsFromApi()
      if (!this.pageAlive || version !== this.refreshVersion) return
      this.setData({
        ...buildView(settings, this.data.categoryOptions, this.data.subCategoryOptionsMap),
        loading: false,
      })
    } catch (error) {
      if (!this.pageAlive || version !== this.refreshVersion) return
      this.setData({
        loading: false,
        loadFailed: true,
      })
      wx.showToast({
        title: error instanceof Error ? error.message : '设置加载失败',
        icon: 'none',
      })
    }
  },
  retrySettings() {
    this.refreshSettings()
  },
  async loadSessionConfig() {
    if (this.data.configStatus === 'loading') {
      return
    }

    this.setData({ configStatus: 'loading' })
    try {
      const config = await getSessionConfigFromApi()
      if (!this.pageAlive) return
      this.setData({
        categoryOptions: config.categories,
        subCategoryOptionsMap: config.subCategoryOptions,
        configStatus: 'ready',
        defaultTypeText: resolveDefaultTypeText(
          this.data.defaultCategory,
          this.data.defaultSubCategory,
          config.categories,
          config.subCategoryOptions,
        ),
      })
    } catch {
      if (this.pageAlive) {
        this.setData({ configStatus: 'error' })
      }
    }
  },
  retrySessionConfig() {
    this.loadSessionConfig()
  },
  prepareCourtDraft() {
    this.refreshVersion++
    this.setData({ courtDraft: this.data.defaultCourtName,
      courtLocationDraft: this.data.defaultCourtLocation ? { ...this.data.defaultCourtLocation } : null })
  },
  openCourtEditor() {
    if (this.data.isSavingCourt || this.data.choosingLocation) return
    this.prepareCourtDraft()
    this.chooseSettingsCourt()
  },
  async chooseSettingsCourt() {
    if (this.data.isSavingCourt || this.data.choosingLocation) return
    this.refreshVersion++
    this.setData({ choosingLocation: true })
    try {
      const result = await chooseCourtLocation(this.data.courtLocationDraft)
      if (!this.pageAlive) return
      if (result.status === 'selected') this.setData({ courtDraft: result.court.courtName,
        courtLocationDraft: result.court.courtLocation, showCourtEditor: true })
      if (result.status === 'failed') {
        showCourtLocationFailure(result)
        this.setData({ showCourtEditor: true })
      }
    } finally {
      if (this.pageAlive) this.setData({ choosingLocation: false })
    }
  },
  clearCourtDraft() {
    if (!this.data.isSavingCourt && !this.data.choosingLocation) this.setData({ courtDraft: '', courtLocationDraft: null })
  },
  closeCourtEditor() {
    if (!this.data.isSavingCourt && !this.data.choosingLocation) this.setData({ showCourtEditor: false })
  },
  async saveCourt() {
    if (this.data.isSavingCourt || this.data.choosingLocation) {
      return
    }

    const courtName = trimCourtText(this.data.courtDraft)
    const message = validateCourt({ courtName, courtLocation: this.data.courtLocationDraft })
    if (message) { wx.showToast({ title: message, icon: 'none' }); return }
    this.setData({ isSavingCourt: true })

    try {
      const settings = await updateUserSettingsFromApi({ defaultCourtName: courtName, defaultCourtLocation: this.data.courtLocationDraft })
      if (!this.pageAlive) return
      this.setData({
        ...buildView(settings, this.data.categoryOptions, this.data.subCategoryOptionsMap),
        showCourtEditor: false,
      })
      wx.showToast({
        title: '已保存',
        icon: 'success',
      })
    } catch (error) {
      if (!this.pageAlive) return
      wx.showToast({
        title: error instanceof Error ? error.message : '保存失败',
        icon: 'none',
      })
    } finally {
      if (this.pageAlive) this.setData({ isSavingCourt: false })
    }
  },
  openDurationEditor() {
    this.setData({
      durationDraft: this.data.defaultDurationMinutes ? `${this.data.defaultDurationMinutes}` : '',
      showDurationEditor: true,
    })
  },
  closeDurationEditor() {
    if (this.data.isSavingDuration) {
      return
    }

    this.setData({
      showDurationEditor: false,
    })
  },
  selectDurationPreset(event: WechatMiniprogram.TouchEvent) {
    const preset = Number(event.currentTarget.dataset.minutes)
    this.setData({
      durationDraft: `${preset}`,
    })
  },
  selectDurationNone() {
    this.setData({
      durationDraft: '',
    })
  },
  onDurationInput(event: InputEvent) {
    this.setData({
      durationDraft: event.detail.value,
    })
  },
  async saveDuration() {
    if (this.data.isSavingDuration) {
      return
    }

    const minutes = Number(this.data.durationDraft) || 0
    if (minutes !== 0 && (!Number.isInteger(minutes) || minutes < 30 || minutes > 600)) {
      wx.showToast({
        title: '时长需为 30~600 的整数分钟',
        icon: 'none',
      })
      return
    }

    this.setData({ isSavingDuration: true })

    try {
      const settings = await updateUserSettingsFromApi({ defaultDurationMinutes: minutes })
      if (!this.pageAlive) return
      this.setData({
        ...buildView(settings, this.data.categoryOptions, this.data.subCategoryOptionsMap),
        showDurationEditor: false,
      })
      wx.showToast({
        title: '已保存',
        icon: 'success',
      })
    } catch (error) {
      if (!this.pageAlive) return
      wx.showToast({
        title: error instanceof Error ? error.message : '保存失败',
        icon: 'none',
      })
    } finally {
      if (this.pageAlive) this.setData({ isSavingDuration: false })
    }
  },
  openTypeEditor() {
    if (this.data.isSavingType) {
      return
    }
    if (this.data.configStatus !== 'ready' || !this.data.categoryOptions.length) {
      if (this.data.configStatus === 'error') {
        wx.showToast({
          title: '类型配置加载失败，请重试',
          icon: 'none',
        })
      }
      return
    }

    const categoryOptions = this.data.categoryOptions
    const fallback = getFallbackTypeSelection(categoryOptions, this.data.subCategoryOptionsMap)
    const currentCategory = this.data.defaultCategory
    const currentSubCategory = this.data.defaultSubCategory
    const categoryValid = categoryOptions.some((option) => option.value === currentCategory)
    const subOptions = categoryValid ? (this.data.subCategoryOptionsMap[currentCategory] || []) : []
    const subValid = subOptions.some((option) => option.value === currentSubCategory)
    const hasPreference = currentCategory > 0 && currentSubCategory > 0 && categoryValid && subValid
    const category = hasPreference ? currentCategory : fallback.category
    const selectedSubOptions = this.data.subCategoryOptionsMap[category] || []
    const subCategory = hasPreference ? currentSubCategory : fallback.subCategory

    this.setData({
      typeDraftCategory: category,
      typeDraftSubCategory: subCategory,
      typeDraftSubOptions: selectedSubOptions,
      showTypeEditor: true,
    })
  },
  closeTypeEditor() {
    if (this.data.isSavingType) {
      return
    }

    this.setData({
      showTypeEditor: false,
    })
  },
  selectTypeDraftCategory(event: WechatMiniprogram.TouchEvent) {
    if (this.data.isSavingType) {
      return
    }
    const category = Number(event.currentTarget.dataset.category)
    const subOptions = this.data.subCategoryOptionsMap[category] || []

    this.setData({
      typeDraftCategory: category,
      typeDraftSubCategory: subOptions[0]?.value || 0,
      typeDraftSubOptions: subOptions,
    })
  },
  selectTypeDraftSubCategory(event: WechatMiniprogram.TouchEvent) {
    if (this.data.isSavingType) {
      return
    }
    const subCategory = Number(event.currentTarget.dataset.subCategory)

    this.setData({
      typeDraftSubCategory: subCategory,
    })
  },
  async saveType() {
    if (this.data.isSavingType) {
      return
    }

    const selectedCategory = this.data.typeDraftCategory
    const selectedSubCategory = this.data.typeDraftSubCategory
    const categoryValid = this.data.categoryOptions.some((option) => option.value === selectedCategory)
    const subCategoryValid = (this.data.subCategoryOptionsMap[selectedCategory] || [])
      .some((option) => option.value === selectedSubCategory)
    if (selectedCategory <= 0 || selectedSubCategory <= 0 || !categoryValid || !subCategoryValid) {
      wx.showToast({
        title: '默认类型无效',
        icon: 'none',
      })
      return
    }
    const payload = isDefaultTypeSelection(selectedCategory, selectedSubCategory)
      ? { defaultCategory: 0, defaultSubCategory: 0 }
      : { defaultCategory: selectedCategory, defaultSubCategory: selectedSubCategory }

    this.setData({ isSavingType: true })

    try {
      const settings = await updateUserSettingsFromApi(payload)
      if (!this.pageAlive) return
      this.setData({
        ...buildView(settings, this.data.categoryOptions, this.data.subCategoryOptionsMap),
        showTypeEditor: false,
      })
      wx.showToast({
        title: '已保存',
        icon: 'success',
      })
    } catch (error) {
      if (!this.pageAlive) return
      wx.showToast({
        title: error instanceof Error ? error.message : '保存失败',
        icon: 'none',
      })
    } finally {
      if (this.pageAlive) this.setData({ isSavingType: false })
    }
  },
  openCostEditor() {
    if (this.data.isSavingCost) {
      return
    }

    this.setData({
      costDraft: this.data.defaultCost > 0 ? formatCostText(this.data.defaultCost) : '0',
      showCostEditor: true,
    })
  },
  closeCostEditor() {
    if (this.data.isSavingCost) {
      return
    }

    this.setData({
      showCostEditor: false,
    })
  },
  selectCostPreset(event: WechatMiniprogram.TouchEvent) {
    if (this.data.isSavingCost) {
      return
    }
    const amount = Number(event.currentTarget.dataset.amount)

    this.setData({
      costDraft: `${amount}`,
    })
  },
  onCostInput(event: InputEvent) {
    if (this.data.isSavingCost) {
      return
    }

    this.setData({
      costDraft: event.detail.value,
    })
  },
  async saveCost() {
    if (this.data.isSavingCost) {
      return
    }

    const rawCost = `${this.data.costDraft || ''}`.trim()
    let cost = 0
    if (rawCost !== '') {
      if (!/^(?:\d+|\d*\.\d{1,2})$/.test(rawCost)) {
        wx.showToast({
          title: '默认花费需在 0-9999.99 元之间，最多两位小数',
          icon: 'none',
        })
        return
      }
      cost = Number(rawCost)
      if (!Number.isFinite(cost) || cost < 0 || cost > 9999.99) {
        wx.showToast({
          title: '默认花费需在 0-9999.99 元之间，最多两位小数',
          icon: 'none',
        })
        return
      }
    }

    this.setData({ isSavingCost: true })

    try {
      const settings = await updateUserSettingsFromApi({ defaultCost: cost })
      if (!this.pageAlive) return
      this.setData({
        ...buildView(settings, this.data.categoryOptions, this.data.subCategoryOptionsMap),
        showCostEditor: false,
      })
      wx.showToast({
        title: '已保存',
        icon: 'success',
      })
    } catch (error) {
      if (!this.pageAlive) return
      wx.showToast({
        title: error instanceof Error ? error.message : '保存失败',
        icon: 'none',
      })
    } finally {
      if (this.pageAlive) this.setData({ isSavingCost: false })
    }
  },
  noop() {},
})
