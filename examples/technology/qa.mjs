import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

export function measureInlineScripts(page, html) {
  return page.evaluate(source => {
    const parsed = new DOMParser().parseFromString(source, 'text/html');
    const encoder = new TextEncoder();
    let bytes = 0;
    for (const script of parsed.querySelectorAll('script:not([src])')) {
      const type = script.type.toLowerCase().split(';')[0].trim();
      const javascript = /^(?:application|text)\/(?:x-)?(?:java|ecma)script(?:1\.[0-5])?$/;
      if (!type || type === 'module' || javascript.test(type) || /^(text\/jscript|text\/livescript)$/.test(type)) {
        bytes += encoder.encode(script.textContent).length;
      }
    }
    return bytes;
  }, html);
}

export function measureTechnology(snapshot, initialScripts, inlineBytes = 0) {
  for (const file of initialScripts) {
    assert.ok(snapshot.has(file), `Initial script missing from the frozen build: ${file}`);
  }
  let initial = inlineBytes;
  let lazy = 0;
  for (const [file, bytes] of snapshot) {
    if (initialScripts.has(file)) initial += bytes.length;
    else if (/\.[cm]?js$/.test(file)) lazy += gzipSync(bytes).length;
  }
  assert.ok(initial > 0 && initial <= 30 * 1024, `Initial JS is ${initial} bytes`);
  assert.ok(lazy <= 230 * 1024, `Deferred JS is ${lazy} gzip bytes`);
  return { initial_js_bytes: initial, inline_js_bytes: inlineBytes, deferred_js_gzip_bytes: lazy };
}

const sceneResources = () => performance.getEntriesByType('resource').filter(entry => /\/scene-[^/]+\.js$/.test(entry.name)).length;

async function checkPanelBounds(page) {
  const inside = await page.locator('#viewport').evaluate(stage => {
    const panel = stage.closest('figure').getBoundingClientRect();
    return [stage, ...stage.querySelectorAll('canvas'), ...stage.closest('figure').querySelectorAll('.scene-bar button:not([hidden]), .range input')].every(element => {
      const bounds = element.getBoundingClientRect();
      return !bounds.width || (bounds.left >= panel.left && bounds.right <= panel.right);
    });
  });
  assert.ok(inside, 'The viewport and canvas must stay within the figure, clear of the legend');
  const markersAndLabelsFit = await page.locator('.layer-choice').evaluateAll(rows => rows.every(row => {
    const box = row.getBoundingClientRect();
    const marker = row.querySelector('i');
    const label = document.createRange();
    label.selectNodeContents(row.querySelector('span'));
    return getComputedStyle(marker).visibility === 'visible' && label.getClientRects().length > 0 &&
      [marker.getBoundingClientRect(), ...label.getClientRects()].every(rect => rect.width > 0 && rect.left >= box.left && rect.right <= box.right);
  }));
  assert.ok(markersAndLabelsFit, 'All four markers and full labels must fit in the legend');
}

