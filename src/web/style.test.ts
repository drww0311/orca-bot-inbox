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
