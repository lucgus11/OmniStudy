/**
 * Périmètre de révision : un ou plusieurs cours.
 * URL : `?courses=id1,id2` (nouveau) — `?course=id` et `?subject=id` (anciens) restent supportés.
 */
export interface Scope {
  /** cours choisis explicitement (vide = pas de filtre par cours) */
  courseIds: string[];
  /** matière (ancien paramètre, ou matière commune des cours choisis) */
  subjectId: string | null;
}

export function parseIds(csv: string | null | undefined): string[] {
  return Array.from(new Set((csv ?? '').split(',').map((s) => s.trim()).filter(Boolean)));
}

export function readScope(params: URLSearchParams): Scope {
  const ids = parseIds(params.get('courses'));
  const legacy = params.get('course');
  if (legacy && !ids.includes(legacy)) ids.push(legacy);
  return { courseIds: ids, subjectId: params.get('subject') || null };
}

/** Écrit le périmètre dans des paramètres d'URL (les cours priment sur la matière). */
export function writeScope(q: URLSearchParams, s: { courseIds?: string[]; subjectId?: string | null }): URLSearchParams {
  q.delete('course');
  q.delete('courses');
  q.delete('subject');
  if (s.courseIds?.length) q.set('courses', s.courseIds.join(','));
  else if (s.subjectId) q.set('subject', s.subjectId);
  return q;
}

/** Clé stable (dépendances React / `key`). */
export function scopeKey(s: { courseIds?: string[]; subjectId?: string | null }): string {
  return `${s.subjectId ?? ''}|${[...(s.courseIds ?? [])].sort().join(',')}`;
}

/** Carte dans le périmètre ? */
export function matchesScope(
  c: { courseId: string; subjectId: string },
  s: { courseIds?: string[]; subjectId?: string | null },
): boolean {
  if (s.courseIds?.length) return s.courseIds.includes(c.courseId);
  return !s.subjectId || c.subjectId === s.subjectId;
}

/** Matière commune à tous les cours choisis (sinon null). */
export function commonSubjectId(courses: { id: string; subjectId: string }[], ids: string[]): string | null {
  const set = new Set(courses.filter((c) => ids.includes(c.id)).map((c) => c.subjectId));
  return set.size === 1 ? [...set][0] : null;
}

export function summarize(count: number, firstTitle?: string): string {
  if (count === 0) return 'Tous les cours';
  if (count === 1 && firstTitle) return firstTitle;
  return `${count} cours`;
}

/** Matière commune à un ensemble de cartes (pour l'historique des sessions). */
export function commonCardSubject(cards: { subjectId: string }[]): string | null {
  const set = new Set(cards.map((c) => c.subjectId));
  return set.size === 1 ? [...set][0] : null;
}
