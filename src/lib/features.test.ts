import { describe, expect, it } from 'vitest';
import { draftFromCard, emptyDraft, validateDraft } from './cardDraft';
import { makeSnippet, searchAll, tokens } from './search';
import { courseStats, weakCards } from './stats';
import type { Card, Course } from './types';

const card = (o: Partial<Card>): Card =>
  ({ id: 'x', courseId: 'c1', subjectId: 's', type: 'open', question: 'q', options: [], pairs: [], answer: 'a', explanation: '', critical: false, origin: 'ai',
    ease: 2.5, intervalDays: 0, dueAt: 0, reps: 0, lapses: 0, mastery: 0, lastReviewedAt: null, createdAt: 0, updatedAt: 0, dirty: 0, deleted: 0, ...o }) as Card;
const course = (o: Partial<Course>): Course =>
  ({ id: 'c1', subjectId: 's', title: 'Cours', source: 'txt', content: '', summary: '', keywords: [], audioScript: '', aiStatus: 'none', aiGeneratedAt: null, createdAt: 0, updatedAt: 0, dirty: 0, deleted: 0, ...o }) as Course;

describe('cardDraft', () => {
  it('QCM valide', () => {
    const d = { ...emptyDraft('qcm'), question: 'Capitale ?', options: ['Paris', 'Rome', '', ''], correctIndex: 1 };
    const v = validateDraft(d);
    expect(v.ok && v.card.options).toEqual(['Paris', 'Rome']);
    expect(v.ok && v.card.answer).toBe('Rome');
  });
  it('QCM : bonne réponse vide, doublon, trop peu', () => {
    expect(validateDraft({ ...emptyDraft('qcm'), question: 'q', options: ['a', '', '', ''] }).ok).toBe(false);
    expect(validateDraft({ ...emptyDraft('qcm'), question: 'q', options: ['a', 'A', '', ''] }).ok).toBe(false);
    expect(validateDraft({ ...emptyDraft('qcm'), question: 'q', options: ['a', 'b', '', ''], correctIndex: 3 }).ok).toBe(false);
  });
  it('question vide refusée', () => expect(validateDraft(emptyDraft('open')).ok).toBe(false));
  it('V/F et ouverte', () => {
    const tf = validateDraft({ ...emptyDraft('tf'), question: 'q', tf: 'Faux' });
    expect(tf.ok && tf.card.answer).toBe('Faux');
    expect(validateDraft({ ...emptyDraft('open'), question: 'q', answer: '  ' }).ok).toBe(false);
  });
  it('association : 2 paires complètes minimum', () => {
    expect(validateDraft({ ...emptyDraft('match'), question: 'q', pairs: [{ left: 'a', right: 'b' }, { left: '', right: '' }] }).ok).toBe(false);
    expect(validateDraft({ ...emptyDraft('match'), question: 'q', pairs: [{ left: 'a', right: 'b' }, { left: 'c', right: '' }] }).ok).toBe(false);
    expect(validateDraft({ ...emptyDraft('match'), question: 'q', pairs: [{ left: 'a', right: 'b' }, { left: 'c', right: 'd' }] }).ok).toBe(true);
  });
  it('aller-retour carte → brouillon → carte', () => {
    const c = card({ type: 'qcm', question: 'Q', options: ['x', 'y', 'z'], answer: 'z' });
    const v = validateDraft(draftFromCard(c));
    expect(v.ok && v.card.answer).toBe('z');
    expect(v.ok && v.card.options).toEqual(['x', 'y', 'z']);
  });
});

describe('stats par cours', () => {
  it('points faibles triés et limités', () => {
    const cs = [card({ id: 'a', lapses: 1 }), card({ id: 'b', lapses: 5 }), card({ id: 'c', lapses: 0 }), card({ id: 'd', lapses: 5, mastery: 2 }), card({ id: 'e', lapses: 3, deleted: 1 })];
    expect(weakCards(cs, 20).map((c) => c.id)).toEqual(['b', 'd', 'a']);
    expect(weakCards(cs, 1)).toHaveLength(1);
  });
  it('courseStats', () => {
    const [s] = courseStats([card({ mastery: 2, lastReviewedAt: 1 }), card({ mastery: 1, lastReviewedAt: 1, lapses: 2 }), card({})], ['c1']);
    expect(s).toMatchObject({ total: 3, learned: 1, medium: 1, weak: 1, fresh: 1, lapses: 2 });
  });
});

describe('recherche', () => {
  const courses = [course({ id: 'c1', title: 'Biologie cellulaire', content: 'La mitose est une division. Élément clé.', keywords: [{ term: 'Mitose', definition: 'Division cellulaire' }] })];
  const cards = [card({ id: 'k', question: 'Quelle phase de la MITOSE ?', answer: 'Prophase', explanation: 'Début' }), card({ id: 'z', courseId: 'gone', question: 'mitose orpheline' })];
  it('insensible aux accents et à la casse, ET entre mots', () => {
    expect(searchAll('element', courses, cards).some((h) => h.kind === 'course')).toBe(true);
    expect(searchAll('MITOSE division', courses, cards).map((h) => h.kind).sort()).toEqual(['course', 'term']);
  });
  it('types de résultats et cartes orphelines ignorées', () => {
    const kinds = searchAll('mitose', courses, cards).map((h) => h.kind).sort();
    expect(kinds).toEqual(['card', 'course', 'term']);
  });
  it('requête trop courte ou sans résultat', () => {
    expect(searchAll('m', courses, cards)).toEqual([]);
    expect(searchAll('inexistant', courses, cards)).toEqual([]);
  });
  it('surlignage', () => {
    const s = makeSnippet('La Mitose est une division', tokens('mitose'))!;
    expect(s.text.slice(s.marks[0][0], s.marks[0][1])).toBe('Mitose');
  });
  it('titre prioritaire sur le corps', () => {
    const cs = [course({ id: 'a', title: 'Autre', content: 'mitose mitose' }), course({ id: 'b', title: 'La mitose', content: '' })];
    expect(searchAll('mitose', cs, [])[0].courseId).toBe('b');
  });
});
