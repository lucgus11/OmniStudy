import { DAY, dayKey, startOfDay } from './date';
import { isDue, masteryScore } from './srs';
import type { Card, StudySession } from './types';

/** Jours consécutifs avec au moins une session (aujourd'hui OU hier compte encore). */
export function computeStreak(sessions: Pick<StudySession, 'startedAt'>[], now = Date.now()): number {
  const days = new Set(sessions.map((s) => dayKey(s.startedAt)));
  let cursor = startOfDay(now);
  if (!days.has(dayKey(cursor))) cursor -= DAY; // la journée n'est pas encore perdue
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    // midi pour éviter les erreurs de DST lors du retrait d'un jour
    const d = new Date(cursor);
    d.setDate(d.getDate() - 1);
    cursor = startOfDay(d.getTime());
  }
  return streak;
}

/** Temps d'étude (en secondes) des 7 derniers jours, le plus ancien en premier. */
export function last7Days(
  sessions: Pick<StudySession, 'startedAt' | 'durationSec'>[],
  now = Date.now(),
): { key: string; label: string; seconds: number; today: boolean }[] {
  const out: { key: string; label: string; seconds: number; today: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = dayKey(d.getTime());
    const seconds = sessions
      .filter((s) => dayKey(s.startedAt) === key)
      .reduce((a, s) => a + Math.max(0, s.durationSec), 0);
    out.push({ key, label: d.toLocaleDateString('fr-FR', { weekday: 'narrow' }), seconds, today: i === 0 });
  }
  return out;
}

/**
 * Statistiques du jour.
 *  - cards   : cartes/questions notées (modes Cartes, Interro vocale et Jeu uniquement)
 *  - seconds : temps d'étude total, tous modes confondus (cartes, Blur-Recall, audio)
 */
export function todayStats(sessions: StudySession[], now = Date.now()) {
  const key = dayKey(now);
  const today = sessions.filter((s) => dayKey(s.startedAt) === key);
  return {
    sessions: today.length,
    cards: today.filter((s) => s.mode === 'cards' || s.mode === 'voice' || s.mode === 'game').reduce((a, s) => a + s.reviewed, 0),
    seconds: today.reduce((a, s) => a + s.durationSec, 0),
  };
}

export function subjectStats(cards: Card[], now = Date.now()) {
  const live = cards.filter((c) => !c.deleted);
  return {
    total: live.length,
    acquired: live.filter((c) => c.mastery === 2).length,
    weak: live.filter((c) => c.mastery < 2).length,
    due: live.filter((c) => isDue(c, now)).length,
    progress: masteryScore(live),
  };
}

// ── Statistiques par cours & points faibles ─────────────────────────────────
export interface CourseStat {
  courseId: string;
  total: number;
  learned: number; // Acquis
  medium: number; // Moyen
  weak: number; // À revoir / nouvelles
  /** nombre de cartes jamais révisées */
  fresh: number;
  /** total des oublis (À revoir) */
  lapses: number;
  /** progression pondérée 0..1 */
  score: number;
}

export function courseStats(cards: Card[], courseIds: string[]): CourseStat[] {
  return courseIds.map((courseId) => {
    const list = cards.filter((c) => c.courseId === courseId && !c.deleted);
    return {
      courseId,
      total: list.length,
      learned: list.filter((c) => c.mastery === 2).length,
      medium: list.filter((c) => c.mastery === 1).length,
      weak: list.filter((c) => c.mastery === 0).length,
      fresh: list.filter((c) => c.lastReviewedAt == null).length,
      lapses: list.reduce((a, c) => a + c.lapses, 0),
      score: masteryScore(list),
    };
  });
}

/** Les cartes les plus ratées : plus d'oublis d'abord, puis les moins maîtrisées. */
export function weakCards(cards: Card[], limit = 20): Card[] {
  return cards
    .filter((c) => !c.deleted && c.lapses > 0)
    .sort((a, b) => b.lapses - a.lapses || a.mastery - b.mastery || a.dueAt - b.dueAt)
    .slice(0, limit);
}
