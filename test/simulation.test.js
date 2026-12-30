import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  design,
  presets,
  mounts,
  dimensions,
  area,
  intersect,
  battle,
  step,
  LIMIT,
  VOLUME,
  fitWeapon,
  weaponCost,
  WEAPON_BUDGET,
} from '../src/sim.js'
import { trials, generation, evaluateGroup, selectSurvivors } from '../src/experiments.js'

const v = (...xyz) => new Vector3(...xyz)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
const standard = () => [design('Cube'), design('Ruler')]

test('equal volume and mount budgets, matching frontal areas in the default duel', () => {
  for (const key of Object.keys(presets)) {
    const d = design(key)
    const { x, y, z } = dimensions(d)
    const volume =
      d.shape === 'Sphere'
        ? (4 / 3) * Math.PI * (y / 2) ** 3
        : d.shape === 'Box'
          ? x * y * z
          : Math.PI * (y / 2) ** 2 * (d.shape === 'Rod' ? x : z)
    close(volume, VOLUME)
    assert.equal(mounts(d).length, 4)
    for (const { p, normal } of mounts(d)) {
      const from = p.clone().add(normal)
      close(
        intersect(d.shape, dimensions(d).multiplyScalar(0.5), from, normal.clone().multiplyScalar(-2)),
        0.5,
      )
    }
  }
  for (const d of standard()) close(area(d.shape, dimensions(d), v(0, 0, 1)), 16)
})

test('swept segments hit thin faces, curved sides and caps, without bounding-box false hits', () => {
  const half = v(8, 0.5, 2)
  close(intersect('Box', half, v(5, 10, 0), v(0, -50, 0)), 0.19)
  assert.equal(intersect('Box', half, v(0, 0.51, 8), v(0, 0, -30)), null)
  const sphere = v(2, 2, 2)
  close(intersect('Sphere', sphere, v(0, 0, -3), v(0, 0, 4)), 0.25)
  assert.equal(intersect('Sphere', sphere, v(1.5, 1.5, 3), v(0, 0, -6)), null)
  close(intersect('Cylinder', v(1, 1, 5), v(0, 0, 6), v(0, 0, -2)), 0.5)
  close(intersect('Rod', v(5, 1, 1), v(0, 2, 0), v(0, -4, 0)), 0.25)
  assert.equal(intersect('Rod', v(5, 1, 1), v(6, 2, 0), v(0, -4, 0)), null)
  assert.equal(intersect('Cylinder', v(1, 1, 5), v(1.1, 0, 6), v(0, 0, -2)), null)
})

test('seeded playback is repeatable and a finished duel is immutable', () => {
  const run = (seed) => {
    const b = battle(standard(), seed)
    while (b.result === null && b.time <= LIMIT) step(b)
    assert.notEqual(b.result, null)
    const tick = b.tick
    step(b)
    assert.equal(b.tick, tick)
    return b.ships.map((s) => [tick, s.hp, s.hits, s.shots, s.pos.toArray(), s.roll])
  }
  assert.deepEqual(run(7), run(7))
  assert.notDeepEqual(run(7), run(8))
})

test('every weapon fires, side batteries can aim, and roll can be isolated', () => {
  const sphere = design('Sphere')
  sphere.faces = ['Left', 'Right', 'Top', 'Bottom']
  const b = battle([sphere, design('Cube')], 1, false)
  const observed = new Set()
  for (let i = 0; i < 600; i++) {
    step(b)
    b.events.forEach((e) => {
      if (e.owner === 0 && e.type === 'flash') observed.add(e.kind)
    })
  }
  assert.equal(observed.size, 3)
  assert.ok(b.ships[0].guns.every((g) => g.ready > 1))
  for (const s of b.ships) {
    close(s.roll, 0)
    assert.ok(s.hits > 0 && s.hits <= s.shots)
    assert.ok(s.reactor < 100 || s.drive < 100)
  }
})

test('paired evaluation cancels side effects and exactly reverses with the designs', () => {
  assert.throws(() => trials(standard(), 3, 1, true), RangeError)
  const same = trials([design('Sphere'), design('Sphere')], 6, 5, true)
  assert.deepEqual(same.data[0], same.data[1])
  const a = trials(standard(), 6, 5, true)
  const b = trials(standard().reverse(), 6, 5, true)
  assert.deepEqual(a.data, b.data.reverse())
  assert.equal(a.data[0].wins + a.data[1].wins + a.draws, 6)
})

test('zero controller gives no scripted motion, inactive axes cannot accelerate', () => {
  const pair = standard()
  for (const d of pair) for (const row of d.flight.policy) row.fill(0)
  const b = battle(pair)
  for (let i = 0; i < 120; i++) step(b)
  for (const s of b.ships) {
    close(s.traveled, 0)
    close(s.vel.length(), 0)
    assert.ok(s.jets.every((j) => !j.power))
  }
  pair[0].flight.policy[0][0] = 1
  pair[0].flight.ports.fill('Rear')
  const blocked = battle(pair)
  // Keep guns cooling to isolate hardware from tactical decisions.
  for (const ship of blocked.ships) for (const gun of ship.guns) gun.ready = 99
  step(blocked)
  close(blocked.ships[0].vel.length(), 0)
  pair[0].flight.ports[0] = 'Left'
  const moving = battle(pair)
  for (const ship of moving.ships) for (const gun of ship.guns) gun.ready = 99
  step(moving)
  const ship = moving.ships[0]
  assert.equal(ship.jets[0].power, 1)
  assert.ok(ship.vel.clone().applyQuaternion(ship.inv).x > 0)
})

