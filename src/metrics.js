// Live tracking metrics for evaluating a trial. Pure bookkeeping: nothing here
// touches the camera, the model, or the audio.
//
// A "processed frame" is one video frame that was handed to the hand
// landmarker (see trackingLoop in main.js). All timestamps are milliseconds
// from performance.now().

// There are two FPS values:
//   fps     "live": frames in the most recent second. It reflects current
//           speed and drops quickly if tracking stalls, which is useful while
//           playing.
//   avgFps  "trial average": all frames since the trial started divided by the
//           time that has actually passed. This is the one to report for a trial.
const FPS_WINDOW_MS = 1000;
// Don't report an FPS until this much time has passed; a rate computed from a
// few milliseconds of data is meaningless.
const FPS_MIN_ELAPSED_MS = 250;

export function createMetrics() {
  let startedAt = 0;
  let frames = 0;
  let inferenceTotalMs = 0;
  let bothHandsFrames = 0;
  let recentFrameTimes = [];
  // Set by stop(): the numbers as they were at that moment. While present,
  // no more frames are counted and snapshot() keeps returning these values.
  let frozen = null;

  // Starts a fresh trial, also leaving the stopped state if we were in it.
  function reset(now) {
    startedAt = now;
    frames = 0;
    inferenceTotalMs = 0;
    bothHandsFrames = 0;
    recentFrameTimes = [];
    frozen = null;
  }

  // Freezes the numbers so lowering your hands afterwards doesn't change them.
  // The trial's elapsed time ends here, so avgFps is frames / (now - start).
  function stop(now) {
    if (frozen) return;
    frozen = {
      ...computeSnapshot(now),
      // The live FPS only describes the last second, which says nothing about
      // a finished trial (avgFps does), so it isn't kept.
      fps: null,
    };
  }

  function isStopped() {
    return frozen !== null;
  }

  // inferenceMs: how long the detectForVideo call took for this frame.
  // bothHands: whether two hands were detected in this frame.
  function recordFrame(now, inferenceMs, bothHands) {
    if (frozen) return;
    frames += 1;
    inferenceTotalMs += inferenceMs;
    if (bothHands) bothHandsFrames += 1;
    recentFrameTimes.push(now);
    dropOldFrameTimes(now);
  }

  function dropOldFrameTimes(now) {
    while (recentFrameTimes.length && recentFrameTimes[0] <= now - FPS_WINDOW_MS) {
      recentFrameTimes.shift();
    }
  }

  // Each value is null when there isn't enough data to report it yet.
  function snapshot(now) {
    return frozen ?? computeSnapshot(now);
  }

  function computeSnapshot(now) {
    dropOldFrameTimes(now);
    // Time since the trial started (the last reset). For a stopped trial this
    // is computed once, at the moment of stopping.
    const elapsedMs = now - startedAt;
    // Early in a trial the 1-second window is only partly filled, so divide by
    // the time that has actually passed instead of the full window.
    const windowMs = Math.min(FPS_WINDOW_MS, elapsedMs);

    return {
      frames,
      elapsedMs,
      fps:
        windowMs >= FPS_MIN_ELAPSED_MS
          ? (recentFrameTimes.length * 1000) / windowMs
          : null,
      avgFps:
        elapsedMs >= FPS_MIN_ELAPSED_MS ? (frames * 1000) / elapsedMs : null,
      avgInferenceMs: frames > 0 ? inferenceTotalMs / frames : null,
      bothHandsPercent: frames > 0 ? (bothHandsFrames / frames) * 100 : null,
    };
  }

  reset(0);
  return { reset, stop, isStopped, recordFrame, snapshot };
}
