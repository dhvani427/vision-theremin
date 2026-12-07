import "./style.css";
import { startCamera, stopCamera } from "./camera.js";
import { TOLERANCE_CENTS, createMusicSheet } from "./musicSheet.js";
import {
  createHandLandmarker,
  detectHands,
  drawHandLandmarks,
} from "./handTracking.js";
import {
  MAX_GAIN,
  assignHands,
  noteName,
  uToFrequency,
  yToGain,
} from "./mapping.js";
import { FIST_ENTER, FIST_EXIT, createFistDetector } from "./fingers.js";
import { createMetrics } from "./metrics.js";
import { drawPalmMarker } from "./overlay.js";
import { createPitchGuide } from "./pitchGuide.js";
import { createTheremin } from "./theremin.js";
import { createRecorder } from "./recorder.js";
import { TRIAL_MS, createTimedTrial } from "./timedTrial.js";

const menu = document.getElementById("menu");
const player = document.getElementById("player");
const video = document.getElementById("webcam");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const startButton = document.getElementById("start-button");
const stopButton = document.getElementById("stop-button");
const recordButton = document.getElementById("record-button");
const recordingDownload = document.getElementById("recording-download");
const hintEl = document.getElementById("hint");
const noteEl = document.getElementById("note");
const hzEl = document.getElementById("hz");
const volumeFill = document.getElementById("volume-fill");
const pitchChip = document.getElementById("pitch-chip");
const volumeChip = document.getElementById("volume-chip");
const fpsEl = document.getElementById("metric-fps");
const avgFpsEl = document.getElementById("metric-avg-fps");
const inferenceEl = document.getElementById("metric-inference");
const bothEl = document.getElementById("metric-both");
const framesEl = document.getElementById("metric-frames");
const resetMetricsButton = document.getElementById("reset-metrics");
const stopTrialButton = document.getElementById("stop-trial");
const timedTrialButton = document.getElementById("start-timed-trial");
const trialOverlay = document.getElementById("trial-overlay");
const trialLabelEl = document.getElementById("trial-overlay-label");
const trialValueEl = document.getElementById("trial-overlay-value");
const pitchGuide = createPitchGuide(document.getElementById("pitch-guide"));
const musicSheet = createMusicSheet(
  document.getElementById("music-sheet")
);

// Hand colors come from the theme in style.css: the pitch hand is orange
// with white details, the volume hand white with orange details.
const theme = getComputedStyle(document.documentElement);
const ORANGE = theme.getPropertyValue("--orange").trim();
const WHITE = theme.getPropertyValue("--paper").trim();
// How long to hold the last value when a hand drops out, before fading.
const HOLD_MS = 150;
// How often the metrics readout refreshes. Updating every frame makes the
// numbers too jumpy to read.
const METRICS_REFRESH_MS = 250;

let handLandmarker;
let theremin;
let stream;
let rafId;
let lastVideoTime = -1;
let recorder;
let recording = false;
let lastRecordingUrl = null;

const metrics = createMetrics();
let lastMetricsRender = 0;
const timedTrial = createTimedTrial();

const lastSeen = { pitch: -Infinity, volume: -Infinity };
let silent = true;
let frequency = 0;
let gain = 0;

// A fist on either hand mutes the instrument. Each hand has its own detector
// because a fist is read from that hand's finger landmarks (see fingers.js).
const fistDetectors = {
  pitch: createFistDetector(HOLD_MS),
  volume: createFistDetector(HOLD_MS),
};
let muted = false;

// Adding ?debugFist to the address shows each hand's live fist ratio on the
// video, for checking the thresholds in fingers.js against your own camera.
let fistDebugEl = null;
if (new URLSearchParams(location.search).has("debugFist")) {
  fistDebugEl = document.createElement("p");
  fistDebugEl.className = "debug-readout";
  document.querySelector(".stage").append(fistDebugEl);
}

function showFistDebug() {
  const fmt = (r) => (r === null ? "—" : r.toFixed(2));
  fistDebugEl.textContent =
    `fist ratio: pitch ${fmt(fistDetectors.pitch.ratio)} | ` +
    `volume ${fmt(fistDetectors.volume.ratio)} | ` +
    `fist below ${FIST_ENTER}, open above ${FIST_EXIT}` +
    (muted ? " | MUTED" : "");
}