test('seeds reproduce a generation with inherited controllers, equal budgets and paired selection', () => {
  const pair = standard()
  const job = { pair, seed: 1, roll: true }
  const result = generation(job)
  const scores = [3, 1, 2, 0].flatMap((group) => evaluateGroup({ ...job, group, groups: 4 }))
  assert.deepEqual(selectSurvivors(scores), result)
  assert.deepEqual(pair, standard())
  assert.equal(result.ranked.length, 8)
  assert.ok(result.ranked.every((r) => weaponCost(r.d) === WEAPON_BUDGET))
  assert.deepEqual(
    result.pair,
    result.ranked.slice(0, 2).map((r) => r.d),
  )
  assert.ok(result.ranked.every((r, i, rows) => !i || r.score <= rows[i - 1].score))
  assert.ok(result.ranked.every((r) => r.d.flight.ports.length === 6 && r.wins + r.draws <= 8))
  assert.ok(result.ranked.some((r) => r.d.flight.ports.join() !== pair[0].flight.ports.join()))
  assert.ok(
    result.ranked.some((r) => JSON.stringify(r.d.flight.policy) !== JSON.stringify(pair[0].flight.policy)),
  )
})

test('live populations move, stay in bounds and continue to evolve', () => {
  let pair = standard()
  const seen = new Set()
  let contacts = 0,
    ticks = 0
  for (let seed = 1; seed <= 13; seed += 2) {
    const b = battle(pair, seed)
    while (b.result === null) {
      step(b)
      for (const s of b.ships) assert.ok(s.pos.length() <= 32.000001)
    }
    for (const s of b.ships) {
      assert.ok(s.traveled > 0)
      seen.add(s.d.flight.ports.join())
    }
    contacts += b.contactTicks
    ticks += b.tick
    if (seed < 13) pair = generation({ pair, seed, roll: true }).pair
  }
  assert.ok(seen.size > 1)
  assert.ok(contacts / ticks < 0.05)
})

test('upgrading and downgrading a cannon conserves weapon points', () => {
  const d = design('Cube')
  fitWeapon(d, 3, 'Sniper')
  assert.equal(weaponCost(d), 4)
  assert.equal(d.guns.length, 3)
  fitWeapon(d, 1, 'Sniper')
  assert.deepEqual(d.guns, ['Sniper', 'Sniper'])
  assert.equal(weaponCost(d), 4)
  assert.equal(d.faces.length, 2)
  fitWeapon(d, 0, 'Laser')
  assert.equal(weaponCost(d), 4)
  assert.deepEqual(d.guns, ['Laser', 'Sniper', 'MG'])
  d.guns[0] = 'Sniper'
  assert.throws(() => battle([d, design('Ruler')]), /budget/)
})

test('switching weapons swaps who advances and backs up at the same range', () => {
  const far = design('Cube'),
    near = design('Cube')
  fitWeapon(far, 0, 'Sniper')
  fitWeapon(far, 1, 'Sniper')
  near.guns.fill('MG')
  for (const pair of [
    [far, near],
    [near, far],
  ]) {
    const b = battle(pair)
    step(b)
    for (const s of b.ships) {
      const sight = b.ships[1 - s.id].pos.clone().sub(s.pos)
      assert.equal(Math.sign(s.vel.dot(sight)), s.d === far ? -1 : 1)
    }
  }
})

test('an incoming round changes a forward command into a successful dodge', () => {
  const d = design('Cube')
  for (const row of d.flight.policy) row.fill(0)
  d.flight.policy[2][0] = 1
  for (const shot of [false, true]) {
    const b = battle([d, d], 1, false)
    const [a, c] = b.ships
    for (const s of b.ships) for (const gun of s.guns) gun.ready = 99
    const line = c.pos.clone().sub(a.pos).normalize()
    if (shot)
      b.rounds.push({
        owner: 1,
        kind: 'MG',
        born: 0,
        pos: a.pos.clone().addScaledVector(line, 42),
        vel: line.multiplyScalar(-64),
      })
    step(b)
    assert.equal(a.command.z, shot ? 0 : 1)
    for (let i = 0; i < 50; i++) step(b)
    assert.equal(a.hp, 100)
  }
})

test('buried muzzles cannot fire and touching needles can separate under power', () => {
  const b = battle([design('Needle'), design('Needle')], 1, false)
  for (const s of b.ships) {
    s.pos.set(0, 0, (s.id ? 1 : -1) * s.half.z)
    s.q.setFromUnitVectors(v(0, 0, 1), s.pos.clone().negate().normalize())
    s.inv.copy(s.q).invert()
    for (const gun of s.guns) gun.ready = 0
  }
  step(b)
  for (const s of b.ships) assert.equal(s.shots, 0)
  for (let i = 0; i < 300; i++) step(b)
  assert.ok(b.ships.every((s) => s.shots > 0))
  assert.ok(b.contactTicks < 60)
})
