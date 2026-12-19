/**
 * Quiz practice bootstrap.
 *
 * Keeps a single controller instance across Astro ClientRouter navigations and
 * recreates it when a quiz bank's DOM is swapped in.
 */
import { QuizPractice } from './quiz/controller';

let app: QuizPractice | null = null;

function init(): void {
  const root = document.querySelector<HTMLElement>('[data-quiz-practice]');

  if (!root) {
    app?.destroy();
    app = null;
    return;
  }

  if (app?.root === root) return;

  app?.destroy();

  try {
    app = new QuizPractice(root);
  } catch (error) {
    console.error('[quiz] initialization failed', error);
    app = null;
  }
}

function destroy(): void {
  app?.destroy();
  app = null;
}

if (!(window as any).__quizPracticeInitialized) {
  (window as any).__quizPracticeInitialized = true;
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:before-swap', destroy);
}

init();
