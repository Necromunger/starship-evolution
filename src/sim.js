import { Matrix4, Quaternion, Vector3 } from 'three'
import { netForce, accelerate, control, flight, speedLimit } from './flight.js'

export const DT = 1 / 60
export const LIMIT = 60
export const VOLUME = 64
// Even two maximum-length cylinders should have space between their noses.
const RANGE = 33
export const ARENA_RADIUS = 32
export const weapons = {
  Sniper: {
    label: 'Sniper cannon',
    cost: 2,
    barrel: 1.95,
    life: 0.95,
    cooldown: 2.8,
    damage: 5.6,
    speed: 145,
    spread: 0.012,
  },
  MG: {
    label: 'Machine gun',
    cost: 1,
    barrel: 0.91,
    life: 0.95,
    cooldown: 0.15,
    damage: 0.45,
    speed: 64,
    spread: 0.056,
  },
  Laser: {
    label: 'Laser',
    cost: 1,
    barrel: 0.62,
    cooldown: 1.42,
    damage: 1.8,
    speed: Infinity,
    spread: 0.054,
  },
  Missile: {
    label: 'Missile',
    cost: 1,
    barrel: 0.62,
    life: 2.3,
    cooldown: 2.65,
    damage: 3.5,
    speed: 28,
    spread: 0.105,
  },
}
export const WEAPON_BUDGET = 4
export function weaponCost(d) {
  return d.guns.reduce((total, k) => total + weapons[k].cost, 0)
}

// Upgrading consumes a second light mount. Downgrading frees a point for
// a machine gun. Shipyard and breeding always use the same exchange.
export function fitWeapon(d, i, kind) {
  const difference = weapons[kind].cost - weapons[d.guns[i]].cost
  if (difference > 0) {
    const spare = d.guns.findLastIndex((k, j) => j !== i && weapons[k].cost === 1)
    if (spare < 0) return
    d.guns[i] = kind
    d.guns.splice(spare, 1)
    d.faces.splice(spare, 1)
  } else {
    d.guns[i] = kind
    if (difference < 0) {
      d.guns.push('MG')
      d.faces.push(d.faces[i])
    }
  }
}

export const presets = {
  Cube: { shape: 'Box', width: 1, depth: 1 },
  Ruler: { shape: 'Box', width: 16, depth: 4 },
  Needle: { shape: 'Box', width: 1, depth: 10 },
  Sphere: { shape: 'Sphere', width: 1, depth: 1 },
  Cylinder: { shape: 'Cylinder', width: 1, depth: 6 },
  Rod: { shape: 'Rod', width: 8, depth: 1 },
}

export const design = (name) => ({
  ...presets[name],
  guns: ['MG', 'Laser', 'Missile', 'MG'],
  faces: Array(4).fill('Front'),
  flight: flight(),
})
export function nameOf(d) {
  return (
    Object.keys(presets).find((k) => Object.keys(presets[k]).every((p) => d[p] === presets[k][p])) ?? d.shape
  )
}

// Local +Z is the nose. Width and depth are multiples of height.
export function dimensions(d) {
  const factor = d.shape === 'Sphere' ? Math.PI / 6 : d.shape === 'Box' ? 1 : Math.PI / 4
  const h = Math.cbrt(VOLUME / (factor * d.width * d.depth))
  return new Vector3(d.width * h, h, d.depth * h)
}
export function area(shape, size, view) {
  const { x, y, z } = size
  if (shape === 'Sphere') return (Math.PI * y * y) / 4
  if (shape === 'Box') return Math.abs(view.x) * y * z + Math.abs(view.y) * x * z + Math.abs(view.z) * x * y
  const cos = Math.abs(shape === 'Rod' ? view.x : view.z)
  return ((Math.PI * y * y) / 4) * cos + y * (shape === 'Rod' ? x : z) * Math.sqrt(Math.max(0, 1 - cos * cos))
}
export function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const v = (x, y, z) => new Vector3(x, y, z)
const up = v(0, 1, 0),
  nose = v(0, 0, 1)
export const faces = {
  Front: nose,
  Left: v(-1, 0, 0),
  Right: v(1, 0, 0),
  Top: up,
  Bottom: v(0, -1, 0),
  Rear: v(0, 0, -1),
}

