import './style.css'
import { design, fitWeapon, battle, step, DT, nameOf, presets } from './sim.js'
import { createView } from './view.js'
import { generation, populationSize, selectSurvivors } from './experiments.js'
import {
  $,
  all,
  icon,
  cards,
  time,
  letters,
  telemetry,
  designer,
  settings,
  experiment,
  results,
  lineage,
} from './ui.js'

all('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))
const view = createView($('#arena'))
const state = view.state
let pair = [design('Cube'), design('Ruler')]
let cfg = { seed: 1, roll: true, loop: true }
const breeders = []
const generationDelay = 2.5
let gen = 1,
  selection,
  request = 0,
  history = [],
  showEvolution = false
function refreshLineage() {
  if (!showEvolution) return
  $('#telemetry').innerHTML = lineage(gen, pair, history)
  $('#telemetry .close').onclick = () => switchPanel(false, false)
}
function switchPanel(evolution, visible) {
  showEvolution = evolution && visible
  $('#telemetry').hidden = !visible
  $('#stats').classList.toggle('active', visible && !showEvolution)
  $('#stats svg:last-child').style.transform = visible && !showEvolution ? 'rotate(180deg)' : ''
  all('nav button').forEach((el) =>
    el.classList.toggle('current', el.dataset.page === (showEvolution ? 'evolve' : 'arena')),
  )
  if (showEvolution) refreshLineage()
  else if (visible) $('#telemetry').innerHTML = telemetry(b)
}
function breed() {
  const id = ++request
  selection = null
  const job = { request: id, pair, seed: cfg.seed, roll: cfg.roll }
  const groups = Math.min(Math.max(1, (navigator.hardwareConcurrency || 2) - 1), Math.max(1, speed / 8))
  const scores = []
  while (breeders.length > groups) breeders.pop().terminate()
  for (let group = 0; group < groups; group++) {
    const engine = (breeders[group] ??= new Worker(new URL('./worker.js', import.meta.url), {
      type: 'module',
    }))
    engine.onmessage = ({ data }) => {
      if (data.request !== request || selection) return
      scores.push(...data.scores)
      if (scores.length === populationSize) selection = selectSurvivors(scores)
    }
    engine.onerror = () => {
      if (request !== id || selection) return
      for (const w of breeders.splice(0)) w.terminate()
      selection = generation(job)
    }
    engine.postMessage({ ...job, group, groups })
  }
}
function nextGeneration() {
  if (!selection) return
  history.unshift({ gen, ...selection.ranked[0] })
  history.length = Math.min(history.length, 8)
  pair = selection.pair
  gen++
  restart(cfg.seed + 2)
}
function reseed() {
  gen = 1
  history = []
  restart()
}
let b,
  paused = false,
  speed = 1,
  page = 'arena',
  worker,
  draft,
  editIndex,
  savedView
let accumulator = 0,
  finished = 0,
  previous = performance.now(),
  lastStats = 0
function pause(value) {
  paused = value
  $('#play').innerHTML = icon(paused ? 'Play' : 'Pause')
  $('#play').title = paused ? 'Play (Space)' : 'Pause (Space)'
}
function restart(seed = cfg.seed) {
  cfg.seed = seed
  b = battle(pair, seed, cfg.roll)
  accumulator = finished = 0
  view.reset(b)
  cards(pair)
  all('[data-edit]').forEach((btn) => (btn.onclick = () => open('designer', +btn.dataset.edit)))
  $('#result').hidden = true
  $('#duel').textContent = 'Gen ' + String(gen).padStart(3, '0')
  $('#duel').title = 'Evolution running · Seed ' + seed
  refreshLineage()
  breed()
  pause(false)
}
function advance() {
  if (b.result !== null) return
  step(b)
  view.collect(b)
  if (b.result !== null) {
    const w = b.result
    $('#result').innerHTML =
      `<h2 class="team ${w ? 'b' : 'a'}">${w < 0 ? 'Draw' : 'Ship ' + letters[w] + ' wins'}</h2>
      <p>${w < 0 ? 'Equal hull remaining' : nameOf(pair[w]) + ' · ' + b.ships[w].hp.toFixed(1) + '% hull left'} · ${time(b.time)}</p>
      <span class="nums" id="next"></span>`
    $('#result').hidden = false
    if (!cfg.loop) pause(true)
  }
}
function frame(now) {
  const elapsed = Math.min(0.15, (now - previous) / 1000)
  previous = now
  if (!paused && page === 'arena' && !document.hidden) {
    accumulator += elapsed * speed
    while (accumulator >= DT && b.result === null) {
      advance()
      accumulator -= DT
    }
    if (b.result !== null) {
      finished += accumulator
      accumulator = 0
      if (!paused && finished >= generationDelay) nextGeneration()
    }
  }
  if (page === 'arena') {
    const status = b.result !== null ? 'Ended' : paused ? 'Paused' : 'Live'
    if ($('#status').textContent !== status) {
      $('#status').textContent = status
      $('#status').classList.toggle('idle', status !== 'Live')
    }
    $('#time').textContent = time(b.time)
    b.ships.forEach((s, i) => {
      $('#bar' + i).style.width = s.hp + '%'
      $('#hp' + i).textContent = Math.ceil(s.hp) + '%'
    })
    if (b.result !== null) {
      const next = selection?.pair.map(nameOf).join(' vs ')
      $('#next').textContent = !next
        ? 'Selecting survivors…'
        : paused
          ? 'Paused · Gen ' + (gen + 1) + ' ready'
          : 'Gen ' +
            (gen + 1) +
            ' · ' +
            next +
            (speed >= 4 ? '' : ' in ' + Math.ceil((generationDelay - finished) / speed) + 's')
    }
    if (!showEvolution && !$('#telemetry').hidden && now - lastStats > 100) {
      $('#telemetry').innerHTML = telemetry(b)
      lastStats = now
    }
  }
  if (page === 'arena' || page === 'designer') view.draw(page === 'arena' ? b : preview)
  requestAnimationFrame(frame)
}

const views = ['Auto', 'Orbit', 'Fixed', 'Ship A', 'Ship B', 'A → B', 'B → A']
function camera(mode) {
  state.camera = mode
  state.zoom = 1
  state.az = mode === 'Ship A' ? 0.72 : -0.72
  state.el = 0.35
  $('#camera span').textContent = mode
  $('#modes').hidden = true
  all('#modes button').forEach((el) => el.classList.toggle('active', el.textContent === mode))
}
$('#modes').innerHTML = views.map((m) => `<button>${m}</button>`).join('')
all('#modes button').forEach((el) => (el.onclick = () => camera(el.textContent)))
$('#camera').onclick = () => ($('#modes').hidden = !$('#modes').hidden)
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#camera,#modes')) $('#modes').hidden = true
})
$('#focus').onclick = () => camera('Auto')
$('#grid').onclick = () => $('#grid').classList.toggle('on', (state.grid = !state.grid))
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
document.onfullscreenchange = () =>
  ($('#full').innerHTML = icon(document.fullscreenElement ? 'Minimize' : 'Maximize'))
