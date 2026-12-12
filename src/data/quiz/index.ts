import { maogaiBank } from './banks/maogai';
import type { QuizBank } from './types';

export * from './types';
export { findChunkForIndex, getChunksByType } from './bank';

export { maogaiBank };

/** All registered banks. Add a bank here to make it discoverable. */
export const quizBanks = [maogaiBank] as const;

/** Bank used by the `/quiz` page until a bank picker exists. */
export const defaultQuizBank: QuizBank = maogaiBank;

export function getQuizBank(id: string): QuizBank | undefined {
  return quizBanks.find((bank) => bank.id === id);
}
