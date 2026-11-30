import { describe, expect, it } from 'vitest';

import { normalizeReply, replyTextOf, siteOf, stableReply, WEB_AI_SELECTORS } from '../src/webai/selectors';

const fixture = `<div id="thread">
  <div data-message-author-role="user">first question</div>
  <div data-message-author-role="assistant">first answer</div>
  <div data-message-author-role="user">second question</div>
  <div data-message-author-role="assistant">the last answer</div>
</div>`;

const assistantReply = '[data-message-author-role="assistant"]';

describe('web chat selectors', () => {
  it('only maps the three supported chat hosts', () => {
    expect(siteOf('gemini.google.com')).toBe('gemini');
    expect(siteOf('claude.ai')).toBe('claude');
    expect(siteOf('chatgpt.com')).toBe('chatgpt');
    expect(siteOf('www.chatgpt.com')).toBe('chatgpt');
    expect(siteOf('evil-claude.ai.example.com')).toBeNull();
    expect(siteOf('mail.google.com')).toBeNull();
  });

  it('keeps every selector in one table, one entry per site', () => {
    expect(Object.keys(WEB_AI_SELECTORS).sort()).toEqual(['chatgpt', 'claude', 'gemini']);
    for (const selectors of Object.values(WEB_AI_SELECTORS)) {
      expect(Object.keys(selectors).sort()).toEqual(['busy', 'composer', 'reply', 'send']);
    }
  });

  it('reads only the latest exchange from a chat page, even when selectors overlap', () => {
    document.body.innerHTML = fixture;
    expect(replyTextOf(document, { ...WEB_AI_SELECTORS.chatgpt, reply: assistantReply })).toEqual(['first answer', 'the last answer']);
    expect(replyTextOf(document, { ...WEB_AI_SELECTORS.chatgpt, reply: `${assistantReply}, ${assistantReply} div` })).toEqual(['first answer', 'the last answer']);
  });

  it('normalises whitespace before a reply is compared', () => {
    expect(normalizeReply('  a  \n\n\n\nb  \n\n')).toBe(['a', '', 'b'].join('\n'));
    expect(normalizeReply('  a  \n\n\n\nb  \n\n').endsWith('b')).toBe(true);
  });

  it('needs two identical polls before trusting a finished reply', () => {
    let previous: string[] = [];
    const polls = ['answer', 'answer'];
    expect(polls.every((current, index) => {
      previous = [...previous, current];
      return index === 0 ? !stableReply(previous, current) : stableReply(previous, current);
    })).toBe(true);
    expect(stableReply(['answer', 'answer'], 'answer more')).toBe(false);
  });
});
