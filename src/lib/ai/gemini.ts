import "server-only";
import {
  buildClassificationSystemInstruction,
  buildClassificationUserPrompt,
  CLASSIFICATION_RESPONSE_JSON_SCHEMA,
  isComplaintDescriptionInsufficientForHighConfidence,
} from "./classification-prompt";
import {
  AI_CLASSIFICATION_CONFIDENCE_THRESHOLD,
  type ComplaintClassification,
  validateAiClassificationResponse,
} from "./classification-schema";
import {
  DEFAULT_GEMINI_TIMEOUT_MS,
  type GeminiClientDeps,
  type GeminiInteractionsClientLike,
  requestGeminiStructuredJson,
} from "./gemini-client";

export { DEFAULT_GEMINI_TIMEOUT_MS, type GeminiInteractionsClientLike };

export type ClassificationUnavailableReason =
  | "missing_api_key"
  | "timeout"
  | "rate_limited"
  | "provider_auth_error"
  | "network_error"
  | "empty_response"
  | "invalid_json"
  | "invalid_output"
  | "provider_error";

export type ClassifyComplaintOutcome =
  | {
      readonly status: "classified";
      readonly classification: ComplaintClassification;
    }
  | {
      readonly status: "unavailable";
      readonly reason: ClassificationUnavailableReason;
      readonly message: string;
    };

export interface GeminiClassifierDeps extends GeminiClientDeps {
  readonly confidenceThreshold?: number;
  readonly now?: () => string;
}

/**
 * Classifies a campus complaint server-side using the official @google/genai
 * Interactions API with bounded timeout, zero retries, store=false, and strict
 * JSON schema validation. Never throws raw provider errors or secrets.
 */
export async function classifyComplaintWithGemini(
  input: {
    readonly title: string;
    readonly description: string;
    readonly submittedCategory?: string;
  },
  deps: GeminiClassifierDeps = {},
): Promise<ClassifyComplaintOutcome> {
  const threshold =
    deps.confidenceThreshold ?? AI_CLASSIFICATION_CONFIDENCE_THRESHOLD;
  const systemInstruction = buildClassificationSystemInstruction(threshold);
  const userPrompt = buildClassificationUserPrompt(input);

  const providerResult = await requestGeminiStructuredJson(
    {
      input: userPrompt,
      systemInstruction,
      responseSchema: CLASSIFICATION_RESPONSE_JSON_SCHEMA,
      maxOutputTokens: 350,
      logScope: "[ai/classification]",
    },
    deps,
  );

  if (!providerResult.ok) {
    return {
      status: "unavailable",
      reason: providerResult.reason,
      message:
        providerResult.reason === "empty_response"
          ? "AI classification could not be generated cleanly."
          : "AI classification is currently unavailable.",
    };
  }

  const insufficient = isComplaintDescriptionInsufficientForHighConfidence(
    input.title,
    input.description,
  );

  const validation = validateAiClassificationResponse(providerResult.outputText, {
    model: providerResult.model,
    confidenceThreshold: threshold,
    classifiedAt: (deps.now ?? (() => new Date().toISOString()))(),
    forceNeedsReview: insufficient,
  });

  if (!validation.ok) {
    const isJsonSyntaxError = validation.error === "AI response was not valid JSON.";
    console.warn("[ai/classification] Gemini response rejected by validator", {
      reason: isJsonSyntaxError ? "invalid_json" : "invalid_output",
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason: isJsonSyntaxError ? "invalid_json" : "invalid_output",
      message: "AI classification output failed safety validation.",
    };
  }

  return {
    status: "classified",
    classification: validation.classification,
  };
}
