/**
 * Opus settings from server-only environment variables (spec 01). The only
 * place that reads them: the rest of the application gets the workflow ID here.
 *
 *   OPUS_API_KEY      Opus service key, sent as x-service-key (secret)
 *   OPUS_WORKFLOW_ID  the campaign activation workflow
 *   OPUS_BASE_URL     optional, defaults to https://operator.opus.com
 *   OPUS_WEBHOOK_SECRET  shared secret Opus sends as X-Opus-Webhook-Secret on Off-Platform Task dispatches (spec 02)
 */
export interface OpusConfig {
  baseUrl: string;
  apiKey: string;
  workflowId: string;
}

export const DEFAULT_OPUS_BASE_URL = 'https://operator.opus.com';

/** The config, or null when the key or workflow ID is missing (the Opus steps are then simulated). */
export function getOpusConfig(env: NodeJS.ProcessEnv = process.env): OpusConfig | null {
  const apiKey = env.OPUS_API_KEY?.trim();
  const workflowId = env.OPUS_WORKFLOW_ID?.trim();
  if (!apiKey || !workflowId) return null;
  const baseUrl = (env.OPUS_BASE_URL?.trim() || DEFAULT_OPUS_BASE_URL).replace(/\/+$/, '');
  return { baseUrl, apiKey, workflowId };
}

/** The webhook secret for Off-Platform Task dispatches, or null when not set (the endpoint then answers 503). */
export function getOpusWebhookSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.OPUS_WEBHOOK_SECRET?.trim() || null;
}
