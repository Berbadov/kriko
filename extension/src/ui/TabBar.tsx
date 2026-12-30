import { useRef } from 'react';
import { Icon, type IconName } from './Icon';
import type { View } from './App';

const TABS: Array<{ view: View; icon: IconName; en: string; tr: string }> = [
  { view: 'chat', icon: 'check', en: 'Check', tr: 'Kontrol' },
  { view: 'prices', icon: 'track', en: 'Tracking', tr: 'Takip' },
  { view: 'compare', icon: 'compare', en: 'Compare', tr: 'Karşılaştır' },
  { view: 'vault', icon: 'box', en: 'Your things', tr: 'Eşyaların' },
];

/** The phone shell's four tabs, compact for the panel. */
export function TabBar({ active, language, compareCount, onSelect }: {
  active: View;
  language: 'en' | 'tr';
  compareCount: number;
  onSelect: (view: View) => void;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = TABS.findIndex((tab) => tab.view === active);

  const move = (index: number) => {
    const next = (index + TABS.length) % TABS.length;
    onSelect(TABS[next].view);
    tabRefs.current[next]?.focus();
  };

  return (
    <nav className="tabbar" role="tablist" aria-label={language === 'tr' ? 'Çalışma alanı' : 'Workspace'}>
      {TABS.map((tab, index) => {
        const selected = active === tab.view;
        const label = language === 'tr' ? tab.tr : tab.en;
        const badge = tab.view === 'compare' ? compareCount : 0;
        const tabIndex = selected || (activeIndex === -1 && index === 0) ? 0 : -1;
        return (
          <button
            key={tab.view}
            ref={(node) => { tabRefs.current[index] = node; }}
            type="button"
            role="tab"
            tabIndex={tabIndex}
            className="tabbar-item"
            aria-selected={selected}
            aria-label={badge > 0 ? `${label}, ${badge}` : label}
            onClick={() => onSelect(tab.view)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') { event.preventDefault(); move(index + 1); }
              else if (event.key === 'ArrowLeft') { event.preventDefault(); move(index - 1); }
              else if (event.key === 'Home') { event.preventDefault(); move(0); }
              else if (event.key === 'End') { event.preventDefault(); move(TABS.length - 1); }
            }}
          >
            <Icon name={tab.icon} size={19} />
            <span>{label}</span>
            {badge > 0 && <span className="tabbar-badge" aria-hidden="true">{badge}</span>}
          </button>
        );
      })}
    </nav>
  );
}
