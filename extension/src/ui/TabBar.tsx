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
  return (
    <nav className="tabbar" role="tablist" aria-label={language === 'tr' ? 'Çalışma alanı' : 'Workspace'}>
      {TABS.map((tab) => {
        const selected = active === tab.view;
        const label = language === 'tr' ? tab.tr : tab.en;
        const badge = tab.view === 'compare' ? compareCount : 0;
        return (
          <button
            key={tab.view}
            type="button"
            role="tab"
            className="tabbar-item"
            aria-selected={selected}
            aria-label={badge > 0 ? `${label}, ${badge}` : label}
            onClick={() => onSelect(tab.view)}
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
