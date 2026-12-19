import {
  QUIZ_TYPE_LABELS,
  describeAnswer,
  describeSelection,
  formatAnswer,
} from '../../data/quiz/types';
import type { QuizQuestion } from '../../data/quiz/types';
import { playEntrance } from './motion';
import { formatDuration } from './session-utils';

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

export interface QuizReviewItem extends QuizQuestionState {
  /** 0-based index in the session. */
  index: number;
}


export interface QuizResultState {
  correctCount: number;
  answeredCount: number;
  totalCount: number;
  timedOut?: boolean;
  accuracy: number;
  duration: string;
  wrong: QuizReviewItem[];
  /** Fresh session items; history only stores the wrong snapshots. */
  items?: QuizReviewItem[];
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
  /** Persisted practice preference: advance after a correct answer. */
  onAutoNextChange: (enabled: boolean) => void;
}

export interface QuizViewElements {
  loading: HTMLElement;
  loadingText: HTMLElement;
  errorBox: HTMLElement;
  errorText: HTMLElement;
  retryButton: HTMLButtonElement;
  exitButton: HTMLButtonElement;
  autoNext: HTMLInputElement;
  autoNextWrap: HTMLElement;
  countdown: HTMLElement;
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
  explanation: HTMLElement;
  prevButton: HTMLButtonElement;
  submitButton: HTMLButtonElement;
  nextButton: HTMLButtonElement;
  resultCorrect: HTMLElement;
  resultAccuracy: HTMLElement;
  resultTime: HTMLElement;
  resultCompletion: HTMLElement;
  resultEyebrow: HTMLElement;
  resultReview: HTMLElement;
  resultReviewTitle: HTMLElement;
  resultReviewList: HTMLElement;
  resultReviewSummary: HTMLElement;
  resultReviewFilters: HTMLElement;
  resultReviewTable: HTMLElement;
  resultReviewEmpty: HTMLElement;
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
  private readonly onAutoNextChange: (enabled: boolean) => void;
  private resultState: QuizResultState | null = null;
  private resultContext: QuizResultContext | null = null;
  private reviewFilter: 'all' | 'correct' | 'wrong' = 'wrong';

  constructor(root: HTMLElement, options: QuizViewOptions) {
    this.root = root;
    this.landing = must(document, '[data-quiz-landing]');
    this.hint = document.querySelector<HTMLElement>('[data-quiz-hint]');
    this.signal = options.signal;
    this.onOption = options.onOption;
    this.onAutoNextChange = options.onAutoNextChange;

    this.els = {
      loading: must(root, '[data-quiz-loading]'),
      loadingText: must(root, '[data-quiz-loading-text]'),
      errorBox: must(root, '[data-quiz-error]'),
      errorText: must(root, '[data-quiz-error-text]'),
      retryButton: must(root, '[data-quiz-retry]'),
      exitButton: must(root, '[data-quiz-exit]'),
      autoNext: must(root, '[data-quiz-auto-next]'),
      autoNextWrap: must(root, '[data-quiz-auto-next-wrap]'),
      countdown: must(root, '[data-quiz-countdown]'),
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
      explanation: must(root, '[data-quiz-explanation]'),
      prevButton: must(root, '[data-quiz-prev]'),
      submitButton: must(root, '[data-quiz-submit]'),
      nextButton: must(root, '[data-quiz-next]'),
      resultCorrect: must(root, '[data-quiz-result-correct]'),
      resultAccuracy: must(root, '[data-quiz-result-accuracy]'),
      resultTime: must(root, '[data-quiz-result-time]'),
      resultCompletion: must(root, '[data-quiz-result-completion]'),
      resultEyebrow: must(root, '[data-quiz-result-eyebrow]'),
      resultReview: must(root, '[data-quiz-result-review]'),
      resultReviewTitle: must(root, '[data-quiz-result-review-title]'),
      resultReviewList: must(root, '[data-quiz-result-review-list]'),
      resultReviewSummary: must(root, '[data-quiz-result-review-summary]'),
      resultReviewFilters: must(root, '[data-quiz-result-review-filters]'),
      resultReviewTable: must(root, '[data-quiz-result-review-table]'),
      resultReviewEmpty: must(root, '[data-quiz-result-review-empty]'),
      resultPerfect: must(root, '[data-quiz-result-perfect]'),
      retryWrongButton: must(root, '[data-quiz-retry-wrong]'),
      resultTitle: must(root, '[data-quiz-result-title]'),
      restartButton: must(root, '[data-quiz-restart]'),
      backButton: must(root, '[data-quiz-back]'),
    };

    this.els.autoNext.addEventListener(
      'change',
      () => this.onAutoNextChange(this.els.autoNext.checked),
      { signal: this.signal },
    );

    this.els.resultReviewFilters
      .querySelectorAll<HTMLButtonElement>('[data-quiz-review-filter]')
      .forEach((button) => {
        button.addEventListener(
          'click',
          () => {
            const value = button.dataset.quizReviewFilter;
            if (
              value !== 'all' &&
              value !== 'correct' &&
              value !== 'wrong'
            ) {
              return;
            }
            this.reviewFilter = value;
            this.renderReview();
          },
          { signal: this.signal },
        );
      });
  }

