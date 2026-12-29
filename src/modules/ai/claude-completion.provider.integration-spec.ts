import { ConfigService } from '@nestjs/config';
import { AiProviderUnavailableError } from './providers/ai-completion.provider';
import { ClaudeCompletionProvider } from './providers/claude-completion.provider';

const API_KEY = 'secret-value-should-not-leak';
const INPUT = { system: 'rules', user: 'task', schema: { type: 'object' } };

function provider(apiKey = API_KEY): ClaudeCompletionProvider {
  const settings = { apiKey, model: 'claude-opus-5-6' };
  return new ClaudeCompletionProvider({ get: () => settings } as unknown as ConfigService<never>);
}

function mockReply(status: number, body: unknown) {
  return jest
    .spyOn(global, 'fetch')
    .mockImplementation(
      async () =>
        new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    );
}

function message(text: string, stopReason = 'end_turn') {
  return { type: 'message', role: 'assistant', stop_reason: stopReason, content: [{ type: 'text', text }] };
}

describe('ClaudeCompletionProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends the prompt and schema and returns the JSON text', async () => {
    const fetchMock = mockReply(200, message('{"suggestions":[]}'));
    await expect(provider().completeJson(INPUT)).resolves.toBe('{"suggestions":[]}');
    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(body).toMatchObject({
      model: 'claude-opus-5-6',
      system: 'rules',
      messages: [{ role: 'user', content: 'task' }],
      output_config: { format: { type: 'json_schema', schema: INPUT.schema } },
    });
  });

  it('is unavailable without a key and makes no request', async () => {
    const fetchMock = mockReply(200, message('{}'));
    await expect(provider('').completeJson(INPUT)).rejects.toBeInstanceOf(AiProviderUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['refusal', 'max_tokens', 'schema_enforcement_failed'])('rejects a reply that stopped with %s', async (reason) => {
    mockReply(200, message('{"suggestions":[', reason));
    await expect(provider().completeJson(INPUT)).rejects.toBeInstanceOf(AiProviderUnavailableError);
  });

  it('does not leak the key when Claude rejects the request', async () => {
    mockReply(401, { type: 'error', error: { type: 'authentication_error', message: API_KEY } });
    const error = await provider().completeJson(INPUT).catch((err: Error) => err);
    expect(error).toBeInstanceOf(AiProviderUnavailableError);
    expect(String(error)).not.toContain(API_KEY);
  });
});
