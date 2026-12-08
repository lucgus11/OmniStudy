import { ArrowLeft, Flag, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CoursePicker } from '@/components/CoursePicker';
import { EmptyState, Loading, PageHeader, ProgressBar } from '@/components/ui';
import { useCards, useCourses, useSubjects } from '@/lib/hooks';
import { writeScope } from '@/lib/scope';
import { courseStats, weakCards } from '@/lib/stats';

/** Statistiques par cours + « Points faibles » : les 20 cartes les plus ratées. */
export default function Stats() {
  const nav = useNavigate();
  const subjects = useSubjects();
  const courses = useCourses();
  const cards = useCards();
  const [ids, setIds] = useState<string[]>([]);

  const data = useMemo(() => {
    if (!subjects || !courses || !cards) return null;
    const known = new Set(courses.map((c) => c.id));
    const sel = ids.filter((i) => known.has(i));
    const scoped = sel.length ? courses.filter((c) => sel.includes(c.id)) : courses;
    const scopedIds = new Set(scoped.map((c) => c.id));
    const inScope = cards.filter((c) => scopedIds.has(c.courseId));
    const stats = courseStats(inScope, scoped.map((c) => c.id));
    const subj = new Map(subjects.map((s) => [s.id, s]));
    const title = new Map(courses.map((c) => [c.id, c.title]));
    return {
      sel,
      rows: scoped
        .map((c, i) => ({ course: c, subject: subj.get(c.subjectId), st: stats[i] }))
        .sort((a, b) => a.st.score - b.st.score),
      weak: weakCards(inScope, 20),
      title,
      flagged: inScope.filter((c) => c.flagged).length,
      total: inScope.length,
    };
  }, [subjects, courses, cards, ids]);

  if (!data) return <Loading />;

  const reviewWeak = () => nav(`/session?${writeScope(new URLSearchParams({ pace: 'free', weak: '1' }), { courseIds: data.sel })}`);

  return (
    <>
      <PageHeader
        back={
          <Link to="/" className="btn-ghost -ml-3 !px-3 !py-1">
            <ArrowLeft className="h-4 w-4" /> Accueil
          </Link>
        }
        title="Statistiques"
        subtitle={`${data.total} carte${data.total > 1 ? 's' : ''} · ${data.rows.length} cours${data.flagged ? ` · ${data.flagged} à corriger` : ''}`}
      />

      <div className="mb-6 max-w-md">
        <CoursePicker id="stats-courses" value={data.sel} onChange={setIds} label="Cours" />
      </div>

      {data.rows.length === 0 ? (
        <EmptyState title="Aucune donnée" text="Importe un cours et génère des cartes pour voir tes statistiques." />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="section-title">Points faibles</h2>
            {data.weak.length === 0 ? (
              <p className="card-pad text-sm text-muted">Aucune carte ratée pour l’instant. Les cartes notées « À revoir » apparaîtront ici.</p>
            ) : (
              <>
                <ol className="card divide-y divide-line" aria-label="Cartes les plus ratées">
                  {data.weak.map((c) => (
                    <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                      <span className="chip mt-0.5 shrink-0 !bg-bad/10 !text-bad" title="Nombre d’oublis">
                        {c.lapses}×
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">{c.question}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">{data.title.get(c.courseId)}</p>
                      </div>
                      {c.flagged ? <Flag className="mt-1 h-3.5 w-3.5 shrink-0 text-warn" aria-label="À corriger" /> : null}
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${c.mastery === 2 ? 'bg-ok' : c.mastery === 1 ? 'bg-warn' : 'bg-line'}`}
                        title={['À revoir', 'Moyen', 'Acquis'][c.mastery]}
                      />
                    </li>
                  ))}
                </ol>
                <button className="btn-primary mt-3" onClick={reviewWeak}>
                  <Play className="h-4 w-4" /> Réviser ces {data.weak.length} points faibles
                </button>
              </>
            )}
          </section>

          <section>
            <h2 className="section-title">Par cours</h2>
            <ul className="card divide-y divide-line">
              {data.rows.map(({ course, subject, st }) => (
                <li key={course.id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link to={`/course/${course.id}`} className="min-w-0 truncate text-sm font-medium hover:underline">
                      {course.title}
                    </Link>
                    <span className="shrink-0 text-sm tabular-nums">{Math.round(st.score * 100)} %</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{subject?.name}</p>
                  <ProgressBar value={st.score} className="mt-2" />
                  <p className="mt-2 text-xs text-muted">
                    {st.total} carte{st.total > 1 ? 's' : ''} · <span className="text-ok">{st.learned} acquise{st.learned > 1 ? 's' : ''}</span> ·{' '}
                    <span className="text-warn">{st.medium} moyenne{st.medium > 1 ? 's' : ''}</span> · {st.weak} à revoir · {st.fresh} jamais vue
                    {st.fresh > 1 ? 's' : ''} · {st.lapses} oubli{st.lapses > 1 ? 's' : ''}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
