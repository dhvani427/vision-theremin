// A timed evaluation trial: a short countdown to get your hands in position,
// then a fixed window of data collection. This file only keeps track of the
// time and which phase we are in. main.js decides what to do at each change
// (reset the metrics when the trial starts, freeze them when it ends), and
// nothing here touches the camera, the model, or the sound.
//
// Phases:
//   idle       no timed trial in progress
//   countdown  counting down; the metrics are not being reset yet
//   running    collecting data for the trial
//   done       the trial ended and its metrics are frozen
//
// All times are milliseconds from performance.now().

export const COUNTDOWN_MS = 3000;
export const TRIAL_MS = 20000;

export function createTimedTrial({
  countdownMs = COUNTDOWN_MS,
  durationMs = TRIAL_MS,
} = {}) {
  let phase = "idle";
  let phaseStartedAt = 0;

  function start(now) {
    phase = "countdown";
    phaseStartedAt = now;
  }

  // Abandons the trial. Used when the user presses a manual trial button.
  function cancel() {
    phase = "idle";
  }

  // Call this often (every frame). Returns "started" on the call where the
  // countdown ends and data collection should begin, "finished" on the call
  // where the trial time is up, and null otherwise.
  function tick(now) {
    if (phase === "countdown" && now - phaseStartedAt >= countdownMs) {
      phase = "running";
      phaseStartedAt = now;
      return "started";
    }
    if (phase === "running" && now - phaseStartedAt >= durationMs) {
      phase = "done";
      return "finished";
    }
    return null;
  }

  // What to show on screen right now.
  function status(now) {
    const elapsedMs = now - phaseStartedAt;
    if (phase === "countdown") {
      const remainingMs = Math.max(0, countdownMs - elapsedMs);
      // 3, 2, 1: a whole second still on the clock counts as that second.
      return { phase, remainingMs, countdownSeconds: Math.ceil(remainingMs / 1000) };
    }
    if (phase === "running") {
      return { phase, remainingMs: Math.max(0, durationMs - elapsedMs) };
    }
    return { phase, remainingMs: 0 };
  }

  return { start, cancel, tick, status };
}
