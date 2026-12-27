const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const file = path.join(__dirname, '../miniprogram/components/navigation-bar/navigation-bar.ts')
const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})

function mount(wx) {
  let config
  let retry
  vm.runInNewContext(outputText, {
    wx,
    Component(value) { config = value },
    setTimeout(fn) { retry = fn; return 1 },
    clearTimeout() { retry = undefined },
  })
  const bar = {
    ...config.methods,
    data: { ...config.data, delta: 1 },
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent() {},
  }
  config.lifetimes.attached.call(bar)
  config.lifetimes.ready.call(bar)
  return {
    bar,
    resize: () => config.pageLifetimes.resize.call(bar),
    detach: () => config.lifetimes.detached.call(bar),
    flushRetry() {
      const callback = retry
      retry = undefined
      callback?.()
      return !!callback
    },
  }
}

// 鸿蒙截图按 3 倍像素比模拟。状态栏和胶囊的坐标都从屏幕顶部算起。
const menu = { left: 994 / 3, top: 151 / 3, bottom: 82, height: 95 / 3 }
const phone = {
  getWindowInfo: () => ({ windowWidth: 440, statusBarHeight: 44, safeArea: { top: 44 } }),
  getDeviceInfo: () => ({ platform: 'ohos' }),
  getMenuButtonBoundingClientRect: () => menu,
}
function checkPhone({ topInset, barHeight, menuSpace }) {
  assert.ok(topInset >= 44 && topInset <= 45)
  assert.ok(barHeight >= 44 && topInset + barHeight >= menu.bottom)
  assert.ok(440 - menuSpace <= menu.left)
  assert.ok(440 - 2 * menuSpace >= 140, 'center slot retains room for the filter')
}
const harmony = mount(phone)
checkPhone(harmony.bar.data)
assert.equal(harmony.flushRetry(), false)
checkPhone(mount({ ...phone, getWindowInfo: () => ({ windowWidth: 440, statusBarHeight: 0 }) }).bar.data)
checkPhone(mount({ ...phone, getMenuButtonBoundingClientRect: () => ({ ...menu, height: 0 }) }).bar.data)
checkPhone(mount({ ...phone, getMenuButtonBoundingClientRect: () => ({ ...menu, top: 0 }) }).bar.data)

const unavailable = () => { throw new Error('not ready') }
const legacy = mount({
  getWindowInfo: unavailable,
  getSystemInfoSync: () => ({ windowWidth: 320, safeArea: { top: 20 }, platform: 'ios' }),
  getMenuButtonBoundingClientRect: unavailable,
})
assert.equal(legacy.bar.data.topInset + legacy.bar.data.barHeight, 64)
legacy.detach()
assert.equal(legacy.flushRetry(), false, 'unmounted components must not retry')
for (const wx of [{}, {
  getWindowInfo: () => ({ windowWidth: 0, statusBarHeight: -1, safeArea: { top: Infinity } }),
  getMenuButtonBoundingClientRect: () => ({ left: 0, top: 9999, height: NaN }),
}]) {
  const { bar } = mount(wx)
  assert.ok(bar.data.topInset > 0 && bar.data.topInset <= bar.data.barHeight)
  assert.ok(bar.data.menuSpace > 0 && bar.data.menuSpace < 120)
}

const late = { getWindowInfo: () => ({}), getMenuButtonBoundingClientRect: () => ({ left: 0, top: 0, height: 0 }) }
const pending = mount(late)
Object.assign(late, phone)
assert.equal(pending.flushRetry(), true)
checkPhone(pending.bar.data)
assert.equal(pending.flushRetry(), false)
Object.assign(late, {
  getWindowInfo: () => ({ windowWidth: 360, statusBarHeight: 28, safeArea: { top: 28 } }),
  getDeviceInfo: () => ({ platform: 'android' }),
  getMenuButtonBoundingClientRect: () => ({ left: 260, top: 36, height: 32 }),
})
pending.resize()
assert.equal(pending.bar.data.topInset + pending.bar.data.barHeight, 76, 'reserve the status bar only once')
assert.ok(360 - pending.bar.data.menuSpace <= 260)
console.log('Navigation safe area, capsule, fallback, retry and resize checks passed')
