import { Check, ChevronDown, Minus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCourses, useSubjects } from '@/lib/hooks';
import { summarize } from '@/lib/scope';

/**
 * Choix d'un ou plusieurs cours, groupés par matière. Aucune sélection = tous les cours.
 * Cocher l'en-tête d'une matière coche/décoche tous ses cours.
 */
export function CoursePicker({
  value,
  onChange,
  id,
  label = 'Cours',
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  id?: string;
  label?: string;
}) {
  const subjects = useSubjects();
  const courses = useCourses();
  const [open, setOpen] = useState(false);

  const groups = useMemo(() => {
    if (!subjects || !courses) return [];
    return subjects
      .map((s) => ({ subject: s, courses: courses.filter((c) => c.subjectId === s.id).sort((a, b) => a.title.localeCompare(b.title, 'fr')) }))
      .filter((g) => g.courses.length > 0);
  }, [subjects, courses]);

  const sel = useMemo(() => new Set(value), [value]);
  // ignore les cours qui n'existent plus (supprimés / archivés depuis)
  const known = useMemo(() => new Set((courses ?? []).map((c) => c.id)), [courses]);
  const effective = value.filter((v) => known.has(v));
  const first = courses?.find((c) => c.id === effective[0])?.title;

  const toggle = (cid: string) => onChange(sel.has(cid) ? value.filter((v) => v !== cid) : [...value, cid]);
  const toggleGroup = (ids: string[]) => {
    const all = ids.every((i) => sel.has(i));
    onChange(all ? value.filter((v) => !ids.includes(v)) : [...new Set([...value, ...ids])]);
  };

  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <button
        id={id}
        type="button"
        className="input flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="min-w-0 truncate">{summarize(effective.length, first)}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="card mt-2 max-h-72 overflow-y-auto" role="group" aria-label="Choix des cours">
          <div className="flex items-center justify-between border-b border-line px-3 py-2 text-xs text-muted">
            <span>{effective.length ? `${effective.length} sélectionné${effective.length > 1 ? 's' : ''}` : 'Aucun filtre : tous les cours'}</span>
            {effective.length > 0 && (
              <button type="button" className="text-accent hover:underline" onClick={() => onChange([])}>
                Tout effacer
              </button>
            )}
          </div>
          {groups.length === 0 && <p className="px-3 py-3 text-sm text-muted">Aucun cours disponible.</p>}
          {groups.map(({ subject, courses: list }) => {
            const ids = list.map((c) => c.id);
            const n = ids.filter((i) => sel.has(i)).length;
            return (
              <div key={subject.id} className="border-b border-line last:border-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-line/30"
                  onClick={() => toggleGroup(ids)}
                  aria-label={`Matière ${subject.name} : tout sélectionner`}
                >
                  <Box state={n === 0 ? 'none' : n === ids.length ? 'all' : 'some'} />
                  <span className="h-2 w-2 rounded-full" style={{ background: subject.color }} />
                  <span className="min-w-0 flex-1 truncate">{subject.name}</span>
                  <span className="text-xs font-normal text-muted">{ids.length}</span>
                </button>
                {list.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="checkbox"
                    aria-checked={sel.has(c.id)}
                    className="flex w-full items-center gap-2 py-1.5 pl-9 pr-3 text-left text-sm hover:bg-line/30"
                    onClick={() => toggle(c.id)}
                  >
                    <Box state={sel.has(c.id) ? 'all' : 'none'} />
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Box({ state }: { state: 'none' | 'some' | 'all' }) {
  return (
    <span
      aria-hidden
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${state === 'none' ? 'border-line' : 'border-accent bg-accent text-white'}`}
    >
      {state === 'all' ? <Check className="h-3 w-3" /> : state === 'some' ? <Minus className="h-3 w-3" /> : null}
    </span>
  );
}
