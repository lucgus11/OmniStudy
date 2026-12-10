import { Droplet, Scroll, Shield, Swords, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loading } from '@/components/ui';
import { loadCards } from '@/lib/active';
import {
  BOSS,
  BOSS_HP,
  MAX_HP,
  applyAnswer,
  buildDungeon,
  currentQuestion,
  drinkPotion,
  inBoss,
  initState,
  monsterFor,
  stars,
  consumeScroll,
  type DEvent,
  type DState,
  type Dungeon,
} from '@/lib/dungeon';
import { fiftyFifty, gradeForAnswer } from '@/lib/game';
import { gradeCard, recordSession } from '@/lib/repo';
import { commonCardSubject, readScope } from '@/lib/scope';
import type { Card } from '@/lib/types';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

interface Miss {
  question: string;
  answer: string;
  explanation: string;
}

function Hearts({ hp }: { hp: number }) {
  return (
    <span className="flex items-center gap-0.5 text-lg leading-none" role="img" aria-label={`${hp} points de vie sur ${MAX_HP}`}>
      {Array.from({ length: MAX_HP }, (_, i) => (
        <span key={i} className={i < hp ? '' : 'opacity-25 grayscale'}>
          ❤️
        </span>
      ))}
    </span>
  );
}

function Track({ rooms, room, bossHits }: { rooms: number; room: number; bossHits: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Progression dans le donjon">
      {Array.from({ length: rooms }, (_, i) => (
        <li
          key={i}
          aria-current={i === room ? 'step' : undefined}
          className={`h-2.5 w-6 rounded-full ${i < room ? 'bg-ok' : i === room ? 'bg-accent' : 'bg-line'}`}
          title={`Salle ${i + 1}`}
        />
      ))}
      <li
        aria-current={room >= rooms ? 'step' : undefined}
        className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${room >= rooms ? 'bg-accent text-accent-fg' : 'bg-subtle text-muted'}`}
        title="Combat du boss"
      >
        🐉 {room >= rooms ? `${bossHits}/${BOSS_HP}` : 'Boss'}
      </li>
    </ol>
  );
}

function eventText(e: DEvent, boss: boolean): { text: string; tone: 'ok' | 'bad' | 'warn' } {
  switch (e.type) {
    case 'kill':
      return {
        tone: 'ok',
        text: `Monstre terrassé ! +${e.gold} or${e.critical ? ' · 🔥 série de 3, coup critique' : ''}${
          e.loot ? ` · butin : ${e.loot.kind === 'potion' ? '🧪 une potion' : e.loot.kind === 'shield' ? '🛡️ un bouclier' : '📜 un parchemin'}` : ''
        }`,
      };
    case 'hit':
      return { tone: 'ok', text: `Coup porté au dragon ! +${e.gold} or` };
    case 'victory':
      return { tone: 'ok', text: `Le dragon est vaincu ! Bonus de victoire +${e.gold} or 🏆` };
    case 'wound':
      return e.blocked
        ? { tone: 'warn', text: 'Ton bouclier a absorbé le coup 🛡️' }
        : { tone: 'bad', text: boss ? 'Le dragon te brûle : −1 PV. Il faudra répondre à cette question à nouveau.' : 'Le monstre te blesse : −1 PV, puis s’enfuit.' };
    case 'death':
      return { tone: 'bad', text: 'Tu es à terre… 💀' };
  }
}

/**
 * Jeu « Donjon » : traverse des salles (un monstre = une question), récolte du butin,
 * puis affronte le dragon. Chaque réponse alimente la répétition espacée.
 */
export default function DungeonPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const scopeStr = params.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => readScope(params), [scopeStr]);
  const courseIdsKey = scope.courseIds.join(',');
  const [subjectId, setSubjectId] = useState<string | null>(scope.subjectId);

  const [cards, setCards] = useState<Card[] | null>(null);
  const [dungeon, setDungeon] = useState<Dungeon | null>(null);
  const [ds, setDs] = useState<DState | null>(null);
  const [prev, setPrev] = useState<DState | null>(null); // état avant la réponse (pour garder la question affichée)
  const [event, setEvent] = useState<DEvent | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [hidden, setHidden] = useState<number[]>([]);
  const [helped, setHelped] = useState(false);
  const [misses, setMisses] = useState<Miss[]>([]);
  const [answered, setAnswered] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [shake, setShake] = useState(0);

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
    const d = buildDungeon(list);
    setDungeon(d);
    setDs(d ? initState(d) : null);
    setPrev(null);
    setEvent(null);
    setSelected(null);
    setRevealed(false);
    setHidden([]);
    setHelped(false);
    setMisses([]);
    setAnswered(0);
    setCorrectCount(0);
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

  // Pendant la correction, on garde affichée la question qui vient d'être répondue
  const view = revealed && prev ? prev : ds;
  const q = dungeon && view ? currentQuestion(view, dungeon) : undefined;
  const boss = !!(dungeon && view && inBoss(view, dungeon));
  const monster = dungeon && view ? (boss ? BOSS : monsterFor(view.room, dungeon.rooms.length)) : null;
  const over = !!ds && ds.status !== 'playing' && !revealed;

  const pick = (i: number) => {
    if (revealed || hidden.includes(i)) return;
    setSelected(i);
  };

  const validate = async () => {
    if (!q || !ds || !dungeon || selected === null || revealed) return;
    const ok = selected === q.correct;
    const r = applyAnswer(ds, dungeon, ok);
    setPrev(ds);
    setDs(r.state);
    setEvent(r.event);
    setRevealed(true);
    setAnswered((a) => a + 1);
    if (ok) setCorrectCount((c) => c + 1);
    else {
      setShake((s) => s + 1);
      setMisses((m) => [...m, { question: q.question, answer: q.options[q.correct], explanation: q.explanation }]);
    }
    await gradeCard(q.cardId, gradeForAnswer(ok, q, helped));
  };

  const next = () => {
    if (!revealed) return;
    setRevealed(false);
    setPrev(null);
    setSelected(null);
    setHidden([]);
    setHelped(false);
    setEvent(null);
    if (ds && ds.status !== 'playing') recordRef.current();
  };

  const drink = () => ds && setDs(drinkPotion(ds));
  const scroll = () => {
    if (!ds || !q || revealed || ds.scrolls <= 0) return;
    const h = fiftyFifty(q);
    if (!h.length) return;
    setDs(consumeScroll(ds));
    setHidden(h);
    setHelped(true);
    if (selected !== null && h.includes(selected)) setSelected(null);
  };

  // Clavier : 1-4 / A-D pour choisir, Entrée pour valider puis continuer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (over || !q) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      if (e.key === 'Enter') {
        if (t.tagName === 'BUTTON') return;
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
      if (i >= 0 && i < q.options.length) pick(i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const quit = () => {
    recordRef.current();
    nav(-1);
  };

  const shell = (children: React.ReactNode) => (
    <div className="safe-top safe-bottom mx-auto flex min-h-dvh max-w-3xl flex-col px-4 py-4 sm:px-6">
      <header className="mb-5 flex items-center gap-3">
        <button className="btn-icon -ml-2" aria-label="Quitter le jeu" onClick={quit}>
          <X className="h-5 w-5" />
        </button>
        <div className="flex flex-1 items-center gap-2">
          <Swords className="h-4 w-4 text-warn" />
          <h1 className="!text-base">Donjon</h1>
        </div>
        {ds && dungeon && !over && (
          <div className="flex items-center gap-3">
            <Hearts hp={ds.hp} />
            <span className="chip !px-2.5 !py-1 tabular-nums" title="Or">
              🪙 {ds.gold}
            </span>
          </div>
        )}
      </header>
      {children}
    </div>
  );

  if (!cards) return <Loading />;

  if (!dungeon || !ds) {
    return shell(
      <div className="mx-auto mt-10 max-w-md text-center">
        <p className="text-lg font-medium">Pas assez de questions pour entrer dans le donjon</p>
        <p className="mt-2 text-sm text-muted">
          Il faut au moins 5 questions dans la sélection. Génère un quiz avec l'IA, ajoute tes propres cartes, ou choisis plusieurs cours.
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

  if (over) {
    const won = ds.status === 'won';
    return shell(
      <div className="mx-auto w-full max-w-lg text-center">
        <p className="mt-4 text-5xl">{won ? '🏆' : '💀'}</p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight">{won ? 'Dragon vaincu !' : 'Tu es tombé au combat'}</h2>
        {won && (
          <p className="mt-2 text-2xl" role="img" aria-label={`${stars(ds)} étoile${stars(ds) > 1 ? 's' : ''} sur 3`}>
            {'⭐'.repeat(stars(ds))}
            <span className="opacity-25 grayscale">{'⭐'.repeat(3 - stars(ds))}</span>
          </p>
        )}
        <p className="mt-2 text-sm text-muted">
          {won ? `Il te restait ${ds.hp} point${ds.hp > 1 ? 's' : ''} de vie.` : `Tu as terrassé ${ds.kills} monstre${ds.kills > 1 ? 's' : ''} avant de tomber.`}
        </p>
        <p className="mt-4 text-4xl font-semibold tabular-nums text-accent">🪙 {ds.gold}</p>
        <p className="mt-1 text-xs text-muted">
          {correctCount} bonne{correctCount > 1 ? 's' : ''} réponse{correctCount > 1 ? 's' : ''} sur {answered} · meilleure série : {ds.bestStreak}
        </p>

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
          <button className="btn-primary" onClick={() => start(cards)}>
            Rejouer
          </button>
          <Link to="/" className="btn-secondary">
            Terminer
          </Link>
        </div>
      </div>,
    );
  }

  if (!q || !monster || !view) return <Loading />;

  const isOk = revealed && selected === q.correct;
  const ev = event ? eventText(event, boss) : null;
  const finished = revealed && ds.status !== 'playing';

  return shell(
    <main className="min-w-0 flex-1">
      <Track rooms={dungeon.rooms.length} room={view.room} bossHits={view.bossHits} />

      {/* Monstre */}
      <div className="mt-5 flex items-center gap-4">
        <div
          key={shake}
          aria-hidden
          className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-subtle text-4xl ${shake && revealed && !isOk ? 'animate-shake' : ''}`}
        >
          {revealed && isOk && !boss ? '💥' : monster.emoji}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted">
            {boss ? `Boss · ${view.bossHits}/${BOSS_HP} coups` : `Salle ${view.room + 1}/${dungeon.rooms.length}`}
          </p>
          <p className="text-base font-semibold">{monster.name}</p>
        </div>
      </div>

      {/* Inventaire */}
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Inventaire">
        <button
          className="chip-btn disabled:opacity-40"
          disabled={ds.potions <= 0 || ds.hp >= MAX_HP || revealed}
          onClick={drink}
          title="Rend 1 point de vie"
        >
          <Droplet className="h-4 w-4" /> Potion ×{ds.potions}
        </button>
        <button className="chip-btn disabled:opacity-40" disabled={ds.scrolls <= 0 || revealed || q.options.length <= 2} onClick={scroll} title="Retire deux mauvaises réponses">
          <Scroll className="h-4 w-4" /> Parchemin ×{ds.scrolls}
        </button>
        <span className="chip-btn pointer-events-none" data-active={ds.shields > 0} title="Annule la prochaine blessure (automatique)">
          <Shield className="h-4 w-4" /> Bouclier ×{ds.shields}
        </span>
        {ds.streak >= 2 && <span className="chip !bg-warn/15 !text-warn">🔥 série {ds.streak}</span>}
      </div>

      <h2 className="mt-5 text-lg font-medium leading-snug sm:text-xl">{q.question}</h2>

      <div className="mt-5 space-y-2">
        {q.options.map((opt, i) => {
          const isHidden = hidden.includes(i);
          let cls = 'border-line hover:bg-subtle';
          if (revealed) {
            cls = i === q.correct ? 'border-ok/60 bg-ok/10' : i === selected ? 'border-bad/60 bg-bad/10' : 'border-line opacity-60';
          } else if (selected === i) cls = 'border-accent bg-accent/10';
          return (
            <button
              key={i}
              disabled={isHidden || revealed}
              aria-pressed={selected === i}
              onClick={(e) => {
                pick(i);
                e.currentTarget.blur();
              }}
              className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition-colors disabled:cursor-default ${cls} ${isHidden ? 'opacity-25' : ''}`}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-subtle text-xs font-semibold text-muted">{LETTERS[i]}</span>
              <span className={`flex-1 ${isHidden ? 'line-through' : ''}`}>{isHidden ? '—' : opt}</span>
            </button>
          );
        })}
      </div>

      {revealed && (
        <div className="mt-5 animate-fade-in space-y-3" role="status">
          <p className={`text-sm font-semibold ${isOk ? 'text-ok' : 'text-bad'}`}>
            {isOk ? 'Bonne réponse !' : `Mauvaise réponse — c'était « ${q.options[q.correct]} »`}
          </p>
          {ev && (
            <p className={`rounded-xl px-4 py-3 text-sm ${ev.tone === 'ok' ? 'bg-ok/10 text-ok' : ev.tone === 'warn' ? 'bg-warn/10 text-warn' : 'bg-bad/10 text-bad'}`}>{ev.text}</p>
          )}
          {q.explanation && (
            <p className="rounded-xl bg-subtle px-4 py-3 text-sm text-muted">
              <span className="font-medium text-fg">À retenir · </span>
              {q.explanation}
            </p>
          )}
          <button className="btn-primary btn-lg w-full sm:w-auto" onClick={next} autoFocus>
            {finished ? (ds.status === 'won' ? 'Voir ma victoire 🏆' : 'Voir le résultat') : 'Continuer'}
          </button>
        </div>
      )}

      {!revealed && (
        <div className="mt-6">
          <button className="btn-primary btn-lg" disabled={selected === null} onClick={() => void validate()}>
            <Swords className="h-4 w-4" /> Attaquer
          </button>
        </div>
      )}
    </main>,
  );
}
