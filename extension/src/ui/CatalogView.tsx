import { useEffect, useState } from 'react';
import { askQuestion, categoryName } from '@engine/catalogBrowse';
import type { CatalogCategory, CatalogIndexRow, CatalogProduct } from '@engine/catalog';

import { categories, loadCategory, productFor, searchProducts } from '../catalog/loader';
import { cleanOutboundUrl } from '@engine/outboundUrl';
import { Icon } from './Icon';

const SEVERITY_LABEL: Record<string, { en: string; tr: string }> = {
  high: { en: 'High', tr: 'Yüksek' },
  medium: { en: 'Medium', tr: 'Orta' },
  low: { en: 'Low', tr: 'Düşük' },
};

export function CatalogView(props: { language: 'en' | 'tr'; onAsk: (question: string) => void }) {
  const tr = props.language === 'tr';
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<CatalogIndexRow[]>([]);
  const [category, setCategory] = useState<CatalogCategory | null>(null);
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!query.trim()) {
      setRows([]);
      return;
    }
    setRows(searchProducts(query, 24));
  }, [query]);

  const openRow = async (row: CatalogIndexRow) => {
    setError('');
    const loaded = await loadCategory(row.c);
    if (!loaded) {
      setError(tr ? 'Kategori açılamadı.' : 'The category could not be opened.');
      return;
    }
    setCategory(loaded);
    setProduct(await productFor(row));
    setQuery('');
    setRows([]);
  };

  const openCategory = async (id: string) => {
    setError('');
    const loaded = await loadCategory(id);
    setCategory(loaded);
    setProduct(null);
    setQuery('');
    setRows([]);
  };

  const closeCategory = () => {
    setCategory(null);
    setProduct(null);
    setQuery('');
    setRows([]);
  };

  return (
    <main className="screen">
      <h1 className="screen-title">{tr ? 'Katalog' : 'Catalog'}</h1>
      <p className="screen-sub">
        {tr ? 'Kriko’nun çevrimdışı kayıtlarında bilinen ürünler ve sorunlar.' : 'Products and known problems in Kriko’s offline records.'}
      </p>
      <input
        className="input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={tr ? 'Ürün, marka veya model ara' : 'Search a product, brand or model'}
        aria-label={tr ? 'Katalogda ara' : 'Search the catalog'}
      />
      {error && <p className="error">{error}</p>}

      {!category && !query && (
        <div className="chip-grid">
          {categories(props.language).map((card) => (
            <button key={card.id} type="button" className="chip" onClick={() => void openCategory(card.id)}>
              <span>{card.label} · {card.count}</span>
            </button>
          ))}
        </div>
      )}

      {query && rows.length > 0 && (
        <div className="card list">
          {rows.map((row) => (
            <button key={`${row.c}-${row.m}`} type="button" className="catalog-row" onClick={() => void openRow(row)}>
              <span className="lead" aria-hidden="true">{row.b[0]?.toUpperCase() ?? '?'}</span>
              <span className="grow stack" style={{ gap: 3 }}>
                <span className="title">{row.l}</span>
                <span className="sub">{[row.b, ...row.a.slice(0, 2)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="count" aria-hidden="true">{row.n}</span>
              <Icon name="chevron" size={15} className="chev" />
            </button>
          ))}
        </div>
      )}

      {query && !rows.length && <div className="empty">{tr ? 'Eşleşen ürün yok.' : 'No matching product.'}</div>}

      {category && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="spread">
            <h2 className="section-title">{categoryName(category.name, props.language)}</h2>
            <button type="button" className="button ghost small" onClick={closeCategory}>
              {tr ? 'Kapat' : 'Close'}
            </button>
          </div>
          {!product && (
            <div className="card list">
              {category.products.map((item) => (
                <button key={`${item.brand}-${item.model}`} type="button" className="catalog-row" onClick={() => setProduct(item)}>
                  <span className="lead" aria-hidden="true">{item.brand[0]?.toUpperCase() ?? '?'}</span>
                  <span className="grow stack" style={{ gap: 3 }}>
                    <span className="title">{item.label}</span>
                    <span className="sub">{[item.brand, item.model].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="count" aria-hidden="true">{item.findings.length}</span>
                  <Icon name="chevron" size={15} className="chev" />
                </button>
              ))}
            </div>
          )}
          {product && (
            <div className="card stack">
              <div className="spread">
                <div className="stack" style={{ gap: 3 }}>
                  <h2 className="section-title">{product.label}</h2>
                  <span className="faint">{[product.brand, product.model].filter(Boolean).join(' · ')}</span>
                </div>
                <button type="button" className="button ghost small" onClick={() => setProduct(null)}>{tr ? 'Geri' : 'Back'}</button>
              </div>
              <p className="hint">
                {tr
                  ? `${product.findings.length} kaynaklı bulgu. Önem sırasına göre.`
                  : `${product.findings.length} sourced ${product.findings.length === 1 ? 'finding' : 'findings'}, most serious first.`}
              </p>
              {product.findings.map((finding, index) => {
                const rawUrl = finding.url ? cleanOutboundUrl(finding.url) : '';
                const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
                return (
                  <article className="finding" key={`${finding.url}-${index}`}>
                    <div className="row">
                      <span className={`severity ${finding.severity}`}>{SEVERITY_LABEL[finding.severity]?.[props.language] ?? finding.severity}</span>
                      <h3>{finding.title[props.language] || finding.title.en}</h3>
                    </div>
                    <p>{finding.body[props.language] || finding.body.en}</p>
                    <p>{finding.advice[props.language] || finding.advice.en}</p>
                    {safeUrl && <a href={safeUrl} target="_blank" rel="noopener noreferrer">{tr ? 'kaynağı aç' : 'open source'}</a>}
                  </article>
                );
              })}
              <button type="button" className="button block" onClick={() => props.onAsk(askQuestion(product.label, props.language))}>
                {tr ? 'Kriko’ya sor' : 'Ask Kriko'}
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
