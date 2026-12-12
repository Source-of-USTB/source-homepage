import { prefetchSequentialNext } from '../../data/quiz/planner';
import { getSequentialCursor } from '../../data/quiz/storage';
import type { QuizBank } from '../../data/quiz/types';
import { normalizeCursor } from './session-utils';

/**
 * Warm the first sequential chunk while the landing page is idle. It is a
 * small prefetch that makes the first offline session possible without
 * downloading the whole bank up front.
 */
export function warmSequentialChunk(
  bank: QuizBank,
  isDestroyed: () => boolean,
): void {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (connection?.saveData) return;

  const run = async () => {
    if (isDestroyed() || !navigator.onLine) return;

    // On the first visit the page becomes controlled only after
    // clients.claim(); wait briefly so the prefetch lands in the SW cache.
    if ('serviceWorker' in navigator && !navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        let timer = 0;
        const done = () => {
          window.clearTimeout(timer);
          navigator.serviceWorker.removeEventListener('controllerchange', done);
          resolve();
        };
        timer = window.setTimeout(done, 4000);
        navigator.serviceWorker.addEventListener('controllerchange', done, {
          once: true,
        });
      });
    }

    if (isDestroyed() || !navigator.onLine) return;

    const cursor = normalizeCursor(
      getSequentialCursor(bank.id),
      bank.manifest.total,
    );
    prefetchSequentialNext(bank, cursor);
  };

  const idle = (
    window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number },
      ) => number;
    }
  ).requestIdleCallback;

  if (idle) {
    idle(run, { timeout: 2500 });
  } else {
    window.setTimeout(run, 1500);
  }
}
