import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { Configuration } from '../../../config/configuration';
import {
  AiCompletionProvider,
  AiCompletionRequest,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
} from './ai-completion.provider';

/** Below the web proxy's 45s limit, so the user sees our message instead of a gateway error. */
const TIMEOUT_MS = 40_000;

/** JSON completions from Claude. Never logs prompt text. */
@Injectable()
export class ClaudeCompletionProvider implements AiCompletionProvider {
  private readonly logger = new Logger(ClaudeCompletionProvider.name);
  private client?: Anthropic;

  constructor(private readonly config: ConfigService<Configuration>) {}

  async completeJson(input: AiCompletionRequest): Promise<string> {
    const settings = this.config.get('anthropic', { infer: true });
    if (!settings?.apiKey) throw new AiProviderUnavailableError();
    this.client ??= new Anthropic({ apiKey: settings.apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });

    const response = await this.client.beta.messages
      .create({
        model: settings.model,
        max_tokens: 8000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: 'medium',
          ...(input.schema ? { format: { type: 'json_schema' as const, schema: input.schema } } : {}),
        },
        system: input.system,
        messages: [{ role: 'user', content: input.user }],
      })
      .catch((err: unknown) => this.fail(err));

    if (response.stop_reason !== 'end_turn') {
      this.logger.warn(`AI completion stopped with ${response.stop_reason}`);
      throw new AiProviderUnavailableError();
    }
    return response.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
  }

  private fail(err: unknown): never {
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new AiProviderTimeoutError();
    if (err instanceof Anthropic.APIError) {
      this.logger.error(
        `AI completion failed: status ${err.status}, type ${err.type}, request ${err.requestID}`,
      );
    } else {
      this.logger.error('AI completion failed unexpectedly');
    }
    throw new AiProviderUnavailableError();
  }
}
