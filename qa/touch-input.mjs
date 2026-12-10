import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

export async function swipeTouch(page, { direction, distance, origin, emulate = false }) {
  const { width, height } = page.viewportSize();
  const x = Math.round(origin?.x ?? width * .7);
  const y = Math.round(origin?.y ?? (direction === 'up' ? height - 90 : 110));
  const sign = direction === 'up' ? -1 : 1;
  const end = y + sign * distance;
  assert.ok(x > 0 && x < width && y > 0 && y < height && end > 0 && end < height,
    'Swipe must start and finish inside the viewport');
  const session = await page.context().newCDPSession(page);
  const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  try {
    if (emulate) await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch('touchStart', [{ x, y }]);
    try {
      for (let step = 1; step <= 9; step++) {
        await touch('touchMove', [{ x, y: y + sign * Math.round(distance * step / 9) }]);
      }
      // Stop the finger before lifting it so this controlled gesture does not become an inertial fling.
      await wait(120);
    } finally {
      await touch('touchEnd', []);
    }
  } finally {
    try {
      if (emulate) await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    } finally {
      await session.detach();
    }
  }
}
