/**
 * Jeu « Millionnaire » — logique pure (sans React ni base de données), donc testable.
 *
 * Principe : une échelle de questions de plus en plus difficiles, trois jokers
 * (50/50, Public, Changer de question), deux paliers garantis et la possibilité de
 * se retirer. Les questions viennent des cartes du cours : les QCM tels quels, les
 * questions ouvertes et les associations sont transformées en QCM avec, comme
 * mauvaises réponses, de vraies réponses d'autres cartes du cours.
 */
import { normalizeAnswer } from './text';
import type { Card, CardType, Grade } from './types';

export type Rng = () => number;

export interface GameQuestion {
  cardId: string;
  kind: CardType;
  question: string;
  options: string[];
  correct: number;
  explanation: string;
  difficulty: number;
  /** true si la question a été reformulée en QCM à partir d'une carte non-QCM */
  synthetic: boolean;
}

export interface GameSetup {
  questions: GameQuestion[];
  reserve: GameQuestion[];
  ladder: number[];
  /** nombre de bonnes réponses à partir duquel le gain est garanti (1-based) */
  checkpoints: number[];
}

export const FULL_LADDER = [
  200, 300, 500, 800, 1500, 3000, 6000, 12000, 24000, 48000, 72000, 100000, 150000, 300000, 1000000,
];
export const MIN_QUESTIONS = 5;

// ── Échelle et paliers ──────────────────────────────────────────────────────
export function ladderFor(n: number): number[] {
  const top = FULL_LADDER.length - 1;
  if (n >= FULL_LADDER.length) return [...FULL_LADDER];
  if (n <= 1) return [FULL_LADDER[top]];
  return Array.from({ length: n }, (_, i) => FULL_LADDER[Math.round((i * top) / (n - 1))]);
}

export function checkpointsFor(n: number): number[] {
  if (n < MIN_QUESTIONS) return [];
  return [Math.floor(n / 3), Math.floor((2 * n) / 3)];
}

/** Gain si on se retire après `correctCount` bonnes réponses. */
export function winnings(correctCount: number, ladder: number[]): number {
  return correctCount > 0 ? ladder[Math.min(correctCount, ladder.length) - 1] : 0;
}

/** Gain garanti si on se trompe après `correctCount` bonnes réponses (dernier palier atteint). */
export function securedAmount(correctCount: number, ladder: number[], checkpoints: number[]): number {
  const reached = checkpoints.filter((c) => c <= correctCount).sort((a, b) => b - a)[0];
  return reached ? ladder[reached - 1] : 0;
}

export const formatMoney = (n: number): string => `${n.toLocaleString('fr-FR')} €`;

// ── Aléatoire ───────────────────────────────────────────────────────────────
function shuffleRng<T>(arr: readonly T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Génération des questions ────────────────────────────────────────────────
const TYPE_WEIGHT: Record<CardType, number> = { tf: 0, qcm: 1, open: 2, match: 2 };

/** Plus la valeur est haute, plus la question est difficile (oublis, faible maîtrise, point critique). */
export function difficultyOf(c: Card): number {
  return c.lapses * 1.5 + (2 - c.mastery) + (c.critical ? 0.5 : 0) + TYPE_WEIGHT[c.type] * 0.5;
}

/** Réponses « plausibles » du cours, utilisées comme mauvaises réponses des QCM générés. */
function answerBank(cards: Card[]): string[] {
  const bank: string[] = [];
  for (const c of cards) {
    if (c.type === 'qcm' || c.type === 'open') bank.push(c.answer);
    if (c.type === 'match') for (const p of c.pairs) bank.push(p.right);
  }
  return bank.map((b) => b.trim()).filter(Boolean);
}

/** 3 mauvaises réponses de longueur proche (pour qu'on ne devine pas à la taille du texte). */
function pickDistractors(answer: string, bank: string[], rng: Rng, k = 3): string[] | null {
  const seen = new Set([normalizeAnswer(answer)]);
  const candidates: string[] = [];
  for (const b of bank) {
    const n = normalizeAnswer(b);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    candidates.push(b);
  }
  if (candidates.length < k) return null;
  candidates.sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length));
  return shuffleRng(candidates.slice(0, Math.max(k, 8)), rng).slice(0, k);
}

/** Transforme une carte en question de jeu (null si impossible). */
export function toGameQuestion(card: Card, bank: string[], rng: Rng = Math.random): GameQuestion | null {
  const base = { cardId: card.id, kind: card.type, explanation: card.explanation, difficulty: difficultyOf(card) };

  switch (card.type) {
    case 'qcm': {
      const correct = card.options.indexOf(card.answer);
      if (correct < 0 || card.options.length < 3) return null;
      return { ...base, question: card.question, options: [...card.options], correct, synthetic: false };
    }
    case 'tf':
      return {
        ...base,
        question: `Vrai ou faux : ${card.question}`,
        options: ['Vrai', 'Faux'],
        correct: card.answer === 'Vrai' ? 0 : 1,
        synthetic: true,
      };
    case 'open': {
      const d = pickDistractors(card.answer, bank, rng);
      if (!d) return null;
      const options = shuffleRng([card.answer, ...d], rng);
      return { ...base, question: card.question, options, correct: options.indexOf(card.answer), synthetic: true };
    }
    case 'match': {
      if (!card.pairs.length) return null;
      const pair = card.pairs[Math.floor(rng() * card.pairs.length)];
      const d = pickDistractors(pair.right, bank, rng);
      if (!d) return null;
      const options = shuffleRng([pair.right, ...d], rng);
      return {
        ...base,
        question: `Quelle est la définition de « ${pair.left} » ?`,
        options,
        correct: options.indexOf(pair.right),
        synthetic: true,
      };
    }
    default:
      return null;
  }
}

