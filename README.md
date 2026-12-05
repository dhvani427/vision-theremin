# Vision Theremin

A virtual theremin that runs in your browser. Your webcam and AI hand tracking
turn your hand movements into sound: one hand sets the pitch and the other sets
the volume.

## Getting started
```bash
npm install
npm run dev
```

Open http://localhost:5173/, click **Start playing**, and allow camera access.
An internet connection is needed, because the hand-tracking model is loaded from
a CDN.

## How to play
1. Stand back so both hands are visible in the frame.
2. Move your **right hand** left and right to change the pitch.
3. Move your **left hand** up and down to change the volume. Low in the frame is
   silent and high is loud.
4. Make a **fist** with either hand to mute. Open the hand again to resume.
5. Lower or hide a hand to stop the sound. Click **Stop** to end the session.

## How it works
```
webcam → MediaPipe hand landmarks → palm center → pitch / volume → Web Audio
```

MediaPipe's Hand Landmarker finds both hands in each video frame. The palm
center (the average of the wrist and the four finger-base knuckles, landmarks
0, 5, 9, 13, 17) is used as the control point because it is steadier than a
fingertip.

| Control | Hand | Input | Output |
|---|---|---|---|
| Pitch | Right | Horizontal position (mirrored x, 0.3 to 0.95) | C3 to C6 (about 131 to 1047 Hz), exponential so equal movements give equal musical intervals |
| Volume | Left | Vertical position (y, 0.85 to 0.2) | Gain 0 to 0.3, squared for a smoother loudness curve |

Sound is a sine wave made with the Web Audio API. It plays only while both hands
are visible, and fades out if either is lost for more than about 150 ms.

A fist is detected from the finger landmarks: for each finger, the distance from
the wrist to the fingertip is compared with the distance from the wrist to the
middle knuckle. An open finger gives a ratio well above 1 and a curled finger
gives a ratio below 1, so the average over the four fingers is below about 0.95
for a fist. Different enter and exit values (0.95 and 1.15) stop it flickering.
Adding `?debugFist` to the address shows each hand's live ratio on the video.

## Live metrics
The strip under the video helps evaluate tracking during a trial. A processed
frame is one new video frame passed to MediaPipe.

| Metric | How it is calculated |
|---|---|
| **Live FPS (1 s)** | Processed frames in the last 1 second, divided by the time elapsed (up to 1 second). Useful while playing; blank once a trial is stopped |
| **Avg FPS (trial)** | All processed frames since the trial started, divided by the actual time elapsed since then. When a trial stops (manually or after 20 seconds) the elapsed time ends there, so the value freezes |
| **Avg inference** | Mean time spent inside MediaPipe's `detectForVideo` call, over all frames since the last reset |
| **Both hands detected** | Percentage of processed frames since the last reset where both hands were detected |
| **Frames** | Number of processed frames since the last reset |

**Start 20-second trial** gives a 3-second countdown to get both hands in
position, then resets the numbers, collects for 20 seconds and freezes them
automatically. The camera and instrument keep running. **Reset trial** starts a
new manual trial, and **Stop trial** freezes the numbers so lowering your hands
afterwards doesn't change the result. Either one also cancels a timed trial
that is in progress.

## Authors
- Rishan Baweja
- Dhvani Goel
- Nolan Knievel
- JP Killmond
- Tyler Dang
- Sophia Kumar

## Acknowledgments
[MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) by Google
