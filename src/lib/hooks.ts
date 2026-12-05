import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { loadCards, loadCourses, loadSubjects, type ArchiveMode, type CardFilter } from './active';
import { db } from './db';
import type { Card, Course, StudySession, Subject } from './types';

/** Les hooks renvoient `undefined` pendant le premier chargement IndexedDB. */

/** Matières : « actives » par défaut (les archivées sont exclues). */
export function useSubjects(mode: ArchiveMode = 'active'): Subject[] | undefined {
  return useLiveQuery(() => loadSubjects(mode), [mode]);
}

export function useSubject(id?: string | null): Subject | undefined | null {
  // null = introuvable / supprimée
  return useLiveQuery(async () => {
    if (!id) return null;
    const s = await db.subjects.get(id);
    return s && !s.deleted ? s : null;
  }, [id]);
}

/** Cours : « actifs » par défaut (archivés exclus, ainsi que ceux des matières archivées). */
export function useCourses(subjectId?: string | null, mode: ArchiveMode = 'active'): Course[] | undefined {
  return useLiveQuery(() => loadCourses({ subjectId, mode }), [subjectId, mode]);
}

export function useCourse(id?: string | null): Course | undefined | null {
  return useLiveQuery(async () => {
    if (!id) return null;
    const c = await db.courses.get(id);
    return c && !c.deleted ? c : null;
  }, [id]);
}

/** Cartes : seules celles des cours/matières actifs, sauf `includeArchived`. */
export function useCards(filter?: CardFilter): Card[] | undefined {
  return useLiveQuery(
    () => loadCards(filter),
    [filter?.subjectId, filter?.courseId, filter?.courseIds?.join(','), filter?.includeArchived],
  );
}

export function useSessions(): StudySession[] | undefined {
  return useLiveQuery(() => db.sessions.filter((s) => !s.deleted).toArray(), []);
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Horloge qui force un re-rendu toutes les `ms` (compte à rebours, "il y a x min"). */
export function useTick(ms = 1000, active = true): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, active]);
  return n;
}
