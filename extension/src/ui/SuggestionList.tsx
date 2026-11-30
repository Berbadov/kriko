import type { ReactNode } from 'react';
import type { Suggestion } from '@engine/suggest';

function marked(text: string, ranges: [number, number][]) {
  if (!ranges.length) return text;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], index) => {
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(<strong key={index}>{text.slice(start, end)}</strong>);
    cursor = end;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export function Suggestions(props: {
  items: Suggestion[];
  active: number;
  language: 'en' | 'tr';
  onPick: (suggestion: Suggestion) => void;
  onHover: (index: number) => void;
}) {
  if (!props.items.length) return null;
  const tr = props.language === 'tr';
  return (
    <div className="suggestions" role="listbox" aria-label={tr ? 'Sorgu önerileri' : 'Query suggestions'}>
      <div className="sug-head">
        <span>{tr ? 'Öneriler' : 'Suggestions'}</span>
        <span>{props.items.length}</span>
      </div>
      {props.items.map((item, index) => (
        <button
          key={`${item.kind}-${item.text}`}
          type="button"
          className="sug-row"
          role="option"
          aria-selected={index === props.active}
          onMouseEnter={() => props.onHover(index)}
          onClick={() => props.onPick(item)}
        >
          <span className={`sug-ico ${item.kind}`} aria-hidden="true">
            {item.kind === 'history' ? '↺' : item.kind === 'catalog' ? 'K' : '⌕'}
          </span>
          <span className="sug-text">{marked(item.text, item.match)}</span>
          <span className="sug-go" aria-hidden="true">↗</span>
        </button>
      ))}
      <div className="sug-foot">
        {tr ? '↑↓ gez · Enter tamamla · Esc kapat' : '↑↓ move · Enter complete · Esc close'}
      </div>
    </div>
  );
}
