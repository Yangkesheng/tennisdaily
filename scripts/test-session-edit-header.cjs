const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const pageDir = path.join(root, 'miniprogram/pages/session-edit')
const wxml = fs.readFileSync(path.join(pageDir, 'session-edit.wxml'), 'utf8')
const css = fs.readFileSync(path.join(pageDir, 'session-edit.wxss'), 'utf8')

const heroStart = wxml.indexOf('<view class="edit-hero">')
const heroEnd = wxml.indexOf('<view class="field-group">', heroStart)
assert.ok(heroStart >= 0 && heroEnd > heroStart, 'edit hero sits above the form fields')
const hero = wxml.slice(heroStart, heroEnd)
assert.match(hero, /<text class="edit-title">\{\{titleText\}\}<\/text>/, 'hero keeps the title on the left')
const buttonTag = hero.match(/<button[^>]*class="record-preferences-link"[^>]*>/)?.[0] || ''
assert.ok(buttonTag, 'record preferences button lives in the edit hero')
assert.match(buttonTag, /wx:if="\{\{!sessionId\}\}"/, 'button only shows when creating a session')
assert.match(buttonTag, /hover-class="control-pressed"/, 'button keeps the shared pressed feedback class')
assert.match(buttonTag, /disabled="\{\{saving \|\| choosingLocation \|\| settingsStatus === 'loading'\}\}"/, 'button keeps existing disable conditions')
assert.match(buttonTag, /bindtap="goRecordPreferences"/, 'button keeps the preferences navigation handler')
assert.ok(hero.indexOf('class="edit-title"') < hero.indexOf('class="record-preferences-link"'), 'button is placed after the title')
const buttonLabel = hero.match(/<button[^>]*class="record-preferences-link"[^>]*>([\s\S]*?)<\/button>/)?.[1] || ''
assert.match(buttonLabel, /<view class="record-preferences-label">记录偏好 ›<\/view>/)
assert.ok(!/\p{Extended_Pictographic}/u.test(buttonLabel), 'button label uses no emoji')

const heroRule = css.match(/\.edit-hero\s*\{[^}]*\}/)?.[0] || ''
assert.match(heroRule, /display:\s*flex/)
assert.match(heroRule, /flex-wrap:\s*nowrap/, 'title and button stay on one row')
assert.match(heroRule, /align-items:\s*center/, 'title and button share a vertical center')
assert.match(heroRule, /justify-content:\s*space-between/)
assert.match(heroRule, /gap:\s*16rpx/, 'button never touches the title')

const buttonRule = css.match(/\.edit-page\s+\.record-preferences-link\s*\{[^}]*\}/)?.[0] || ''
assert.ok(buttonRule, 'page-level button rule beats WeChat default button styling')
assert.match(buttonRule, /flex:\s*none/, 'button is not squeezed by the title')
assert.match(buttonRule, /width:\s*auto/, 'button width is not locked to WeChat default width')
assert.match(buttonRule, /min-height:\s*44px/, 'button keeps a 44px touch target even on small screens')
assert.match(buttonRule, /min-width:\s*44px/)
assert.match(buttonRule, /margin:\s*0 0 0 auto/, 'resets default auto margins and pins button to the right')
assert.match(buttonRule, /padding:\s*0;/, 'button adds no space around the label')
assert.match(buttonRule, /box-sizing:\s*border-box/)
assert.match(buttonRule, /background:\s*transparent/, 'the full touch target stays invisible')
assert.match(buttonRule, /align-items:\s*center/)
assert.match(css, /\.edit-page\s+\.record-preferences-link::after\s*\{\s*border:\s*none;\s*\}/, 'removes WeChat button default border')

const labelRule = css.match(/\.record-preferences-label\s*\{[^}]*\}/)?.[0] || ''
assert.match(labelRule, /padding:\s*8rpx 16rpx/, 'glass fits around the label')
assert.match(labelRule, /border-radius:\s*18rpx/)
assert.match(labelRule, /background:\s*rgba\(255,\s*255,\s*255,\s*0\.55\)/, 'glass background matches page controls')
assert.match(labelRule, /box-shadow:\s*inset 0 0 0 1rpx rgba\(255,\s*255,\s*255,\s*0\.8\)/, 'inset stroke matches page cards')
assert.match(labelRule, /backdrop-filter:\s*blur\(20px\)/, 'glass blur matches page cards')
assert.match(labelRule, /color:\s*#2b61b3/, 'button uses the primary blue')
assert.match(labelRule, /font-size:\s*26rpx/, 'button font size matches field labels')
assert.match(labelRule, /font-weight:\s*700/)
assert.match(labelRule, /line-height:\s*36rpx/)
assert.match(labelRule, /white-space:\s*nowrap/, 'button text never wraps')
assert.match(labelRule, /transition:[^;]*transform[^;]*;/, 'press scale transition is declared')

const pressedRule = css.match(/\.edit-page\s+\.record-preferences-link\.control-pressed\s*\{[^}]*\}/)?.[0] || ''
assert.ok(pressedRule, 'pressed feedback rule exists')
assert.match(pressedRule, /opacity:\s*0\.72/)
assert.match(css, /\.record-preferences-link\.control-pressed\s+\.record-preferences-label\s*\{\s*transform:\s*scale\(0\.97\)/, 'press scales only the glass label')

const disabledRule = css.match(/\.edit-page\s+\.record-preferences-link\[disabled\]\s*\{[^}]*\}/)?.[0] || ''
assert.ok(disabledRule, 'disabled state rule exists')
assert.match(disabledRule, /background:\s*transparent/, 'disabled state keeps the same compact surface')
assert.match(disabledRule, /opacity:\s*0\.45/, 'disabled state visibly dims')

const titleRule = css.match(/\.edit-title\s*\{[^}]*\}/)?.[0] || ''
assert.match(titleRule, /flex:\s*1/)
assert.match(titleRule, /min-width:\s*0/)
assert.match(titleRule, /white-space:\s*nowrap/, 'title stays on one line')

// Layout simulation at 320px and 375px: 750rpx maps to viewport width.
// CJK glyphs are approximated as 1em; the label is "记录偏好 ›" (4 CJK + space + chevron).
const pagePaddingRpx = 28 * 2
const titleText = '编辑记录'
const titleFontRpx = 64
const titleWidthRpx = titleText.length * titleFontRpx
const buttonFontRpx = 26
const buttonLabelWidthRpx = 4 * buttonFontRpx + 0.5 * buttonFontRpx + 0.5 * buttonFontRpx
const buttonWidthRpx = buttonLabelWidthRpx + 16 * 2
const gapRpx = 16

for (const viewportPx of [320, 375]) {
  const rpxToPx = viewportPx / 750
  const contentWidthRpx = 750 - pagePaddingRpx
  const usedRpx = titleWidthRpx + gapRpx + buttonWidthRpx
  assert.ok(usedRpx <= contentWidthRpx, `hero content fits at ${viewportPx}px (${usedRpx}rpx <= ${contentWidthRpx}rpx)`)
  const freeRpx = contentWidthRpx - usedRpx
  assert.ok(freeRpx * rpxToPx >= 8, `title keeps breathing room at ${viewportPx}px`)
  assert.ok(buttonWidthRpx <= contentWidthRpx * 0.25, `button stays a secondary chip at ${viewportPx}px`)
}

console.log('session-edit header checks passed')
