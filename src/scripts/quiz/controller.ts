import { defaultQuizBank, getQuizBank } from '../../data/quiz';
import type { QuizCustomSettings, QuizModeId } from '../../data/quiz/modes';
import {
  loadCustomQuestions,
  loadRandomQuestions,
  loadSequentialQuestions,
  prefetchSequentialNext,
} from '../../data/quiz/planner';
import {
  getAutoNext,
  getSequentialCursor,
  readWrongBook,
  recordCorrectAnswer,
  recordWrongAnswer,
  setAutoNext,
  setSequentialCursor,
} from '../../data/quiz/storage';
import {
  appendHistory,
  readHistory,
  summarizeHistory,
} from '../../data/quiz/history';
import type {
  HistoryFilter,
  QuizHistoryRecord,
} from '../../data/quiz/history';
import { QUIZ_SESSION_SIZE, isAnswerCorrect } from '../../data/quiz/types';
import type { QuizBank, QuizQuestion } from '../../data/quiz/types';
import { QuizView } from './view';
import type { QuizActionState, QuizQuestionState } from './view';
import { QuizHistoryView } from './history-view';
import { QuizProgressView } from './progress-view';
import { handleQuizKeydown } from './keyboard';
import {
  buildHistoryRecord,
  formatDuration,
  modeTitle,
  normalizeCursor,
} from './session-utils';
import { warmSequentialChunk } from './warmup';

interface Session {
  mode: QuizModeId;
  items: QuizQuestionState[];
  index: number;
  correctCount: number;
  answeredCount: number;
  startedAt: number;
  deadline: number | null;
  finished: boolean;
  /** Sequential cursor at the start of this session, for advancing it. */
  cursorStart: number | null;
}

/**
 * Practice session controller: owns state, loading, grading and storage.
 * Rendering is delegated to `QuizView`.
 */
export class QuizPractice {
  readonly root: HTMLElement;

  private readonly bank: QuizBank;
  private readonly view: QuizView;
  private readonly historyView: QuizHistoryView;
  private readonly progressView: QuizProgressView;
  private readonly controller = new AbortController();
  private readonly signal = this.controller.signal;

  private session: Session | null = null;
  private currentMode: QuizModeId | null = null;
  private starting = false;
  private startToken = 0;
  private destroyed = false;
  private lastFocusedMode: HTMLButtonElement | null = null;
  private historyMode: 'none' | 'list' | 'detail' = 'none';
  private historyFilter: HistoryFilter = 'all';
  private lastHistoryWrite: Promise<void> = Promise.resolve();
  private autoNext = getAutoNext();
  private autoNextTimer = 0;
  private countdownTimer = 0;
  private customSettings: QuizCustomSettings | null = null;

  constructor(root: HTMLElement) {
    this.root = root;

    const bankId = root.dataset.bankId ?? defaultQuizBank.id;
    this.bank = getQuizBank(bankId) ?? defaultQuizBank;
    this.view = new QuizView(root, {
      signal: this.signal,
      onOption: (key) => this.toggleOption(key),
      onAutoNextChange: (enabled) => this.handleAutoNextChange(enabled),
    });
    this.view.setAutoNext(this.autoNext);
    this.historyView = new QuizHistoryView(root, {
      signal: this.signal,
      onDetail: (record) => this.openHistoryDetail(record),
    });
    this.progressView = new QuizProgressView(
      (filter) => void this.openHistory(filter),
      this.signal,
    );

    this.bind();
    this.updateNetwork();
    warmSequentialChunk(this.bank, () => this.destroyed);
    this.view.setModeLabel(this.bank.title);
    this.view.setBarText('准备中');
    void this.refreshProgress();
  }

  destroy(): void {
    this.destroyed = true;
    this.startToken += 1;
    this.starting = false;
    this.clearAutoNext();
    this.clearCountdown();
    this.controller.abort();
    this.session = null;
  }

