import {
  createElement,
  Crosshair,
  Box,
  Dna,
  Layers,
  Settings,
  Activity,
  ChevronUp,
  RotateCcw,
  Pause,
  Play,
  StepForward,
  Video,
  Grid2x2,
  Scan,
  Maximize,
  Minimize,
  X,
  Pencil,
  Shield,
  Zap,
  Rocket,
  ChevronsRight,
} from 'lucide'
import { nameOf, dimensions, weapons, faces, presets, weaponCost, WEAPON_BUDGET } from './sim.js'

export const $ = (s) => document.querySelector(s)
export const all = (s) => [...document.querySelectorAll(s)]
const icons = {
  Crosshair,
  Box,
  Dna,
  Layers,
  Settings,
  Activity,
  ChevronUp,
  RotateCcw,
  Pause,
  Play,
  StepForward,
  Video,
  Grid2x2,
  Scan,
  Maximize,
  Minimize,
  X,
  Pencil,
  Shield,
  Zap,
  Rocket,
  ChevronsRight,
}
export const icon = (name) => createElement(icons[name], { 'aria-hidden': 'true' }).outerHTML
export const letters = ['A', 'B']
const team = (i) => letters[i].toLowerCase()
const format = (n) => String(n).padStart(2, '0')
export const time = (s) => format(Math.floor(s / 60)) + ':' + format(Math.floor(s % 60))
export const percent = (a, b) => (b ? Number(((100 * a) / b).toFixed(1)) + '%' : '—')
export const size = (d) =>
  dimensions(d)
    .toArray()
    .map((k) => k.toFixed(2))
    .join(' × ') + ' m'

function wire(d) {
  const { x, y, z } = dimensions(d)
  let paths = ''
  if (d.shape === 'Sphere') {
    paths = '<circle cx="35" cy="31" r="26"/>'
    for (const r of [11, 21])
      paths += `<ellipse cx="35" cy="31" rx="26" ry="${r}"/><ellipse cx="35" cy="31" rx="${r}" ry="26"/>`
  } else if (d.shape === 'Rod' || d.shape === 'Cylinder') {
    paths = `<g transform="rotate(-25 35 31)"><path d="M10 19H60M10 43H60M10 31H60"/>${[10, 22, 35, 48, 60].map((x) => `<ellipse cx="${x}" cy="31" rx="5" ry="12"/>`).join('')}</g>`
  } else {
    const s = Math.min(62 / (x + z), 55 / (y + (x + z) * 0.46))
    const p = (a, b, c) => [
      35 + s * (x * (a - 0.5) - z * (c - 0.5)),
      31 + s * (y * (b - 0.5) + 0.46 * (x * (a - 0.5) + z * (c - 0.5))),
    ]
    const line = (a, b, opacity = 1) => {
      paths += `<path d="M${a}L${b}" opacity="${opacity}"/>`
    }
    for (let i = 0; i <= 4; i++) {
      const t = i / 4,
        o = i === 0 || i === 4 ? 1 : 0.42
      line(p(t, 0, 0), p(t, 0, 1), o)
      line(p(0, 0, t), p(1, 0, t), o)
      line(p(1, t, 0), p(1, t, 1), o)
      line(p(0, t, 1), p(1, t, 1), o)
      line(p(t, 0, 1), p(t, 1, 1), o)
      line(p(1, 0, t), p(1, 1, t), o)
    }
  }
  return `<svg viewBox="0 0 70 62" class="wire" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">${paths}</svg>`
}
export function cards(pair) {
  $('#ships').innerHTML = pair
    .map(
      (d, i) => `
    <section class="panel ship ${team(i)}">
      <div class="row">${wire(d)}
        <div><span class="eyebrow team">Ship ${letters[i]}</span><strong>${nameOf(d)}</strong></div>
        <button class="edit" data-edit="${i}" title="Edit ship ${letters[i]}">${icon('Pencil')}</button>
      </div>
      <div class="row health" title="Hull integrity">${icon('Shield')}<div class="track"><div id="bar${i}"></div></div><span class="hp" id="hp${i}">100%</span></div>
      <div class="row guns">${Object.keys(weapons)
        .map((k, j) => {
          const n = d.guns.filter((g) => g === k).length
          return n
            ? `<span title="${weapons[k].label}">${icon(['Crosshair', 'ChevronsRight', 'Zap', 'Rocket'][j])}${n}× ${k}</span>`
            : ''
        })
        .join('')}</div>
    </section>`,
    )
    .join('')
}

