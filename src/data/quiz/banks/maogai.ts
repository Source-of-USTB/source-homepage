import manifest from './maogai/manifest.json';
import type { QuizBank, QuizBankManifest } from '../types';

/**
 * 毛概题库。`maogai/` 下的 manifest + chunks 是唯一数据源，练习时按需加载
 * 分块，不在首屏加载整本题库。
 */
export const maogaiBank: QuizBank = {
  id: 'maogai',
  title: 'SourceMaoGai',
  description: '学习通题库整理，覆盖单选、多选与判断题。',
  manifest: manifest as QuizBankManifest,
};
