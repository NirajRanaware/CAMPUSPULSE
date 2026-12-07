import { AppError, ERROR_CODES } from "@/lib/errors";

const PLACEHOLDER_PATTERNS = [
  /^your_[a-z0-9_]+$/i,
  /^<[^>]+>$/,
  /^replace[_-]?me$/i,
  /^change[_-]?me$/i,
];

export function isPlaceholderValue(value: string): boolean {
  const trimmed = value.trim();
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function readOptionalEnvValue(rawValue: string | undefined): string | undefined {
  if (rawValue === undefined) {
    return undefined;
  }

  const trimmed = rawValue.trim();
  if (trimmed.length === 0 || isPlaceholderValue(trimmed)) {
    return undefined;
  }

  return trimmed;
}

export function validateHttpUrlEnv(
  rawValue: string | undefined,
  variableName: string,
): string | undefined {
  const normalized = readOptionalEnvValue(rawValue);
  if (normalized === undefined) {
    return undefined;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
    return normalized;
  } catch {
    throw new AppError(
      `Environment configuration for ${variableName} is invalid.`,
      {
        code: ERROR_CODES.CONFIGURATION_ERROR,
        statusCode: 500,
        internalMessage: `Environment variable ${variableName} must be a valid http or https URL.`,
      },
    );
  }
}

export function requireEnvValue(
  value: string | undefined,
  variableName: string,
  integrationName: string,
): string {
  if (!value) {
    throw new AppError(
      `${integrationName} configuration is incomplete. Missing ${variableName}.`,
      {
        code: ERROR_CODES.CONFIGURATION_ERROR,
        statusCode: 500,
        internalMessage: `Required environment variable ${variableName} for ${integrationName} is missing or set to a placeholder.`,
      },
    );
  }

  return value;
}
