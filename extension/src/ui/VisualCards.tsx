import {
  bestColumn,
  formatMoney,
  longCost,
  numericValue,
  sourcedPlaces,
  sourcedProducts,
  type Visual,
} from '@engine/visuals';
import { cleanOutboundUrl } from '@engine/outboundUrl';
import type { Source } from '@engine/types';

import { Icon } from './Icon';
import { ShopLink } from './ShopLink';

const LEVEL_COPY = {
  good: { en: 'Good', tr: 'İyi' },
  caution: { en: 'Caution', tr: 'Dikkat' },
  avoid: { en: 'Avoid', tr: 'Kaçının' },
  unknown: { en: 'Unknown', tr: 'Belirsiz' },
} as const;

const SEVERITY_COPY = {
  high: { en: 'High', tr: 'Yüksek' },
  medium: { en: 'Medium', tr: 'Orta' },
  low: { en: 'Low', tr: 'Düşük' },
} as const;

const FREQUENCY_COPY = {
  common: { en: 'Common', tr: 'Yaygın' },
  some: { en: 'Some', tr: 'Bazen' },
  rare: { en: 'Rare', tr: 'Nadir' },
} as const;

const LEVEL_FILL = { good: 1, caution: 0.6, avoid: 0.3, unknown: 0.2 } as const;
const FREQUENCY_DOTS = { common: 3, some: 2, rare: 1 } as const;