  private bind(): void {
    const customDialog = this.bindCustomDialog();
    this.view.landing
      .querySelectorAll<HTMLButtonElement>('[data-quiz-mode]')
      .forEach((button) => {
        const mode = button.dataset.quizMode as QuizModeId | undefined;
        if (!mode) return;

        button.addEventListener(
          'click',
          () => {
            this.lastFocusedMode = button;
            if (mode === 'custom') {
              customDialog.showModal();
            } else {
              void this.start(mode);
            }
          },
          { signal: this.signal },
        );

        if (mode === 'sequential') {
          const prefetch = () => {
            const cursor = normalizeCursor(
              getSequentialCursor(this.bank.id),
              this.bank.manifest.total,
            );
            prefetchSequentialNext(this.bank, cursor);
          };
          button.addEventListener('pointerenter', prefetch, {
            signal: this.signal,
          });
          button.addEventListener('focus', prefetch, { signal: this.signal });
        }
      });

    const els = this.view.els;

    els.retryButton.addEventListener(
      'click',
      () => {
        if (this.historyMode === 'list') {
          void this.openHistory(this.historyFilter);
          return;
        }
        if (this.currentMode) void this.start(this.currentMode);
      },
      { signal: this.signal },
    );
    els.prevButton.addEventListener('click', () => this.goPrev(), {
      signal: this.signal,
    });
    els.submitButton.addEventListener('click', () => this.grade(), {
      signal: this.signal,
    });
    els.nextButton.addEventListener('click', () => this.goNext(), {
      signal: this.signal,
    });
    els.restartButton.addEventListener(
      'click',
      () => {
        if (this.session) void this.start(this.session.mode);
      },
      { signal: this.signal },
    );
    els.retryWrongButton.addEventListener(
      'click',
      () => void this.start('wrong-book'),
      { signal: this.signal },
    );
    els.backButton.addEventListener('click', () => this.backFromResult(), {
      signal: this.signal,
    });
    els.exitButton.addEventListener('click', () => this.exit(), {
      signal: this.signal,
    });

    window.addEventListener('online', () => this.updateNetwork(), {
      signal: this.signal,
    });
    window.addEventListener('offline', () => this.updateNetwork(), {
      signal: this.signal,
    });
    document.addEventListener('keydown', (event) => this.onKeydown(event), {
      signal: this.signal,
    });
    document.addEventListener('visibilitychange', () => this.updateCountdown(), {
      signal: this.signal,
    });
  }

  private bindCustomDialog(): HTMLDialogElement {
    const dialog = this.view.landing.querySelector<HTMLDialogElement>('[data-quiz-custom-dialog]')!;
    const form = dialog.querySelector<HTMLFormElement>('[data-quiz-custom-form]')!;
    const total = dialog.querySelector<HTMLElement>('[data-custom-total]')!;
    const error = dialog.querySelector<HTMLElement>('[data-custom-error]')!;

    const readSettings = (): QuizCustomSettings => {
      const values = new FormData(form);
      return {
        counts: {
          single: Number(values.get('single')),
          multiple: Number(values.get('multiple')),
          judge: Number(values.get('judge')),
        },
        minutes: Number(values.get('minutes')),
      };
    };
    const countQuestions = ({ counts }: QuizCustomSettings) =>
      counts.single + counts.multiple + counts.judge;

    form.addEventListener('input', () => {
      total.textContent = String(countQuestions(readSettings()));
      error.hidden = true;
    }, { signal: this.signal });
    dialog.querySelector('[data-custom-close]')!.addEventListener('click', () => dialog.close(), {
      signal: this.signal,
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const settings = readSettings();
      if (countQuestions(settings) === 0) {
        error.textContent = '请至少选择一道题。';
        error.hidden = false;
        return;
      }

      this.customSettings = settings;
      error.hidden = true;
      dialog.close();
      void this.start('custom');
    }, { signal: this.signal });

    return dialog;
  }

  private handleAutoNextChange(enabled: boolean): void {
    this.autoNext = enabled;
    setAutoNext(enabled);
    this.view.setAutoNext(enabled);
    if (!enabled) this.clearAutoNext();
  }

  private clearAutoNext(): void {
    if (!this.autoNextTimer) return;
    window.clearTimeout(this.autoNextTimer);
    this.autoNextTimer = 0;
  }

  private clearCountdown(): void {
    window.clearInterval(this.countdownTimer);
    this.countdownTimer = 0;
    this.view.setCountdown(null);
  }

  private updateCountdown(): void {
    const session = this.session;
    if (!session || session.finished || session.deadline === null) return;

    const remaining = session.deadline - Date.now();
    if (remaining <= 0) {
      this.finish(true);
      return;
    }
    this.view.setCountdown(Math.ceil(remaining / 1000));
  }

  private canContinue(): boolean {
    const session = this.session;
    if (!session || session.finished) return false;
    if (session.deadline !== null && Date.now() >= session.deadline) {
      this.finish(true);
      return false;
    }
    return true;
  }

