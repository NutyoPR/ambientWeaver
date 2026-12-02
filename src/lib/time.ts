// Playhead time maths, kept out of the component so `node --test` can cover it.

/** `m:ss` — or `h:mm:ss` once the clip runs past an hour. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

/**
 * Seconds from what a person typed: `90`, `1:30`, `1:02:03`.
 *
 * Returns null for anything unreadable, so the field can keep the old value instead of jumping to
 * a wrong place. A bare number is seconds; with one colon it is minutes:seconds.
 */
export function parseTime(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const parts = trimmed.split(":");
  if (parts.length > 3) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((value) => !Number.isFinite(value) || value < 0)) return null;
  // Only the last part may carry a fraction of a second.
  if (parts.slice(0, -1).some((part) => part.includes("."))) return null;
  const seconds = numbers.reduce((total, value) => total * 60 + value, 0);
  return Number.isFinite(seconds) ? seconds : null;
}

/** `parseTime` with the clip length applied, so a typo cannot seek past the end. */
export function parseSeek(text: string, durationSeconds: number): number | null {
  const seconds = parseTime(text);
  if (seconds === null) return null;
  return Math.min(Math.max(0, seconds), Math.max(0, durationSeconds));
}
