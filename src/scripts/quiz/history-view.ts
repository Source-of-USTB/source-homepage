import {
  filterHistory,
  formatHistoryTime,
  historyAccuracy,
  historyFilterTitle,
  historyModeTitle,
  historyQuestionMix,
} from '../../data/quiz/history';
import type {
  HistoryFilter,
  QuizHistoryRecord,
} from '../../data/quiz/history';
import { playEntrance } from './motion';

function must<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing quiz history element: ${selector}`);
  }
  return element;
}

export interface QuizHistoryViewOptions {
  signal: AbortSignal;
  onDetail: (record: QuizHistoryRecord) => void;
}

/** Practice-history table inside the quiz workspace. */
export class QuizHistoryView {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly tableWrap: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly signal: AbortSignal;
  private readonly onDetail: (record: QuizHistoryRecord) => void;

  constructor(root: HTMLElement, options: QuizHistoryViewOptions) {
    this.root = must(root, '[data-quiz-history]');
    this.title = must(this.root, '[data-quiz-history-title]');
    this.summary = must(this.root, '[data-quiz-history-summary]');
    this.tableWrap = must(this.root, '[data-quiz-history-table-wrap]');
    this.list = must(this.root, '[data-quiz-history-list]');
    this.empty = must(this.root, '[data-quiz-history-empty]');
    this.signal = options.signal;
    this.onDetail = options.onDetail;
  }

  hide(): void {
    this.root.hidden = true;
  }

  show(records: QuizHistoryRecord[], filter: HistoryFilter): void {
    this.root.hidden = false;
    this.title.textContent = historyFilterTitle(filter);

    const filtered = filterHistory(records, filter);
    const totalQuestions = filtered.reduce(
      (sum, record) => sum + Math.max(0, record.answeredCount),
      0,
    );
    this.summary.textContent = `共 ${filtered.length} 条记录 · ${totalQuestions} 题`;

    this.list.replaceChildren();
    this.tableWrap.hidden = filtered.length === 0;
    this.empty.hidden = filtered.length !== 0;

    if (filtered.length === 0) {
      this.empty.textContent =
        records.length === 0
          ? '还没有练习记录，先完成一组吧。'
          : '这个筛选下还没有记录。';
      playEntrance(this.root, 'quiz-enter-up');
      return;
    }

    for (const record of filtered) {
      this.list.append(this.buildRow(record));
    }

    playEntrance(this.root, 'quiz-enter-up');
  }

  private buildRow(record: QuizHistoryRecord): HTMLTableRowElement {
    const row = document.createElement('tr');
    row.className = 'quiz-history-row';

    const time = document.createElement('td');
    time.className = 'quiz-history-table__time';
    time.textContent = formatHistoryTime(record.finishedAt);

    const mode = document.createElement('td');
    mode.className = 'quiz-history-table__mode';
    const modePill = document.createElement('span');
    modePill.className = 'quiz-history-mode';
    modePill.textContent = record.timedOut
      ? `${historyModeTitle(record.mode)} · 超时`
      : historyModeTitle(record.mode);
    mode.append(modePill);

    const count = document.createElement('td');
    count.className = 'quiz-history-table__cell';
    count.dataset.label = '题数';
    const unanswered = record.unanswered?.length ?? 0;
    count.textContent = unanswered > 0
      ? `${record.answeredCount} / ${record.answeredCount + unanswered} 题`
      : `${record.answeredCount} 题`;

    const accuracy = document.createElement('td');
    accuracy.className = 'quiz-history-table__cell quiz-history-table__accuracy';
    accuracy.dataset.label = '正确率';
    const accuracyValue = document.createElement('strong');
    accuracyValue.textContent = `${historyAccuracy(record)}%`;
    const accuracyDetail = document.createElement('span');
    accuracyDetail.textContent = `${record.correctCount} / ${record.answeredCount}`;
    accuracy.append(accuracyValue, accuracyDetail);

    const mix = document.createElement('td');
    mix.className = 'quiz-history-table__cell quiz-history-table__mix';
    mix.dataset.label = '题目成分';
    mix.textContent = historyQuestionMix(record);

    const action = document.createElement('td');
    action.className = 'quiz-history-table__action';
    const detailButton = document.createElement('button');
    detailButton.type = 'button';
    detailButton.className = 'quiz-button quiz-button--ghost quiz-history-detail';
    detailButton.textContent = '查看详情';
    detailButton.addEventListener('click', () => this.onDetail(record), {
      signal: this.signal,
    });
    action.append(detailButton);

    row.append(time, mode, count, accuracy, mix, action);
    return row;
  }
}
