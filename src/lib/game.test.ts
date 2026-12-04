import { describe, expect, it } from 'vitest';
import { computeDead, isCardActive } from './active';
import {
  buildGame, checkpointsFor, fiftyFifty, gradeForAnswer, ladderFor, publicPoll, securedAmount, swapQuestion,
  toGameQuestion, winnings, MIN_QUESTIONS,
} from './game';
import { initialSrs } from './srs';
import type { Card } from './types';

/** Générateur pseudo-aléatoire déterministe (mulberry32) */
function seeded(seed = 42) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let n = 0;
const card = (o: Partial<Card> = {}): Card => ({
  id: `c${n++}`, courseId: 'course', subjectId: 'subj', type: 'qcm', question: `Question ${n} ?`,
  options: ['Alpha', 'Bravo', 'Charlie', 'Delta'], pairs: [], answer: 'Bravo', explanation: 'Parce que.',
  critical: false, origin: 'ai', ...initialSrs(0), createdAt: 0, updatedAt: 0, dirty: 0, deleted: 0, ...o,
});
const qcms = (k: number, extra: (i: number) => Partial<Card> = () => ({})) =>
  Array.from({ length: k }, (_, i) => card({ question: `Q${i} ?`, answer: `Rép ${i}`, options: [`Rép ${i}`, `Faux A${i}`, `Faux B${i}`, `Faux C${i}`], ...extra(i) }));

describe('échelle et paliers', () => {
  it('15 niveaux jusqu’au million, croissants', () => {
    const l = ladderFor(15);
    expect(l).toHaveLength(15);
    expect(l[14]).toBe(1_000_000);
    expect(l.every((v, i) => i === 0 || v > l[i - 1])).toBe(true);
  });
  it('échelle réduite : même sommet, strictement croissante', () => {
    const l = ladderFor(6);
    expect(l).toHaveLength(6);
    expect(l[5]).toBe(1_000_000);
    expect(l.every((v, i) => i === 0 || v > l[i - 1])).toBe(true);
  });
  it('paliers à 5 et 10 sur 15 questions', () => {
    const l = ladderFor(15), cp = checkpointsFor(15);
    expect(cp).toEqual([5, 10]);
    expect(securedAmount(0, l, cp)).toBe(0);
    expect(securedAmount(4, l, cp)).toBe(0);
    expect(securedAmount(5, l, cp)).toBe(1500);
    expect(securedAmount(9, l, cp)).toBe(1500);
    expect(securedAmount(10, l, cp)).toBe(48000);
    expect(securedAmount(14, l, cp)).toBe(48000);
  });
  it('se retirer garde le gain en cours', () => {
    const l = ladderFor(15);
    expect(winnings(0, l)).toBe(0);
    expect(winnings(3, l)).toBe(500);
    expect(winnings(15, l)).toBe(1_000_000);
  });
  it('paliers valides dès 5 questions', () => {
    for (let k = MIN_QUESTIONS; k <= 15; k++) {
      const cp = checkpointsFor(k);
      expect(cp[0]).toBeGreaterThanOrEqual(1);
      expect(cp[1]).toBeGreaterThan(cp[0]);
      expect(cp[1]).toBeLessThan(k);
    }
  });
});

