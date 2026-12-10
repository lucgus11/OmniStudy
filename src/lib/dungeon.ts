/**
 * Jeu « Donjon » — logique pure (sans React ni base de données), donc testable.
 *
 * Tu descends dans un donjon avec 5 points de vie. Chaque salle abrite un monstre :
 * une bonne réponse le terrasse (or + butin éventuel), une erreur te blesse et le monstre
 * s'enfuit. La dernière salle est celle du boss : il faut lui infliger 3 coups, c'est-à-dire
 * 3 bonnes réponses ; chaque erreur te coûte un point de vie et la question revient.
 * Butin : potion (+1 PV), bouclier (annule la prochaine blessure), parchemin (50/50).
 */
import { buildGame, type GameQuestion, type Rng } from './game';
import type { Card } from './types';

export const MAX_HP = 5;
export const BOSS_HP = 3;
export const MIN_DUNGEON_QUESTIONS = 5;
export const MAX_ROOMS = 10; // salles de monstres + boss (3 questions) = 10 questions au plus

export interface Monster {
  emoji: string;
  name: string;
}

/** Du plus faible au plus redoutable : choisi selon la position de la salle. */
const BESTIARY: Monster[] = [
  { emoji: '🐀', name: 'Rat de cave' },
  { emoji: '🦇', name: 'Chauve-souris' },
  { emoji: '🐍', name: 'Serpent' },
  { emoji: '👺', name: 'Gobelin' },
  { emoji: '🧟', name: 'Zombie' },
  { emoji: '🕷️', name: 'Araignée géante' },
  { emoji: '🧙', name: 'Sorcier noir' },
  { emoji: '🗿', name: 'Golem de pierre' },
];
export const BOSS: Monster = { emoji: '🐉', name: 'Dragon ancien' };

export function monsterFor(index: number, total: number): Monster {
  if (total <= 1) return BESTIARY[0];
  const i = Math.round((index * (BESTIARY.length - 1)) / (total - 1));
  return BESTIARY[Math.min(BESTIARY.length - 1, Math.max(0, i))];
}

export interface Dungeon {
  /** une question par salle de monstre, par difficulté croissante */
  rooms: GameQuestion[];
  /** questions du boss (les plus difficiles) */
  boss: GameQuestion[];
}

/** Null si le cours ne contient pas assez de questions. */
export function buildDungeon(cards: Card[], rng: Rng = Math.random): Dungeon | null {
  const g = buildGame(cards, { rounds: MAX_ROOMS, rng });
  if (g.questions.length < MIN_DUNGEON_QUESTIONS) return null;
  const bossCount = Math.min(BOSS_HP, g.questions.length - 2);
  return { rooms: g.questions.slice(0, g.questions.length - bossCount), boss: g.questions.slice(g.questions.length - bossCount) };
}

export type Loot = { kind: 'potion' } | { kind: 'shield' } | { kind: 'scroll' } | null;

export interface DState {
  hp: number;
  gold: number;
  streak: number;
  bestStreak: number;
  potions: number;
  shields: number;
  scrolls: number;
  /** salle courante (0-based) ; === rooms.length ⇒ combat du boss */
  room: number;
  kills: number;
  bossHits: number;
  /** file d'attente du boss (une question ratée revient à la fin) */
  bossQueue: GameQuestion[];
  status: 'playing' | 'won' | 'dead';
}

export function initState(d: Dungeon): DState {
  return {
    hp: MAX_HP,
    gold: 0,
    streak: 0,
    bestStreak: 0,
    potions: 0,
    shields: 0,
    scrolls: 0,
    room: 0,
    kills: 0,
    bossHits: 0,
    bossQueue: [...d.boss],
    status: 'playing',
  };
}

export const inBoss = (s: DState, d: Dungeon): boolean => s.room >= d.rooms.length;

