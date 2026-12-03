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
  // count sits at top-right; unread dot sits at bottom-right so they never overlap
  assert.match(STYLES, /\.bot \.count\s*\{[^}]*top:\s*-2px;\s*right:\s*-3px;/)
  assert.match(STYLES, /\.bot \.unread-dot\s*\{[^}]*bottom:\s*1px;\s*right:\s*1px;[^}]*background:\s*var\(--fresh\);/)
})
