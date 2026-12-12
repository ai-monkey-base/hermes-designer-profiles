import assert from 'node:assert/strict';

const isText = value => typeof value === 'string' && value.trim().length > 0;
const isList = (value, count, matches = Number.isFinite) =>
  Array.isArray(value) && value.length === count && value.every(matches);

export function faceSupportsWeight(descriptor, weight) {
  const [min, max = min] = descriptor.split(/\s+/).map(value =>
    value === 'normal' ? 400 : value === 'bold' ? 700 : Number(value));
  return weight >= min && weight <= max;
}

export function parseConceptSpec(bytes) {
  const { frames } = JSON.parse(bytes);
  const keys = ['a-desktop', 'b-desktop', 'a-mobile', 'b-mobile'];
  assert.deepEqual(Object.keys(frames ?? {}).sort(), [...keys].sort(), 'Concept spec requires four known frames');
  assert.ok(keys.some(key => frames[key]?.images?.length > 0), 'Concept spec requires at least one asset');
  for (const key of keys) {
    const frame = frames?.[key];
    assert.ok(Array.isArray(frame?.images), `${key}: declare required images`);
    assert.ok(Array.isArray(frame.positions) &&
      frame.positions.some(item => item?.selector === '[data-primary-action]'), `${key}: declare a CTA position`);
    for (const item of [...frame.images, ...frame.positions]) {
      assert.ok(isText(item?.selector) && isList(item.box, 4) &&
        item.box.slice(0, 2).every(n => n >= 0) && item.box.slice(2).every(n => n > 0) &&
        Number.isFinite(item.tolerance) && item.tolerance >= 0, `${key}: invalid selector, box or tolerance`);
    }
    for (const image of frame.images) {
      assert.ok(isText(image.source) && image.source.startsWith('/') && !image.source.startsWith('//') &&
        isList(image.natural, 2, n => Number.isInteger(n) && n > 0) &&
        ['contain', 'cover', 'fill', 'none', 'scale-down'].includes(image.fit) && isText(image.position),
      `${key}: invalid image source or crop`);
    }
    assert.ok(frame.fonts === undefined || (Array.isArray(frame.fonts) && frame.fonts.every(font =>
      isText(font?.selector) && isText(font.family) && ['normal', 'italic', 'oblique'].includes(font.style) &&
      Number.isInteger(font.weight) && font.weight >= 1 && font.weight <= 1000)),
    `${key}: invalid required font`);
  }
  return frames;
}

export async function inspectConceptFrame(page, frame) {
  const images = [];
  const positions = [];
  const fonts = [];
  for (const requirement of [...frame.images, ...frame.positions]) {
    const { selector, box, tolerance, source } = requirement;
    const locator = page.locator(selector);
    await locator.waitFor({ state: 'visible' });
    const observed = await locator.evaluate(element => {
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      // Sample the interior so a rounded control's transparent corners do not look covered.
      const uncovered = [0.15, 0.5, 0.85].every(u => [0.15, 0.5, 0.85].every(v => {
        const top = document.elementFromPoint(x + u * width, y + v * height);
        return element === top || element.contains(top);
      }));
      return {
        box: [x, y, width, height],
        inFrame: x >= 0 && y >= 0 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
        visible: element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        uncovered,
        ...(element instanceof HTMLImageElement && {
          fit: style.objectFit, position: style.objectPosition,
        }),
      };
    });
    assert.ok(observed.inFrame && observed.visible && observed.uncovered,
      `${selector}: clipped, hidden or covered in the first frame`);
    assert.ok(observed.box.every((value, i) => Math.abs(value - box[i]) <= tolerance),
      `${selector}: box ${observed.box} differs from expected ${box} ±${tolerance}px`);
    // Hit testing ignores pointer-events:none. Compare actual painted pixels with the
    // element hidden in place to also detect complete visual occlusion by those layers.
    const [x, y, width, height] = observed.box;
    const clip = { x, y, width: Math.min(width, page.viewportSize().width - x),
      height: Math.min(height, page.viewportSize().height - y) };
    const painted = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
    const opacity = await locator.evaluate(element => {
      const property = [element.style.opacity, element.style.getPropertyPriority('opacity')];
      element.style.setProperty('opacity', '0', 'important');
      return property;
    });
    try {
      const hidden = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
      assert.ok(!painted.equals(hidden), `${selector}: covered or paints no visible pixels`);
    } finally {
      await locator.evaluate((element, [value, priority]) => {
        element.style.setProperty('opacity', value, priority);
      }, opacity);
    }
    if (!source) {
      positions.push({ selector, ...observed });
      continue;
    }
    const image = await locator.evaluate(async (element, expected) => {
      if (!(element instanceof HTMLImageElement)) throw new Error('Required asset must be an img');
      if (element.currentSrc !== new URL(expected, location.href).href) {
        throw new Error(`Unexpected currentSrc: ${element.currentSrc}`);
      }
      let timeout;
      try {
        await Promise.race([
          element.decode(),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('decode timed out')), 3500); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
      return { source: element.currentSrc, natural: [element.naturalWidth, element.naturalHeight] };
    }, source).catch(error => { throw new Error(`${selector}: image load/decode failed: ${error.message}`); });
    assert.equal(image.source, new URL(source, page.url()).href, `${selector}: responsive source changed during decode`);
    assert.deepEqual(image.natural, requirement.natural, `${selector}: unexpected natural size`);
    assert.equal(observed.fit, requirement.fit, `${selector}: unexpected object-fit`);
    assert.equal(observed.position, requirement.position, `${selector}: unexpected object-position`);
    images.push({ selector, ...observed, ...image });
  }
  for (const font of frame.fonts ?? []) {
    const loaded = await page.locator(font.selector).evaluate(async (element, expected) => {
      const normalize = value => value.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      const css = getComputedStyle(element);
      if (normalize(css.fontFamily.split(',')[0]) !== normalize(expected.family) ||
          css.fontStyle !== expected.style || css.fontWeight !== String(expected.weight)) {
        throw new Error('Computed family, style or weight differs from the brief');
      }
      const text = element.innerText.trim();
      if (!text) throw new Error('Required font selector has no text');
      const faces = await document.fonts.load(`${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${JSON.stringify(expected.family)}`, text);
      return faces.filter(face => face.status === 'loaded' && normalize(face.family) === normalize(expected.family))
        .map(face => ({ family: face.family, style: face.style, weight: face.weight, unicode_range: face.unicodeRange }));
    }, font).catch(error => { throw new Error(`${font.family} on ${font.selector}: font load failed: ${error.message}`); });
    assert.ok(loaded.length && loaded.every(face => face.style === font.style && faceSupportsWeight(face.weight, font.weight)),
      `${font.family} on ${font.selector}: no matching loaded font face`);
    fonts.push({ ...font, loaded });
  }
  assert.deepEqual(await page.evaluate(() => [scrollX, scrollY]), [0, 0], 'Concept capture must stay at the top');
  return { images, positions, fonts };
}
