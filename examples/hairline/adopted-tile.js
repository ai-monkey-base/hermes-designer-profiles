// studio-mark.svg gives the rounded tile and the off-centre circular badge.
const { Cam, facing, fit, mk, pointer, prism, proj, put, register, rings, solid, spring, stepS, disposer } = HL;

function mount({ stage, svg, read }, value) {
  const cleanup = disposer();
  const camera = Cam(45, 0.58, 2.2);
  fit(camera, [[5, 8, 0], [91, 8, 0], [91, 66, 0], [5, 66, 0], [30, 35, 27]], 200, 160);
  const project = proj(camera), front = facing(camera);
  const root = mk("g", {}, svg);
  const tile = solid(mk("g", { "data-part": "tile" }, root));
  const badge = solid(mk("g", { "data-part": "badge" }, root));
  const [tileRing, tileInset] = rings(5, 8, 91, 66, 7, 1.5);
  const [badgeRing, badgeInset] = rings(18, 23, 42, 47, 12, 1.1);
  put(tile, prism(project, front, tileRing, tileInset, 0, 7));
  badge.sil.classList.add("hi");

  const height = spring(11, { eps: 0.04 });
  let intensity = value, over = false, previous = NaN;
  const animation = register(stage, (dt) => {
    const moving = stepS(height, dt);
    if (previous !== height.x) {
      put(badge, prism(project, front, badgeRing, badgeInset, 7, height.x));
      previous = height.x;
    }
    return moving;
  });
  cleanup.add(animation.unregister);

  function retarget() {
    height.t = 11 + (over ? intensity : 0);
    read.textContent = over ? "badge raised" : "rest";
    animation.wake();
  }
  cleanup.add(pointer(stage, {
    move: (point) => {
      const centre = project(30, 35, 13);
      over = Math.hypot(point[0] - centre[0], point[1] - centre[1]) < 40;
      retarget();
    },
    leave: () => { over = false; retarget(); },
  }));
  cleanup.add(() => svg.replaceChildren());
  retarget();
  return {
    set: (value) => { intensity = value; retarget(); },
    destroy: cleanup.dispose,
  };
}

hairline({
  name: "adopted-tile",
  means: "A rounded tile keeps its offset circular badge, which rises under the pointer.",
  rules: [1, 4, 5, 7, 9],
  range: [4, 9, 15],
  tour: [[185, 140], [216, 162], null],
  mount,
});
