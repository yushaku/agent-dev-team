/** USD per 1M tokens, standard speed, global processing. `cacheWrite` is the shortest-lived cache (Claude 5 minutes, OpenAI 30 minutes). */
export interface TokenPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ModelPrice extends TokenPrice {
  source: string;
  readOn: string;
  /** Cache writes have lifetimes at different prices, so `cacheWrite` prices one only when its lifetime is known. */
  cacheWriteVaries?: true;
  /** Replaces the prices above for one request whose input, cached included, exceeds `overInputTokens`. */
  long?: TokenPrice & { overInputTokens: number };
}

const ANTHROPIC = { source: 'https://platform.claude.com/docs/en/about-claude/pricing', readOn: '2026-12-30' };
const OPENAI = { source: 'https://developers.openai.com/api/docs/pricing', readOn: '2026-12-30' };

const price = (input: number, output: number, cacheRead: number, cacheWrite: number): TokenPrice => ({ input, output, cacheRead, cacheWrite });
const claude = (tokens: TokenPrice): ModelPrice => ({ ...tokens, ...ANTHROPIC, cacheWriteVaries: true });
const openai = (tokens: TokenPrice, long: TokenPrice): ModelPrice => ({ ...tokens, ...OPENAI, long: { ...long, overInputTokens: 272_000 } });

const fable52 = claude(price(8, 40, 0.2, 10));
const fable5 = claude(price(10, 50, 1, 12.5));
const fable51 = claude(price(10, 50, 0.25, 12.5));
const opus55 = claude(price(4, 20, 0.2, 5));
const opus45 = claude(price(5, 25, 0.5, 6.25));
const opus4 = claude(price(15, 75, 1.5, 18.75));
const sonnet55 = claude(price(2, 10, 0.1, 2.5));
const sonnet4 = claude(price(3, 15, 0.3, 3.75));

// Only what an official page states. A model left out is unknown: add it with its source and date, never a guess.
const PRICES = new Map<string, ModelPrice>(
  Object.entries({
    'claude-fable-5-2': fable52,
    'claude-fable-5-1': fable51,
    'claude-fable-5': fable5,
    'claude-mythos-5-2': fable52,
    'claude-mythos-5-1': fable51,
    'claude-mythos-5': fable5,
    'claude-opus-5-6': opus55,
    'claude-opus-5-5': opus55,
    'claude-opus-5': opus45,
    'claude-opus-4-8': opus45,
    'claude-opus-4-7': opus45,
    'claude-opus-4-6': opus45,
    'claude-opus-4-5': opus45,
    'claude-opus-4-1': opus4,
    'claude-opus-4': opus4,
    'claude-sonnet-5-6': sonnet55,
    'claude-sonnet-5-5': sonnet55,
    'claude-sonnet-4-6': sonnet4,
    'claude-sonnet-4-5': sonnet4,
    'claude-sonnet-4': sonnet4,
    'claude-haiku-5-5': { ...claude(price(0.1, 0.5, 0.01, 0.125)), long: { ...price(0.5, 2.5, 0.05, 0.625), overInputTokens: 100_000 } },
    'claude-haiku-4-5': claude(price(1, 5, 0.1, 1.25)),
    'gpt-6.3-astra': openai(price(8, 40, 0.4, 10), price(16, 60, 0.8, 20)),
    'gpt-6.2-sol': openai(price(2, 10, 0.1, 2.5), price(4, 15, 0.2, 5)),
    'gpt-6.1-terra': openai(price(1, 5, 0.05, 1.25), price(2, 7.5, 0.1, 2.5)),
    'gpt-6-luna': openai(price(0.1, 0.5, 0.01, 0.125), price(0.2, 0.75, 0.02, 0.25)),
  }),
);

// Dated ids from https://platform.claude.com/docs/en/about-claude/model-deprecations (read 2026-12-30).
const SNAPSHOTS = new Map([
  ['claude-opus-4-5-20251101', 'claude-opus-4-5'],
  ['claude-opus-4-1-20250805', 'claude-opus-4-1'],
  ['claude-opus-4-20250514', 'claude-opus-4'],
  ['claude-sonnet-4-5-20250929', 'claude-sonnet-4-5'],
  ['claude-sonnet-4-20250514', 'claude-sonnet-4'],
  ['claude-haiku-4-5-20251001', 'claude-haiku-4-5'],
]);

// Pi records `provider/model`. Only a vendor's own providers bill at these prices.
const PROVIDERS = new Map([
  ['anthropic', 'claude-'],
  ['openai', 'gpt-'],
  ['openai-codex', 'gpt-'],
]);

/** The price of a model id as agent sessions record it; undefined means unknown. */
export function priceOf(model: string): ModelPrice | undefined {
  const slash = model.indexOf('/');
  const id = model.slice(slash + 1).replace(/\[1m\]$/, '');
  const family = slash === -1 ? '' : PROVIDERS.get(model.slice(0, slash));
  return family !== undefined && id.startsWith(family) ? PRICES.get(SNAPSHOTS.get(id) ?? id) : undefined;
}
