/**
 * Dictée vocale (Web Speech API — reconnaissance). Chrome/Edge/Safari récents ;
 * Chrome l'envoie à un service en ligne : indisponible hors-ligne.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface RecEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Rec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = (): boolean => ctor() !== null;

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Micro refusé : autorise-le dans le navigateur.',
  'service-not-allowed': 'Micro refusé : autorise-le dans le navigateur.',
  'no-speech': 'Rien entendu, réessaie.',
  network: 'Dictée indisponible hors-ligne.',
  'audio-capture': 'Aucun micro détecté.',
};

/**
 * `onText(texte)` reçoit le texte reconnu depuis le début de l'écoute (provisoire puis final).
 * L'appelant le combine avec ce qui était déjà saisi.
 */
export function useDictation(onText: (text: string, final: boolean) => void, lang = 'fr-FR') {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Rec | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  });

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const C = ctor();
    if (!C || recRef.current) return;
    setError(null);
    const rec = new C();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      let text = '';
      let final = true;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (!e.results[i].isFinal) final = false;
      }
      cb.current(text.trim(), final);
    };
    rec.onerror = (e) => setError(MESSAGES[e.error] ?? 'Dictée interrompue.');
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recRef.current = null;
      setError('Impossible de démarrer la dictée.');
    }
  }, [lang]);

  useEffect(
    () => () => {
      recRef.current?.abort();
      recRef.current = null;
    },
    [],
  );

  return { supported: dictationSupported(), listening, error, start, stop };
}
