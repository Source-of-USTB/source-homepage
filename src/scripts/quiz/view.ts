import {
  QUIZ_TYPE_LABELS,
  QUIZ_TYPE_ORDER,
  describeAnswer,
  describeSelection,
  formatAnswer,
} from '../../data/quiz/types';
import type { QuizQuestion } from '../../data/quiz/types';
import { playEntrance } from './motion';

export interface QuizQuestionState {
  question: QuizQuestion;
  selected: string[];
  answered: boolean;
  correct: boolean | null;
}

export interface QuizQuestionContext {
  bankTitle: string;
  modeTitle: string;
  /** 0-based index in the session. */
  index: number;
  total: number;
  correctCount: number;
  answeredCount: number;
}

export interface QuizActionState {
  answered: boolean;
  isMultiple: boolean;
  isLast: boolean;
  selectedCount: number;
  index: number;
}

export interface QuizWrongItem extends QuizQuestionState {
  /** 0-based index in the session. */
  index: number;
}

export interface QuizResultState {
  correctCount: number;
  answeredCount: number;
  accuracy: number;
  duration: string;
  wrong: QuizWrongItem[];
}

export interface QuizResultContext {
  bankTitle: string;
  modeTitle: string;
  /** Read-only historical result, not a freshly finished session. */
  history?: boolean;
}

export interface QuizViewOptions {
  signal: AbortSignal;
  /** Called when an option button is clicked. */
  onOption: (key: string) => void;
}

export interface QuizViewElements {
  loading: HTMLElement;
  loadingText: HTMLElement;
  errorBox: HTMLElement;
  errorText: HTMLElement;
  retryButton: HTMLButtonElement;
  exitButton: HTMLButtonElement;
  questionPanel: HTMLElement;
  resultPanel: HTMLElement;
  modeLabel: HTMLElement;
  progressText: HTMLElement;
  progressRoot: HTMLElement;
  progressBar: HTMLElement;
  net: HTMLElement;
  typeBadge: HTMLElement;
  position: HTMLElement;
  prompt: HTMLElement;
  options: HTMLElement;
  feedback: HTMLElement;
  feedbackText: HTMLElement;
  answerText: HTMLElement;
  prevButton: HTMLButtonElement;
  submitButton: HTMLButtonElement;
  nextButton: HTMLButtonElement;
  resultCorrect: HTMLElement;
  resultAccuracy: HTMLElement;
  resultTime: HTMLElement;
  resultEyebrow: HTMLElement;
  resultWrong: HTMLElement;
  resultWrongList: HTMLElement;
  resultWrongSummary: HTMLElement;
  resultPerfect: HTMLElement;
  retryWrongButton: HTMLButtonElement;
  resultTitle: HTMLElement;
  restartButton: HTMLButtonElement;
  backButton: HTMLButtonElement;
}

