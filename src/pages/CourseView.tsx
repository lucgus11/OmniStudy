import { Archive, ArchiveRestore, ArrowLeft, EyeOff, Flag, Gamepad2, Headphones, Pencil, Plus, RefreshCw, Sparkles, Swords, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CardEditor } from '@/components/CardEditor';
import { RichText } from '@/components/RichText';
import { EmptyState, Loading, PageHeader, Segmented, Spinner, useToast } from '@/components/ui';
import { generateForCourse, generateMoreForCourse } from '@/lib/generate';
import { useCards, useCourse, useOnline } from '@/lib/hooks';
import { deleteCard, deleteCourse, setCardFlag, setCourseArchived, updateCourse } from '@/lib/repo';
import type { Card } from '@/lib/types';
import { useStore } from '@/lib/store';
import { authStore, supabaseEnabled } from '@/lib/supabase';
import { stripMarkers } from '@/lib/text';

type Tab = 'summary' | 'quiz' | 'source';

const TYPE_LABEL = { qcm: 'QCM', tf: 'V/F', open: 'Ouverte', match: 'Association' } as const;

export default function CourseView() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const course = useCourse(id);
  const cards = useCards({ courseId: id, includeArchived: true });
  const online = useOnline();
  const auth = useStore(authStore);
  const [sp] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (['summary', 'quiz', 'source'].includes(sp.get('tab') ?? '') ? (sp.get('tab') as Tab) : 'summary'));
  const [editor, setEditor] = useState<{ open: boolean; card: Card | null }>({ open: false, card: null });
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [title, setTitle] = useState('');

  if (course === undefined || !cards) return <Loading />;
  if (course === null) {
    return (
      <EmptyState title="Cours introuvable">
        <Link to="/subjects" className="btn-secondary">
          Retour
        </Link>
      </EmptyState>
    );
  }

  const flaggedCount = cards.filter((c) => c.flagged).length;
  const shown = onlyFlagged ? cards.filter((c) => c.flagged) : cards;
  const canAi = supabaseEnabled && !!auth.userId && online;
  const hasAi = course.aiStatus === 'done';

  const generate = async () => {
    if (hasAi && !confirm('Régénérer la synthèse et le quiz ? Ta progression sur les questions conservées est gardée.')) return;
    setProgress('Analyse IA…');
    try {
      const r = await generateForCourse(course.id, (p) => setProgress(`Analyse IA — partie ${p.part}/${p.parts}…`));
      toast(`${r.cards} question${r.cards > 1 ? 's' : ''} prête${r.cards > 1 ? 's' : ''} ✓${r.truncated ? ' (cours tronqué : trop long)' : ''}`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Échec de la génération', 'error');
    } finally {
      setProgress(null);
    }
  };

  const generateMore = async () => {
    setProgress('Nouvelles questions…');
    try {
      const r = await generateMoreForCourse(course.id, (p) => setProgress(`Nouvelles questions — partie ${p.part}/${p.parts}…`));
      toast(
        r.added > 0
          ? `${r.added} nouvelle${r.added > 1 ? 's' : ''} question${r.added > 1 ? 's' : ''} ajoutée${r.added > 1 ? 's' : ''} ✓`
          : 'Aucune nouvelle question : le cours semble déjà bien couvert.',
        r.added > 0 ? 'success' : 'info',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Échec de la génération', 'error');
    } finally {
      setProgress(null);
    }
  };

  const toggleArchive = async () => {
    const next = !course.archived;
    await setCourseArchived(course.id, next);
    toast(next ? 'Cours archivé : ses cartes sont exclues des révisions.' : 'Cours restauré.', 'success');
    if (next) nav(`/subject/${course.subjectId}`);
  };

  const remove = async () => {
    if (!confirm(`Supprimer « ${course.title} » et ses cartes ?`)) return;
    await deleteCourse(course.id);
    nav(`/subject/${course.subjectId}`, { replace: true });
  };

  const startEdit = () => {
    setDraft(course.content);
    setTitle(course.title);
    setEditing(true);
  };
  const saveEdit = async () => {
    await updateCourse(course.id, { content: draft, title: title.trim() || course.title });
    setEditing(false);
    toast('Cours mis à jour. Relance l’IA pour actualiser la synthèse.', 'success');
  };

  return (
    <>
      <PageHeader
        back={
          <Link to={`/subject/${course.subjectId}`} className="btn-ghost -ml-3 !px-3 !py-1">
            <ArrowLeft className="h-4 w-4" /> Matière
          </Link>
        }
        title={course.title}
        subtitle={`${course.source.toUpperCase()} · ${course.content.length.toLocaleString('fr-FR')} caractères · ${cards.length} carte${cards.length > 1 ? 's' : ''}`}
        actions={
          <>
            <Link to={`/recall/${course.id}`} className="btn-secondary">
              <EyeOff className="h-4 w-4" /> Blur-Recall
            </Link>
            <Link to={`/game?course=${course.id}`} className="btn-secondary">
              <Gamepad2 className="h-4 w-4" /> Jouer
            </Link>
            <Link to={`/dungeon?course=${course.id}`} className="btn-secondary">
              <Swords className="h-4 w-4" /> Donjon
            </Link>
            <Link to={`/audio?course=${course.id}&kind=podcast`} className="btn-secondary">
              <Headphones className="h-4 w-4" /> Écouter
            </Link>
            <button
              className="btn-icon"
              aria-label={course.archived ? 'Restaurer le cours' : 'Archiver le cours'}
              title={course.archived ? 'Restaurer' : 'Archiver'}
              onClick={() => void toggleArchive()}
            >
              {course.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
            </button>
            <button className="btn-icon hover:!text-bad" aria-label="Supprimer" onClick={() => void remove()}>
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        }
      />

      {course.archived ? (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warn/30 bg-warn/5 px-4 py-3 text-sm">
          <Archive className="h-4 w-4 shrink-0 text-warn" />
          <span className="min-w-0 flex-1">
            Ce cours est archivé : ses cartes sont exclues des révisions, de l’accueil et des statistiques.
          </span>
          <button className="btn-secondary" onClick={() => void toggleArchive()}>
            <ArchiveRestore className="h-4 w-4" /> Restaurer
          </button>
        </div>
      ) : null}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={!canAi || !!progress} onClick={() => void generate()}>
          {progress ? <Spinner /> : hasAi ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
          {progress ?? (hasAi ? 'Régénérer avec l’IA' : 'Analyser avec l’IA')}
        </button>
        {hasAi && (
          <button className="btn-secondary" disabled={!canAi || !!progress} onClick={() => void generateMore()}>
            <Plus className="h-4 w-4" /> Plus de questions
          </button>
        )}
        {!canAi && (
          <span className="text-xs text-muted">
            {!supabaseEnabled ? 'IA : configure Supabase + Vercel.' : !auth.userId ? 'IA : connecte-toi.' : 'IA : indisponible hors-ligne.'}
          </span>
        )}
        {course.aiStatus === 'error' && <span className="text-xs text-bad">La dernière analyse a échoué.</span>}
      </div>

      <div className="mb-5">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'summary', label: 'Synthèse' },
            { value: 'quiz', label: `Quiz (${cards.length})` },
            { value: 'source', label: 'Cours' },
          ]}
        />
      </div>

      {tab === 'summary' &&
        (course.summary ? (
          <div className="space-y-6">
            <div className="card-pad">
              <RichText text={stripMarkers(course.summary)} />
            </div>
            {course.keywords.length > 0 && (
              <section>
                <h3 className="section-title">Glossaire</h3>
                <dl className="card divide-y divide-line">
                  {course.keywords.map((k) => (
                    <div key={k.term} className="px-4 py-3">
                      <dt className="text-sm font-medium">{k.term}</dt>
                      <dd className="mt-0.5 text-sm text-muted">{k.definition}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        ) : (
          <EmptyState icon={<Sparkles className="h-6 w-6" />} title="Pas encore de synthèse" text="Lance l'analyse IA pour générer la fiche, le Blur-Recall, le quiz et le script audio." />
        ))}

      {tab === 'quiz' && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={() => setEditor({ open: true, card: null })}>
              <Plus className="h-4 w-4" /> Ajouter une carte
            </button>
            {flaggedCount > 0 && (
              <button className="chip-btn" data-active={onlyFlagged} aria-pressed={onlyFlagged} onClick={() => setOnlyFlagged((v) => !v)}>
                <Flag className="h-3.5 w-3.5" /> À corriger ({flaggedCount})
              </button>
            )}
          </div>
          {shown.length ? (
            <ul className="card divide-y divide-line">
              {shown.map((c) => (
                <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="chip mt-0.5 shrink-0">{TYPE_LABEL[c.type]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{c.question}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {c.type === 'match' ? `${c.pairs.length} paires` : c.answer}
                      {c.critical ? ' · ⚠ critique' : ''}
                      {c.origin === 'manual' ? ' · ✎ perso' : ''}
                    </p>
                  </div>
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${c.mastery === 2 ? 'bg-ok' : c.mastery === 1 ? 'bg-warn' : 'bg-line'}`}
                    title={['À revoir / nouvelle', 'Moyen', 'Acquis'][c.mastery]}
                  />
                  <button
                    className={`btn-icon !h-7 !w-7 ${c.flagged ? '!text-warn' : ''}`}
                    aria-label={c.flagged ? 'Retirer le signalement' : 'Signaler à corriger'}
                    aria-pressed={!!c.flagged}
                    title={c.flagged ? 'À corriger — cliquer pour retirer' : 'Signaler à corriger'}
                    onClick={() => void setCardFlag(c.id, !c.flagged)}
                  >
                    <Flag className="h-3.5 w-3.5" fill={c.flagged ? 'currentColor' : 'none'} />
                  </button>
                  <button className="btn-icon !h-7 !w-7" aria-label="Modifier la carte" onClick={() => setEditor({ open: true, card: c })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button className="btn-icon !h-7 !w-7" aria-label="Supprimer la carte" onClick={() => void deleteCard(c.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={onlyFlagged ? 'Aucune carte à corriger' : 'Aucune question'} text="Génère le quiz avec l'IA, ou ajoute tes propres cartes." />
          )}
          <CardEditor open={editor.open} card={editor.card} courseId={course.id} onClose={() => setEditor({ open: false, card: null })} />
        </>
      )}

      {tab === 'source' &&
        (editing ? (
          <div className="space-y-3">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Titre" />
            <textarea className="input min-h-[360px] font-mono text-[13px] leading-relaxed" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setEditing(false)}>
                Annuler
              </button>
              <button className="btn-primary" onClick={() => void saveEdit()}>
                Enregistrer
              </button>
            </div>
          </div>
        ) : (
          <div className="card-pad">
            <div className="mb-3 flex justify-end">
              <button className="btn-ghost !py-1" onClick={startEdit}>
                <Pencil className="h-3.5 w-3.5" /> Modifier
              </button>
            </div>
            <p className="whitespace-pre-wrap text-[14px] leading-7 text-muted">{course.content}</p>
          </div>
        ))}
    </>
  );
}