  private scheduleAutoNext(
    session: Session,
    item: QuizQuestionState,
  ): void {
    this.clearAutoNext();
    if (!this.autoNext || item.correct !== true) return;

    this.autoNextTimer = window.setTimeout(() => {
      this.autoNextTimer = 0;
      if (this.destroyed || this.session !== session) return;
      if (
        this.currentItem() !== item ||
        !item.answered ||
        item.correct !== true
      ) {
        return;
      }
      this.goNext();
    }, 850);
  }

  private async start(mode: QuizModeId): Promise<void> {
    if (this.starting) return;

    const token = ++this.startToken;
    this.starting = true;
    this.currentMode = mode;
    this.session = null;
    this.historyMode = 'none';
    this.clearAutoNext();
    this.clearCountdown();
    this.historyView.hide();
    this.view.setProgressVisible(true);

    this.view.setHint('');
    this.view.showPractice(this.bank.title);
    this.view.setAutoNextVisible(true);
    this.view.showLoading(true);

    const slowTimer = window.setTimeout(() => {
      if (!this.destroyed && token === this.startToken) {
        this.view.setSlowLoading();
      }
    }, 2500);

    try {
      const session = await this.createSession(mode);
      if (this.destroyed || token !== this.startToken) return;

      if (!session) {
        this.returnToLanding();
        this.view.setHint('错题本还是空的，先去完成几组练习吧。');
        return;
      }

      this.session = session;
      this.view.showLoading(false);
      this.renderCurrent();
      if (session.deadline !== null) {
        this.countdownTimer = window.setInterval(() => this.updateCountdown(), 250);
        this.updateCountdown();
      }

      if (mode === 'sequential' && session.cursorStart !== null) {
        prefetchSequentialNext(
          this.bank,
          session.cursorStart + session.items.length,
        );
      }
    } catch (error) {
      if (this.destroyed || token !== this.startToken) return;
      console.error('[quiz] failed to start session', error);
      this.view.showError(
        '题目加载失败。请重试；弱网下可先联网完成一次练习，缓存对应分块。',
      );
    } finally {
      clearTimeout(slowTimer);
      if (token === this.startToken) {
        this.starting = false;
      }
    }
  }

  private async createSession(mode: QuizModeId): Promise<Session | null> {
    if (mode === 'custom') {
      const settings = this.customSettings;
      if (!settings) throw new Error('缺少自定义练习设置');
      const questions = await loadCustomQuestions(this.bank, settings.counts);
      if (questions.length === 0) throw new Error('至少需要一道题目');
      return this.buildSession(mode, questions, null, settings.minutes);
    }

    if (mode === 'wrong-book') {
      const entries = readWrongBook(this.bank.id);
      if (entries.length === 0) return null;

      return this.buildSession(
        mode,
        entries.slice(0, QUIZ_SESSION_SIZE).map((entry) => entry.question),
        null,
      );
    }

    if (mode === 'sequential') {
      const cursor = normalizeCursor(
        getSequentialCursor(this.bank.id),
        this.bank.manifest.total,
      );
      const questions = await loadSequentialQuestions(
        this.bank,
        cursor,
        QUIZ_SESSION_SIZE,
      );
      return this.buildSession(mode, questions, cursor);
    }

    const questions = await loadRandomQuestions(this.bank, QUIZ_SESSION_SIZE);
    if (questions.length === 0) {
      throw new Error('没有可用的题目');
    }
    return this.buildSession(mode, questions, null);
  }

  private buildSession(
    mode: QuizModeId,
    questions: QuizQuestion[],
    cursorStart: number | null,
    minutes = 0,
  ): Session {
    const startedAt = Date.now();
    return {
      mode,
      items: questions.map((question) => ({
        question,
        selected: [],
        answered: false,
        correct: null,
      })),
      index: 0,
      correctCount: 0,
      answeredCount: 0,
      startedAt,
      deadline: minutes > 0 ? startedAt + minutes * 60_000 : null,
      finished: false,
      cursorStart,
    };
  }

  private currentItem(): QuizQuestionState | null {
    if (!this.session) return null;
    return this.session.items[this.session.index] ?? null;
  }

  private actionState(item: QuizQuestionState): QuizActionState {
    const session = this.session;
    if (!session) {
      throw new Error('没有进行中的练习');
    }
    return {
      answered: item.answered,
      isMultiple: item.question.type === 'multiple',
      isLast: session.index === session.items.length - 1,
      selectedCount: item.selected.length,
      index: session.index,
    };
  }

