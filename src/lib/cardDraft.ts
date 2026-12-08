/** Création / modification manuelle d'une carte : brouillon → validation → NewCard. */
import type { Card, CardType, MatchPair, NewCard } from './types';

export interface CardDraft {
  type: CardType;
  question: string;
  /** QCM : propositions (la bonne est `options[correctIndex]`) */
  options: string[];
  correctIndex: number;
  /** Vrai / Faux */
  tf: 'Vrai' | 'Faux';
  /** question ouverte */
  answer: string;
  pairs: MatchPair[];
  explanation: string;
  critical: boolean;
}

export const emptyDraft = (type: CardType = 'qcm'): CardDraft => ({
  type,
  question: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  tf: 'Vrai',
  answer: '',
  pairs: [
    { left: '', right: '' },
    { left: '', right: '' },
  ],
  explanation: '',
  critical: false,
});

export function draftFromCard(c: Card): CardDraft {
  const d = emptyDraft(c.type);
  d.question = c.question;
  d.explanation = c.explanation;
  d.critical = c.critical;
  if (c.type === 'qcm') {
    d.options = c.options.length ? [...c.options] : d.options;
    d.correctIndex = Math.max(0, c.options.indexOf(c.answer));
  } else if (c.type === 'tf') d.tf = c.answer === 'Faux' ? 'Faux' : 'Vrai';
  else if (c.type === 'open') d.answer = c.answer;
  else if (c.type === 'match') d.pairs = c.pairs.length ? c.pairs.map((p) => ({ ...p })) : d.pairs;
  return d;
}

/** Retourne la carte prête à enregistrer, ou le message d'erreur à afficher. */
export function validateDraft(d: CardDraft): { ok: true; card: NewCard } | { ok: false; error: string } {
  const question = d.question.trim();
  if (!question) return { ok: false, error: 'Écris la question.' };
  const explanation = d.explanation.trim();
  const base = { type: d.type, question, explanation, critical: d.critical };

  if (d.type === 'qcm') {
    const filled = d.options.map((o, i) => ({ text: o.trim(), i })).filter((o) => o.text);
    if (filled.length < 2) return { ok: false, error: 'Un QCM a besoin d’au moins 2 propositions.' };
    if (new Set(filled.map((o) => o.text.toLowerCase())).size !== filled.length)
      return { ok: false, error: 'Deux propositions sont identiques.' };
    const right = filled.find((o) => o.i === d.correctIndex);
    if (!right) return { ok: false, error: 'Indique la bonne proposition (elle ne doit pas être vide).' };
    return { ok: true, card: { ...base, options: filled.map((o) => o.text), answer: right.text } };
  }
  if (d.type === 'tf') return { ok: true, card: { ...base, options: ['Vrai', 'Faux'], answer: d.tf } };
  if (d.type === 'open') {
    if (!d.answer.trim()) return { ok: false, error: 'Écris la réponse attendue.' };
    return { ok: true, card: { ...base, answer: d.answer.trim() } };
  }
  const pairs = d.pairs.map((p) => ({ left: p.left.trim(), right: p.right.trim() })).filter((p) => p.left || p.right);
  if (pairs.length < 2) return { ok: false, error: 'Une association a besoin d’au moins 2 paires.' };
  if (pairs.some((p) => !p.left || !p.right)) return { ok: false, error: 'Complète chaque paire (gauche et droite).' };
  if (new Set(pairs.map((p) => p.right.toLowerCase())).size !== pairs.length)
    return { ok: false, error: 'Deux définitions (colonne droite) sont identiques.' };
  return { ok: true, card: { ...base, pairs, answer: pairs.map((p) => `${p.left} → ${p.right}`).join(' ; ') } };
}
