import type { ReactNode } from 'react';
import { cleanOutboundUrl } from '@engine/outboundUrl';
import { isComparisonTable, parseMarkdownBlocks, winnerText } from '@engine/markdownTable';
import { MAX_BLOCK_CHARS, parseVisualBlock, scanVisualFences, type Visual } from '@engine/visuals';
import type { Source } from '@engine/types';

import { VisualCardBlock, VisualSkeleton } from './VisualCards';
import { shopLink } from './links';

type Segment =
  | { kind: 'prose'; text: string }
  | { kind: 'visual'; visual: Visual }
  | { kind: 'pending' };

/**
 * Repair model JSON quirks inside `kriko` fences — specifically markdown-linked
 * citations inside `"cites":[[\[3\]](https://...)[4]]` — before parsing.
 */
export function repairVisualJson(body: string): string {
  return body.replace(/"cites"\s*:\s*\[[\s\S]*?(?=\s*(?:,\s*"[a-z_]+"\s*:|\}))/gi, (match) => {
    const withoutUrls = match.replace(/\(https?:\/\/[^\s)]+\)/gi, '');
    const nums = [...withoutUrls.matchAll(/\\?\[(\d{1,3})\\?\]|\b(\d{1,3})\b/g)]
      .map((m) => Number(m[1] ?? m[2]))
      .filter((n) => Number.isInteger(n) && n > 0 && n < 1000);
    return `"cites":[${[...new Set(nums)].join(',')}]`;
  });
}

export function parseAnswerVisualSegments(source: string): Segment[] {
  const fences = scanVisualFences(source);
  if (!fences.length) return source.trim() ? [{ kind: 'prose', text: source }] : [];

  const out: Segment[] = [];
  const addProse = (text: string) => {
    if (text.trim()) out.push({ kind: 'prose', text });
  };

  let cursor = 0;
  for (const fence of fences) {
    addProse(source.slice(cursor, fence.start));
    cursor = fence.end;
    if (!fence.closed) {
      out.push({ kind: 'pending' });
      continue;
    }
    const rawBody = source.slice(fence.bodyStart, fence.bodyEnd);
    if (rawBody.length > MAX_BLOCK_CHARS) continue;
    const visual = parseVisualBlock(rawBody) ?? parseVisualBlock(repairVisualJson(rawBody));
    if (visual) out.push({ kind: 'visual', visual });
  }
  addProse(source.slice(cursor));
  return out;
}

function inline(
  text: string,
  sources: readonly Source[],
  key: string,
  onCite?: (n: number) => void,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\\?\[(\d{1,2})\\?\]|\*\*([^*]+)\*\*|`([^`]+)`/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    if (match[1] && match[2]) {
      const link = shopLink(match[2]);
      nodes.push(
        <a
          key={`${key}-${match.index}`}
          href={link.url}
          target="_blank"
          rel={link.affiliate ? 'noopener noreferrer sponsored' : 'noopener noreferrer'}
        >
          {match[1].replace(/\\([[\]])/g, '$1')}
        </a>,
      );
    } else if (match[3]) {
      const n = Number(match[3]);
      const source = sources.find((item) => item.n === n);
      const url = source ? cleanOutboundUrl(source.url) : '';
      if (onCite) {
        nodes.push(
          <button
            key={`${key}-${match.index}`}
            type="button"
            className="inline-cite"
            onClick={() => onCite(n)}
            title={source?.title || source?.host || `[${n}]`}
          >
            [{n}]
          </button>,
        );
      } else if (url) {
        nodes.push(<a key={`${key}-${match.index}`} href={url} target="_blank" rel="noopener noreferrer">[{n}]</a>);
      } else {
        nodes.push(<span key={`${key}-${match.index}`}>[{n}]</span>);
      }
    } else if (match[4]) {
      nodes.push(<strong key={`${key}-${match.index}`}>{match[4]}</strong>);
    } else if (match[5]) {
      nodes.push(<code key={`${key}-${match.index}`}>{match[5]}</code>);
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function ProseBlock({
  text,
  sources,
  onCite,
}: {
  text: string;
  sources: readonly Source[];
  onCite?: (n: number) => void;
}) {
  const blocks = parseMarkdownBlocks(text);
  const rendered: ReactNode[] = [];
  let listItems: Array<{ text: string; ordered: boolean }> = [];

  const flushList = () => {
    if (!listItems.length) return;
    const ordered = listItems[0].ordered;
    const Tag = ordered ? 'ol' : 'ul';
    const items = listItems;
    listItems = [];
    rendered.push(
      <Tag key={`list-${rendered.length}`}>
        {items.map((item, idx) => (
          <li key={idx}>{inline(item.text, sources, `li-${rendered.length}-${idx}`, onCite)}</li>
        ))}
      </Tag>,
    );
  };

  blocks.forEach((block, index) => {
    if (block.kind === 'li') {
      const ordered = /^\d+\.$/.test(block.marker);
      if (listItems.length && listItems[0].ordered !== ordered) flushList();
      listItems.push({ text: block.text, ordered });
      return;
    }
    flushList();
    if (block.kind === 'h') {
      rendered.push(<h3 key={`h-${index}`}>{inline(block.text, sources, `h-${index}`, onCite)}</h3>);
    } else if (block.kind === 'quote') {
      rendered.push(<blockquote key={`q-${index}`}>{inline(block.text, sources, `q-${index}`, onCite)}</blockquote>);
    } else if (block.kind === 'hr') {
      rendered.push(<hr key={`hr-${index}`} />);
    } else if (block.kind === 'table') {
      const isCmp = isComparisonTable(block.table);
      rendered.push(
        <div className="answer-table-wrap" key={`tbl-${index}`}>
          <table className={`answer-table${isCmp ? ' is-compare' : ''}`}>
            <thead>
              <tr>
                {block.table.header.map((cell, col) => (
                  <th key={col} style={{ textAlign: block.table.align[col] ?? 'left' }}>
                    {inline(cell, sources, `th-${index}-${col}`, onCite)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, col) => {
                    const won = winnerText(cell);
                    const display = won ?? cell;
                    return (
                      <td
                        key={col}
                        className={won ? 'is-win' : ''}
                        style={{ textAlign: block.table.align[col] ?? 'left' }}
                      >
                        {inline(display, sources, `td-${index}-${rowIndex}-${col}`, onCite)}
                        {won ? ' ★' : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else {
      rendered.push(<p key={`p-${index}`}>{inline(block.text, sources, `p-${index}`, onCite)}</p>);
    }
  });

  flushList();
  return <>{rendered}</>;
}

export function Answer({
  text,
  sources,
  tr = false,
  onCite,
}: {
  text: string;
  sources: Source[];
  tr?: boolean;
  onCite?: (n: number) => void;
}) {
  const segments = parseAnswerVisualSegments(text);
  return (
    <div className="answer-text">
      {segments.map((segment, index) => {
        if (segment.kind === 'pending') return <VisualSkeleton key={`skel-${index}`} />;
        if (segment.kind === 'visual') {
          return <VisualCardBlock key={`vis-${index}`} visual={segment.visual} sources={sources} tr={tr} onCite={onCite} />;
        }
        return <ProseBlock key={`prose-${index}`} text={segment.text} sources={sources} onCite={onCite} />;
      })}
    </div>
  );
}
