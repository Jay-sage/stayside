/**
 * StaySide Nigerian Anti-Circumvention Engine
 * Intercepts pre-booking chat messages server-side to block off-platform contact
 * sharing (Nigerian phone numbers, written-out digits, NUBAN account numbers,
 * Nigerian bank/fintech names, social handles, URLs, and off-app payment phrases).
 */

export interface CircumventionCheckResult {
  blocked: boolean;
  matchedRules: string[];
  redactedText: string;
}

const NG_PHONE_COMPACT = /(?:\+234|234|0)[789][01]\d{8}/g;
const NG_PHONE_SPACED = /(?:\+?234|0)[\s.\-_]*[789][\s.\-_]*[01](?:[\s.\-_]*\d){8}/g;
const WRITTEN_NUMBERS =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)(?:[\s,.\-_]+(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)){3,}\b/gi;
const NUBAN_10_DIGIT = /\b\d{10}\b/g;
const NIGERIAN_BANKS =
  /\b(?:gtbank|gtb|gt\s*bank|access\s*bank|zenith(?:\s*bank)?|uba|first\s*bank|firstbank|opay|palmpay|kuda(?:\s*bank)?|moniepoint|wema(?:\s*bank)?|fidelity(?:\s*bank)?|sterling(?:\s*bank)?|stanbic|fcmb|providus|polaris)\b/gi;
const SOCIAL_HANDLE = /@[a-zA-Z0-9._]{2,}/g;
const URL_PATTERN =
  /(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|instagram\.com\/|[a-z0-9-]+\.(?:com|ng|co|net|org|io|me)\b)/gi;
const OFF_APP_KEYWORDS =
  /\b(?:whatsapp|whats\s*app|watsapp|wa\.me|instagram|\big\b|dm\s*me|inbox\s*me|bank\s*transfer|pay\s*direct|send\s*account|account\s*number|acct\s*(?:no|num|number)|call\s*me\s*on|text\s*me\s*on|telegram|snapchat)\b/gi;

export function inspectMessageForCircumvention(
  rawText: string
): CircumventionCheckResult {
  const matchedRules: string[] = [];
  let redacted = rawText;

  // 1. Compact or spaced/dashed Nigerian phone numbers
  const digitsOnly = rawText.replace(/\D/g, "");
  const hasObfuscatedNgPhone = /(?:234|0)[789][01]\d{8}/.test(digitsOnly);

  if (
    NG_PHONE_COMPACT.test(rawText) ||
    NG_PHONE_SPACED.test(rawText) ||
    hasObfuscatedNgPhone
  ) {
    matchedRules.push("nigerian_phone_number");
    redacted = redacted
      .replace(NG_PHONE_COMPACT, "[blocked phone]")
      .replace(NG_PHONE_SPACED, "[blocked phone]");
  }

  // 2. Sequences of 4+ written-out number words (zero, one, two ... oh)
  if (WRITTEN_NUMBERS.test(rawText)) {
    matchedRules.push("written_out_numbers");
    redacted = redacted.replace(WRITTEN_NUMBERS, "[blocked number]");
  }

  // 3. 10-digit NUBAN bank account numbers
  if (NUBAN_10_DIGIT.test(rawText)) {
    matchedRules.push("nuban_account_number");
    redacted = redacted.replace(NUBAN_10_DIGIT, "[blocked account]");
  }

  // 4. Nigerian bank & fintech names
  if (NIGERIAN_BANKS.test(rawText)) {
    matchedRules.push("nigerian_bank_name");
    redacted = redacted.replace(NIGERIAN_BANKS, "[blocked bank]");
  }

  // 5. Social handles (@username)
  if (SOCIAL_HANDLE.test(rawText)) {
    matchedRules.push("social_handle");
    redacted = redacted.replace(SOCIAL_HANDLE, "[blocked handle]");
  }

  // 6. URLs & links
  if (URL_PATTERN.test(rawText)) {
    matchedRules.push("external_url");
    redacted = redacted.replace(URL_PATTERN, "[blocked link]");
  }

  // 7. Off-app contact & direct payment phrases
  if (OFF_APP_KEYWORDS.test(rawText)) {
    matchedRules.push("off_app_keyword");
    redacted = redacted.replace(OFF_APP_KEYWORDS, "[blocked phrase]");
  }

  // Reset stateful global regex lastIndex values cleanly
  NG_PHONE_COMPACT.lastIndex = 0;
  NG_PHONE_SPACED.lastIndex = 0;
  WRITTEN_NUMBERS.lastIndex = 0;
  NUBAN_10_DIGIT.lastIndex = 0;
  NIGERIAN_BANKS.lastIndex = 0;
  SOCIAL_HANDLE.lastIndex = 0;
  URL_PATTERN.lastIndex = 0;
  OFF_APP_KEYWORDS.lastIndex = 0;

  return {
    blocked: matchedRules.length > 0,
    matchedRules,
    redactedText: redacted,
  };
}
