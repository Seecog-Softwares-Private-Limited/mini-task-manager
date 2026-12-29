import { ConfigService } from '@nestjs/config';
import { EditTextService } from './edit-text.service';

const API_KEY = 'secret-value-should-not-leak';
const DTO = { text: '<p>10000 + 1800</p>', format: 'html' as const, instruction: 'add up the total' };

function service(apiKey = API_KEY): EditTextService {
  const settings = { apiKey, model: 'claude-opus-5-6' };
  return new EditTextService({ get: () => settings } as unknown as ConfigService<never>);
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

describe('EditTextService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends the description and instruction to Claude and returns the edited text', async () => {
    const fetchMock = mockReply(200, message(JSON.stringify({ text: '<p>Total: 11800</p>' })));
    await expect(service().edit('org', 'user', DTO)).resolves.toEqual({ text: '<p>Total: 11800</p>' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('api.anthropic.com/v1/messages');
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe('claude-opus-5-6');
    expect(body.messages[0].content).toContain(DTO.text);
    expect(body.messages[0].content).toContain(DTO.instruction);
  });

  it('is unavailable without a key and makes no request', async () => {
    const fetchMock = mockReply(200, message('{}'));
    await expect(service('').edit('org', 'user', DTO)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a refusal', message('', 'refusal')],
    ['a cut-off reply', message('{"text":"<p>10', 'max_tokens')],
    ['unreadable JSON', message('not json')],
    ['a result that is too long', message(JSON.stringify({ text: 'x'.repeat(10001) }))],
  ])('rejects %s instead of returning partial text', async (_name, reply) => {
    mockReply(200, reply);
    await expect(service().edit('org', 'user', DTO)).rejects.toMatchObject({ status: 422 });
  });

  it.each([401, 429, 500])('turns a %s from Claude into a 503 without leaking the key', async (status) => {
    mockReply(status, { type: 'error', error: { type: 'api_error', message: API_KEY } });
    const error = await service().edit('org', 'user', DTO).catch((err: Error) => err);
    expect(error).toMatchObject({ status: 503 });
    expect(JSON.stringify(error)).not.toContain(API_KEY);
  });

  it('limits each user to 60 edits an hour', async () => {
    mockReply(200, message(JSON.stringify({ text: 'ok' })));
    const edits = service();
    for (let i = 0; i < 60; i += 1) await edits.edit('org', 'user', DTO);
    await expect(edits.edit('org', 'user', DTO)).rejects.toMatchObject({ status: 429 });
    await expect(edits.edit('org', 'other', DTO)).resolves.toEqual({ text: 'ok' });
  });
});
