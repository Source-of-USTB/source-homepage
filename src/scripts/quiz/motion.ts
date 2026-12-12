/**
 * Restartable entrance animations for quiz view switches.
 *
 * The class names are defined in `src/styles/quiz-practice.css`; keeping the
 * remove/reflow/add sequence here makes question, result and history switches
 * behave consistently.
 */
const ENTRANCE_CLASSES = [
  'quiz-enter-up',
  'quiz-enter-next',
  'quiz-enter-prev',
] as const;

type QuizEntrance = (typeof ENTRANCE_CLASSES)[number];

export function playEntrance(
  element: HTMLElement,
  className: QuizEntrance,
): void {
  for (const name of ENTRANCE_CLASSES) {
    element.classList.remove(name);
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  // Force a reflow so re-adding the same entrance class restarts it.
  void element.offsetWidth;
  element.classList.add(className);
}
