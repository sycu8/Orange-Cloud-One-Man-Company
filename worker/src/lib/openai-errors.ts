import { AppError } from './errors.js';

interface OpenAiErrorPayload {
  message?: string;
  code?: string;
  type?: string;
}

function parseOpenAiErrorBody(body: string): OpenAiErrorPayload {
  try {
    const json = JSON.parse(body) as { error?: OpenAiErrorPayload };
    return json.error ?? {};
  } catch {
    return {};
  }
}

/** Plain-language message for UI; never includes the raw key or full API body. */
export function friendlyOpenAiMessage(error: unknown): string {
  if (error instanceof AppError) {
    if (error.code === 'invalid_openai_key' || error.status === 401) {
      return 'Your OpenAI API key is invalid or expired. Open Settings → Disconnect, then paste a new key from platform.openai.com/api-keys';
    }
    if (error.code === 'missing_openai_key') {
      return 'Connect GPT in Settings before running the team.';
    }
    if (error.status === 429) {
      return 'OpenAI rate limit — wait a minute and try again.';
    }
    if (error.code === 'openai_forbidden' || error.code === 'openai_billing' || error.code === 'openai_model_access') {
      return error.message;
    }
  }
  if (error instanceof Error) {
    if (error.message.includes('invalid_api_key') || error.message.includes('Incorrect API key')) {
      return 'Your OpenAI API key is invalid or expired. Reconnect in Settings.';
    }
    return error.message;
  }
  return 'AI request failed';
}

export function isModelAccessError(error: unknown): boolean {
  return error instanceof AppError && error.code === 'openai_model_access';
}

export function openAiHttpError(status: number, body: string): AppError {
  const { message, code } = parseOpenAiErrorBody(body);
  const lower = (message ?? body).toLowerCase();

  if (status === 401) {
    return new AppError(
      'Invalid OpenAI API key. Create a new one at platform.openai.com/api-keys',
      401,
      'invalid_openai_key',
    );
  }

  if (status === 403) {
    if (
      lower.includes('billing') ||
      lower.includes('payment') ||
      lower.includes('quota') ||
      lower.includes('insufficient') ||
      code === 'insufficient_quota'
    ) {
      return new AppError(
        'OpenAI billing is not active. Add a payment method and credits at platform.openai.com/settings/organization/billing — then try again.',
        403,
        'openai_billing',
      );
    }
    if (
      lower.includes('model') ||
      lower.includes('does not have access') ||
      code === 'model_not_found'
    ) {
      return new AppError(
        'This OpenAI project cannot use the requested model. Try gpt-3.5-turbo in Settings, or create a new API key at platform.openai.com/api-keys with billing enabled.',
        403,
        'openai_model_access',
      );
    }
    if (lower.includes('project') || lower.includes('organization') || lower.includes('permission')) {
      return new AppError(
        'This API key is restricted. Create a new secret key with full permissions (or pick your default project) at platform.openai.com/api-keys',
        403,
        'openai_forbidden',
      );
    }
    return new AppError(
      'OpenAI denied access (403). Enable billing, then create a new API key at platform.openai.com/api-keys',
      403,
      'openai_forbidden',
    );
  }

  if (status === 429) {
    return new AppError('OpenAI rate limit — wait and try again', 429, 'openai_rate_limit');
  }

  if (message && message.length < 220) {
    return new AppError(message, 400, 'llm_provider_error');
  }

  return new AppError(
    `OpenAI could not verify this key (error ${status}). See platform.openai.com/account`,
    400,
    'llm_provider_error',
  );
}
