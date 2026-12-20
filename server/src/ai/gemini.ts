import { HttpError } from '../errors';

/**
 * Minimal Gemini API client (REST, no SDK) that asks for structured JSON output.
 * Docs: https://ai.google.dev/gemini-api/docs/structured-output
 */

export interface GenerateJsonRequest {
  model: string;
  systemInstruction: string;
  prompt: string;
  /** OpenAPI-style schema (Gemini "responseSchema"). */
  responseSchema: Record<string, unknown>;
  temperature?: number;
}

export interface JsonGenerator {
  generateJson(request: GenerateJsonRequest): Promise<unknown>;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 60_000;

export class GeminiClient implements JsonGenerator {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  async generateJson({ model, systemInstruction, prompt, responseSchema, temperature = 0.9 }: GenerateJsonRequest): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.fetchImpl(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', responseSchema, temperature },
        }),
        signal: controller.signal,
      });
    } catch {
      throw new HttpError(502, 'ai_unreachable', 'Could not reach the Gemini API. Check the server’s internet connection.');
    } finally {
      clearTimeout(timer);
    }

    const body = (await response.json().catch(() => ({}))) as GeminiResponse;
    if (!response.ok) {
      const message = body.error?.message ?? `Gemini API error (${response.status}).`;
      if (response.status === 429) {
        throw new HttpError(429, 'ai_rate_limited', 'Gemini free-tier limit reached. Wait a minute (or try another model) and retry.');
      }
      if (response.status === 400 && /api key/i.test(message)) throw new HttpError(502, 'ai_bad_key', 'The Gemini API key is invalid.');
      if (response.status === 403) throw new HttpError(502, 'ai_forbidden', 'The Gemini API key is not allowed to use this model.');
      if (response.status === 404) throw new HttpError(400, 'ai_bad_model', `Gemini model "${model}" was not found.`);
      throw new HttpError(502, 'ai_error', message);
    }

    if (body.promptFeedback?.blockReason) {
      throw new HttpError(422, 'ai_blocked', `Gemini blocked the request (${body.promptFeedback.blockReason}). Try a different topic.`);
    }
    const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    if (!text) throw new HttpError(502, 'ai_empty', 'Gemini returned an empty response. Please try again.');
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new HttpError(502, 'ai_bad_json', 'Gemini returned malformed JSON. Please try again.');
    }
  }
}
