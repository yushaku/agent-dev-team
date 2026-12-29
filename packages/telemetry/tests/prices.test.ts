import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceOf, telemetryDbPath } from '../src/index.ts';

test('a listed model has a price per 1M input, output and cache tokens', () => {
  const price = priceOf('claude-opus-5-6');
  assert.deepEqual([price?.input, price?.output, price?.cacheRead, price?.cacheWrite], [4, 20, 0.2, 5]);
});

test('a dated or 1m-context model id is the same model', () => {
  assert.equal(priceOf('claude-haiku-4-5-20251001'), priceOf('claude-haiku-4-5'));
  assert.equal(priceOf('claude-opus-5-6[1m]'), priceOf('claude-opus-5-6'));
});

test('a provider-qualified id, as Pi records it, is the vendor model', () => {
  assert.equal(priceOf('anthropic/claude-haiku-4-5')?.input, 1);
  assert.equal(priceOf('anthropic/claude-haiku-4-5-20251001'), priceOf('claude-haiku-4-5'));
  assert.equal(priceOf('openai/gpt-6.2-sol'), priceOf('gpt-6.2-sol'));
  assert.equal(priceOf('openai-codex/gpt-6.2-sol'), priceOf('gpt-6.2-sol'));
});

test('an unlisted model is unknown, never a near match', () => {
  for (const model of [
    'claude-sonnet-5',
    'gpt-6.2-astra',
    'claude-opus-5-9',
    'constructor',
    '',
    'gpt-6.2-sol-00000000',
    'claude-haiku-4-5-00000000',
    'claude-opus-5-6-20251001',
    'openai/claude-haiku-4-5',
    'anthropic/gpt-6.2-sol',
    'openrouter/anthropic/claude-haiku-4-5',
    'amazon-bedrock/claude-haiku-4-5',
  ]) {
    assert.equal(priceOf(model), undefined, model);
  }
});

test('a price records where and when it was read', () => {
  const price = priceOf('gpt-6.2-sol');
  assert.match(price?.source ?? '', /^https:\/\/developers\.openai\.com\//);
  assert.equal(price?.readOn, '2026-12-30');
});

test('the database is under AGENT_TELEMETRY_HOME, by default ~/.agents/telemetry', () => {
  assert.equal(telemetryDbPath({ AGENT_TELEMETRY_HOME: '/t' }), '/t/telemetry.db');
  assert.equal(telemetryDbPath({ HOME: '/home/u', AGENT_TELEMETRY_HOME: '' }), '/home/u/.agents/telemetry/telemetry.db');
});
