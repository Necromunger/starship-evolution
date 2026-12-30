import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { faces, mounts, rng, weapons } from './sim.js'

export const colors = ['#38dafa', '#ff893e']
const forward = new T.Vector3(0, 0, 1)

function texture(paint, w = 256, h = 256) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d'), w, h)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
const spot = texture((ctx) => {
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, color] of [
    [0, '#fff'],
    [0.1, '#ffffffbb'],
    [0.28, '#ffffff4a'],
    [0.6, '#ffffff13'],
    [1, '#ffffff00'],
  ])
    g.addColorStop(at, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
})
export function halo(color, size) {
  const spr = new T.Sprite(
    new T.SpriteMaterial({
      color,
      map: spot,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  spr.scale.setScalar(size)
  return spr
}

function plating(id, cols, rows) {
  const random = rng(2431)
  return texture(
    (ctx) => {
      ctx.fillStyle = '#111929'
      ctx.fillRect(0, 0, cols * 128, rows * 128)
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          ctx.save()
          ctx.translate(i * 128, j * 128)
          const r = random()
          const paint = id ? ['#eb7332', '#ff9a49', '#ff8041'] : ['#1695c7', '#28cef0', '#247ea9']
          ctx.fillStyle = r < 0.18 ? '#485869' : '#8f9cab'
          ctx.beginPath()
          ctx.roundRect(2, 2, 124, 124, 9)
          ctx.fill()
          ctx.fillStyle =
            r < 0.18 ? '#344154' : r < 0.36 ? paint[(i + j) % 3] : r < 0.7 ? '#c7d4df' : '#e9edf2'
          ctx.fillRect(4, 4, 118, 116)
          ctx.fillStyle = '#ffffff90'
          ctx.fillRect(5, 4, 116, 3)
          ctx.fillStyle = '#111e30'
          for (const x of [10, 113]) for (const y of [11, 111]) ctx.fillRect(x, y, 4, 4)
          ctx.fillRect(27, 6, 34, 6)
          ctx.fillRect(61, 113, 44, 8)
          if (random() < 0.38) {
            for (let k = 0; k < 6; k++) ctx.fillRect(46, 30 + k * 11, 67, 7)
          } else {
            ctx.fillStyle = '#29324455'
            ctx.fillRect(26, 58, 2, 60)
            ctx.fillRect(5, 58, 21, 2)
            ctx.fillStyle = paint[1]
            ctx.fillRect(6, 22, 115, 12)
          }
          ctx.restore()
        }
    },
    cols * 128,
    rows * 128,
  )
}
function add(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
function box(parent, mat, w, h, d, x, y, z) {
  return add(parent, new T.BoxGeometry(w, h, d), mat, x, y, z)
}
function ring(parent, mat, r, h, z) {
  const m = add(parent, new T.CylinderGeometry(r, r, h, 24), mat, 0, 0, z)
  m.rotation.x = Math.PI / 2
  return m
}
export function model(s) {
  const group = new T.Group(),
    jets = [],
    turrets = []
  const color = colors[s.id]
  const lit = new T.MeshBasicMaterial({ color })
  const white = new T.MeshBasicMaterial({ color: s.id ? '#fff1cf' : '#d7ffff' })
  const dark = new T.MeshStandardMaterial({ color: 0x273345, metalness: 0.52, roughness: 0.55 })
  const rim = new T.MeshStandardMaterial({ color: 0x8391a2, metalness: 0.38 })
  const accent = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 })
  const { x, y, z } = s.size
  const skin = (w, h) =>
    new T.MeshStandardMaterial({
      map: plating(s.id, Math.max(1, Math.round(w / 1.34)), Math.max(1, Math.round(h / 1.34))),
      metalness: 0.23,
      roughness: 0.55,
    })
  const shape = s.d.shape
  if (shape === 'Box') {
    const bevel = Math.min(0.14, x * 0.1, y * 0.1, z * 0.1)
    add(group, new RoundedBoxGeometry(x, y, z, 1, bevel), [
      skin(z, y),
      skin(z, y),
      skin(x, z),
      skin(x, z),
      skin(x, y),
      skin(x, y),
    ])
    // External rails and illuminated identification bands.
    for (const normal of Object.values(faces)) {
      const plane = new T.Group()
      group.add(plane)
      plane.quaternion.setFromUnitVectors(forward, normal)
      const w = normal.x ? z : x,
        h = normal.y ? z : y
      plane.position.copy(normal).multiply(s.half)
      for (const sign of [-1, 1]) {
        box(plane, dark, w - 0.09, 0.12, 0.095, 0, sign * (h / 2 - 0.13), 0)
        box(plane, lit, w * 0.75, 0.047, 0.102, 0, sign * (h / 2 - 0.13), 0)
        box(plane, dark, 0.13, h - 0.14, 0.09, sign * (w / 2 - 0.13), 0, 0)
        for (const j of [-1, 1])
          box(plane, accent, 0.27, 0.23, 0.13, sign * (w / 2 - 0.18), j * (h / 2 - 0.18), 0)
      }
      if (!normal.z) {
        box(plane, dark, w * 0.21, h - 0.08, 0.06, -w * 0.14, 0, 0.018)
        box(plane, accent, w * 0.13, h - 0.08, 0.08, -w * 0.14, 0, 0.018)
        box(plane, lit, w * 0.021, h - 0.08, 0.082, -w * 0.075, 0, 0.018)
      }
    }
  } else if (shape === 'Sphere') {
    add(group, new T.SphereGeometry(y / 2, 64, 40), skin(Math.PI * y, (Math.PI * y) / 2))
    for (const a of [0, Math.PI / 2]) {
      add(group, new T.TorusGeometry(y / 2, 0.13, 12, 64), dark).rotation.y = a
      add(group, new T.TorusGeometry(y / 2 + 0.1, 0.045, 12, 64), lit).rotation.y = a
    }
  } else {
    const tube = new T.Group()
    group.add(tube)
    if (shape === 'Rod') tube.rotation.y = Math.PI / 2
    const length = shape === 'Rod' ? x : z
    ring(tube, [skin(Math.PI * y, length), skin(y, y), skin(y, y)], y / 2, length, 0)
    for (const k of [-0.47, -0.27, 0.27, 0.47]) {
      ring(tube, dark, y / 2 + 0.04, 0.21, k * length)
      ring(tube, lit, y / 2 + 0.055, 0.087, k * length)
    }
  }
  const ports = mounts({ ...s.d, faces: s.d.flight.ports })
  for (const [i, port] of ports.entries()) {
    const engine = new T.Group()
    group.add(engine)
    engine.position.copy(port.p)
    engine.quaternion.setFromUnitVectors(forward, s.jets[i].axis)
    const r = Math.min(0.35, 0.27 * Math.min(x, y, z))
    ring(engine, dark, r * 1.38, 0.42, -0.11)
    ring(engine, rim, r * 1.21, 0.15, -0.32)
    ring(engine, lit, r, 0.13, -0.39)
    ring(engine, white, r * 0.66, 0.14, -0.41)
    const bloom = halo(color, r * 10)
    bloom.position.z = -0.61
    engine.add(bloom)
    const plume = add(
      engine,
      new T.ConeGeometry(r * 0.93, 1, 16),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.38,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    plume.rotation.x = -Math.PI / 2
    jets.push({ plume, bloom })
  }
  for (const { p, normal, kind } of s.guns) {
    const base = new T.Group()
    base.position.copy(p)
    base.quaternion.setFromUnitVectors(forward, normal)
    group.add(base)
    const scale = Math.min(1, y * 1.08, x * 1.08)
    base.scale.setScalar(scale)
    ring(base, dark, 0.355, 0.2, 0.06)
    ring(base, lit, 0.31, 0.09, 0.18)
    const gun = new T.Group()
    gun.position.copy(p).addScaledVector(normal, 0.23)
    group.add(gun)
    gun.scale.set(scale, scale, 1)
    turrets.push(gun)
    const radius = kind === 'Sniper' ? 0.235 : kind === 'Missile' ? 0.27 : kind === 'Laser' ? 0.2 : 0.15
    const length = weapons[kind].barrel
    if (kind === 'Sniper') {
      for (const sign of [-1, 1]) {
        box(gun, accent, 0.09, 0.16, length * 0.85, sign * 0.29, 0, length * 0.44)
        box(gun, lit, 0.045, 0.08, length * 0.76, sign * 0.34, 0, length * 0.44)
      }
    }
    ring(gun, dark, radius * 1.23, length, length / 2)
    ring(gun, rim, radius * 1.25, 0.14, length * 0.74)
    ring(gun, lit, radius * 1.22, 0.09, length - 0.04)
    ring(gun, white, radius * 0.76, 0.04, length + 0.015)
    const glow = halo(color, 1.25)
    glow.position.z = length + 0.07
    gun.add(glow)
  }
  return { group, jets, turrets }
}

export function dispose(group) {
  group.traverse((obj) => {
    if (!obj.isSprite) obj.geometry?.dispose()
    for (const m of [].concat(obj.material || [])) {
      if (m.map && m.map !== spot) m.map.dispose()
      m.dispose()
    }
  })
  group.removeFromParent()
}
