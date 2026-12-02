// One definition of how a level becomes a meter width. The bar shows -60..0 dB, so silence and
// anything quieter than -60 dB both sit at the left edge.
export function meterWidth(rms: number): string {
  const db = rms > 1e-6 ? 20 * Math.log10(rms) : -60;
  return `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
}