function must<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing quiz element: ${selector}`);
  }
  return element;
}

/**
 * Owns the practice DOM: element lookup and all rendering. Session state lives
 * in `QuizPractice`; this class only translates state into the page.
 */
export class QuizView {
  readonly root: HTMLElement;
  readonly landing: HTMLElement;
  readonly hint: HTMLElement | null;
  readonly els: QuizViewElements;

  private readonly signal: AbortSignal;
  private readonly onOption: (key: string) => void;

  constructor(root: HTMLElement, options: QuizViewOptions) {
    this.root = root;
    this.landing = must(document, '[data-quiz-landing]');
    this.hint = document.querySelector<HTMLElement>('[data-quiz-hint]');
    this.signal = options.signal;
    this.onOption = options.onOption;

    this.els = {
      loading: must(root, '[data-quiz-loading]'),
      loadingText: must(root, '[data-quiz-loading-text]'),
      errorBox: must(root, '[data-quiz-error]'),
      errorText: must(root, '[data-quiz-error-text]'),
      retryButton: must(root, '[data-quiz-retry]'),
      exitButton: must(root, '[data-quiz-exit]'),
      questionPanel: must(root, '[data-quiz-question]'),
      resultPanel: must(root, '[data-quiz-result]'),
      modeLabel: must(root, '[data-quiz-mode-label]'),
      progressText: must(root, '[data-quiz-progress-text]'),
      progressRoot: must(root, '[data-quiz-progress]'),
      progressBar: must(root, '[data-quiz-progress-bar]'),
      net: must(root, '[data-quiz-net]'),
      typeBadge: must(root, '[data-quiz-type]'),
      position: must(root, '[data-quiz-position]'),
      prompt: must(root, '[data-quiz-prompt]'),
      options: must(root, '[data-quiz-options]'),
      feedback: must(root, '[data-quiz-feedback]'),
      feedbackText: must(root, '[data-quiz-feedback-text]'),
      answerText: must(root, '[data-quiz-answer]'),
      prevButton: must(root, '[data-quiz-prev]'),
      submitButton: must(root, '[data-quiz-submit]'),
      nextButton: must(root, '[data-quiz-next]'),
      resultCorrect: must(root, '[data-quiz-result-correct]'),
      resultAccuracy: must(root, '[data-quiz-result-accuracy]'),
      resultTime: must(root, '[data-quiz-result-time]'),
      resultEyebrow: must(root, '[data-quiz-result-eyebrow]'),
      resultWrong: must(root, '[data-quiz-result-wrong]'),
      resultWrongList: must(root, '[data-quiz-result-wrong-list]'),
      resultWrongSummary: must(root, '[data-quiz-result-wrong-summary]'),
      resultPerfect: must(root, '[data-quiz-result-perfect]'),
      retryWrongButton: must(root, '[data-quiz-retry-wrong]'),
      resultTitle: must(root, '[data-quiz-result-title]'),
      restartButton: must(root, '[data-quiz-restart]'),
      backButton: must(root, '[data-quiz-back]'),
    };
  }

  showPractice(bankTitle: string): void {
    this.landing.hidden = true;
    this.root.hidden = false;
    this.els.loading.hidden = true;
    this.els.errorBox.hidden = true;
    this.els.questionPanel.hidden = true;
    this.els.resultPanel.hidden = true;
    this.els.feedback.hidden = true;
    this.setProgressVisible(true);
    this.setModeLabel(bankTitle);
    this.setBarText('准备中');
    this.setProgress(0);
    this.scrollTop();
  }

  showLanding(bankTitle: string): void {
    this.root.hidden = true;
    this.landing.hidden = false;
    playEntrance(this.landing, 'quiz-enter-up');
    this.els.loading.hidden = true;
    this.els.errorBox.hidden = true;
    this.els.questionPanel.hidden = true;
    this.els.resultPanel.hidden = true;
    this.els.feedback.hidden = true;
    this.setHint('');
    this.setModeLabel(bankTitle);
    this.setBarText('准备中');
    this.setProgress(0);
    this.scrollTop();
  }

  showLoading(show: boolean): void {
    this.els.loading.hidden = !show;
    if (!show) return;

    this.els.loadingText.textContent = '正在加载题目…';
    this.els.errorBox.hidden = true;
    this.els.questionPanel.hidden = true;
    this.els.resultPanel.hidden = true;
  }

  setLoadingText(text: string): void {
    this.els.loadingText.textContent = text;
  }

  setSlowLoading(): void {
    this.els.loadingText.textContent = '网络较慢，正在加载题库分块…';
  }

  showError(message: string): void {
    this.els.loading.hidden = true;
    this.els.questionPanel.hidden = true;
    this.els.resultPanel.hidden = true;
    this.els.errorBox.hidden = false;
    this.els.errorText.textContent = message;
    this.els.retryButton.hidden = false;
    this.setBarText('加载失败');
  }

  setHint(message: string): void {
    if (!this.hint) return;
    this.hint.textContent = message;
    this.hint.hidden = !message;
  }

  setNetwork(offline: boolean): void {
    this.els.net.hidden = !offline;
    this.els.net.textContent = offline
      ? '当前处于离线状态，将优先使用已缓存的题目。'
      : '';
  }

  setProgress(value: number): void {
    const clamped = Math.max(0, Math.min(100, value));
    this.els.progressBar.style.width = `${clamped}%`;
    this.els.progressRoot.setAttribute(
      'aria-valuenow',
      String(Math.round(clamped)),
    );
  }

  setBarText(text: string): void {
    this.els.progressText.textContent = text;
  }

  setModeLabel(text: string): void {
    this.els.modeLabel.textContent = text;
  }

  setProgressVisible(visible: boolean): void {
    this.els.progressRoot.hidden = !visible;
  }

  isResultVisible(): boolean {
    return !this.root.hidden && !this.els.resultPanel.hidden;
  }

  renderQuestion(
    state: QuizQuestionState,
    context: QuizQuestionContext,
    direction: 'none' | 'next' | 'prev' = 'none',
  ): void {
    this.els.loading.hidden = true;
    this.els.errorBox.hidden = true;
    this.els.resultPanel.hidden = true;
    this.els.questionPanel.hidden = false;

    this.setModeLabel(`${context.bankTitle} · ${context.modeTitle}`);
    this.els.position.textContent = `第 ${context.index + 1} / ${context.total} 题`;
    this.setBarText(
      `答对 ${context.correctCount} / ${context.answeredCount}`,
    );
    this.setProgress(
      ((context.index + 1) / Math.max(1, context.total)) * 100,
    );

    this.els.typeBadge.textContent =
      QUIZ_TYPE_LABELS[state.question.type];
    this.els.prompt.textContent = state.question.question;

    this.renderOptions(state);
    this.renderFeedback(state);
    this.updateActions({
      answered: state.answered,
      isMultiple: state.question.type === 'multiple',
      isLast: context.index === context.total - 1,
      selectedCount: state.selected.length,
      index: context.index,
    });

    playEntrance(
      this.els.questionPanel,
      direction === 'next'
        ? 'quiz-enter-next'
        : direction === 'prev'
          ? 'quiz-enter-prev'
          : 'quiz-enter-up',
    );
    this.focusPrompt();
  }

  renderOptions(state: QuizQuestionState): void {
    const question = state.question;
    this.els.options.replaceChildren();

    for (const option of question.options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiz-option';
      button.dataset.key = option.key;
      button.disabled = state.answered;
      button.setAttribute(
        'aria-pressed',
        String(state.selected.includes(option.key)),
      );

      const key = document.createElement('span');
      key.className = 'quiz-option__key';
      key.textContent = option.key;

      const text = document.createElement('span');
      text.className = 'quiz-option__text';
      text.textContent = option.text;

      button.append(key, text);

      if (state.answered) {
        if (question.answer.includes(option.key)) {
          button.classList.add('is-correct');
        } else if (state.selected.includes(option.key)) {
          button.classList.add('is-wrong');
        }
      } else if (state.selected.includes(option.key)) {
        button.classList.add('is-selected');
      }

      button.addEventListener('click', () => this.onOption(option.key), {
        signal: this.signal,
      });
      this.els.options.append(button);
    }
  }

  renderFeedback(state: QuizQuestionState): void {
    if (!state.answered) {
      this.els.feedback.hidden = true;
      return;
    }

    this.els.feedback.hidden = false;
    this.els.feedback.classList.toggle('is-correct', state.correct === true);
    this.els.feedback.classList.toggle('is-wrong', state.correct === false);
    this.els.feedbackText.textContent = state.correct
      ? '回答正确'
      : '回答错误';
    this.els.answerText.textContent = `正确答案：${describeAnswer(state.question)}`;
  }

  updateActions(state: QuizActionState): void {
    this.els.prevButton.hidden = state.index === 0;
    this.els.prevButton.disabled = state.index === 0;
    this.els.submitButton.hidden = !(state.isMultiple && !state.answered);
    this.els.submitButton.disabled = state.selectedCount === 0;
    this.els.nextButton.hidden = !state.answered;
    this.els.nextButton.textContent = state.isLast ? '查看结果' : '下一题';
  }

  renderResult(
    state: QuizResultState,
    context: QuizResultContext,
  ): void {
    this.els.questionPanel.hidden = true;
    this.els.loading.hidden = true;
    this.els.errorBox.hidden = true;
    this.els.resultPanel.hidden = false;
    this.els.feedback.hidden = true;
    this.setProgress(100);
    this.setBarText(
      `答对 ${state.correctCount} / ${state.answeredCount}`,
    );
    this.setModeLabel(`${context.bankTitle} · ${context.modeTitle}`);

    this.els.resultEyebrow.textContent = context.history
      ? '历史记录'
      : '本组完成';
    this.els.resultTitle.textContent = context.history ? '历史成绩' : '练习结果';
    this.els.resultCorrect.textContent = `${state.correctCount} / ${state.answeredCount}`;
    this.els.resultAccuracy.textContent = `${state.accuracy}%`;
    this.els.resultTime.textContent = state.duration;

    this.els.restartButton.hidden = Boolean(context.history);
    this.els.backButton.textContent = context.history ? '返回记录' : '返回题库';
    this.els.resultWrong.hidden = state.wrong.length === 0;
    this.els.resultPerfect.hidden = state.wrong.length !== 0;
    this.els.resultWrongList.replaceChildren();

    const typeCounts = { single: 0, multiple: 0, judge: 0 };
    for (const item of state.wrong) {
      typeCounts[item.question.type] += 1;
    }
    const typeSummary = QUIZ_TYPE_ORDER.filter(
      (type) => typeCounts[type] > 0,
    )
      .map((type) => `${QUIZ_TYPE_LABELS[type]} ${typeCounts[type]}`)
      .join(' / ');

    this.els.resultWrongSummary.textContent =
      state.wrong.length > 0
        ? `共 ${state.wrong.length} 题${typeSummary ? ` · ${typeSummary}` : ''}`
        : '';

    for (const item of state.wrong) {
      this.els.resultWrongList.append(this.buildWrongRow(item));
    }

    this.els.retryWrongButton.hidden =
      Boolean(context.history) || state.wrong.length === 0;
    playEntrance(this.els.resultPanel, 'quiz-enter-up');
    this.focusResult();
  }

  scrollFeedbackIntoView(): void {
    this.els.feedback.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  }

  private buildWrongRow(item: QuizWrongItem): HTMLTableRowElement {
    const row = document.createElement('tr');
    row.className = 'quiz-wrong-row';

    const indexCell = document.createElement('td');
    indexCell.className = 'quiz-wrong-table__index';
    const badge = document.createElement('span');
    badge.className = 'quiz-wrong-badge';
    badge.textContent = '错';
    const number = document.createElement('span');
    number.className = 'quiz-wrong-table__number';
    number.textContent = String(item.index + 1);
    indexCell.append(badge, number);

    const typeCell = document.createElement('td');
    typeCell.className = 'quiz-wrong-table__type';
    typeCell.textContent = QUIZ_TYPE_LABELS[item.question.type];

    const promptCell = document.createElement('td');
    promptCell.className = 'quiz-wrong-table__prompt';
    promptCell.textContent = item.question.question;

    const mineCell = document.createElement('td');
    mineCell.className = 'quiz-wrong-table__cell quiz-wrong-table__mine';
    mineCell.dataset.label = '你的答案';
    const mineKey = document.createElement('strong');
    mineKey.className = 'quiz-wrong-table__keyline';
    mineKey.textContent = item.selected.length
      ? [...item.selected].sort().join('')
      : '未作答';
    const mineText = document.createElement('span');
    mineText.className = 'quiz-wrong-table__detail';
    mineText.textContent = item.selected.length
      ? describeSelection(item.question, item.selected)
      : '';
    mineCell.append(mineKey, mineText);

    const answerCell = document.createElement('td');
    answerCell.className = 'quiz-wrong-table__cell quiz-wrong-table__answer';
    answerCell.dataset.label = '正确答案';
    const answerKey = document.createElement('strong');
    answerKey.className = 'quiz-wrong-table__keyline';
    answerKey.textContent = formatAnswer(item.question);
    const answerText = document.createElement('span');
    answerText.className = 'quiz-wrong-table__detail';
    answerText.textContent = describeAnswer(item.question);
    answerCell.append(answerKey, answerText);

    row.append(indexCell, typeCell, promptCell, mineCell, answerCell);
    return row;
  }

  private focusPrompt(): void {
    this.els.prompt.focus({ preventScroll: true });
  }

  private focusResult(): void {
    this.els.resultTitle.focus({ preventScroll: true });
  }

  private scrollTop(): void {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}
