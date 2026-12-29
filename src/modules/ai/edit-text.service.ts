import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { Configuration } from '../../config/configuration';
import { EDIT_TEXT_MAX_LENGTH, EditTextRequestDto, EditTextResponseDto } from './dto/edit-text-request.dto';
import { HourlyLimiter } from './hourly-limiter';
import { buildEditTextPrompt } from './prompts/edit-text.prompt';

/** Below the web proxy's 45s limit, so the user sees our message instead of a gateway error. */
const TIMEOUT_MS = 40_000;
const UNAVAILABLE = 'AI editing is unavailable right now. Try again later.';
const UNUSABLE = 'AI could not complete that edit. Try rewording your request.';

const RESULT_SCHEMA = {
  type: 'object',
  properties: { text: { type: 'string', description: 'The complete updated description' } },
  required: ['text'],
  additionalProperties: false,
};

/** Rewrites a description with Claude. Never logs the user's text. */
@Injectable()
export class EditTextService {
  private readonly logger = new Logger(EditTextService.name);
  private readonly limiter = new HourlyLimiter(
    60,
    'You have reached the hourly limit for AI edits. Try again later.',
  );
  private client?: Anthropic;

  constructor(private readonly config: ConfigService<Configuration>) {}

  async edit(
    organizationId: string,
    userId: string,
    dto: EditTextRequestDto,
  ): Promise<EditTextResponseDto> {
    const settings = this.config.get('anthropic', { infer: true });
    if (!settings?.apiKey) {
      throw new ServiceUnavailableException('AI editing is not set up yet.');
    }
    this.limiter.consume(`${organizationId}:${userId}`);
    this.client ??= new Anthropic({ apiKey: settings.apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });

    const prompt = buildEditTextPrompt(dto);
    const response = await this.client.beta.messages
      .create({
        model: settings.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: 'medium',
          format: { type: 'json_schema', schema: RESULT_SCHEMA },
        },
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
      })
      .catch((err: unknown) => this.fail(err));

    if (response.stop_reason !== 'end_turn') {
      this.logger.warn(`AI edit stopped with ${response.stop_reason}`);
      throw new UnprocessableEntityException(UNUSABLE);
    }
    const text = this.readText(response.content);
    if (text.length > EDIT_TEXT_MAX_LENGTH) {
      throw new UnprocessableEntityException(
        `The result is longer than ${EDIT_TEXT_MAX_LENGTH} characters. Ask for something shorter.`,
      );
    }
    return { text };
  }

  private readText(content: Anthropic.Beta.BetaContentBlock[]): string {
    const json = content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    try {
      const text = (JSON.parse(json) as { text?: unknown } | null)?.text;
      if (typeof text === 'string') return text;
    } catch {
      // Reported below, the same as a missing field.
    }
    this.logger.warn('AI edit returned an unreadable result');
    throw new UnprocessableEntityException(UNUSABLE);
  }

  private fail(err: unknown): never {
    if (err instanceof Anthropic.APIConnectionTimeoutError) {
      this.logger.warn('AI edit timed out');
      throw new ServiceUnavailableException('AI took too long. Try again with a smaller change.');
    }
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      this.logger.error('AI edit failed: ANTHROPIC_API_KEY was rejected');
    } else if (err instanceof Anthropic.RateLimitError) {
      this.logger.warn('AI edit failed: rate limited');
      throw new ServiceUnavailableException('AI is busy right now. Try again in a minute.');
    } else if (err instanceof Anthropic.APIError) {
      this.logger.error(`AI edit failed: status ${err.status}, type ${err.type}, request ${err.requestID}`);
    } else {
      this.logger.error('AI edit failed unexpectedly');
    }
    throw new ServiceUnavailableException(UNAVAILABLE);
  }
}
