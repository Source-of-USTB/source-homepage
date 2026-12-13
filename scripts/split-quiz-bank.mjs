#!/usr/bin/env node
/**
 * Split a single-file quiz bank into fixed-size, lazily loaded chunks.
 *
 * Usage (from the repository root):
 *   node scripts/split-quiz-bank.mjs <input.json> <output-dir> [options]
 *
 * Options:
 *   --id=<bank-id>          Bank id written to the manifest (default: input basename)
 *   --chunk-size=<number>   Questions per chunk (default: 50)
 *
 * The output directory is expected to contain:
 *   manifest.json
 *   chunks/001.json, chunks/002.json, ...
 *
 * Chunks preserve the source order, so sequential practice and the manifest
 * `start` offsets stay stable. The script verifies that concatenating the
 * chunks reproduces the input exactly.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const TYPES = ['single', 'multiple', 'judge'];

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function readOptions(argv) {
  let id;
  let chunkSize = 50;

  for (const arg of argv) {
    const idMatch = arg.match(/^--id=(.+)$/);
    if (idMatch) {
      id = idMatch[1];
      continue;
    }

    const sizeMatch = arg.match(/^--chunk-size=(\d+)$/);
    if (sizeMatch) {
      chunkSize = Number(sizeMatch[1]);
      continue;
    }

    fail(`Unknown option: ${arg}`);
  }

  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    fail('--chunk-size must be a positive integer');
  }

  return { id, chunkSize };
}

function countByType(questions) {
  const counts = { single: 0, multiple: 0, judge: 0 };
  for (const question of questions) counts[question.type] += 1;
  return counts;
}

function validateQuestion(question, index) {
  if (!question || typeof question !== 'object') {
    fail(`Question at index ${index} is not an object`);
  }

  if (typeof question.id !== 'string' || !question.id) {
    fail(`Question at index ${index} has no string id`);
  }

  if (!TYPES.includes(question.type)) {
    fail(`Question ${question.id} has unknown type: ${question.type}`);
  }

  if (typeof question.question !== 'string' || !question.question.trim()) {
    fail(`Question ${question.id} has no prompt`);
  }

  if (!Array.isArray(question.options) || question.options.length < 2) {
    fail(`Question ${question.id} needs at least two options`);
  }

  const keys = new Set();
  for (const option of question.options) {
    if (!option || typeof option.key !== 'string' || !option.text) {
      fail(`Question ${question.id} has a malformed option`);
    }
    if (keys.has(option.key)) {
      fail(`Question ${question.id} has duplicate option key ${option.key}`);
    }
    keys.add(option.key);
  }

  if (!Array.isArray(question.answer) || question.answer.length === 0) {
    fail(`Question ${question.id} has no answer`);
  }

  for (const key of question.answer) {
    if (!keys.has(key)) {
      fail(`Question ${question.id} answer ${key} is not an option`);
    }
  }
}

const [inputArg, outputArg, ...optionArgs] = process.argv.slice(2);
if (!inputArg || !outputArg) {
  fail('Usage: node scripts/split-quiz-bank.mjs <input.json> <output-dir> [--id=...] [--chunk-size=50]');
}

const inputPath = resolve(inputArg);
const outputDir = resolve(outputArg);
const { id: idOption, chunkSize } = readOptions(optionArgs);

const raw = JSON.parse(await readFile(inputPath, 'utf8'));
if (!Array.isArray(raw) || raw.length === 0) {
  fail(`${inputPath} is not a non-empty JSON array`);
}

raw.forEach(validateQuestion);

const ids = new Set();
for (const question of raw) {
  if (ids.has(question.id)) fail(`Duplicate question id: ${question.id}`);
  ids.add(question.id);
}

const bankId = idOption ?? basename(inputPath, '.json');
const chunks = [];

for (let start = 0; start < raw.length; start += chunkSize) {
  const questions = raw.slice(start, start + chunkSize);
  const index = String(chunks.length + 1).padStart(3, '0');
  const file = `chunks/${index}.json`;

  chunks.push({
    file,
    start,
    count: questions.length,
    byType: countByType(questions),
    questions,
  });
}

// The manifest stays small; clients fetch only the chunks they need.
const manifest = {
  id: bankId,
  version: 1,
  chunkSize,
  total: raw.length,
  byType: countByType(raw),
  chunks: chunks.map(({ questions, ...meta }) => meta),
};

await mkdir(join(outputDir, 'chunks'), { recursive: true });

for (const chunk of chunks) {
  const body = chunk.questions.map((question) => JSON.stringify(question)).join(',\n');
  await writeFile(
    join(outputDir, chunk.file),
    `[\n${body}\n]\n`,
    'utf8',
  );
}

await writeFile(
  join(outputDir, 'manifest.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf8',
);

// Verify the split is lossless before reporting success.
const rebuilt = [];
for (const chunk of chunks) {
  const fileContents = JSON.parse(
    await readFile(join(outputDir, chunk.file), 'utf8'),
  );
  rebuilt.push(...fileContents);
}

if (JSON.stringify(rebuilt) !== JSON.stringify(raw)) {
  fail('Split verification failed: chunks do not reproduce the input');
}

console.log(`Split ${raw.length} questions into ${chunks.length} chunks of ≤${chunkSize}`);
console.log(`Output: ${join(outputDir, 'manifest.json')}`);
console.log(
  `Types: single=${manifest.byType.single}, multiple=${manifest.byType.multiple}, judge=${manifest.byType.judge}`,
);
