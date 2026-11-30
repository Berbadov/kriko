/** A quick local read of the language an answer was written in. */
export function answerLanguage(text: string, fallback: 'en' | 'tr'): 'en' | 'tr' {
  if (!text.trim()) return fallback;
  if (/[çğıöşü]/i.test(text)) return 'tr';
  return /\b(ve|için|bir|sorun|sorunlar|fiyat|kaynak|ancak|ile|daha|olan|olarak|değil|var|yok)\b/i.test(text) ? 'tr' : 'en';
}
