import type { QuizQuestionState } from './view';

export interface QuizKeyboardContext {
  historyMode: boolean;
  sessionActive: boolean;
  rootHidden: boolean;
  resultVisible: boolean;
  currentItem: () => QuizQuestionState | null;
  exit: () => void;
  prev: () => void;
  next: () => void;
  grade: () => void;
  select: (key: string) => void;
}

/** Keyboard shortcuts for practice and history views. */
export function handleQuizKeydown(
  event: KeyboardEvent,
  context: QuizKeyboardContext,
): void {
  const key = event.key.toLowerCase();

  if (context.historyMode) {
    if (key === 'escape') {
      event.preventDefault();
      context.exit();
    }
    return;
  }

  if (
    !context.sessionActive ||
    context.rootHidden ||
    context.resultVisible
  ) {
    return;
  }

  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
    return;
  }

  if (key === 'escape') {
    event.preventDefault();
    context.exit();
    return;
  }

  if (key === 'arrowleft') {
    event.preventDefault();
    context.prev();
    return;
  }

  if (key === 'arrowright') {
    event.preventDefault();
    context.next();
    return;
  }

  const item = context.currentItem();
  if (!item) return;

  if (key === 'enter') {
    const focusedButton = target?.closest('button');
    if (focusedButton && !focusedButton.disabled) return;
    event.preventDefault();
    if (item.answered) {
      context.next();
    } else if (item.question.type === 'multiple') {
      context.grade();
    }
    return;
  }

  if (/^[a-z]$/.test(key)) {
    const optionKey = key.toUpperCase();
    if (item.question.options.some((option) => option.key === optionKey)) {
      event.preventDefault();
      context.select(optionKey);
    }
  }
}
