import manifest from './xigai/manifest.json';
import type { QuizBank, QuizBankManifest } from '../types';

export const xigaiBank: QuizBank = {
  id: 'xigai',
  title: '习概题库',
  description: '习近平新时代中国特色社会主义思想概论题库，含单选、多选、判断题及解析。',
  manifest: manifest as QuizBankManifest,
};
