const GEMINI_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_TIMEOUT_MS = 20_000;

// gemini-3.6-flash does not answer before the timeout. Flash-lite at MINIMAL does.
export const GEMINI_THINKING_CONFIG = {
  thinkingLevel: "MINIMAL",
} as const;

export function geminiGenerateContentUrl(apiKey: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
}
