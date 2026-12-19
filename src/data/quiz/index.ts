import { maogaiBank } from './banks/maogai';
import { xigaiBank } from './banks/xigai';
import type { QuizBank } from './types';

export * from './types';
export { findChunkForIndex, getChunksByType } from './bank';

export { maogaiBank, xigaiBank };

/** All registered banks. Add a bank here to make it discoverable. */
export const quizBanks = [maogaiBank, xigaiBank] as const;

/** Legacy bank used as the controller fallback. */
export const defaultQuizBank: QuizBank = maogaiBank;

export function getQuizBank(id: string): QuizBank | undefined {
  return quizBanks.find((bank) => bank.id === id);
}