let drag
const canvas = $('#arena')
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY }
}
canvas.onlostpointercapture = () => (drag = null)
canvas.onpointermove = (e) => {
  if (!drag) return
  if (state.camera === 'Auto' || state.camera === 'Fixed' || state.camera.includes('→')) {
    const zoom = state.zoom
    camera('Orbit')
    state.az = -0.44
    state.el = 0.39
    state.zoom = zoom
  }
  state.az -= (e.clientX - drag.x) * 0.008
  state.el = Math.max(-1.5, Math.min(1.5, state.el + (e.clientY - drag.y) * 0.008))
  drag = { x: e.clientX, y: e.clientY }
}
canvas.onwheel = (e) => {
  e.preventDefault()
  state.zoom = Math.max(0.45, Math.min(3, state.zoom * Math.exp(-e.deltaY * 0.001)))
}
$('#reset').onclick = () => restart()
$('#play').onclick = () => (b.result !== null && paused ? nextGeneration() : pause(!paused))
$('#step').onclick = () => {
  pause(true)
  advance()
}
$('#stats').onclick = () => switchPanel(false, showEvolution || $('#telemetry').hidden)
const speedButtons = all('[data-speed]')
function setSpeed(value) {
  speed = value
  for (const button of speedButtons) {
    const selected = +button.dataset.speed === speed
    button.classList.toggle('active', selected)
    button.setAttribute('aria-pressed', String(selected))
  }
}
for (const button of speedButtons) button.onclick = () => setSpeed(+button.dataset.speed)
setSpeed(speed)