  private renderCurrent(direction: 'none' | 'next' | 'prev' = 'none'): void {
    const session = this.session;
    if (!session) return;

    const item = session.items[session.index];
    this.view.renderQuestion(
      item,
      {
        bankTitle: this.bank.title,
        modeTitle: modeTitle(session.mode),
        index: session.index,
        total: session.items.length,
        correctCount: session.correctCount,
        answeredCount: session.answeredCount,
      },
      direction,
    );
  }

  private toggleOption(key: string): void {
    if (!this.canContinue()) return;
    const item = this.currentItem();
    if (!item || item.answered) return;

    if (item.question.type === 'multiple') {
      item.selected = item.selected.includes(key)
        ? item.selected.filter((selected) => selected !== key)
        : [...item.selected, key].sort();
      this.view.renderOptions(item);
      this.view.updateActions(this.actionState(item));
      return;
    }

    item.selected = [key];
    this.grade();
  }

  private grade(): void {
    if (!this.canContinue()) return;
    const item = this.currentItem();
    const session = this.session;
    if (!item || !session || item.answered || item.selected.length === 0) {
      return;
    }

    item.answered = true;
    item.correct = isAnswerCorrect(item.question, item.selected);
    session.answeredCount += 1;

    if (item.correct) {
      session.correctCount += 1;
      recordCorrectAnswer(this.bank.id, item.question.id);
    } else {
      recordWrongAnswer(this.bank.id, item.question);
    }

    this.view.renderOptions(item);
    this.view.renderFeedback(item);
    this.view.updateActions(this.actionState(item));
    this.view.setBarText(
      `答对 ${session.correctCount} / ${session.answeredCount}`,
    );
    this.view.scrollFeedbackIntoView();

    if (item.correct) this.scheduleAutoNext(session, item);
  }

  private goPrev(): void {
    if (!this.canContinue()) return;
    const session = this.session;
    if (!session || session.index === 0) return;
    this.clearAutoNext();
    session.index -= 1;
    this.renderCurrent('prev');
  }

  private goNext(): void {
    if (!this.canContinue()) return;
    const session = this.session;
    if (!session) return;
    this.clearAutoNext();

    const item = session.items[session.index];
    if (!item?.answered) return;

    if (session.index < session.items.length - 1) {
      session.index += 1;
      this.renderCurrent('next');
      return;
    }

    this.finish();
  }

  private finish(timedOut = false): void {
    const session = this.session;
    if (!session || session.finished) return;
    session.finished = true;
    this.clearAutoNext();
    this.clearCountdown();

    if (session.mode === 'sequential' && session.cursorStart !== null) {
      const nextCursor = normalizeCursor(
        session.cursorStart + session.items.length,
        this.bank.manifest.total,
      );
      setSequentialCursor(this.bank.id, nextCursor);
      prefetchSequentialNext(this.bank, nextCursor);
    }

    const items = session.items.map((item, index) => ({
      ...item,
      selected: item.answered ? item.selected : [],
      index,
    }));
    const wrong = items.filter((item) => item.correct === false);
    const answered = session.answeredCount;
    const accuracy =
      answered > 0 ? Math.round((session.correctCount / answered) * 100) : 0;

    const endedAt = timedOut && session.deadline !== null ? session.deadline : Date.now();
    const durationMs = endedAt - session.startedAt;
    const record = buildHistoryRecord({
      bankId: this.bank.id,
      mode: session.mode,
      correctCount: session.correctCount,
      answeredCount: answered,
      durationMs,
      items,
      wrong,
      timedOut,
    });
    this.lastHistoryWrite = appendHistory(this.bank.id, record).catch(
      (error) => {
        console.warn('[quiz] failed to save practice history', error);
      },
    );
    void this.lastHistoryWrite.then(() => this.refreshProgress());

    this.view.renderResult(
      {
        correctCount: session.correctCount,
        answeredCount: answered,
        accuracy,
        duration: formatDuration(durationMs),
        timedOut,
        totalCount: items.length,
        wrong,
        items,
      },
      {
        bankTitle: this.bank.title,
        modeTitle: modeTitle(session.mode),
      },
    );
  }

  private async refreshProgress(): Promise<void> {
    try {
      const records = await readHistory(this.bank.id);
      if (this.destroyed) return;
      this.progressView.render(summarizeHistory(records));
    } catch (error) {
      console.warn('[quiz] failed to refresh progress', error);
    }
  }

