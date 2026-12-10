import { AudioLines, Brain, EyeOff, Flame, Gamepad2, Layers, Play, Swords, Zap, Timer, Infinity as InfinityIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from './ui';
import { loadCourses } from '@/lib/active';
import { daysUntil } from '@/lib/date';
import { CoursePicker } from './CoursePicker';
import { useCards, useCourses, useSubjects } from '@/lib/hooks';
import { writeScope } from '@/lib/scope';
import { PACE_CONFIG, buildQueue } from '@/lib/srs';
import type { Pace, SessionMode } from '@/lib/types';

const PACES: { value: Pace; icon: typeof Zap; sub: string }[] = [
  { value: 'express', icon: Zap, sub: '2 min' },
  { value: 'focus', icon: Timer, sub: '10 min' },
  { value: 'free', icon: InfinityIcon, sub: 'à ton rythme' },
  { value: 'urgent', icon: Flame, sub: 'J-1' },
];

type Format = SessionMode | 'dungeon';
const FORMATS: { value: Format; label: string; icon: typeof Layers; hint: string }[] = [
  { value: 'cards', label: 'Cartes & quiz', icon: Layers, hint: 'Répétition espacée' },
  { value: 'blur', label: 'Blur-Recall', icon: EyeOff, hint: 'Rappel flou' },
  { value: 'podcast', label: 'Podcast', icon: AudioLines, hint: 'Écoute continue' },
  { value: 'voice', label: 'Interro vocale', icon: Brain, hint: 'Questions à voix haute' },
  { value: 'game', label: 'Millionnaire', icon: Gamepad2, hint: 'Jeu : échelle de gains' },
  { value: 'dungeon', label: 'Donjon', icon: Swords, hint: 'Jeu : monstres, butin, boss' },
];

/** Sélecteur rapide : durée / contexte + format → démarre une session en un clic. */
export function QuickStart({ compact = false, defaultSubjectId = null }: { compact?: boolean; defaultSubjectId?: string | null }) {
  const nav = useNavigate();
  const toast = useToast();
  const subjects = useSubjects();
  const cards = useCards();
  const allCourses = useCourses();

  // Examen dans ≤ 1 jour → on propose directement le mode urgence
  const urgentSuggested = useMemo(
    () => !!subjects?.some((s) => s.examDate != null && daysUntil(s.examDate) >= 0 && daysUntil(s.examDate) <= 1),
    [subjects],
  );

  const [pace, setPace] = useState<Pace>('express');
  const [format, setFormat] = useState<Format>('cards');
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const seeded = useRef(false);
  const [touched, setTouched] = useState(false);
  const [showOptions, setShowOptions] = useState(!compact);

  useEffect(() => {
    if (urgentSuggested && !touched) setPace('urgent');
  }, [urgentSuggested, touched]);

  // Matière ouverte depuis sa page : on présélectionne ses cours (une seule fois)
  useEffect(() => {
    if (seeded.current || !allCourses) return;
    seeded.current = true;
    if (defaultSubjectId) setCourseIds(allCourses.filter((c) => c.subjectId === defaultSubjectId).map((c) => c.id));
  }, [allCourses, defaultSubjectId]);

  const existing = useMemo(() => {
    const ids = new Set((allCourses ?? []).map((c) => c.id));
    return courseIds.filter((id) => ids.has(id));
  }, [courseIds, allCourses]);

  const available = useMemo(
    () => (cards ? buildQueue(cards, { pace, courseIds: existing }).length : 0),
    [cards, pace, existing],
  );

  const start = async () => {
    const q = writeScope(new URLSearchParams({ pace }), { courseIds: existing });

    if (format === 'cards') return nav(`/session?${q}`);
    if (format === 'dungeon') return nav(`/dungeon?${writeScope(new URLSearchParams(), { courseIds: existing })}`);
    if (format === 'game') {
      return nav(`/game?${writeScope(new URLSearchParams(), { courseIds: existing })}`);
    }
    if (format === 'podcast' || format === 'voice') {
      q.set('kind', format);
      return nav(`/audio?${q}`);
    }
    // Blur-Recall : cours de la matière dont l'examen est le plus proche
    const courses = (await loadCourses()).filter((c) => c.content.length > 80 && (!existing.length || existing.includes(c.id)));
    if (!courses.length) {
      toast("Importe d'abord un cours pour utiliser le Blur-Recall.", 'info');
      return nav('/import');
    }
    const exam = new Map((subjects ?? []).map((s) => [s.id, s.examDate ?? Infinity]));
    courses.sort((a, b) => (exam.get(a.subjectId) ?? Infinity) - (exam.get(b.subjectId) ?? Infinity) || Math.random() - 0.5);
    nav(`/recall/${courses[0].id}`);
  };

  return (
    <section className="card-pad">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{compact ? 'Réviser maintenant' : 'Que veux-tu faire ?'}</h2>
        {urgentSuggested && (
          <span className="chip !bg-warn/15 !text-warn">
            <Flame className="h-3 w-3" /> Examen imminent
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Durée de la session">
        {PACES.map(({ value, icon: Icon, sub }) => (
          <button
            key={value}
            role="radio"
            aria-checked={pace === value}
            data-active={pace === value}
            onClick={() => {
              setPace(value);
              setTouched(true);
            }}
            className="chip-btn !flex-col !items-start !gap-1 !py-2.5 text-left"
          >
            <Icon className="h-4 w-4" />
            <span className="text-fg">{PACE_CONFIG[value].label}</span>
            <span className="text-xs font-normal opacity-70">{sub}</span>
          </button>
        ))}
      </div>

      {showOptions && (
        <div className="mt-4 space-y-4">
          <div>
            <span className="label">Format</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Format de révision">
              {FORMATS.map(({ value, label, icon: Icon, hint }) => (
                <button
                  key={value}
                  role="radio"
                  aria-checked={format === value}
                  data-active={format === value}
                  onClick={() => setFormat(value)}
                  className="chip-btn !flex-col !items-start !gap-1 !py-2.5 text-left"
                  title={hint}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-fg">{label}</span>
                </button>
              ))}
            </div>
          </div>
          <CoursePicker id="qs-courses" value={courseIds} onChange={setCourseIds} label="Cours" />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className="btn-primary btn-lg" onClick={() => void start()}>
          <Play className="h-4 w-4" /> Lancer une micro-session
        </button>
        {format === 'cards' && (
          <span className="text-sm text-muted">
            {available > 0 ? `${available} carte${available > 1 ? 's' : ''} prête${available > 1 ? 's' : ''}` : 'Aucune carte pour cette sélection'}
          </span>
        )}
        {compact && (
          <button className="btn-ghost ml-auto" onClick={() => setShowOptions((v) => !v)}>
            {showOptions ? 'Moins d’options' : 'Format & cours'}
          </button>
        )}
      </div>
    </section>
  );
}
