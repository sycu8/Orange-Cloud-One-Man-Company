/** Reject generic placeholders the model (or fallback) must never ship. */
const PLACEHOLDER_PATTERNS = [
  /mvp\s*checklist/i,
  /track your first user journey/i,
  /expand this into your full product/i,
  /coming soon/i,
  /placeholder/i,
  /lorem ipsum/i,
];

export function isPlaceholderHtml(html: string): boolean {
  return PLACEHOLDER_PATTERNS.some((re) => re.test(html));
}

/** Minimal signal that the page implements product behavior, not static copy only. */
export function isValidProductHtml(html: string): boolean {
  if (html.length < 400) return false;
  if (!/<!DOCTYPE html/i.test(html) && !/<html/i.test(html)) return false;
  if (isPlaceholderHtml(html)) return false;
  const hasScript = /<script[\s>]/i.test(html) || /addEventListener\s*\(/i.test(html);
  const hasInteractivity =
    /addEventListener\s*\(/i.test(html) ||
    /\.onclick\s*=/i.test(html) ||
    /onclick\s*=/i.test(html) ||
    /<form[\s>]/i.test(html) ||
    /localStorage/i.test(html) ||
    /function\s+\w+\s*\(/i.test(html);
  const hasUi =
    /<button/i.test(html) ||
    /<input/i.test(html) ||
    /<select/i.test(html) ||
    /contenteditable/i.test(html);
  return hasScript && hasInteractivity && hasUi;
}