export async function checkTechnology(page, capture, { name, staticView, audit, finishStartup }) {
  const layers = page.getByRole('group', { name: 'Слои фасада' });
  const cladding = layers.getByRole('button', { name: 'Облицовка' });
  await cladding.waitFor();
  assert.equal(await layers.getByRole('button').count(), 4);
  await cladding.focus();
  await finishStartup?.();
  await page.keyboard.press('Tab');
  const rails = layers.getByRole('button', { name: 'Подсистема' });
  assert.ok(await rails.evaluate(node => node === document.activeElement), 'Keyboard can reach each layer');
  assert.notEqual(await rails.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
  await page.keyboard.press('Enter');
  assert.equal(await rails.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('#material-note').textContent(), /Кронштейны удерживают направляющие/);
  assert.equal(await page.locator('#diagram').getAttribute('data-layer'), 'rails');
  const diagram = page.locator('#diagram');
  const canvas = page.locator('#viewport canvas');
  const open = page.getByRole('button', { name: 'Открыть 3D' });
  const materials = [
    ['rails', 'Подсистема', /Металлические направляющие.*нагрузку/],
    ['insulation', 'Утеплитель', /минеральной ваты.*снижают потери тепла/],
    ['wall', 'Несущая стена', /Бетонная стена.*основанием для крепежа/],
    ['cladding', 'Облицовка', /Керамические панели.*формируют наружную плоскость/],
  ];
  const materialNotes = {};
  for (const [key, label, expected] of materials) {
    const button = layers.getByRole('button', { name: label });
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.equal(await diagram.getAttribute('data-layer'), key);
    const note = page.locator('#material-note');
    assert.ok(await note.isVisible());
    materialNotes[key] = await note.textContent();
    assert.match(materialNotes[key], expected);
    if (!staticView && name === 'mobile') {
      await note.scrollIntoViewIfNeeded();
      await capture?.(`mobile_2d_${key}`);
    }
  }
  assert.ok(await page.getByRole('heading', { name: 'Что держит оболочку' }).isVisible());
  assert.ok(await diagram.isVisible());
  assert.equal(await canvas.count(), 0);
  assert.equal(await open.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(sceneResources), 0, '3D must load only on request');
  await checkPanelBounds(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture?.(staticView ? name : `${name}_static`);

  await open.focus();
  await page.keyboard.press('Enter');
  if (staticView) {
    await page.getByText('3D недоступно. Доступна схема.', { exact: true }).waitFor();
    assert.ok(await page.locator('#diagram').isVisible());
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.getByRole('slider').count(), 0);
    assert.equal(await page.evaluate(sceneResources), 0, 'Unsupported WebGL must never load the scene');
    for (const [, label, expectedText] of materials) {
      const button = layers.getByRole('button', { name: label });
      await button.press('Enter');
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.match(await page.locator('#material-note').textContent(), expectedText);
    }
    await capture?.(`${name}_no_webgl`);
    return { starts_in_2d: true, material_inspection: true, arbitrary_camera_angle: false, readable_static_fallback: true, no_scene_download: true };
  }

  await canvas.waitFor();
  await checkPanelBounds(page);
  await audit('scene_open');
  assert.equal(await page.evaluate(sceneResources), 1);
  assert.equal(await diagram.isVisible(), false);
  assert.equal(await page.locator('#scene-toggle').getAttribute('aria-expanded'), 'true');
  const slider = page.getByRole('slider', { name: 'Поворот', exact: true });
  const outsidePreset = page.getByRole('button', { name: 'Снаружи' });
  const insidePreset = page.getByRole('button', { name: 'Изнутри' });
  assert.equal(await slider.inputValue(), '38');
  assert.equal(await outsidePreset.getAttribute('aria-pressed'), 'true');
  const outside = await canvas.screenshot();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture?.(name);
  await insidePreset.click();
  assert.equal(await slider.inputValue(), '218');
  assert.equal(await insidePreset.getAttribute('aria-pressed'), 'true');
  assert.equal(await outsidePreset.getAttribute('aria-pressed'), 'false');
  assert.ok(await insidePreset.locator('.preset-mark').isVisible());
  assert.equal(await outsidePreset.locator('.preset-mark').isVisible(), false);
  const inside = await canvas.screenshot();
  assert.notDeepEqual(inside, outside, 'The outside and inside must render different geometry');
  if (name === 'desktop' || name === 'mobile') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture?.(`${name}_inside`);
  }
  await slider.press('ArrowRight');
  assert.equal(await slider.inputValue(), '219');
  assert.equal(await page.locator('#angle-value').textContent(), '219°');
  const sliderFrame = await canvas.screenshot();
  assert.notDeepEqual(sliderFrame, inside, 'The keyboard must rotate the geometry beyond the preset');
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 75, y, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await slider.inputValue(), '219');
  assert.equal(await insidePreset.getAttribute('aria-pressed'), 'false');
  assert.notDeepEqual(await canvas.screenshot(), sliderFrame, 'A pointer drag must rotate the geometry independently of the slider');
  await outsidePreset.click();
  assert.equal(await slider.inputValue(), '38');
  assert.equal(await outsidePreset.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await canvas.screenshot(), outside, 'The outside preset must restore the original view');

  const spread = page.getByRole('button', { name: 'Разнести слои' });
  const spreadFrame = await canvas.screenshot();
  const prior = Number(await canvas.getAttribute('data-frames'));
  await spread.press('Enter');
  assert.equal(await spread.getAttribute('aria-pressed'), 'false');
  const next = Number(await canvas.getAttribute('data-frames'));
  assert.equal(next - prior, 1, 'Reduced motion must change the assembly in a single draw');
  assert.notDeepEqual(await canvas.screenshot(), spreadFrame, 'Changes to spacing must be visible');
  assert.equal(Number(await canvas.getAttribute('data-frames')), next, 'Scene must stay idle between inputs');

  if (name === 'desktop') {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await spread.press('Enter');
    await page.waitForFunction(frames => Number(document.querySelector('canvas').dataset.frames) > frames + 1, next);
  }

  if (name === 'mobile') {
    await page.evaluate(() => window.scrollTo(0, 0));
    const viewport = await canvas.boundingBox();
    await page.mouse.move(viewport.x + 10, viewport.y + 10);
    await page.mouse.wheel(0, 260);
    await page.waitForFunction(() => window.scrollY > 0);

    await page.evaluate(() => window.scrollTo(0, 0));
    const touchX = Math.round(viewport.x + viewport.width / 2);
    const touchY = Math.round(viewport.y + viewport.height * .8);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: touchY }] });
      for (const distance of [25, 55, 90, 130, 175]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX, y: touchY - distance }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(() => window.scrollY > 0, null, { timeout: 5000 });
      assert.equal(await slider.inputValue(), '38', 'A vertical touch swipe over the canvas must not rotate it');
    } finally {
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await cdp.detach();
    }
  }

  await page.getByRole('button', { name: 'Вернуться к схеме' }).press('Enter');
  assert.equal(await canvas.count(), 0);
  assert.ok(await page.locator('#diagram').isVisible());
  assert.ok(await open.evaluate(node => node === document.activeElement));
  return {
    starts_in_2d: true, scene_loads_only_on_request: true,
    material_inspection: true, ...(name === 'mobile' ? { material_notes: materialNotes } : {}),
    scene_and_controls_contained: true, four_legend_markers_and_labels_fit: true,
    arbitrary_camera_angle: true, free_rotation: 'horizontal mouse drag on canvas',
    presets: ['Снаружи 38°', 'Изнутри 218°'], slider: 'keyboard ArrowRight 218° → 219°',
    geometry_changed: true, reduced_motion: true, idle_render: false, return_to_static: true,
    vertical_scroll: name === 'mobile' ? ['wheel over canvas', 'emulated touch swipe over canvas (no rotation)'] : 'not tested at this viewport',
  };
}
