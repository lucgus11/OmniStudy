import { Flag, Lock, Shuffle, Trophy, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loading } from '@/components/ui';
import { loadCards } from '@/lib/active';
import { commonCardSubject, readScope } from '@/lib/scope';
import {
  buildGame,
  fiftyFifty,
  formatMoney,
  gradeForAnswer,
  publicPoll,
  securedAmount,
  swapQuestion,
  winnings,
  type GameQuestion,
  type GameSetup,
} from '@/lib/game';
import { gradeCard, recordSession } from '@/lib/repo';
import type { Card } from '@/lib/types';

type Outcome = 'win' | 'lose' | 'walk';
interface Miss {
  question: string;
  answer: string;
  explanation: string;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function Ladder({ ladder, checkpoints, level }: { ladder: number[]; checkpoints: number[]; level: number }) {
  return (
    <ol className="space-y-0.5" aria-label="Échelle des gains">
      {ladder
        .map((amount, i) => ({ amount, i }))
        .reverse()
        .map(({ amount, i }) => {
          const isCurrent = i === level;
          const done = i < level;
          const safe = checkpoints.includes(i + 1);
          return (
            <li
              key={i}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex items-center justify-between gap-3 rounded-md px-3 py-1 text-sm tabular-nums ${
                isCurrent
                  ? 'bg-accent font-semibold text-accent-fg'
                  : done
                    ? 'text-muted'
                    : safe
                      ? 'font-medium text-warn'
                      : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                {i + 1}
                {safe && <Lock className="h-3 w-3" aria-label="Palier garanti" />}
              </span>
              <span>{formatMoney(amount)}</span>
            </li>
          );
        })}
    </ol>
  );
}

/**
 * Jeu « Millionnaire » : réponds à une échelle de questions de plus en plus difficiles tirées du cours.
 * Jokers : 50/50, Public, Changer de question. Paliers garantis, possibilité de se retirer.
 * Chaque réponse alimente la répétition espacée.
 */
export default function Game() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const scopeStr = params.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => readScope(params), [scopeStr]);
  const courseIdsKey = scope.courseIds.join(',');
  const [subjectId, setSubjectId] = useState<string | null>(scope.subjectId);

