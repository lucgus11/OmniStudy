import { describe, expect, it } from 'vitest';
import { BOSS_HP, MAX_HP, applyAnswer, buildDungeon, currentQuestion, drinkPotion, initState, inBoss, monsterFor, stars, consumeScroll } from './dungeon';
import type { Card } from './types';

let seed = 7;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const cards = (n: number): Card[] =>
  Array.from({ length: n }, (_, i) => ({
    id: 'c' + i, courseId: 'a', subjectId: 's', type: 'qcm', question: 'Q' + i, options: ['A' + i, 'B' + i, 'C' + i, 'D' + i], pairs: [], answer: 'A' + i, explanation: '',
    critical: false, origin: 'ai', ease: 2.5, intervalDays: 0, dueAt: 0, reps: 0, lapses: i % 4, mastery: 0, lastReviewedAt: null, createdAt: 0, updatedAt: 0, dirty: 0, deleted: 0,
  }) as Card);

describe('donjon', () => {
  it('refuse un cours trop petit', () => expect(buildDungeon(cards(4), rng)).toBeNull());
  it('5 questions : 2 salles + boss de 3', () => {
    const d = buildDungeon(cards(5), rng)!;
    expect(d.rooms).toHaveLength(2);
    expect(d.boss).toHaveLength(3);
  });
  it('beaucoup de cartes : 7 salles + boss, boss = les plus difficiles', () => {
    const d = buildDungeon(cards(40), rng)!;
    expect(d.rooms).toHaveLength(7);
    expect(d.boss).toHaveLength(BOSS_HP);
    const maxRoom = Math.max(...d.rooms.map((q) => q.difficulty));
    expect(Math.min(...d.boss.map((q) => q.difficulty))).toBeGreaterThanOrEqual(maxRoom - 1e-9);
  });
  it('monstres du plus faible au plus fort', () => {
    expect(monsterFor(0, 7).name).toBe('Rat de cave');
    expect(monsterFor(6, 7).name).toBe('Golem de pierre');
  });

  it('bonne réponse : or, salle suivante, série et coup critique', () => {
    const d = buildDungeon(cards(40), rng)!;
    let s = initState(d);
    for (let i = 0; i < 3; i++) s = applyAnswer(s, d, true, () => 0.99).state;
    expect(s.room).toBe(3);
    expect(s.kills).toBe(3);
    expect(s.bestStreak).toBe(3);
    expect(s.gold).toBe(10 + 15 + 20 + 10); // salles 0,1,2 + critique à la 3e
  });
  it('mauvaise réponse : −1 PV, le monstre fuit, série remise à zéro', () => {
    const d = buildDungeon(cards(40), rng)!;
    const { state, event } = applyAnswer(initState(d), d, false);
    expect(state.hp).toBe(MAX_HP - 1);
    expect(state.room).toBe(1);
    expect(event.type).toBe('wound');
  });
  it('le bouclier absorbe une blessure', () => {
    const d = buildDungeon(cards(40), rng)!;
    const s0 = { ...initState(d), shields: 1 };
    const { state, event } = applyAnswer(s0, d, false);
    expect(state.hp).toBe(MAX_HP);
    expect(state.shields).toBe(0);
    expect(event).toEqual({ type: 'wound', blocked: true });
  });
  it('mort à 0 PV', () => {
    const d = buildDungeon(cards(40), rng)!;
    let s = { ...initState(d), hp: 1 };
    const r = applyAnswer(s, d, false);
    expect(r.state.status).toBe('dead');
    expect(r.event.type).toBe('death');
    expect(currentQuestion(r.state, d)).toBeUndefined();
    expect(() => applyAnswer(r.state, d, true)).toThrow();
    s = r.state;
    expect(stars(s)).toBe(0);
  });
  it('boss : 3 coups pour gagner, une erreur remet la question en fin de file', () => {
    const d = buildDungeon(cards(5), rng)!;
    let s = initState(d);
    s = applyAnswer(s, d, true, () => 0.99).state;
    s = applyAnswer(s, d, true, () => 0.99).state;
    expect(inBoss(s, d)).toBe(true);
    const first = currentQuestion(s, d)!;
    s = applyAnswer(s, d, false).state;
    expect(s.hp).toBe(MAX_HP - 1);
    expect(s.bossQueue[s.bossQueue.length - 1]).toBe(first);
    expect(s.bossHits).toBe(0);
    let last;
    for (let i = 0; i < 3; i++) last = applyAnswer(s, d, true, () => 0.99), (s = last.state);
    expect(s.status).toBe('won');
    expect(last!.event.type).toBe('victory');
    expect(stars(s)).toBe(3); // 4 PV restants
  });
  it('potion : +1 PV plafonné ; parchemin consommé', () => {
    const d = buildDungeon(cards(40), rng)!;
    const s = { ...initState(d), hp: 3, potions: 2, scrolls: 1 };
    expect(drinkPotion(s).hp).toBe(4);
    expect(drinkPotion({ ...s, hp: MAX_HP }).potions).toBe(2);
    expect(consumeScroll(s).scrolls).toBe(0);
    expect(consumeScroll({ ...s, scrolls: 0 }).scrolls).toBe(0);
  });
});