function updateSound(pitchHand, volumeHand, now) {
  if (pitchHand) {
    frequency = uToFrequency(pitchHand.u);
    lastSeen.pitch = now;
  }
  if (volumeHand) {
    gain = yToGain(volumeHand.y);
    lastSeen.volume = now;
  }

  // Both detectors are updated every frame, so neither is skipped.
  const aspect = video.videoWidth / video.videoHeight;
  const pitchFist = fistDetectors.pitch.update(pitchHand?.landmarks ?? null, aspect, now);
  const volumeFist = fistDetectors.volume.update(volumeHand?.landmarks ?? null, aspect, now);
  muted = pitchFist || volumeFist;
  if (fistDebugEl) showFistDebug();

  const playing =
    !muted && now - lastSeen.pitch <= HOLD_MS && now - lastSeen.volume <= HOLD_MS;
  if (playing) {
    // Jump straight to the note on the first frame after silence.
    theremin.setFrequency(frequency, silent);
    theremin.setGain(gain);
    silent = false;
  } else if (!silent) {
    theremin.fadeOut();
    silent = true;
  }
}

function drawOverlay(pitchHand, volumeHand) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const [hand, color, accent] of [
    [pitchHand, ORANGE, WHITE],
    [volumeHand, WHITE, ORANGE],
  ]) {
    if (!hand) continue;
    drawHandLandmarks(ctx, hand.landmarks, canvas.width, canvas.height, color, accent);
    drawPalmMarker(ctx, hand, canvas.width, canvas.height, color, accent);
  }
}

const HINT_DEFAULT = hintEl.textContent;
const HINT_MUTED = "Fist: muted. Open your hand to play";

function updateHud(pitchHand, volumeHand) {
  hintEl.hidden = !silent;
  const hintText = muted ? HINT_MUTED : HINT_DEFAULT;
  if (hintEl.textContent !== hintText) hintEl.textContent = hintText;
  noteEl.textContent = silent ? "—" : noteName(frequency);
  hzEl.textContent = silent ? "— Hz" : `${Math.round(frequency)} Hz`;
  volumeFill.style.width = `${silent ? 0 : (gain / MAX_GAIN) * 100}%`;
  pitchChip.classList.toggle("on", Boolean(pitchHand));
  volumeChip.classList.toggle("on", Boolean(volumeHand));
  pitchGuide.update(pitchHand);
}

function renderMetrics(now) {
  const m = metrics.snapshot(now);
  fpsEl.textContent = m.fps === null ? "—" : m.fps.toFixed(1);
  avgFpsEl.textContent = m.avgFps === null ? "—" : m.avgFps.toFixed(1);
  inferenceEl.textContent =
    m.avgInferenceMs === null ? "— ms" : `${m.avgInferenceMs.toFixed(1)} ms`;
  bothEl.textContent =
    m.bothHandsPercent === null ? "— %" : `${m.bothHandsPercent.toFixed(1)} %`;
  framesEl.textContent = String(m.frames);

  const stopped = metrics.isStopped();
  stopTrialButton.disabled = stopped;
  stopTrialButton.textContent = stopped ? "Trial stopped" : "Stop trial";
  lastMetricsRender = now;
}

// Shows the countdown / remaining time on the video and updates the button.
// Only touches the text when it changes, since this runs every frame.
function renderTrial(now) {
  const s = timedTrial.status(now);

  let label = "";
  let value = "";
  let buttonText = `Start ${TRIAL_MS / 1000}-second trial`;
  if (s.phase === "countdown") {
    label = "Starting in";
    value = String(s.countdownSeconds);
    buttonText = "Get ready…";
  } else if (s.phase === "running") {
    label = "Trial";
    value = `${(s.remainingMs / 1000).toFixed(1)} s`;
    buttonText = "Trial running…";
  } else if (s.phase === "done") {
    label = "Trial complete";
    value = "Done";
  }

  trialOverlay.hidden = s.phase === "idle";
  trialOverlay.dataset.phase = s.phase;
  if (trialLabelEl.textContent !== label) trialLabelEl.textContent = label;
  if (trialValueEl.textContent !== value) trialValueEl.textContent = value;

  const busy = s.phase === "countdown" || s.phase === "running";
  timedTrialButton.disabled = busy;
  if (timedTrialButton.textContent !== buttonText) timedTrialButton.textContent = buttonText;
}

