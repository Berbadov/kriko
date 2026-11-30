import type { View } from './App';
import { Icon, type IconName } from './Icon';

const ROWS: Array<{ view: View; icon: IconName; en: string; tr: string; subEn: string; subTr: string }> = [
  { view: 'ai', icon: 'sparkle', en: 'AI source', tr: 'Yapay zekâ kaynağı', subEn: 'Kriko free, Chrome, own key', subTr: 'Kriko ücretsiz, Chrome, kendi anahtarın' },
  { view: 'priorities', icon: 'sliders', en: 'Priorities', tr: 'Öncelikler', subEn: 'What matters in the ranking', subTr: 'Sıralamada ne önemli' },
  { view: 'sources', icon: 'globe', en: 'Your sources', tr: 'Kaynakların', subEn: 'Boost or block a source', subTr: 'Bir kaynağı öne çıkar veya engelle' },
  { view: 'prices', icon: 'track', en: 'Tracking', tr: 'Takip', subEn: 'Prices checked on their own schedule', subTr: 'Fiyatlar kendi aralığında kontrol edilir' },
  { view: 'vault', icon: 'box', en: 'Your things', tr: 'Eşyaların', subEn: 'Purchases, receipts, notes', subTr: 'Alışveriş, fiş, not' },
  { view: 'catalog', icon: 'squares', en: 'Catalog', tr: 'Katalog', subEn: 'Known products and findings', subTr: 'Bilinen ürünler ve bulgular' },
  { view: 'history', icon: 'history', en: 'History', tr: 'Geçmiş', subEn: 'Earlier checks', subTr: 'Önceki kontroller' },
];

export function SettingsHome(props: { language: 'en' | 'tr'; onOpen: (view: View) => void }) {
  const tr = props.language === 'tr';
  return (
    <main className="screen">
      <h1 className="screen-title">{tr ? 'Ayarlar' : 'Settings'}</h1>
      <p className="screen-sub">
        {tr ? 'Öncelikler ve kaynaklar yalnızca senin sıralamanı değiştirir.' : 'Priorities and sources change only your own ranking.'}
      </p>
      <div className="card plain">
        {ROWS.map((row) => (
          <button key={row.view} type="button" className="list-link" onClick={() => props.onOpen(row.view)}>
            <span className="lead" aria-hidden="true"><Icon name={row.icon} size={19} /></span>
            <span className="grow stack" style={{ gap: 3 }}>
              <span className="title">{tr ? row.tr : row.en}</span>
              <span className="sub">{tr ? row.subTr : row.subEn}</span>
            </span>
            <Icon name="chevron" size={15} className="chev" />
          </button>
        ))}
      </div>
      <p className="hint" style={{ padding: '0 2px' }}>
        {tr ? 'Her şey bu tarayıcıda kalır. Paylaşım yalnızca açık izinle.' : 'Everything stays in this browser. Sharing only with explicit opt-in.'}
      </p>
    </main>
  );
}
