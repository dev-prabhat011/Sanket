export interface Contact {
  id: string;
  name: string;
  number: string;
}

/**
 * Mocked contacts. Real contact access (expo-contacts) is intentionally out of
 * scope — CallShield never reads the device address book.
 */
export const CONTACTS: Contact[] = [
  { id: 'c1', name: 'Aarav Mehta', number: '+91 98201 44317' },
  // Saved caller with a known-good reputation, so Contacts can start the safe
  // leg of the story as well as the call log can.
  { id: 'c7', name: 'Rahul Sharma', number: '+91 98765 43210' },
  { id: 'c2', name: 'Divya Nair', number: '+91 90040 77218' },
  { id: 'c3', name: 'Mom', number: '+91 98110 20455' },
  { id: 'c4', name: 'Priya Sharma', number: '+91 99871 30926' },
  { id: 'c5', name: 'Rahul Verma', number: '+91 98330 21764' },
  { id: 'c6', name: 'Sanjay Kulkarni', number: '+91 87679 55103' },
].sort((a, b) => a.name.localeCompare(b.name));

/** Deterministic avatar colors so a person always gets the same circle. */
const AVATAR_COLORS = [
  '#3B82F6',
  '#8B5CF6',
  '#0EA5E9',
  '#14B8A6',
  '#F97316',
  '#EC4899',
  '#84CC16',
  '#6366F1',
];

export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 100000;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}

export function initialsFor(value: string): string {
  const cleaned = value.trim();
  if (!cleaned) return '?';
  // Phone numbers have no initials — show a generic marker instead.
  if (/^[+\d]/.test(cleaned)) return '#';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}
