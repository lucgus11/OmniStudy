import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal, useToast } from './ui';
import { emptyDraft, draftFromCard, validateDraft, type CardDraft } from '@/lib/cardDraft';
import { createCard, updateCardContent } from '@/lib/repo';
import type { Card, CardType } from '@/lib/types';

const TYPES: { value: CardType; label: string }[] = [
  { value: 'qcm', label: 'QCM' },
  { value: 'tf', label: 'Vrai / Faux' },
  { value: 'open', label: 'Ouverte' },
  { value: 'match', label: 'Association' },
];

/** Création (card absent) ou modification d'une carte, dans une fenêtre modale. */
export function CardEditor({
  open,
  onClose,
  courseId,
  card,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  card?: Card | null;
}) {
  const toast = useToast();
  const [d, setD] = useState<CardDraft>(() => emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // (ré)initialise à chaque ouverture
  useEffect(() => {
    if (open) {
      setD(card ? draftFromCard(card) : emptyDraft());
      setError(null);
    }
  }, [open, card]);

  const set = (p: Partial<CardDraft>) => setD((x) => ({ ...x, ...p }));

  const save = async (another: boolean) => {
    const v = validateDraft(d);
    if (!v.ok) return setError(v.error);
    setSaving(true);
    try {
      if (card) await updateCardContent(card.id, v.card);
      else await createCard(courseId, v.card);
      toast(card ? 'Carte modifiée ✓' : 'Carte ajoutée ✓', 'success');
      if (another && !card) {
        setD({ ...emptyDraft(d.type) });
        setError(null);
      } else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Échec de l’enregistrement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={card ? 'Modifier la carte' : 'Nouvelle carte'}>
      <div className="space-y-4">
        {!card && (
          <div role="radiogroup" aria-label="Type de carte" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={d.type === t.value}
                data-active={d.type === t.value}
                className="chip-btn !justify-center"
                onClick={() => set({ type: t.value })}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        <div>
          <label className="label" htmlFor="ce-q">
            Question
          </label>
          <textarea id="ce-q" className="input min-h-[72px]" value={d.question} onChange={(e) => set({ question: e.target.value })} autoFocus />
        </div>

        {d.type === 'qcm' && (
          <fieldset>
            <legend className="label">Propositions — coche la bonne</legend>
            <div className="space-y-2">
              {d.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="ce-correct"
                    aria-label={`Bonne réponse : proposition ${i + 1}`}
                    checked={d.correctIndex === i}
                    onChange={() => set({ correctIndex: i })}
                    className="accent-[rgb(var(--accent))]"
                  />
                  <input
                    className="input"
                    aria-label={`Proposition ${i + 1}`}
                    placeholder={`Proposition ${i + 1}`}
                    value={o}
                    onChange={(e) => set({ options: d.options.map((x, j) => (j === i ? e.target.value : x)) })}
                  />
                  {d.options.length > 2 && (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="Retirer la proposition"
                      onClick={() =>
                        set({
                          options: d.options.filter((_, j) => j !== i),
                          correctIndex: d.correctIndex === i ? 0 : d.correctIndex > i ? d.correctIndex - 1 : d.correctIndex,
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {d.options.length < 6 && (
              <button type="button" className="btn-ghost mt-2 !py-1" onClick={() => set({ options: [...d.options, ''] })}>
                <Plus className="h-3.5 w-3.5" /> Ajouter une proposition
              </button>
            )}
          </fieldset>
        )}

        {d.type === 'tf' && (
          <fieldset>
            <legend className="label">La bonne réponse est</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {(['Vrai', 'Faux'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={d.tf === v}
                  data-active={d.tf === v}
                  className="chip-btn !justify-center"
                  onClick={() => set({ tf: v })}
                >
                  {v}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {d.type === 'open' && (
          <div>
            <label className="label" htmlFor="ce-a">
              Réponse attendue
            </label>
            <textarea id="ce-a" className="input min-h-[64px]" value={d.answer} onChange={(e) => set({ answer: e.target.value })} />
          </div>
        )}

        {d.type === 'match' && (
          <fieldset>
            <legend className="label">Paires (notion → définition)</legend>
            <div className="space-y-2">
              {d.pairs.map((p, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    className="input"
                    aria-label={`Notion ${i + 1}`}
                    placeholder="Notion"
                    value={p.left}
                    onChange={(e) => set({ pairs: d.pairs.map((x, j) => (j === i ? { ...x, left: e.target.value } : x)) })}
                  />
                  <input
                    className="input"
                    aria-label={`Définition ${i + 1}`}
                    placeholder="Définition"
                    value={p.right}
                    onChange={(e) => set({ pairs: d.pairs.map((x, j) => (j === i ? { ...x, right: e.target.value } : x)) })}
                  />
                  {d.pairs.length > 2 && (
                    <button type="button" className="btn-icon" aria-label="Retirer la paire" onClick={() => set({ pairs: d.pairs.filter((_, j) => j !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {d.pairs.length < 6 && (
              <button type="button" className="btn-ghost mt-2 !py-1" onClick={() => set({ pairs: [...d.pairs, { left: '', right: '' }] })}>
                <Plus className="h-3.5 w-3.5" /> Ajouter une paire
              </button>
            )}
          </fieldset>
        )}

        <div>
          <label className="label" htmlFor="ce-e">
            À retenir <span className="font-normal text-muted">(facultatif)</span>
          </label>
          <textarea id="ce-e" className="input min-h-[56px]" value={d.explanation} onChange={(e) => set({ explanation: e.target.value })} />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={d.critical} onChange={(e) => set({ critical: e.target.checked })} className="accent-[rgb(var(--accent))]" />
          Point critique (priorité en Urgence J-1)
        </label>

        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuler
          </button>
          {!card && (
            <button type="button" className="btn-secondary" disabled={saving} onClick={() => void save(true)}>
              Enregistrer et ajouter une autre
            </button>
          )}
          <button type="button" className="btn-primary" disabled={saving} onClick={() => void save(false)}>
            Enregistrer
          </button>
        </div>
      </div>
    </Modal>
  );
}