  const [cards, setCards] = useState<Card[] | null>(null);
  const [setup, setSetup] = useState<GameSetup | null>(null);
  const [questions, setQuestions] = useState<GameQuestion[]>([]);
  const [reserve, setReserve] = useState<GameQuestion[]>([]);
  const [level, setLevel] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hidden, setHidden] = useState<number[]>([]);
  const [poll, setPoll] = useState<number[] | null>(null);
  const [used, setUsed] = useState({ fifty: false, poll: false, swap: false });
  const [helped, setHelped] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [misses, setMisses] = useState<Miss[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  const [answered, setAnswered] = useState(0);

  const startedAt = useRef(Date.now());
  const recorded = useRef(false);
  const stats = useRef({ answered: 0, correct: 0 });
  stats.current = { answered, correct: correctCount };

  const record = () => {
    if (recorded.current || stats.current.answered === 0) return;
    recorded.current = true;
    void recordSession({
      subjectId,
      mode: 'game',
      pace: 'free',
      durationSec: Math.round((Date.now() - startedAt.current) / 1000),
      reviewed: stats.current.answered,
      correct: stats.current.correct,
      startedAt: startedAt.current,
    });
  };
  const recordRef = useRef(record);
  recordRef.current = record;
  useEffect(() => () => recordRef.current(), []);

  const start = useCallback((list: Card[]) => {
    const g = buildGame(list);
    setSetup(g);
    setQuestions(g.questions);
    setReserve(g.reserve);
    setLevel(0);
    setSelected(null);
    setRevealed(false);
    setHidden([]);
    setPoll(null);
    setUsed({ fifty: false, poll: false, swap: false });
    setHelped(false);
    setOutcome(null);
    setMisses([]);
    setCorrectCount(0);
    setAnswered(0);
    startedAt.current = Date.now();
    recorded.current = false;
  }, []);

  useEffect(() => {
    let alive = true;
    const explicit = scope.courseIds.length > 0;
    void loadCards({ subjectId: scope.subjectId, courseIds: scope.courseIds, includeArchived: explicit }).then((list) => {
      if (!alive) return;
      setSubjectId(scope.subjectId ?? (explicit ? commonCardSubject(list) : null));
      setCards(list);
      start(list);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.subjectId, courseIdsKey, start]);

  const current: GameQuestion | undefined = questions[level];
  const ladder = setup?.ladder ?? [];
  const checkpoints = setup?.checkpoints ?? [];

  const finish = (o: Outcome) => {
    setOutcome(o);
    recordRef.current();
  };

  const pick = (i: number) => {
    if (revealed || outcome || hidden.includes(i)) return;
    setSelected(i);
  };

  const validate = async () => {
    if (!current || selected === null || revealed) return;
    const ok = selected === current.correct;
    setRevealed(true);
    setAnswered((a) => a + 1);
    if (ok) setCorrectCount((c) => c + 1);
    else
      setMisses((m) => [
        ...m,
        { question: current.question, answer: current.options[current.correct], explanation: current.explanation },
      ]);
    await gradeCard(current.cardId, gradeForAnswer(ok, current, helped));
  };

  const next = () => {
    if (!current || !revealed) return;
    if (selected !== current.correct) return finish('lose');
    if (level + 1 >= questions.length) return finish('win');
    setLevel((l) => l + 1);
    setSelected(null);
    setRevealed(false);
    setHidden([]);
    setPoll(null);
    setHelped(false);
  };

  const walkAway = () => {
    if (revealed || correctCount === 0) return;
    if (confirm(`Te retirer maintenant avec ${formatMoney(winnings(correctCount, ladder))} ?`)) finish('walk');
  };

  const playFifty = () => {
    if (!current || revealed || used.fifty) return;
    const h = fiftyFifty(current);
    if (!h.length) return;
    setHidden(h);
    setUsed((u) => ({ ...u, fifty: true }));
    setHelped(true);
    if (selected !== null && h.includes(selected)) setSelected(null);
  };

  const playPoll = () => {
    if (!current || revealed || used.poll) return;
    setPoll(publicPoll(current, hidden, level, questions.length));
    setUsed((u) => ({ ...u, poll: true }));
    setHelped(true);
  };

  const playSwap = () => {
    if (!current || revealed || used.swap) return;
    const r = swapQuestion(current, reserve);
    if (!r) return;
    setQuestions((qs) => qs.map((q, i) => (i === level ? r.next : q)));
    setReserve(r.reserve);
    setHidden([]);
    setPoll(null);
    setSelected(null);
    setHelped(false);
    setUsed((u) => ({ ...u, swap: true }));
  };

  // Clavier : 1-4 / A-D pour choisir, Entrée pour valider puis passer à la suite
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (outcome || !current) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      if (e.key === 'Enter') {
        if (t.tagName === 'BUTTON') return; // le bouton gère son propre clic
        // preventDefault : sinon l'Entrée « clique » aussi le bouton Continuer qui vient de prendre le focus
        e.preventDefault();
        if (!revealed && selected !== null) void validate();
        else if (revealed) next();
        return;
      }
      if (revealed) return;
      const n = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
      const l = LETTERS.map((x) => x.toLowerCase()).indexOf(e.key.toLowerCase());
      const i = n >= 0 ? n : l;
      if (i >= 0 && i < current.options.length) pick(i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const quit = () => {
    recordRef.current();
    nav(-1);
  };

  // ── Rendu ─────────────────────────────────────────────────────────────────
  const shell = (children: React.ReactNode, showClose = true) => (
    <div className="safe-top safe-bottom mx-auto flex min-h-dvh max-w-4xl flex-col px-4 py-4 sm:px-6">
      <header className="mb-5 flex items-center gap-3">
        {showClose && (
          <button className="btn-icon -ml-2" aria-label="Quitter le jeu" onClick={quit}>
            <X className="h-5 w-5" />
          </button>
        )}
        <div className="flex flex-1 items-center gap-2">
          <Trophy className="h-4 w-4 text-warn" />
          <h1 className="!text-base">Millionnaire</h1>
        </div>
        {setup && setup.questions.length > 0 && !outcome && (
          <span className="chip !px-2.5 !py-1 tabular-nums" title="Gain actuel">
            {formatMoney(winnings(correctCount, ladder))}
          </span>
        )}
      </header>
      {children}
    </div>
  );

  if (!cards || !setup) return <Loading />;

  if (setup.questions.length === 0) {
    return shell(
      <div className="mx-auto mt-10 max-w-md text-center">
        <p className="text-lg font-medium">Pas assez de questions pour jouer</p>
        <p className="mt-2 text-sm text-muted">
          Il faut au moins 5 questions dans ce cours (ou cette matière). Génère un quiz avec l'IA, ou utilise le bouton
          « Plus de questions » sur la page du cours.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to="/import" className="btn-primary">
            Importer un cours
          </Link>
          <Link to="/" className="btn-secondary">
            Accueil
          </Link>
        </div>
      </div>,
    );
  }

  if (outcome) {
    const amount = outcome === 'lose' ? securedAmount(correctCount, ladder, checkpoints) : winnings(correctCount, ladder);
    return shell(
      <div className="mx-auto w-full max-w-lg text-center">
        <p className="mt-4 text-4xl">{outcome === 'win' ? '🏆' : outcome === 'walk' ? '🚪' : '💥'}</p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight">
          {outcome === 'win' ? 'Millionnaire !' : outcome === 'walk' ? 'Tu te retires' : 'Mauvaise réponse'}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {outcome === 'lose'
            ? amount > 0
              ? 'Tu repars avec ton dernier palier garanti.'
              : 'Aucun palier atteint cette fois.'
            : `${correctCount} bonne${correctCount > 1 ? 's' : ''} réponse${correctCount > 1 ? 's' : ''} sur ${questions.length}.`}
        </p>
        <p className="mt-4 text-4xl font-semibold tabular-nums text-accent">{formatMoney(amount)}</p>

        {misses.length > 0 && (
          <section className="mt-8 text-left">
            <h3 className="section-title">À revoir</h3>
            <ul className="card divide-y divide-line">
              {misses.map((m, i) => (
                <li key={i} className="px-4 py-3 text-sm">
                  <p className="font-medium">{m.question}</p>
                  <p className="mt-1 text-ok">✓ {m.answer}</p>
                  {m.explanation && <p className="mt-1 text-xs text-muted">{m.explanation}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <button className="btn-primary" onClick={() => cards && start(cards)}>
            Rejouer
          </button>
          <Link to="/" className="btn-secondary">
            Terminer
          </Link>
        </div>
      </div>,
    );
  }

  if (!current) return <Loading />;

  const isOk = revealed && selected === current.correct;
  const lastLevel = level + 1 >= questions.length;
  const canSwap = !used.swap && !revealed && reserve.length > 0;
  const canFifty = !used.fifty && !revealed && current.options.length > 2;
  const canPoll = !used.poll && !revealed;

  return shell(
    <div className="grid flex-1 content-start items-start gap-6 md:grid-cols-[1fr_13rem]">
      <main className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-3 text-sm">
          <span className="font-medium tabular-nums">
            Question {level + 1}/{questions.length}
          </span>
          <span className="text-muted tabular-nums">
            pour <span className="font-semibold text-fg">{formatMoney(ladder[level])}</span>
          </span>
        </div>

        {/* Jokers */}
        <div className="mb-5 flex flex-wrap gap-2" aria-label="Jokers">
          <button className="chip-btn disabled:opacity-40" disabled={!canFifty} onClick={playFifty} title="Supprime deux mauvaises réponses">
            <span className="font-semibold tabular-nums">50:50</span>
          </button>
          <button className="chip-btn disabled:opacity-40" disabled={!canPoll} onClick={playPoll} title="Avis (simulé) du public">
            <Users className="h-4 w-4" /> Public
          </button>
          <button className="chip-btn disabled:opacity-40" disabled={!canSwap} onClick={playSwap} title="Remplace la question par une autre de difficulté proche">
            <Shuffle className="h-4 w-4" /> Changer
          </button>
        </div>

        <h2 className="text-lg font-medium leading-snug sm:text-xl">{current.question}</h2>

        <div className="mt-5 space-y-2">
          {current.options.map((opt, i) => {
            const isHidden = hidden.includes(i);
            let cls = 'border-line hover:bg-subtle';
            if (revealed) {
              cls =
                i === current.correct
                  ? 'border-ok/60 bg-ok/10'
                  : i === selected
                    ? 'border-bad/60 bg-bad/10'
                    : 'border-line opacity-60';
            } else if (selected === i) {
              cls = 'border-accent bg-accent/10';
            }
            return (
              <button
                key={i}
                disabled={isHidden || revealed}
                aria-pressed={selected === i}
                onClick={(e) => {
                  pick(i);
                  e.currentTarget.blur();
                }}
                className={`relative flex w-full items-center gap-3 overflow-hidden rounded-xl border px-4 py-3 text-left text-[15px] transition-colors disabled:cursor-default ${cls} ${
                  isHidden ? 'opacity-25' : ''
                }`}
              >
                {poll && !isHidden && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-accent/10"
                    style={{ width: `${poll[i] ?? 0}%` }}
                  />
                )}
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-subtle text-xs font-semibold text-muted">
                  {LETTERS[i]}
                </span>
                <span className={`relative flex-1 ${isHidden ? 'line-through' : ''}`}>{isHidden ? '—' : opt}</span>
                {poll && !isHidden && (
                  <span className="relative text-xs font-medium tabular-nums text-muted">{poll[i] ?? 0} %</span>
                )}
              </button>
            );
          })}
        </div>

        {revealed && (
          <div className="mt-5 animate-fade-in space-y-3">
            <p className={`text-sm font-semibold ${isOk ? 'text-ok' : 'text-bad'}`}>
              {isOk ? 'Bonne réponse !' : `Mauvaise réponse — c'était « ${current.options[current.correct]} »`}
            </p>
            {current.explanation && (
              <p className="rounded-xl bg-subtle px-4 py-3 text-sm text-muted">
                <span className="font-medium text-fg">À retenir · </span>
                {current.explanation}
              </p>
            )}
            <button className="btn-primary btn-lg w-full sm:w-auto" onClick={next} autoFocus>
              {!isOk ? 'Voir le résultat' : lastLevel ? 'Réclamer le million 🏆' : 'Question suivante'}
            </button>
          </div>
        )}

        {!revealed && (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="btn-primary btn-lg" disabled={selected === null} onClick={() => void validate()}>
              Valider ma réponse
            </button>
            {correctCount > 0 && (
              <button className="btn-ghost" onClick={walkAway}>
                <Flag className="h-4 w-4" /> Me retirer avec {formatMoney(winnings(correctCount, ladder))}
              </button>
            )}
          </div>
        )}
      </main>

      {/* Échelle : colonne à droite sur grand écran, repliable sur mobile */}
      <aside className="hidden md:block">
        <Ladder ladder={ladder} checkpoints={checkpoints} level={level} />
      </aside>
      <details className="card md:hidden">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">Échelle des gains</summary>
        <div className="px-2 pb-3">
          <Ladder ladder={ladder} checkpoints={checkpoints} level={level} />
        </div>
      </details>
    </div>,
  );
}
