/** Practice modes shown on the quiz landing page. */
import type { QuizQuestionType } from './types';

export type QuizModeId = 'sequential' | 'random' | 'wrong-book' | 'custom';
export type QuizModeIcon = 'list' | 'shuffle' | 'repeat' | 'sliders';

export interface QuizCustomSettings {
  counts: Record<QuizQuestionType, number>;
  /** Zero means no time limit. */
  minutes: number;
}

export interface QuizMode {
  id: QuizModeId;
  title: string;
  description: string;
  icon: QuizModeIcon;
}

export const quizModes: QuizMode[] = [
  {
    id: 'sequential',
    title: '顺序练习',
    description: '从头来一遍。',
    icon: 'list',
  },
  {
    id: 'random',
    title: '随机抽取',
    description: '随机进行题库抽取。',
    icon: 'shuffle',
  },
  {
    id: 'wrong-book',
    title: '错题本',
    description: '进行错题复习。',
    icon: 'repeat',
  },
  {
    id: 'custom',
    title: '自定义',
    description: '选择题量及练习时限。',
    icon: 'sliders',
  },
];
