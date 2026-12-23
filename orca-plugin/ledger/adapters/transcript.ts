import { array, boolean, fields, number, string, unknown } from '../json.ts';

const usage = fields({
  input_tokens: number,
  output_tokens: number,
  cached_input_tokens: number,
  cache_read_input_tokens: number,
  cache_creation_input_tokens: number,
  cache_write_input_tokens: number,
  reasoning_output_tokens: number,
  output_tokens_details: fields({ thinking_tokens: number }),
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  input: number,
  output: number,
  cacheRead: number,
  cacheWrite: number,
  reasoning: number,
  total_tokens: number,
});
const part = fields({ type: string, text: string, name: string, id: string, input: unknown, arguments: unknown });
const content = (value: unknown) => (typeof value === 'string' ? value : array(part)(value));
// Pi writes message timestamps as epoch milliseconds; other agents write ISO strings.
const stamp = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? new Date(value).toISOString() : string(value));
const nestedCall = fields({ arguments: unknown, args: string, name: string, status: string });
const message = fields({
  role: string,
  content,
  id: string,
  model: string,
  provider: string,
  thinkingLevel: string,
  usage,
  token_usage: usage,
  timestamp: stamp,
  toolCallId: string,
  isError: boolean,
  nestedCalls: fields({ calls: array(nestedCall) }),
  details: fields({ calls: array(nestedCall) }),
});
const payload = fields({
  id: string,
  session_id: string,
  cwd: string,
  originator: string,
  model: string,
  effort: string,
  reasoning_effort: string,
  turn_id: string,
  type: string,
  role: string,
  name: string,
  input: unknown,
  arguments: unknown,
  action: unknown,
  git: fields({ branch: string }),
  source: unknown,
  usage,
  info: fields({ last_token_usage: usage, total_token_usage: usage }),
  content: array(part),
});
const readTranscript = fields({
  type: string,
  timestamp: string,
  id: string,
  sessionId: string,
  cwd: string,
  gitBranch: string,
  entrypoint: string,
  isMeta: boolean,
  effort: string,
  perTurnEffort: string,
  name: string,
  provider: string,
  modelId: string,
  thinkingLevel: string,
  model: string,
  usage,
  message,
  payload,
  messages: array(message),
  working_dir: string,
  title: string,
  provider_key: string,
  parent_id: string,
  created_at: string,
  updated_at: string,
  system_prompt: string,
  // Only hook_success content (a string) is read; file and hook_additional_context attachments carry objects or arrays.
  attachment: fields({ type: string, content: (value: unknown) => (typeof value === 'string' ? value : null) }),
});

export function transcript(value: unknown): Transcript | undefined {
  const result = readTranscript(value);
  if (value && !result) {
    throw new TypeError('Invalid transcript record');
  }
  return result;
}
export type Transcript = NonNullable<ReturnType<typeof readTranscript>>;
export type TranscriptMessage = NonNullable<Transcript['message']>;
export type TranscriptPayload = NonNullable<Transcript['payload']>;
export type TranscriptContent = NonNullable<TranscriptMessage['content']>;
export type TranscriptParts = Exclude<TranscriptContent, string>;
export type TranscriptUsage = NonNullable<TranscriptMessage['usage']>;