export function mounts(d) {
  const size = dimensions(d)
  return d.faces.map((face, i) => {
    const normal = faces[face].clone()
    const axis = normal.x ? 'x' : normal.y ? 'y' : 'z'
    const [long, short] = ['x', 'y', 'z'].filter((k) => k !== axis).sort((a, b) => size[b] - size[a])
    const row = d.faces.flatMap((f, j) => (f === face ? [j] : []))
    const j = row.indexOf(i),
      n = row.length
    const p = normal.clone().multiplyScalar(size[axis] / 2)
    if (size[long] > 2 * size[short] || n < 3 || n > 4) {
      p[long] = size[long] * ((j + 0.5) / n - 0.5) * 0.93
    } else {
      p[long] = size[long] * (j % 2 ? 0.25 : -0.25)
      p[short] = size[short] * (j < 2 ? 0.25 : -0.25)
    }
    const cyl = d.shape === 'Rod' ? 'x' : d.shape === 'Cylinder' ? 'z' : null
    if (d.shape !== 'Box' && axis !== cyl) {
      const r = size.y / 2
      normal.copy(p)
      if (cyl) normal[cyl] = 0
      normal[axis] = 0
      p[axis] = Math.sign(p[axis]) * Math.sqrt(Math.max(0, r * r - normal.lengthSq()))
      normal[axis] = p[axis]
      normal.normalize()
    }
    return { p, normal, kind: d.guns[i] }
  })
}

// Clip a segment against a finite solid in the rotating hull's local space.
// The interval begins at the first surface touched, including at the end caps.
export function intersect(shape, half, p, delta) {
  let lo = 0,
    hi = 1
  const axis = shape === 'Rod' ? 'x' : shape === 'Cylinder' ? 'z' : null
  if (shape !== 'Sphere') {
    for (const k of axis ? [axis] : ['x', 'y', 'z']) {
      if (Math.abs(delta[k]) < 1e-10) {
        if (Math.abs(p[k]) > half[k]) return null
      } else {
        const a = (-half[k] - p[k]) / delta[k],
          b = (half[k] - p[k]) / delta[k]
        lo = Math.max(lo, Math.min(a, b))
        hi = Math.min(hi, Math.max(a, b))
        if (lo > hi) return null
      }
    }
  }
  if (shape !== 'Box') {
    const u = axis ? delta[axis] : 0,
      w = axis ? p[axis] : 0
    const a = delta.lengthSq() - u * u,
      b = p.dot(delta) - u * w,
      c = p.lengthSq() - w * w - half.y ** 2
    if (a < 1e-12) return c <= 0 ? lo : null
    const disc = b * b - a * c
    if (disc < 0) return null
    lo = Math.max(lo, (-b - Math.sqrt(disc)) / a)
    hi = Math.min(hi, (-b + Math.sqrt(disc)) / a)
  }
  return lo <= hi ? lo : null
}

// A broadside or rear battery needs a different attitude. Sample principal
// axes and diagonals, preferring the nose on ties to minimize extra turning.
const attitudes = []
for (const x of [0, 1, -1])
  for (const y of [0, 1, -1])
    for (const z of [1, 0, -1]) {
      if (x || y || z) attitudes.push(v(x, y, z).normalize())
    }
function alignBattery(s, time, range) {
  let best = -Infinity
  for (const axis of attitudes) {
    let score = 0.12 * axis.z
    for (const g of s.guns) {
      const clearance = axis.dot(g.normal) - (g.p.dot(g.normal) + 0.32) / range
      if (clearance > 0.05) score += (g.ready <= time + 0.35 ? 1 : 0.3) + 0.05 * clearance
    }
    if (score > best) {
      best = score
      s.battery.setFromUnitVectors(axis, nose)
    }
  }
  s.checkAt = time + 0.65
}

function ship(d, id, seed) {
  if (weaponCost(d) !== WEAPON_BUDGET || d.faces.length !== d.guns.length || d.flight.ports.length !== 6)
    throw new Error('Invalid ship budget')
  const size = dimensions(d)
  const pos = v(((id ? 1 : -1) * RANGE) / 2, id ? 1.4 : -1.4, 0)
  const q = new Quaternion().setFromUnitVectors(nose, pos.clone().negate().normalize())
  return {
    d,
    id,
    pos,
    prev: pos.clone(),
    vel: v(),
    q,
    inv: q.clone().invert(),
    size,
    half: size.clone().multiplyScalar(0.5),
    // Shared actuator budget. Longer lever arms increase rotational inertia.
    slew: 3.1 * Math.min(1, Math.sqrt(32 / (Math.max(size.x, size.y) ** 2 + size.z ** 2))),
    hp: 100,
    reactor: 100,
    drive: 100,
    hits: 0,
    shots: 0,
    exposure: 0,
    roll: id ? -0.57 : 0.12,
    jets: d.flight.ports.map((face) => ({ face, axis: faces[face].clone().negate(), power: 0 })),
    command: v(),
    accel: v(),
    rollRate: 0,
    traveled: 0,
    battery: new Quaternion(),
    checkAt: d.faces.every((f) => f === 'Front') ? Infinity : 0,
    guns: mounts(d).map((m, i) => ({
      ...m,
      ready: 0.18 + 0.08 * i,
      random: rng((seed * 31 + i * 2833 + id * 4219) ^ 13579),
    })),
  }
}

