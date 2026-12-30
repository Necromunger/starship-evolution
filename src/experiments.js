import { battle, DT, step, presets, rng, fitWeapon, weapons } from './sim.js'

import { breedFlight } from './flight.js'

export const populationSize = 8

function stats() {
  return { wins: 0, shots: 0, hits: 0, hp: 0, area: 0, traveled: 0 }
}
export function trials(pair, count, seed, roll, progress = () => {}) {
  if (!Number.isInteger(count) || count < 2 || count % 2) throw new RangeError('Choose an even duel count')
  const data = [stats(), stats()]
  let subtotal, pairTime
  let contactTime = 0
  let duration = 0,
    draws = 0
  for (let i = 0; i < count; i++) {
    const swap = i % 2
    // Sum each mirrored pair before adding to the total. Floating point
    // accumulation is then identical even if the input order is reversed.
    if (!swap) {
      subtotal = [stats(), stats()]
      pairTime = 0
    }
    const b = battle(swap ? [pair[1], pair[0]] : pair, seed + Math.floor(i / 2), roll)
    while (b.result === null) step(b)
    pairTime += b.time
    contactTime += b.contactTicks
    if (b.result === -1) draws++
    else data[b.result ^ swap].wins++
    for (const s of b.ships) {
      const row = subtotal[s.id ^ swap]
      row.shots += s.shots
      row.hits += s.hits
      row.area += s.exposure / b.tick / count
      row.traveled += s.traveled / count
      row.hp += s.hp / count
    }
    if (swap) {
      duration += pairTime
      for (let j = 0; j < 2; j++) {
        for (const key of Object.keys(subtotal[j])) data[j][key] += subtotal[j][key]
      }
    }
    progress(i + 1)
  }
  return { data, count, draws, duration: duration / count, contactFraction: (contactTime * DT) / duration }
}

function offspring(a, b, random, changeHull) {
  const child = structuredClone(a)
  child.flight = breedFlight(a.flight, b.flight, random)
  if (changeHull) {
    const shapes = Object.values(presets)
    if (random() < 0.18) Object.assign(child, shapes[Math.floor(random() * shapes.length)])
    for (const key of ['depth', 'width']) {
      if (
        child.shape === 'Sphere' ||
        (child.shape === 'Cylinder' && key === 'width') ||
        (child.shape === 'Rod' && key === 'depth')
      )
        continue
      const start = random() < 0.24 ? b[key] : child[key]
      child[key] = Math.round(Math.max(1, Math.min(16, start * Math.exp((random() - 0.5) * 1.45))) * 10) / 10
    }
  }
  if (random() < 0.5) {
    const i = Math.floor(random() * child.guns.length)
    const alternatives = Object.keys(weapons).filter((k) => k !== child.guns[i])
    fitWeapon(child, i, alternatives[Math.floor(random() * alternatives.length)])
  }
  return child
}

// Both incumbents and six descendants compete against both incumbents.
// Same seeds and reversed assignments include the duel shown in the arena.
export function evaluateGroup({ pair, seed, roll, hulls = true, group = 0, groups = 1 }) {
  const random = rng(Math.imul(seed, 0xa7015f))
  const pool = [...pair]
  for (let i = 0; i < populationSize - pair.length; i++) {
    const a = pair[i % 2],
      b = pair[1 - (i % 2)]
    pool.push(offspring(a, i < 2 ? a : b, random, hulls && i >= 2))
  }
  // All workers generate the same eight genomes. Only score the assigned ones.
  const scores = []
  for (let source = group; source < pool.length; source += groups) {
    const d = pool[source]
    let score = 0,
      wins = 0,
      draws = 0
    for (const opponent of pair) {
      const r = trials([d, opponent], 4, seed, roll)
      const [a, b] = r.data
      score += 0.5 * ((75 * (a.wins + r.draws * 0.5)) / 4 + (25 * (100 + a.hp - b.hp)) / 200)
      wins += a.wins
      draws += r.draws
    }
    scores.push({ d, source, score, wins, draws })
  }
  return scores
}

export function selectSurvivors(scores) {
  // Break ties in population order, independent of worker completion order.
  const ranked = scores.sort((a, b) => b.score - a.score || a.source - b.source)
  const first = ranked[0]
  const second = ranked.find((r) => JSON.stringify(r.d) !== JSON.stringify(first.d)) ?? ranked[1]
  return { pair: [first.d, second.d], ranked }
}

export function generation(job) {
  return selectSurvivors(evaluateGroup(job))
}
