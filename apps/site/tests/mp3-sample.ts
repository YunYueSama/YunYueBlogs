// MPEG-1 Layer III silence at 48 kHz. Frame sizes are 24 ms at the specified rate.
export function mp3Sample(rate: 128 | 192 | 320) {
  const data = new Uint8Array(4096);
  const type = { 128: 0x94, 192: 0xb4, 320: 0xe4 }[rate];
  for (let i = 0; i + 4 <= data.length; i += rate * 3) data.set([255, 251, type, 0], i);
  return data;
}
