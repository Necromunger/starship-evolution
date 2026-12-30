import { Vector3 } from 'three'

// Rows command local X, Y, Z acceleration and roll. Columns are listed in sense().
// The same starting controller is copied into both ships.
// Seven generations of cube duels from zero weights, seeds 69, 71, ... 81.
// Only the policy is carried over. Both starting hulls have balanced ports.
const baseline = [
  [-0.72, -0.04, 0.47, -0.43, 0.12, -0.02, -0.06, 0.33, 0, 0, -0.3, 0.16, -0.08, -0.34, -0.26],
  [0.26, -0.36, 0.3, 1, -0.5, 0, 0.24, 0.46, -0.02, 0.04, 0, -0.55, 0.46, -0.01, 0.31],
  [0.22, 0.33, -0.22, 0.16, 0.52, 0.26, 0, 0, 0.87, 0.23, 0, -0.09, 0, 0.49, 0],
  [0.34, 0.31, 0.22, 0.33, 0, -0.75, 0, -0.43, -0.27, -0.02, 0, 0.28, 0.94, -0.22, 0.6],
]
export const balanced = ['Rear', 'Front', 'Left', 'Right', 'Top', 'Bottom']
export const flight = () => ({ ports: [...balanced], policy: structuredClone(baseline) })
export const speedLimit = 16
const clamp = (x, lim) => Math.min(lim, Math.max(-lim, x))

export function breedFlight(a, b, random, mutatePorts = true) {
  const choose = (x, y) => (random() < 0.5 ? x : y)
  const ports = mutatePorts
    ? a.ports.map((p, i) =>
        random() < 0.14 ? balanced[Math.floor(random() * balanced.length)] : choose(p, b.ports[i]),
      )
    : [...a.ports]
  const scale = random() < 0.3 ? 1.6 : 0.52
  const policy = a.policy.map((row, i) => {
    const donor = choose(row, b.policy[i])
    return donor.map((weight, j) => {
      const start = random() < 0.16 ? choose(row[j], b.policy[i][j]) : weight
      const delta = random() < 0.24 ? (random() - random()) * scale : 0
      return Math.round(clamp(start + delta, 4) * 100) / 100
    })
  })
  return { ports, policy }
}

function sense(s, target, rounds) {
  const offset = target.pos.clone().sub(s.pos).applyQuaternion(s.inv)
  const relative = target.vel.clone().sub(s.vel).applyQuaternion(s.inv)
  const velocity = s.vel.clone().applyQuaternion(s.inv)
  const miss = new Vector3()
  let soonest = 0.8
  for (const r of rounds) {
    if (r.owner === s.id) continue
    const p = r.pos.clone().sub(s.pos),
      dv = r.vel.clone().sub(s.vel)
    const t = -p.dot(dv) / dv.lengthSq()
    if (t <= 0 || t >= soonest) continue
    p.addScaledVector(dv, t)
    if (p.lengthSq() > 36) continue
    soonest = t
    miss.copy(p)
  }
  miss.applyQuaternion(s.inv)
  return [
    1,
    clamp(offset.x / 40, 2),
    clamp(offset.y / 40, 2),
    clamp(offset.z / 40, 2),
    relative.x / 20,
    relative.y / 20,
    relative.z / 20,
    velocity.x / speedLimit,
    velocity.y / speedLimit,
    velocity.z / speedLimit,
    miss.x / 6,
    miss.y / 6,
    miss.z / 6,
    1 - soonest / 0.8,
    s.hp / 100,
  ]
}

export function control(s, target, rounds) {
  const inputs = sense(s, target, rounds)
  const output = s.d.flight.policy.map((row) => {
    let sum = 0
    for (let i = 0; i < inputs.length; i++) sum += row[i] * inputs[i]
    return clamp(sum, 1)
  })
  s.command.set(output[0], output[1], output[2])
  s.rollRate = output[3] * 2.6
}

// Engines exhaust out of their mounting face. Only installed engines can
// change momentum. The independent attitude actuator handles pointing.
export function netForce(s, command, live = false) {
  const force = new Vector3()
  for (const jet of s.jets) {
    const power = Math.max(0, jet.axis.dot(command))
    if (live) jet.power = power
    force.addScaledVector(jet.axis, power * 14)
  }
  return force
    .clampLength(0, 22)
    .multiplyScalar(0.55 + 0.0045 * s.drive)
    .applyQuaternion(s.q)
}

export function accelerate(s, dt) {
  s.accel.copy(netForce(s, s.command, true))
  return s.accel.clone().multiplyScalar(dt)
}
