/**
 * The check on close calls: whether an answer that nearly matches another one is reworded. It is asked
 * only for what is on screen, once per TSR, team and question, and its answers stay while the page is
 * open. Without an answer (switched off, late, failed) the words decide and nothing says so.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { pairKey, type PairChecks } from './labels';
import { closeCallsOf, type PartChecks, type Question, type TsrPart } from './model';

/** The most pairs one request takes. */
const MOST_PAIRS = 40;
/** How long a graph's lines wait for the answers. */
export const WAIT_MS = 1500;

/** A question of one team's TSR that is on screen. */
export interface OnScreen {
  part: TsrPart;
  question: Question;
}

const keyOf = (part: TsrPart, question: Question) => `${part.tsrId} ${part.teamId} ${question}`;

export interface TextChecks {
  checksOf: (part: TsrPart) => PartChecks | undefined;
  /** Whether a graph's lines still wait for this question's answers. */
  isWaiting: (part: TsrPart, question: Question) => boolean;
}

export function useTextChecks(enabled: boolean, onScreen: readonly OnScreen[]): TextChecks {
  const [answers, setAnswers] = useState<Readonly<Record<string, PartChecks>>>({});
  /** The questions whose lines wait no longer: answered, failed, or out of time. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const asked = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    for (const { part, question } of onScreen) {
      const key = keyOf(part, question);
      const calls = closeCallsOf(part, question);
      if (calls.length === 0 || asked.current.has(key)) continue;
      asked.current.add(key);
      const settle = () => setSettled((had) => (had.has(key) ? had : new Set(had).add(key)));
      window.setTimeout(settle, WAIT_MS);
      const pairs = [...calls]
        .sort((x, y) => y.held - x.held)
        .slice(0, MOST_PAIRS)
        .map(({ a, b }) => ({ a, b }));
      api.checkTsrTexts(part.tsrId, question, pairs).then(
        ({ checks }) => {
          const found: PairChecks = new Map(checks.map((c) => [pairKey(c.a, c.b), c.same_text]));
          const place = `${part.tsrId} ${part.teamId}`;
          if (found.size > 0) setAnswers((had) => ({ ...had, [place]: { ...had[place], [question]: found } }));
          settle();
        },
        settle,
      );
    }
  }, [enabled, onScreen]);

  const checksOf = useCallback((part: TsrPart) => answers[`${part.tsrId} ${part.teamId}`], [answers]);
  const isWaiting = useCallback(
    (part: TsrPart, question: Question) =>
      enabled && !settled.has(keyOf(part, question)) && closeCallsOf(part, question).length > 0,
    [enabled, settled],
  );
  return { checksOf, isWaiting };
}