describe('génération des questions', () => {
  it('40 QCM → 15 questions uniques, difficulté croissante, réserve sans doublon', () => {
    const cards = qcms(40, (i) => ({ lapses: i % 5, mastery: (i % 3) as 0 | 1 | 2 }));
    const g = buildGame(cards, { rng: seeded(1) });
    expect(g.questions).toHaveLength(15);
    expect(new Set(g.questions.map((q) => q.cardId)).size).toBe(15);
    expect(g.questions.every((q, i) => i === 0 || q.difficulty >= g.questions[i - 1].difficulty)).toBe(true);
    expect(g.reserve.length).toBe(25);
    expect(g.reserve.some((r) => g.questions.includes(r))).toBe(false);
    expect(g.ladder).toHaveLength(15);
  });
  it('la bonne réponse est toujours à l’index annoncé', () => {
    const g = buildGame(qcms(20), { rng: seeded(7) });
    for (const q of g.questions) {
      const src = qcms(20).find((c) => c.id === q.cardId) ?? null;
      expect(q.options[q.correct]).toMatch(/^Rép \d+$/);
      void src;
    }
  });
  it('moins de 5 questions possibles → pas de partie', () => {
    expect(buildGame(qcms(4)).questions).toEqual([]);
  });
  it('partie réduite quand le cours est court (8 QCM → 8 niveaux)', () => {
    const g = buildGame(qcms(8), { rng: seeded(3) });
    expect(g.questions).toHaveLength(8);
    expect(g.ladder).toHaveLength(8);
    expect(g.reserve).toHaveLength(0);
  });
  it('question ouverte → QCM avec de vraies réponses du cours comme leurres', () => {
    const open = card({ type: 'open', question: 'Capitale de la France ?', answer: 'Paris', options: [] });
    const bank = qcms(6);
    const q = toGameQuestion(open, [...bank, open].flatMap((c) => (c.type === 'open' || c.type === 'qcm' ? [c.answer] : [])), seeded(5));
    expect(q).not.toBeNull();
    expect(q!.options).toHaveLength(4);
    expect(q!.options[q!.correct]).toBe('Paris');
    expect(new Set(q!.options).size).toBe(4);
    expect(q!.synthetic).toBe(true);
  });
  it('question ouverte sans leurres suffisants → ignorée', () => {
    expect(toGameQuestion(card({ type: 'open', answer: 'Paris', options: [] }), ['Paris', 'Lyon'], seeded())).toBeNull();
  });
  it('association → question de définition', () => {
    const m = card({ type: 'match', pairs: [{ left: 'ATP', right: 'Molécule énergétique' }, { left: 'ADN', right: 'Support de l’hérédité' }], answer: '' });
    const bank = ['Organite', 'Enzyme', 'Membrane', 'Molécule énergétique', 'Support de l’hérédité'];
    const q = toGameQuestion(m, bank, seeded(2))!;
    expect(q.question).toMatch(/^Quelle est la définition de « (ATP|ADN) » \?$/);
    expect(q.options).toHaveLength(4);
    expect(['Molécule énergétique', 'Support de l’hérédité']).toContain(q.options[q.correct]);
  });
  it('Vrai/Faux : seulement pour compléter', () => {
    const tf = Array.from({ length: 6 }, (_, i) => card({ type: 'tf', question: `Affirmation ${i}`, answer: i % 2 ? 'Vrai' : 'Faux', options: [] }));
    expect(buildGame([...qcms(20), ...tf], { rng: seeded(9) }).questions.some((q) => q.kind === 'tf')).toBe(false);
    const filled = buildGame([...qcms(10), ...tf], { rng: seeded(9) });
    expect(filled.questions).toHaveLength(15);
    expect(filled.questions.filter((q) => q.kind === 'tf').length).toBeGreaterThanOrEqual(5);
    expect(filled.reserve.every((q) => q.kind !== 'tf')).toBe(true);
  });
  it('QCM dont la réponse est absente des options → ignoré', () => {
    expect(toGameQuestion(card({ answer: 'Absent' }), [], seeded())).toBeNull();
  });
});