export function battle(designs, seed = 1, roll = true) {
  const stream = Math.imul(seed, 0x9e3779b1)
  const ships = designs.map((d, i) => ship(d, i, stream))
  if (!roll) for (const s of ships) s.roll = 0
  return { ships, seed, roll, tick: 0, time: 0, contactTicks: 0, rounds: [], events: [], result: null }
}

// Target tracking is shared. Only the inherited controller can fire thrusters.
function pilot(s, target, b) {
  const forward = target.pos.clone().sub(s.pos)
  const range = forward.length()
  forward.normalize()
  const side = up.clone().cross(forward).normalize()
  const vertical = forward.clone().cross(side)

  const thrust = 0.55 + 0.0045 * s.drive
  if (b.roll) s.roll += s.rollRate * DT * thrust
  const facing = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, vertical, forward))
  facing.multiply(new Quaternion().setFromAxisAngle(nose, s.roll))
  if (b.time >= s.checkAt) alignBattery(s, b.time, range)
  facing.multiply(s.battery)
  s.q.rotateTowards(facing, Math.min(s.q.angleTo(facing) * 0.115, s.slew * DT * thrust))
  s.inv.copy(s.q).invert()
  s.exposure += area(s.d.shape, s.size, forward.applyQuaternion(s.inv))
  return accelerate(s, DT)
}

function radius(s, axis) {
  const { x, y, z } = axis.clone().applyQuaternion(s.inv)
  const h = s.half
  if (s.d.shape === 'Sphere') return h.y
  if (s.d.shape === 'Rod') return Math.abs(x) * h.x + Math.hypot(y, z) * h.y
  if (s.d.shape === 'Cylinder') return Math.abs(z) * h.z + Math.hypot(x, y) * h.y
  return Math.abs(x) * h.x + Math.abs(y) * h.y + Math.abs(z) * h.z
}

// Equal-mass contact, using separating axes. The curved hull contact is
// conservative. Projectile intersections still use the analytic surfaces.
function resolveContact(a, b) {
  const gap = b.pos.clone().sub(a.pos)
  if (gap.length() > a.half.length() + b.half.length()) return
  const basis = (s) => [faces.Right, up, nose].map((v) => v.clone().applyQuaternion(s.q))
  const u = basis(a),
    w = basis(b)
  const axes = [gap.clone(), ...u, ...w]
  for (const i of u) for (const j of w) axes.push(i.clone().cross(j))
  let penetration = Infinity,
    normal
  for (const axis of axes) {
    if (axis.lengthSq() < 1e-10) continue
    axis.normalize()
    const sep = axis.dot(gap)
    const depth = radius(a, axis) + radius(b, axis) - Math.abs(sep)
    if (depth <= 0) return
    if (depth < penetration) {
      penetration = depth
      normal = sep < 0 ? axis.negate() : axis
    }
  }
  a.pos.addScaledVector(normal, -penetration * 0.5)
  b.pos.addScaledVector(normal, penetration * 0.5)
  const impulse = Math.max(0, a.vel.dot(normal) - b.vel.dot(normal)) * 0.9
  a.vel.addScaledVector(normal, -impulse)
  b.vel.addScaledVector(normal, impulse)
  return true
}

// Can the barrel extend to its muzzle without intersecting the other hull?
function blocked(target, fromTarget, aim, length) {
  if (fromTarget.lengthSq() > (target.half.length() + length) ** 2) return false
  const p = fromTarget.clone().applyQuaternion(target.inv)
  const delta = aim.clone().applyQuaternion(target.inv).multiplyScalar(length)
  return intersect(target.d.shape, target.half, p, delta) !== null
}

// Approximate a silhouette by its area and span across the two axes of
// the aiming plane. Integrate the gun's angular dispersion over that patch.
function hitChance(target, bearing, spread) {
  const view = bearing.clone().applyQuaternion(target.inv)
  const projected = area(target.d.shape, target.size, view)
  const axis = bearing
    .clone()
    .cross(Math.abs(bearing.y) > 0.999 ? faces.Right : up)
    .normalize()
  const span = 2 * Math.max(radius(target, axis), radius(target, axis.cross(bearing)))
  const narrow = projected / span
  return Math.tanh((0.4 * span) / spread) * Math.tanh((0.4 * narrow) / spread)
}

