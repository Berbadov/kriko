import { browser } from 'wxt/browser';

export type SourcePolicy = 'normal' | 'boost' | 'block';

export interface SourceRule {
  host: string;
  note: { en: string; tr: string };
  policy: SourcePolicy;
  custom?: boolean;
}

const STORE = 'kriko.sources.v1';

export const DEFAULT_SOURCE_RULES: SourceRule[] = [
  { host: 'reddit.com', note: { en: 'Owner discussions', tr: 'Kullanıcı deneyimi' }, policy: 'normal' },
  { host: 'eksisozluk.com', note: { en: 'Owner discussions', tr: 'Kullanıcı deneyimi' }, policy: 'boost' },
  { host: 'sikayetvar.com', note: { en: 'Owner complaints', tr: 'Kullanıcı şikâyeti' }, policy: 'normal' },
  { host: 'rtings.com', note: { en: 'Lab tests', tr: 'Laboratuvar testi' }, policy: 'boost' },
  { host: 'wirecutter.com', note: { en: 'Lab tests', tr: 'Laboratuvar testi' }, policy: 'normal' },
  { host: 'donanimhaber.com', note: { en: 'Owner discussions', tr: 'Kullanıcı deneyimi' }, policy: 'normal' },
];

export function normalizeHost(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0] ?? '';
  const bare = cleaned.replace(/^www\./, '').replace(/:\d+$/, '');
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(bare) ? bare : '';
}

export function hostMatches(urlOrHost: string, ruleHost: string): boolean {
  let host = urlOrHost.trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return false;
    }
  }
  host = host.replace(/^www\./, '');
  const target = ruleHost.toLowerCase().replace(/^www\./, '');
  return host === target || host.endsWith(`.${target}`);
}

export function normalizeSourceRules(raw: unknown): SourceRule[] {
  if (!Array.isArray(raw)) return DEFAULT_SOURCE_RULES.map((rule) => ({ ...rule, note: { ...rule.note } }));
  const seen = new Set<string>();
  const out: SourceRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const host = normalizeHost(typeof rec.host === 'string' ? rec.host : '');
    if (!host || seen.has(host)) continue;
    seen.add(host);
    const policy: SourcePolicy = rec.policy === 'boost' || rec.policy === 'block' ? rec.policy : 'normal';
    const noteObj = rec.note && typeof rec.note === 'object' ? (rec.note as Record<string, unknown>) : null;
    const fallback = DEFAULT_SOURCE_RULES.find((row) => row.host === host);
    out.push({
      host,
      policy,
      note: {
        en: typeof noteObj?.en === 'string' && noteObj.en.trim() ? noteObj.en.trim() : (fallback?.note.en ?? 'Added by you'),
        tr: typeof noteObj?.tr === 'string' && noteObj.tr.trim() ? noteObj.tr.trim() : (fallback?.note.tr ?? 'Senin eklediğin'),
      },
      ...(rec.custom === true || !fallback ? { custom: true } : {}),
    });
  }
  return out.length ? out : DEFAULT_SOURCE_RULES.map((rule) => ({ ...rule, note: { ...rule.note } }));
}

export async function loadSourceRules(): Promise<SourceRule[]> {
  try {
    const stored = await browser.storage.local.get(STORE);
    return normalizeSourceRules(stored[STORE]);
  } catch {
    return DEFAULT_SOURCE_RULES.map((rule) => ({ ...rule, note: { ...rule.note } }));
  }
}

export async function saveSourceRules(rules: readonly SourceRule[]): Promise<SourceRule[]> {
  const normalized = normalizeSourceRules(rules);
  await browser.storage.local.set({ [STORE]: normalized }).catch(() => undefined);
  return normalized;
}

export function applySourceRules<T extends { url: string }>(hits: readonly T[], rules: readonly SourceRule[]): T[] {
  if (!hits.length || !rules.length) return [...hits];
  const blocked = rules.filter((rule) => rule.policy === 'block');
  const boosted = rules.filter((rule) => rule.policy === 'boost');
  const allowed = blocked.length
    ? hits.filter((hit) => !blocked.some((rule) => hostMatches(hit.url, rule.host)))
    : [...hits];
  if (!boosted.length) return allowed;
  const preferred: T[] = [];
  const rest: T[] = [];
  for (const hit of allowed) {
    if (boosted.some((rule) => hostMatches(hit.url, rule.host))) preferred.push(hit);
    else rest.push(hit);
  }
  return [...preferred, ...rest];
}