/** Question affichée en ce moment. */
export function currentQuestion(s: DState, d: Dungeon): GameQuestion | undefined {
  if (s.status !== 'playing') return undefined;
  return inBoss(s, d) ? s.bossQueue[0] : d.rooms[s.room];
}

export type DEvent =
  | { type: 'kill'; gold: number; loot: Loot; critical: boolean }
  | { type: 'hit'; gold: number } // coup porté au boss
  | { type: 'wound'; blocked: boolean } // erreur : blessure ou bloquée par le bouclier
  | { type: 'victory'; gold: number }
  | { type: 'death' };

export function rollLoot(rng: Rng, hp: number): Loot {
  const r = rng();
  if (r < 0.14 + (hp < MAX_HP ? 0.06 : 0)) return { kind: 'potion' };
  if (r < 0.28 + (hp < MAX_HP ? 0.06 : 0)) return { kind: 'shield' };
  if (r < 0.4 + (hp < MAX_HP ? 0.06 : 0)) return { kind: 'scroll' };
  return null;
}

/** Applique la réponse validée (juste ou fausse) et renvoie le nouvel état + ce qui s'est passé. */
export function applyAnswer(s: DState, d: Dungeon, correct: boolean, rng: Rng = Math.random): { state: DState; event: DEvent } {
  if (s.status !== 'playing') throw new Error('Partie terminée');
  const boss = inBoss(s, d);

  if (!correct) {
    const blocked = s.shields > 0;
    const next: DState = { ...s, streak: 0 };
    if (blocked) next.shields -= 1;
    else next.hp = Math.max(0, s.hp - 1);
    if (boss) next.bossQueue = [...s.bossQueue.slice(1), s.bossQueue[0]]; // la question reviendra
    else next.room = s.room + 1; // le monstre s'enfuit
    if (next.hp <= 0) return { state: { ...next, status: 'dead' }, event: { type: 'death' } };
    return { state: next, event: { type: 'wound', blocked } };
  }

  const streak = s.streak + 1;
  const critical = streak >= 3 && streak % 3 === 0;
  const best = Math.max(s.bestStreak, streak);

  if (boss) {
    const hits = s.bossHits + 1;
    const gold = 25 + (critical ? 10 : 0);
    const next: DState = { ...s, streak, bestStreak: best, bossHits: hits, gold: s.gold + gold, bossQueue: s.bossQueue.slice(1) };
    if (hits >= Math.min(BOSS_HP, d.boss.length)) {
      const bonus = 50 + s.hp * 10;
      return { state: { ...next, gold: next.gold + bonus, status: 'won' }, event: { type: 'victory', gold: bonus } };
    }
    return { state: next, event: { type: 'hit', gold } };
  }

  const gold = 10 + s.room * 5 + (critical ? 10 : 0);
  const loot = rollLoot(rng, s.hp);
  const next: DState = {
    ...s,
    streak,
    bestStreak: best,
    gold: s.gold + gold,
    kills: s.kills + 1,
    room: s.room + 1,
  };
  if (loot?.kind === 'potion') next.potions += 1;
  if (loot?.kind === 'shield') next.shields += 1;
  if (loot?.kind === 'scroll') next.scrolls += 1;
  return { state: next, event: { type: 'kill', gold, loot, critical } };
}

/** Boire une potion : +1 PV (jamais au-delà du maximum). */
export function drinkPotion(s: DState): DState {
  if (s.potions <= 0 || s.hp >= MAX_HP || s.status !== 'playing') return s;
  return { ...s, potions: s.potions - 1, hp: s.hp + 1 };
}

export function consumeScroll(s: DState): DState {
  return s.scrolls > 0 ? { ...s, scrolls: s.scrolls - 1 } : s;
}

/** 1 à 3 étoiles selon les points de vie restants (0 si mort). */
export function stars(s: DState): number {
  if (s.status !== 'won') return 0;
  return s.hp >= 4 ? 3 : s.hp >= 2 ? 2 : 1;
}