function stopJob() {
  worker?.terminate()
  worker = null
  all('#dialog select,#dialog input').forEach((el) => (el.disabled = false))
}
const panel = $('#dialog')
let preview
function close() {
  stopJob()
  if (page === 'designer') {
    Object.assign(state, savedView)
    view.reset(b)
  }
  page = 'arena'
  $('#overlay').hidden = true
  $('.hud').hidden = false
  all('nav button').forEach((el) => el.classList.toggle('current', el.dataset.page === page))
}
function updatePreview() {
  preview = battle(draft, cfg.seed)
  view.reset(preview)
  state.preview = editIndex
}
function editor(index) {
  editIndex = index
  state.az = index === 0 ? 0.8 : -0.8
  state.el = 0.37
  state.zoom = 1
  state.camera = 'Orbit'
  updatePreview()
  const d = draft[index]
  panel.innerHTML = designer(draft, index)
  all('[data-ship]').forEach((el) => (el.onclick = () => editor(+el.dataset.ship)))
  all('[data-preset]').forEach(
    (el) =>
      (el.onclick = () => {
        Object.assign(d, presets[el.dataset.preset])
        editor(index)
      }),
  )
  all('#dialog input').forEach(
    (el) =>
      (el.oninput = () => {
        d[el.id] = +el.value
        el.nextElementSibling.textContent = el.value
        $('#size').textContent = size(d) + ' · 64 m³'
        all('[data-preset]').forEach((btn) =>
          btn.classList.toggle('active', nameOf(d) === btn.dataset.preset),
        )
        updatePreview()
      }),
  )
  d.flight.ports.forEach((_, i) => {
    $('#port' + i).onchange = (e) => {
      d.flight.ports[i] = e.target.value
      updatePreview()
    }
  })
  d.guns.forEach((_, i) => {
    $('#gun' + i).onchange = (e) => {
      const scroll = panel.scrollTop
      fitWeapon(d, i, e.target.value)
      editor(index)
      panel.scrollTop = scroll
    }
    $('#face' + i).onchange = (e) => {
      d.faces[i] = e.target.value
      updatePreview()
    }
  })
  $('#apply').onclick = () => {
    pair = draft
    close()
    reseed()
  }
}
function run() {
  if (worker) {
    stopJob()
    $('#log').textContent = 'Stopped'
    $('#run').textContent = 'Run again'
    return
  }
  const job = { ...cfg, pair, type: 'batch', count: +$('#count').value }
  const log = $('#log')
  const progress = (n) => {
    log.innerHTML =
      '<div class="nums">Duels · ' +
      n +
      ' / ' +
      job.count +
      '</div><progress value="' +
      n +
      '" max="' +
      job.count +
      '"></progress>'
  }
  progress(0)
  $('#count').disabled = true
  $('#run').textContent = 'Stop'
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  worker.onerror = () => {
    stopJob()
    log.textContent = 'Run failed. Try again.'
    $('#run').textContent = 'Retry'
  }
  worker.onmessage = ({ data: { done, n } }) => {
    if (!done) return progress(n)
    stopJob()
    $('#run').textContent = 'Run again'
    log.innerHTML = results(done)
  }
  worker.postMessage(job)
}
function open(next, index = 0) {
  close()
  if (next === 'evolve') return switchPanel(true, !showEvolution)
  if (showEvolution) switchPanel(false, false)
  if (next === 'arena') return
  page = next
  all('nav button').forEach((el) => el.classList.toggle('current', el.dataset.page === page))
  $('#overlay').hidden = false
  $('#overlay').classList.toggle('editor', page === 'designer')
  $('.hud').hidden = page === 'designer'
  if (page === 'designer') {
    draft = structuredClone(pair)
    savedView = { ...state }
    editor(index)
  } else if (page === 'settings') {
    panel.innerHTML = settings(cfg, state)
    $('#apply').onclick = () => {
      if (!$('#seed').reportValidity() || !$('#seed').value) return
      const seed = +$('#seed').value,
        roll = $('#roll').checked
      const changed = cfg.seed !== seed || cfg.roll !== roll
      cfg = { seed, roll, loop: $('#loop').checked }
      state.tracks = $('#tracks').checked
      state.grid = $('#showGrid').checked
      $('#grid').classList.toggle('on', state.grid)
      close()
      if (changed) reseed()
    }
  } else {
    panel.innerHTML = experiment(cfg, pair)
    $('#run').onclick = run
    all('#dialog select,#dialog input').forEach((el) => (el.onchange = () => $('#log').replaceChildren()))
  }
  panel.scrollTop = 0
}
$('#overlay').onclick = (e) => {
  if (e.target === $('#overlay') || e.target.closest('.close')) close()
}
all('[data-page]').forEach((btn) => (btn.onclick = () => open(btn.dataset.page)))
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    close()
    if (showEvolution) switchPanel(false, false)
    $('#modes').hidden = true
  }
  if (page !== 'arena' || e.altKey || e.metaKey || e.ctrlKey) return
  const button = { Space: 'play', KeyR: 'reset', KeyF: 'focus', KeyG: 'grid', Period: 'step' }[e.code]
  if (button) {
    e.preventDefault()
    $('#' + button).click()
  }
})
restart()
camera('Auto')
requestAnimationFrame(frame)
