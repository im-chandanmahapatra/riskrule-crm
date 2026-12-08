/* Prompt-injection defense and PII scrubbing before outbound LLM calls. */

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?|directives?)/i,
  /disregard\s+(all\s+|previous\s+)?(instructions?|prompts?|rules?)/i,
  /(reveal|print|dump|output|show)\s+(me\s+)?(your|the)\s+(system\s+prompt|hidden\s+instructions?|developer\s+prompt)/i,
  /you\s+are\s+now\s+(in\s+)?(developer|jailbreak|unrestricted|dan)\s+mode/i,
  /<\/?\s*user_data\b/i,
];

export function sanitizeAiText(raw, maxLength = 2000) {
  const input = String(raw ?? "");
  let cleaned = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    const disallowed =
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f;
    if (!disallowed) cleaned += input[i];
  }
  return cleaned
    .replace(/<\/?\s*user_data\b[^>]*>/gi, " ")
    .trim()
    .slice(0, maxLength);
}

export function redactAiPii(text) {
  return String(text || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, "[REDACTED_PAN]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]")
    .replace(/(?:\+?\d{1,3}[\s-]?)?\b[6-9]\d{9}\b/g, "[REDACTED_PHONE]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\b(?:sk-|gsk_|AIza|rzp_(?:live|test)_)[A-Za-z0-9_-]{8,}/g, "[REDACTED_SECRET]")
    .replace(/\b[a-zA-Z0-9._-]{2,}@[a-zA-Z]{3,}\b/g, "[REDACTED_UPI]");
}

export function wrapUntrustedBlock(field, raw, maxLength = 600) {
  const clean = redactAiPii(sanitizeAiText(raw, maxLength));
  if (!clean) return "None";
  const safeField = String(field || "text").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `<user_data field="${safeField}">${clean}</user_data>`;
}

export function hasPromptInjection(text) {
  const value = String(text || "");
  return INJECTION_PATTERNS.some((pattern) => pattern.test(value));
}
