import { useEffect, useRef, useState } from 'react';

import type { SponsorContext } from '../providers/types';
import { sponsorEligible } from './eligibility';
import { fetchSponsor, type SponsorAd } from './provider';
import { Icon } from '../ui/Icon';

export const ETHICALADS_ATTRIBUTION = 'https://www.ethicalads.io/advertisers/?ref=kriko';

/**
 * The free plan's ad slot, served through the Kriko gateway. Paid plans,
 * own-key and local routes pass `enabled: false`; a session token and the
 * free plan are checked here again so the slot can never render for them.
 */
export function SponsorSlot(props: {
  gateway: string;
  token: string;
  plan: string;
  enabled: boolean;
  context: SponsorContext | null;
  language: 'en' | 'tr';
}) {
  const tr = props.language === 'tr';
  const [ad, setAd] = useState<SponsorAd | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const counted = useRef(false);
  const allowed = props.enabled && props.plan === 'free' && Boolean(props.token) && Boolean(props.context);

  useEffect(() => {
    counted.current = false;
    if (!allowed || !props.context) {
      setAd(null);
      return;
    }
    const keywords = props.context.category ? [props.context.category] : [];
    const controller = new AbortController();
    void fetchSponsor(props.gateway, props.token, keywords, props.language, controller.signal).then((next) => {
      if (!controller.signal.aborted) setAd(next);
    });
    return () => controller.abort();
  }, [allowed, props.gateway, props.token, props.plan, props.context, props.language]);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || !ad) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (timer === undefined) {
            timer = window.setTimeout(() => {
              if (!counted.current) {
                counted.current = true;
                new Image().src = ad.viewUrl;
              }
            }, 1000);
          }
        } else if (timer !== undefined) {
          window.clearTimeout(timer);
          timer = undefined;
        }
      }
    }, { threshold: [0.5] });
    observer.observe(node);
    return () => {
      observer.disconnect();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ad]);

  if (!allowed || !props.context || !ad || !sponsorEligible(ad, props.context)) {
    return null;
  }
  return (
    <aside className="sponsor" ref={cardRef} aria-label={tr ? 'Reklam' : 'Advertisement'}>
      <div className="sponsor-head">
        <span className="sponsor-tag">{tr ? 'Reklam' : 'Ad'}</span>
        <a className="sponsor-by" href={ETHICALADS_ATTRIBUTION} target="_blank" rel="noopener noreferrer sponsored">
          {tr ? 'EthicalAds reklamı' : 'Ads by EthicalAds'}
          <Icon name="share" size={10} />
        </a>
      </div>
      <a className="sponsor-body" href={ad.link} target="_blank" rel="noopener noreferrer sponsored">
        <span className="grow stack" style={{ gap: 2 }}>
          <span className="sponsor-title">{ad.headline}</span>
          {ad.content && <span className="sponsor-text">{ad.content}</span>}
          <span className="sponsor-meta">
            {ad.cta && <span className="sponsor-cta">{ad.cta}</span>}
            {ad.linkDomain && <span className="sponsor-domain">{ad.linkDomain}</span>}
            <Icon name="share" size={12} className="sponsor-go" />
          </span>
        </span>
      </a>
    </aside>
  );
}
