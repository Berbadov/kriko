import { useEffect, useState } from 'react';

import type { SponsorContext } from '../providers/types';
import { sponsorEligible } from './eligibility';
import { fetchSponsor, type SponsorAd } from './provider';

export function SponsorSlot(props: {
  publisherId: string;
  enabled: boolean;
  context: SponsorContext | null;
  language: 'en' | 'tr';
  keywords?: string[];
}) {
  const [ad, setAd] = useState<SponsorAd | null>(null);
  useEffect(() => {
    if (!props.enabled || !props.publisherId || !props.context) {
      setAd(null);
      return;
    }
    const controller = new AbortController();
    void fetchSponsor(props.publisherId, props.keywords ?? [], controller.signal).then((next) => {
      if (!controller.signal.aborted) setAd(next);
    });
    return () => controller.abort();
  }, [props.enabled, props.publisherId, props.context, props.keywords]);

  if (!props.enabled || !props.publisherId || !props.context || !ad || !sponsorEligible(ad, props.context)) {
    return null;
  }
  return (
    <aside className="sponsor" aria-label={props.language === 'tr' ? 'Sponsor' : 'Sponsor'}>
      <div className="sponsor-head">
        <span>{props.language === 'tr' ? 'Sponsor' : 'Sponsor'}</span>
        <span aria-hidden="true">↗</span>
      </div>
      <a className="sponsor-body" href={ad.url} target="_blank" rel="noopener noreferrer sponsored">
        <span className="grow stack" style={{ gap: 2 }}>
          <span className="sponsor-title">{ad.text.split('\n')[0]}</span>
          {ad.text.includes('\n') && <span className="sponsor-text">{ad.text.split('\n').slice(1).join(' ')}</span>}
        </span>
        <span className="sponsor-go" aria-hidden="true">↗</span>
      </a>
    </aside>
  );
}