/**
 * Tire jusqu'à `rounds` questions réparties par difficulté croissante : la liste est triée,
 * découpée en autant de tranches que de niveaux, et une question est tirée dans chaque tranche.
 * Les questions restantes servent de réserve pour le joker « Changer de question ».
 * Si moins de MIN_QUESTIONS questions sont possibles, `questions` est vide.
 */
export function buildGame(cards: Card[], opts: { rounds?: number; rng?: Rng } = {}): GameSetup {
  const rng = opts.rng ?? Math.random;
  const rounds = opts.rounds ?? FULL_LADDER.length;
  const bank = answerBank(cards);

  const main: GameQuestion[] = [];
  const tfs: GameQuestion[] = [];
  for (const c of cards) {
    const q = toGameQuestion(c, bank, rng);
    if (!q) continue;
    (c.type === 'tf' ? tfs : main).push(q);
  }
  // Les Vrai/Faux ne servent qu'à compléter (le joker 50/50 n'y a pas de sens).
  if (main.length < rounds) main.push(...tfs);
  else tfs.length = 0;

  const n = Math.min(rounds, main.length);
  if (n < MIN_QUESTIONS) return { questions: [], reserve: [], ladder: [], checkpoints: [] };

  const sorted = main
    .map((q) => ({ q, key: q.difficulty + rng() * 0.9 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.q);

  const questions: GameQuestion[] = [];
  const used = new Set<GameQuestion>();
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i * sorted.length) / n);
    const to = Math.max(from + 1, Math.floor(((i + 1) * sorted.length) / n));
    const pick = sorted[from + Math.floor(rng() * (to - from))];
    questions.push(pick);
    used.add(pick);
  }
  questions.sort((a, b) => a.difficulty - b.difficulty);
  const reserve = sorted.filter((q) => !used.has(q) && q.kind !== 'tf');

  return { questions, reserve, ladder: ladderFor(n), checkpoints: checkpointsFor(n) };
}

// ── Jokers ──────────────────────────────────────────────────────────────────
/** 50/50 : indices des mauvaises réponses à masquer (il en reste deux au total). Vide si ≤ 2 options. */
export function fiftyFifty(q: GameQuestion, rng: Rng = Math.random): number[] {
  if (q.options.length <= 2) return [];
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correct);
  return shuffleRng(wrong, rng).slice(0, q.options.length - 2);
}

/**
 * Joker Public : pourcentages (somme = 100) simulés. Le public est très fiable sur les
 * premières questions puis de moins en moins ; il peut même se tromper vers la fin.
 */
export function publicPoll(
  q: GameQuestion,
  hidden: number[],
  level: number,
  total: number,
  rng: Rng = Math.random,
): number[] {
  const visible = q.options.map((_, i) => i).filter((i) => !hidden.includes(i));
  const progress = total > 1 ? level / (total - 1) : 0;
  const strength = Math.min(0.95, Math.max(0.2, 0.88 - 0.5 * progress + (rng() - 0.5) * 0.2));

  const weights = new Map<number, number>();
  const wrong = visible.filter((i) => i !== q.correct);
  const raw = wrong.map(() => 0.2 + rng());
  const rawSum = raw.reduce((a, b) => a + b, 0) || 1;
  wrong.forEach((i, k) => weights.set(i, ((1 - strength) * raw[k]) / rawSum));
  weights.set(q.correct, strength);

  // arrondi à 100 % (méthode du plus fort reste)
  const exact = q.options.map((_, i) => (weights.get(i) ?? 0) * 100);
  const floors = exact.map(Math.floor);
  let rest = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (rest <= 0) break;
    if (weights.has(i)) {
      floors[i] += 1;
      rest -= 1;
    }
  }
  return floors;
}

/** Joker « Changer de question » : prend dans la réserve la question de difficulté la plus proche. */
export function swapQuestion(
  current: GameQuestion,
  reserve: GameQuestion[],
): { next: GameQuestion; reserve: GameQuestion[] } | null {
  if (!reserve.length) return null;
  let best = 0;
  for (let i = 1; i < reserve.length; i++) {
    if (Math.abs(reserve[i].difficulty - current.difficulty) < Math.abs(reserve[best].difficulty - current.difficulty)) {
      best = i;
    }
  }
  return { next: reserve[best], reserve: reserve.filter((_, i) => i !== best) };
}

// ── Lien avec la répétition espacée ─────────────────────────────────────────
/**
 * Note SRS d'une réponse : erreur → À revoir ; bonne réponse « franche » à un vrai QCM → Acquis ;
 * sinon (question reformulée, Vrai/Faux, ou aide d'un joker) → Moyen.
 */
export function gradeForAnswer(correct: boolean, q: Pick<GameQuestion, 'synthetic'>, helped: boolean): Grade {
  if (!correct) return 0;
  return q.synthetic || helped ? 1 : 2;
}
