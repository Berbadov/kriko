export type WebAiSite = 'gemini' | 'claude' | 'chatgpt';

export interface WebAiSelectors {
  composer: string;
  send: string;
  reply: string;
  busy: string;
}

export const WEB_AI_SELECTORS: Record<WebAiSite, WebAiSelectors> = {
  gemini: {
    composer: 'rich-textarea .ql-editor, div.ql-editor[contenteditable="true"], textarea',
    send: 'button[aria-label*="Send" i], button[aria-label*="Gönder" i], button.send-button',
    reply: 'model-response message-content, .model-response-text',
    busy: 'button[aria-label*="Stop" i], button[aria-label*="Durdur" i]',
  },
  claude: {
    composer: 'div[contenteditable="true"].ProseMirror, div[contenteditable="true"]',
    send: 'button[aria-label*="Send" i], button[aria-label*="Gönder" i]',
    reply: 'div.font-claude-message, div[data-testid="chat-message"] .font-claude-message',
    busy: 'button[aria-label*="Stop" i], button[aria-label*="Durdur" i]',
  },
  chatgpt: {
    composer: 'div#prompt-textarea[contenteditable="true"], textarea#prompt-textarea',
    send: 'button[data-testid="send-button"]',
    reply: 'div[data-message-author-role="assistant"]:last-of-type, div[data-message-author-role="assistant"]',
    busy: 'button[data-testid="stop-button"]',
  },
};

export function siteOf(hostname: string): WebAiSite | null {
  if (hostname === 'gemini.google.com') return 'gemini';
  if (hostname === 'claude.ai' || hostname.endsWith('.claude.ai')) return 'claude';
  if (hostname === 'chatgpt.com' || hostname.endsWith('.chatgpt.com')) return 'chatgpt';
  return null;
}

export function normalizeReply(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function stableReply(previous: readonly string[], current: string): boolean {
  return previous.length >= 2 && previous[previous.length - 1] === current && previous[previous.length - 2] === current;
}

export function replyTextOf(document: Document, selectors: WebAiSelectors): string[] {
  const seen: Element[] = [];
  for (const node of document.querySelectorAll(selectors.reply)) {
    if (!seen.some((other) => other === node || other.contains(node))) seen.push(node);
  }
  const innermost = (node: Element) => !seen.some((other) => other !== node && node.contains(other));
  const texts: string[] = [];
  for (const node of seen) {
    if (!innermost(node)) continue;
    const text = normalizeReply(node.textContent ?? '');
    if (text && texts.at(-1) !== text) texts.push(text);
  }
  return texts.length > 1 ? texts.slice(-2) : texts;
}