  setAutoNext(enabled: boolean): void {
    this.els.autoNext.checked = enabled;
  }

  setAutoNextVisible(visible: boolean): void {
    this.els.autoNextWrap.hidden = !visible;
  }

  setCountdown(seconds: number | null): void {
    const element = this.els.countdown;
    element.hidden = seconds === null;
    element.classList.toggle('is-urgent', seconds !== null && seconds <= 60);
    const text = seconds === null ? '' : `剩余 ${formatDuration(seconds * 1000)}`;
    if (element.textContent !== text) element.textContent = text;
  }

  showPractice(bankTitle: string): void {
    this.landing.hidden = true;
    this.root.hidden = false;
    this.els.loading.hidden = true;
    this.els.errorBox.hidden = true;
    this.els.questionPanel.hidden = true;
    this.els.resultPanel.hidden = true;
    this.els.feedback.hidden = true;
    this.setAutoNextVisible(false);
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
    this.setAutoNextVisible(false);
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
    const explanation = state.question.explanation?.trim();
    this.els.explanation.hidden = !explanation;
    this.els.explanation.textContent = explanation ? `解析：${explanation}` : '';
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
    this.setAutoNextVisible(false);
    this.setProgress(100);
    this.setBarText(
      `答对 ${state.correctCount} / ${state.answeredCount}`,
    );
    this.setModeLabel(`${context.bankTitle} · ${context.modeTitle}`);

    this.els.resultEyebrow.textContent = state.timedOut
      ? '时间到 · 自动结算'
      : context.history ? '历史记录' : '本组完成';
    this.els.resultTitle.textContent = context.history ? '历史成绩' : '练习结果';
    this.els.resultCorrect.textContent = `${state.correctCount} / ${state.answeredCount}`;
    this.els.resultAccuracy.textContent = `${state.accuracy}%`;
    this.els.resultTime.textContent = state.duration;
    const unanswered = Math.max(0, state.totalCount - state.answeredCount);
    this.els.resultCompletion.hidden = unanswered === 0;
    this.els.resultCompletion.textContent = `已作答 ${state.answeredCount} / ${state.totalCount} 题 · 未作答 ${unanswered} 题`;

    this.els.restartButton.hidden = Boolean(context.history);
    this.els.backButton.textContent = context.history ? '返回记录' : '返回题库';
    this.els.resultPerfect.hidden = state.wrong.length !== 0 || unanswered > 0 || state.answeredCount === 0;
    this.els.retryWrongButton.hidden =
      Boolean(context.history) || state.wrong.length === 0;

    this.resultState = state;
    this.resultContext = context;
    this.reviewFilter = state.wrong.length > 0 && unanswered === 0 ? 'wrong' : 'all';
    this.renderReview();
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

  private renderReview(): void {
    const state = this.resultState;
    const context = this.resultContext;
    if (!state || !context) return;

    const all = state.items ?? state.wrong;

    const rows = all.filter((item) =>
      this.reviewFilter === 'all'
        ? true
        : this.reviewFilter === 'correct'
          ? item.correct === true
          : item.correct === false,
    );
    const hasAny = all.length > 0;

    this.els.resultReview.hidden = !hasAny;
    this.els.resultReviewFilters.hidden = !hasAny;
    this.els.resultReviewTitle.textContent = '题目回看';
    this.els.resultReviewSummary.textContent = hasAny
      ? `共 ${rows.length} 题`
      : '';
    this.els.resultReviewTable.hidden = rows.length === 0;
    this.els.resultReviewEmpty.hidden = rows.length > 0 || !hasAny;
    this.els.resultReviewEmpty.textContent =
      this.reviewFilter === 'correct'
        ? '本组没有答对的题目。'
        : this.reviewFilter === 'wrong'
          ? '本组没有错题。'
          : '本组没有题目。';

    this.els.resultReviewList.replaceChildren(
      ...rows.map((item) => this.buildReviewRow(item)),
    );

    this.els.resultReviewFilters
      .querySelectorAll<HTMLButtonElement>('[data-quiz-review-filter]')
      .forEach((button) => {
        const selected =
          button.dataset.quizReviewFilter === this.reviewFilter;
        button.setAttribute('aria-pressed', String(selected));
      });
  }

  private buildReviewRow(item: QuizReviewItem): HTMLTableRowElement {
    const correct = item.correct === true;
    const row = document.createElement('tr');
    row.className = `quiz-review-row ${!item.answered ? 'is-unanswered' : correct ? 'is-correct' : 'is-wrong'}`;

    const indexCell = document.createElement('td');
    indexCell.className = 'quiz-review-table__index';
    const badge = document.createElement('span');
    badge.className = `quiz-review-badge ${!item.answered ? 'is-unanswered' : correct ? 'is-ok' : ''}`.trim();
    badge.textContent = !item.answered ? '未答' : correct ? '对' : '错';
    const number = document.createElement('span');
    number.className = 'quiz-review-table__number';
    number.textContent = String(item.index + 1);
    indexCell.append(badge, number);

    const typeCell = document.createElement('td');
    typeCell.className = 'quiz-review-table__type';
    typeCell.textContent = QUIZ_TYPE_LABELS[item.question.type];

    const promptCell = document.createElement('td');
    promptCell.className = 'quiz-review-table__prompt';
    promptCell.textContent = item.question.question;

    const mineCell = document.createElement('td');
    mineCell.className = 'quiz-review-table__cell quiz-review-table__mine';
    mineCell.dataset.label = '你的答案';
    const mineKey = document.createElement('strong');
    mineKey.className = 'quiz-review-table__keyline';
    mineKey.textContent = item.selected.length
      ? [...item.selected].sort().join('')
      : '未作答';
    const mineText = document.createElement('span');
    mineText.className = 'quiz-review-table__detail';
    mineText.textContent = item.selected.length
      ? describeSelection(item.question, item.selected)
      : '';
    mineCell.append(mineKey, mineText);

    const answerCell = document.createElement('td');
    answerCell.className = 'quiz-review-table__cell quiz-review-table__answer';
    answerCell.dataset.label = '正确答案';
    const answerKey = document.createElement('strong');
    answerKey.className = 'quiz-review-table__keyline';
    answerKey.textContent = formatAnswer(item.question);
    const answerText = document.createElement('span');
    answerText.className = 'quiz-review-table__detail';
    answerText.textContent = describeAnswer(item.question);
    answerCell.append(answerKey, answerText);

    if (item.question.explanation?.trim()) {
      const details = document.createElement('details');
      details.className = 'quiz-review-table__explanation';
      const summary = document.createElement('summary');
      summary.textContent = '答案解析';
      const explanation = document.createElement('p');
      explanation.textContent = item.question.explanation;
      details.append(summary, explanation);
      answerCell.append(details);
    }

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
