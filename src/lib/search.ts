/** Recherche plein texte locale (insensible à la casse et aux accents) dans cours, cartes et glossaire. */
import type { Card, Course } from './types';

export const fold = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface Snippet {
  /** texte tronqué autour de la 1re occurrence */
  text: string;
  /** [début, fin[ de chaque occurrence dans `text` */
  marks: [number, number][];
}

export type Hit =
  | { kind: 'course'; id: string; courseId: string; title: string; snippet: Snippet | null; score: number }
  | { kind: 'card'; id: string; courseId: string; title: string; snippet: Snippet | null; score: number; cardType: Card['type']; flagged: boolean }
  | { kind: 'term'; id: string; courseId: string; title: string; snippet: Snippet | null; score: number };

export function tokens(q: string): string[] {
  return Array.from(new Set(fold(q).split(/\s+/).filter((t) => t.length > 0)));
}

/** `fold` conserve la longueur pour les caractères français usuels ; on vérifie quand même. */
function foldSameLength(s: string): string {
  const f = fold(s);
  return f.length === s.length ? f : s.toLowerCase();
}

export function makeSnippet(text: string, toks: string[], radius = 60): Snippet | null {
  const f = foldSameLength(text);
  let first = -1;
  for (const t of toks) {
    const i = f.indexOf(t);
    if (i >= 0 && (first < 0 || i < first)) first = i;
  }
  if (first < 0) return null;
  const start = Math.max(0, first - radius);
  const end = Math.min(text.length, first + radius * 2);
  const slice = text.slice(start, end).replace(/\s+/g, ' ');
  // positions recalculées sur la tranche nettoyée
  const fs = foldSameLength(slice);
  const marks: [number, number][] = [];
  for (const t of toks) {
    let from = 0;
    for (;;) {
      const i = fs.indexOf(t, from);
      if (i < 0) break;
      marks.push([i, i + t.length]);
      from = i + t.length;
    }
  }
  marks.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const m of marks) {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  }
  return { text: (start > 0 ? '…' : '') + slice + (end < text.length ? '…' : ''), marks: merged.map(([a, b]) => [a + (start > 0 ? 1 : 0), b + (start > 0 ? 1 : 0)]) };
}

/** Tous les mots doivent être présents (ET). Titres/termes pèsent plus que le corps. */
function matchScore(fields: { text: string; weight: number }[], toks: string[]): number {
  const folded = fields.map((f) => ({ f: foldSameLength(f.text), w: f.weight }));
  let score = 0;
  for (const t of toks) {
    let best = 0;
    for (const { f, w } of folded) if (f.includes(t)) best = Math.max(best, w);
    if (!best) return 0;
    score += best;
  }
  return score;
}

export function searchAll(query: string, courses: Course[], cards: Card[], limit = 200): Hit[] {
  const toks = tokens(query);
  if (!toks.length || toks.join('').length < 2) return [];
  const title = new Map(courses.map((c) => [c.id, c.title]));
  const hits: Hit[] = [];

  for (const c of courses) {
    if (c.deleted) continue;
    const score = matchScore(
      [
        { text: c.title, weight: 10 },
        { text: c.summary, weight: 3 },
        { text: c.content, weight: 1 },
      ],
      toks,
    );
    if (score) {
      const body = fold(c.title).includes(toks[0]) ? c.summary || c.content : c.content || c.summary;
      hits.push({ kind: 'course', id: c.id, courseId: c.id, title: c.title, snippet: makeSnippet(body, toks) ?? makeSnippet(c.summary, toks), score });
    }
    for (const k of c.keywords) {
      const s = matchScore(
        [
          { text: k.term, weight: 8 },
          { text: k.definition, weight: 2 },
        ],
        toks,
      );
      if (s) hits.push({ kind: 'term', id: `${c.id}:${k.term}`, courseId: c.id, title: k.term, snippet: makeSnippet(k.definition, toks), score: s });
    }
  }

  for (const c of cards) {
    if (c.deleted || !title.has(c.courseId)) continue;
    const score = matchScore(
      [
        { text: c.question, weight: 6 },
        { text: c.answer, weight: 4 },
        { text: c.explanation, weight: 2 },
        { text: c.options.join(' '), weight: 1 },
        { text: c.pairs.map((p) => `${p.left} ${p.right}`).join(' '), weight: 1 },
      ],
      toks,
    );
    if (score) {
      const extra = `${c.answer} — ${c.explanation}`;
      hits.push({
        kind: 'card',
        id: c.id,
        courseId: c.courseId,
        title: c.question,
        snippet: makeSnippet(extra, toks),
        score,
        cardType: c.type,
        flagged: !!c.flagged,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'fr')).slice(0, limit);
}
