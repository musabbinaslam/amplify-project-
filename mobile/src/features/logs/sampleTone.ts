/**
 * Sample-data mode only: there is no backend to stream a recording from, so the
 * player gets a short generated tone instead (8 kHz mono WAV as a data URI).
 */
export function sampleToneUri(seconds: number): string | null {
  if (typeof btoa !== 'function') return null;
  const rate = 8000;
  const count = Math.min(12, Math.max(4, Math.round(seconds || 0))) * rate;
  const bytes = new Uint8Array(44 + count);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) bytes[offset + i] = value.charCodeAt(i);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + count, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, count, true);
  for (let i = 0; i < count; i += 1) {
    const t = i / rate;
    const beat = t % 1; // one soft blip a second, alternating between two notes
    const level = beat < 0.35 ? Math.sin((beat / 0.35) * Math.PI) : 0;
    bytes[44 + i] = 128 + Math.round(34 * level * Math.sin(2 * Math.PI * (Math.floor(t) % 2 ? 392 : 523) * t));
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(binary)}`;
}