function safeHttpUrl(raw: string): string {
  const cleaned = raw ? cleanOutboundUrl(raw) : '';
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

function CitePills({
  cites,
  sources,
  tr,
  onCite,
}: {
  cites?: number[];
  sources: readonly Source[];
  tr: boolean;
  onCite?: (n: number) => void;
}) {
  if (!cites?.length) return null;
  return (
    <span className="vc-cites">
      {cites.map((n) => {
        const source = sources.find((row) => row.n === n);
        const url = source ? safeHttpUrl(source.url) : '';
        if (onCite) {
          return (
            <button
              key={n}
              type="button"
              className="vc-cite"
              title={source?.title || source?.host || (tr ? `Kaynak ${n}` : `Source ${n}`)}
              onClick={() => onCite(n)}
            >
              [{n}]
            </button>
          );
        }
        return url ? (
          <a key={n} className="vc-cite" href={url} target="_blank" rel="noopener noreferrer">
            [{n}]
          </a>
        ) : (
          <span key={n} className="vc-cite">[{n}]</span>
        );
      })}
    </span>
  );
}

export function VisualCardBlock({
  visual,
  sources,
  tr,
  onCite,
}: {
  visual: Visual;
  sources: readonly Source[];
  tr: boolean;
  onCite?: (n: number) => void;
}) {
  const lang = tr ? 'tr' : 'en';

  if (visual.type === 'verdict') {
    const radius = 24;
    const circ = 2 * Math.PI * radius;
    const fraction = visual.score === undefined ? LEVEL_FILL[visual.level] : Math.max(0.04, Math.min(1, visual.score / 100));
    return (
      <section className={`vc-card vc-verdict is-${visual.level}`}>
        <div className="vc-gauge">
          <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
            <circle cx="30" cy="30" r={radius} className="vc-gauge-track" />
            <circle
              cx="30"
              cy="30"
              r={radius}
              className={`vc-gauge-fill is-${visual.level}`}
              strokeDasharray={`${circ * fraction} ${circ}`}
              transform="rotate(-90 30 30)"
            />
          </svg>
          {visual.score !== undefined && (
            <span className="vc-gauge-score" aria-label={tr ? `Puan: ${visual.score} / 100` : `Score: ${visual.score} out of 100`}>
              {visual.score}
            </span>
          )}
        </div>
        <div className="vc-verdict-copy">
          <span className={`vc-level-tag is-${visual.level}`}>{LEVEL_COPY[visual.level][lang]}</span>
          <h3 className="vc-verdict-title">{visual.title}</h3>
          {visual.line && <p className="vc-verdict-line">{visual.line}</p>}
        </div>
      </section>
    );
  }

  if (visual.type === 'issues') {
    return (
      <section className="vc-card vc-issues">
        {visual.items.map((item, index) => (
          <div className="vc-issue-row" key={`${item.name}-${index}`}>
            <div className="vc-issue-head">
              <span className={`vc-sev is-${item.severity}`}>{SEVERITY_COPY[item.severity][lang]}</span>
              <span className="vc-issue-name">{item.name}</span>
              {item.cost && !longCost(item.cost) && <span className="vc-issue-cost">{item.cost}</span>}
            </div>
            {item.cost && longCost(item.cost) && <p className="vc-issue-cost-long">{item.cost}</p>}
            {(item.frequency || item.cites?.length) && (
              <div className="vc-issue-foot">
                {item.frequency && (
                  <span className="vc-freq" aria-label={FREQUENCY_COPY[item.frequency][lang]} title={FREQUENCY_COPY[item.frequency][lang]}>
                    {[0, 1, 2].map((dot) => (
                      <span key={dot} className={`vc-freq-dot${dot < FREQUENCY_DOTS[item.frequency!] ? ' is-on' : ''}`} />
                    ))}
                    <span className="vc-freq-label">{FREQUENCY_COPY[item.frequency][lang]}</span>
                  </span>
                )}
                <CitePills cites={item.cites} sources={sources} tr={tr} onCite={onCite} />
              </div>
            )}
          </div>
        ))}
      </section>
    );
  }

  if (visual.type === 'compare') {
    return (
      <section className="vc-card vc-compare">
        <div className="vc-compare-scroll">
          <table className="vc-compare-table">
            <thead>
              <tr>
                <th scope="col" />
                {visual.items.map((item) => (
                  <th key={item} scope="col">{item}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visual.rows.map((row, rowIndex) => {
                const nums = row.values.map(numericValue);
                const usable = nums.filter((v): v is number => v !== null);
                const max = usable.length >= 2 ? Math.max(...usable) : 0;
                const winner = row.better ? bestColumn(row) : -1;
                return (
                  <tr key={`${row.label}-${rowIndex}`}>
                    <th scope="row">{row.label}</th>
                    {visual.items.map((_, col) => {
                      const isWinner = col === winner;
                      const val = row.values[col] ?? '';
                      const num = nums[col];
                      return (
                        <td key={col} className={isWinner ? 'is-win' : ''}>
                          <span>{String(val)}{isWinner ? ' ★' : ''}</span>
                          {usable.length >= 2 && num !== null && max > 0 && (
                            <div className="vc-bar-track" aria-hidden="true">
                              <div className={`vc-bar-fill${isWinner ? ' is-win' : ''}`} style={{ width: `${Math.max(8, (num / max) * 100)}%` }} />
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (visual.type === 'price') {
    const span = Math.max(1, visual.high - visual.low);
    const pct = (value: number) => `${Math.max(0, Math.min(100, ((value - visual.low) / span) * 100))}%`;
    const money = (amount: number) => formatMoney(amount, visual.currency);
    return (
      <section className="vc-card vc-price">
        <span className="label">{tr ? 'Tipik fiyat' : 'Typical price'}</span>
        <div className="vc-price-main">{money(visual.typical)}</div>
        <div className="vc-range-track" aria-hidden="true">
          <div className="vc-range-marker" style={{ left: pct(visual.typical) }} />
          {visual.points?.map((point, index) => (
            <div key={`${point.label}-${index}`} className="vc-range-dot" style={{ left: pct(point.amount) }} title={`${point.label}: ${money(point.amount)}`} />
          ))}
        </div>
        <div className="vc-price-ends">
          <span>{money(visual.low)}</span>
          <span>{money(visual.high)}</span>
        </div>
        {visual.points && visual.points.length > 0 && (
          <p className="faint">{visual.points.map((point) => `${point.label} ${money(point.amount)}`).join(' · ')}</p>
        )}
      </section>
    );
  }

  if (visual.type === 'proscons') {
    return (
      <section className="vc-card vc-proscons">
        {visual.pros.length > 0 && (
          <div className="vc-pc-col">
            <span className="vc-pc-head is-pro">{tr ? 'Artılar' : 'Pros'}</span>
            <ul>
              {visual.pros.map((line, index) => (
                <li key={index}><Icon name="check" size={13} className="vc-pc-ico is-pro" /><span>{line}</span></li>
              ))}
            </ul>
          </div>
        )}
        {visual.cons.length > 0 && (
          <div className="vc-pc-col">
            <span className="vc-pc-head">{tr ? 'Eksiler' : 'Cons'}</span>
            <ul>
              {visual.cons.map((line, index) => (
                <li key={index}><Icon name="minus" size={13} className="vc-pc-ico" /><span>{line}</span></li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  if (visual.type === 'timeline') {
    return (
      <section className="vc-card vc-timeline">
        {visual.items.map((item, index) => (
          <div className="vc-tl-row" key={`${item.when}-${index}`}>
            <span className="vc-tl-when">{item.when}</span>
            <span className="vc-tl-what">{item.what}</span>
          </div>
        ))}
      </section>
    );
  }

  if (visual.type === 'specs') {
    return (
      <section className="vc-card vc-specs">
        {visual.rows.map((row, index) => (
          <div className="vc-spec-row" key={`${row.label}-${index}`}>
            <span className="vc-spec-label">{row.label}</span>
            <span className="vc-spec-value">{row.value}</span>
          </div>
        ))}
      </section>
    );
  }

  if (visual.type === 'products') {
    const items = sourcedProducts(visual, sources);
    if (!items.length) return null;
    return (
      <section className="vc-products">
        {items.map(({ item, source }) => (
          <ShopLink key={item.url} className="vc-product-row" url={source.url}>
            <div className="vc-product-copy">
              <b>{item.name}</b>
              <span>{[item.price, item.shop || source.host, item.why].filter(Boolean).join(' · ')}</span>
            </div>
            <span aria-hidden="true">↗</span>
          </ShopLink>
        ))}
      </section>
    );
  }

  if (visual.type === 'places') {
    const items = sourcedPlaces(visual, sources);
    if (!items.length) return null;
    return (
      <section className="vc-products">
        {items.map((source) => {
          const href = safeHttpUrl(source.url);
          const content = (
            <>
              <div className="vc-product-copy">
                <b>{source.place?.name || source.title}</b>
                <span>{[source.place?.address, source.place?.phone].filter(Boolean).join(' · ')}</span>
              </div>
              {href && <span aria-hidden="true">↗</span>}
            </>
          );
          return href ? (
            <a key={source.url} className="vc-product-row" href={href} target="_blank" rel="noopener noreferrer">
              {content}
            </a>
          ) : (
            <div key={source.url} className="vc-product-row">{content}</div>
          );
        })}
      </section>
    );
  }

  return null;
}

export function VisualSkeleton() {
  return (
    <div className="vc-card vc-skeleton" aria-hidden="true">
      <div className="vc-skel-line" style={{ width: '42%' }} />
      <div className="vc-skel-line" style={{ width: '88%' }} />
      <div className="vc-skel-line" style={{ width: '64%' }} />
    </div>
  );
}