function table(data, rows) {
  return `<table><thead><tr><th></th><th>SHIP A</th><th>SHIP B</th></tr></thead><tbody>${Object.entries(rows)
    .map(([k, get]) => `<tr><th>${k}</th>${data.map((d) => `<td>${get(d)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`
}
export function telemetry(b) {
  return (
    `<div class="row"><h3>Telemetry</h3><span class="nums">${b.ships[0].pos.distanceTo(b.ships[1].pos).toFixed(1)} m apart</span></div>` +
    table(b.ships, {
      'Path length': (s) => s.traveled.toFixed(1) + ' m',
      Thrust: (s) => s.accel.length().toFixed(1) + ' m/s²',
      Speed: (s) => s.vel.length().toFixed(1) + ' m/s',
      'Mean profile': (s) => (b.tick ? (s.exposure / b.tick).toFixed(1) + ' m²' : '—'),
      Drive: (s) => Math.round(s.drive) + '%',
      Reactor: (s) => Math.round(s.reactor) + '%',
      Shots: (s) => s.shots,
      Hits: (s) => s.hits,
      Accuracy: (s) => percent(s.hits, s.shots),
    })
  )
}
export function results(r) {
  return (
    table(r.data, {
      Wins: (s) => s.wins,
      'Win rate': (s) => percent(s.wins, r.count),
      'Mean path': (s) => s.traveled.toFixed(1) + ' m',
      'Mean hull left': (s) => s.hp.toFixed(1) + '%',
      'Mean profile': (s) => s.area.toFixed(2) + ' m²',
      Accuracy: (s) => percent(s.hits, s.shots),
    }) +
    `<p>${r.count} duels · ${r.draws} draws · ${r.duration.toFixed(1)} s average duration · ${(100 * r.contactFraction).toFixed(2)}% of ticks in contact</p>`
  )
}
export function lineage(gen, pair, history) {
  return (
    heading('Evolution') +
    '<p>Generation ' +
    gen +
    ' · 8 candidates</p>' +
    '<p>Six offspring compete with both parents in 64 side-swapped duels. The top two enter the next generation.</p>' +
    '<h4>Live thruster layout</h4>' +
    pair
      .map(
        (d, i) =>
          '<p class="team ' + team(i) + '">' + letters[i] + ' / ' + d.flight.ports.join(' · ') + '</p>',
      )
      .join('') +
    (history.length
      ? '<h4>Top survivors</h4><table><tr><th>Gen</th><th>Hull</th><th>Wins</th></tr>' +
        history
          .map(
            (h) => '<tr><td>' + h.gen + '</td><td>' + nameOf(h.d) + '</td><td>' + h.wins + ' / 8</td></tr>',
          )
          .join('') +
        '</table>'
      : '<p>Survivors appear after the first duel.</p>')
  )
}
export const heading = (text) =>
  `<div class="row"><h2>${text}</h2><button class="close" title="Close">${icon('X')}</button></div>`
const select = (id, list, val) =>
  `<select id="${id}" aria-label="${id}">${Object.entries(list)
    .map(([key, v]) => `<option value="${key}" ${key == val ? 'selected' : ''}>${v}</option>`)
    .join('')}</select>`
const check = (id, label, val) =>
  `<label>${label}<input id="${id}" type="checkbox" ${val ? 'checked' : ''}></label>`
export function designer(drafts, index) {
  const d = drafts[index]
  const slider = (key, label) =>
    `<label><span>${label}</span><input type="range" id="${key}" min="1" max="16" step=".1" value="${d[key]}"><output>${d[key]}</output></label>`
  return (
    heading('Shipyard') +
    `<div class="switch">${drafts.map((_, i) => `<button data-ship="${i}" class="${team(i)} ${index === i ? 'active' : ''}">Ship ${letters[i]}</button>`).join('')}</div>
    <h4>Hull preset</h4>
    <div class="presets">${Object.keys(presets)
      .map((k) => `<button class="${nameOf(d) === k ? 'active' : ''}" data-preset="${k}">${k}</button>`)
      .join('')}</div>
    ${['Box', 'Rod'].includes(d.shape) ? slider('width', 'Width / height') : ''}
    ${['Box', 'Cylinder'].includes(d.shape) ? slider('depth', 'Depth / height') : ''}
    <p id="size" class="nums">${size(d)} · 64 m³</p>
    <h4>Weapons · ${weaponCost(d)} / ${WEAPON_BUDGET} points</h4>
    ${d.guns
      .map(
        (kind, i) => `<div class="mount"><span class="nums">0${i + 1}</span>
    ${select('gun' + i, Object.fromEntries(Object.entries(weapons).map(([k, v]) => [k, v.label + ' · ' + v.cost])), kind)}
    ${select('face' + i, Object.fromEntries(Object.keys(faces).map((k) => [k, k])), d.faces[i])}</div>`,
      )
      .join('')}
    <p>A sniper cannon uses two points and replaces the last other standard gun. Switching back restores a machine gun.</p>
    <h4>Thruster faces</h4>
    <div class="ports">${d.flight.ports.map((face, i) => select('port' + i, Object.fromEntries(Object.keys(faces).map((k) => [k, k])), face)).join('')}</div>
    <p>Exhaust points out of each face. Offspring inherit the mount layout and how the pilot fires each jet.</p>
    <button class="primary" id="apply">Apply & restart duel</button>`
  )
}
export function settings(cfg, view) {
  return (
    heading('Arena settings') +
    `<h4>Simulation</h4>
    <label>Duel seed<input id="seed" type="number" min="1" max="99999999" value="${cfg.seed}"></label>
    ${check('roll', 'Allow both pilots to roll', cfg.roll)}
    ${check('loop', 'Advance generations automatically', cfg.loop)}
    <h4>Display</h4>${check('showGrid', 'Reference grid', view.grid)}${check('tracks', 'Flight trails', view.tracks)}
    <p>Changing the seed or roll restarts the duel. Both ships get six thrusters. Longer hulls turn more slowly. Impacts can reduce drive power or slow weapon recharge.</p>
    <button class="primary" id="apply">Save settings</button>`
  )
}
export function experiment(cfg, pair) {
  return (
    heading('Run batch') +
    `
    <p>Compare the two current designs without breeding. Each seed runs twice with the starting sides reversed.</p>
    <h4>Matchup · Seed ${cfg.seed} · Roll ${cfg.roll ? 'on' : 'off'}</h4>
    <div class="row"><strong class="a team">A / ${nameOf(pair[0])}</strong>vs<strong class="b team">B / ${nameOf(pair[1])}</strong></div>
    <label>Number of duels ${select('count', { 20: 20, 100: 100, 500: 500, 1000: 1000 }, 100)}</label>
    <button class="primary" id="run">Run batch</button><div id="log"></div>`
  )
}
