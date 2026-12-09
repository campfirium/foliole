/** First visible character of a subscription title, uppercased; "#" when there is none. */
export function feedAvatarLetter(title: string) {
  const first = Array.from(title.trim())[0];
  return first ? first.toLocaleUpperCase() : '#';
}

/** Stable 0-359 hue from a string, so one feed keeps its color on every device. */
export function feedAvatarHue(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash % 360;
}
