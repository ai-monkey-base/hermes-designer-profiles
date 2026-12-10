function resources() {
  return performance.getEntriesByType('resource').map(entry => ({
    path: new URL(entry.name).pathname,
    type: entry.initiatorType,
    body_bytes: entry.decodedBodySize,
    encoded_bytes: entry.encodedBodySize,
    transfer_bytes: entry.transferSize,
  }));
}

export function bindProfile(story, build) {
  const activationSpans = [];
  const cues = [];
  let startup;
  let cue;
  let previousFrame;
  const panel = document.querySelector('#story-profile');
  const save = document.querySelector('#save-profile');
  const status = document.querySelector('#profile-status');
  const frameCount = () => Number(story.querySelector('canvas')?.dataset.frames ?? 0);
  document.querySelector('#story-poster').decode().then(() => { startup ??= resources(); }).catch(() => {});

  panel.hidden = false;
  save.addEventListener('click', async () => {
    save.disabled = true;
    status.value = 'Замер простоя…';
    try {
      const before = frameCount();
      const renderer = story.dataset.renderer;
      const stage = story.dataset.stage;
      const started = performance.now();
      await new Promise(resolve => setTimeout(resolve, 600));
      const idle = {
        elapsed_ms: performance.now() - started,
        extra_draws: frameCount() - before,
        renderer,
        stable: renderer === story.dataset.renderer && stage === story.dataset.stage && document.visibilityState === 'visible',
      };
      const measurements = cues.flatMap(cue => cue.intervals_ms).sort((a, b) => a - b);
      const report = {
        build_sha256: /^[a-f0-9]{64}$/.test(build ?? '') ? build : null,
        viewport: [innerWidth, innerHeight],
        device_pixel_ratio: devicePixelRatio,
        user_agent: navigator.userAgent,
        reduced_motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        canvas: [story.querySelector('canvas')?.width ?? 0, story.querySelector('canvas')?.height ?? 0],
        idle,
        frame_intervals: {
          sample_count: measurements.length,
          p95_ms: measurements[Math.ceil(measurements.length * .95) - 1] ?? null,
          cues,
        },
        activation_ms_to_first_submitted_render: activationSpans,
        navigation_transfer_bytes: performance.getEntriesByType('navigation')[0]?.transferSize,
        before_activation: startup ?? resources(),
        all_resources: resources(),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fastening-profile.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.value = 'Замер сохранён в JSON.';
    } finally {
      save.disabled = false;
    }
  });

  return {
    start() { startup ??= resources(); },
    activation(started) { activationSpans.push(performance.now() - started); },
    cue(stage, animate) {
      cue = animate ? { stage, intervals_ms: [] } : undefined;
      if (cue) cues.push(cue);
      previousFrame = undefined;
    },
    frame(time) {
      if (time === undefined || !cue) return;
      if (previousFrame !== undefined) cue.intervals_ms.push(time - previousFrame);
      previousFrame = time;
    },
  };
}