function volley(s, target, delta, time, horizon) {
  let damage = 0
  for (const g of s.guns) {
    const spec = weapons[g.kind]
    const available = time + horizon - Math.max(time, g.ready)
    if (available < 0) continue
    const normal = g.normal.clone().applyQuaternion(s.q)
    const pivot = g.p.clone().applyQuaternion(s.q).addScaledVector(normal, 0.23)
    const aim = delta.clone().sub(pivot)
    const range = aim.length()
    if (range < 1e-6) continue
    const offset = aim.clone().negate()
    aim.divideScalar(range)
    if (aim.dot(normal) <= 0 || blocked(target, offset, aim, spec.barrel)) continue
    const chance = hitChance(target, aim, range * spec.spread)
    const shots = 1 + Math.floor(available / recharge(s.reactor, spec))
    damage += spec.damage * shots * chance
  }
  return Math.min(target.hp, damage)
}

function incoming(s, accel, threats) {
  let damage = 0
  for (const { p, v, seconds, harm } of threats) {
    // Trace relative motion along two chords of the accelerated path.
    const t = seconds * 0.5
    const mid = p
      .clone()
      .addScaledVector(v, t)
      .addScaledVector(accel, -0.5 * t * t)
    const end = p
      .clone()
      .addScaledVector(v, seconds)
      .addScaledVector(accel, -0.5 * seconds * seconds)
    if (
      intersect(s.d.shape, s.half, p, mid.clone().sub(p)) !== null ||
      intersect(s.d.shape, s.half, mid, end.sub(mid)) !== null
    )
      damage += harm
  }
  return damage
}

const options = [...Object.values(faces), v()]
// The inherited motor command sets available effort. Compare its direction,
// coast and each body axis on expected damage only. No preferred range.
// Hold orientations fixed for this short forecast and never draw shot RNG.
function chooseThrust(s, target, b) {
  const thrust = Math.min(1, s.command.length())
  if (!thrust) return
  const horizon = 0.8
  const threats = []
  for (const r of b.rounds) {
    if (r.owner === s.id) continue
    const p = r.pos.clone().sub(s.pos),
      dv = r.vel.clone().sub(s.vel)
    const seconds = Math.min(horizon, weapons[r.kind].life - (b.time - r.born))
    if (seconds <= 0 || p.dot(dv) >= 0) continue
    const t = Math.min(seconds, -p.dot(dv) / dv.lengthSq())
    if (p.clone().addScaledVector(dv, t).length() > s.half.length() + 11 * seconds ** 2) continue
    threats.push({
      p: p.applyQuaternion(s.inv),
      v: dv.applyQuaternion(s.inv),
      seconds,
      harm: weapons[r.kind].damage,
    })
  }
  const following = target.vel.clone().addScaledVector(target.accel, horizon).clampLength(0, speedLimit)
  const coast = target.pos
    .clone()
    .sub(s.pos)
    .addScaledVector(target.vel, 0.5 * horizon)
    .addScaledVector(following, 0.5 * horizon)
    .addScaledVector(s.vel, -horizon)
  function evaluate(command) {
    const accel = netForce(s, command)
    const vel = s.vel.clone().addScaledVector(accel, horizon).clampLength(0, speedLimit)
    const dv = vel.sub(s.vel)
    const delta = coast.clone().addScaledVector(dv, -0.5 * horizon)
    const atRisk = incoming(s, dv.applyQuaternion(s.inv).divideScalar(horizon), threats)
    const dealt = volley(s, target, delta, b.time, horizon)
    const received = volley(target, s, delta.negate(), b.time, horizon)
    return { balance: dealt - received - atRisk, dealt }
  }
  let best = evaluate(s.command),
    selected = s.command
  for (const axis of options) {
    const option = axis.clone().multiplyScalar(thrust)
    const value = evaluate(option)
    // An even exchange that makes progress beats an equally safe stalemate.
    const difference = value.balance - best.balance
    if (difference > 1e-9 || (Math.abs(difference) <= 1e-9 && value.dealt > best.dealt + 1e-9)) {
      best = value
      selected = option
    }
  }
  s.command.copy(selected)
}
function recharge(reactor, spec) {
  return spec.cooldown * (1 + (100 - reactor) * 0.004)
}