describe('jokers', () => {
  const q = toGameQuestion(qcms(1)[0], [], seeded())!;
  it('50/50 : il reste la bonne réponse et une seule autre', () => {
    for (let s = 1; s < 30; s++) {
      const hidden = fiftyFifty(q, seeded(s));
      expect(hidden).toHaveLength(2);
      expect(hidden).not.toContain(q.correct);
    }
  });
  it('50/50 indisponible sur Vrai/Faux', () => {
    const tf = toGameQuestion(card({ type: 'tf', answer: 'Vrai', options: [] }), [], seeded())!;
    expect(fiftyFifty(tf)).toEqual([]);
  });
  it('public : somme 100, options masquées à 0, très fiable au début', () => {
    const hidden = fiftyFifty(q, seeded(4));
    const poll = publicPoll(q, hidden, 0, 15, seeded(8));
    expect(poll.reduce((a, b) => a + b, 0)).toBe(100);
    hidden.forEach((h) => expect(poll[h]).toBe(0));
    expect(poll[q.correct]).toBeGreaterThan(55);
    const p2 = publicPoll(q, [], 3, 15, seeded(8));
    expect(p2.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('public : moins fiable en fin de partie qu’au début (en moyenne)', () => {
    const avg = (lvl: number) => {
      let sum = 0;
      for (let s = 1; s <= 200; s++) sum += publicPoll(q, [], lvl, 15, seeded(s))[q.correct];
      return sum / 200;
    };
    expect(avg(0)).toBeGreaterThan(avg(14) + 20);
  });
  it('changer de question : la plus proche en difficulté, retirée de la réserve', () => {
    const mk = (d: number) => ({ ...q, cardId: `d${d}`, difficulty: d });
    const r = swapQuestion(mk(3), [mk(0), mk(2.8), mk(6)])!;
    expect(r.next.difficulty).toBe(2.8);
    expect(r.reserve.map((x) => x.difficulty)).toEqual([0, 6]);
    expect(swapQuestion(mk(1), [])).toBeNull();
  });
});

describe('lien avec le SRS', () => {
  it('notes', () => {
    expect(gradeForAnswer(false, { synthetic: false }, false)).toBe(0);
    expect(gradeForAnswer(true, { synthetic: false }, false)).toBe(2);
    expect(gradeForAnswer(true, { synthetic: false }, true)).toBe(1);
    expect(gradeForAnswer(true, { synthetic: true }, false)).toBe(1);
  });
});

describe('archivage : cartes actives', () => {
  const s = (id: string, o = {}) => ({ id, deleted: 0 as const, archived: 0 as const, ...o });
  const c = (id: string, o = {}) => ({ id, deleted: 0 as const, archived: 0 as const, ...o });
  it('cours archivé → ses cartes sont exclues', () => {
    const dead = computeDead([], [c('c1', { archived: 1 })], [], false);
    expect(isCardActive({ deleted: 0, courseId: 'c1', subjectId: 's' }, dead)).toBe(false);
    expect(isCardActive({ deleted: 0, courseId: 'c2', subjectId: 's' }, dead)).toBe(true);
  });
  it('matière archivée → cartes de tous ses cours exclues', () => {
    const dead = computeDead([s('s1', { archived: 1 })], [], ['c1', 'c2'], false);
    expect(isCardActive({ deleted: 0, courseId: 'c1', subjectId: 's1' }, dead)).toBe(false);
    expect(isCardActive({ deleted: 0, courseId: 'cX', subjectId: 's1' }, dead)).toBe(false);
  });
  it('includeArchived : cours archivé visible, supprimé jamais', () => {
    const dead = computeDead([s('s2', { deleted: 1 })], [c('c1', { archived: 1 }), c('c3', { deleted: 1 })], [], true);
    expect(isCardActive({ deleted: 0, courseId: 'c1', subjectId: 's' }, dead)).toBe(true);
    expect(isCardActive({ deleted: 0, courseId: 'c3', subjectId: 's' }, dead)).toBe(false);
    expect(isCardActive({ deleted: 0, courseId: 'cZ', subjectId: 's2' }, dead)).toBe(false);
  });
  it('carte supprimée → exclue', () => {
    expect(isCardActive({ deleted: 1, courseId: 'c', subjectId: 's' }, computeDead([], [], [], false))).toBe(false);
  });
});
