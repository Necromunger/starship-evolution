import { rng } from './sim.js'

// Stationary distant dust behind the moving, nearby star field.
export function sky(canvas) {
  const random = rng(90210)
  const n = Float32Array.from({ length: 65536 }, random)
  function noise(x, y) {
    const ix = Math.floor(x),
      iy = Math.floor(y)
    let a = x - ix,
      b = y - iy
    a = a * a * (3 - 2 * a)
    b = b * b * (3 - 2 * b)
    const i = ix + 256 * iy
    return (
      (n[i & 65535] * (1 - a) + n[(i + 1) & 65535] * a) * (1 - b) +
      (n[(i + 256) & 65535] * (1 - a) + n[(i + 257) & 65535] * a) * b
    )
  }
  function cloud(x, y) {
    let c = 0,
      s = 0.51
    for (let k = 0; k < 8; k++) {
      c += noise(x, y) * s
      const t = x * 1.67 + y * 1.21
      y = y * 1.67 - x * 1.21
      x = t
      s *= 0.51
    }
    return c
  }
  const W = (canvas.width = 1920),
    H = (canvas.height = 1200)
  const ctx = canvas.getContext('2d')
  const small = document.createElement('canvas')
  small.width = W / 2
  small.height = H / 2
  const c = small.getContext('2d'),
    field = c.createImageData(W / 2, H / 2)
  for (let i = 0; i < (W * H) / 4; i++) {
    const x = (i % (W / 2)) / (W / 2),
      y = Math.floor(i / (W / 2)) / (H / 2)
    const u = 4 * x + 21,
      v = 4 * y
    const warp = noise(u, v)
    const band = y + 0.68 * x - 0.75 + 0.24 * (warp - 0.5)
    const gas = cloud(u * 1.6 + warp, v * 2.6 + warp)
    const dust = cloud(u * 3 + gas * 2, v * 4 + gas * 3)
    const f = Math.exp(-band * band * 26)
    const glow = (f + 0.085) * Math.pow(gas * 1.8, 3) * Math.pow(dust * 1.6, 2)
    const light = 7 * gas + 10 * f + random() * 2
    const purple = noise(u * 2 + 13, v * 2)
    field.data[i * 4] = 2 + light * 0.4 + glow * (8 + purple * 13)
    field.data[i * 4 + 1] = 6 + light * 0.68 + glow * (22 - 6 * purple)
    field.data[i * 4 + 2] = 14 + light + glow * 38
    field.data[i * 4 + 3] = 255
  }
  c.putImageData(field, 0, 0)
  ctx.drawImage(small, 0, 0, W, H)
  for (let i = 0; i < 5300; i++) {
    const x = random() * W,
      y = random() * H,
      size = Math.pow(random(), 7)
    ctx.fillStyle = ['#b2d6ff', '#fcfdff', '#a6beff', '#ffdfbe'][Math.floor(random() * 4)]
    ctx.globalAlpha = 0.12 + 0.75 * random()
    ctx.beginPath()
    ctx.arc(x, y, 0.34 + size * 0.94, 0, Math.PI * 2)
    ctx.fill()
    if (size > 0.92) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 8)
      glow.addColorStop(0, '#d0e4ff')
      glow.addColorStop(0.2, '#8dc1ff55')
      glow.addColorStop(1, '#4587ff00')
      ctx.fillStyle = glow
      ctx.fillRect(x - 8, y - 8, 16, 16)
    }
  }
}
