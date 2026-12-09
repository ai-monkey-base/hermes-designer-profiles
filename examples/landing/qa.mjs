import assert from 'node:assert/strict';
import { measureMotion } from '../../qa/reduced-motion.mjs';

async function captureImageFrame(page, image) {
  const options = { animations: 'disabled' };
  let before = await page.screenshot(options);
  // Lazy images elsewhere in the viewport can finish loading between captures.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const previous = await image.evaluate(element => {
      const style = element.getAttribute('style');
      element.style.setProperty('visibility', 'hidden', 'important');
      return style;
    });
    let hidden;
    try {
      hidden = await page.screenshot(options);
    } finally {
      await image.evaluate((element, style) => {
        if (style === null) element.removeAttribute('style');
        else element.setAttribute('style', style);
      }, previous);
    }
    const after = await page.screenshot(options);
    if (before.equals(after)) return after.equals(hidden) ? undefined : after;
    before = after;
  }
  throw new Error('Image frame must remain stable during QA capture');
}

export async function inspectLandingImages(page, capture, captureAll) {
  const images = await page.locator('img').elementHandles();
  const initial = await Promise.all(images.map(image => image.evaluate(element => {
    const { top, bottom, left, right } = element.getBoundingClientRect();
    return {
      hasBox: element.checkVisibility(),
      inFrame: top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth &&
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    };
  })));
  const observed = [];

  for (const [index, image] of images.entries()) {
    if (!initial[index].hasBox) continue;
    const evidence = await image.evaluate(async element => {
      element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const decoded = await new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), 5000);
        element.decode().then(() => resolve(true), () => resolve(false)).finally(() => clearTimeout(timer));
      });
      const loaded = decoded && element.naturalWidth > 0;
      const source = element.currentSrc || element.src;
      const isProjectImage = Boolean(element.closest('.hero .project'));
      const rendered = loaded && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        await new Promise(resolve => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect();
            const { width, height } = entry.intersectionRect;
            resolve(width > 0 && height > 0);
          });
          observer.observe(element);
        });
      return { source, scene: element.dataset.scene, alt: element.getAttribute('alt'), loaded, rendered, isProjectImage };
    });

    if (evidence.rendered && capture && (captureAll || !initial[index].inFrame)) {
      const frame = captureAll ? await captureImageFrame(page, image) : undefined;
      assert.equal(await image.evaluate(element => element.currentSrc || element.src), evidence.source,
        'Image source must remain stable during QA capture');
      if (captureAll && !frame) evidence.rendered = false;
      else evidence.screenshot = await capture(`image_${index + 1}`, frame);
    }
    observed.push(evidence);
  }

  return observed;
}

async function reachPrimaryWithKeyboard(page) {
  const primary = page.locator('#primary-cta');
  const focusableCount = await page.locator('a[href], button, input, [tabindex]:not([tabindex="-1"])').count();
  for (let step = 0; step < focusableCount; step += 1) {
    await page.keyboard.press('Tab');
    if (await primary.evaluate(node => node === document.activeElement)) return step + 1;
  }
  throw new Error('Primary action was not reachable with Tab');
}

const focusIsolation = `
  html, body { background: transparent !important; }
  *, *::before, *::after {
    visibility: hidden !important;
  }
  #primary-cta, #primary-cta *, #primary-cta::before, #primary-cta::after,
  #primary-cta *::before, #primary-cta *::after {
    visibility: visible !important;
  }
`;

function hasFocusCue(page, before, after, localBefore, localAfter) {
  return page.evaluate(async frames => {
    async function pixels(frame) {
      const bytes = Uint8Array.from(atob(frame), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      image.close();
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    }

    const [unfocused, focused, localUnfocused, localFocused] = await Promise.all(frames.map(pixels));
    const changed = (a, b, offset, channels) => {
      for (let i = offset; i < offset + channels; i += 1) {
        if (Math.abs(a[i] - b[i]) >= 16) return true;
      }
      return false;
    };
    let visiblePixels = 0;
    for (let offset = 0; offset < focused.length; offset += 4) {
      if (changed(unfocused, focused, offset, 3) && changed(localUnfocused, localFocused, offset, 4)) {
        visiblePixels += 1;
        if (visiblePixels >= 8) return true;
      }
    }
    return false;
  }, [before, after, localBefore, localAfter].map(frame => frame.toString('base64')));
}

export async function checkLanding(page, capture, { audit }) {
  const primary = page.locator('#primary-cta');
  assert.ok(await primary.evaluate(element => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }), 'Primary action must be visible on initial load');
  await primary.scrollIntoViewIfNeeded();
  const screenshot = { animations: 'disabled' };
  const isolated = { ...screenshot, style: focusIsolation, omitBackground: true };
  const unfocused = await page.screenshot(screenshot);
  const localUnfocused = await page.screenshot(isolated);
  const scroll = await page.evaluate(() => [window.scrollX, window.scrollY]);
  const tabCount = await reachPrimaryWithKeyboard(page);
  const focusedMotion = await measureMotion(primary);
  assert.equal(focusedMotion.active_animations, 0, 'Reduced motion must suppress movement on the focused action');
  await page.evaluate(([x, y]) => window.scrollTo({ left: x, top: y, behavior: 'instant' }), scroll);
  const focused = await page.screenshot(screenshot);
  const localFocused = await page.screenshot(isolated);
  assert.ok(await hasFocusCue(page, unfocused, focused, localUnfocused, localFocused),
    'Keyboard focus must be visible on the primary action');
  const outline = await primary.evaluate(node => getComputedStyle(node).outlineStyle);
  await capture?.('mobile_focus');
  await page.keyboard.press('Enter');
  const enterTarget = new URL(page.url()).hash;
  const focusTarget = await page.evaluate(() => document.activeElement?.id);
  assert.equal(enterTarget, '#contact', 'Primary action must reach the contact form');
  assert.equal(focusTarget, 'contact-title', 'Focus must land on the contact section');

  const email = page.getByLabel('Email', { exact: true });
  const button = page.locator('.contact-form').getByRole('button');
  await email.fill('incorrect-email');
  await button.click();
  const error = page.locator('#email-error');
  assert.match(await error.textContent(), /Укажите email/);
  assert.equal(await email.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'contact-email');
  const errorMotion = await measureMotion(error);
  assert.equal(errorMotion.active_animations, 0, 'Reduced motion must suppress movement in the form error');
  await capture?.('mobile_error');
  await audit('invalid_email');

  await email.fill('pilot@example.invalid');
  assert.equal(await error.textContent(), '', 'The form error must clear when the email is corrected');
  assert.notEqual(await email.getAttribute('aria-invalid'), 'true');
  await button.click();
  const status = page.getByRole('status');
  assert.equal(await status.textContent(), 'Демо-заявка принята.');
  assert.equal(await error.textContent(), '');
  const successMotion = await measureMotion(status);
  assert.equal(successMotion.active_animations, 0, 'Reduced motion must suppress movement in the form confirmation');
  await capture?.('mobile_success');
  await audit('submission_success');
  return {
    keyboard: {
      tab_count: tabCount,
      primary_focus: '#primary-cta',
      focus_outline: outline,
      focus_indicator_visible: true,
      enter_target: enterTarget,
      focus_target: focusTarget,
    },
    motion: { focused_control: focusedMotion, error_state: errorMotion, success_state: successMotion },
  };
}
