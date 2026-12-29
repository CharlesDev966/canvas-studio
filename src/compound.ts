import type { Shape } from './store'

// A compound is a group whose members carry the boolean that combines them.
// The members stay ordinary layers; only the drawing is merged.
export function compounds(list: Shape[]) {
  const map = new Map<string, Shape[]>()
  for (const s of list) if (s.compound && s.group) map.set(s.group, [...(map.get(s.group) ?? []), s])
  return map
}
