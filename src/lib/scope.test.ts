import { describe, expect, it } from 'vitest';
import { buildQueue } from './srs';
import { commonCardSubject, commonSubjectId, matchesScope, parseIds, readScope, scopeKey, summarize, writeScope } from './scope';
import type { Card } from './types';

const card = (id: string, courseId: string, subjectId: string): Card =>
  ({ id, courseId, subjectId, deleted: 0, mastery: 0, dueAt: 0, critical: false, type: 'open', question: 'q', answer: 'a', pairs: [], reps: 0, ease: 2.5, intervalDays: 0, lastReviewAt: null }) as unknown as Card;

describe('scope', () => {
  it('parse csv et dédoublonne', () => expect(parseIds('a, b,,a')).toEqual(['a', 'b']));
  it('lit courses + ancien param course', () => {
    const s = readScope(new URLSearchParams('courses=a,b&course=c&subject=s'));
    expect(s.courseIds).toEqual(['a', 'b', 'c']);
    expect(s.subjectId).toBe('s');
  });
  it('write : les cours priment sur la matière', () => {
    expect(writeScope(new URLSearchParams('subject=s'), { courseIds: ['a', 'b'], subjectId: 's' }).toString()).toBe('courses=a%2Cb');
    expect(writeScope(new URLSearchParams(), { courseIds: [] }).toString()).toBe('');
  });
  it('clé stable quel que soit l’ordre', () => expect(scopeKey({ courseIds: ['b', 'a'] })).toBe(scopeKey({ courseIds: ['a', 'b'] })));
  it('matchesScope', () => {
    const c = { courseId: 'c1', subjectId: 's1' };
    expect(matchesScope(c, {})).toBe(true);
    expect(matchesScope(c, { courseIds: ['c1', 'c2'] })).toBe(true);
    expect(matchesScope(c, { courseIds: ['c2'], subjectId: 's1' })).toBe(false);
    expect(matchesScope(c, { subjectId: 's2' })).toBe(false);
  });
  it('matière commune', () => {
    const cs = [{ id: 'a', subjectId: 's' }, { id: 'b', subjectId: 's' }, { id: 'c', subjectId: 't' }];
    expect(commonSubjectId(cs, ['a', 'b'])).toBe('s');
    expect(commonSubjectId(cs, ['a', 'c'])).toBeNull();
    expect(commonCardSubject([{ subjectId: 'x' }, { subjectId: 'x' }])).toBe('x');
  });
  it('résumé', () => {
    expect(summarize(0)).toBe('Tous les cours');
    expect(summarize(1, 'Bio')).toBe('Bio');
    expect(summarize(3)).toBe('3 cours');
  });
  it('buildQueue avec plusieurs cours', () => {
    const cards = [card('1', 'a', 's'), card('2', 'b', 's'), card('3', 'c', 't')];
    const ids = (o: object) => buildQueue(cards, { pace: 'free', ...o }).map((c) => c.id).sort();
    expect(ids({ courseIds: ['a', 'c'] })).toEqual(['1', '3']);
    expect(ids({ courseIds: [] })).toEqual(['1', '2', '3']);
    expect(ids({ subjectId: 's' })).toEqual(['1', '2']);
  });
});

describe('équilibrage entre cours', () => {
  it('un gros cours ne monopolise pas la session', () => {
    const big = Array.from({ length: 20 }, (_, i) => card('b' + i, 'big', 's'));
    const small = [card('s0', 'small', 't'), card('s1', 'small', 't')];
    const q = buildQueue([...big, ...small], { pace: 'express' });
    expect(q.filter((c) => c.courseId === 'small').length).toBe(2);
    expect(q.length).toBeLessThanOrEqual(12);
  });
});
