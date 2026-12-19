/**
 * Quiz domain types shared by pages, data banks, the loader and the practice
 * engine.
 */

export const QUIZ_TYPE_ORDER = ['single', 'multiple', 'judge'] as const;

export type QuizQuestionType = (typeof QUIZ_TYPE_ORDER)[number];

export interface QuizOption {
  /** Option letter, always uppercase, e.g. "A". */
  key: string;
  /** Option text with the original "A. " prefix removed. */
  text: string;
}

export interface QuizQuestion {
  /** Stable id within its bank. */
  id: string;
  type: QuizQuestionType;
  question: string;
  options: QuizOption[];
  /**
   * Correct option keys, sorted ascending.
   * Judge questions use A = 对, B = 错.
   */
  answer: string[];
  /** Optional answer explanation supplied by the bank. */
  explanation?: string;
}

/** One lazily loaded slice of a bank. */
export interface QuizChunkMeta {
  /** Path relative to the bank directory, e.g. "chunks/001.json". */
  file: string;
  /** Global 0-based index of the first question in this chunk. */
  start: number;
  count: number;
  /** Question counts by type inside this chunk. */
  byType: Record<QuizQuestionType, number>;
}

/** Small, eagerly loaded description of a chunked bank. */
export interface QuizBankManifest {
  id: string;
  version: number;
  chunkSize: number;
  total: number;
  byType: Record<QuizQuestionType, number>;
  chunks: QuizChunkMeta[];
}

export interface QuizBank {
  id: string;
  title: string;
  description: string;
  manifest: QuizBankManifest;
}

/** Questions per practice session. */
export const QUIZ_SESSION_SIZE = 20;

export const QUIZ_TYPE_LABELS: Record<QuizQuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  judge: '判断题',
};

/** Compare a selection against the canonical answer, ignoring order/duplicates. */
export function isAnswerCorrect(
  question: QuizQuestion,
  selected: readonly string[],
): boolean {
  const expected = [...question.answer].sort();
  const actual = [...new Set(selected)].sort();

  return (
    expected.length === actual.length &&
    expected.every((key, index) => key === actual[index])
  );
}

/** Format the answer for display, e.g. "D" or "AB". */
export function formatAnswer(question: QuizQuestion): string {
  return question.answer.join('');
}

/** Human-readable selection text, e.g. "A. 农民；B. 工人". */
export function describeSelection(
  question: QuizQuestion,
  selected: readonly string[],
): string {
  if (selected.length === 0) return '未作答';

  return [...selected]
    .sort()
    .map((key) => {
      const option = question.options.find((item) => item.key === key);
      return option ? `${key}. ${option.text}` : key;
    })
    .join('；');
}

/** Human-readable answer text, e.g. "D. 马克思主义中国化时代化". */
export function describeAnswer(question: QuizQuestion): string {
  return describeSelection(question, question.answer);
}
