// Makes the lacquer reds themeable: in every <style> block of src/**/*.vue and in src/**/*.css,
// "#a3241a" becomes "var(--lac-a3241a, #a3241a)". Same look without a theme; src/themes.ts sets the
// variables to shifted colors for other themes. Safe to run again (already wrapped colors are skipped).
// Prints the list of reds; keep LACQUER_COLORS in src/themes.ts equal to it.
//   node scripts/theme-vars.mjs          (rewrite)
//   node scripts/theme-vars.mjs --check  (only list)
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../src')
const check = process.argv.includes('--check')

const files = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.(vue|css)$/.test(entry.name)) files.push(full)
  }
}
walk(root)

// Reds that mean something and stay red in every theme: errors / delete / reject (#8f1d1d is --danger),
// the required-field star, and the red lanterns of the 3D house.
const KEEP_RED = new Set(['8f1d1d', 'b3261e', 'b42318', '8a1c12', '9b2a1c', 'e2452c'])

/** A lacquer red: red hue, saturated, dark to medium */
const isLacquer = (hex) => {
  if (KEEP_RED.has(hex)) return false
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min || max !== r) return false
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = ((g - b) / d + (g < b ? 6 : 0)) * 60
  return (h <= 16 || h >= 345) && s >= 0.45 && l >= 0.08 && l <= 0.58
}

const found = new Set()
const HEX = /(var\(--lac-[0-9a-f]{6}, )?#([0-9a-fA-F]{6})\b/g
const rewrite = (css) =>
  css.replace(HEX, (match, wrapped, hex) => {
    const lower = hex.toLowerCase()
    if (!isLacquer(lower)) return match
    found.add(lower)
    return wrapped ? match : `var(--lac-${lower}, #${lower})`
  })

let changed = 0
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  const next = file.endsWith('.css')
    ? rewrite(text)
    : text.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_, open, css, close) => open + rewrite(css) + close)
  if (next !== text) {
    changed += 1
    if (!check) fs.writeFileSync(file, next)
  }
}

console.log(`${check ? 'would change' : 'changed'} ${changed} file(s)`)
console.log(JSON.stringify([...found].sort()))
