/**
 * prompt-sanitize.ts — Utilities for sanitizing coach-supplied text before
 * injecting it into LLM prompts.
 */

const MAX_COACH_TEXT_LENGTH = 2000;

/**
 * Sanitizes a string to be safely embedded in a prompt.
 *
 * - Removes triple backticks (potential prompt injection / code-block confusion)
 * - Truncates to MAX_COACH_TEXT_LENGTH characters
 */
export function escapeForPrompt(s: string): string {
  return s.replace(/```/g, "'''").slice(0, MAX_COACH_TEXT_LENGTH);
}
