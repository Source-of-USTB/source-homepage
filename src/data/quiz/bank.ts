import type {
  QuizBankManifest,
  QuizChunkMeta,
  QuizQuestionType,
} from './types';

/** Find the chunk that owns a global question index. */
export function findChunkForIndex(
  manifest: QuizBankManifest,
  index: number,
): QuizChunkMeta | undefined {
  return manifest.chunks.find(
    (chunk) => index >= chunk.start && index < chunk.start + chunk.count,
  );
}

/** Chunks that contain at least one question of the given type. */
export function getChunksByType(
  manifest: QuizBankManifest,
  type: QuizQuestionType,
): QuizChunkMeta[] {
  return manifest.chunks.filter((chunk) => chunk.byType[type] > 0);
}
