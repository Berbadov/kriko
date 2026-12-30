import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';

import { currentAffiliateRules, loadAffiliates, subscribeAffiliates, type AffiliateRule } from '../ads/affiliate';
import { affiliateNote, earnsCommission, openedLink, shownLink } from './links';

export function useAffiliateRules(): readonly AffiliateRule[] {
  const value = useSyncExternalStore(subscribeAffiliates, currentAffiliateRules, currentAffiliateRules);
  useEffect(() => { void loadAffiliates(); }, []);
  return value;
}

/**
 * A shop or source link. The `href` stays clean, so the link the reader sees,
 * copies or hovers carries no tag. Kriko's tag is added only when the reader
 * clicks it.
 */
export function ShopLink(props: { url: string; className?: string; title?: string; children: ReactNode }) {
  const rules = useAffiliateRules();
  const href = shownLink(props.url);
  if (!/^https?:\/\//i.test(href)) {
    return <span className={props.className} title={props.title}>{props.children}</span>;
  }
  const commission = earnsCommission(props.url, rules);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button > 1) return;
    const target = openedLink(props.url, rules);
    if (target === href) return;
    event.preventDefault();
    window.open(target, '_blank', 'noopener,noreferrer');
  };
  return (
    <a
      className={props.className}
      title={props.title}
      href={href}
      target="_blank"
      rel={commission ? 'noopener noreferrer sponsored' : 'noopener noreferrer'}
      onClick={open}
      onAuxClick={open}
    >
      {props.children}
    </a>
  );
}

/** The commission disclosure, shown only when one of the shown links gets Kriko's tag. */
export function AffiliateNote(props: { urls: readonly string[]; tr: boolean }) {
  const rules = useAffiliateRules();
  if (!rules.length || !props.urls.some((url) => earnsCommission(url, rules))) return null;
  return <p className="hint affiliate-note" data-testid="affiliate-note">{affiliateNote(props.tr)}</p>;
}
