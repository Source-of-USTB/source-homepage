import type { QuizQuestion } from './types';

/**
 * Lazy chunk loaders. Vite turns each JSON file into its own async module, so
 * opening a bank page only downloads the manifest; a practice session downloads
 * the one to three chunks it actually needs.
 */
const chunkModules = import.meta.glob<QuizQuestion[]>('./banks/*/chunks/*.json', {
  import: 'default',
});

const chunkCache = new Map<string, QuizQuestion[]>();
const inFlight = new Map<string, Promise<QuizQuestion[]>>();

const LOAD_TIMEOUT_MS = 12_000;
const MAX_ATTEMPTS = 3;

function cacheKey(bankId: string, file: string): string {
  return `${bankId}/${file}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('题库分块加载超时')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function importChunk(
  bankId: string,
  file: string,
): Promise<QuizQuestion[]> {
  const loader = chunkModules[`./banks/${bankId}/${file}`];
  if (!loader) {
    throw new Error(`未知的题库分块：${file}`);
  }
  return withTimeout(loader(), LOAD_TIMEOUT_MS);
}

/**
 * Load one bank chunk with in-memory caching and a short retry window for
 * unstable networks. Concurrent callers share the same promise.
 */
export function loadBankChunk(
  bankId: string,
  file: string,
): Promise<QuizQuestion[]> {
  const key = cacheKey(bankId, file);

  const cached = chunkCache.get(key);
  if (cached) return Promise.resolve(cached);

  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = (async () => {
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const questions = await importChunk(bankId, file);
        chunkCache.set(key, questions);
        return questions;
      } catch (error) {
        lastError = error;
        if (attempt < MAX_ATTEMPTS - 1) {
          await delay(350 * (attempt + 1));
        }
      }
    }

    throw new Error('题库分块加载失败，请检查网络后重试', {
      cause: lastError,
    });
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}

/** Warm the cache during idle time without surfacing prefetch failures. */
export function prefetchBankChunk(bankId: string, file: string): void {
  void loadBankChunk(bankId, file).catch(() => {
    /* Prefetch is best-effort; the real load reports the error. */
  });
}
