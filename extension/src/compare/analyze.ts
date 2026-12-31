import type { Source, Step } from '@engine/types';

import { signedOut } from '../account/magnet';
import { runKrikoTurn } from '../engine-bridge/turn';
import { createSession, type StoredSession } from '../engine-bridge/session';
import type { Priority } from '../priorities/model';
import type { Settings } from '../providers/types';
import { enrichCompareItem } from './enrich';
import type { CompareItem, CompareVerdict, Criterion } from './store';

export interface CompareAnalysisOutcome {
  items: CompareItem[];
  verdict: CompareVerdict | null;
  error?: string;
}

interface ExtractedRow {
  label: string;
  values: string[];
  scores?: Array<number | null>;
  winnerIndex?: number;
  sourceNums?: number[];
}

interface ExtractedCompareJson {
  winnerIndex?: number;
  verdictTitle?: string;
  verdictSummary?: string;
  prices?: string[];
  rows?: ExtractedRow[];
}

function tryParseJson(text: string): ExtractedCompareJson | null {
  const fences = [...text.matchAll(/```(?:json|kriko-compare|kriko)?\s*([\s\S]*?)```/gi)];
  const candidates = [
    ...fences.map((match) => match[1]),
    text.indexOf('{') !== -1 && text.lastIndexOf('}') > text.indexOf('{')
      ? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
      : '',
  ].filter(Boolean);

  for (const raw of candidates) {
    try {
      const parsed = JSON.parse(raw.trim()) as ExtractedCompareJson;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.rows)) return parsed;
    } catch {
      // Try next block
    }
  }
  return null;
}

export async function analyzeComparison(input: {
  items: CompareItem[];
  priorities: readonly Priority[];
  focusNote: string;
  settings: Settings;
  session: StoredSession | null;
  onSession?: (session: StoredSession) => void;
  signal?: AbortSignal;
  onStep?: (step: Step) => void;
}): Promise<CompareAnalysisOutcome> {
  const { items, priorities, focusNote, settings, signal, onStep } = input;
  const language = settings.language;
  const tr = language === 'tr';

  const seeded = await Promise.all(items.map((item) => enrichCompareItem(item, language)));
  let activeSession = input.session;
  if (settings.route === 'kriko' && !activeSession && !(await signedOut())) {
    activeSession = await createSession(settings);
    input.onSession?.(activeSession);
  }

  const ordered = [...priorities]
    .filter((p) => p.level > 0)
    .sort((a, b) => b.level - a.level);
  const criteriaList = ordered.length
    ? ordered.map((p) => `${tr ? p.tr : p.en} (weight ${p.level}/2)`).join(', ')
    : (tr ? 'Güvenlik, Güvenilirlik, Tamir, Fiyat' : 'Safety, Reliability, Repairability, Price');

  const productList = seeded.map((item, idx) => `${idx}: "${item.title}"`).join(', ');
  const knownContext = seeded
    .map((item, idx) => {
      if (!item.criteria?.length) return '';
      const facts = item.criteria.slice(0, 4).map((c) => `- ${c.label}: ${c.value}`).join('\n');
      return `Known catalog notes for product ${idx} (${item.title}):\n${facts}`;
    })
    .filter(Boolean)
    .join('\n\n');

  const prompt = [
    `Compare these ${seeded.length} exact products using live web evidence: ${productList}.`,
    `Weight comparison criteria by reader priorities: ${criteriaList}.`,
    focusNote.trim() ? `Extra reader focus: ${focusNote.trim()}` : '',
    knownContext,
    `Research owner fault reports, safety/recalls, repairability, and typical prices in ${settings.currency}.`,
    `Return ONLY a single \`\`\`json block (with text in ${tr ? 'Turkish' : 'English'}) in this exact shape:`,
    `{"winnerIndex":0,"verdictTitle":"Exact winning product name","verdictSummary":"Concise weighted conclusion citing [1], [2].","prices":["price 0","price 1"],"rows":[{"label":"Known faults","values":["per product"],"scores":[75,60],"winnerIndex":0,"sourceNums":[1,2]}]}`,
    `Include 4 to 6 concrete rows: Typical price, Known faults, Reliability score, Repairability, plus the reader's top weighted criteria.`,
    `scores are integers 0-100 where higher is better for that row; sourceNums are 1-based cited source indices matching the retrieved sources.`,
  ].filter(Boolean).join('\n\n');

  const turn = await runKrikoTurn({
    question: prompt,
    history: [],
    mode: 'alternative',
    settings,
    session: activeSession,
    language,
    signal,
    onStep,
  });

  if (turn.error && !turn.text) {
    return { items: seeded, verdict: null, error: turn.error };
  }

  const parsed = tryParseJson(turn.text);
  if (!parsed || !parsed.rows?.length) {
    const cleanProse = turn.text.replace(/```[\s\S]*?```/g, '').trim();
    return {
      items: seeded,
      verdict: cleanProse
        ? {
          winnerTitle: seeded[0]?.title ?? '',
          summary: cleanProse.slice(0, 260),
          at: Date.now(),
        }
        : null,
      error: turn.error || (!cleanProse ? (tr ? 'Karşılaştırma verisi çıkarılamadı.' : 'Could not extract structured comparison.') : undefined),
    };
  }

  const safeWinner = Number.isInteger(parsed.winnerIndex) && parsed.winnerIndex! >= 0 && parsed.winnerIndex! < seeded.length
    ? parsed.winnerIndex!
    : 0;

  const updatedItems: CompareItem[] = seeded.map((item, col) => {
    const criteria: Criterion[] = [];
    for (const row of parsed.rows ?? []) {
      const label = String(row.label ?? '').trim();
      const value = String(row.values?.[col] ?? '').trim();
      if (!label || !value) continue;
      const citeNum = Array.isArray(row.sourceNums) ? (row.sourceNums[col] ?? row.sourceNums[0]) : undefined;
      const source: Source | undefined = typeof citeNum === 'number' && Number.isInteger(citeNum) && citeNum > 0
        ? turn.sources.find((s) => s.n === citeNum)
        : undefined;
      const score = Array.isArray(row.scores) && typeof row.scores[col] === 'number'
        ? row.scores[col] ?? undefined
        : undefined;
      criteria.push({
        label,
        value,
        ...(typeof score === 'number' && Number.isFinite(score) ? { score } : {}),
        ...(Number.isInteger(row.winnerIndex) && row.winnerIndex === col ? { winner: true } : {}),
        ...(source ? { sourceHost: source.host, sourceUrl: source.url } : {}),
      });
    }
    const priceStr = typeof parsed.prices?.[col] === 'string' && parsed.prices[col].trim()
      ? parsed.prices[col].trim()
      : item.price;
    return {
      ...item,
      ...(priceStr ? { price: priceStr } : {}),
      criteria: criteria.length ? criteria : item.criteria,
    };
  });

  const winnerTitle = parsed.verdictTitle?.trim() || updatedItems[safeWinner]?.title || seeded[0]?.title || '';
  const summary = parsed.verdictSummary?.trim()
    || (tr ? `Önceliklere göre öne çıkan: ${winnerTitle}` : `Best match for your priorities: ${winnerTitle}`);

  return {
    items: updatedItems,
    verdict: { winnerTitle, summary, at: Date.now() },
    ...(turn.error ? { error: turn.error } : {}),
  };
}
