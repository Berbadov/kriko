import {
  MAX_BLOCK_CHARS,
  MAX_VISUALS,
  parseVisualBlock,
  scanVisualFences,
  type AnswerSegment,
  type Visual,
} from '@engine/visuals';

/**
 * Repair common LLM JSON slips inside ```kriko blocks (such as markdown links
 * injected into `"cites"` arrays like `[\[3\]](https://...)[4]` or trailing commas)
 * before handing the block to the engine's strict visual validator.
 */
export function repairVisualJson(body: string): string {
  let repaired = body.trim();
  if (!repaired) return repaired;

  // Repair malformed `"cites": ...` values where citation links leaked into JSON.
  repaired = repaired.replace(/"cites"\s*:\s*([^}\n]+)/g, (full, rawValue: string) => {
    const trimmed = rawValue.trim();
    const trailingComma = trimmed.endsWith(',') ? ',' : '';
    if (/^\[\s*(?:\d+\s*(?:,\s*\d+\s*)*)?\],?$/.test(trimmed)) return full;
    // Strip URLs inside markdown links `(https://...)` before extracting source numbers.
    const withoutUrls = trimmed.replace(/\(\s*https?:\/\/[^)\s]+\s*\)/gi, ' ');
    const nums: number[] = [];
    for (const match of withoutUrls.matchAll(/\b(\d{1,3})\b/g)) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n > 0 && n < 1000 && !nums.includes(n)) nums.push(n);
    }
    return `"cites":[${nums.join(',')}]${trailingComma}`;
  });

  // Remove trailing commas before closing brackets/braces.
  repaired = repaired.replace(/,\s*([}\]])/g, '$1');
  return repaired;
}

export function parseKrikoVisual(body: string): Visual | null {
  const direct = parseVisualBlock(body);
  if (direct) return direct;
  if (body.trim().length > MAX_BLOCK_CHARS * 2) return null;
  const repaired = repairVisualJson(body);
  if (repaired === body.trim()) return null;
  return parseVisualBlock(repaired);
}

/**
 * Split an answer into prose, parsed Kriko visual cards, and pending skeletons
 * for still-streaming fences. Unlike the raw parser, this also recovers blocks
 * whose JSON had mangled markdown citation links.
 */
export function parseExtensionSegments(source: string, maxVisuals = MAX_VISUALS): AnswerSegment[] {
  const fences = scanVisualFences(source);
  if (!fences.length) return source.trim() ? [{ kind: 'prose', text: source }] : [];

  const out: AnswerSegment[] = [];
  const addProse = (text: string) => {
    if (text.trim()) out.push({ kind: 'prose', text });
  };
  let cursor = 0;
  let drawn = 0;
  for (const fence of fences) {
    addProse(source.slice(cursor, fence.start));
    cursor = fence.end;
    if (!fence.closed) {
      // Try parsing in case the closing ``` was truncated at the end of output.
      const body = source.slice(fence.bodyStart, fence.bodyEnd);
      const recovered = drawn < maxVisuals ? parseKrikoVisual(body) : null;
      if (recovered) {
        drawn += 1;
        out.push({ kind: 'visual', visual: recovered });
      } else {
        out.push({ kind: 'pending' });
      }
      continue;
    }
    if (drawn >= maxVisuals) continue;
    const visual = parseKrikoVisual(source.slice(fence.bodyStart, fence.bodyEnd));
    if (!visual) continue;
    drawn += 1;
    out.push({ kind: 'visual', visual });
  }
  addProse(source.slice(cursor));
  return out;
}
