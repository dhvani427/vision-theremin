
const melody = [
  "C4 C4 G4 G4 A4 A4 G4",
  "F4 F4 E4 E4 D4 D4 C4",
  "G4 G4 F4 F4 E4 E4 D4",
  "G4 G4 F4 F4 E4 E4 D4",
  "C4 C4 G4 G4 A4 A4 G4",
  "F4 F4 E4 E4 D4 D4 C4"
];

const song = melody.join(" ").split(" ");

const frequencies = {
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.00,
  A4: 440.00
};

// How far from the target note (in cents, 100 = one semitone) still counts.
// The pitch guide reads this too, so the band it draws is the real zone.
export const TOLERANCE_CENTS = 45;

const positions = {
  C4: 90,
  D4: 84,
  E4: 78,
  F4: 72,
  G4: 66,
  A4: 60
};

export function createMusicSheet(container) {
  let currentIndex = 0;
  let holdStart = null;
  let lastUpdate = null;
  let enabled = false;

  container.innerHTML = `
    <h2>Twinkle, Twinkle, Little Star</h2>

    <div class="song-controls">
      <button id="song-start" class="btn-secondary">
        Start song
      </button>
      <button id="song-reset" class="btn-secondary">
        Restart
      </button>
    </div>

    <div id="sheet-notes"></div>
    <p id="song-target"></p>
    <p id="song-feedback"></p>
    <progress id="song-progress"
      value="0" max="${song.length}">
    </progress>
  `;

  const sheet = container.querySelector("#sheet-notes");
  const target = container.querySelector("#song-target");
  const feedback = container.querySelector("#song-feedback");
  const progress = container.querySelector("#song-progress");

  function render() {
    const row = Math.min(
      Math.floor(currentIndex / 7),
      melody.length - 1
    );

    const start = row * 7;
    const notes = song.slice(start, start + 7);

    let svg = `
      <svg viewBox="0 0 520 125">
    `;

    // Draw the five staff lines.
    for (let i = 0; i < 5; i++) {
      const y = 30 + i * 12;

      svg += `
        <line x1="15" y1="${y}"
          x2="505" y2="${y}"
          stroke="#777" />
      `;
    }

    svg += `
      <text x="20" y="78" font-size="55">𝄞</text>
    `;

    notes.forEach((note, i) => {
      const x = 95 + i * 62;
      const y = positions[note];

      const active = start + i === currentIndex;
      const completed = start + i < currentIndex;

      const color = completed
        ? "#16a34a"
        : active
        ? "#ff4f00"
        : "#222";

      // Highlight the target note.
      if (active) {
        svg += `
          <rect x="${x - 22}" y="10"
            width="44" height="110" rx="8"
            fill="#ff4f00" opacity="0.12"/>
        `;
      }

      // Middle C requires a ledger line.
      if (note === "C4") {
        svg += `
          <line x1="${x - 13}" y1="${y}"
            x2="${x + 13}" y2="${y}"
            stroke="${color}" />
        `;
      }

      // Draw note head and stem.
      // Each phrase ends with a half note.
      svg += `
        <ellipse cx="${x}" cy="${y}"
          rx="8" ry="5"
          transform="rotate(-15 ${x} ${y})"
          fill="${i === 6 ? "white" : color}"
          stroke="${color}" stroke-width="2"/>

        <line x1="${x + 7}" y1="${y}"
          x2="${x + 7}" y2="${y - 32}"
          stroke="${color}" stroke-width="2"/>

        <text x="${x}" y="115"
          text-anchor="middle"
          font-size="14" fill="${color}">
          ${note}
        </text>
      `;
    });

    svg += "</svg>";
    sheet.innerHTML = svg;

    progress.value = currentIndex;

    target.textContent = currentIndex < song.length
      ? `Target: ${song[currentIndex]} — ${currentIndex + 1}/${song.length}`
      : "Song complete!";
  }

  function reset() {
    currentIndex = 0;
    holdStart = null;
    lastUpdate = null;
    feedback.textContent = "Play the highlighted note.";
    render();
  }

  container.querySelector("#song-start")
    .addEventListener("click", () => {
      enabled = true;
      reset();
    });

  container.querySelector("#song-reset")
    .addEventListener("click", reset);

  function update(frequency, playing, now) {
    if (!enabled || currentIndex >= song.length) {
      return;
    }

    // Do not count gaps in camera tracking.
    if (lastUpdate !== null && now - lastUpdate > 200) {
      holdStart = null;
    }

    lastUpdate = now;

    if (!playing || frequency <= 0) {
      holdStart = null;
      feedback.textContent = "Show both hands to play.";
      return;
    }

    const expected = frequencies[song[currentIndex]];

    // Measure pitch difference in cents.
    const difference =
      1200 * Math.log2(frequency / expected);

    if (Math.abs(difference) <= TOLERANCE_CENTS) {
      if (holdStart === null) {
        holdStart = now;
      }

      feedback.textContent = "Correct! Hold this note.";

      // Hold half notes twice as long.
      const requiredTime =
        currentIndex % 7 === 6 ? 800 : 400;

      if (now - holdStart >= requiredTime) {
        currentIndex++;
        holdStart = null;
        render();

        if (currentIndex === song.length) {
          feedback.textContent =
            "Congratulations! You finished the song!";
          enabled = false;
        }
      }
    } else {
      holdStart = null;

      feedback.textContent = difference < 0
        ? "Pitch too low — raise the pitch."
        : "Pitch too high — lower the pitch.";
    }
  }

  function stop() {
    enabled = false;
    holdStart = null;
    lastUpdate = null;
    feedback.textContent = "Press Start song to play.";
  }

  // The note to play right now, or null when no song is being played
  // (not started, stopped, or finished). Used by the pitch guide.
  function getTarget() {
    if (!enabled || currentIndex >= song.length) return null;
    const note = song[currentIndex];
    return { note, frequency: frequencies[note] };
  }

  render();
  stop();

  return { update, reset, stop, getTarget };
}
