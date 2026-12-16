// A shared gain stage for game Web Audio, with optional per-recording taps. No microphone is captured.
const outputs = new WeakMap<AudioContext, GainNode>();
export function gameAudioOutput(context: AudioContext): GainNode {
  let output = outputs.get(context);
  if (!output) {
    output = context.createGain();
    output.connect(context.destination);
    outputs.set(context, output);
  }
  return output;
}
export function captureGameAudio(context: AudioContext): { stream: MediaStream; close(): void } {
  const output = gameAudioOutput(context);
  const tap = context.createMediaStreamDestination();
  output.connect(tap);
  let closed = false;
  return { stream: tap.stream, close() {
    if (closed) return;
    closed = true;
    output.disconnect(tap);
    for (const track of tap.stream.getTracks()) track.stop();
  } };
}
