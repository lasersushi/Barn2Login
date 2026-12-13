/** Joins class names, skipping falsy ones, so conditional classes read cleanly. */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