function strike(b, r, end, target, instant = false) {
  const p = r.pos
    .clone()
    .sub(instant ? target.pos : target.prev)
    .applyQuaternion(target.inv)
  const delta = end.clone().sub(target.pos).applyQuaternion(target.inv).sub(p)
  const t = intersect(target.d.shape, target.half, p, delta)
  if (t === null) return false
  const local = p.addScaledVector(delta, t)
  const damage = weapons[r.kind].damage
  target.hp = Math.max(0, target.hp - damage)
  // Rear impacts degrade thrusters. Forward impacts disrupt weapon recharge.
  const system = local.z < -target.half.z * 0.32 ? 'drive' : 'reactor'
  target[system] = Math.max(0, target[system] - damage)
  b.ships[r.owner].hits++
  end.lerp(r.pos, 1 - t)
  b.events.push({ type: 'hit', pos: end, owner: r.owner, kind: r.kind })
  return true
}

function fire(b, s, target, reactor) {
  for (const g of s.guns) {
    if (g.ready > b.time) continue
    const spec = weapons[g.kind]
    const normal = g.normal.clone().applyQuaternion(s.q)
    const origin = g.p.clone().applyQuaternion(s.q).add(s.pos).addScaledVector(normal, 0.23)
    const aim = target.pos.clone().sub(origin)
    const range = aim.length()
    aim.addScaledVector(target.vel, range / spec.speed)
    // Independent random streams keep a blocked mount from shifting other shots.
    const a = g.random() * 2 * Math.PI,
      jitter = range * spec.spread * Math.sqrt(-2 * Math.log(1 - g.random()))
    const right = aim.clone().cross(up).normalize()
    const high = right.clone().cross(aim).normalize()
    aim
      .addScaledVector(right, jitter * Math.cos(a))
      .addScaledVector(high, jitter * Math.sin(a))
      .normalize()
    if (aim.dot(normal) < 0) continue
    if (blocked(target, origin.clone().sub(target.pos), aim, spec.barrel)) continue
    origin.addScaledVector(aim, spec.barrel)
    g.ready = b.time + recharge(reactor, spec)
    s.shots++
    const r = { pos: origin, kind: g.kind, owner: s.id, born: b.time }
    if (g.kind === 'Laser') {
      const end = origin.clone().addScaledVector(aim, 90)
      strike(b, r, end, target, true)
      b.events.push({ type: 'beam', ...r, end })
    } else {
      b.rounds.push({ ...r, vel: aim.multiplyScalar(spec.speed) })
    }
    b.events.push({ type: 'flash', ...r, pos: origin.clone() })
  }
}

export function step(b) {
  if (b.result !== null) return
  b.events.length = 0
  b.time = ++b.tick * DT
  const [a, c] = b.ships
  if ((b.tick - 1) % 6 === 0) {
    for (const s of b.ships) {
      const target = b.ships[1 - s.id]
      control(s, target, b.rounds)
      chooseThrust(s, target, b)
    }
  }
  const changes = [pilot(a, c, b), pilot(c, a, b)]
  for (const s of b.ships) {
    s.prev.copy(s.pos)
    s.vel.add(changes[s.id]).clampLength(0, speedLimit)
    s.traveled += s.vel.length() * DT
    s.pos.addScaledVector(s.vel, DT)
  }
  if (resolveContact(a, c)) b.contactTicks++
  for (const s of b.ships) {
    if (s.pos.lengthSq() <= ARENA_RADIUS ** 2) continue
    const normal = s.pos.clone().normalize()
    s.pos.copy(normal).multiplyScalar(ARENA_RADIUS)
    s.vel.addScaledVector(normal, -1.65 * Math.max(0, s.vel.dot(normal)))
  }
  b.rounds = b.rounds.filter((r) => {
    const target = b.ships[1 - r.owner]
    const missile = r.kind === 'Missile'
    if (b.time - r.born > weapons[r.kind].life) return false
    if (missile) {
      const bearing = target.pos.clone().sub(r.pos).normalize()
      if (r.vel.dot(bearing) > 0) r.vel.lerp(bearing.multiplyScalar(28), 0.095).setLength(28)
    }
    const end = r.pos.clone().addScaledVector(r.vel, DT)
    if (strike(b, r, end, target)) return false
    r.pos = end
    return true
  })
  // Resolve both volleys on the kill tick using pre-volley recharge.
  const reactor = c.reactor
  fire(b, a, c, a.reactor)
  fire(b, c, a, reactor)
  if (!a.hp || !c.hp || b.time >= LIMIT) {
    b.result = Math.abs(a.hp - c.hp) < 1e-6 ? -1 : a.hp > c.hp ? 0 : 1
  }
}
