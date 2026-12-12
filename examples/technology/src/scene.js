import {
  BoxGeometry, Color, DirectionalLight, EdgesGeometry, GridHelper, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, OrthographicCamera, PMREMGenerator, Scene, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const depth = { cladding: 1.76, rails: .57, insulation: -.37, wall: -1.53 };
// Offset the warm key light without changing the terracotta or wool palette.
const concrete = { face: 0x6d8093, joints: 0x455b70 };
const fittings = { bracket: 0x80ac95, pin: 0x5d896e, rearPlate: 0x99c3a9 };

export function mountScene(viewport, canvas, context, onLost, { materialStudy = false, onFrame } = {}) {
  const renderer = new WebGLRenderer({ canvas, context });
  const world = new Scene();
  const camera = new OrthographicCamera(-4, 4, 2.5, -2.5, .1, 50);
  const unit = new BoxGeometry();
  const edges = new EdgesGeometry(unit);
  const outline = new LineBasicMaterial({ color: 0xf3e7ad });
  const materials = new Map();
  const pieces = new Map();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let environment;
  let spread = 1;
  let spreadTarget = spread;
  let frame = 0;
  let draws = 0;

  canvas.setAttribute('aria-hidden', 'true');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  world.background = new Color(0x17251f);
  const sky = new HemisphereLight(0xffecc8, 0x536e65, 2.15);
  const key = new DirectionalLight(0xffead5, 2.15);
  const fill = new DirectionalLight(0xcbe6ff, .9);
  key.position.set(4, 7, 5);
  fill.position.set(-5, 2, -4);
  const grid = new GridHelper(13, 26, 0x798573, 0x485a4f);
  grid.position.y = -.14;
  world.add(sky, key, fill, grid);
  if (materialStudy) {
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(renderer);
    environment = generator.fromScene(room, .04);
    world.environment = environment.texture;
    room.dispose();
    generator.dispose();
  }

  function block(parent, color, size, position) {
    if (!materials.has(color)) materials.set(color, new MeshStandardMaterial({ color, roughness: .88 }));
    const mesh = new Mesh(unit, materials.get(color));
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
  }

  for (const layer of Object.keys(depth)) {
    const group = new Group();
    const highlight = new LineSegments(edges, outline);
    highlight.scale.set(3.38, 2.76, .31);
    highlight.position.y = 1.37;
    highlight.visible = false;
    group.add(highlight);
    world.add(group);
    pieces.set(layer, { group, highlight });
  }

  const outer = pieces.get('cladding').group;
  const terracotta = [0xaf593e, 0xbb6346, 0xa65540, 0xba6c51, 0xb35e43];
  for (let row = 0; row < terracotta.length; row += 1) {
    const y = .33 + row * .52;
    block(outer, terracotta[row], [1.61, .49, .15], [-.82, y, 0]);
    block(outer, terracotta[(row + 2) % terracotta.length], [1.61, .49, .15], [.82, y, 0]);
  }

  const rails = pieces.get('rails').group;
  for (const x of [-1.23, 0, 1.23]) {
    block(rails, 0x93af9e, [.12, 2.60, .12], [x, 1.37, 0]);
    for (const y of [.68, 2.04]) {
      block(rails, fittings.bracket, [.27, .14, .26], [x, y, -.12]);
      block(rails, fittings.pin, [.08, .08, .33], [x, y, -.25]);
    }
  }
  for (const y of [.55, 1.37, 2.19]) block(rails, 0x526d61, [3.2, .085, .087], [0, y, .06]);

  const wool = pieces.get('insulation').group;
  for (const x of [-1.09, 0, 1.09]) {
    block(wool, 0xcbb074, [1.05, 2.57, .22], [x, 1.37, 0]);
    for (const y of [.38, .98, 1.57, 2.18]) block(wool, 0x9e8453, [1.045, .023, .017], [x, y, .112]);
  }

  const wall = pieces.get('wall').group;
  block(wall, concrete.face, [3.24, 2.63, .28], [0, 1.37, 0]);
  for (const y of [.69, 1.37, 2.05]) block(wall, concrete.joints, [3.25, .026, .016], [0, y, -.144]);
  for (const x of [-1.23, 0, 1.23]) {
    for (const y of [.68, 2.04]) block(wall, fittings.rearPlate, [.22, .16, .055], [x, y, -.163]);
  }

  function render(time) {
    renderer.render(world, camera);
    canvas.dataset.frames = String(++draws);
    onFrame?.(time);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(2.4, 3.08 / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    render();
  }

  function setSpread(value, time) {
    spread = value;
    for (const [layer, { group }] of pieces) group.position.z = depth[layer] * value;
    canvas.dataset.spread = value.toFixed(3);
    render(time);
  }

  function stopSeparation() {
    cancelAnimationFrame(frame);
    frame = 0;
    delete canvas.dataset.moving;
  }

  function settleReduced() {
    if (!motion.matches || !frame) return;
    stopSeparation();
    setSpread(spreadTarget);
  }

  const observer = new ResizeObserver(resize);
  const lost = event => {
    event.preventDefault();
    onLost();
  };
  canvas.addEventListener('webglcontextlost', lost);
  motion.addEventListener('change', settleReduced);
  viewport.append(canvas);
  observer.observe(viewport);
  camera.position.set(4.5, 3.4, 5.9);
  camera.lookAt(0, 1.16, 0);
  resize();

  function frameView({ degrees, focus = [0, 1.16, 0], zoom = 1 }) {
    const [x, y, z] = focus;
    const radians = degrees * Math.PI / 180;
    camera.position.set(x + Math.sin(radians) * 7.5, y + 2.24, z + Math.cos(radians) * 7.5);
    camera.lookAt(x, y, z);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    render();
  }

  return {
    setLighting(mode) {
      sky.intensity = mode === 'raking' ? .55 : 2.15;
      key.intensity = mode === 'raking' ? 3.2 : 2.15;
      key.position.set(...(mode === 'raking' ? [6, 2, -.8] : [4, 7, 5]));
      fill.intensity = mode === 'raking' ? .35 : .9;
      render();
    },
    setFinish(finish) {
      for (const color of terracotta) {
        const material = materials.get(color);
        material.metalness = .12;
        material.roughness = finish === 'satin' ? .24 : .88;
      }
      canvas.dataset.finish = finish;
      render();
    },
    select(layer) {
      for (const [name, { highlight }] of pieces) highlight.visible = name === layer;
      render();
    },
    frameView,
    pointAt(degrees) { frameView({ degrees }); },
    separate(expanded, animate = true) {
      stopSeparation();
      const target = expanded ? 1 : .25;
      spreadTarget = target;
      if (!animate || motion.matches || spread === target) {
        setSpread(target);
        return;
      }
      const initial = spread;
      const start = performance.now();
      canvas.dataset.moving = 'true';
      const step = now => {
        const progress = Math.max(0, Math.min((now - start) / 240, 1));
        setSpread(initial + (target - initial) * (1 - (1 - progress) ** 3), now);
        if (progress < 1) frame = requestAnimationFrame(step);
        else stopSeparation();
      };
      frame = requestAnimationFrame(step);
    },
    dispose() {
      observer.disconnect();
      stopSeparation();
      motion.removeEventListener('change', settleReduced);
      canvas.removeEventListener('webglcontextlost', lost);
      unit.dispose();
      edges.dispose();
      outline.dispose();
      for (const material of materials.values()) material.dispose();
      world.environment = null;
      environment?.dispose();
      grid.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      canvas.remove();
    },
  };
}
