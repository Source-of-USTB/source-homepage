import { findChunkForIndex, getChunksByType } from './bank';
import { loadBankChunk, prefetchBankChunk } from './loader';
import {
  QUIZ_SESSION_SIZE,
  QUIZ_TYPE_ORDER,
} from './types';
import type {
  QuizBank,
  QuizBankManifest,
  QuizQuestion,
  QuizQuestionType,
} from './types';

export interface QuestionLocation {
  file: string;
  /** Offset inside the chunk. */
  offset: number;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeIndex(index: number, total: number): number {
  return ((index % total) + total) % total;
}

/** Map a sequential range to chunk locations without loading the questions. */
export function buildSequentialPlan(
  manifest: QuizBankManifest,
  startIndex: number,
  size = QUIZ_SESSION_SIZE,
): QuestionLocation[] {
  if (manifest.total <= 0) return [];

  const start = normalizeIndex(startIndex, manifest.total);
  const count = Math.min(size, manifest.total);
  const locations: QuestionLocation[] = [];

  for (let i = 0; i < count; i += 1) {
    const globalIndex = (start + i) % manifest.total;
    const chunk = findChunkForIndex(manifest, globalIndex);
    if (!chunk) {
      throw new Error('题库清单不完整，找不到题目所在分块');
    }
    locations.push({
      file: chunk.file,
      offset: globalIndex - chunk.start,
    });
  }

  return locations;
}

/**
 * Load a sequential session. Usually this touches one chunk; when the range
 * crosses a chunk boundary it touches two.
 */
export async function loadSequentialQuestions(
  bank: QuizBank,
  startIndex: number,
  size = QUIZ_SESSION_SIZE,
): Promise<QuizQuestion[]> {
  const plan = buildSequentialPlan(bank.manifest, startIndex, size);
  const files = [...new Set(plan.map((location) => location.file))];
  const loaded = await Promise.all(
    files.map((file) => loadBankChunk(bank.id, file)),
  );
  const chunks = new Map(files.map((file, index) => [file, loaded[index]]));

  return plan.map(({ file, offset }) => {
    const question = chunks.get(file)?.[offset];
    if (!question) {
      throw new Error('题库分块内容不完整');
    }
    return question;
  });
}

/** Prefetch the chunk that the next sequential session will start in. */
export function prefetchSequentialNext(
  bank: QuizBank,
  nextStart: number,
): void {
  if (bank.manifest.total <= 0) return;

  const chunk = findChunkForIndex(
    bank.manifest,
    normalizeIndex(nextStart, bank.manifest.total),
  );
  if (chunk) {
    prefetchBankChunk(bank.id, chunk.file);
  }
}

/** Proportional type targets using the largest remainder method. */
function distributeTypes(
  manifest: QuizBankManifest,
  size: number,
): Record<QuizQuestionType, number> {
  if (manifest.total <= 0) {
    return { single: 0, multiple: 0, judge: 0 };
  }

  const safeSize = Math.min(size, manifest.total);
  const exact = QUIZ_TYPE_ORDER.map(
    (type) => (manifest.byType[type] / manifest.total) * safeSize,
  );
  const items = QUIZ_TYPE_ORDER.map((type, index) => ({
    type,
    count: Math.floor(exact[index]),
    remainder: exact[index] - Math.floor(exact[index]),
  }));

  let assigned = items.reduce((sum, item) => sum + item.count, 0);
  const byRemainder = [...items].sort((a, b) => b.remainder - a.remainder);
  let cursor = 0;
  let guard = 0;

  while (assigned < safeSize && guard < safeSize * 4) {
    const item = byRemainder[cursor % byRemainder.length];
    if (item.count < manifest.byType[item.type]) {
      item.count += 1;
      assigned += 1;
    }
    cursor += 1;
    guard += 1;
  }

  const targets: Record<QuizQuestionType, number> = {
    single: 0,
    multiple: 0,
    judge: 0,
  };
  for (const item of items) {
    targets[item.type] = Math.min(item.count, manifest.byType[item.type]);
  }
  return targets;
}

async function pickQuestionsOfType(
  bank: QuizBank,
  type: QuizQuestionType,
  target: number,
): Promise<QuizQuestion[]> {
  if (target <= 0) return [];

  const chunks = shuffle(getChunksByType(bank.manifest, type));
  const picked: QuizQuestion[] = [];
  const usedIds = new Set<string>();

  for (const chunk of chunks) {
    if (picked.length >= target) break;

    const questions = await loadBankChunk(bank.id, chunk.file);
    const pool = shuffle(
      questions.filter(
        (question) => question.type === type && !usedIds.has(question.id),
      ),
    );

    for (const question of pool) {
      if (picked.length >= target) break;
      picked.push(question);
      usedIds.add(question.id);
    }
  }

  return picked;
}

/**
 * Random sessions load at most one chunk per type in the common case, then
 * shuffle the mixed result so the practice order is not grouped by type.
 */
export async function loadRandomQuestions(
  bank: QuizBank,
  size = QUIZ_SESSION_SIZE,
): Promise<QuizQuestion[]> {
  const targets = distributeTypes(bank.manifest, size);
  const groups = await Promise.all(
    QUIZ_TYPE_ORDER.map((type) =>
      pickQuestionsOfType(bank, type, targets[type]),
    ),
  );
  return shuffle(groups.flat());
}

/** Randomize within each requested type, keeping the type groups in order. */
export async function loadCustomQuestions(
  bank: QuizBank,
  counts: Record<QuizQuestionType, number>,
): Promise<QuizQuestion[]> {
  const groups = await Promise.all(
    QUIZ_TYPE_ORDER.map(async (type) => {
      const count = counts[type];
      if (!Number.isInteger(count) || count < 0 || count > bank.manifest.byType[type]) {
        throw new Error('题型数量超出题库范围');
      }
      const questions = await pickQuestionsOfType(bank, type, count);
      if (questions.length !== count) throw new Error('题库分块内容不完整');
      return questions;
    }),
  );
  return groups.flat();
}