  private async openHistory(filter: HistoryFilter): Promise<void> {
    const token = ++this.startToken;
    this.starting = false;
    this.clearAutoNext();
    this.clearCountdown();
    this.session = null;
    this.currentMode = null;
    this.historyFilter = filter;
    this.historyMode = 'list';

    this.view.setHint('');
    this.view.setAutoNextVisible(false);
    this.historyView.hide();
    this.view.showPractice(this.bank.title);
    this.view.setProgressVisible(false);
    this.view.showLoading(true);
    this.view.setLoadingText('正在读取练习记录…');
    this.view.setModeLabel('练习记录');
    this.view.setBarText('加载记录…');

    try {
      await this.lastHistoryWrite.catch(() => {});
      const records = await readHistory(this.bank.id);
      if (this.destroyed || token !== this.startToken) return;

      this.view.showLoading(false);
      this.historyView.show(records, filter);
      this.view.setBarText('');
    } catch (error) {
      if (this.destroyed || token !== this.startToken) return;
      console.error('[quiz] failed to load history', error);
      this.view.showError('练习记录读取失败，请稍后重试。');
    }
  }

  private openHistoryDetail(record: QuizHistoryRecord): void {
    this.clearAutoNext();
    this.clearCountdown();
    this.historyMode = 'detail';
    this.session = null;
    this.currentMode = null;

    this.historyView.hide();
    this.view.showPractice(this.bank.title);
    this.view.setAutoNextVisible(false);
    this.view.setProgressVisible(false);

    const correct = (record.correct ?? []).map((item) => ({
      index: item.index,
      question: item.question,
      selected: item.selected,
      answered: true,
      correct: true,
    }));
    const wrong = record.wrong.map((item) => ({
      index: item.index,
      question: item.question,
      selected: item.selected,
      answered: true,
      correct: false,
    }));
    const unanswered = (record.unanswered ?? []).map((item) => ({
      ...item,
      answered: false,
      correct: null,
    }));
    const items = [...correct, ...wrong, ...unanswered].sort((a, b) => a.index - b.index);

    this.view.renderResult(
      {
        correctCount: record.correctCount,
        answeredCount: record.answeredCount,
        accuracy:
          record.answeredCount > 0
            ? Math.round((record.correctCount / record.answeredCount) * 100)
            : 0,
        duration: formatDuration(record.durationMs),
        timedOut: record.timedOut,
        totalCount: record.answeredCount + unanswered.length,
        wrong,
        items,
      },
      {
        bankTitle: this.bank.title,
        modeTitle: `${modeTitle(record.mode)} · 历史`,
        history: true,
      },
    );
  }

  private backFromResult(): void {
    if (this.historyMode === 'detail') {
      void this.openHistory(this.historyFilter);
      return;
    }

    this.returnToLanding();
  }

  private returnToLanding(): void {
    this.startToken += 1;
    this.starting = false;
    this.clearAutoNext();
    this.clearCountdown();
    this.session = null;
    this.currentMode = null;
    this.historyMode = 'none';
    this.historyView.hide();
    this.view.setProgressVisible(true);
    this.view.showLanding(this.bank.title);
    this.lastFocusedMode?.focus({ preventScroll: true });
  }

  private exit(): void {
    if (this.historyMode === 'detail') {
      void this.openHistory(this.historyFilter);
      return;
    }

    if (this.historyMode === 'list') {
      this.returnToLanding();
      return;
    }

    const hasProgress =
      this.session !== null &&
      this.session.answeredCount > 0 &&
      !this.view.isResultVisible();

    if (hasProgress && !window.confirm('退出后本组进度不会保留，确定退出吗？')) {
      return;
    }

    this.returnToLanding();
  }

  private onKeydown(event: KeyboardEvent): void {
    handleQuizKeydown(event, {
      historyMode: this.historyMode !== 'none',
      sessionActive: this.session !== null,
      rootHidden: Boolean(this.view.root.hidden),
      resultVisible: this.view.isResultVisible(),
      currentItem: () => this.currentItem(),
      exit: () => this.exit(),
      prev: () => this.goPrev(),
      next: () => this.goNext(),
      grade: () => this.grade(),
      select: (key) => this.toggleOption(key),
    });
  }

  private updateNetwork(): void {
    this.view.setNetwork(!navigator.onLine);
  }
}
