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

// A song's target tag sits where the note labels are, so the labels this close
// to the target (in semitones) are hidden while it is shown.
const TAG_CLEARANCE_SEMITONES = 2;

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

  // The song's target note: a band over the range of pitches that count as
  // that note, and a tag with its name. Both stay hidden until setTarget().
  // The band comes first so everything else is drawn on top of it.
  const targetBand = makeElement("pitch-target pitch-target-band");
  const targetTag = makeElement("pitch-target pitch-target-tag");
  targetBand.hidden = true;
  targetTag.hidden = true;
  let target = null; // { midi, toleranceCents } while a song is running

  const parts = [targetBand, range, lowEnd, highEnd];
  const labels = [];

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
      labels.push({ el: label, midi });
      parts.push(label);
    }
  }
  parts.push(targetTag);

  // Added before the marker so the marker is drawn on top.
  scale.prepend(...parts);

  return {
    // pitchHand is null when the pitch hand isn't detected.
    update(pitchHand) {
      guide.classList.toggle("no-hand", !pitchHand);
      if (!pitchHand) {
        targetBand.classList.remove("on-target");
        targetTag.classList.remove("on-target");
        return;
      }

      // Go through the real pitch, so the marker shows the note that is
      // actually being played (and stops at the ends when the hand goes
      // beyond the playable range, like the sound does).
      const midi = frequencyToMidi(uToFrequency(pitchHand.u));
      marker.style.left = percent(midiToU(midi));

      // Turns the target green while the marker is inside the zone that counts.
      const onTarget =
        target !== null && Math.abs(midi - target.midi) * 100 <= target.toleranceCents;
      targetBand.classList.toggle("on-target", onTarget);
      targetTag.classList.toggle("on-target", onTarget);
    },

    // Shows the note a song wants next, or clears it with null.
    // target is { note: "D4", frequency: 293.66 }; toleranceCents is how far
    // off the pitch can be and still count. Safe to call every frame: nothing
    // is touched unless the note changes.
    setTarget(next, toleranceCents) {
      const midi = next ? frequencyToMidi(next.frequency) : null;
      if (midi === (target ? target.midi : null)) return;

      target = next ? { midi, toleranceCents } : null;
      targetBand.hidden = targetTag.hidden = target === null;

      // Rounded to the nearest note: a song's frequencies are rounded decimals,
      // which would otherwise put one side of the target just outside the limit.
      const targetNote = target === null ? null : Math.round(midi);
      for (const { el, midi: labelMidi } of labels) {
        el.classList.toggle(
          "pitch-label-covered",
          targetNote !== null && Math.abs(labelMidi - targetNote) <= TAG_CLEARANCE_SEMITONES,
        );
      }
      if (target === null) {
        targetBand.classList.remove("on-target");
        targetTag.classList.remove("on-target");
        return;
      }

      const semitones = toleranceCents / 100;
      const lowU = midiToU(midi - semitones);
      const highU = midiToU(midi + semitones);
      targetBand.style.left = percent((lowU + highU) / 2);
      targetBand.style.width = percent(highU - lowU);
      targetTag.style.left = percent(midiToU(midi));
      targetTag.textContent = next.note;
    },
  };
}
