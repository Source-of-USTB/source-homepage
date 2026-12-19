import { quizModes } from '../../data/quiz/modes';
import type { QuizModeId } from '../../data/quiz/modes';
import type { QuizHistoryRecord } from '../../data/quiz/history';
import type { QuizQuestion } from '../../data/quiz/types';

export function normalizeCursor(index: number, total: number): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

export function modeTitle(mode: QuizModeId): string {
  return quizModes.find((item) => item.id === mode)?.title ?? '练习';
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export interface HistoryRecordSource {
  question: QuizQuestion;
  selected: string[];
  correct: boolean | null;
}

export interface HistoryWrongSource extends HistoryRecordSource {
  index: number;
}

export interface BuildHistoryRecordInput {
  bankId: string;
  mode: QuizModeId;
  correctCount: number;
  answeredCount: number;
  durationMs: number;
  items: HistoryRecordSource[];
  wrong: HistoryWrongSource[];
  timedOut?: boolean;
}

export function buildHistoryRecord(
  input: BuildHistoryRecordInput,
): QuizHistoryRecord {
  const byType = { single: 0, multiple: 0, judge: 0 };
  for (const item of input.items) {
    byType[item.question.type] += 1;
  }

  const correct = input.items.flatMap((item, index) =>
    item.correct === true
      ? [
          {
            index,
            question: item.question,
            selected: item.selected,
          },
        ]
      : [],
  );
  const unanswered = input.items.flatMap((item, index) =>
    item.correct === null ? [{ index, question: item.question, selected: [] }] : [],
  );

  const finishedAt = Date.now();
  return {
    id: `${finishedAt}-${Math.random().toString(36).slice(2, 8)}`,
    finishedAt,
    mode: input.mode,
    bankId: input.bankId,
    correctCount: input.correctCount,
    answeredCount: input.answeredCount,
    durationMs: Math.max(0, input.durationMs),
    byType,
    wrong: input.wrong.map(({ index, question, selected }) => ({
      index,
      question,
      selected,
    })),
    correct,
    ...(unanswered.length > 0 ? { unanswered } : {}),
    ...(input.timedOut ? { timedOut: true } : {}),
  };
}
