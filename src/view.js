import * as T from 'three'
import { sky } from './sky.js'
import { colors, model, halo, dispose } from './models.js'
import { rng, ARENA_RADIUS } from './sim.js'

const vec = (...args) => new T.Vector3(...args)
const forward = vec(0, 0, 1)

function gridPlane() {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(300, 300),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
      varying vec2 xy;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec2 xy;
      void main(){
        vec2 p=xy/4.;
        vec2 d=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.0001));
        float line=1.-min(1.,min(d.x,d.y));
        float crosshair=1.-smoothstep(2.,4.,max(d.x,d.y));
        float fade=1.-smoothstep(7.,50.,length(xy));
        gl_FragColor=vec4(.31,.62,.88,fade*line*(.19+crosshair*.58));
      }`,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

// Reuse the short-lived beam and light meshes across frames.
function effects(scene) {
  const sticks = [],
    lights = []
  let n = 0,
    l = 0
  const geom = new T.CylinderGeometry(1, 1, 1, 7)
  geom.rotateX(Math.PI / 2)
  return {
    begin() {
      n = 0
      l = 0
    },
    streak(a, b, color, width, opacity = 1) {
      let obj = sticks[n++]
      if (!obj) {
        obj = new T.Mesh(
          geom,
          new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
        )
        scene.add(obj)
        sticks.push(obj)
      }
      obj.visible = true
      obj.position.lerpVectors(a, b, 0.5)
      obj.scale.set(width, width, a.distanceTo(b))
      obj.lookAt(b)
      obj.material.color.set(color)
      obj.material.opacity = opacity
    },
    light(p, color, size, opacity = 1) {
      let o = lights[l++]
      if (!o) {
        o = halo(color, size)
        lights.push(o)
        scene.add(o)
      }
      o.visible = true
      o.position.copy(p)
      o.material.color.set(color)
      o.material.opacity = opacity
      o.scale.setScalar(size)
    },
    end() {
      for (let i = n; i < sticks.length; i++) sticks[i].visible = false
      for (let i = l; i < lights.length; i++) lights[i].visible = false
    },
  }
}

export function createView(canvas) {
  sky(document.querySelector('#sky'))
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 600)
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight(0xcde3ff, 0x8391c2, 1.62))
  const sun = new T.DirectionalLight(0xfff4e5, 2.65)
  const rim = new T.DirectionalLight(0x8bbcff, 3.1)
  scene.add(sun, rim)
  const localGrid = new T.Group(),
    grid = gridPlane()
  localGrid.add(grid)
  scene.add(localGrid)
  const boundary = new T.Group()
  for (let j = 0; j < 3; j++) {
    const points = []
    for (let i = 0; i < 144; i++) {
      const a = (i * Math.PI) / 72
      points.push(vec(Math.cos(a) * ARENA_RADIUS, 0, Math.sin(a) * ARENA_RADIUS))
    }
    const line = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineDashedMaterial({
        color: 0x74c8ff,
        transparent: true,
        depthWrite: false,
        opacity: j ? 0.13 : 0.26,
        dashSize: 0.46,
        gapSize: 0.42,
      }),
    )
    line.computeLineDistances()
    if (j === 1) line.rotation.x = Math.PI / 2
    if (j === 2) line.rotation.z = Math.PI / 2
    boundary.add(line)
  }
  scene.add(boundary)
  const random = rng(77)
  const stars = new T.BufferGeometry()
  const dots = []
  for (let i = 0; i < 2600; i++)
    dots.push((random() - 0.5) * 260, (random() - 0.5) * 260, (random() - 0.5) * 260)
  stars.setAttribute('position', new T.Float32BufferAttribute(dots, 3))
  const dust = new T.Points(
    stars,
    new T.PointsMaterial({ color: 0xc3ddff, size: 0.095, transparent: true, opacity: 0.64 }),
  )
  scene.add(dust)
  const fx = effects(scene)
  let models = [],
    events = [],
    paths = [],
    lastDesigns = []
  const state = { camera: 'Auto', grid: true, tracks: true, zoom: 1, az: -0.42, el: 0.34, preview: -1 }
  const right = vec(),
    up = vec(0, 1, 0),
    out = vec(),
    center = vec()
  const tracking = vec()
  let pullback = 0
  function reset(b) {
    tracking.lerpVectors(b.ships[0].pos, b.ships[1].pos, 0.5)
    pullback = 0
    events = []
    paths = [[], []]
    up.set(0, 1, 0)
    const ids = b.ships.map((s) => JSON.stringify(s.d))
    if (ids.join() !== lastDesigns.join()) {
      models.forEach((m) => dispose(m.group))
      models = b.ships.map(model)
      models.forEach((m) => scene.add(m.group))
      lastDesigns = ids
    }
  }
  function collect(b) {
    for (const e of b.events) {
      const life = e.type === 'flash' ? 0.1 : e.type === 'beam' ? 0.24 : 0.35
      events.push({ ...e, life, start: b.time })
    }
    tracking.lerp(vec().lerpVectors(b.ships[0].pos, b.ships[1].pos, 0.5), 0.052)
    if (b.tick % 4 === 0)
      for (const s of b.ships) {
        const list = paths[s.id]
        list.unshift(s.pos.clone())
        if (list.length > 46) list.pop()
      }
    events = events.filter((e) => b.time < e.start + e.life)
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()

  function draw(b) {
    const [a, c] = b.ships
    const preview = state.preview
    center.lerpVectors(a.pos, c.pos, 0.5)
    right.set(1, 0, 0)
    up.set(0, 1, 0)
    out.set(0, 0, 1)
    localGrid.position.set(0, preview < 0 ? -14 : -6.5, 0)
    grid.visible = state.grid
    boundary.visible = state.grid && preview < 0
    const mode = state.camera
    const focus = preview >= 0 ? preview : mode === 'Ship A' ? 0 : mode === 'Ship B' ? 1 : -1
    const profile = mode === 'A → B' ? 1 : mode === 'B → A' ? 0 : -1
    let az = state.az,
      el = state.el
    const dist = a.pos.distanceTo(c.pos)
    const span = Math.max(a.size.length(), c.size.length())
    let distance = (dist + Math.max(18, span * 1.35)) / (0.65 * Math.min(camera.aspect, 1.85))
    if (mode === 'Auto') {
      // Frame the actual world axes, never the line joining the ships.
      az = -0.44
      el = 0.39
      center.copy(tracking)
      const eye = vec(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      const horizontal = up.clone().cross(eye).normalize(),
        vertical = eye.clone().cross(horizontal)
      let fit = 37
      for (const s of b.ships) {
        const p = s.pos.clone().sub(center)
        const radius = s.size.length() * 0.5
        const depth = p.dot(eye)
        const x = (Math.abs(p.dot(horizontal)) + radius + 1) / (0.29 * camera.aspect)
        const y = (Math.abs(p.dot(vertical)) + radius) / 0.193
        fit = Math.max(fit, depth + Math.max(x, y))
      }
      pullback = Math.max(fit, pullback - 0.22)
      distance = pullback
    }
    if (mode === 'Fixed') {
      center.set(0, 0, 0)
      distance = 135 / Math.min(1, camera.aspect)
      az = -0.44
      el = 0.39
    }
    if (focus >= 0) {
      const ship = b.ships[focus]
      center.copy(ship.pos)
      distance = (ship.size.length() * 2.15) / Math.min(1, camera.aspect)
    }
    if (profile >= 0 && preview < 0) {
      center.copy(b.ships[profile].pos)
      const sight = b.ships[1 - profile].pos.clone().sub(center).normalize()
      az = Math.atan2(sight.x, sight.z)
      el = Math.asin(Math.max(-1, Math.min(1, sight.y)))
      distance = dist
    }
    // Fit the entire nose-on silhouette while keeping the eye on the firing ship.
    let fov = 36
    if (profile >= 0 && preview < 0) {
      const s = b.ships[profile]
      const halfAngle =
        Math.hypot(s.half.x, s.half.y) /
        (Math.max(1, distance - s.half.z) * 0.64 * Math.min(1, camera.aspect))
      fov = Math.max(36, (Math.atan(halfAngle) * 360) / Math.PI)
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    camera.clearViewOffset()
    if (preview >= 0 && w <= 600) {
      const top = h * 0.35
      camera.setViewOffset(w, h, 0, (h - top) / 2, w, h)
      distance *= Math.max(1, (w / top) * 1.22)
    } else if (mode === 'Auto' && !document.querySelector('#telemetry').hidden && w > 820) {
      const margin = 330
      camera.setViewOffset(w, h, -margin / 2, 0, w, h)
      distance *= w / (w - margin)
    }
    camera.fov = fov
    camera.updateProjectionMatrix()
    if (mode === 'Auto' && camera.aspect > 1) center.addScaledVector(up, 0.048 * distance)
    if (preview >= 0 && innerWidth > 600) {
      const shift =
        (0.325 * distance * camera.aspect * (document.querySelector('#dialog').offsetWidth + 18)) /
        canvas.clientWidth
      center.addScaledVector(right, shift * Math.cos(az)).addScaledVector(out, -shift * Math.sin(az))
    }
    camera.up.copy(up)
    camera.position
      .copy(center)
      .addScaledVector(right, (Math.sin(az) * Math.cos(el) * distance) / state.zoom)
      .addScaledVector(out, (Math.cos(az) * Math.cos(el) * distance) / state.zoom)
      .addScaledVector(up, (Math.sin(el) * distance) / state.zoom)
    camera.lookAt(center)
    camera.updateMatrixWorld()
    sun.position
      .copy(camera.position)
      .sub(center)
      .normalize()
      .addScaledVector(up, 1.5)
      .addScaledVector(right, -0.6)
    rim.position.copy(out).negate().addScaledVector(right, 0.8)
    fx.begin()
    for (const s of b.ships) {
      const { group, jets, turrets } = models[s.id]
      group.visible = (preview < 0 || preview === s.id) && (profile < 0 || profile === s.id || preview >= 0)
      group.position.copy(s.pos)
      group.quaternion.copy(s.q)
      for (const [i, g] of turrets.entries()) {
        const aim = b.ships[1 - s.id].pos
          .clone()
          .sub(s.pos)
          .applyQuaternion(s.inv)
          .sub(g.position)
          .normalize()
        const normal = s.guns[i].normal
        g.quaternion.setFromUnitVectors(forward, aim.dot(normal) > 0 ? aim : normal)
      }
      for (const [i, { plume, bloom }] of jets.entries()) {
        const power = s.jets[i].power
        const len = power * (2.9 + 0.22 * Math.sin(b.time * 60))
        plume.visible = power > 0.015
        plume.position.z = -0.46 - len / 2
        plume.scale.y = len
        bloom.material.opacity = 0.09 + power * 1.55
      }
      if (state.tracks && preview < 0 && profile < 0) {
        const points = paths[s.id]
        for (let i = 1; i < points.length; i++)
          fx.streak(points[i - 1], points[i], colors[s.id], 0.055, 0.87 * (1 - i / points.length))
      }
    }
    if (preview < 0) {
      for (const r of b.rounds) {
        const sniper = r.kind === 'Sniper',
          missile = r.kind === 'Missile',
          color = colors[r.owner]
        const tail = r.pos.clone().addScaledVector(r.vel, sniper ? -0.047 : missile ? -0.12 : -0.024)
        fx.streak(r.pos, tail, color, missile ? 0.09 : 0.046)
        fx.streak(r.pos, tail, color, missile ? 0.21 : 0.105, 0.2)
        fx.streak(r.pos, tail, 0xffffff, sniper ? 0.05 : 0.019)
        fx.light(r.pos, color, missile ? 2.2 : 1)
        if (missile || sniper) fx.light(r.pos, 0xffffff, 0.52)
      }
      for (const e of events) {
        const t = (b.time - e.start) / e.life,
          fade = 1 - t
        const color = colors[e.owner]
        if (e.type === 'beam') {
          for (const [w, alpha] of [
            [0.025, 1],
            [0.065, 0.67],
            [0.16, 0.16],
            [0.3, 0.07],
          ])
            fx.streak(e.pos, e.end, w < 0.04 ? 0xffffff : color, w, alpha * fade)
        } else {
          const size = e.kind === 'Missile' || e.kind === 'Sniper' ? 4.6 : 2
          fx.light(e.pos, color, size * fade)
          fx.light(e.pos, 0xffffff, 0.7 * fade)
          if (e.type === 'hit')
            for (let i = 0; i < 12; i++) {
              const ray = vec(Math.cos(2.4 * i), Math.sin(2.4 * i), Math.cos(7 * i)).multiplyScalar(
                size * (0.37 + 0.06 * i) * t,
              )
              const start = e.pos.clone().add(ray)
              fx.streak(
                start,
                start.clone().addScaledVector(ray, 0.28),
                i % 3 ? color : 0xffffff,
                0.022,
                fade,
              )
            }
        }
      }
    }
    fx.end()
    renderer.render(scene, camera)
  }
  return { state, reset, collect, draw }
}
