import type {
  HistoryFilter,
  QuizHistoryStats,
} from '../../data/quiz/history';

/** Landing-page progress cards. */
export class QuizProgressView {
  private readonly completed: HTMLElement | null;
  private readonly correct: HTMLElement | null;
  private readonly wrong: HTMLElement | null;
  private readonly accuracy: HTMLElement | null;

  constructor(
    onOpen: (filter: HistoryFilter) => void,
    signal: AbortSignal,
  ) {
    this.completed = document.querySelector('[data-quiz-progress-completed]');
    this.correct = document.querySelector('[data-quiz-progress-correct]');
    this.wrong = document.querySelector('[data-quiz-progress-wrong]');
    this.accuracy = document.querySelector('[data-quiz-progress-accuracy]');

    document
      .querySelectorAll<HTMLButtonElement>('[data-quiz-history-open]')
      .forEach((button) => {
        button.addEventListener(
          'click',
          () => {
            const filter = button.dataset.quizHistoryOpen as
              | HistoryFilter
              | undefined;
            if (filter) onOpen(filter);
          },
          { signal },
        );
      });
  }

  render(stats: QuizHistoryStats): void {
    if (this.completed) {
      this.completed.textContent = String(stats.completed);
    }
    if (this.correct) {
      this.correct.textContent = String(stats.correct);
    }
    if (this.wrong) {
      this.wrong.textContent = String(stats.wrong);
    }
    if (this.accuracy) {
      this.accuracy.textContent = `${stats.accuracy}%`;
    }
  }
}
