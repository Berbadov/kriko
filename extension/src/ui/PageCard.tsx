import { cleanOutboundUrl } from '@engine/outboundUrl';

import type { PageProduct } from '../page/product';
import { Icon } from './Icon';

/**
 * The current product page, read locally by the content snapshot: name, price
 * and the shop's letter, with the three one-tap actions the phone puts on a
 * detected page.
 */
export function PageCard(props: {
  product: PageProduct;
  tr: boolean;
  tracking?: boolean;
  compared?: boolean;
  onCheck: () => void;
  onTrack: () => void;
  onCompare: () => void;
}) {
  const { product, tr } = props;
  const letter = (product.host || product.title || '?')[0].toUpperCase();
  const price = [product.price, product.currency].filter(Boolean).join(' ');
  const href = product.url ? cleanOutboundUrl(product.url) : '';
  const safeHref = /^https?:\/\//i.test(href) ? href : '';
  return (
    <section className="page-card" aria-label={tr ? 'Açık sayfadaki ürün' : 'Product on this page'}>
      <span className="page-card-fav" aria-hidden="true">{letter}</span>
      <div className="page-card-copy">
        {safeHref ? (
          <a className="page-card-name" href={safeHref} target="_blank" rel="noopener noreferrer">
            {product.title}
          </a>
        ) : (
          <span className="page-card-name">{product.title}</span>
        )}
        <span className="page-card-meta">{[price, product.host].filter(Boolean).join(' · ') || (tr ? 'Fiyat okunamadı' : 'Price not found')}</span>
      </div>
      <div className="page-card-actions">
        <button type="button" className="page-action" onClick={props.onCheck}>
          <Icon name="scan" size={15} />
          <span>{tr ? 'Kontrol et' : 'Check'}</span>
        </button>
        <button type="button" className="page-action" onClick={props.onTrack} disabled={props.tracking} aria-pressed={props.tracking}>
          <Icon name="track" size={15} />
          <span>{props.tracking ? (tr ? 'Takibe alındı' : 'Tracked') : (tr ? 'Takip et' : 'Track')}</span>
        </button>
        <button type="button" className="page-action" onClick={props.onCompare} disabled={props.compared} aria-pressed={props.compared}>
          <Icon name="compare" size={15} />
          <span>{props.compared ? (tr ? 'Listede' : 'Added') : (tr ? 'Karşılaştır' : 'Compare')}</span>
        </button>
      </div>
    </section>
  );
}
