import { useEffect, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';

import { cleanOutboundUrl } from '@engine/outboundUrl';
import { comparePayload } from '../../src/compare/open';
import type { ComparePayload } from '../../src/compare/payload';
import { DEFAULT_PRIORITIES } from '../../src/priorities/model';
import { loadSettings } from '../../src/storage/settings';
import { applyTheme, cssVars } from '../../src/ui/tokens';
import { BrandMark } from '../../src/ui/BrandMark';
import '../../src/ui/app.css';
import './compare.css';

const FALLBACK = DEFAULT_PRIORITIES.slice(0, 4).map((priority) => ({ en: priority.en, tr: priority.tr }));

export function CompareApp() {
  const [payload, setPayload] = useState<ComparePayload | null>(null);
  const [language, setLanguage] = useState<'en' | 'tr'>('tr');
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void comparePayload().then((value) => setPayload(value as ComparePayload | null));
    void loadSettings().then((settings) => {
      setLanguage(settings.language);
      setTheme(settings.theme);
    });
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMedia = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media?.addEventListener('change', onMedia);
    return () => media?.removeEventListener('change', onMedia);
  }, []);

  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => applyTheme(dark ? 'dark' : 'light'), [dark]);
  if (!payload) return <main className="compare" style={cssVars(dark ? 'dark' : 'light') as CSSProperties}><p className="muted">Kriko…</p></main>;
  const tr = language === 'tr';
  const sourceCount = payload.sourceCount ?? payload.products.reduce((count, product) => count + (product.criteria?.length ?? 0), 0);

  const winnerIndex = (() => {
    const counts = payload.products.map(
      (product) => (product.criteria ?? []).filter((row) => (row as { winner?: boolean }).winner).length,
    );
    const max = Math.max(0, ...counts);
    if (max === 0) return -1;
    return counts.filter((count) => count === max).length === 1 ? counts.indexOf(max) : -1;
  })();

  const copySummary = async () => {
    const lines = payload.products.map((product) => {
      const head = `## ${product.title}${product.price ? ` (${[product.price, product.currency].filter(Boolean).join(' ')})` : ''}`;
      const rows = (product.criteria ?? []).map((row) => `- ${row.label}: ${row.value}${row.sourceUrl ? ` (${cleanOutboundUrl(row.sourceUrl)})` : ''}`);
      return [head, product.url ? cleanOutboundUrl(product.url) : '', ...rows].filter(Boolean).join('\n');
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <main className="compare" data-theme={dark ? 'dark' : 'light'} style={cssVars(dark ? 'dark' : 'light') as CSSProperties}>
      <header className="compare-head">
        <div className="compare-brand">
          <BrandMark size={24} />
          <span className="compare-name">{tr ? 'Karşılaştır' : 'Compare'}</span>
          <span className="compare-meta">
            {tr
              ? `${payload.products.length} ürün · ${sourceCount} kaynak`
              : `${payload.products.length} ${payload.products.length === 1 ? 'product' : 'products'} · ${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}`}
          </span>
        </div>
        <button type="button" className="compare-close" aria-label={tr ? 'Kapat' : 'Close'} onClick={() => window.close()}>×</button>
      </header>
      <div className="compare-grid" style={{ '--cols': Math.max(1, payload.products.length) } as CSSProperties}>
        {payload.products.map((product, index) => {
          const isWin = winnerIndex === index;
          const rows: Array<{ label: string; value: string; sourceHost?: string; sourceUrl?: string }> = product.criteria?.length
            ? product.criteria
            : FALLBACK.map((label) => ({ label: tr ? label.tr : label.en, value: '—' }));
          const rawProductUrl = product.url ? cleanOutboundUrl(product.url) : '';
          const safeProductUrl = /^https?:\/\//i.test(rawProductUrl) ? rawProductUrl : '';
          return (
            <article className={`compare-column${isWin ? ' is-win' : ''}`} key={`${product.url || product.title}-${index}`} style={{ '--i': index } as CSSProperties}>
              <div className="compare-product">
                <span className="compare-thumb" aria-hidden="true">{(product.title[0] || 'K').toUpperCase()}</span>
                <div className="compare-product-copy">
                  <h2>{product.title}</h2>
                  <div className="compare-price">{[product.price, product.currency].filter(Boolean).join(' ') || '—'}</div>
                </div>
                {isWin && <span className="compare-win">{tr ? 'Öne çıkan' : 'Leading'}</span>}
              </div>
              {rows.map((row) => {
                const rawSourceUrl = row.sourceUrl ? cleanOutboundUrl(row.sourceUrl) : safeProductUrl;
                const safeSourceUrl = /^https?:\/\//i.test(rawSourceUrl) ? rawSourceUrl : '';
                return (
                  <div className="compare-row" key={row.label}>
                    <span className="compare-label">{row.label}</span>
                    <span className="compare-value">{row.value}</span>
                    {row.sourceHost && (safeSourceUrl ? (
                      <a className="compare-src" href={safeSourceUrl} target="_blank" rel="noopener noreferrer">
                        <span aria-hidden="true">◉</span>{row.sourceHost}
                      </a>
                    ) : (
                      <span className="compare-src">
                        <span aria-hidden="true">◉</span>{row.sourceHost}
                      </span>
                    ))}
                  </div>
                );
              })}
              {safeProductUrl && (
                <a className="compare-open" href={safeProductUrl} target="_blank" rel="noopener noreferrer">{tr ? 'Kaynağı aç' : 'Open source'}</a>
              )}
            </article>
          );
        })}
      </div>
      <footer className="compare-foot">
        <button type="button" className="button small" onClick={() => void copySummary()}>
          {copied ? (tr ? 'Kopyalandı' : 'Copied') : (tr ? 'Özeti kopyala' : 'Copy summary')}
        </button>
        <span className="compare-note">{tr ? 'Kaynaklar her sütunda açılır.' : 'Sources open in each column.'}</span>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<CompareApp />);
