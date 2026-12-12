import type { QuizQuestion } from './types';

const WRONG_BOOK_PREFIX = 'quiz:wrong-book:';
const CURSOR_PREFIX = 'quiz:cursor:';
const MAX_WRONG_ENTRIES = 300;

export interface WrongBookEntry {
  question: QuizQuestion;
  wrongCount: number;
  /** Consecutive correct answers; two in a row move the question out. */
  correctStreak: number;
  updatedAt: number;
}

function read<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage can be full or blocked; practice should still work. */
  }
}

function isWrongBookEntry(value: unknown): value is WrongBookEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<WrongBookEntry>;
  return Boolean(entry.question) && typeof entry.question?.id === 'string';
}

function normalizeEntry(entry: WrongBookEntry): WrongBookEntry {
  return {
    question: entry.question,
    wrongCount:
      typeof entry.wrongCount === 'number' && entry.wrongCount > 0
        ? entry.wrongCount
        : 1,
    correctStreak:
      typeof entry.correctStreak === 'number' && entry.correctStreak > 0
        ? entry.correctStreak
        : 0,
    updatedAt:
      typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
  };
}

/** Most-wrong and most-recent first. */
export function readWrongBook(bankId: string): WrongBookEntry[] {
  const stored = read<unknown>(`${WRONG_BOOK_PREFIX}${bankId}`, []);
  if (!Array.isArray(stored)) return [];

  return stored
    .filter(isWrongBookEntry)
    .map(normalizeEntry)
    .sort(
      (a, b) =>
        b.wrongCount - a.wrongCount || b.updatedAt - a.updatedAt,
    );
}

function saveWrongBook(bankId: string, entries: WrongBookEntry[]): void {
  write(
    `${WRONG_BOOK_PREFIX}${bankId}`,
    entries
      .slice()
      .sort(
        (a, b) =>
          b.wrongCount - a.wrongCount || b.updatedAt - a.updatedAt,
      )
      .slice(0, MAX_WRONG_ENTRIES),
  );
}

export function getWrongBookCount(bankId: string): number {
  return readWrongBook(bankId).length;
}

export function recordWrongAnswer(
  bankId: string,
  question: QuizQuestion,
): void {
  const entries = readWrongBook(bankId);
  const existing = entries.find((entry) => entry.question.id === question.id);
  const now = Date.now();

  if (existing) {
    existing.question = question;
    existing.wrongCount += 1;
    existing.correctStreak = 0;
    existing.updatedAt = now;
  } else {
    entries.push({
      question,
      wrongCount: 1,
      correctStreak: 0,
      updatedAt: now,
    });
  }

  saveWrongBook(bankId, entries);
}

export function recordCorrectAnswer(
  bankId: string,
  questionId: string,
): void {
  const entries = readWrongBook(bankId);
  const existing = entries.find((entry) => entry.question.id === questionId);
  if (!existing) return;

  existing.correctStreak += 1;
  existing.updatedAt = Date.now();

  if (existing.correctStreak >= 2) {
    saveWrongBook(
      bankId,
      entries.filter((entry) => entry.question.id !== questionId),
    );
    return;
  }

  saveWrongBook(bankId, entries);
}

export function getSequentialCursor(bankId: string): number {
  const stored = read<unknown>(`${CURSOR_PREFIX}${bankId}`, 0);
  return typeof stored === 'number' && Number.isFinite(stored) && stored >= 0
    ? Math.floor(stored)
    : 0;
}

export function setSequentialCursor(bankId: string, index: number): void {
  write(`${CURSOR_PREFIX}${bankId}`, Math.max(0, Math.floor(index)));
}

const AUTO_NEXT_KEY = 'quiz:auto-next';

/** Whether a correct answer should advance automatically. */
export function getAutoNext(): boolean {
  return read<unknown>(AUTO_NEXT_KEY, false) === true;
}

export function setAutoNext(value: boolean): void {
  write(AUTO_NEXT_KEY, value);
}
