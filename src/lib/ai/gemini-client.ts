import "server-only";
import { GoogleGenAI } from "@google/genai";
import { requireGeminiEnv } from "@/lib/env/server";
import { isAppError } from "@/lib/errors";

export const DEFAULT_GEMINI_TIMEOUT_MS = 6000;

export type GeminiProviderFailureReason =
  | "missing_api_key"
  | "timeout"
  | "rate_limited"
  | "provider_auth_error"
  | "network_error"
  | "empty_response"
  | "provider_error";

export interface GeminiInteractionsClientLike {
  interactions: {
    create(
      params: {
        model: string;
        input: string;
        system_instruction?: string;
        store?: boolean;
        response_format?: Record<string, unknown>;
        generation_config?: Record<string, unknown>;
      },
      options?: {
        timeout_ms?: number;
        retries?: { strategy: "none" };
        signal?: AbortSignal;
      },
    ): Promise<{ output_text?: string | null }>;
  };
}

export interface GeminiClientDeps {
  readonly getEnv?: () => { geminiApiKey: string; geminiModel: string };
  readonly createClient?: (apiKey: string) => GeminiInteractionsClientLike;
  readonly timeoutMs?: number;
}

export type GeminiRawJsonResult =
  | {
      readonly ok: true;
      readonly outputText: string;
      readonly model: string;
    }
  | {
      readonly ok: false;
      readonly reason: GeminiProviderFailureReason;
      readonly model?: string;
    };

export function classifyGeminiProviderFailure(error: unknown): {
  reason: Exclude<
    GeminiProviderFailureReason,
    "missing_api_key" | "empty_response"
  >;
  logCode: string;
} {
  if (typeof error === "object" && error !== null) {
    const errObj = error as {
      name?: unknown;
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      message?: unknown;
    };
    const name = typeof errObj.name === "string" ? errObj.name : "";
    const status =
      typeof errObj.status === "number"
        ? errObj.status
        : typeof errObj.statusCode === "number"
          ? errObj.statusCode
          : undefined;
    const msg =
      typeof errObj.message === "string" ? errObj.message.toLowerCase() : "";

    if (
      name === "AbortError" ||
      name === "RequestTimeoutError" ||
      msg.includes("timeout") ||
      msg.includes("aborted")
    ) {
      return { reason: "timeout", logCode: "timeout" };
    }

    if (
      status === 429 ||
      name === "RateLimitError" ||
      msg.includes("rate limit")
    ) {
      return { reason: "rate_limited", logCode: "rate_limited" };
    }

    if (
      status === 401 ||
      status === 403 ||
      msg.includes("api key") ||
      msg.includes("unauthorized") ||
      msg.includes("permission")
    ) {
      return { reason: "provider_auth_error", logCode: "provider_auth_error" };
    }

    if (
      name === "ConnectionError" ||
      msg.includes("network") ||
      msg.includes("fetch failed") ||
      msg.includes("econn") ||
      msg.includes("enotfound")
    ) {
      return { reason: "network_error", logCode: "network_error" };
    }

    if (typeof status === "number") {
      return { reason: "provider_error", logCode: `http_${status}` };
    }
  }

  return { reason: "provider_error", logCode: "provider_error" };
}

/**
 * Shared server-only helper invoking the official @google/genai Interactions
 * API with bounded timeout, zero automatic retries, store=false, and structured
 * JSON output without logging API keys, prompts, or raw provider errors.
 */
export async function requestGeminiStructuredJson(
  params: {
    readonly input: string;
    readonly systemInstruction: string;
    readonly responseSchema: Record<string, unknown>;
    readonly maxOutputTokens?: number;
    readonly logScope: string;
  },
  deps: GeminiClientDeps = {},
): Promise<GeminiRawJsonResult> {
  let apiKey: string;
  let model: string;

  try {
    const env = (deps.getEnv ?? (() => requireGeminiEnv()))();
    apiKey = env.geminiApiKey;
    model = env.geminiModel;
  } catch (envError) {
    const logCode = isAppError(envError) ? envError.code : "missing_api_key";
    console.info(`${params.logScope} Skipping Gemini call`, {
      reason: "missing_api_key",
      code: logCode,
    });
    return {
      ok: false,
      reason: "missing_api_key",
    };
  }

  const timeoutMs = deps.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const client = (
    deps.createClient ??
    ((key: string) =>
      new GoogleGenAI({ apiKey: key }) as unknown as GeminiInteractionsClientLike)
  )(apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let rawOutputText: string | null | undefined;

  try {
    const interaction = await client.interactions.create(
      {
        model,
        input: params.input,
        system_instruction: params.systemInstruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: params.responseSchema,
        },
        generation_config: {
          thinking_level: "low",
          max_output_tokens: params.maxOutputTokens ?? 350,
        },
      },
      {
        timeout_ms: timeoutMs,
        retries: { strategy: "none" },
        signal: controller.signal,
      },
    );

    rawOutputText = interaction?.output_text;
  } catch (providerError) {
    const { reason, logCode } = classifyGeminiProviderFailure(providerError);
    console.warn(`${params.logScope} Gemini provider call failed`, {
      reason,
      code: logCode,
      model,
    });
    return {
      ok: false,
      reason,
      model,
    };
  } finally {
    clearTimeout(timer);
  }

  if (typeof rawOutputText !== "string" || rawOutputText.trim().length === 0) {
    console.warn(`${params.logScope} Gemini returned empty output`, {
      reason: "empty_response",
      model,
    });
    return {
      ok: false,
      reason: "empty_response",
      model,
    };
  }

  return {
    ok: true,
    outputText: rawOutputText,
    model,
  };
}
