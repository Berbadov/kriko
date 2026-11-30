import { describe, expect, it } from 'vitest';

import { isRestrictedUrl } from '../src/page/restricted';

describe('isRestrictedUrl', () => {
  it.each([
    'chrome://newtab/',
    'chrome-search://local-ntp/local-ntp.html',
    'chrome-untrusted://new-tab-page/one-google-bar',
    'edge://newtab/',
    'about:blank',
    'chrome-extension://abc/panel.html',
    'view-source:https://example.com',
    'https://chromewebstore.google.com/detail/x',
    'https://chrome.google.com/webstore/detail/x',
    undefined,
    '',
  ])('refuses %s', (url) => {
    expect(isRestrictedUrl(url)).toBe(true);
  });

  it.each([
    'https://www.trendyol.com/samsung/a55',
    'https://example.com/chrome://',
    'http://localhost:3000/',
  ])('allows %s', (url) => {
    expect(isRestrictedUrl(url)).toBe(false);
  });
});
