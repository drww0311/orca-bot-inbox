import { assert, test } from 'orca/testing'
import { STYLES } from './style'

test('uses Orca font tokens with Orca default fallbacks for UI and monospace text', () => {
  assert.match(
    STYLES,
    /--font-sans:\s*var\(--orca-font-sans,\s*"Geist",\s*-apple-system,\s*BlinkMacSystemFont,\s*"Segoe UI",\s*sans-serif\);/
  )
  assert.match(
    STYLES,
    /--font-mono:\s*var\(--orca-font-mono,\s*"SF Mono",\s*SFMono-Regular,\s*ui-monospace,\s*"Cascadia Code",\s*Menlo,\s*Consolas,\s*"Liberation Mono",\s*monospace\);/
  )
  assert.match(STYLES, /body\s*\{[^}]*font-family:\s*var\(--font-sans\);/)
  assert.match(STYLES, /button,\s*input,\s*select,\s*textarea\s*\{\s*font:\s*inherit;\s*letter-spacing:\s*inherit;/)
  assert.match(STYLES, /code,\s*kbd,\s*pre\s*\{\s*font-family:\s*var\(--font-mono\);\s*\}/)
  assert.equal(STYLES.includes('system-ui'), false)
})

test('defines subdued amber confirm-waiting badge for dark and light themes and non-overlapping bot unread dot', () => {
  assert.match(STYLES, /--confirm-fg:/)
  assert.match(STYLES, /--confirm-bg:\s*color-mix\(in srgb,\s*var\(--needs\)/)
  assert.match(STYLES, /--confirm-border:\s*color-mix\(in srgb,\s*var\(--needs\)/)
  assert.match(STYLES, /:root\.light\s*\{[^}]*--confirm-fg:[^}]*--confirm-bg:[^}]*--confirm-border:/)
  assert.match(
    STYLES,
    /\.chip\.confirm\s*\{\s*border-color:\s*var\(--confirm-border\);\s*background:\s*var\(--confirm-bg\);\s*color:\s*var\(--confirm-fg\);\s*\}/
  )
  assert.match(STYLES, /\.confirm-note\s*\{[^}]*background:\s*var\(--confirm-bg\);/)
  // bot strip keeps spacing between tiles (one line that scrolls sideways) and anchors the blue unread dot cleanly on the avatar's bottom-right corner
  assert.match(STYLES, /\.bots\s*\{[^}]*gap:\s*4px;[^}]*overflow-x:\s*auto;/)
  assert.match(
    STYLES,
    /\.bot-avatar\s*\{\s*position:\s*relative;\s*display:\s*block;\s*width:\s*26px;\s*height:\s*26px;\s*\}/
  )
  assert.match(STYLES, /\.bot \.count\s*\{[^}]*top:\s*-2px;\s*right:\s*-2px;/)
  assert.match(STYLES, /\.bot \.unread-dot\s*\{[^}]*bottom:\s*-1px;\s*right:\s*-1px;[^}]*background:\s*var\(--fresh\);/)
  assert.match(
    STYLES,
    /\.bot:hover \.unread-dot,\s*\.bot\[aria-pressed="true"\] \.unread-dot\s*\{[^}]*var\(--hover-solid\);/
  )
  // row unread dot uses the same single blue token (--fresh)
  assert.match(STYLES, /\.fresh\s*\{[^}]*background:\s*var\(--fresh\);/)
})

test('defines subdued Updates tone distinct from needs_you for both dark and light themes', () => {
  assert.match(STYLES, /--updates:\s*#[0-9a-fA-F]{3,8};/)
  assert.match(STYLES, /:root\.light\s*\{[^}]*--updates:\s*#[0-9a-fA-F]{3,8};/)
  assert.match(STYLES, /\.dot\.updates\s*\{\s*background:\s*var\(--updates\);\s*\}/)
})

test('matches Orca Home row layout: aligned #number column, 13px title, and hover quickbar swap', () => {
  assert.match(STYLES, /\.row-number\s*\{[^}]*--bot-item-number-chars[^}]*font-size:\s*13px;/)
  assert.match(STYLES, /\.item \.title\s*\{[^}]*font-size:\s*13px;[^}]*font-weight:\s*400;/)
  assert.match(STYLES, /\.avatar\.round\s*\{\s*border-radius:\s*999px;\s*\}/)
  assert.match(STYLES, /li\.triage:hover \.row-meta[^{]*\{\s*visibility:\s*hidden;\s*\}/)
})