function trackingLoop() {
  // The timed trial is checked before this frame is counted, so a frame
  // that arrives after the 20 seconds are up is not included.
  const loopTime = performance.now();
  const trialEvent = timedTrial.tick(loopTime);
  if (trialEvent === "started") metrics.reset(loopTime);
  if (trialEvent === "finished") metrics.stop(loopTime);
  if (trialEvent) renderMetrics(loopTime);
  renderTrial(loopTime);

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const result = detectHands(handLandmarker, video, now);
    // Time spent inside the detection call only (not drawing or audio).
    const inferenceMs = performance.now() - now;
    const { pitchHand, volumeHand } = assignHands(result);
    metrics.recordFrame(now, inferenceMs, Boolean(pitchHand && volumeHand));
    updateSound(pitchHand, volumeHand, now);
    musicSheet.update(
  frequency,
  Boolean(pitchHand && volumeHand) &&
    !silent &&
    !muted &&
    gain > 0.005,
  now
);
    // Show the song's next note on the pitch guide (null when no song is on).
    pitchGuide.setTarget(musicSheet.getTarget(), TOLERANCE_CENTS);
    drawOverlay(pitchHand, volumeHand);
    updateHud(pitchHand, volumeHand);
  }

  const frameTime = performance.now();
  if (frameTime - lastMetricsRender >= METRICS_REFRESH_MS) renderMetrics(frameTime);

  rafId = requestAnimationFrame(trackingLoop);
}

function showPlayer(visible) {
  menu.hidden = visible;
  player.hidden = !visible;
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

startButton.addEventListener("click", async () => {
  startButton.disabled = true;

  // Create audio before any await so it starts inside the click's user gesture.
  if (!theremin) theremin = createTheremin();

  try {
    setStatus("Requesting camera access…");
    stream = await startCamera(video);
    if (!handLandmarker) {
      setStatus("Loading hand tracking model…");
      handLandmarker = await createHandLandmarker();
    }
  } catch (error) {
    if (stream) stopCamera(stream);
    stream = null;
    setStatus(`Couldn't start: ${error.message}`, true);
    startButton.disabled = false;
    return;
  }

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  player.style.setProperty("--aspect", video.videoWidth / video.videoHeight);

  setStatus("");
  startButton.disabled = false;
  showPlayer(true);
  // Each session starts a fresh trial so idle time isn't counted.
  timedTrial.cancel();
  metrics.reset(performance.now());
  renderMetrics(performance.now());
  renderTrial(performance.now());
  trackingLoop();
});

// Starts the optional timed trial: a countdown, then the metrics are reset
// and collected for TRIAL_MS before freezing on their own. Until the
// countdown ends, the numbers on screen stay as they were.
timedTrialButton.addEventListener("click", () => {
  const now = performance.now();
  timedTrial.start(now);
  renderTrial(now);
});

// Freezes the metrics only; the instrument keeps playing as normal.
// This also cancels a timed trial that is still counting down or running.
stopTrialButton.addEventListener("click", () => {
  const now = performance.now();
  timedTrial.cancel();
  metrics.stop(now);
  renderMetrics(now);
  renderTrial(now);
});

// Starts a fresh manual trial. This also cancels a timed trial in progress.
resetMetricsButton.addEventListener("click", () => {
  const now = performance.now();
  timedTrial.cancel();
  metrics.reset(now);
  renderMetrics(now);
  renderTrial(now);
});

recordButton.addEventListener("click", async () => {
  if (!recording) {
    if (!recorder) recorder = createRecorder(theremin.stream);
    recordingDownload.hidden = true;
    recorder.start();
    recording = true;
    recordButton.textContent = "Stop recording";
    return;
  }

  recording = false;
  recordButton.textContent = "Record";
  recordButton.disabled = true;
  const url = await recorder.stop();
  recordButton.disabled = false;

  // Release the previous recording's blob URL before replacing it.
  if (lastRecordingUrl) URL.revokeObjectURL(lastRecordingUrl);
  lastRecordingUrl = url;
  recordingDownload.href = url;
  recordingDownload.hidden = false;
});

stopButton.addEventListener("click", () => {
  // A recorder left running would reject the next start() call as "already recording".
  musicSheet.stop();
  pitchGuide.setTarget(null);
  if (recording) {
    recording = false;
    recordButton.textContent = "Record";
    recorder.stop().then((url) => {
      if (lastRecordingUrl) URL.revokeObjectURL(lastRecordingUrl);
      lastRecordingUrl = url;
      recordingDownload.href = url;
      recordingDownload.hidden = false;
    });
  }

  cancelAnimationFrame(rafId);
  theremin.fadeOut();
  silent = true;
  muted = false;
  fistDetectors.pitch.reset();
  fistDetectors.volume.reset();
  lastSeen.pitch = -Infinity;
  lastSeen.volume = -Infinity;
  lastVideoTime = -1;

  stopCamera(stream);
  stream = null;
  video.srcObject = null;

  timedTrial.cancel();
  renderTrial(performance.now());

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  updateHud(null, null);
  showPlayer(false);
});
