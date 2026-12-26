/**
 * Returns a new unique identifier for a project, guest, table or other item.
 *
 * Identifiers are random, so two browsers can create items without ever
 * producing the same one. That matters when a backup is restored next to
 * existing projects.
 *
 * A browser offers `crypto.randomUUID` only on a secure address: HTTPS or
 * the own computer. The application also runs from a plain HTTP address,
 * such as a copy on another computer of the home network, and there the
 * identifier is built from random numbers, which every address has.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // The two fixed fields of a random UUID: version 4 and its variant.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4),
    hex.slice(4, 6),
    hex.slice(6, 8),
    hex.slice(8, 10),
    hex.slice(10, 16),
  ]
    .map((part) => part.join(""))
    .join("-");
}
