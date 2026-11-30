export function payloadOf(script: string): string {
  const lines = script.split(/\r?\n/).filter((line) => line.startsWith('set KRIKO_PAYLOAD_BASE64='));
  if (!lines.length) throw new Error('payload lines not found');
  return lines.map((line) => line.slice('set KRIKO_PAYLOAD_BASE64='.length)).join('');
}
