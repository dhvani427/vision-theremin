// Finger gestures, read from the hand landmarks MediaPipe already gives us.
// Right now there is one: a closed fist, used to mute the instrument.
//
// How a fist is told apart from an open hand: for each of the four fingers we
// compare how far the fingertip is from the wrist with how far that finger's
// middle joint (PIP) is from the wrist.
//   open hand:  the tip is well beyond the joint   -> ratio clearly above 1
//   closed fist: the finger folds, the tip comes back toward the palm,
//                closer to the wrist than the joint is -> ratio below 1
// The ratio doesn't depend on hand size or how far the hand is from the
// camera. It uses depth (z) too, so a hand pointing at the camera isn't
// mistaken for a fist.
//
// Landmark numbers (MediaPipe): 0 wrist; per finger MCP, PIP, DIP, tip =
//   index 5-8, middle 9-12, ring 13-16, pinky 17-20. The thumb is ignored,
//   since it can stay out of the way in a fist.

const WRIST = 0;
const FINGERS = [
  { pip: 6, tip: 8 },
  { pip: 10, tip: 12 },
  { pip: 14, tip: 16 },
  { pip: 18, tip: 20 },
];

// The ratio (tip distance / joint distance, averaged over the four fingers)
// has to fall below FIST_ENTER to count as a fist, and rise above FIST_EXIT
// to stop counting. Two different values stop it flickering when a hand sits
// right at the edge.
//
// The values come from running MediaPipe on a small set of real photos
// (about ten hands, so treat them as a starting point):
//   open hand, fingers spread     1.39 - 1.42
//   relaxed, half-curled hands    1.04 - 1.29
//   gripping a phone              0.85
//   side-view fists               0.70 - 0.77
//   front-facing fist             0.91   (the hardest case: the tracker is
//                                         least sure about it)
// To see the live value for your own camera, open the app with ?debugFist
// at the end of the address.
export const FIST_ENTER = 0.95;
export const FIST_EXIT = 1.15;

// Landmark x and y are fractions of the frame width and height, and z is on
// the same scale as x. Multiplying x and z by the frame's aspect ratio puts
// all three axes in the same units, so distances aren't stretched sideways.
function distance(a, b, aspect) {
  const dx = (a.x - b.x) * aspect;
  const dy = a.y - b.y;
  const dz = (a.z - b.z) * aspect;
  return Math.hypot(dx, dy, dz);
}

// Average over the four fingers of (tip to wrist) / (middle joint to wrist).
export function curlRatio(landmarks, aspect = 1) {
  const wrist = landmarks[WRIST];
  let sum = 0;
  for (const { pip, tip } of FINGERS) {
    sum += distance(landmarks[tip], wrist, aspect) / distance(landmarks[pip], wrist, aspect);
  }
  return sum / FINGERS.length;
}

// Remembers whether one hand is currently a fist. A fist is harder for the
// tracker to see, so the answer is kept through short dropouts (holdMs) and
// the hand has to stay missing that long before it counts as not a fist.
export function createFistDetector(holdMs = 150) {
  let isFist = false;
  let lastSeen = -Infinity;
  let lastRatio = null;

  return {
    // landmarks is null when the hand isn't detected. Returns true while the
    // hand is a fist.
    update(landmarks, aspect, now) {
      if (landmarks) {
        lastSeen = now;
        lastRatio = curlRatio(landmarks, aspect);
        isFist = isFist ? lastRatio < FIST_EXIT : lastRatio < FIST_ENTER;
      } else if (now - lastSeen > holdMs) {
        isFist = false;
        lastRatio = null;
      }
      return isFist;
    },
    // The latest ratio, or null if the hand isn't being seen (for ?debugFist).
    get ratio() {
      return lastRatio;
    },
    reset() {
      isFist = false;
      lastSeen = -Infinity;
      lastRatio = null;
    },
  };
}
