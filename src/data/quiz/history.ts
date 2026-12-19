import { quizModes } from './modes';
import type { QuizModeId } from './modes';
import { QUIZ_TYPE_LABELS, QUIZ_TYPE_ORDER } from './types';
import type { QuizQuestion, QuizQuestionType } from './types';

export type HistoryFilter = 'all' | 'correct' | 'wrong' | 'accuracy';

export interface QuizHistoryItemSnapshot {
  /** 0-based index in the session. */
  index: number;
  question: QuizQuestion;
  selected: string[];
}

export interface QuizHistoryRecord {
  id: string;
  finishedAt: number;
  mode: QuizModeId;
  bankId: string;
  correctCount: number;
  answeredCount: number;
  durationMs: number;
  byType: Record<QuizQuestionType, number>;
  /** Full snapshots of wrong questions, so history detail works offline. */
  wrong: QuizHistoryItemSnapshot[];
  /** Full snapshots of correct questions for the result review filters. */
  correct: QuizHistoryItemSnapshot[];
  /** Questions without a submitted answer when a timed session ends. */
  unanswered?: QuizHistoryItemSnapshot[];
  timedOut?: boolean;
}

export interface QuizHistoryStats {
  completed: number;
  correct: number;
  wrong: number;
  accuracy: number;
}

const MAX_RECORDS = 120;
// Base64 + gzip stays well below the typical 5 MB localStorage quota; this
// guard also keeps older browsers that fall back to raw JSON from filling it.
const MAX_STORAGE_CHARS = 2_000_000;

function storageKey(bankId: string): string {
  return `quiz:history:${bankId}:v1`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canCompress(): boolean {
  return (
    typeof CompressionStream !== 'undefined' &&
    typeof DecompressionStream !== 'undefined'
  );
}

async function encodeHistory(json: string): Promise<string> {
  if (!canCompress()) return json;

  const stream = new Blob([json])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return `gzip:${bytesToBase64(new Uint8Array(buffer))}`;
}

async function decodeHistory(value: string): Promise<string> {
  if (!value.startsWith('gzip:')) return value;
  if (!canCompress()) {
    throw new Error('当前浏览器不支持解压练习记录');
  }

  const bytes = base64ToBytes(value.slice(5));
  const stream = new Blob([bytes.buffer as ArrayBuffer])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

function filterSnapshots(value: unknown): QuizHistoryItemSnapshot[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) =>
      item &&
      typeof item.index === 'number' &&
      Boolean(item.question) &&
      Array.isArray(item.selected),
  );
}

function isHistoryRecord(value: unknown): value is QuizHistoryRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<QuizHistoryRecord>;
  return (
    typeof record.id === 'string' &&
    typeof record.finishedAt === 'number' &&
    typeof record.correctCount === 'number' &&
    typeof record.answeredCount === 'number' &&
    Array.isArray(record.wrong)
  );
}

function normalizeRecord(record: QuizHistoryRecord): QuizHistoryRecord {
  const byType: Record<QuizQuestionType, number> = {
    single: 0,
    multiple: 0,
    judge: 0,
  };

  for (const type of QUIZ_TYPE_ORDER) {
    const value = record.byType?.[type];
    byType[type] = typeof value === 'number' && value > 0 ? value : 0;
  }

  return {
    ...record,
    durationMs:
      typeof record.durationMs === 'number' && record.durationMs >= 0
        ? record.durationMs
        : 0,
    byType,
    wrong: filterSnapshots(record.wrong),
    correct: filterSnapshots(record.correct),
    unanswered: filterSnapshots(record.unanswered),
    timedOut: record.timedOut === true,
  };
}

export async function readHistory(
  bankId: string,
): Promise<QuizHistoryRecord[]> {
  if (typeof localStorage === 'undefined') return [];

  const raw = localStorage.getItem(storageKey(bankId));
  if (!raw) return [];

  try {
    const json = await decodeHistory(raw);
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data)) return [];

    return data
      .filter(isHistoryRecord)
      .map(normalizeRecord)
      .sort((a, b) => b.finishedAt - a.finishedAt);
  } catch (error) {
    console.warn('[quiz] failed to read history', error);
    return [];
  }
}

async function writeHistory(
  bankId: string,
  records: QuizHistoryRecord[],
): Promise<void> {
  if (typeof localStorage === 'undefined') return;

  let list = records
    .slice()
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .slice(0, MAX_RECORDS);

  while (true) {
    const encoded = await encodeHistory(JSON.stringify(list));

    if (encoded.length > MAX_STORAGE_CHARS && list.length > 1) {
      list = list.slice(0, Math.max(1, Math.floor(list.length / 2)));
      continue;
    }

    try {
      localStorage.setItem(storageKey(bankId), encoded);
      return;
    } catch (error) {
      if (list.length <= 1) throw error;
      list = list.slice(0, Math.max(1, Math.floor(list.length / 2)));
    }
  }
}

const writeQueues = new Map<string, Promise<void>>();

/** Append in order and compress the whole history atomically. */
export function appendHistory(
  bankId: string,
  record: QuizHistoryRecord,
): Promise<void> {
  const previous = writeQueues.get(bankId) ?? Promise.resolve();

  const next = previous.catch(() => {}).then(async () => {
    const records = await readHistory(bankId);
    records.unshift(record);
    await writeHistory(bankId, records);
  });

  writeQueues.set(bankId, next);
  void next
    .finally(() => {
      if (writeQueues.get(bankId) === next) {
        writeQueues.delete(bankId);
      }
    })
    .catch(() => {});
  return next;
}

export function summarizeHistory(
  records: QuizHistoryRecord[],
): QuizHistoryStats {
  let completed = 0;
  let correct = 0;

  for (const record of records) {
    completed += Math.max(0, record.answeredCount);
    correct += Math.max(0, record.correctCount);
  }

  const safeCompleted = completed;
  const safeCorrect = Math.min(correct, safeCompleted);

  return {
    completed: safeCompleted,
    correct: safeCorrect,
    wrong: Math.max(0, safeCompleted - safeCorrect),
    accuracy: safeCompleted
      ? Math.round((safeCorrect / safeCompleted) * 100)
      : 0,
  };
}

export function filterHistory(
  records: QuizHistoryRecord[],
  filter: HistoryFilter,
): QuizHistoryRecord[] {
  switch (filter) {
    case 'correct':
      return records.filter((record) => record.correctCount > 0);
    case 'wrong':
      return records.filter(
        (record) => record.answeredCount > record.correctCount,
      );
    case 'accuracy':
    case 'all':
    default:
      return records;
  }
}

export function historyFilterTitle(filter: HistoryFilter): string {
  switch (filter) {
    case 'correct':
      return '正确题目';
    case 'wrong':
      return '错误题目';
    case 'accuracy':
      return '正答率';
    case 'all':
    default:
      return '已完成题目';
  }
}

export function historyAccuracy(record: QuizHistoryRecord): number {
  return record.answeredCount > 0
    ? Math.round((record.correctCount / record.answeredCount) * 100)
    : 0;
}

export function historyModeTitle(mode: QuizModeId): string {
  return quizModes.find((item) => item.id === mode)?.title ?? '练习';
}

export function historyQuestionMix(record: QuizHistoryRecord): string {
  const parts = QUIZ_TYPE_ORDER.filter(
    (type) => record.byType[type] > 0,
  ).map((type) => `${QUIZ_TYPE_LABELS[type]} ${record.byType[type]}`);

  return parts.join(' · ') || '—';
}

export function formatHistoryTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString('zh-CN');
  }
}
