// src/utils/string.ts
/**
 * Capitalizes the first *letter* in a string (Unicode-aware),
 * ignoring leading spaces/punctuation. Leaves the rest unchanged.
 */
export function capitalizeFirstLetter(s: string, locale?: string): string {
  if (!s) return s;
  const i = s.search(/\p{L}/u); // first Unicode letter index
  if (i === -1) return s; // no letters found
  return s.slice(0, i) + s[i].toLocaleUpperCase(locale) + s.slice(i + 1);
}
