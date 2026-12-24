/**
 * Returns a new unique identifier for a project, guest, table or other item.
 *
 * Identifiers are random, so two browsers can create items without ever
 * producing the same one. That matters when a backup is restored next to
 * existing projects.
 */
export function newId(): string {
  return crypto.randomUUID();
}
