import { BookOpen, FileText, HelpCircle, Search as SearchIcon, Tag, X } from 'lucide-react';
import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, Loading, PageHeader } from '@/components/ui';
import { useCards, useCourses } from '@/lib/hooks';
import { searchAll, type Hit, type Snippet } from '@/lib/search';

type Filter = 'all' | 'course' | 'card' | 'term';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'course', label: 'Cours' },
  { value: 'card', label: 'Cartes' },
  { value: 'term', label: 'Glossaire' },
];
const PAGE = 25;

function Marked({ s }: { s: Snippet }) {
  const out: React.ReactNode[] = [];
  let at = 0;
  s.marks.forEach(([a, b], i) => {
    if (a > at) out.push(<Fragment key={`t${i}`}>{s.text.slice(at, a)}</Fragment>);
    out.push(
      <mark key={`m${i}`} className="rounded bg-accent/20 px-0.5 text-fg">
        {s.text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < s.text.length) out.push(<Fragment key="end">{s.text.slice(at)}</Fragment>);
  return <>{out}</>;
}

const ICON = { course: FileText, card: HelpCircle, term: Tag } as const;
const KIND = { course: 'Cours', card: 'Carte', term: 'Glossaire' } as const;

/** Recherche dans les cours, les questions/réponses et le glossaire (hors archives). */
export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE);
  const deferred = useDeferredValue(q);
  const courses = useCourses();
  const cards = useCards();

  const hits = useMemo(() => (courses && cards ? searchAll(deferred, courses, cards) : []), [deferred, courses, cards]);
  const title = useMemo(() => new Map((courses ?? []).map((c) => [c.id, c.title])), [courses]);

  if (!courses || !cards) return <Loading />;

  const counts = { all: hits.length, course: 0, card: 0, term: 0 };
  for (const h of hits) counts[h.kind] += 1;
  const list = (filter === 'all' ? hits : hits.filter((h) => h.kind === filter)).slice(0, limit);
  const total = counts[filter];
  const searching = deferred.trim().length >= 2;

  const href = (h: Hit) => `/course/${h.courseId}${h.kind === 'card' ? '?tab=quiz' : h.kind === 'term' ? '?tab=summary' : ''}`;

  return (
    <>
      <PageHeader title="Recherche" subtitle="Dans tes cours, tes questions et ton glossaire." />

      <div className="relative mb-4">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          autoFocus
          className="input !pl-9 !pr-9"
          placeholder="Ex. mitose, théorème, 1789…"
          aria-label="Rechercher"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
            setParams(e.target.value ? { q: e.target.value } : {}, { replace: true });
          }}
        />
        {q && (
          <button
            className="btn-icon absolute right-1 top-1/2 !h-7 !w-7 -translate-y-1/2"
            aria-label="Effacer"
            onClick={() => {
              setQ('');
              setParams({}, { replace: true });
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {searching && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrer les résultats">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              className="chip-btn"
              data-active={filter === f.value}
              aria-pressed={filter === f.value}
              onClick={() => {
                setFilter(f.value);
                setLimit(PAGE);
              }}
            >
              {f.label} <span className="opacity-60">{counts[f.value]}</span>
            </button>
          ))}
        </div>
      )}

      {!searching ? (
        <EmptyState icon={<BookOpen className="h-6 w-6" />} title="Tape au moins 2 lettres" text="La recherche ignore les accents et les majuscules. Plusieurs mots = tous doivent apparaître." />
      ) : total === 0 ? (
        <EmptyState title="Aucun résultat" text="Essaie un autre mot, ou moins de mots." />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted" aria-live="polite">
            {total} résultat{total > 1 ? 's' : ''}
          </p>
          <ul className="card divide-y divide-line">
            {list.map((h) => {
              const Icon = ICON[h.kind];
              return (
                <li key={`${h.kind}-${h.id}`}>
                  <Link to={href(h)} className="flex items-start gap-3 px-4 py-3 hover:bg-subtle">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        <span className="sr-only">{KIND[h.kind]} : </span>
                        {h.title}
                      </p>
                      {h.snippet && (
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">
                          <Marked s={h.snippet} />
                        </p>
                      )}
                      {h.kind !== 'course' && <p className="mt-0.5 truncate text-[11px] text-muted/80">{title.get(h.courseId)}</p>}
                    </div>
                    <span className="chip shrink-0">{KIND[h.kind]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {total > limit && (
            <button className="btn-secondary mt-3" onClick={() => setLimit((l) => l + PAGE)}>
              Afficher plus
            </button>
          )}
        </>
      )}
    </>
  );
}
