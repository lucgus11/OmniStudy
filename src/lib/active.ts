/**
 * Contenus « actifs » : tout ce qui n'est ni supprimé ni archivé.
 *
 * Règle : une carte est active si ni son cours, ni sa matière n'est archivé(e) ou supprimé(e).
 * Les révisions (cartes, quiz, interro vocale, podcast, jeu), l'accueil et les statistiques
 * ne voient que les contenus actifs. Un cours / une matière ouvert(e) explicitement peut
 * toutefois être étudié(e) (`includeArchived`).
 */
import { db } from './db';
import type { Card, Course, Subject } from './types';

export type ArchiveMode = 'active' | 'archived' | 'all';

export interface Dead {
  subjects: Set<string>;
  courses: Set<string>;
}

/** Fonction pure : ensembles d'identifiants à exclure. */
export function computeDead(
  subjectRows: Pick<Subject, 'id' | 'deleted' | 'archived'>[],
  courseRows: Pick<Course, 'id' | 'deleted' | 'archived'>[],
  courseIdsOfDeadSubjects: string[],
  includeArchived: boolean,
): Dead {
  const subjects = new Set(
    subjectRows.filter((s) => s.deleted || (!includeArchived && s.archived)).map((s) => s.id),
  );
  const courses = new Set(
    courseRows.filter((c) => c.deleted || (!includeArchived && c.archived)).map((c) => c.id),
  );
  for (const id of courseIdsOfDeadSubjects) courses.add(id);
  return { subjects, courses };
}

/** Lecture des ensembles à exclure via les index (ne charge pas le texte des cours actifs). */
export async function loadDead(includeArchived = false): Promise<Dead> {
  const subjectRows = await db.subjects.where('deleted').equals(1).or('archived').equals(1).toArray();
  const courseRows = await db.courses.where('deleted').equals(1).or('archived').equals(1).toArray();
  const deadSubjectIds = subjectRows
    .filter((s) => s.deleted || (!includeArchived && s.archived))
    .map((s) => s.id);
  const ofDeadSubjects = deadSubjectIds.length
    ? ((await db.courses.where('subjectId').anyOf(deadSubjectIds).primaryKeys()) as string[])
    : [];
  return computeDead(subjectRows, courseRows, ofDeadSubjects, includeArchived);
}

export function isCardActive(card: Pick<Card, 'deleted' | 'courseId' | 'subjectId'>, dead: Dead): boolean {
  return !card.deleted && !dead.courses.has(card.courseId) && !dead.subjects.has(card.subjectId);
}

export interface CardFilter {
  subjectId?: string | null;
  courseId?: string | null;
  /** plusieurs cours à la fois (prioritaire sur subjectId) */
  courseIds?: string[];
  /** inclure les cours / matières archivés (ex. cours ouvert explicitement) */
  includeArchived?: boolean;
}

export async function loadCards(f: CardFilter = {}): Promise<Card[]> {
  const base = f.courseIds?.length
    ? await db.cards.where('courseId').anyOf(f.courseIds).toArray()
    : f.courseId
    ? await db.cards.where('courseId').equals(f.courseId).toArray()
    : f.subjectId
      ? await db.cards.where('subjectId').equals(f.subjectId).toArray()
      : await db.cards.toArray();
  const dead = await loadDead(!!f.includeArchived);
  return base.filter((c) => isCardActive(c, dead));
}

export async function loadSubjects(mode: ArchiveMode = 'active'): Promise<Subject[]> {
  const all = await db.subjects.filter((s) => !s.deleted).toArray();
  return all
    .filter((s) => (mode === 'all' ? true : mode === 'archived' ? !!s.archived : !s.archived))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function loadCourses(opts: { subjectId?: string | null; mode?: ArchiveMode } = {}): Promise<Course[]> {
  const mode = opts.mode ?? 'active';
  const rows = opts.subjectId
    ? await db.courses.where('subjectId').equals(opts.subjectId).toArray()
    : await db.courses.toArray();
  // Sans filtre de matière, on masque aussi les cours des matières archivées.
  const dead = mode === 'active' && !opts.subjectId ? await loadDead(false) : null;
  return rows
    .filter((c) => {
      if (c.deleted) return false;
      if (mode === 'all') return true;
      if (mode === 'archived') return !!c.archived;
      return !c.archived && !(dead && dead.subjects.has(c.subjectId));
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}
