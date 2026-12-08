import "server-only";
import {
  type GeminiClientDeps,
  requestGeminiStructuredJson,
} from "./gemini-client";
import {
  buildManagementCopilotSystemInstruction,
  buildManagementCopilotUserPrompt,
  MANAGEMENT_COPILOT_JSON_SCHEMA,
} from "./management-copilot-prompt";
import {
  buildDeterministicCopilotFallback,
  buildServerCopilotReply,
  COPILOT_PRIVACY_REPHRASE_MESSAGE,
  type CopilotHistoryTurn,
  inspectCopilotQuestionForIdentifiers,
  type ManagementCopilotContext,
  type ManagementCopilotOutcome,
  type ManagementCopilotResult,
  type ManagementCopilotUnavailableReason,
  validateGeminiCopilotResponse,
} from "./management-copilot-schema";

export type { ManagementCopilotOutcome, ManagementCopilotResult };

export interface GeminiCopilotDeps extends GeminiClientDeps {
  readonly now?: () => string;
}

const DEFAULT_UNAVAILABLE_MESSAGE =
  "Gemini explanation service is currently unavailable. Deterministic statistics calculated from live campus records are provided below.";

/**
 * Generates an explanatory, data-grounded response from Gemini for an
 * administrator question using strictly pre-aggregated bounded context.
 * Falls back cleanly to deterministic database statistics on provider outages.
 */
export async function generateManagementCopilotResponse(
  question: string,
  context: ManagementCopilotContext,
  options: {
    readonly recentHistory?: readonly CopilotHistoryTurn[];
  } = {},
  deps: GeminiCopilotDeps = {},
): Promise<ManagementCopilotOutcome> {
  const privacyInspection = inspectCopilotQuestionForIdentifiers(question);
  if (privacyInspection.hasIdentifyingInfo) {
    console.warn("[ai/management-copilot] Question blocked by privacy screen", {
      reason: "privacy_blocked",
      categories: privacyInspection.detectedCategories,
    });
    const generatedAt = (deps.now ?? (() => context.generatedAt))();
    return {
      status: "unavailable",
      reason: "privacy_blocked",
      message: COPILOT_PRIVACY_REPHRASE_MESSAGE,
      deterministicFallback: {
        answer: COPILOT_PRIVACY_REPHRASE_MESSAGE,
        answerType: "general",
        keyInsights: [
          "Copilot prompts omit complaint titles, descriptions, comments, and reporter records.",
          "Queries must use ticket numbers, categories, priorities, statuses, or departments.",
        ],
        limitations: [
          "Question screened locally and withheld from external AI because obvious identifying details were detected.",
        ],
        model: "privacy-guard",
        generatedAt,
        isBoundedDataset: context.isBoundedDataset,
        isDeterministicFallback: true,
      },
    };
  }

  const safeHistory = (options.recentHistory ?? [])
    .slice(-4)
    .filter(
      (turn) =>
        !inspectCopilotQuestionForIdentifiers(turn.text).hasIdentifyingInfo,
    );

  const systemInstruction = buildManagementCopilotSystemInstruction();
  const userPrompt = buildManagementCopilotUserPrompt({
    question,
    context,
    recentHistory: safeHistory,
  });

  const providerResult = await requestGeminiStructuredJson(
    {
      input: userPrompt,
      systemInstruction,
      responseSchema: MANAGEMENT_COPILOT_JSON_SCHEMA,
      maxOutputTokens: 900,
      logScope: "[ai/management-copilot]",
    },
    deps,
  );

  if (!providerResult.ok) {
    return {
      status: "unavailable",
      reason: providerResult.reason,
      message: DEFAULT_UNAVAILABLE_MESSAGE,
      deterministicFallback: buildDeterministicCopilotFallback(
        question,
        context,
      ),
    };
  }

  const validation = validateGeminiCopilotResponse(providerResult.outputText);

  if (!validation.ok) {
    const reason: ManagementCopilotUnavailableReason =
      validation.isJsonSyntaxError ? "invalid_json" : "invalid_output";
    console.warn("[ai/management-copilot] Model response rejected by validator", {
      reason,
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason,
      message: DEFAULT_UNAVAILABLE_MESSAGE,
      deterministicFallback: buildDeterministicCopilotFallback(
        question,
        context,
      ),
    };
  }

  const generatedAt = (deps.now ?? (() => context.generatedAt))();

  return {
    status: "completed",
    source: "gemini",
    response: buildServerCopilotReply(validation.decision, {
      model: providerResult.model,
      generatedAt,
      isBoundedDataset: context.isBoundedDataset,
      dbIssueLimit: context.dbIssueLimit,
      isDeterministicFallback: false,
    }),
  };
}
