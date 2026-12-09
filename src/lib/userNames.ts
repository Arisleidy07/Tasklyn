// ============================================
// TASKLYN — Human-readable user names
// A user's name must never be shown as an internal code (Firebase uid,
// Firestore id, "user_…"). Some profiles were saved with such a value as
// their name; these helpers skip it and fall back to the next real name.
// ============================================

/** True for values that are ids, not names (e.g. "GGFMsbfSud6YMwqZgQGwX15xeyhr"). */
export function looksLikeId(value: string | null | undefined): boolean {
  const v = value?.trim();
  if (!v) return false;
  if (/^user_/i.test(v)) return true;
  if (/^[a-f0-9]{24,}$/i.test(v)) return true;
  // Long single token mixing letters and digits, no spaces/punctuation
  return v.length >= 20 && /^[A-Za-z0-9_-]+$/.test(v) && /\d/.test(v) && /[A-Za-z]/.test(v);
}

const PLACEHOLDERS = new Set(["...", "Cargando...", "Anonymous", "Usuario", "Miembro"]);

/** First candidate that is a real, displayable name. */
export function pickHumanName(...candidates: Array<string | null | undefined>): string | null {
  for (const c of candidates) {
    const v = c?.trim();
    if (v && !PLACEHOLDERS.has(v) && !looksLikeId(v)) return v;
  }
  return null;
}

/** "maria.perez@gmail.com" → "maria.perez" (last-resort readable label). */
export function emailName(email: string | null | undefined): string | null {
  const local = email?.split("@")[0]?.trim();
  return local ? local : null;
}
