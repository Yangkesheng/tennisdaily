interface WindowInfo {
  windowWidth?: number
  screenWidth?: number
  statusBarHeight?: number
  safeArea?: { top?: number }
}

interface DeviceInfo {
  platform: string
}

interface SystemInfoCompat extends WindowInfo, DeviceInfo {}

interface WxInfoCompat {
  getWindowInfo?: () => WindowInfo
  getDeviceInfo?: () => DeviceInfo
  getSystemInfoSync?: () => SystemInfoCompat
}

const DEFAULT_BAR_HEIGHT = 44
const DEFAULT_MENU_SPACE = 104

// 部分客户端首帧取不到窗口或胶囊，单个接口异常不应影响其他测量。
const readInfo = <T>(read: () => T): T | undefined => {
  try {
    return read()
  } catch {
    return undefined
  }
}

const validSize = (value: number | undefined, min: number, max: number) =>
  value !== undefined && Number.isFinite(value) && value >= min && value <= max ? value : 0

const windowInset = (info?: WindowInfo) => Math.max(
  validSize(info?.statusBarHeight, 0, 100),
  validSize(info?.safeArea?.top, 0, 100),
)

const measureNavigation = () => {
  const api = wx as unknown as WxInfoCompat
  const info = readInfo(() => api.getWindowInfo?.())
  const device = readInfo(() => api.getDeviceInfo?.())
  const menu = readInfo(() => wx.getMenuButtonBoundingClientRect())
  const width = validSize(info?.windowWidth, 200, 8192)
  const inset = windowInset(info)
  const legacy = !width || !inset || !device?.platform ? readInfo(() => api.getSystemInfoSync?.()) : undefined
  const windowWidth = width || validSize(legacy?.windowWidth, 200, 8192)
    || validSize(info?.screenWidth || legacy?.screenWidth, 200, 8192)
  const platform = device?.platform || legacy?.platform
  const statusHeight = inset || windowInset(legacy)

  // 状态栏、安全区、胶囊均从屏幕顶端量起。对齐胶囊中心，同时保证整行在状态栏下方。
  const top = validSize(menu?.top, 1, 128)
  const bottom = validSize(menu?.bottom, 1, 192)
  const menuHeight = validSize(menu?.height, 16, 64) || (top && validSize(bottom - top, 16, 64))
  const menuTop = top || (menuHeight && validSize(bottom - menuHeight, 1, 128))
  const barHeight = Math.max(platform === 'android' ? 48 : DEFAULT_BAR_HEIGHT, menuHeight + 8)
  const alignedTop = menuTop && menuHeight ? menuTop - (barHeight - menuHeight) / 2 : menuTop
  // 移动端没有任何有效读数时，暂留一行导航高度，待布局完成后重测。
  const fallbackTop = platform === 'windows' || platform === 'mac' ? 0 : barHeight
  const topInset = statusHeight || menuTop ? Math.max(statusHeight, Math.ceil(alignedTop)) : fallbackTop
  const rightSpace = validSize(windowWidth - (menu?.left || 0), 44, Math.min(180, windowWidth / 2))
  const menuSpace = rightSpace ? Math.ceil(rightSpace) + 4 : DEFAULT_MENU_SPACE
  return { topInset, barHeight, menuSpace, measured: !!(menuTop && menuHeight && rightSpace) }
}

Component({
  options: {
    multipleSlots: true // 在组件定义时的选项中启用多slot支持
  },
  /**
   * 组件的属性列表
   */
  properties: {
    extClass: {
      type: String,
      value: ''
    },
    title: {
      type: String,
      value: ''
    },
    background: {
      type: String,
      value: ''
    },
    color: {
      type: String,
      value: ''
    },
    back: {
      type: Boolean,
      value: true
    },
    loading: {
      type: Boolean,
      value: false
    },
    homeButton: {
      type: Boolean,
      value: false,
    },
    hasRightSlot: {
      // 右侧槽位有操作按钮时收紧左侧占位，给标题留出单行空间
      type: Boolean,
      value: false
    },
    animated: {
      // 显示隐藏的时候opacity动画效果
      type: Boolean,
      value: true
    },
    show: {
      // 显示隐藏导航，隐藏的时候navigation-bar的高度占位还在
      type: Boolean,
      value: true,
      observer: '_showChange'
    },
    // back为true的时候，返回的页面深度
    delta: {
      type: Number,
      value: 1
    },
  },
  /**
   * 组件的初始数据
   */
  data: {
    displayStyle: '',
    topInset: 0,
    barHeight: DEFAULT_BAR_HEIGHT,
    menuSpace: DEFAULT_MENU_SPACE,
    retryTimer: 0,
  },
  lifetimes: {
    attached() {
      this.updateLayout()
    },
    ready() {
      this.refreshLayout()
    },
    detached() {
      clearTimeout(this.data.retryTimer)
    },
  },
  pageLifetimes: {
    resize() {
      this.refreshLayout()
    },
  },
  /**
   * 组件的方法列表
   */
  methods: {
    updateLayout() {
      const { topInset, barHeight, menuSpace, measured } = measureNavigation()
      if (topInset !== this.data.topInset || barHeight !== this.data.barHeight || menuSpace !== this.data.menuSpace) {
        this.setData({ topInset, barHeight, menuSpace })
      }
      return measured
    },
    refreshLayout() {
      clearTimeout(this.data.retryTimer)
      if (!this.updateLayout()) {
        this.setData({ retryTimer: setTimeout(() => this.updateLayout(), 120) })
      }
    },
    _showChange(show: boolean) {
      const animated = this.data.animated
      let displayStyle = ''
      if (animated) {
        displayStyle = `opacity: ${
          show ? '1' : '0'
        };transition:opacity 0.5s;`
      } else {
        displayStyle = `display: ${show ? '' : 'none'}`
      }
      this.setData({
        displayStyle
      })
    },
    back() {
      const data = this.data
      if (data.delta) {
        wx.navigateBack({
          delta: data.delta
        })
      }
      this.triggerEvent('back', { delta: data.delta }, {})
    }
  },
})
