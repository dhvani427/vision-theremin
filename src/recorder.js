// Wraps MediaRecorder to capture a theremin's audio stream and hand back a
// downloadable blob URL once recording stops.
export function createRecorder(stream) {
  let mediaRecorder = null;
  let chunks = [];

  return {
    start() {
      chunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      mediaRecorder.start();
    },
    // Resolves once the final chunk has been flushed, not on the stop() call itself.
    stop() {
      return new Promise((resolve) => {
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: mediaRecorder.mimeType });
          resolve(URL.createObjectURL(blob));
        };
        mediaRecorder.stop();
      });
    },
  };
}
