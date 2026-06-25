/**
 * Generates PWA icons as PNG files using only Node.js built-ins.
 * Run: node scripts/gen-icons.mjs
 * Output: public/icons/icon-{180,192,512}.png
 *
 * Icon design: dark clock face showing 5:00 (workday end)
 *   background #121212, ring #f0f0f0, minute hand #4fc3f7 (accent)
 */
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dirname, '..', 'public', 'icons')
mkdirSync(OUT, { recursive: true })

// ── PNG encoder ───────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let v = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) v = CRC_TABLE[(v ^ buf[i]) & 0xFF] ^ (v >>> 8)
  return (v ^ 0xFFFFFFFF) >>> 0
}

function u32be(n) {
  return Buffer.from([(n >>> 24) & 0xFF, (n >>> 16) & 0xFF, (n >>> 8) & 0xFF, n & 0xFF])
}

function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii')
  const d = Buffer.isBuffer(data) ? data : Buffer.from(data)
  return Buffer.concat([u32be(d.length), t, d, u32be(crc32(Buffer.concat([t, d])))])
}

function encodePNG(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8   // bit depth
  ihdr[9] = 6   // color type: RGBA

  const bpr = size * 4  // bytes per row
  const raw = Buffer.alloc(size * (bpr + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (bpr + 1)] = 0  // filter: None
    rgba.copy(raw, y * (bpr + 1) + 1, y * bpr, (y + 1) * bpr)
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

// ── Pixel canvas ──────────────────────────────────────────────────────────────

function createCanvas(size) {
  const buf = Buffer.alloc(size * size * 4)  // RGBA, transparent

  function px(x, y, r, g, b, a) {
    const xi = Math.round(x), yi = Math.round(y)
    if (xi < 0 || xi >= size || yi < 0 || yi >= size || a <= 0) return
    const i = (yi * size + xi) * 4
    const sa = a / 255, da = buf[i + 3] / 255
    const oa = sa + da * (1 - sa)
    if (oa < 0.001) return
    buf[i]     = Math.round((r * sa + buf[i]     * da * (1 - sa)) / oa)
    buf[i + 1] = Math.round((g * sa + buf[i + 1] * da * (1 - sa)) / oa)
    buf[i + 2] = Math.round((b * sa + buf[i + 2] * da * (1 - sa)) / oa)
    buf[i + 3] = Math.round(oa * 255)
  }

  return {
    buf,

    fillAll(r, g, b) {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) px(x, y, r, g, b, 255)
    },

    fillCircle(cx, cy, rad, r, g, b, a = 255) {
      const lo = Math.floor(cy - rad - 1), hi = Math.ceil(cy + rad + 1)
      for (let y = lo; y <= hi; y++) {
        for (let x = Math.floor(cx - rad - 1); x <= Math.ceil(cx + rad + 1); x++) {
          const d = Math.hypot(x - cx, y - cy)
          if (d <= rad + 0.5)
            px(x, y, r, g, b, Math.round(Math.min(1, rad + 0.5 - d) * a))
        }
      }
    },

    strokeCircle(cx, cy, rad, thick, r, g, b, a = 255) {
      const inner = rad - thick
      for (let y = Math.floor(cy - rad - 1); y <= Math.ceil(cy + rad + 1); y++) {
        for (let x = Math.floor(cx - rad - 1); x <= Math.ceil(cx + rad + 1); x++) {
          const d = Math.hypot(x - cx, y - cy)
          if (d > inner - 0.5 && d <= rad + 0.5)
            px(x, y, r, g, b, Math.round(Math.min(1, Math.min(d - inner + 0.5, rad + 0.5 - d)) * a))
        }
      }
    },

    drawLine(x1, y1, x2, y2, thick, r, g, b, a = 255) {
      const dx = x2 - x1, dy = y2 - y1
      const len = Math.hypot(dx, dy) || 1
      const hw = thick / 2, pad = hw + 1
      for (let y = Math.floor(Math.min(y1, y2) - pad); y <= Math.ceil(Math.max(y1, y2) + pad); y++) {
        for (let x = Math.floor(Math.min(x1, x2) - pad); x <= Math.ceil(Math.max(x1, x2) + pad); x++) {
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (len * len)))
          const d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
          if (d < hw + 0.5)
            px(x, y, r, g, b, Math.round(Math.min(1, hw + 0.5 - d) * a))
        }
      }
    },
  }
}

// ── Icon design ───────────────────────────────────────────────────────────────
// Clock face showing 5:00 (workday end / overtime threshold)
// Colors match app design tokens: bg=#121212, accent=#4fc3f7

function drawIcon(size) {
  const c = createCanvas(size)
  const cx = size / 2, cy = size / 2
  const s = size / 512  // scale to 512-unit space

  // Background: --bg #121212
  c.fillAll(18, 18, 18)

  // Clock face fill: --surface2 #2a2a2a
  c.fillCircle(cx, cy, 200 * s, 42, 42, 42)

  // Clock ring: off-white
  c.strokeCircle(cx, cy, 200 * s, 18 * s, 240, 240, 240)

  // Hour marks at 12, 3, 6, 9
  for (const h of [0, 3, 6, 9]) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2
    const r1 = 157 * s, r2 = 182 * s
    c.drawLine(
      cx + Math.cos(a) * r1, cy + Math.sin(a) * r1,
      cx + Math.cos(a) * r2, cy + Math.sin(a) * r2,
      10 * s, 220, 220, 220
    )
  }

  // Hour hand → 5 o'clock (150° clockwise from top)
  const hourAngle = (5 / 12) * Math.PI * 2 - Math.PI / 2
  c.drawLine(cx, cy,
    cx + Math.cos(hourAngle) * 115 * s,
    cy + Math.sin(hourAngle) * 115 * s,
    18 * s, 240, 240, 240)

  // Minute hand → 12 o'clock (straight up) in accent blue #4fc3f7
  c.drawLine(cx, cy,
    cx,
    cy - 158 * s,
    14 * s, 79, 195, 247)

  // Center dot
  c.fillCircle(cx, cy, 16 * s, 240, 240, 240)
  c.fillCircle(cx, cy,  9 * s, 79, 195, 247)

  return c.buf
}

// ── Generate ──────────────────────────────────────────────────────────────────

for (const size of [180, 192, 512]) {
  const rgba = drawIcon(size)
  const png  = encodePNG(size, rgba)
  const file = join(OUT, `icon-${size}.png`)
  writeFileSync(file, png)
  console.log(`✓ icon-${size}.png  (${(png.length / 1024).toFixed(1)} KB)`)
}
