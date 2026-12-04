// A horizontal guide under the video that shows where each note sits and where
// the pitch hand currently is. It lines up with the video above it: the guide
// is the same width as the video, and a note's position on the guide is the
// same fraction of the width as the hand position that plays it (see midiToU
// in mapping.js).
import {
  LOW_MIDI,
  OCTAVES,
  frequencyToMidi,
  midiToFrequency,
  midiToU,
  noteName,
  uToFrequency,
} from "./mapping.js";

const HIGH_MIDI = LOW_MIDI + 12 * OCTAVES;
// Semitones above C that get a label besides C itself (E and G). They are
// hidden on narrow screens where the labels would run into each other.
const MINOR_LABELED = new Set([4, 7]);

function percent(u) {
  return `${u * 100}%`;
}

function makeElement(className, text) {
  const el = document.createElement("span");
  el.className = className;
  if (text) el.textContent = text;
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function createPitchGuide(guide) {
  const scale = guide.querySelector(".pitch-scale");
  const marker = guide.querySelector(".pitch-marker");

  const lowU = midiToU(LOW_MIDI);
  const highU = midiToU(HIGH_MIDI);

  // The playable range. Outside it the pitch stays at the lowest or highest note.
  const range = makeElement("pitch-range");
  range.style.left = percent(lowU);
  range.style.width = percent(highU - lowU);

  const lowEnd = makeElement("pitch-end pitch-end-low", "Low");
  lowEnd.style.left = percent(lowU);
  const highEnd = makeElement("pitch-end pitch-end-high", "High");
  highEnd.style.left = percent(highU);

  const parts = [range, lowEnd, highEnd];

  // One tick per semitone, taller for C and labeled for C, E and G.
  for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
    const semitone = midi % 12;
    const isOctave = semitone === 0;
    const isLabeled = isOctave || MINOR_LABELED.has(semitone);

    const tick = makeElement(
      `pitch-tick${isOctave ? " pitch-tick-octave" : isLabeled ? " pitch-tick-minor" : ""}`,
    );
    tick.style.left = percent(midiToU(midi));
    parts.push(tick);

    if (isLabeled) {
      const label = makeElement(
        `pitch-label${isOctave ? "" : " pitch-label-minor"}`,
        noteName(midiToFrequency(midi)),
      );
      label.style.left = percent(midiToU(midi));
      parts.push(label);
    }
  }

  // Added before the marker so the marker is drawn on top.
  scale.prepend(...parts);

  return {
    // pitchHand is null when the pitch hand isn't detected.
    update(pitchHand) {
      guide.classList.toggle("no-hand", !pitchHand);
      if (!pitchHand) return;

      // Go through the real pitch, so the marker shows the note that is
      // actually being played (and stops at the ends when the hand goes
      // beyond the playable range, like the sound does).
      const midi = frequencyToMidi(uToFrequency(pitchHand.u));
      marker.style.left = percent(midiToU(midi));
    },
  };
}
