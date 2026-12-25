import { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORY_LABELS, DIFFICULTY_LABELS } from '../game/config/gameConfig';
import { findExam } from '../../shared/exams';
import type { Category, Difficulty } from '../game/types/game.types';
import { ApiError, api } from '../services/apiClient';

export interface GenerationJob {
  category: Category;
  /** For the category 'exam'. */
  examId?: string;
  difficulty: Difficulty;
  /** Questions wanted. Any number: it is split into batches. */
  count: number;
}

export interface GenerationRun {
  running: boolean;
  stopping: boolean;
  /** Status line, e.g. "Science · Easy". */
  label: string;
  created: number;
  total: number;
  rejected: { text: string; reason: string }[];
  /** Outcome of the last run. */
  message: string | null;
  start: (jobs: GenerationJob[], options: { model: string; topic?: string }) => Promise<void>;
  stop: () => void;
}

/** The server allows 10 AI requests per minute, so start one every 7 seconds at most. */
export const REQUEST_GAP_MS = 7_000;
const LIMIT_WAIT_SECONDS = 60;
const MAX_LIMIT_WAITS = 3;
const MAX_FAILURES_IN_A_ROW = 3;
/** Move on when Gemini keeps returning only duplicates or invalid questions. */
const MAX_EMPTY_BATCHES = 3;
/** Problems that retrying cannot fix. */
const FATAL_CODES = ['ai_bad_key', 'ai_forbidden', 'ai_bad_model', 'ai_disabled', 'forbidden', 'unauthorized', 'validation'];

/**
 * Generates any number of drafts by sending Gemini requests one batch at a time.
 * Rejected questions are replaced, rate limits are waited out, and it can be stopped.
 */
export function useGenerationRun(batchSize: number, onProgress: () => void): GenerationRun {
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState(0);
  const [total, setTotal] = useState(0);
  const [rejected, setRejected] = useState<GenerationRun['rejected']>([]);
  const [message, setMessage] = useState<string | null>(null);
  const stopRef = useRef(false);

  // Leaving the Admin page stops the run.
  useEffect(() => {
    stopRef.current = false;
    return () => {
      stopRef.current = true;
    };
  }, []);

  const start = useCallback<GenerationRun['start']>(
    async (jobs, { model, topic }) => {
      const wanted = jobs.reduce((sum, job) => sum + job.count, 0);
      let added = 0;
      let failures = 0;
      let nextRequestAt = 0;
      let ending: string | null = null;
      stopRef.current = false;
      setRunning(true);
      setStopping(false);
      setCreated(0);
      setTotal(wanted);
      setRejected([]);
      setMessage(null);

      /** Waits, but returns early when stopped. */
      const waitUntil = async (time: number): Promise<void> => {
        while (!stopRef.current && Date.now() < time) await new Promise((resolve) => window.setTimeout(resolve, 250));
      };

      for (const job of jobs) {
        const name = findExam(job.examId)?.name ?? `${CATEGORY_LABELS[job.category]} · ${DIFFICULTY_LABELS[job.difficulty]}`;
        let remaining = job.count;
        let emptyBatches = 0;
        let limitWaits = 0;
        while (remaining > 0 && emptyBatches < MAX_EMPTY_BATCHES && !ending) {
          setLabel(name);
          await waitUntil(nextRequestAt);
          if (stopRef.current) break;
          nextRequestAt = Date.now() + REQUEST_GAP_MS;
          try {
            const response = await api.admin.generate({
              category: job.category,
              examId: job.examId,
              difficulty: job.difficulty,
              count: Math.min(remaining, batchSize),
              topic,
              model,
            });
            remaining -= response.created.length;
            added += response.created.length;
            emptyBatches = response.created.length === 0 ? emptyBatches + 1 : 0;
            failures = 0;
            limitWaits = 0;
            setCreated(added);
            if (response.rejected.length > 0) setRejected((list) => [...list, ...response.rejected]);
            onProgress();
          } catch (err) {
            if (err instanceof ApiError && err.status === 429) {
              limitWaits += 1;
              if (limitWaits > MAX_LIMIT_WAITS) {
                ending = 'The Gemini limit is still reached. Try another model, or try again later.';
              } else {
                setLabel(`Gemini limit reached, retrying in ${LIMIT_WAIT_SECONDS} seconds (${name})`);
                await waitUntil(Date.now() + LIMIT_WAIT_SECONDS * 1000);
              }
              continue;
            }
            failures += 1;
            if ((err instanceof ApiError && FATAL_CODES.includes(err.code)) || failures >= MAX_FAILURES_IN_A_ROW) {
              ending = err instanceof Error ? err.message : 'Something went wrong.';
            }
          }
        }
        if (stopRef.current || ending) break;
      }

      const summary = `${added} of ${wanted} draft${wanted === 1 ? '' : 's'} added.`;
      if (ending) setMessage(`${summary} Stopped: ${ending}`);
      else if (stopRef.current) setMessage(`${summary} Stopped.`);
      else if (added < wanted) setMessage(`${summary} Gemini kept repeating questions for the rest. Try another model or a topic.`);
      else setMessage(`${summary} Open the Review tab to approve them.`);
      setRunning(false);
      setStopping(false);
      onProgress();
    },
    [batchSize, onProgress],
  );

  const stop = useCallback(() => {
    stopRef.current = true;
    setStopping(true);
  }, []);

  return { running, stopping, label, created, total, rejected, message, start, stop };
}
