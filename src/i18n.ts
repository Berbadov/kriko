/**
 * English/Turkish at runtime, with no dependency and no build step.
 *
 * The English string is the key. `translations` maps the exact text a screen
 * renders to its Turkish counterpart, and `tr` falls back to anchored patterns
 * for the runs that carry a value ("4 min ago", "3 of 10 free", "Sources · 6").
 * `Txt` reads the language through `useLanguage`, so switching it re-renders
 * every run in place, without a reload.
 *
 * Setting it: `setLanguage('tr')`. Reading it outside a component:
 * `getLanguage()`. Reading it in one: `useLanguage()`.
 *
 * A key is the string as it reaches React, so JSX whitespace is already
 * collapsed to single spaces. Add the exact English and the Turkish beside it;
 * never reword the English to fit a translation.
 */

import { useSyncExternalStore } from 'react';

export type Language = 'en' | 'tr';

let current: Language = 'en';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): Language {
  return current;
}

/** The language the UI renders in right now. */
export function getLanguage(): Language {
  return current;
}

/** The shape `expo-localization`'s `getLocales()` returns, reduced to what the choice needs. */
export type PreferredLocale = {
  languageCode?: string | null;
  languageTag?: string | null;
};

/**
 * The app's language from the phone's preferred-language list: Turkish wins
 * only when it ranks before English, otherwise English. A phone that prefers
 * neither still gets English. The list is ordered by the phone's own settings.
 */
export function languageFromLocales(locales: readonly PreferredLocale[]): Language {
  for (const locale of locales) {
    const code = (locale.languageCode || locale.languageTag || '').toLowerCase();
    if (code === 'tr' || code.startsWith('tr-') || code.startsWith('tr_')) return 'tr';
    if (code === 'en' || code.startsWith('en-') || code.startsWith('en_')) return 'en';
  }
  return 'en';
}

/**
 * Turkish on a phone whose preferred languages rank Turkish before English,
 * English everywhere else. With no list, the JS runtime's locale is the
 * fallback, so an older caller keeps the behaviour it had.
 */
export function deviceLanguage(locales: readonly PreferredLocale[] = []): Language {
  if (locales.length) return languageFromLocales(locales);
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    return /^tr(?:[-_]|$)/i.test(locale) ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

/** Switch the UI language. Every mounted `Txt` re-renders on the change. */
export function setLanguage(lang: Language): void {
  if (lang !== 'en' && lang !== 'tr') return;
  if (lang === current) return;
  current = lang;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // One broken subscriber must not keep the rest of the UI in the old language.
    }
  }
}

/** The current language, as a value React re-renders on. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * Upper-case a run the way the reader's language does it.
 *
 * Turkish has two letters I: `i` capitalises to `İ` and `ı` to `I`. A native
 * `textTransform: 'uppercase'` follows the phone's locale, not the app's, so an
 * English-locale phone showing Turkish drew "GEÇMIŞ" for "geçmiş". The mapping
 * is done here, once, before the string reaches the native text view.
 */
export function upper(text: string, lang: Language = current): string {
  if (lang !== 'tr') return text.toUpperCase();
  return text.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}

/**
 * Static copy, keyed by its exact English. Every string here is one a screen
 * renders through `Txt`; names, URLs, prices and key shapes are left alone.
 */
export const translations: Record<string, string> = {
  /* -------------------------------------------------- 0.15 chat + motion -- */
  'Swipe down to close': 'Kapatmak için aşağı kaydır',
  'Swipe sideways for the rest': 'Gerisini görmek için yana kaydır',
  'Best in this row': 'Bu satırda en iyisi',
  'Past searches': 'Geçmiş aramalar',
  'Use past search': 'Geçmiş aramayı kullan',
  'Fills the composer without sending.': 'Mesaj alanını doldurur, göndermez.',
  'See all past searches': 'Tüm geçmiş aramaları gör',
  'See all': 'Tümünü gör',
  'Tap one to put it back in the composer.': 'Birine dokun, mesaj alanına geri gelsin.',
  'No past searches yet.': 'Henüz geçmiş arama yok.',
  'Products you scan or ask about in a chat show up here.': 'Taradığın veya sohbette sorduğun ürünler burada görünür.',
  /* -------------------------------------------------- 0.14 settings + memory -- */
  'Data': 'Veriler',
  'Products Kriko remembers': 'Kriko’nun hatırladığı ürünler',
  'Source language': 'Kaynak dili',
  "Searches every language by default.": "Varsayılan olarak tüm dillerde arar.",
  'Answer language': 'Yanıt dili',
  "Follows your question; otherwise the app language.": "Sorunun dilini izler; belirsizse uygulama dilini kullanır.",
  "Any": "Tümü",
  "Auto": "Otomatik",
  'Ask a question': 'Bir soru sor',
  'Tap + to ask by voice or text.': 'Sesle veya yazarak sormak için +’ya dokun.',
  'Type below or tap the microphone to ask.': 'Aşağıya yaz veya sormak için mikrofona dokun.',
  'Next': 'İleri',
  'Kriko': 'Kriko',
  'Trial over': 'Deneme bitti',
  'Trial over. Add access to keep going.': 'Deneme bitti. Devam etmek için erişim ekle.',

  "Compare side by side": "Yan yana karşılaştır",
  "Compare these products": "Ürünleri karşılaştır",
  "Is this a good deal?": "Bu fırsat iyi mi?",
  "Check the reviews": "Yorumlara bak",
  "Check this seller": "Satıcıya bak",
  "Identify this product code": "Bu ürün kodunu tanı",
  "Check this QR code": "Bu QR koduna bak",
  "Tap the arrows at the top. Put two to four products on the shelf, even ones Kriko has not researched yet.": "Rafa iki ila dört ürün koy; Kriko’nun henüz bakmadığı ürünler de olabilir.",
  "Tap the price button at the top and paste a shop link. Kriko keeps checking what it asks.": "Bir mağaza bağlantısı yapıştır. Kriko fiyatı kontrol etmeye devam eder.",
  "The shelf is empty.": "Raf boş.",
  "Nothing researched yet.": "Henüz araştırılan bir şey yok.",
  "Nothing watched yet.": "Henüz takip edilen bir şey yok.",
  "The clipboard is empty. Type a product name instead.": "Pano boş. Bunun yerine bir ürün adı yaz.",
  "Opens the shop page": "Mağaza sayfasını açar",
  "Added to price tracking.": "Fiyat takibine eklendi.",
  "Tracking the price across shops.": "Fiyat tüm mağazalarda takip ediliyor.",
  "Already tracking this price.": "Bu fiyat zaten takip ediliyor.",
  "Today’s price searches are used up. Try again tomorrow.": "Bugünkü fiyat aramaları tükendi. Yarın yeniden dene.",
  "Could not start tracking this price.": "Bu fiyatın takibi başlatılamadı.",
  "Finding a seller…": "Satıcı aranıyor…",
  "Headphones": "Kulaklık",
  "Speaker": "Hoparlör",
  "Watch": "Saat",
  "shop.example/headphones": "magaza.ornek/kulaklik",
  "Scan the listing": "İlanı tara",
  "Ask by voice or text": "Sesle veya yazarak sor",
  "Check the sources": "Kaynakları kontrol et",
  "Skip guide": "Rehberi geç",
  "Skip": "Geç",
  "Check before you buy.": "Almadan önce kontrol et.",
  "How Kriko works": "Kriko nasıl çalışır",
  "Scan a product to see the details and sources behind it.": "Ürün ayrıntılarını ve kaynaklarını görmek için tara.",
  "Kriko reads product details from your screen or screenshot.": "Kriko, ekranından veya ekran görüntüsünden ürün ayrıntılarını okur.",
  "Ask what matters. Voice starts only when you choose it.": "Merak ettiğini sor. Sesle yazma yalnızca sen başlattığında açılır.",
  "Review the evidence behind each answer.": "Her yanıtın dayandığı kaynakları incele.",
  "Show fewer sources": "Daha az kaynak göster",
  "Show all sources": "Tüm kaynakları göster",
  "This is taking longer than usual. It may finish in the background.": "Bu iş normalden uzun sürüyor. Arka planda tamamlanabilir.",
  "Open Kriko to check or retry": "Kontrol etmek veya yeniden denemek için Kriko’yu aç",
  "Writing the answer…": "Yanıt yazılıyor…",
  "Reviewing sources…": "Kaynaklar inceleniyor…",
  "Reading sources…": "Kaynaklar okunuyor…",
  "Finding sources…": "Kaynaklar aranıyor…",
  "Thinking…": "Düşünüyor…",
  'Eligible simple answers may be reused from memory for up to a day. This cache is not saved to disk and is cleared when you clear history or change access keys. Screen reads and product research are excluded.': 'Uygun basit yanıtlar en fazla bir gün boyunca bellekten yeniden kullanılabilir. Bu önbellek diske kaydedilmez; geçmişi temizlediğinde veya erişim anahtarlarını değiştirdiğinde silinir. Ekran okumaları ve ürün araştırmaları buna dahil değildir.',
  'Open microphone settings': 'Mikrofon ayarlarını aç',
  'Voice typing': 'Sesle yazma',
  'Voice typing and voice mode': 'Sesle yazma ve sesli mod',
  'The microphone starts only when you tap it or open voice mode, and stops when you finish, cancel, or leave the app. Android’s speech recognition service processes the audio and may send it to its provider. Kriko does not save audio recordings. Dictated words stay in your editable draft until you press Send. In voice mode the finished question is sent as a normal turn. The answer is read by your phone’s text-to-speech or, if you choose the Mistral voice in Settings, by Mistral’s speech service: that choice sends the answer text through Kriko’s server to Mistral, and Kriko keeps no audio.': 'Mikrofon yalnızca dokunduğunda veya sesli modu açtığında açılır; bitirdiğinde, iptal ettiğinde veya uygulamadan çıktığında kapanır. Android’in konuşma tanıma hizmeti sesi işler ve sağlayıcısına gönderebilir. Kriko ses kaydı saklamaz. Sesle yazılan kelimeler Gönder’e basana kadar düzenlenebilir taslağında kalır. Sesli modda tamamlanan soru normal bir tur olarak gönderilir. Cevabı telefonunun metin okuma özelliği sesli okur; Ayarlar’dan Mistral sesini seçersen cevap metni Kriko sunucusu üzerinden Mistral’ın ses servisine gider ve Kriko hiçbir ses kaydı saklamaz.',
  'Finish voice typing': 'Sesle yazmayı bitir',
  'Type with your voice': 'Sesinle yaz',
  'Your words land here. Check them before you send.': 'Kelimelerin burada görünür. Göndermeden önce kontrol et.',
  'Opening the microphone…': 'Mikrofon açılıyor…',
  'Find': 'Bul',
  'Alternative': 'Alternatif',
  'Let the question decide': 'Soru karar versin',
  'Listening… speak now.': 'Dinliyorum… şimdi konuş.',
  'Stop the answer': 'Yanıtı durdur',
  'Send': 'Gönder',
  'What are you shopping for?': 'Ne almak istiyorsun?',
  'Type a product below, or scan a listing.': 'Aşağıya bir ürün yaz ya da bir ilanı tara.',
  'What to buy instead': 'Bunun yerine ne alınır',
  'Is it worth it?': 'Değer mi?',
  'Any known problems?': 'Bilinen sorunları var mı?',
  'Cheaper alternatives': 'Daha ucuz alternatifler',
  'What is the phone number?': 'Telefon numarası nedir?',
  'What are the opening hours?': 'Çalışma saatleri ne?',
  'Other places nearby?': 'Yakındaki diğer yerler?',
  'Get directions': 'Yol tarifi',
  'What should I check before buying?': 'Satın almadan önce neye bakmalıyım?',
  'What are the alternatives?': 'Alternatifleri neler?',
  /* --------------------------------------------------------- statuses -- */
  Serious: 'Ciddi',
  Recalled: 'Geri çağrıldı',
  'Known issues': 'Bilinen sorunlar',
  'To check': 'Kontrol edilecek',
  'No reports': 'Kayıt yok',
  'Price up': 'Fiyat arttı',
  'Price down': 'Fiyat düştü',
  Recalls: 'Geri çağırma',
  Notice: 'Duyuru',
  /* ------------------------------------------- catalog findings card -- */
  'Known problems': 'Bilinen sorunlar',
  'Checked ahead of time. Each opens to its source.': 'Önceden kontrol edildi. Her biri kaynağıyla açılır.',
  'Open the source': 'Kaynağı aç',
  'Show all known problems': 'Bilinen tüm sorunları göster',
  'Answering…': 'Yanıtlanıyor…',
  'Latest answer': 'Son yanıt',
  'Finishing your words…': 'Kelimelerin tamamlanıyor…',
  'Listening… Speak now.': 'Dinliyorum… Şimdi konuş.',
  'Cancel voice typing': 'Sesle yazmayı iptal et',
  'Microphone access is off. Allow it in your phone’s app settings, then try again.': 'Mikrofon erişimi kapalı. Telefonunun uygulama ayarlarından izin ver, sonra yeniden dene.',
  'Couldn’t hear that. Tap the microphone and try again.': 'Duyamadım. Mikrofona dokunup yeniden dene.',
  'Voice typing could not connect. Check your connection and try again.': 'Sesle yazma bağlanamadı. Bağlantını kontrol edip yeniden dene.',
  'The microphone is busy. Wait a moment and try again.': 'Mikrofon meşgul. Biraz bekleyip yeniden dene.',
  'Voice typing stopped after waiting. Your draft is still here.': 'Sesle yazma bir süre bekledikten sonra durdu. Taslağın hâlâ burada.',
  'This speech language is not available on your phone. Check its voice typing settings.': 'Bu konuşma dili telefonunda kullanılamıyor. Sesle yazma ayarlarını kontrol et.',
  'Voice typing needs an enabled speech recognition service on this Android phone.': 'Sesle yazma için bu Android telefonda etkin bir konuşma tanıma hizmeti gerekir.',
  'Voice typing could not start. Your draft is still here. Try again.': 'Sesle yazma başlatılamadı. Taslağın hâlâ burada. Yeniden dene.',
  /* --------------------------------------------------------- voice mode -- */
  'Voice mode': 'Sesli mod',
  'Close voice mode': 'Sesli modu kapat',
  'Listening…': 'Dinliyorum…',
  'Kriko listens, sends your question and reads the answer back.': 'Kriko dinler, sorunu gönderir ve yanıtı sesli okur.',
  'Kriko is listening': 'Kriko dinliyor',
  'Speak your question': 'Sorunu söyle',
  'Speak naturally. The words appear here as you talk.': 'Doğal konuş. Konuştukça kelimeler burada görünür.',
  'Ask now': 'Şimdi sor',
  'Stop voice mode': 'Sesli modu durdur',
  'Voice mode stopped': 'Sesli mod durdu',
  'Reading the answer': 'Yanıt okunuyor',
  'Answer read': 'Yanıt okundu',
  'Speak again': 'Yeniden konuş',
  'The answer did not start. Try again.': 'Yanıt başlamadı. Yeniden dene.',
  'The answer could not be read aloud.': 'Yanıt sesli okunamadı.',
  'The answer could not be read aloud. Turn on text-to-speech in your phone’s settings.': 'Yanıt sesli okunamadı. Telefonunun ayarlarından metin okumayı aç.',
  'No Turkish voice is installed on this phone. Turn on Turkish text-to-speech in your settings, or read the answer on screen.': 'Telefonunda Türkçe bir konuşma sesi yok. Ayarlardan Türkçe metin okumayı aç ya da yanıtı ekrandan oku.',
  'The answer is on screen': 'Yanıt ekranda',
  'Read again': 'Yeniden oku',
  'Stop listening': 'Dinlemeyi durdur',
  'Stop reading': 'Okumayı durdur',
  'Allow the microphone': 'Mikrofona izin ver',
  'Kriko listens only on this screen. Android’s speech service turns your words into text and may process the audio with its provider. Kriko keeps no recording. Your finished question is sent as a normal turn, and the answer is read aloud by your phone.': 'Kriko yalnızca bu ekranda dinler. Android’in konuşma hizmeti sözlerini metne çevirir ve sesi sağlayıcısına gönderebilir. Kriko ses kaydı saklamaz. Soruyu bitirdiğinde normal bir tur olarak gönderilir ve yanıtı telefonun sesli okur.',
  'Make Kriko work for you.': 'Kriko’yu kendine göre ayarla.',
  'Save priorities': 'Öncelikleri kaydet',
  'Products and priorities': 'Ürünler ve öncelikler',
  'Tell Kriko what you’re considering and what matters. Separate items with commas or new lines.': 'Düşündüğün ürünleri ve önceliklerini Kriko’ya anlat. Öğeleri virgülle veya yeni satırla ayır.',
  'Quiet laptop, USB-C monitor, small kitchen': 'Sessiz dizüstü bilgisayar, USB-C monitör, küçük mutfak',
  'Gray': 'Gri',
  'Screen read cancelled.': 'Ekran okuması iptal edildi.',
  'Conversation text, answers, product reading fields, screenshots or their local thumbnail references, sources, and search/read steps are saved in app storage. Price watches are also stored here, including product name, merchant URL, currency, check interval, last observed price and next check time. Provider keys are stored separately using the phone’s secure storage. Chat history and price-watch records are not encrypted by Kriko itself. Clearing chats and scan results also clears screen-read audit thumbnails and records; price watches can be removed individually in Settings. Android backup is off, so chats and thumbnails are not copied into Google’s backup; they stay on this phone.': 'Sohbetler, yanıtlar, okunan ürün bilgileri, ekran görüntüleri veya küçük resim bağlantıları, kaynaklar ve arama/okuma adımları uygulama depolamasında saklanır. Fiyat takiplerinde ürün adı, satıcı adresi, para birimi, kontrol aralığı, son gözlenen fiyat ve sonraki kontrol zamanı tutulur. Sağlayıcı anahtarları telefonun güvenli depolamasında ayrı saklanır. Kriko sohbet ve fiyat takibi kayıtlarını kendisi şifrelemez. Sohbetleri ve tarama sonuçlarını temizlemek ekran okuma kayıtlarını ve küçük resimlerini de siler; fiyat takipleri Ayarlar’dan tek tek kaldırılabilir. Android yedeği kapalıdır; sohbetler ve küçük resimler Google yedeğine kopyalanmaz, bu telefonda kalır.',
  'The question and relevant context go to DeepSeek to write an answer, and the hosted web search runs there too: search terms and the page addresses it reads go to DeepSeek. Short questions that need no current information may use the same model. DeepSeek collects, processes and stores data in the People’s Republic of China (privacy policy: https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html). If DeepSeek’s search fails, Linkup Search and Fetch in the EU run the search; if DeepSeek cannot answer, Mistral in the EU writes the answer. A screenshot is uploaded to Mistral vision when image reading is needed. With the Kriko service, these requests pass through Kriko’s server in the EU, which forwards them to DeepSeek, Linkup and Mistral. The server keeps a usage record for this phone’s anonymous device ID (request counts, token totals and cost) and a hashed form of the network IP address, used for the new-install limit. The text of your questions and your images are not logged, but the search terms used for a question are kept as cache keys for 12 to 24 hours. With your own keys, the phone sends requests directly to Mistral and Linkup and does not use DeepSeek. Product research may fetch the exact merchant result page to extract product metadata and its image URL, then request the advertised image from its HTTPS host. Tracked price checks request the saved product page and search provider. These third-party providers and sites process requests under their own terms. Optional product telemetry is off by default and described under Product improvement.':
    'Sorun ve ilgili bağlam, yanıtı yazması için DeepSeek’e gönderilir; barındırılan web araması da orada çalışır: arama terimleri ve okuduğu sayfa adresleri DeepSeek’e gider. Güncel bilgi gerektirmeyen kısa soruları yine aynı model yanıtlayabilir. DeepSeek verileri Çin Halk Cumhuriyeti’nde toplar, işler ve saklar (gizlilik politikası: https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html). DeepSeek’in araması başarısız olursa AB’deki Linkup Search ve Fetch aramayı yapar; DeepSeek yanıt veremezse yanıtı AB’deki Mistral yazar. Görsel okuma gerektiğinde ekran görüntüsü Mistral vision’a yüklenir. Kriko hizmetiyle bu istekler Kriko’nun AB’deki sunucusundan geçer; sunucu onları DeepSeek, Linkup ve Mistral’a iletir. Sunucu, bu telefonun anonim cihaz kimliği için bir kullanım kaydı (istek sayıları, token toplamları ve maliyet) ve yeni kurulum sınırı için kullanılan ağ IP adresinin karma biçimini tutar. Sorularının metni ve görüntülerin kaydedilmez; ancak bir soru için kullanılan arama terimleri 12–24 saat boyunca önbellek anahtarı olarak tutulur. Kendi anahtarlarınla telefon istekleri doğrudan Mistral ve Linkup’a gönderir, DeepSeek’i kullanmaz. Ürün araştırması, ürün bilgilerini ve görselin adresini almak için sonuçtaki satıcı sayfasını, ardından görselin HTTPS sunucusunu isteyebilir. Fiyat kontrolleri kayıtlı ürün sayfasını ve arama sağlayıcısını kullanır. Bu üçüncü taraflar istekleri kendi koşulları altında işler. İsteğe bağlı ürün telemetrisi varsayılan olarak kapalıdır ve Ürün geliştirme bölümünde anlatılır.',
  'Screen reads': 'Ekran okumaları',
  'Each attempted vision read is recorded before upload. The log keeps a small local screenshot thumbnail, time, outcome, and observed product text. A screenshot can include personal or sensitive information visible on screen; review what you capture before asking Kriko to read it. Provider keys and raw error details are never saved in the audit record.': 'Her görsel okuma denemesi yüklemeden önce kaydedilir. Kayıt, yerel küçük ekran görüntüsünü, zamanı, sonucu ve gözlenen ürün metnini tutar. Ekran görüntüsü kişisel veya hassas bilgiler içerebilir; Kriko’dan okumasını istemeden önce yakaladığın içeriği gözden geçir. Sağlayıcı anahtarları ve ham hata ayrıntıları okuma kaydına yazılmaz.',
  'Observed:': 'Gözlenen:',
  'Screenshot saved for this screen read': 'Bu ekran okuması için kaydedilen ekran görüntüsü',
  'No thumbnail could be kept for this capture.': 'Bu yakalama için küçük resim saklanamadı.',
  'No screen reads recorded.': 'Kayıtlı ekran okuması yok.',
  'Read complete': 'Okuma tamamlandı',
  'Read failed': 'Okuma başarısız',
  'Read in progress': 'Okuma sürüyor',
  'You sent': 'Sen gönderdin',
  'Kriko answered': 'Kriko yanıtladı',
  'No text returned': 'Metin dönmedi',
  'Check merchant': 'Satıcıyı araştır',
  'History was cleared before this screen read began. Start the read again.': 'Bu ekran okuması başlamadan geçmiş temizlendi. Okumayı yeniden başlat.',
  'Saved screenshot attached to this message': 'Bu mesaja eklenen kayıtlı ekran görüntüsü',
  'Saved scan queue': 'Kayıtlı tarama sırası',
  'Question:': 'Soru:',
  'Saved result:': 'Kayıtlı sonuç:',
  'Product details:': 'Ürün bilgileri:',
  'Saved screenshot for this scan': 'Bu taramanın kayıtlı ekran görüntüsü',
  'No saved scan queue records.': 'Kayıtlı tarama sırası boş.',
  'Privacy and saved data': 'Gizlilik ve kayıtlı veriler',
  'What this phone keeps, and what a question sends.': 'Bu telefonda saklanan ve sorularla gönderilen bilgiler.',
  'Stored on this phone': 'Bu telefonda saklananlar',
  'Conversation text, answers, product reading fields, screenshots or their local thumbnail references, sources, and the search/read steps are saved in app storage. Provider keys are stored separately using the phone’s secure storage. Chat history is not encrypted by Kriko itself. Clearing chats and scan results removes the saved records from the app.': 'Sohbet metinleri, yanıtlar, okunan ürün bilgileri, ekran görüntüleri veya yerel küçük resim bağlantıları, kaynaklar ve arama/okuma adımları uygulama depolamasında saklanır. Sağlayıcı anahtarları telefonun güvenli depolamasında ayrı tutulur. Kriko sohbet geçmişini kendisi şifrelemez. Sohbetleri ve tarama sonuçlarını temizlemek kayıtları uygulamadan kaldırır.',
  'Sent to providers': 'Sağlayıcılara gönderilenler',
  'Saved conversation content': 'Kayıtlı sohbet içeriği',
  'Product details saved:': 'Kaydedilen ürün bilgileri:',
  'A screenshot reference is saved with this message.': 'Bu mesajla bir ekran görüntüsü bağlantısı saklanır.',
  'Source:': 'Kaynak:',
  'Saved error:': 'Kayıtlı hata:',
  'No saved chat or scan content.': 'Kayıtlı sohbet veya tarama içeriği yok.',
  'No answer saved': 'Kayıtlı yanıt yok',
  'None recorded': 'Kayıt yok',
  'Products to consider': 'Değerlendirilecek ürünler',
  'Choose the product areas that matter in your results.': 'Sonuçlarda önem verdiğin ürün alanlarını seç.',
  'Electronics': 'Elektronik',
  'Other': 'Diğer',
  'Source count': 'Kaynak sayısı',
  'How many sources to aim for, up to ten.': 'Hedeflenen kaynak sayısı, en fazla on.',
  'Include one-off reports': 'Tek kaynaklı bildirimleri dahil et',
  'Include problems reported by just one source.': 'Yalnızca tek kaynağın bildirdiği sorunları da göster.',
  'Include one-time issues': 'Tek seferlik sorunları dahil et',
  'Keep rare, one-off faults in the summary.': 'Nadir, tek seferlik arızaları özette tut.',
  'Show usage details': 'Kullanım ayrıntıları',
  'Show token counts and diagnostics under answers.': 'Yanıtların altında token sayılarını ve tanılamayı göster.',
  'See the actual content kept in chat and scan history.': 'Sohbet ve tarama geçmişinde tutulan gerçek içeriği gör.',
  'What stays here and what is sent to providers.': 'Burada saklanan ve sağlayıcılara gönderilen bilgiler.',
  'Price tracking': 'Fiyat takibi',
  'Checks run only while Kriko is open and active. There is no background scheduler; due checks run when you open this screen.': 'Kontroller yalnızca Kriko açık ve etkinken çalışır. Arka planda zamanlama yoktur; zamanı gelen kontroller bu ekranı açtığında yapılır.',
  'Check interval': 'Kontrol aralığı',
  'Track product': 'Ürünü takip et',
  'Add provider access to check prices.': 'Fiyatları kontrol etmek için sağlayıcı erişimi ekle.',
  'Check now': 'Şimdi kontrol et',
  'Add provider access first.': 'Önce sağlayıcı erişimi ekle.',
  'Remove': 'Kaldır',
  'Enter a valid product URL, name, ISO currency code, and interval.': 'Geçerli bir ürün adresi, ad, ISO para birimi kodu ve aralık gir.',
  'This product is already being tracked.': 'Bu ürün zaten takip ediliyor.',
  'Research continues in the scan queue and is saved in History.': 'Araştırma sırada devam eder ve Geçmiş’e kaydedilir.',
  /* -------------------------------------------------- chat scroll rail -- */
  'Scroll the conversation': 'Sohbeti kaydır',
  'Scroll down': 'Aşağı kaydır',
  'Scroll up': 'Yukarı kaydır',


  /* ------------------------------------------------ agent settings -- */
  Answer: 'Yanıt',
  'How much the agent writes back.': 'Ajanın ne kadar yazacağı.',
  Short: 'Kısa',
  Standard: 'Standart',
  'Product only': 'Yalnızca ürün',
  Thoroughness: 'Derinlik',
  'Sets the maximum search budget. Kriko may stop earlier when it has enough evidence or needs time to write the answer.':
    'En fazla arama bütçesini belirler. Yeterli kanıt bulduğunda veya yanıtı yazmak için zamana ihtiyaç duyduğunda Kriko daha erken durabilir.',
  'Share my screen': 'Ekranımı paylaş',
  'Close screen sharing': 'Ekran paylaşımını kapat',
  'Open any product page. Tap the floating Kriko button whenever you want to scan it. Read the findings over the page, or queue another product while research continues.':
    'İstediğin ürün sayfasını aç. Taramak istediğinde yüzen Kriko düğmesine dokun. Bulguları sayfanın üzerinde gör veya araştırma sürerken başka ürünleri sıraya ekle.',
  '1. Allow Kriko to display over other apps.': '1. Kriko’nun diğer uygulamaların üzerinde görünmesine izin ver.',
  '2. Approve Android’s screen sharing prompt.': '2. Android’in ekran paylaşımı isteğini onayla.',
  '3. Browse at your pace. Tap Kriko to scan.': '3. Kendi hızında gez. Taramak için Kriko’ya dokun.',
  'Only the frames you request are sent for reading. Stop sharing from the floating panel or Android notification.':
    'Yalnızca istediğin kareler okunmak üzere gönderilir. Paylaşımı yüzen panelden veya Android bildiriminden durdur.',
  'The floating scanner is unavailable right now. You can still upload a screenshot here.':
    'Yüzen tarayıcı şu anda kullanılamıyor. Buradan ekran görüntüsü yüklemeye devam edebilirsin.',
  'Screen sharing could not start. Try again.': 'Ekran paylaşımı başlatılamadı. Yeniden dene.',
  'Stop screen sharing': 'Ekran paylaşımını durdur',
  'Floating screen scan': 'Yüzen ekran taraması',
  "Shows while your floating scan session is on.":
    'Yüzen tarama oturumun açıkken görünür.',
  'Starting…': 'Başlatılıyor…',
  'Starting.': 'Başlatılıyor.',
  'Start floating scanner': 'Yüzen tarayıcıyı başlat',
  'Choose a screenshot': 'Ekran görüntüsü seç',
  'Scan queue': 'Tarama sırası',
  'Close queue': 'Sırayı kapat',
  'Cancel scan': 'Taramayı iptal et',
  'Scanned products will appear here.': 'Taranan ürünler burada görünür.',
  'Start a scan from Kriko’s floating button.': 'Taramayı Kriko’nun yüzen düğmesinden başlat.',
  'Complete': 'Tamamlandı',
  'Product scan': 'Ürün taraması',
  'New product scan': 'Yeni ürün taraması',
  'Researching this product…': 'Bu ürün araştırılıyor…',
  Cancel: 'İptal',
  Done: 'Bitti',
  queued: 'Sırada',
  running: 'Araştırılıyor',
  error: 'Hata',
  cancelled: 'İptal edildi',
  search: 'Arama',
  fetch: 'Sayfa okuma',
  note: 'Not',
  think: 'Düşünme',
  read: 'Okuma',
  open: 'Sayfa açma',
  Low: 'Düşük',
  Default: 'Varsayılan',
  High: 'Yüksek',
  /* Visual answer blocks */
  Good: 'İyi',
  Caution: 'Dikkat',
  Avoid: 'Kaçın',
  Medium: 'Orta',
  Common: 'Sık',
  Some: 'Bazı',
  Rare: 'Nadir',
  Pros: 'Artılar',
  Cons: 'Eksiler',
  Language: 'Dil',
  'The interface. Answers follow the language you ask in.':
    'Arayüz dili. Yanıtlar sorduğun dilde gelir.',
  English: 'İngilizce',
  'Kriko is still working': 'Kriko hâlâ çalışıyor',
  'Stop the answer first, then start a new chat.':
    'Önce yanıtı durdur, sonra yeni bir sohbet başlat.',
  'Photo access is off': 'Fotoğraf erişimi kapalı',
  'That image could not be opened': 'Bu görsel açılamadı',
  'The photo picker did not open': 'Fotoğraf seçici açılmadı',

  /* ------------------------------------------------ chrome and titles -- */
  History: 'Geçmiş',
  Settings: 'Ayarlar',
  About: 'Hakkında',
  Sources: 'Kaynaklar',
  Conversation: 'Sohbet',
  'kriko / about': 'kriko / hakkında',
  'kriko / history': 'kriko / geçmiş',
  'kriko / settings': 'kriko / ayarlar',
  'kriko / sources': 'kriko / kaynaklar',
  'kriko / side by side': 'kriko / yan yana',
  'kriko / deal check': 'kriko / fiyat kontrolü',
  'kriko / your shelf': 'kriko / rafın',
  'kriko / plans': 'kriko / planlar',
  'kriko / privacy': 'kriko / gizlilik',
  'kriko / your scans': 'kriko / taramaların',
  'kriko / saved': 'kriko / kaydedilenler',
  'kriko / watched pages': 'kriko / takip edilen sayfalar',
  settings: 'ayarlar',
  about: 'hakkında',
  history: 'geçmiş',
  sources: 'kaynaklar',
  'your scans': 'taramaların',
  'your shelf': 'rafın',

  /* --------------------------------------------------------- welcome -- */
  'What do you want to check?': 'Neyi kontrol etmek istiyorsun?',
  'A careful researcher for what you’re about to buy. It reads the web and shows its sources.':
    'Almak üzere olduğun şey için dikkatli bir araştırmacı. Web’i okur ve kaynaklarını gösterir.',
  'No keys on this phone yet': 'Bu telefonda henüz anahtar yok',
  'access is the owner’s': 'erişim sahibinin',
  'This copy runs on the keys of the person who shared it. They send a code and a password separately; the code opens only inside Kriko.':
    'Bu kopya, onu paylaşan kişinin anahtarlarıyla çalışır. Kod ve parola ayrı ayrı gelir; kod yalnızca Kriko içinde açılır.',
  'Paste an access code': 'Erişim kodu yapıştır',
  'Or use my own keys': 'Ya da kendi anahtarlarımı kullan',

  /* -------------------------------------------------- welcome tour -- */
  'Welcome tour': 'Tanıtım turu',
  'Skip tour': 'Turu geç',
  'Show welcome tour': 'Tanıtım turunu göster',
  'Kriko checks what goes wrong with a product, cites its sources, and tells you before you buy.':
    'Kriko bir üründe nelerin ters gidebileceğini kontrol eder, kaynak gösterir ve satın almadan önce söyler.',
  'Scan any page with the assistant': 'Asistanla her sayfayı tara',
  'The floating K reads the product page in front of you, without leaving it.':
    'Yüzen K, önündeki ürün sayfasını okur; sayfadan çıkmazsın.',
  'Open a product and tap the floating K.': 'Bir ürün aç ve yüzen K’ye dokun.',
  'Turn on the assistant': 'Asistanı aç',
  'Set as phone assistant': 'Telefon asistanı olarak ayarla',
  'Assistant is on': 'Asistan açık',
  'Open any app to see the floating K.': 'Yüzen K’yi görmek için herhangi bir uygulamayı aç.',
  'Allow Kriko over other apps, then come back.': 'Kriko’ya diğer uygulamaların üzerinde izin ver, sonra geri dön.',
  'The floating assistant needs the Android build.': 'Yüzen asistan için Android derlemesi gerekir.',
  'Permissions, one by one': 'İzinler, tek tek',
  'Kriko works without them. Allow only what you need.':
    'Kriko bunlar olmadan da çalışır. Yalnızca işine yarayanı aç.',
  Notifications: 'Bildirimler',
  'Price alerts when a tracked price drops.': 'Takip ettiğin fiyat düşünce haber verir.',
  Camera: 'Kamera',
  'Scan a barcode or photograph a listing.': 'Barkod tara veya bir ilanın fotoğrafını çek.',
  'Allow notifications': 'Bildirimlere izin ver',
  'Not allowed': 'İzin verilmedi',
  'Changing your mind is fine; either can be turned on later.':
    'Bunları sonra değiştirebilirsin.',
  'From page to answer': 'Sayfadan yanıta',
  'Three taps, and the sources are there to check.': 'Üç dokunuş; kaynaklar kontrol için elinin altında.',
  'Open a product': 'Bir ürün aç',
  'Any shop, any listing.': 'Her mağaza, her ilan.',
  'Tap Kriko': 'Kriko’ya dokun',
  'The page is read in a moment.': 'Sayfa bir anda okunur.',
  'See known problems': 'Bilinen sorunları gör',
  'Every finding opens to its source.': 'Her bulgu kaynağıyla açılır.',
  'The tools you’ll use most': 'En çok kullanacakların',
  'All of it stays on this phone.': 'Hepsi bu telefonda kalır.',
  'Watch a price fall.': 'Fiyat düşüşünü izle.',
  'Put products side by side.': 'Ürünleri yan yana koy.',
  'Keep a shelf of products.': 'Ürünlerden bir raf oluştur.',
  'Barcode scan': 'Barkod tarama',
  'Point the camera at a code.': 'Kamerayı koda doğrult.',
  'A few choices first': 'Önce birkaç seçim',
  'Change any of these later in Settings.': 'Bunları sonra Ayarlar’dan değiştirebilirsin.',
  'Anonymous diagnostics': 'Anonim tanılama',
  'Off by default. Shares timings and errors, never your questions.':
    'Varsayılan olarak kapalı. Süreleri ve hataları paylaşır, sorularını asla.',
  'Could not save this choice.': 'Bu seçim kaydedilemedi.',
  'You’re set.': 'Hazırsın.',
  'Open a product page, or ask Kriko about any product.':
    'Bir ürün sayfası aç ya da Kriko’ya herhangi bir ürünü sor.',
  'Start using Kriko': 'Kriko’yu kullanmaya başla',

  /* --------------------------------------- first step, home, what's new -- */
  'Dil / Language': 'Dil / Language',
  'Which language should Kriko use with you?': 'Kriko seninle hangi dilde konuşsun?',
  'Turkish is selected because your phone’s language is Turkish.':
    'Telefonunun dili Türkçe olduğu için Türkçe seçili.',
  'English is selected because your phone’s language is English.':
    'Telefonunun dili İngilizce olduğu için İngilizce seçili.',
  'Change it any time in Settings.': 'Ayarlar’dan istediğin zaman değiştirebilirsin.',
  'Taken from your region.': 'Bölgeden alınır.',
  'Taken from your market.': 'Pazarından alınır.',
  'Choose a currency.': 'Bir para birimi seç.',
  'Kriko shows the known problems with the product you are looking at, with the source. It does not write a sentence without one.':
    'Kriko, baktığın ürünle ilgili bilinen sorunları kaynağıyla gösterir. Kaynak olmadan cümle kurmaz.',
  'Next step': 'Sonraki adım',
  'Previous step': 'Önceki adım',
  'Good morning. What are you checking?': 'Günaydın. Neyi kontrol ediyorsun?',
  'An afternoon check does some good.': 'Öğleden sonra bir kontrol iyi gider.',
  'It’s evening. What’s the product on your mind?': 'Akşam oldu. Aklındaki ürün ne?',
  'Shopping at midnight?': 'Gece yarısı alışverişi mi?',
  'Paste a link, type a model, or scan with +.': 'Bağlantı yapıştır, model yaz ya da + ile tara.',
  'Easy-to-read text': 'Kolay okunur yazı',
  'Sets body and interface text in Atkinson Hyperlegible. Turkish İ and ₺ come from the system font.':
    'Gövde ve arayüz yazısını Atkinson Hyperlegible ile yazar. Türkçe İ ve ₺ sistem yazı tipinden gelir.',
  'Show what’s new': 'Yenilikleri göster',
  'Screen scan': 'Ekran taraması',
  'Read the listing you are looking at. See the known problem, with its source.':
    'Baktığın ilanı oku, bilinen sorunu kaynağıyla gör.',
  'Scan with the power button': 'Güç düğmesiyle tara',
  'Hold the power button on a product page, or share a screenshot to Kriko. Known problems come back with their sources.':
    'Ürün sayfasında güç düğmesini basılı tut ya da Kriko’ya bir ekran görüntüsü paylaş. Bilinen sorunlar kaynaklarıyla gelir.',
  'Set up': 'Kur',
  Later: 'Sonra',
  'Known issue': 'Bilinen sorun',
  'The battery can drop 30% in two years.': 'Batarya iki yılda %30 düşebiliyor.',
  'Screen scan is off': 'Ekran taraması kapalı',
  'Set up screen scan': 'Ekran taramasını kur',

  /* ----------------------------------------------------- access sheet -- */
  'Start with Kriko': 'Kriko ile başla',
  'Use Kriko': 'Kriko’yu kullan',
  'keys · on this phone': 'anahtarlar · bu telefonda',
  'Access code': 'Erişim kodu',
  'My own keys': 'Kendi anahtarlarım',
  Password: 'Parola',
  'Label (optional)': 'Etiket (isteğe bağlı)',
  'The long line that starts with S1NB…': 'S1NB… ile başlayan uzun satır',
  'The password that came separately': 'Ayrı gelen parola',
  'Who this access is from': 'Bu erişim kimden',
  'Mistral key':
    'Mistral anahtarı',
  'Linkup key':
    'Linkup anahtarı',
  Paste: 'Yapıştır',
  'Opening…': 'Açılıyor…',
  'Use these keys': 'Bu anahtarları kullan',
  'Save the keys': 'Anahtarları kaydet',
  'The code is the owner’s keys, sealed. It opens only inside a Kriko build, and this phone keeps what it opens in the system’s secure storage.':
    'Kod, sahibinin anahtarlarının mühürlü hâlidir. Yalnızca bir Kriko derlemesinde açılır; bu telefon açtığını sistemin güvenli depolamasında saklar.',
  'That code didn’t open.': 'Kod açılmadı.',
  'Shared access': 'Paylaşılan erişim',

  /* -------------------------------------------------- screenshot sheet -- */
  'Read from the screenshot': 'Ekran görüntüsünden okundu',
  'reading the image': 'görsel okunuyor',
  'not read': 'okunamadı',
  'check it, then ask': 'kontrol et, sonra sor',
  Reading: 'Okunuyor',
  'The image could not be read. Type what the listing says instead.':
    'Görsel okunamadı. Bunun yerine ilanda yazanları gir.',
  'Fill in the product by hand; the question still works.':
    'Ürün bilgilerini elle gir; soru yine de çalışır.',
  Brand: 'Marka',
  Product: 'Ürün',
  Model: 'Model',
  Price: 'Fiyat',
  Condition: 'Durum',
  unknown: 'bilinmiyor',
  new: 'yeni',
  used: 'ikinci el',
  refurbished: 'yenilenmiş',
  'What the image says': 'Görselde yazanlar',
  'Title, variant, specs, seller claims…': 'Başlık, varyant, özellikler, satıcı iddiaları…',
  'Your question (optional)': 'Soru (isteğe bağlı)',
  'What should I check before buying it?': 'Satın almadan önce neyi kontrol etmeliyim?',
  'Ask about this': 'Bunu sor',
  'Reading…': 'Okunuyor…',

  /* -------------------------------------------------- reading a screen -- */
  'Read my screen': 'Ekranımı oku',
  'Android screen access · once per read': 'Android ekran erişimi · okuma başına bir kez',
  'android screen access · once per read': 'Android ekran erişimi · okuma başına bir kez',
  'Switch to the listing now': 'Şimdi ilana geç',
  'Kriko reads the screen at zero. Stay on the listing.':
    'Sayaç sıfırlanınca Kriko ekranı okur. O ana kadar ilanda kal.',
  'Reading the screen…': 'Ekran okunuyor…',
  'Waiting for Android…': 'Android bekleniyor…',
  'Choose Entire screen, then switch to the listing. Kriko reads it in four seconds.':
    'Tüm ekranı seç, sonra ilana geç. Kriko dört saniye içinde okur.',
  'Allow screen access.': 'Ekran erişimine izin ver.',
  'Switch to the listing; Kriko reads it four seconds later.':
    'İlana geç; Kriko dört saniye sonra okur.',
  'The listing opens here for a check before you ask.':
    'İlan, sormadan önce kontrol için burada açılır.',
  'Try again': 'Yeniden dene',
  'Use a screenshot': 'Ekran görüntüsü kullan',
  'Screen access can be cancelled in the Android dialog at any time.':
    'Ekran erişimi Android iletişim kutusundan istediğin an iptal edilebilir.',
  'The screen could not be read. Try again, or use a screenshot.':
    'Ekran okunamadı. Yeniden dene ya da ekran görüntüsü kullan.',
  'Screen access was not granted.': 'Ekran erişimi verilmedi.',
  'Reading the screen is Android-only in this build.':
    'Ekran okuma bu derlemede yalnızca Android’de çalışır.',
  'No frame was captured. Keep Kriko in the background for a moment after you switch, then try again.':
    'Kare yakalanamadı. İlana geçtikten sonra Kriko’yu bir an arka planda tutup yeniden dene.',

  /* --------------------------------------------------- composer, chat -- */
  'Read screen': 'Ekranı oku',
  Screenshot: 'Ekran görüntüsü',
  'Ask about a product': 'Bir ürün hakkında sor',
  'Read the answer, or stop it…': 'Yanıtı oku ya da durdur…',
  'Ask about a product, or read the screen in front of you.':
    'Bir ürün hakkında sor ya da önündeki ekranı oku.',
  'Searched, read and cited. It says when it can’t find something.':
    'Arandı, okundu, kaynak gösterildi. Bulamadığını da söyler.',
  'Trial used': 'Deneme bitti',
  Shared: 'Paylaşılan',
  'Own keys': 'Kendi anahtarlarım',
  'No keys': 'Anahtar yok',
  'The free questions on this phone are used up.': 'Ücretsiz sorular bitti.',
  'Free questions used up · add an access code': 'Ücretsiz sorular bitti · erişim kodu ekle',
  'your own keys · this phone': 'kendi anahtarların · bu telefon',
  'no keys on this phone yet': 'bu telefonda henüz anahtar yok',
  'Couldn’t start the answer. Try again.': 'Yanıt başlatılamadı. Tekrar dene.',

  /* ------------------------------------------------ answers and steps -- */
  Working: 'Çalışıyor',
  Research: 'Araştırma',
  'Titles only': 'Yalnızca başlıklar',
  'Show fewer': 'Daha az göster',
  Copy: 'Kopyala',
  Copied: 'Kopyalandı',
  Stopped: 'Durduruldu',
  'No page text': 'Sayfa metni yok',
  live: 'canlı',
  'Looking for evidence…': 'Kanıt aranıyor…',
  All: 'Tümü',
  'Stopped.': 'Durduruldu.',
  'Saved.': 'Kaydedildi.',
  'Needs a press': 'Dokunman gerekiyor',
  'Not done': 'Bitmedi',
  'Could not finish': 'Bitiremedi',
  'Stopping…': 'Durduruluyor…',

  /* --------------------------------------------------------- history -- */
  'Every conversation stays on this phone.': 'Her sohbet bu telefonda kalır.',
  'New chat': 'Yeni sohbet',
  Open: 'Aç',
  'Nothing asked yet': 'Henüz bir şey sorulmadı',
  'A question searches the web, reads the pages, and answers with the sources behind it. It stays here until you clear it.':
    'Her soru web’i okur ve kaynaklarıyla yanıtlar. Sen temizleyene kadar burada kalır.',
  'Ask the first one': 'İlkini sor',
  'Nothing asked yet. A question searches the web, reads the pages, and answers with the sources behind it.':
    'Henüz sohbet yok. Bir şey sor; yanıt burada kalır.',

  /* -------------------------------------------------------- settings -- */
  'Free trial': 'Ücretsiz deneme',
  'keys shared by the owner': 'sahibinin paylaştığı anahtarlar',
  'The owner’s Mistral and Linkup keys, opened on this phone.':
    'Sahibinin Mistral ve Linkup anahtarları bu telefonda açık.',
  'Your own keys': 'Kendi anahtarların',
  'No access yet': 'Henüz erişim yok',
  'Mistral and Linkup keys stored in this phone’s secure storage.':
    'Mistral ve Linkup anahtarları bu telefonun güvenli deposunda saklanıyor.',
  'Paste an access code, or add your own Mistral and Linkup keys.':
    'Bir erişim kodu yapıştır ya da kendi Mistral ve Linkup anahtarlarını ekle.',
  'The Kriko service did not open a session.': 'Kriko hizmeti bir oturum açmadı.',
  'The Kriko service could not be reached.': 'Kriko hizmetine ulaşılamadı.',
  'This session is no longer valid. Reopen Kriko to start a new one.':
    'Bu oturum artık geçerli değil. Yeni bir oturum için Kriko’yu yeniden aç.',
  'Kriko is busy right now. Try again in a moment.': 'Kriko şu anda meşgul. Biraz sonra yeniden dene.',
  'Kriko is at capacity for today. Please try again tomorrow.': 'Kriko bugünlük doldu. Yarın yeniden dene.',
  'You have reached today’s usage limit. It resets at midnight UTC.':
    'Bugünkü kullanım sınırına ulaştın. Sınır UTC gece yarısı sıfırlanır.',
  'You have reached this month’s usage limit. It resets on the 1st.':
    'Bu ayki kullanım sınırına ulaştın. Sınır ayın 1’inde sıfırlanır.',
  'Too many new sessions from this network. Wait a little and try again.':
    'Bu ağdan çok fazla yeni oturum açıldı. Biraz bekleyip yeniden dene.',
  'This copy of Kriko could not be verified. Install it from Google Play.':
    'Bu Kriko kopyası doğrulanamadı. Google Play’den yeniden kur.',
  'Kriko could not verify this phone right now. Try again in a minute.':
    'Kriko bu telefonu şu anda doğrulayamadı. Bir dakika sonra yeniden dene.',
  'Too many requests. Wait a minute and ask again.': 'Çok fazla istek geldi. Bir dakika bekleyip yeniden sor.',
  'Too many telemetry requests. Wait a minute.': 'Çok fazla telemetri isteği. Bir dakika bekle.',
  'Too many shared queries. Wait a minute.': 'Çok fazla paylaşılan arama. Bir dakika bekle.',
  'Too many reports. Wait a minute.': 'Çok fazla bildirim. Bir dakika bekle.',
  'The request is too large.': 'İstek çok büyük.',
  'Answers run on the Kriko service, within your plan’s monthly checks.':
    'Yanıtlar, planının aylık kontrol hakkı içinde Kriko hizmetiyle çalışır.',

  /* --------------------------------------- account, plans, ads, purchases -- */
  'Account and usage': 'Hesap ve kullanım',
  Plan: 'Plan',
  Plans: 'Planlar',
  Free: 'Ücretsiz',
  Plus: 'Plus',
  Pro: 'Pro',
  'Loading…': 'Yükleniyor…',
  'Checks left': 'Kalan kontrol',
  'Quick answers': 'Hızlı yanıtlar',
  Renews: 'Yenilenme tarihi',
  'Used': 'Kullanılan',
  'Sign in with Google': 'Google ile oturum aç',
  'Keep your checks on every device.': 'Kontrollerin her cihazda seninle olsun.',
  'Your checks follow you to every device.': 'Kontrollerin her cihazda seninle.',
  'Ad privacy choices': 'Reklam gizliliği seçenekleri',
  'Delete account': 'Hesabı sil',
  'Deleting…': 'Siliniyor…',
  'Sign-in didn’t finish': 'Oturum açma tamamlanmadı',
  'Try again in a moment.': 'Biraz sonra tekrar dene.',
  'Delete your Kriko account?': 'Kriko hesabın silinsin mi?',
  'Your plan, allowance, sign-in link and usage records are deleted from the Kriko server. Spend and billing rows stay without your account ID, as do the per-device counters and hashed IP used for the new-install limit. Conversations on this phone stay. An active subscription must be cancelled in Google Play.':
    'Planın, kullanım hakkın, oturum bağlantın ve kullanım kayıtların Kriko sunucusundan silinir. Harcama ve faturalama satırları hesap kimliğin olmadan kalır; yeni kurulum sınırı için kullanılan cihaz sayaçları ve karma IP de kalır. Bu telefondaki sohbetler kalır. Etkin bir aboneliği Google Play’den iptal etmen gerekir.',
  'Account wasn’t deleted': 'Hesap silinmedi',
  'Sign-in is only for the Kriko service.': 'Oturum açma yalnızca Kriko hizmeti içindir.',
  'Google did not return a sign-in token. Try again.': 'Google bir oturum belirteci döndürmedi. Tekrar dene.',
  'Google Play services are not available on this phone.': 'Bu telefonda Google Play hizmetleri yok.',
  'The sign-in did not return an account.': 'Oturum açma bir hesap döndürmedi.',
  'The Kriko service did not describe this account.': 'Kriko hizmeti bu hesabı tanımlamadı.',
  'The sign-in could not be confirmed. Try again.': 'Oturum açma doğrulanamadı. Tekrar dene.',
  'See plans': 'Planları gör',
  'Up to 2 searches per check': 'Kontrol başına en fazla 2 arama',
  'Deep research: up to 3 searches per check': 'Derin araştırma: kontrol başına en fazla 3 arama',
  'Deep research: up to 5 searches per check': 'Derin araştırma: kontrol başına en fazla 5 arama',
  'Deep research runs more searches per check. It’s part of Plus and Pro.':
    'Derin araştırma, kontrol başına daha çok arama yapar. Plus ve Pro’ya dahildir.',
  'Watch an ad (+1 check)': 'Reklam izle (+1 kontrol)',
  'Ads for a bonus check': 'Ek kontrol için reklam',
  'Screenshot reads left': 'Kalan ekran okuması',
  'Loading the ad…': 'Reklam yükleniyor…',
  'One more check added. Ask again.': 'Bir kontrol daha eklendi. Yeniden sor.',
  'Thanks for watching. Your check can take a minute.':
    'İzlediğin için teşekkürler. Kontrol bir dakika içinde eklenir.',
  'The ad closed early, so no check was added.':
    'Reklam erken kapandı, kontrol eklenmedi.',
  'No ad is available right now. Try again later.': 'Şu anda reklam yok. Daha sonra tekrar dene.',
  'Usage limit reached': 'Kullanım sınırına ulaşıldı',
  'A short ad gives one more check. Plans raise the limit.': 'Kısa bir reklam bir kontrol daha verir. Planlar sınırı yükseltir.',
  Ad: 'Reklam',
  Advertisement: 'Reklam',
  'Coming soon': 'Yakında',
  'Plus and Pro aren’t on sale yet. Your free checks keep working.':
    'Plus ve Pro henüz satışta değil. Ücretsiz kontrollerin sürüyor.',
  'Free plan': 'Ücretsiz plan',
  'Ads and paid plans': 'Reklamlar ve ücretli planlar',
  'This version carries no ads and no paid plans. There is no advertising SDK in the build and nothing to buy, so no advertising identifier is read and no purchase or billing data exists. The free plan is the only plan, and its allowance is counted by the anonymous account described above.':
    'Bu sürümde reklam ve ücretli plan yok. Derlemede reklam SDK’sı ve satın alınacak bir şey bulunmadığı için reklam kimliği okunmaz, satın alma veya faturalama verisi oluşmaz. Tek plan ücretsiz plandır ve hakkı yukarıda anlatılan anonim hesapla sayılır.',
  'This version has no ads and no paid plans. Every feature runs on the free plan.':
    'Bu sürümde reklam ve ücretli plan yok. Bütün özellikler ücretsiz planda çalışır.',
  'Kriko is free to use. There is nothing to buy in this version.':
    'Kriko ücretsizdir. Bu sürümde satın alınacak bir şey yok.',
  'Current plan': 'Mevcut plan',
  'per month': 'aylık',
  '30 research checks a month': 'Ayda 30 araştırma kontrolü',
  'Quick answers to simple questions': 'Basit sorulara hızlı yanıtlar',
  'Supported by ads': 'Reklamlarla desteklenir',
  '120 research checks a month': 'Ayda 120 araştırma kontrolü',
  '400 research checks a month': 'Ayda 400 araştırma kontrolü',
  /* -------------------------------------------------- 0.16 catalog -- */
  'Catalog': 'Katalog',
  'Search the catalog': 'Katalogda ara',
  'Nothing in the catalog for that.': 'Katalogda buna uygun bir şey yok.',
  'Ask Kriko': 'Kriko’ya sor',
  'Deep compare': 'Derin karşılaştırma',
  'No ads': 'Reklamsız',
  'Choose Plus': 'Plus’ı seç',
  'Choose Pro': 'Pro’yu seç',
  'Opening the store…': 'Mağaza açılıyor…',
  'Restore purchases': 'Satın alımları geri yükle',
  'Checking purchases…': 'Satın alımlar kontrol ediliyor…',
  'This plan is not available in the store yet.': 'Bu plan henüz mağazada yok.',
  'The purchase did not go through.': 'Satın alma tamamlanmadı.',
  'Purchases checked. Your plan is up to date.': 'Satın alımlar kontrol edildi. Planın güncel.',
  'Purchases could not be restored. Try again.': 'Satın alımlar geri yüklenemedi. Tekrar dene.',
  'Subscriptions renew monthly through Google Play. Manage them in the Play Store.':
    'Abonelikler Google Play üzerinden her ay yenilenir. Play Store’dan yönetebilirsin.',
  'Your Kriko account': 'Kriko hesabın',
  'Kriko’s server also reads the two-letter country of your connection when a session opens, so products, prices, shops and nearby vendors match your region. It answers with that country code only; your IP address is not stored or logged for this, and the region used for free allowances still comes from your phone’s locale.': 'Kriko’nun sunucusu bir oturum açıldığında bağlantının iki harfli ülke kodunu okur; böylece ürünler, fiyatlar, mağazalar ve yakındaki satıcılar bölgene uygun çıkar. Yanıtta yalnızca bu ülke kodunu döndürür; IP adresin bunun için saklanmaz veya günlüğe yazılmaz ve ücretsiz haklarda kullanılan bölge yine telefonunun dilinden gelir.',
  'With the Kriko service, this phone gets an anonymous account on first use. Its plan, monthly allowance and usage counts live on Kriko’s server. If you sign in with Google, the server stores only which provider you used and a hashed form of that provider’s account ID, so the same checks follow you to another device. Your email address, name and photo are not stored. Delete account in Settings removes the plan, sign-in link and usage records from the server. Spend rows and billing or ad-reward rows are kept without your account ID, relabelled as deleted, and the per-device counters and hashed IP used for the new-install cap stay. Shared product-query counters are anonymous totals with no link to you, so they cannot be deleted with an account. Conversations on this phone stay until you clear them.':
    'Kriko hizmetiyle bu telefon ilk kullanımda anonim bir hesap alır. Planı, aylık hakkı ve kullanım sayıları Kriko’nun sunucusunda tutulur. Google ile oturum açarsan sunucu yalnızca hangi sağlayıcıyı kullandığını ve o sağlayıcıdaki hesap kimliğinin karma (hash) biçimini saklar; böylece aynı kontroller başka bir cihazda da seninle olur. E-posta adresin, adın ve fotoğrafın saklanmaz. Ayarlar’daki “Hesabı sil”, planı, oturum bağlantısını ve kullanım kayıtlarını sunucudan kaldırır. Harcama satırları ile faturalama ve reklam ödülü satırları hesap kimliğin olmadan, silinmiş olarak yeniden etiketlenerek tutulur; cihaz başına sayaçlar ve yeni kurulum sınırı için kullanılan karma IP kalır. Paylaşılan ürün araması sayaçları sana bağlanmayan anonim toplamlardır, bu yüzden hesapla birlikte silinemez. Bu telefondaki sohbetler sen temizleyene kadar kalır.',
  Purchases: 'Satın alımlar',
  'Plus and Pro are sold through Google Play and managed by RevenueCat. Google Play handles payment; Kriko never sees your card. RevenueCat receives your anonymous Kriko account ID and the purchase receipt, and tells Kriko’s server which plan is active. Cancel or manage a subscription in the Play Store.':
    'Plus ve Pro, Google Play üzerinden satılır ve RevenueCat ile yönetilir. Ödemeyi Google Play alır; Kriko kartını hiç görmez. RevenueCat anonim Kriko hesap kimliğini ve satın alma makbuzunu alır ve Kriko sunucusuna hangi planın etkin olduğunu bildirir. Aboneliği Play Store’dan iptal edebilir veya yönetebilirsin.',
  Ads: 'Reklamlar',
  'Product improvement': 'Ürün geliştirme',
  'Kriko offers two optional sharing choices, both off until you turn them on in Settings. Share anonymous usage records what happened in a turn — which path answered, timings, error codes — never your questions. Share questions and answers also records the text of a question and its answer, so answer quality can be reviewed. Records carry no account, device or turn identifiers, and emails, phone numbers, card-like numbers and similar personal data are masked before storage. Turning a choice off deletes what was shared with it from the server at once; records are removed within about thirteen months.':
    'Kriko, ikisi de sen Ayarlar’dan açana kadar kapalı olan iki isteğe bağlı paylaşım seçeneği sunar. Anonim kullanımı paylaş, bir turda ne olduğunu — hangi yolun yanıtladığını, süreleri, hata kodlarını — kaydeder; sorularını asla kaydetmez. Soru ve yanıtları paylaş ayrıca bir sorunun ve yanıtının metnini kaydeder, böylece yanıt kalitesi incelenebilir. Kayıtlarda hesap, cihaz veya tur kimliği bulunmaz; e-postalar, telefon numaraları, karta benzeyen numaralar ve benzeri kişisel veriler saklanmadan önce maskelenir. Bir seçimi kapatmak, onunla paylaşılmış olanları sunucudan anında siler; kayıtlar yaklaşık on üç ay içinde kaldırılır.',
  'Share my product queries is a third choice, off by default. When on, Kriko sends the product model you looked up and whether its catalog had it, so missing products can be added next. It sends no listing link, page title, time, account or device identifier, and turning it off stops it at once.':
    'Ürün aramalarımı paylaş üçüncü seçenektir ve varsayılan olarak kapalıdır. Açıkken Kriko, baktığın ürün modelini ve kataloğunda olup olmadığını gönderir; böylece eksik ürünler sıradaki öncelik olabilir. İlan bağlantısını, sayfa başlığını, zamanı, hesap veya cihaz kimliğini göndermez; kapatmak onu anında durdurur.',
  'Answer reports': 'Yanıt bildirimleri',
  'When you tap Report this answer and choose a reason, Kriko sends the question, the answer, its source links, the reason and any note you add to Kriko’s server so the answer can be reviewed. A report carries no account ID, and the sender’s IP address is not stored with it. Emails, phone numbers and similar personal data are masked before it is saved, and reports are deleted after 90 days. A report is never published and does not open a public GitHub issue.':
    'Bu yanıtı bildir seçeneğine dokunup bir neden seçtiğinde Kriko, soruyu, yanıtı, kaynak bağlantılarını, seçtiğin nedeni ve eklediğin notu yanıtın incelenebilmesi için Kriko sunucusuna gönderir. Bildirimde hesap kimliği bulunmaz ve gönderenin IP adresi bildirimle birlikte saklanmaz. E-postalar, telefon numaraları ve benzeri kişisel veriler kaydedilmeden önce maskelenir ve bildirimler 90 gün sonra silinir. Bildirim hiçbir zaman yayımlanmaz ve herkese açık bir GitHub kaydı açmaz.',
  'Help improve Kriko': 'Kriko’yu geliştirmeye yardım et',
  'Share anonymous usage — what happened in a turn, how long it took, which errors — or also the questions and answers, so answer quality can be reviewed. Change either any time in Settings; turning a choice off deletes what was shared with it.':
    'Anonim kullanımı paylaş — bir turda ne olduğunu, ne kadar sürdüğünü, hangi hataları — ya da ayrıca soru ve yanıtları, ki yanıt kalitesi incelenebilsin. İkisini de istediğin zaman Ayarlar’dan değiştir; bir seçimi kapatmak, onunla paylaşılmış olanları siler.',
  'Share anonymous usage': 'Anonim kullanımı paylaş',
  'Share questions and answers': 'Soru ve yanıtları paylaş',
  'Save choices': 'Seçimleri kaydet',
  'The choice was not saved': 'Seçim kaydedilmedi',
  'On the free plan, Kriko may show one clearly labelled ad under a finished answer, and you can choose to watch a rewarded ad for one more check. Ads come from Google AdMob. Where the law requires it, Google’s consent form (UMP) asks before any ad loads, and you can change that choice later under Ad privacy choices in Settings. AdMob processes device and ad data under Google’s terms. For a rewarded ad, AdMob tells Kriko’s server your anonymous account ID so the check can be added. Plus and Pro show no ads.':
    'Ücretsiz planda Kriko, tamamlanmış bir yanıtın altında açıkça etiketlenmiş tek bir reklam gösterebilir; bir kontrol daha almak için ödüllü reklam izlemeyi de seçebilirsin. Reklamlar Google AdMob’dan gelir. Yasanın gerektirdiği yerlerde Google’ın onay formu (UMP) herhangi bir reklam yüklenmeden önce sorar; bu seçimi daha sonra Ayarlar’daki Reklam gizliliği seçenekleri bölümünden değiştirebilirsin. AdMob cihaz ve reklam verilerini Google’ın koşulları altında işler. Ödüllü reklamda AdMob, kontrolün eklenebilmesi için Kriko sunucusuna anonim hesap kimliğini bildirir. Plus ve Pro’da reklam yoktur.',
  'kriko agent · access': 'kriko ajan · erişim',
  Unlocked: 'Erişim açık',
  Locked: 'Erişim kilitli',
  'Add access': 'Erişim ekle',
  'Replace access': 'Erişimi değiştir',
  'Forget these keys': 'Bu anahtarları unut',
  'How one answer is made': 'Bir yanıt nasıl oluşur',
  'Writes the answer': 'Yanıtı yazar',
  'Searches and reads': 'Arar ve okur',
  'Reads screenshots': 'Ekran görüntülerini okur',
  'Kriko server': 'Kriko sunucusu',
  none: 'yok',
  'What leaves this phone': 'Bu telefondan neler gider',
  Conversations: 'Sohbetler',
  'Clear every chat': 'Tüm sohbetleri temizle',
  'Nothing saved yet.': 'Henüz bir şey kaydedilmedi.',
  'Every chat, as a page instead of a sheet.':
    'Tüm sohbetler, panel yerine sayfa olarak.',
  'What this build is, what changed, what leaves the phone.':
    'Bu derleme nedir, neler değişti, telefondan neler gider.',
  'This phone holds everything.': 'Her şey bu telefonda.',

  /* ----------------------------------------------------------- about -- */
  'A small, local-first reader with a researcher inside.':
    'İçinde bir araştırmacı olan küçük, yerel öncelikli bir okuyucu.',
  'Kriko for mobile': 'Mobil için Kriko',
  'Ask what is known to go wrong with a product, or read the screen in front of you. The answer is researched on the open web, cites the pages it read, and keeps the work where you can see it.':
    'Bir üründe bilinen sorunları sor ya da önündeki ekranı oku. Yanıt açık web’de araştırılır, okuduğu sayfaları kaynak gösterir ve çalışmayı görebileceğin yerde tutar.',
  'New in this build': 'Bu derlemede yeni',
  'A four-second capture of the listing you are already looking at. No screenshot, no photo library.':
    'Zaten baktığın ilanı dört saniyede yakalar. Ekran görüntüsü yok, fotoğraf arşivi yok.',
  'New chat, one press': 'Tek dokunuşla yeni sohbet',
  'The plus in the top bar starts a clean conversation without losing the old one.':
    'Üst çubuktaki artı, eskisini kaybetmeden yeni bir sohbet başlatır.',
  'Short answers': 'Kısa yanıtlar',
  'A verdict, the checks that matter, and the gap. Bullets, not paragraphs.':
    'Bir karar, önemli kontroller ve eksik kalanlar. Paragraf değil, maddeler.',
  'History and sources as pages': 'Geçmiş ve kaynaklar sayfa olarak',
  'The full record is a screen you can read, not a sheet that disappears.':
    'Tam kayıt, kaybolan bir panel değil, okuyabileceğin bir ekran.',
  'The stack': 'Altyapı',
  'Plans the research and writes the answer.': 'Araştırmayı planlar ve yanıtı yazar.',
  'Finds the pages and returns their text.': 'Sayfaları bulur ve metinlerini getirir.',
  'Reads a listing screenshot or a screen capture.':
    'İlan ekran görüntüsünü ya da ekran yakalamasını okur.',

  /* --------------------------------------------------------- sources -- */
  'Every page Kriko read for this chat.': 'Kriko’nun bu sohbet için okuduğu her sayfa.',
  'This chat has no sources yet. Ask a question and the pages Kriko reads will be listed here.':
    'Bu sohbetin henüz kaynağı yok. Bir soru sor; Kriko’nun okuduğu sayfalar burada listelenir.',

  /* ---------------------- engine copy that reaches a screen verbatim -- */
  'No keys yet. Paste an access code or add your own.':
    'Henüz anahtar yok. Erişim kodu yapıştır ya da kendi anahtarını ekle.',
  'Free questions are used up. Paste an access code to keep going.':
    'Ücretsiz sorular bitti. Devam etmek için erişim kodu yapıştır.',
  'Free questions are used up. Paste an access code to keep reading screenshots.':
    'Ücretsiz sorular bitti. Ekran görüntülerini okumaya devam etmek için erişim kodu yapıştır.',
  'The turn failed.': 'Yanıt tamamlanamadı. Tekrar dene.',
  'The turn failed before it could answer.': 'Yanıt alınamadı. Tekrar dene.',
  'What should I know about this product?': 'Bu ürün hakkında ne bilmeliyim?',
  'What should I know before buying this?': 'Bunu satın almadan önce ne bilmeliyim?',
  'That does not look like an access code. Copy the whole line.':
    'Bu bir erişim koduna benzemiyor. Satırın tamamını kopyala.',
  'Could not open it: the password is not the one this code was made with, or the code was changed on the way.':
    'Açılamadı. Parolayı kontrol et, kodun tamamını kopyala.',
  'The code opened, but carried nothing readable.':
    'Kod açıldı ama içinde bir şey yoktu.',
  'This build cannot open access codes: it was made without its share pepper.':
    'Bu sürüm erişim kodlarını açamıyor. Kendi anahtarlarını ekle.',
  'Paste the password that came with the code as well.':
    'Kodla gelen parolayı da yapıştır.',
  'That code carries no keys.': 'Bu kod anahtar taşımıyor.',
  'The provider refused this key. The access code may have been replaced, or the key is no longer valid.':
    'Anahtar reddedildi. Erişim kodu değişmiş olabilir.',
  'The provider account behind this access has no credit left. Ask the person who shared it.':
    'Bu erişimde kredi kalmadı. Paylaşan kişiye sor.',
  'The provider is rate-limiting this key. Wait a minute and ask again.':
    'Anahtar hız sınırında. Bir dakika bekle.',
  'The search had no words in it.': 'Aramada hiç kelime yoktu.',
  'That is not a readable page address.': 'Bu sayfa adresi okunamıyor.',
  'The AI service is unavailable right now. Try again in a minute.':
    'Yapay zekâ servisi şu an kapalı. Bir dakika sonra tekrar dene.',
  'Search is unavailable right now. Try again in a minute.':
    'Arama şu an kapalı. Bir dakika sonra tekrar dene.',
  'That page could not be read right now. Try again in a minute.':
    'Sayfa okunamadı. Bir dakika sonra tekrar dene.',
  'No results': 'Sonuç yok',
  'No search was run, so this answer is not verified against a page.':
    'Arama yapılmadı; bu yanıt bir sayfayla doğrulanmadı.',
  'No page text was readable — this answer rests on titles and snippets.':
    'Sayfa metni okunamadı. Bu yanıt başlıklara ve alıntılara dayanıyor.',
  'The agent used its research budget without writing an answer. Ask again, or narrow the question.':
    'Araştırma bütçesi yanıttan önce bitti. Yeniden sor ya da soruyu daralt.',
  'The agent asked for more web access after its retrieval budget ended. Ask again, or narrow the question.':
    'Arama bütçesi yanıt sürerken bitti. Yeniden sor ya da soruyu daralt.',
  'Couldn’t reach the server. Check your connection and try again.':
    'Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.',
  'That took too long. Try again, or ask a narrower question.':
    'Bu çok uzun sürdü. Yeniden dene ya da soruyu daralt.',
  'Couldn’t finish the answer. Try again.': 'Yanıt tamamlanamadı. Yeniden dene.',
  'Couldn’t get an answer. Try again.': 'Yanıt alınamadı. Yeniden dene.',
  'The image reader did not answer in the expected shape.':
    'Görsel okunamadı. Tekrar dene.',
  'Fetch only accepts a URL returned by search':
    'Sayfa okuma yalnızca aramadan dönen bir adresi kabul eder',
  'Unsupported tool': 'Desteklenmeyen araç',
  'Refused a fetch that search did not return': 'Aramadan dönmeyen bir sayfa okuma isteği reddedildi',

  /* ------------------------------------------------ about this build -- */
  Back: 'Geri',
  'A small reader, with a researcher inside.':
    'İçinde bir araştırmacı olan küçük bir okuyucu.',
  'Know what you’re buying.': 'Ne aldığını bil.',
  'Ask what can go wrong, or read the listing in front of you. Kriko searches the web, cites its sources and shows its work.':
    'Nelerin ters gidebileceğini sor ya da önündeki ilanı oku. Kriko web’de arar, kaynaklarıyla yanıtlar ve çalışmasını gösterir.',
  'Clear by design': 'Tasarımı gereği sade',
  'Scan as you browse': 'Gezinirken tara',
  'Tap the floating K to capture the listing and read the findings over the page.':
    'İlanı yakalamak için yüzen K’ye dokun ve bulguları sayfanın üzerinde oku.',
  'Scan several products': 'Birkaç ürünü birden tara',
  'Queue another scan while research continues. Each result keeps its own sources and conversation.':
    'Araştırma sürerken başka bir taramayı sıraya ekle. Her sonuç kendi kaynaklarını ve sohbetini korur.',
  'Check the exact shop': 'Tam o mağazayı kontrol et',
  'Read comments from the selected site, with an optional product link.':
    'Seçtiğin sitedeki yorumları oku; ürün bağlantısı isteğe bağlı.',
  'See how it worked': 'Nasıl çalıştığını gör',
  'Searches stop when the evidence is enough, leaving time to write the answer.':
    'Kanıt yeterli olunca aramalar durur, yanıta zaman kalır.',
  'Your question and listing text go to DeepSeek to write the answer, and the hosted search runs there too: search terms and page addresses go with it. DeepSeek processes and stores data in China. Linkup and Mistral, both in the EU, take over search and answers when DeepSeek fails. Screenshots are read once by Mistral vision, then kept only as a thumbnail in the conversation. With the Kriko service, these requests pass through Kriko’s server in the EU, which records usage per anonymous device but not your questions or images. With your own keys, the phone calls Mistral and Linkup directly. No analytics unless you turn on anonymous usage sharing in Settings.':
    'Sorun ve ilan metni, yanıtı yazması için DeepSeek’e gider; barındırılan arama da orada çalışır: arama terimleri ve sayfa adresleri de ona eşlik eder. DeepSeek verileri Çin’de işler ve saklar. DeepSeek yanıt veremezse aramayı AB’deki Linkup, yanıtı da AB’deki Mistral devralır. Ekran görüntüleri bir kez Mistral vision ile okunur, sonra konuşmada yalnızca küçük resim olarak kalır. Kriko hizmetiyle bu istekler Kriko’nun AB’deki sunucusundan geçer; sunucu kullanımı anonim cihaz başına kaydeder, sorularını veya görüntülerini kaydetmez. Kendi anahtarlarınla telefon Mistral ve Linkup’a doğrudan bağlanır. Ayarlar’dan anonim kullanım paylaşımını açmadıkça analitik yok.',
  Answers: 'Yanıtlar',
  'Search and pages': 'Arama ve sayfalar',
  'Image reading': 'Görsel okuma',
  'DeepSeek Search · Linkup fallback': 'DeepSeek Search · yedek Linkup',
  'UIArc license': 'UIArc lisansı',
  'Motion by UIArc': 'Animasyonlar: UIArc',
  'Native adaptation · MIT license': 'Yerel uyarlama · MIT lisansı',
  'Phosphor Icons license': 'Phosphor Icons lisansı',
  'Phosphor Icons': 'Phosphor Icons',
  'Icon family · MIT license': 'Simge ailesi · MIT lisansı',
  'Figtree license': 'Figtree lisansı',
  'Figtree by Erik Kennedy': 'Figtree, Erik Kennedy',
  'Typeface · SIL Open Font License 1.1': 'Yazı tipi · SIL Open Font License 1.1',
  'Thinking Orbs license': 'Thinking Orbs lisansı',
  'Thinking Orbs by Jakub Antalik': 'Thinking Orbs, Jakub Antalik',
  'Border Beam license': 'Border Beam lisansı',
  'Libraries.dev Voice license': 'Libraries.dev Voice lisansı',
  'Border Beam by Jakub Antalik': 'Border Beam, Jakub Antalik',
  'Libraries.dev Voice by Jakub Antalik': 'Libraries.dev Voice, Jakub Antalik',
  'Voice screen · MIT license': 'Ses ekranı · MIT lisansı',
  'Libraries.dev effects license': 'Libraries.dev efektleri lisansı',
  'Libraries.dev effects by Jakub Antalik': 'Libraries.dev efektleri, Jakub Antalik',
  'Beam, waves, glow, mosaic and metal · MIT license': 'Işık, dalga, parıltı, mozaik ve metal · MIT lisansı',
  'React Bits license': 'React Bits lisansı',
  'SplitText by David Haz': 'SplitText, David Haz',
  'Text reveal · MIT + Commons Clause': 'Metin belirişi · MIT + Commons Clause',
  'Agent orb · MIT license': 'Asistan orbu · MIT lisansı',
  'Kriko on GitHub': 'GitHub’da Kriko',
  'Open source': 'Açık kaynak',
  Visit: 'Aç',
  'DeepSeek, Linkup and Mistral are independent services with their own availability and prices.':
    'DeepSeek, Linkup ve Mistral, kendi kullanılabilirliği ve fiyatları olan bağımsız hizmetlerdir.',

  /* ------------------------------------------------------ history -- */
  'Delete this chat?': 'Bu sohbet silinsin mi?',
  Keep: 'Vazgeç',
  Delete: 'Sil',
  'The questions you asked, and what the scans found.':
    'Sorduğun sorular ve taramaların buldukları.',
  'New conversation': 'Yeni sohbet',
  'A clear page.': 'Temiz bir sayfa.',
  'Your conversations and product scans will appear here as you use Kriko.':
    'Kullandıkça sohbetler ve taramalar burada görünür.',
  'Chats and screen reads, kept apart.': 'Sohbetler ve ekran okumaları, ayrı ayrı.',
  'Swipe left to close.': 'Kapatmak için sola kaydır.',
  'No chats yet.': 'Henüz sohbet yok.',
  'Your questions stay on this phone.': 'Soruların bu telefonda kalır.',
  'time unknown': 'saat bilinmiyor',
  'date unknown': 'tarih bilinmiyor',
  ' · failed': ' · başarısız',
  'No screen reads yet.': 'Henüz ekran okuması yok.',
  'Scanned listings stay here, apart from your chats.': 'Taranan ilanlar sohbetlerinden ayrı burada durur.',
  'Your questions': 'Soruların',
  'On this phone': 'Bu telefonda',
  'Kept separate': 'Ayrı tutulur',
  'Scan while browsing': 'Gezinirken tara',
  'Tap the pin': 'Raptiyeye dokun',
  'Chats': 'Sohbetler',
  'Recents': 'Son sohbetler',
  'Scanned products': 'Taranan ürünler',
  Queue: 'Sıra',
  'No sources yet.': 'Henüz kaynak yok.',
  'Ask a question and the pages Kriko reads will appear here.':
    'Bir soru sor; Kriko’nun okuduğu sayfalar burada görünür.',

  failed: 'başarısız',

  /* ----------------------------------------------------- settings -- */
  'Forget these keys?': 'Bu anahtarlar unutulsun mu?',
  'The opened keys are removed from this phone. Your conversations stay.':
    'Açılan anahtarlar bu telefondan kaldırılır. Sohbetlerin kalır.',
  Forget: 'Unut',
  'Clear every chat?': 'Tüm sohbetler temizlensin mi?',
  Clear: 'Temizle',
  'Reset preferences?': 'Tercihler sıfırlansın mı?',
  'Every choice goes back to its default. Keys, chats and scans stay.':
    'Her seçim varsayılana döner. Anahtarlar, sohbetler ve taramalar kalır.',
  Reset: 'Sıfırla',
  'Everything stays on this phone.':
    'Her şey bu telefonda kalır.',
  Access: 'Erişim',
  Appearance: 'Görünüm',
  Theme: 'Tema',
  'Panel style': 'Panel stili',
  'Swap this product': 'Ürünü değiştir',
  Flat: 'Düz',
  Glass: 'Cam',
  'Flat is solid and calm. Glass blurs panels a little.':
    'Düz: sade ve sakin. Cam: panelleri hafifçe bulanıklaştırır.',
  'System follows your phone. White is the brightest.':
    'Sistem telefonunu izler. En parlak seçenek beyaz.',
  'Text size': 'Yazı boyutu',
  'How large text appears.':
    'Yazıların ne kadar büyük görüneceği.',
  Small: 'Küçük',
  Large: 'Büyük',
  'Extra large': 'Çok büyük',
  Motion: 'Hareket',
  'System follows your phone unless you change it.':
    'Sen değiştirmedikçe telefonunun ayarını izler.',
  System: 'Sistem',
  Reduced: 'Azaltılmış',
  Full: 'Tam',
  Haptics: 'Titreşim',
  'A light tap when you choose something.':
    'Bir şey seçtiğinde hafif bir titreşim.',
  'Interface language': 'Arayüz dili',
  'Answers follow the language you ask in.': 'Yanıtlar sorduğun dilde gelir.',
  'How Kriko answers': 'Kriko nasıl yanıtlar',
  'Account & plan': 'Hesap ve plan',
  'Language & region': 'Dil ve bölge',
  'Assistant': 'Asistan',
  'Share my product queries': 'Ürün aramalarımı paylaş',
  'When on, Kriko sends the product model you looked up (for example "Brand Model 128GB") and whether our catalog had it, so we know which products to cover next. It never sends the listing link, the page title, the time, or anything that identifies you or your device. Off by default.':
    'Açıkken Kriko, baktığın ürün modelini (örneğin "Marka Model 128GB") ve kataloğumuzda olup olmadığını gönderir; böylece hangi ürünleri sıradaki öncelik yapacağımızı biliriz. İlan bağlantısını, sayfa başlığını, zamanı veya seni ya da cihazını belirleyen hiçbir şeyi göndermez. Varsayılan olarak kapalı.',
  'Answers & research': 'Yanıtlar ve araştırma',
  'Scanner & assistant': 'Tarayıcı ve asistan',
  'Notifications & tracking': 'Bildirimler ve takip',
  'Appearance & language': 'Görünüm ve dil',
  'Privacy & data': 'Gizlilik ve veriler',
  'Answer length': 'Yanıt uzunluğu',
  'Show the guide again': 'Rehberi yeniden göster',
  'Skip the guide': 'Rehberi atla',
  'Tips for each section, shown next time you open it.':
    'Her bölüm için ipuçları; bir sonraki açılışta gösterilir.',
  'Tap the mode word to pick Find, Alternative or Research.':
    'Mod sözcüğüne dokun; Bul, Alternatif veya Araştır seç.',
  'The plus reads a screenshot. The scan button reads the page in front of you.':
    'Artı ekran görüntüsünü, tarama düğmesi de önündeki sayfayı okur.',
  'Tap the microphone to ask by voice.':
    'Sesle sormak için mikrofona dokun.',
  'Answers are short by default: the point, a few findings and the sources. More detail sits under each answer.':
    'Yanıtlar kısa: ana nokta, birkaç bulgu ve kaynaklar. Daha fazlası her yanıtın altında.',
  'Paste a shop link and Kriko keeps checking its price.':
    'Bir mağaza bağlantısı yapıştır; Kriko fiyatı kontrol eder.',
  'Open a watch to see its interval, other sellers and price history.':
    'Bir takibi aç; aralığını, diğer satıcıları ve fiyat geçmişini gör.',
  'Set how often Kriko checks this product.':
    'Kriko’nun bu ürünü ne sıklıkla kontrol edeceğini ayarla.',
  'Other sellers lists every shop that has it.':
    'Diğer satıcılar, ürünü satan tüm mağazaları gösterir.',
  'Price history shows how the price moved.':
    'Fiyat geçmişi, fiyatın nasıl değiştiğini gösterir.',
  'An alert tells you when the price hits your number.':
    'Uyarı, fiyat belirlediğin sayıya gelince haber verir.',
  'Track price watches this exact product page.':
    'Fiyatı takip et, tam bu ürün sayfasını izler.',
  'Seller checks who is selling it before you buy.':
    'Satıcı, satın almadan önce kimin sattığını kontrol eder.',
  'Switch between last used and A–Z here.':
    'Son kullanılan ve alfabetik sıra arasında geç.',
  'The catalog works offline.':
    'Katalog internet olmadan çalışır.',
  'Screen reads are kept apart, with their picture.':
    'Ekran okumaları, taradıkları resimle ayrı tutulur.',
  'Short is the default. Detailed gives the full reasoning.':
    'Varsayılan kısa. Detaylı, tüm gerekçeyi verir.',
  'Theme and text size live here.':
    'Tema ve yazı boyutu burada.',
  'Make Kriko your phone assistant to scan from any screen.':
    'Her ekrandan taramak için Kriko’yu telefon asistanı yap.',
  'Nothing is shared unless you turn it on.':
    'Sen açmadıkça hiçbir şey paylaşılmaz.',
  'The scanner reads the page you’re on. The Quick Settings tile opens it without the power button.':
    'Tarayıcı bulunduğun sayfayı okur. Hızlı Ayarlar düğmesi güç düğmesi olmadan açar.',
  'Short (default)': 'Kısa (varsayılan)',
  'Detailed': 'Detaylı',
  'More detail': 'Daha fazla detay',
  'Short gives the answer first, then up to three points. Detailed adds reasoning and more sources.':
    'Kısa, önce yanıtı verir, sonra en fazla üç madde ekler. Detaylı, gerekçeyi ve daha çok kaynağı ekler.',
  'Depth': 'Derinlik',
  'Sets how many searches Kriko may run. It stops early when the evidence is enough.':
    'Kriko’nun kaç arama yapabileceğini belirler. Kanıt yeterliyse erken durur.',
  Light: 'Hafif',
  Deep: 'Derin',
  'What happens to your data': 'Verilerine ne olur',
  'Writes answers': 'Yanıtı yazar',
  'Saved conversations': 'Kayıtlı sohbetler',
  'Clear chats and scan results': 'Sohbetleri ve tarama sonuçlarını temizle',
  More: 'Daha fazla',
  'Chats, scans, and the pages behind them.':
    'Sohbetler, taramalar ve arkalarındaki sayfalar.',
  'About Kriko': 'Kriko hakkında',
  'How this build works and what it sends.':
    'Bu derlemenin nasıl çalıştığı ve ne gönderdiği.',
  'Reset preferences': 'Tercihleri sıfırla',
  'Put every choice on this screen back to its default.':
    'Bu ekrandaki her seçimi varsayılanına döndür.',
  Dark: 'Koyu',
  Paper: 'Kâğıt',
  White: 'Beyaz',

  /* ------------------------------------------------- access sheet -- */
  'Keys stay on this phone.': 'Anahtarlar bu telefonda kalır.',
  Close: 'Kapat',
  'The person who shares access sends a code and password separately. Or add your own provider keys.':
    'Erişimi paylaşan kişi kodu ve parolayı ayrı ayrı gönderir. Ya da kendi sağlayıcı anahtarlarını ekle.',
  'Paste the access code': 'Erişim kodunu yapıştır',
  'Sent separately': 'Ayrı gönderilir',
  'Label · optional': 'Etiket · isteğe bağlı',
  'Mistral writes the answer. Linkup searches and reads the web.':
    'Yanıtı Mistral yazar. Linkup arar ve web’i okur.',
  'A Mistral key is needed: Mistral runs the agent. Add a Linkup key so it can search.':
    'Bir Mistral anahtarı gerekli: ajanı Mistral çalıştırır. Arama yapabilmesi için bir Linkup anahtarı da ekle.',
  'Opening access…': 'Erişim açılıyor…',
  'Codes are checked on this phone. Opened keys go to secure storage and are never shown again.':
    'Kodlar bu telefonda kontrol edilir. Açılan anahtarlar güvenli depoda saklanır ve bir daha gösterilmez.',

  /* ------------------------------------------------------ chrome -- */
  'a closer look': 'daha yakından',
  Home: 'Ana sayfa',
  'Your question': 'Soru',
  Stop: 'Durdur',
  'Scan a product': 'Bir ürün tara',
  'Scan a listing': 'İlanı tara',
  'How it works': 'Nasıl çalışır',
  'Scan page': 'Sayfayı tara',
  Image: 'Görsel',
  'Your chats and product scans.': 'Sohbetlerin ve ürün taramaların.',
  'Close history': 'Geçmişi kapat',
  'Your chats and scans will stay here.': 'Sohbetlerin ve taramaların burada kalır.',
  'Close sheet': 'Paneli kapat',
  Beta: 'Beta',
  'Checking the product': 'Ürün kontrol ediliyor',
  'Research notes': 'Araştırma notları',
  'Open all sources': 'Tüm kaynakları aç',
  'Copy the answer': 'Yanıtı kopyala',
  'Show the steps': 'Adımları göster',
  'Hide the steps': 'Adımları gizle',
  /* ------------------------------------------ answer share + reviews -- */
  Share: 'Paylaş',
  'Sharing…': 'Paylaşılıyor…',
  'Share the answer': 'Yanıtı paylaş',
  'Could not share this answer. Try again.': 'Bu yanıt paylaşılamadı. Yeniden dene.',
  'Sharing is not available on this phone.': 'Bu telefonda paylaşım kullanılamıyor.',
  'Check reviews': 'Yorumlara bak',
  'Alternatives': 'Alternatifler',
  'Seller': 'Satıcı',
  'Watch ad': 'Reklam izle',
  'Check deal': 'Fiyatı kontrol et',
  'Add products': 'Ürün ekle',
  'Ask': 'Sor',
  Question: 'Soru',
  /* ----------------------------------------------- report an answer -- */
  Report: 'Bildir',
  'Report this answer': 'Bu yanıtı bildir',
  'Sends this question, the answer and its sources so we can review it. Not linked to your account. Deleted after 90 days.':
    'Bu soruyu, yanıtı ve kaynaklarını inceleyebilmemiz için gönderir. Hesabınla ilişkilendirilmez. 90 gün sonra silinir.',
  'Wrong answer': 'Yanlış yanıt',
  Offensive: 'Saldırgan veya uygunsuz',
  Harmful: 'Zararlı veya tehlikeli',
  'What went wrong? (optional)': 'Sorun neydi? (isteğe bağlı)',
  'Send report': 'Bildirimi gönder',
  'Sending…': 'Gönderiliyor…',
  'Report sent. Thank you.': 'Bildirim gönderildi. Teşekkürler.',
  'Could not send the report. Check your connection and try again.':
    'Bildirim gönderilemedi. Bağlantını kontrol edip yeniden dene.',
  'Reporting is not available in this build.': 'Bu sürümde bildirim gönderilemiyor.',

  /* --------------------------------------------- floating scanner -- */
  Scan: 'Tara',
  Now: 'Şimdi',
  'Read site comments': 'Site yorumlarını oku',
  'Review site (optional)': 'Yorum sitesi (isteğe bağlı)',
  Queued: 'Sırada',
  Running: 'Araştırılıyor',
  Error: 'Hata',
  Cancelled: 'İptal edildi',
  'Queue is full': 'Sıra dolu',  'Tap Kriko to scan this page. Press and hold for more.':
    'Bu sayfayı taramak için Kriko’ya dokun. Daha fazlası için basılı tut.',
  'Drop here to stop sharing': 'Paylaşımı durdurmak için buraya bırak',
  'Kriko read this page': 'Kriko bu sayfayı okudu',
  'Drag to move · Drag to the bottom to hide · Turn off in Settings':
    'Taşımak için sürükle · Gizlemek için en alta sürükle · Ayarlar’dan kapat',
  Hide: 'Gizle',
  'Turn off the floating K': 'Yüzen K’yi kapat',
  'Kriko keeps reading. The answer will be in History.':
    'Kriko okumaya devam ediyor. Yanıt Geçmiş’te olacak.',
  'Screen scan is on': 'Ekran taraması açık',
  'Tap the floating K to scan a screen.':
    'Bir ekranı taramak için yüzen K’ye dokun.',
  'Scan a product page. Each scan joins the queue.':
    'Bir ürün sayfası tara. Her tarama sıraya girer.',
  'Scan a product page to see its answer and sources here.':
    'Yanıtını ve kaynaklarını burada görmek için bir ürün sayfası tara.',
  'Could not read that screen. Try scanning again.':
    'Ekran okunamadı. Yeniden taramayı dene.',
  'Could not open that source.': 'O kaynak açılamadı.',
  'Reading the product…': 'Ürün okunuyor…',
  'The page could not be read.': 'Sayfa okunamadı.',
  'Wait for a product to finish, or cancel a queued scan.':
    'Bir ürünün bitmesini bekle ya da sıradaki taramayı iptal et.',
  'site comments': 'site yorumları',
  'One at a time is fine.': 'Tek seferde bir tane yeterli.',
  'Products you scan while browsing will gather here, with their findings and sources.':
    'Gezinirken taradığın ürünler, bulguları ve kaynaklarıyla birlikte burada toplanır.',
  'Gathering useful evidence…': 'İşe yarar kanıt toplanıyor…',
  'Scan products while you browse.': 'Gezinirken ürünleri tara.',
  'Allow Kriko over other apps.': 'Kriko’nun diğer uygulamaların üzerinde görünmesine izin ver.',
  'Approve Android’s screen sharing prompt.': 'Android’in ekran paylaşımı isteğini onayla.',
  'Open the page you want, then tap the K to scan it. Press and hold for more.':
    'İstediğin sayfayı aç, sonra taramak için K’ye dokun. Daha fazlası için basılı tut.',
  'Only the screens you scan are sent, to write your answer. Stop from the K’s menu or the Android notification.':
    'Yalnızca taradığın ekranlar, yanıtının yazılması için gönderilir. K’nin menüsünden ya da Android bildiriminden durdur.',
  'Scan this page': 'Bu sayfayı tara',
  'Scan again': 'Yeniden tara',
  'Results': 'Sonuçlar',
  'Site comments': 'Site yorumları',

  /* ------------------------------------------------ screenshot read -- */
  'Identify the product': 'Ürünü tanımla',
  'Full screenshot being read': 'Tam ekran görüntüsü okunuyor',
  'Recognising the product': 'Ürün tanınıyor',
  'Looking at appearance and text…': 'Görsel okunuyor…',
  'Could not finish reading': 'Okuma tamamlanamadı',
  'Check the details, then ask': 'Ayrıntıları kontrol et, sonra sor',
  'Possible match': 'Olası eşleşme',
  'Appearance and text': 'Görünüm ve metin',
  'Try reading again': 'Okumayı yeniden dene',
  'Possible:': 'Olası:',
  'confidence · visual match': 'güven · görsel eşleşme',
  'Similar models can look alike. These are hints, not a confirmed match.':
    'Benzer modeller birbirine benzeyebilir. Bunlar ipucu; kesin eşleşme değil.',
  'Listing details': 'İlan ayrıntıları',
  'Adjust anything that looks off.': 'Yanlış görünen her şeyi düzelt.',
  'Visible listing text': 'Görünen ilan metni',
  'Your question · optional': 'Soru · isteğe bağlı',
  'The image is sent to Mistral to read it, through Kriko’s server when you use the Kriko service. Kriko keeps the observations above and the thumbnail in your message.':
    'Görüntü, okunması için Mistral’a gönderilir; Kriko hizmetini kullanıyorsan Kriko’nun sunucusu üzerinden. Kriko yalnızca yukarıdaki gözlemleri ve mesajındaki küçük resmi saklar.',

  /* --------------------------------------------- engine errors and copy -- */
  'The Android floating scan bubble is unavailable in this build.':
    'Yüzen tarama balonu bu Android derlemesinde kullanılamıyor.',
  'Screen reading stopped.': 'Ekran okuma durdu.',
  'No screen frame was captured. Keep Kriko in the background until the countdown ends, then try again.':
    'Ekran karesi yakalanamadı. Geri sayım bitene kadar Kriko’yu arka planda tut, sonra yeniden dene.',
  'The captured screen image is incomplete. Try again with the listing fully loaded.':
    'Yakalanan ekran görüntüsü eksik. İlan tam yüklendikten sonra yeniden dene.',
  'The captured screen image could not be read. Try again.':
    'Yakalanan ekran görüntüsü okunamadı. Yeniden dene.',
  'Kriko needs to see the screenshot you choose. Turn on Photos access in Android settings, then try again.':
    'Kriko’nun seçtiğin ekran görüntüsünü görmesi gerekir. Android ayarlarından Fotoğraflar erişimini aç, sonra yeniden dene.',
  'Try another screenshot from Photos.': 'Fotoğraflar’dan başka bir ekran görüntüsü dene.',
  'Try again, or type the product instead.': 'Yeniden dene ya da ürünü elle yaz.',
  'Screen sharing is on': 'Ekran paylaşımı açık',
  'Floating scanner ready · requested scans only':
    'Yüzen tarayıcı hazır · yalnızca istediğin taramalar',
  'Could not stop screen sharing.': 'Ekran paylaşımı durdurulamadı.',

  /* -------------------------------------------------------- landing -- */
  'BUY WITH A CLEARER PICTURE': 'DAHA NET BİR BAKIŞLA AL',
  'Take a closer look.': 'Daha yakından bak.',
  'Scan a listing or ask a question. Kriko checks the details against independent sources.':
    'Bir ilanı tara ya da soru sor. Kriko ayrıntıları bağımsız kaynaklarla karşılaştırır.',
  'Read the page open on your phone': 'Telefonunda açık olan sayfayı oku',
  'Choose a screenshot instead': 'Bunun yerine ekran görüntüsü seç',
  'Recently scanned': 'Son tarananlar',
  'Open the saved scan': 'Kaydedilen taramayı aç',
  'Your recent product scans': 'Son ürün taramaların',
  'Evidence first. Clear about what is missing.': 'Önce kanıt. Eksik olan açıkça söylenir.',

  /* --------------------------------------------- compare and tracking -- */

  'Compare': 'Karşılaştır',
  'Pick two to four products to compare.':
    'Karşılaştırmak için iki ila dört ürün seç.',
  'Nothing chosen yet. Pick below or type a product.':
    'Henüz bir şey seçilmedi. Aşağıdan seç ya da bir ürün yaz.',
  'Type a product': 'Bir ürün yaz',
  'Type a product to compare': 'Karşılaştırmak için bir ürün yaz',
  'Add this product': 'Bu ürünü ekle',
  'Add a product': 'Ürün ekle',
  'From your history': 'Geçmişinden',
  'No products yet. Scan one, or type a name above.':
    'Henüz ürün yok. Birini tara ya da yukarıya bir ad yaz.',
  'What matters to you': 'Senin için ne önemli',
  'Optional: battery, price, noise…': 'İsteğe bağlı: pil, fiyat, gürültü…',
  'What else matters': 'Başka ne önemli',
  'Add access to ask a question.': 'Soru sormak için erişim ekle.',
  'The comparison did not start.': 'Karşılaştırma başlatılamadı. Tekrar dene.',
  'Watched': 'Takiptekiler',
  'Pages this phone watches, and what they cost now.':
    'Bu telefonun takip ettiği sayfalar ve güncel fiyatları.',
  'From your own research': 'Kendi araştırmalarından',
  'Kriko will research 1 new product.': 'Kriko 1 yeni ürünü araştıracak.',
  'Add two to four products, then ask what separates them.':
    'Rafa iki ila dört ürün koy, sonra farklarını sor.',
  'The shelf is empty. Pick a scan, or add something new.':
    'Raf boş. Bir tarama seç ya da yeni bir ürün ekle.',
  'researched': 'araştırıldı',
  'Researched': 'Araştırılanlar',
  'Not yet researched': 'Henüz araştırılmadı',
  'Nothing researched yet. Scan a product or add one below.':
    'Henüz araştırılan yok. Bir ürün tara ya da aşağıdan ekle.',
  'Brand and model, e.g. Sony WH-1000XM5': 'Marka ve model, örn. Sony WH-1000XM5',
  'Paste a product name': 'Bir ürün adı yapıştır',
  'Kriko will research this one from scratch.':
    'Kriko bunu sıfırdan araştıracak.',
  'Add something you’re considering. It joins the shelf marked new.':
    'Düşündüğün bir ürün ekle; rafa “yeni” olarak katılır.',
  'Anything else? e.g. for a small flat, under 300 €': 'Başka bir şey? örn. küçük bir daire için, 300 € altı',
  'Value': 'Fiyat/performans',
  'Build quality': 'Yapı kalitesi',
  'Reliability': 'Güvenilirlik',
  'Battery': 'Pil',
  'Noise': 'Gürültü',
  'Comfort': 'Konfor',
  'Repairability': 'Onarılabilirlik',
  'Price tracker': 'Fiyat takibi',
  'Paste a link and Kriko watches its price.':
    'Bir bağlantı yapıştır, Kriko fiyatı takip etsin.',
  'No price yet': 'Henüz fiyat yok',
  'not checked': 'kontrol edilmedi',
  'Change how often Kriko checks': 'Ne sıklıkla kontrol edileceğini değiştir',
  'Paused': 'Duraklatıldı',
  'Remove?': 'Kaldırılsın mı?',
  'Check every': 'Kontrol sıklığı',
  'Track a price': 'Fiyat takibi ekle',
  'Paste a product link': 'Bir ürün bağlantısı yapıştır',
  'Product link': 'Ürün bağlantısı',
  'Paste a link': 'Bağlantı yapıştır',
  'Product name': 'Ürün adı',
  'Currency': 'Para birimi',
  'That does not look like a shop link yet.': 'Bu henüz bir mağaza bağlantısına benzemiyor.',
  'From your answers': 'Yanıtlarından',
  'Nothing watched yet. Paste a link above; Kriko checks it while the app is open.':
    'Henüz takip edilen yok. Yukarıya bir bağlantı yapıştır; Kriko uygulama açıkken kontrol eder.',
  'Checks run while Kriko is open. Due checks happen when you come back.':
    'Kontroller Kriko açıkken çalışır. Zamanı gelenler döndüğünde kontrol edilir.',
  'Track price': 'Fiyatı takip et',
  'Paste a link, or type a product name': 'Bağlantı yapıştır ya da bir ürün adı yaz',
  'Product link or name': 'Ürün bağlantısı veya adı',
  'All shops': 'Tüm mağazalar',
  'Watched across every shop the search finds.': 'Arama hangi mağazalara ulaşırsa orada takip edilir.',
  'Add a product name or link, a currency and an interval.':
    'Ürün adı ya da bağlantı, para birimi ve kontrol aralığı ekle.',
  'Part of this answer couldn’t be shown.': 'Yanıtın bir bölümü gösterilemedi.',
  'The rest of the chat is fine.': 'Sohbetin geri kalanı yerinde.',
  'Something went wrong.': 'Bir sorun oldu.',
  'Nothing was lost. Your chats and scans are still here.':
    'Hiçbir şey kaybolmadı. Sohbetlerin ve taramaların hâlâ burada.',
  'Back to the chat': 'Sohbete dön',
  'Summon it from anywhere': 'Her yerden çağır',
  'Make Kriko your phone assistant to scan from the power button. Or add the Kriko tile to Quick Settings instead.':
    'Kriko’yu telefon asistanı yapıp güç düğmesinden tarayabilirsin. Ya da Hızlı Ayarlar’a Kriko düğmesini ekle.',
  'or': 'veya',
  'Quick Settings': 'Hızlı Ayarlar',
  'Quick Settings tile': 'Hızlı Ayarlar düğmesi',
  'A Kriko scan button in the shade, beside Wi-Fi and Bluetooth. Swipe down twice, tap the pencil, then drag “Kriko scan” into the tiles. It works even when another app is your assistant.':
    'Bildirim panelinde, Wi-Fi ve Bluetooth’un yanında bir Kriko tarama düğmesi. Paneli iki kez aşağı çek, kaleme dokun, sonra “Kriko scan”ı düğmelere sürükle. Başka bir uygulama asistanın olsa bile çalışır.',
  'Add the Kriko scan tile': 'Kriko tarama düğmesini ekle',
  'Another assistant may already hold the power button. Choose Kriko here, or use the Quick Settings tile below instead.':
    'Güç düğmesini başka bir asistan kullanıyor olabilir. Buradan Kriko’yu seç ya da aşağıdaki Hızlı Ayarlar düğmesini kullan.',
  'Notify me when the price drops': 'Fiyat düşünce bana haber ver',
  'Price alerts need the Kriko service or a Linkup key. Otherwise checks run while the app is open.':
    'Fiyat uyarıları için Kriko hizmeti ya da bir Linkup anahtarı gerekir. Yoksa kontroller uygulama açıkken yapılır.',
  'Allow notifications for Kriko in phone settings to hear about price drops.': 'Fiyat düşüşlerini duymak için telefon ayarlarından Kriko’ya bildirim izni ver.',
  'Background checks aren’t available here. Checks run while Kriko is open.': 'Bu telefonda arka plan kontrolü yok. Kontroller Kriko açıkken yapılır.',
  'Could not change price alerts.': 'Fiyat uyarıları değiştirilemedi.',
  'Could not check this price.': 'Bu fiyat kontrol edilemedi.',
  'Couldn’t update tracking. Try again.': 'Takip güncellenemedi. Tekrar dene.',
  'No unambiguous explicit price found in the product page content.': 'Ürün sayfasında açık ve net bir fiyat bulunamadı.',
  'Check failed. The last valid observation was kept.': 'Kontrol başarısız oldu. Son geçerli fiyat korundu.',
  'Out of stock right now. The last price was kept.': 'Şu an stokta yok. Son fiyat korundu.',
  'Price drops': 'Fiyat düşüşleri',
  'Tells you when a price you watch falls.': 'Takip ettiğin bir fiyat düştüğünde haber verir.',
  'Track this price': 'Bu fiyatı takip et',
  'Adding…': 'Ekleniyor…',
  'Stop tracking': 'Takibi bırak',
  'Tap again to stop tracking': 'Takibi bırakmak için tekrar dokun',
  'Pause checking': 'Kontrolü duraklat',
  'Resume checking': 'Kontrolü sürdür',
  'Thinking': 'Düşünüyor',
  'Searching': 'Arıyor',
  'Writing': 'Yazıyor',
  'Working out what to look for…': 'Neye bakılacağı belirleniyor…',

  /* -------------------------------------------------------- welcome -- */
  'A more informed purchase': 'Daha bilinçli bir alışveriş',
  'Look beyond the listing.': 'İlanın ötesine bak.',
  'Kriko checks the details against independent sources and tells you what it found.':
    'Kriko ayrıntıları bağımsız kaynaklarla karşılaştırır ve bulduklarını anlatır.',
  'Choose how to connect': 'Nasıl bağlanacağını seç',
  'No Kriko account is needed.': 'Kriko hesabı gerekmez.',
  'Use the shared access': 'Paylaşılan erişimi kullan',
  'Enter the code and password from the person who shared this build. They arrive separately.':
    'Bu derlemeyi paylaşan kişiden gelen kodu ve parolayı gir. Ayrı ayrı gelirler.',
  'Enter access code': 'Erişim kodunu gir',
  'I have my own provider keys': 'Kendi sağlayıcı anahtarlarım var',
  'Set up keys': 'Anahtarları ayarla',
  'Your question and the product details go to the research providers. Kriko keeps your chats on this phone.':
    'Sorduğun soru ve ürün ayrıntıları araştırma sağlayıcılarına gider. Kriko sohbetlerini bu telefonda tutar.',

  /* ------------------------------------------- vision errors and notes -- */
  'This image format is not supported. Use a JPEG, PNG, GIF, or WebP screenshot.':
    'Bu görsel biçimi desteklenmiyor. JPEG, PNG, GIF veya WebP bir ekran görüntüsü kullan.',
  'The screenshot data is incomplete. Choose the image again.':
    'Ekran görüntüsü eksik geldi. Görseli yeniden seç.',
  'This screenshot is too large to read. Choose a smaller screenshot or crop it first.':
    'Bu ekran görüntüsü okunamayacak kadar büyük. Daha küçük bir görsel seç ya da önce kırp.',
  'The image reader ran out of room before it could answer. Check the screenshot or enter the product details by hand.':
    'Görsel okuyucunun yanıtı tamamlamaya yeri kalmadı. Ekran görüntüsünü kontrol et ya da ürün ayrıntılarını elle gir.',
  'The image reader returned no text. Check the screenshot or enter the product details by hand.':
    'Görsel okuyucu metin döndürmedi. Ekran görüntüsünü kontrol et ya da ürün ayrıntılarını elle gir.',
  'The image reader was cut off before it returned usable product details. Check the screenshot or enter the product details by hand.':
    'Görsel okuyucu kullanılabilir ürün ayrıntıları vermeden kesildi. Ekran görüntüsünü kontrol et ya da ürün ayrıntılarını elle gir.',
  'The image reader could not identify a product or useful visual features. Check the screenshot or enter the product details by hand.':
    'Görsel okuyucu bir ürünü ya da işe yarar görsel özelliği tanıyamadı. Ekran görüntüsünü kontrol et ya da ürün ayrıntılarını elle gir.',
  'the image reader ran out of room before it could answer':
    'görsel okuyucunun yanıtı tamamlamaya yeri kalmadı',
  'the image reader was cut off before it returned usable product details':
    'görsel okuyucu kullanılabilir ürün ayrıntıları vermeden kesildi',
  'The image reader replied in prose, so these details are observations, not a confirmed identity.':
    'Görsel okuyucu düz metinle yanıt verdi; bu ayrıntılar gözlemdir, doğrulanmış bir kimlik değildir.',

  /* ------------------------------------------------- the scanned picture -- */
  'Scanned page': 'Taranan sayfa',
  'Open the scanned picture': 'Taranan görseli aç',
  'Close the picture': 'Görseli kapat',
  'Checking this page': 'Bu sayfa kontrol ediliyor',

  /* ------------------------------------------------ saved products -- */
  Saved: 'Kaydedilenler',
  saved: 'kaydedilenler',
  'Save this product': 'Bu ürünü kaydet',
  'Remove from saved': 'Kaydedilenlerden çıkar',
  'No saved products yet': 'Henüz kayıtlı ürün yok',
  'Tap the pin on a scanned product to keep it here.': 'Burada tutmak için taranan bir ürünün raptiyesine dokun.',
  'Remind me when it’s on sale': 'İndirime girince haber ver',
  'Add a product link to get price reminders.': 'Fiyat hatırlatması için ürün bağlantısı ekle.',
  'Checked every day while the price tracker is open': 'Fiyat takibi açıkken her gün kontrol edilir',
  'Could not save that change. Try again.': 'Değişiklik kaydedilemedi. Yeniden dene.',

  /* ------------------------------------- the floating K and the assistant -- */
  'Screen capture paused': 'Ekran yakalama duraklatıldı',
  'Screen capture stopped. Tap Scan to start again.': 'Ekran yakalama durdu. Yeniden başlatmak için Tara’ya dokun.',
  'Open Kriko and start the scanner again.': 'Kriko’yu açıp tarayıcıyı yeniden başlat.',
  'Opening Kriko…': 'Kriko açılıyor…',
  'Scanning this screen': 'Bu ekran taranıyor',
  'Kriko couldn’t see your screen. Turn on “Use screenshot” in assistant settings.':
    'Kriko ekranını göremedi. Asistan ayarlarında “Ekran görüntüsünü kullan” seçeneğini aç.',
  'Floating scanner': 'Yüzen tarayıcı',
  Transparency: 'Saydamlık',
  'How see-through the floating K and its glass panels are. Faint shows the most of your page; Solid shows none.':
    'Yüzen K ve cam panellerinin ne kadar saydam olacağı. Silik, sayfanı en çok gösterir; Tam hiç göstermez.',
  'Answer over your page': 'Yanıt sayfanın üstünde',
  'The answer opens over the page you scanned, so you never leave it.':
    'Yanıt taradığın sayfanın üstünde açılır, o sayfadan hiç çıkmazsın.',
  'Allow Kriko over other apps and the answer opens over the page you scanned, instead of taking you into Kriko.':
    'Kriko’nun diğer uygulamaların üzerinde görünmesine izin ver; yanıt seni Kriko’ya götürmek yerine taradığın sayfanın üstünde açılır.',
  'Allow Kriko over other apps and the answer opens over the page instead of taking you into Kriko.':
    'Kriko’nun diğer uygulamaların üzerinde görünmesine izin ver; yanıt seni Kriko’ya götürmek yerine sayfanın üstünde açılır.',
  Allowed: 'İzinli',
  Off: 'Kapalı',
  'Over-other-apps settings': 'Üstte gösterme ayarları',
  'Allow over other apps': 'Diğer uygulamaların üzerinde göster',
  Faint: 'Silik',
  Soft: 'Yumuşak',
  Strong: 'Güçlü',
  Solid: 'Tam',
  'Phone assistant': 'Telefon asistanı',
  'Kriko is your phone’s assistant. Hold the power or home button to scan the screen at once.':
    'Kriko telefonunun asistanı. Ekranı hemen taramak için güç veya ana ekran düğmesini basılı tut.',
  'Make Kriko your phone’s assistant, then hold the power or home button to scan the screen at once.':
    'Kriko’yu telefonunun asistanı yap, sonra ekranı hemen taramak için güç veya ana ekran düğmesini basılı tut.',
  'Reading your screen': 'Ekranın okunuyor',
  'Finding the product': 'Ürün bulunuyor',
  'Checking what is known': 'Bilinenler kontrol ediliyor',
  'Swipe down to cancel': 'İptal etmek için aşağı kaydır',
  'Kriko couldn’t finish': 'Kriko bitiremedi',
  'Kriko is checking the page you were on. The answer opens in a new chat.':
    'Kriko bulunduğun sayfayı kontrol ediyor. Yanıt yeni bir sohbette açılır.',
  'Back to chat': 'Sohbete dön',
  'Scan with a long press': 'Uzun basarak tara',
  'Set as assistant': 'Asistan olarak ayarla',
  'Assistant settings': 'Asistan ayarları',
  'Active': 'Etkin',
  'Not set': 'Ayarlanmadı',
  'In the list, choose Kriko under Digital assistant app, and keep “Use screenshot” on.':
    'Listede Dijital asistan uygulaması altında Kriko’yu seç ve “Ekran görüntüsünü kullan” seçeneğini açık tut.',
  'Kriko could not read the screenshot your phone sent. Try again.':
    'Kriko telefonunun gönderdiği ekran görüntüsünü okuyamadı. Yeniden dene.',
  'No screenshot arrived. Turn on “Use screenshot” in assistant settings.':
    'Ekran görüntüsü gelmedi. Asistan ayarlarında “Ekran görüntüsünü kullan” seçeneğini aç.',

  /* The in-app update. */
  'Updates': 'Güncellemeler',
  'Looking for a newer version…': 'Daha yeni bir sürüm aranıyor…',
  'Downloading. Keep Kriko open.': 'İndiriliyor. Kriko’yu açık tut.',
  'Android asks once. Turn on “Allow from this source”, then come back here.':
    'Android bunu bir kez sorar. “Bu kaynaktan izin ver” seçeneğini aç, sonra buraya dön.',
  'Confirm on the screen Android shows. Kriko restarts when it is done.':
    'Android’in gösterdiği ekranda onayla. Bitince Kriko yeniden açılır.',
  'Handing it to Android…': 'Android’e veriliyor…',
  'You have the newest version.': 'En yeni sürümdesin.',
  'Updates come from Kriko’s releases on GitHub. Nothing installs without your press.':
    'Güncellemeler Kriko’nun GitHub sürümlerinden gelir. Sen basmadan hiçbir şey kurulmaz.',
  'Update now': 'Şimdi güncelle',
  'Open the setting': 'Ayarı aç',
  'Check again': 'Yeniden kontrol et',
  'Check for updates': 'Güncellemeleri kontrol et',
  'Not now': 'Şimdi değil',
  'Update': 'Güncelle',
  'Tap to open the update.': 'Güncellemeyi açmak için dokun.',
  'Could not reach GitHub. Check your connection and try again.':
    'GitHub’a ulaşılamadı. Bağlantını kontrol edip yeniden dene.',
  'GitHub is limiting requests for now. Try again in a few minutes.':
    'GitHub şimdilik istekleri sınırlıyor. Birkaç dakika sonra yeniden dene.',
  'GitHub sent something Kriko couldn’t read.': 'GitHub, Kriko’nun okuyamadığı bir yanıt gönderdi.',
  'The download was damaged, so Kriko removed it. Try again.': 'İndirilen dosya bozuktu, Kriko sildi. Tekrar dene.',
  'The download stopped early. Try again.': 'İndirme erken durdu. Yeniden dene.',
  'There is not enough room on this phone for the update.':
    'Güncelleme için bu telefonda yeterli yer yok.',
  'Android won’t install it: this build uses a different signing key.':
    'Android kurmuyor: bu sürüm farklı bir imza anahtarı kullanıyor.',
  'Android blocked the install. Allow Kriko to install apps, then try again.':
    'Android kurulumu engelledi. Kriko’nun uygulama kurmasına izin ver, sonra yeniden dene.',
  'That download is older than the version on this phone.':
    'İndirilen dosya bu telefondaki sürümden eski.',
  'That download is not a Kriko update.': 'İndirilen dosya bir Kriko güncellemesi değil.',
  'The download is gone. Try again.': 'İndirilen dosya kayboldu. Yeniden dene.',
  'The update did not install. Try again.': 'Güncelleme kurulamadı. Yeniden dene.',
  /* ------------------------------------------------------- barcode -- */
  'Camera access': 'Kamera erişimi',
  'Kriko reads barcodes on this phone. Nothing is sent until you look one up.': 'Kriko barkodları bu telefonda okur. Ürünü ara demeden hiçbir şey gönderilmez.',
  'Camera access is off for Kriko. Turn it on in Settings to scan a barcode.': 'Kriko için kamera erişimi kapalı. Barkod okumak için Ayarlar’dan aç.',
  'Open settings': 'Ayarları aç',
  'Allow camera': 'Kameraya izin ver',
  'Barcode': 'Barkod',
  'QR code': 'QR kod',
  'Camera view': 'Kamera görüntüsü',
  'The camera could not start. Close other camera apps and come back.': 'Kamera açılamadı. Diğer kamera uygulamalarını kapatıp geri gel.',
  'Point at the barcode on the box': 'Kutudaki barkoda doğrult',
  'Look it up': 'Ürünü ara',
  'Price on the shelf, optional': 'Raftaki fiyat, isteğe bağlı',
  'e.g. 189,90 TL': 'örn. 189,90 TL',
  'This code looks misread. Scan it again.': 'Kod yanlış okunmuş görünüyor. Yeniden tara.',
  'Kriko won’t open the link in this QR code.': 'Kriko bu QR koddaki bağlantıyı açmaz.',
  'This QR code holds text, not a link.': 'Bu QR kod bağlantı değil, metin içeriyor.',
  /* ------------------------------------------------------ good deal? -- */
  'Good deal?': 'İyi fiyat mı?',
  'Scan a barcode': 'Barkod tara',
  'Automatic': 'Otomatik',
  'Prices and budgets use this currency. Automatic follows your phone’s region.': 'Fiyatlar ve bütçe bu para birimini kullanır. Otomatik, telefonunun bölgesini izler.',
  'Sharing as a picture is not available on the web.': 'Görsel olarak paylaşma web sürümünde kullanılamıyor.',
  'deal check': 'fiyat kontrolü',
  'Paste a product link. Kriko checks it against other shops and says if it’s worth buying.':
    'Bir ürün bağlantısı yapıştır. Kriko diğer mağazalarla karşılaştırır ve almaya değer mi söyler.',
  'Price you see': 'Gördüğün fiyat',
  'Optional, e.g. 1.299,00': 'İsteğe bağlı, örn. 1.299,00',
  'Check this deal': 'Bu fiyatı kontrol et',
  'Checking…': 'Kontrol ediliyor…',
  'The answer opens in a chat. Prices change, so check the shop again before you pay.':
    'Yanıt bir sohbette açılır. Fiyatlar değişir; ödemeden önce mağazayı yeniden kontrol et.',
  'That’s not a shop link. Paste the full product page address.':
    'Bu bir mağaza bağlantısı değil. Ürün sayfasının tam adresini yapıştır.',
  /* ------------------------------------------------ budget + used listings -- */
  'Budget': 'Bütçe',
  'Options within this amount rank first. Anything above it is flagged, with its price against your budget.':
    'Bu tutarın içindeki seçenekler önce gelir. Üstündekiler işaretlenir ve fiyatları bütçene göre gösterilir.',
  'Amount': 'Tutar',
  'For example 1500': 'Örneğin 1500',
  'Enter a whole amount, such as 1500.': 'Tam sayı bir tutar gir, örneğin 1500.',
  'Save budget': 'Bütçeyi kaydet',
  'Clear budget': 'Bütçeyi temizle',
  'No limit': 'Sınır yok',
  'Include used & refurbished': 'İkinci el ve yenilenmiş dahil',
  // Settings tabs
  'Account': 'Hesap',
  'Privacy': 'Gizlilik',
  'App': 'Uygulama',
  'Settings tabs': 'Ayar sekmeleri',
  // Chat names
  Rename: 'Yeniden adlandır',
  'Rename chat': 'Sohbeti yeniden adlandır',
  'Chat name': 'Sohbet adı',
  Save: 'Kaydet',
  'Hold to rename or delete this chat': 'Yeniden adlandırmak veya silmek için basılı tut',
  // Price cards
  'Sold out': 'Tükendi',
  'Shows the price history and actions': 'Fiyat geçmişini ve işlemleri gösterir',
  'Change since the first check': 'İlk kontrolden beri değişim',
  'Sold out right now. Keeping the last price.': 'Şu an stokta yok. Son fiyat korunuyor.',
  'The page did not show a clear price.': 'Sayfa net bir fiyat göstermedi.',
  'No shop in reach showed a price.': 'Ulaşılan mağazaların hiçbiri fiyat göstermedi.',
  'The last check didn’t finish. Keeping the last price.': 'Son kontrol tamamlanmadı. Son fiyat korunuyor.',
  // Welcome tour
  'Make Kriko your assistant': 'Kriko’yu asistanın yap',
  'Hold the power button on any screen and Kriko reads the page in front of you.':
    'Herhangi bir ekranda güç düğmesini basılı tut; Kriko önündeki sayfayı okur.',
  'Kriko is your phone’s assistant.': 'Kriko telefonunun asistanı.',
  'Android asks which app the power button opens. Choose Kriko once.':
    'Android, güç düğmesinin hangi uygulamayı açacağını sorar. Kriko’yu bir kez seç.',
  'Set Kriko as assistant': 'Kriko’yu asistan olarak ayarla',
  'Answer over other apps': 'Diğer uygulamaların üzerinde yanıtla',
  'The answer opens over the page you scanned.': 'Yanıt, taradığın sayfanın üzerinde açılır.',
  'Turn on the floating K': 'Yüzen K’yi aç',
  'Floating K is on': 'Yüzen K açık',
  'Open any app to scan with it.': 'Onunla taramak için herhangi bir uygulamayı aç.',
  'You can set this later in Settings.': 'Bunu sonra Ayarlar’dan yapabilirsin.',
  'You can change these later.': 'Bunları sonra değiştirebilirsin.',
  'The phone assistant needs the Android build.': 'Telefon asistanı için Android derlemesi gerekir.',
  'The floating K is unavailable right now. Make Kriko your assistant, or share a screenshot to Kriko.':
    'Yüzen K şu anda kullanılamıyor. Kriko’yu asistanın yap ya da Kriko’ya bir ekran görüntüsü paylaş.',
  'The floating K is unavailable right now. Share a screenshot to Kriko instead.':
    'Yüzen K şu anda kullanılamıyor. Bunun yerine Kriko’ya bir ekran görüntüsü paylaş.',
  'Language and prices': 'Dil ve fiyatlar',
  'Kriko states prices and budgets in the currency your shops use.':
    'Kriko fiyatları ve bütçeleri mağazalarının kullandığı para biriminde yazar.',
  'Your phone’s region': 'Telefonunun bölgesi',
  'Example price': 'Örnek fiyat',
  'Sharing, both off': 'Paylaşım, ikisi de kapalı',
  'Two separate choices. Turn on only what you are comfortable with.':
    'İki ayrı seçim. Yalnızca kendini rahat hissettiğini aç.',
  'Off by default. Shares the product name you looked up and whether Kriko knew it, never the link or who you are.':
    'Varsayılan olarak kapalı. Baktığın ürünün adını ve Kriko’nun onu tanıyıp tanımadığını paylaşır; bağlantıyı ya da kim olduğunu asla paylaşmaz.',
  'You can change both later in Settings.': 'İkisini de sonra Ayarlar’dan değiştirebilirsin.',
  // Settings list
  'Usage': 'Kullanım',
  'Notifications & price tracking': 'Bildirimler ve fiyat takibi',
  Preferences: 'Tercihler',
  'Data and privacy': 'Veri ve gizlilik',
  'Privacy & sharing': 'Gizlilik ve paylaşım',
  'Saved data': 'Kayıtlı veriler',
  'Update available': 'Güncelleme var',
  'Opens a choice': 'Bir seçim açar',
  'This month': 'Bu ay',
  Shopping: 'Alışveriş',
  Include: 'Dahil edilenler',
  Region: 'Bölge',
  Display: 'Ekran',
  'Motion & touch': 'Hareket ve dokunuş',
  Feel: 'Hareket ve dokunuş',
  'Floating K': 'Yüzen K',
  'The Android build checks GitHub for updates.': 'Android sürümü güncellemeleri GitHub’dan kontrol eder.',
  // Retailer finder
  Location: 'Konum',
  'Use my location': 'Konumumu kullan',
  'Finds shops near you. Only while Kriko is open.': 'Yakınındaki mağazaları bulur. Yalnızca Kriko açıkken.',
  'Asked once and remembered. Never in the background.': 'Bir kez sorulur ve hatırlanır. Arka planda asla.',
  'Open the map in Google Maps': 'Haritayı Google Maps’te aç',
  /* --------------------------------------------------- shops near you -- */
  'Find a shop': 'Mağaza bul',
  'Find a shop near you': 'Yakınında bir mağaza bul',
  'Find it nearby': 'Yakınımda bul',
  'Find it in a shop near you': 'Yakınındaki bir mağazada bul',
  'Ask where to buy something and Kriko maps the shops, their records and what they charge.':
    'Nereden alacağını sor; Kriko mağazaları, kayıtlarını ve fiyatlarını haritada gösterir.',
  Shops: 'Mağazalar',
  'Shops near you, with prices and records': 'Yakınındaki mağazalar, fiyatlar ve kayıtlar',
  'Where can I buy  near me?': 'Yakınımda nereden alabilirim?',
  'Use your location?': 'Konumunu kullanalım mı?',
  'For shops near you. Kriko only uses it for this search.':
    'Yakınındaki mağazalar için. Kriko bunu yalnızca bu aramada kullanır.',
  'Not this time': 'Şimdi değil',
  Continue: 'Devam',
  'Open the map': 'Haritayı aç',
  'Close the map': 'Haritayı kapat',
  'Places near you': 'Yakınındaki yerler',
  Estimate: 'Tahmini',
  'Show on the map': 'Haritada göster',
  Authorised: 'Yetkili',
  Closed: 'Kapalı',
  'Published price': 'İlan edilen fiyat',
  'Google Maps': 'Google Haritalar',
  'Yandex Maps': 'Yandex Haritalar',
  'Apple Maps': 'Apple Haritalar',
  Google: 'Google',
  Yandex: 'Yandex',
  Apple: 'Apple',
  'Open in Google Maps': 'Google Haritalar’da aç',
  'Open in Yandex Maps': 'Yandex Haritalar’da aç',
  'Open in Apple Maps': 'Apple Haritalar’da aç',
  Trusted: 'Güvenilir',
  Source: 'Kaynak',
  Mixed: 'Karışık',
  Warning: 'Uyarı',
  Unknown: 'Bilinmiyor',
  Details: 'Ayrıntılar',
  'Map rating': 'Harita puanı',
  'Checked from dealer lists, review sites and regulator notices.':
    'Yetkili bayi listeleri, yorum siteleri ve düzenleyici bildirimlerinden kontrol edildi.',
  'Typical price': 'Tipik fiyat',
  'Price range': 'Fiyat aralığı',
  typical: 'tipik',
  Call: 'Ara',
  Directions: 'Yol tarifi',
  Website: 'Web sitesi',
  'Looking up places': 'Yerler aranıyor',
};

/** Turkish short time units for "4h", "2d", "1w" as the price tracker writes them. */
const TIME_UNIT: Record<string, string> = { m: ' dk', h: ' sa', d: ' gün', w: ' hafta' };
const span = (value: string) => value.replace(/^(\d+)([mhdw])$/, (_, n: string, unit: string) => `${n}${TIME_UNIT[unit] ?? unit}`);

type Replacement = string | ((match: string, ...groups: string[]) => string);
/**
 * The runs a dictionary cannot hold because a value moves inside them. Each
 * pattern is anchored, so it can only rewrite a whole run, never a fragment of
 * a sentence that happens to contain one of these words.
 */
const patterns: readonly (readonly [RegExp, Replacement])[] = [
  /* The engine's own shop rows run first: "Finding shops near X" is not "X near Y". */
  [/^Looking up places in (.+)$/, '$1 çevresindeki yerler aranıyor'],
  [/^Found (\d+) places? in (.+)$/, '$2 çevresinde $1 yer bulundu'],
  [/^No places found in (.+)$/, '$1 çevresinde yer bulunamadı'],
  [/^Call (.+)$/, '$1 numarasını ara'],
  [/^Directions to (.+)$/, '$1 için yol tarifi'],
  [/^Open the website of (.+)$/, '$1 web sitesini aç'],
  [/^Finding shops near (.+)$/, '$1 yakınında mağaza aranıyor'],
  [/^Found (\d+) shops? near (.+)$/, '$2 yakınında $1 mağaza bulundu'],
  [/^No shops found near (.+)$/, '$1 yakınında mağaza bulunamadı'],
  [/^Checking 1 shop’s record$/, '1 mağazanın kaydı kontrol ediliyor'],
  [/^Checking (\d+) shops’ records$/, '$1 mağazanın kaydı kontrol ediliyor'],
  [/^Looking up online prices: (.+)$/, '$1 için çevrimiçi fiyatlara bakılıyor'],
  [/^(.+) near (.+)$/, '$2 yakınındaki $1'],
  [/^Where can I buy (.+) near me\?$/, '$1 yakınımda nereden alabilirim?'],
  [/^(\d+) places?$/, '$1 yer'],
  [/^Estimate from (\d+) online listings$/, '$1 çevrimiçi ilandan tahmin'],
  [/^(\d+) complaints · (\d+) resolved$/, '$1 şikayet · $2 çözüldü'],
  [/^(\d+) complaints$/, '$1 şikayet'],
  [/^See it in (.+) Maps$/, '$1 Haritalar’da gör'],

  // The live log's summary counts the turn's work in one line ("3 searches, 5
  // pages read and thought 2 times"). First, before the bare count patterns,
  // which would otherwise take "3 searches" out of the longer sentence. The
  // nouns are optional plurals, so "1 page read" reads as well as "5 pages".
  [/^(\d+) search(?:es)? and (\d+) page(?:s)? read$/, '$1 arama yaptı, $2 sayfa okudu'],
  [/^(\d+) search(?:es)? and thought (\d+) time(?:s)?$/, '$1 arama yaptı, $2 kez düşündü'],
  [/^(\d+) search(?:es)? and compared (\d+) product(?:s)?$/, '$1 arama yaptı, $2 ürün karşılaştırdı'],
  [/^(\d+) search(?:es)?, (\d+) page(?:s)? read and thought (\d+) time(?:s)?$/, '$1 arama yaptı, $2 sayfa okudu, $3 kez düşündü'],
  [/^(\d+) search(?:es)?, (\d+) page(?:s)? read and compared (\d+) product(?:s)?$/, '$1 arama yaptı, $2 sayfa okudu, $3 ürün karşılaştırdı'],
  [/^(\d+) search(?:es)?, (\d+) page(?:s)? read, thought (\d+) time(?:s)? and compared (\d+) product(?:s)?$/, '$1 arama yaptı, $2 sayfa okudu, $3 kez düşündü, $4 ürün karşılaştırdı'],
  [/^(\d+) search(?:es)?, (\d+) page(?:s)? read and thought (\d+) time(?:s)?$/, '$1 arama yaptı, $2 sayfa okudu, $3 kez düşündü'],
  [/^1 search$/, '1 arama'],
  [/^(\d+) search(?:es)?, thought (\d+) time(?:s)? and compared (\d+) product(?:s)?$/, '$1 arama yaptı, $2 kez düşündü, $3 ürün karşılaştırdı'],
  [/^(\d+) page(?:s)? read, thought (\d+) time(?:s)? and compared (\d+) product(?:s)?$/, '$1 sayfa okudu, $2 kez düşündü, $3 ürün karşılaştırdı'],
  [/^(\d+) page(?:s)? read and thought (\d+) time(?:s)?$/, '$1 sayfa okudu, $2 kez düşündü'],
  [/^(\d+) page(?:s)? read and compared (\d+) product(?:s)?$/, '$1 sayfa okudu, $2 ürün karşılaştırdı'],
  [/^thought (\d+) time(?:s)? and compared (\d+) product(?:s)?$/, '$1 kez düşündü, $2 ürün karşılaştırdı'],
  [/^thought (\d+) time(?:s)?$/, '$1 kez düşündü'],
  /* The engine's own step details, drawn beside the verb in the live log. */
  [/^Read (.+) · (\d+) characters$/, '$1 okundu · $2 karakter'],
  [/^Reading the exact product page supplied for (.+)$/, '$1 için verilen ürün sayfası okunuyor'],
  [/^Could not read the supplied product page: (.+)$/, 'Verilen ürün sayfası okunamadı: $1'],
  [/^Could not read (.+): (.+)$/, '$1 okunamadı: $2'],
  [/^Search failed: (.+)$/, 'Arama başarısız: $1'],
  [/^The model is busy; retrying in (\d+)s$/, 'Model meşgul; $1 sn sonra yeniden denenecek'],
  [/^Thinking: (.+)$/, '$1'],
  [/^Ready to open (.+)$/, '$1 açılmaya hazır'],
  [/^There is no screen called (.+)$/, '$1 diye bir ekran yok'],
  [/^Unsupported tool: (.+)$/, 'Desteklenmeyen araç: $1'],
  [/^Comparing (\d+) products?$/, '$1 ürün karşılaştırılıyor'],
  [/^Left out "(.+)": an article or a list, not one product\.$/, '“$1” dışarıda bırakıldı: makale veya liste, tek ürün değil.'],
  [/^Left out (.+): it is outside the reader's market \((.+)\)\.$/, '$1 dışarıda bırakıldı: okuyucunun pazarı ($2) dışında.'],
  [/^Left out (.+): (.+)$/, '$1 dışarıda bırakıldı: $2'],
  [/^(\d+) high-severity claims? rest on weak or single sources; marked as reported, not confirmed\.$/, '$1 yüksek riskli iddia zayıf veya tek kaynağa dayanıyor; “bildirildi, doğrulanmadı” olarak işaretlendi.'],
  [/^Open product listing: (.+)$/, 'Ürün ilanını aç: $1'],
  [/^Pick (\d+) more$/, '$1 tane daha seç'],
  [/^Add (\d+) more to compare$/, 'Karşılaştırmak için $1 tane daha ekle'],
  [/^Compare (\d+) products$/, '$1 ürünü karşılaştır'],
  [/^(\d+) new products will be researched from scratch\.$/, '$1 yeni ürün sıfırdan araştırılacak.'],
  [/^(\d+) products$/, '$1 ürün'],
  [/^(\d+) new · researched from scratch$/, '$1 yeni · sıfırdan araştırılacak'],
  [/^Researched · (\d+)$/, 'Araştırılanlar · $1'],
  [/^Track the price of (.+)$/, '$1 fiyatını takip et'],
  [/^Track (.+)$/, 'Takip et: $1'],
  [/^Open (.+)$/, '$1 sayfasını aç'],
  [/^Watching (\d+)$/, 'Takip edilenler · $1'],
  [/^seen (\d+[mhd]) ago$/, (_, at) => `${span(at)} önce görüldü`],
  [/^Every (\d+[hdw]) · next in (\d+[mhd])$/, (_, every, next) => `${span(every)} arayla · sıradaki ${span(next)} sonra`],
  [/^Every (\d+[hdw]) · next (\d+[mhd]) ago$/, (_, every, late) => `${span(every)} arayla · ${span(late)} gecikti`],
  [/^Every (\d+[hdw]) · due now$/, (_, every) => `${span(every)} arayla · kontrol zamanı geldi`],
  [/^Lowest in 90 days: (.+)$/, 'Son 90 günün en düşüğü: $1'],
  [/^(.+) dropped (\d+)% to (.+)$/, '$1 fiyatı %$2 düşerek $3 oldu'],
  [/^Price rose: (.+) → (.+)$/, 'Fiyat yükseldi: $1 → $2'],
  [/^Was (.+)$/, 'Önceki fiyat: $1'],
  [/^Check merchant for (.+)$/, '$1 için satıcıyı araştır'],
  [/^Tokens · (\d+) input · (\d+) output · (\d+) total$/, 'Token · $1 girdi · $2 çıktı · $3 toplam'],
  [/^Version (.+) · Friends test$/, 'Sürüm $1 · Arkadaş testi'],
  [
    /^Kriko for mobile · (.+) · DeepSeek, Linkup and Mistral are third-party services\.$/,
    'Mobil için Kriko · $1 · DeepSeek, Linkup ve Mistral üçüncü taraf hizmetlerdir.',
  ],
  [/^Open scan result for (.+)$/, '$1 için tarama sonucunu aç'],
  [/^Open (.+)$/, '$1 sayfasını aç'],
  [/^Kriko (\d+\.\d+\.\d+) is ready$/, 'Kriko $1 hazır'],
  [/^Kriko (\d+\.\d+\.\d+)$/, 'Kriko $1'],
  [/^Open the update to (\d+\.\d+\.\d+)$/, '$1 güncellemesini aç'],
  [/^(\d+(?:\.\d)?) MB · from GitHub, checked on this phone$/, '$1 MB · GitHub’dan, bu telefonda doğrulanır'],
  [/^(.+) · site comments$/, '$1 · site yorumları'],
  [/^(\d+) products? in progress$/, '$1 ürün işleniyor'],
  [/^(\d+) products? (?:is|are) moving$/, '$1 ürün işleniyor'],
  [/^Reviews · (.+)$/, 'Yorumlar · $1'],
  [/^Source (\d+): (.+)$/, 'Kaynak $1: $2'],
  [/^Show (\d+) more pages Kriko read$/, 'Kriko’nun okuduğu $1 sayfa daha'],
  /* "2 min ago", "3 days ago" — the history timestamps. */
  [/^just now$/, 'az önce'],
  [/^(\d+) min ago$/, '$1 dk önce'],
  [/^(\d+) h ago$/, '$1 sa önce'],
  [/^yesterday$/, 'dün'],
  [/^(\d+) days ago$/, '$1 gün önce'],

  /* Counts. Turkish takes the bare noun after a number. */
  [/^(\d+) questions?$/, '$1 soru'],
  [/^(\d+) conversations?$/, '$1 sohbet'],
  [
    /^(\d+) conversation\(s\), scan results, and their sources are removed from this phone\.$/,
    '$1 sohbet, tarama sonucu ve bunların kaynakları bu telefondan kaldırılır.',
  ],
  [/^(\d+) chats?$/, '$1 sohbet'],
  [/^(\d+) messages$/, '$1 mesaj'],
  [/^(\d+) steps?$/, '$1 adım'],
  [/^(\d+) searches?$/, '$1 arama'],
  [/^(\d+) pages?$/, '$1 sayfa'],
  [/^(\d+) pages? read$/, '$1 sayfa okundu'],
  [/^(\d+) searches? · (\d+) pages? read$/, '$1 arama · $2 sayfa okundu'],
  [/^(\d+) chats? · (\d+) messages$/, '$1 sohbet · $2 mesaj'],
  [/^(\d+) left$/, '$1 kaldı'],
  /* The hosted account's allowance and usage. */
  [/^(\d+) of (\d+)$/, '$1 / $2'],
  [/^\+(\d+) bonus checks? from ads$/, 'Reklamlardan +$1 ek kontrol'],
  [/^Watch ads for 1 more check \((\d+) of (\d+)\)$/, '1 kontrol daha için reklam izle ($1 / $2)'],
  [/^Ad counted: (\d+) of (\d+) toward 1 more check\.$/, 'Reklam sayıldı: 1 kontrol daha için $1 / $2.'],
  [/^(\d+) ads earn 1 bonus check$/, '$1 reklam 1 ek kontrol kazandırır'],
  [/^(\d+) checks? · (\d+) quick$/, '$1 kontrol · $2 hızlı'],
  [/^Signed in with (.+)$/, '$1 ile oturum açıldı'],
  [/^· (.+)$/, '· $1'],
  [/^The Kriko service answered (\d+)\.$/, 'Kriko hizmeti $1 yanıtını verdi.'],
  [/^(\d+) of (\d+) free$/, '$1 / $2 ücretsiz'],

  /* Trial and access copy that carries the allowance. */
  [
    /^(\d+) of (\d+) questions left on this phone, on the owner’s keys\.$/,
    'Sahibinin anahtarlarıyla bu telefonda $1 / $2 soru kaldı.',
  ],
  [
    /^(\d+) free questions? left · owner’s keys$/,
    '$1 ücretsiz soru kaldı · sahibinin anahtarları',
  ],
  [
    /^The (\d+) free questions on this phone are used up\. Paste an access code to keep going\.$/,
    'Bu telefondaki $1 ücretsiz soru bitti. Devam etmek için erişim kodu yapıştır.',
  ],
  [
    /^keys shared by (.+)$/,
    '$1 tarafından paylaşılan anahtarlar',
  ],
  [
    /^(.+)’s Mistral and Linkup keys, opened on this phone\.$/,
    '$1 · Mistral ve Linkup anahtarları bu telefonda açık.',
  ],

  /* Lists, counters and build lines. */
  [/^Sources · (\d+)$/, 'Kaynaklar · $1'],
  [/^Show all (\d+) sources$/, 'Tüm $1 kaynağı göster'],
  [/^STEP (\d+) OF (\d+)$/, 'ADIM $1 / $2'],
  [/^Step (\d+) of (\d+)$/, 'Adım $1 / $2'],
  [/^Show all (\d+)$/, 'Tümünü göster ($1)'],
  [/^Answer (\d+) · (.+)$/, 'Yanıt $1 · $2'],
  [/^Latest answer · (.+)$/, 'Son yanıt · $1'],
  [/^version (.+) · friends test$/, 'sürüm $1 · arkadaş testi'],
  [/^Kriko for mobile · (.+)$/, 'Mobil için Kriko · $1'],
  [/^Up to (.+)$/, 'En fazla $1'],
  [/^(\d+) saved products?$/, '$1 kayıtlı ürün'],
  [/^(\d+) saved scans?$/, '$1 kayıtlı tarama'],
  [/^(\d+) results? · (\d+) with readable text$/, '$1 sonuç · $2 okunabilir metinli'],
  [/^Open product page: (.+)$/, 'Ürün sayfasını aç: $1'],
  [/^Saved on (.+)$/, 'Kaydedildi: $1'],
  [/^Delete (.+)$/, 'Sil: $1'],
  [/^Remove (.+)$/, '$1 ürününü çıkar'],
  [/^Add (.+)$/, '$1 ürününü ekle'],
  [/^Show source (\d+)$/, '$1. kaynağı göster'],
  [/^Smaller text, currently (.+)$/, 'Daha küçük yazı, şu an $1'],
  [/^Larger text, currently (.+)$/, 'Daha büyük yazı, şu an $1'],
  [/^“(.+)” and its sources are removed from this phone\.$/, '“$1” ve kaynakları bu telefondan kaldırılır.'],
];

function lookup(text: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(translations, text)) return undefined;
  return translations[text];
}

/**
 * Whether `text` would render in Turkish. Used by the coverage test: a new
 * screen string must not reach the phone in English because nobody remembered
 * the dictionary.
 */
export function hasTranslation(text: string, lang: Language = 'tr'): boolean {
  if (!text || lang !== 'tr') return true;
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return true;
  if (lookup(collapsed) !== undefined) return true;
  return patterns.some(([pattern]) => pattern.test(collapsed));
}

/**
 * `text` in Turkish, or `text` itself when there is nothing to say differently.
 * Exact dictionary match first, then the anchored patterns, then the original.
 * It never throws and never returns `undefined`.
 */
export function tr(text: string, lang?: Language): string {
  try {
    if (!text) return text;
    const target = lang ?? current;
    if (target !== 'tr') return text;

    const exact = lookup(text);
    if (exact !== undefined) return exact;

    // JSX has already collapsed whitespace, but a caller can hand over a string
    // from a template literal with a newline in it; try that shape too.
    const collapsed = text.replace(/\s+/g, ' ').trim();
    if (collapsed !== text) {
      const found = lookup(collapsed);
      if (found !== undefined) return found;
    }
    if (!collapsed) return text;

    for (const [pattern, replacement] of patterns) {
      if (pattern.test(collapsed)) {
        return typeof replacement === 'string'
          ? collapsed.replace(pattern, replacement)
          : collapsed.replace(pattern, replacement as (match: string, ...groups: string[]) => string);
      }
    }
    return text;
  } catch {
    return text;
  }
}

/**
 * A chat's stored name, as it is drawn.
 *
 * Automatic names are written once, in the language the app was in when the
 * chat started, so an English label ("Compare Keychron…") would stay English
 * after a switch to Turkish. Only the names the app itself writes are
 * translated; a name the reader typed is drawn as typed.
 */
export function chatTitle(title: string, lang: Language = current): string {
  if (lang !== 'tr' || !title) return title;
  const automatic = /^(?:Compare\b|Is this a good deal\?$|What to buy instead$|Check the reviews$|Check this seller$|Identify this product code$|Check this QR code$|What should I know about this product\?$|What should I know before buying this\?$|Screenshot$|Product scan$)/;
  return automatic.test(title) ? tr(title, lang) : title;
}

/* --------------------------------------------------------------- ui labels -- */
// Labels shared across product surfaces.
Object.assign(translations, {
  'Price': 'Fiyat',
  'Verdict': 'Karar',
  'Sources': 'Kaynaklar',
  'Catalog': 'Katalog',
  'Track price': 'Fiyatı takip et',
  'Compare': 'Karşılaştır',
  'Share': 'Paylaş',
  'Sharing…': 'Paylaşılıyor…',
});

// Workspace shell: the top bar, the drawn history, the tabs and their peeks.
Object.assign(translations, {
  'Opens the history and saved places.': 'Geçmişi ve kaydedilenleri açar.',
  'Starts a fresh chat.': 'Yeni bir sohbet başlatır.',
  'Screen scan': 'Ekranı tara',
  'Reads a listing on your screen.': 'Ekranındaki bir ilanı okur.',
  'More actions.': 'Diğer eylemler.',
  'Yesterday': 'Dün',
  'This week': 'Bu hafta',
  'Earlier': 'Daha önce',
  'Unpin chat': 'Sohbeti çöz',
  'Pin chat': 'Sohbeti sabitle',
  'Hold to pin, rename or delete this chat.': 'Sabitlemek, yeniden adlandırmak veya silmek için basılı tut.',
  'Search chats': 'Sohbetlerde ara',
  'Search': 'Ara',
  'Clear search': 'Aramayı temizle',
  'Pinned': 'Sabitlenenler',
  'Recent chats': 'Son sohbetler',
  'No chat matches that search.': 'Bu aramayla eşleşen sohbet yok.',
  'Not checked yet': 'Henüz kontrol edilmedi',
  'Check': 'Kontrol',
  'Tracker': 'Takip',
  'Nothing here yet.': 'Burada henüz bir şey yok.',
  'Workspace': 'Çalışma alanı',
  'Hold for a quick peek.': 'Hızlı bakış için basılı tut.',
  'Quick peek': 'Hızlı bakış',
  'useWorkspaceChrome must be used inside WorkspaceShell': 'useWorkspaceChrome, WorkspaceShell içinde kullanılmalı',
  'prices moved': 'fiyat değişti',
  'watched prices': 'fiyat takipte',
  'products ready': 'ürün hazır',
  'things': 'eşya',
  'to check': 'kontrol edilecek',
  'checks': 'kontrol',
  'chat': 'sohbet',
  'chats': 'sohbet',
  'product': 'ürün',
  'products': 'ürün',
  'thing': 'eşya',
  'needs attention': 'ilgi bekliyor',
  'need attention': 'ilgi bekliyor',
  'Opens the composer on the Check tab.': 'Kontrol sekmesinde yazma alanını açar.',
  'New check': 'Yeni kontrol',
  'Track a link': 'Bağlantı takip et',
  'New comparison': 'Yeni karşılaştırma',
  'Add item': 'Ürün ekle',
  'Add something you own': 'Eşyalarına bir şey ekle',
  'Compare two products': 'İki ürünü karşılaştır',
  'Add an item': 'Bir şey ekle',
});
// Voice mode and the read-aloud voices (Settings > Language & region > Voice).
Object.assign(translations, {
  'Voice': 'Ses',
  'Voice gender': 'Ses cinsiyeti',
  'Reading with your phone’s voice.': 'Telefonun sesiyle okunuyor.',
  'Read answers aloud': 'Cevapları sesli oku',
  'Phone voice': 'Telefonun sesi',
  'Mistral voice': 'Mistral sesi',
  'Female': 'Kadın',
  'Male': 'Erkek',
  'The phone\'s own voice stays on your phone. Mistral\'s voice reads every answer language, and sends the answer text to Mistral to do it.': 'Telefonun sesi telefonunda kalır. Mistral sesi her cevap dilini okur; bunun için cevap metnini Mistral’a gönderir.',
  'The Mistral voice\'s gender. The answer is read in the language it is written in.': 'Mistral sesinin cinsiyeti. Cevap, yazıldığı dilde okunur.',
  'Kriko listens only on this screen. Android’s speech service turns your words into text and may process the audio with its provider. Kriko keeps no recording. Your finished question is sent as a normal turn, and the answer is sent to Mistral’s voice service to be read aloud. Kriko keeps no audio.': 'Kriko yalnızca bu ekranda dinler. Android’in konuşma servisi sözlerini metne çevirir ve sesi sağlayıcısıyla işleyebilir. Kriko kayıt tutmaz. Tamamlanan sorunuz normal bir tur olarak gönderilir ve cevap sesli okunması için Mistral’ın ses servisine gönderilir. Kriko ses saklamaz.',
});

(patterns as (readonly [RegExp, Replacement])[]).push(
  [/^Track the price of (.+)$/, '$1 ürününün fiyatını takip et'],
  [/^Compare (.+)$/, '$1 ürününü karşılaştır'],
);

// Chat look
Object.assign(translations, {
  'Menu': 'Menü',
  'Choose a mode': 'Bir mod seç',
  'Close the menu': 'Menüyü kapat',
  'You': 'Sen',
  'Find something to buy': 'Satın alacak bir şey bul',
  'Find a substitute': 'Yerine başka bir ürün bul',
  'Replace a product you have in mind': 'Yerine bir şey bul',
  'Investigate one product': 'Tek bir ürünü incele',
  'In progress': 'Sürüyor',
  'price change': 'fiyat değişikliği',
  'price changes': 'fiyat değişikliği',
  'New': 'Yeni',
  'Price changed since your last visit': 'Son ziyaretinden beri fiyat değişti',
});

// Mode switch
Object.assign(translations, {
  'Dismiss': 'Kapat',
  'Use Find': 'Bul moduna geç',
  'Use Alternative': 'Alternatif moduna geç',
  'Use Research': 'Araştırma moduna geç',
  'Asked as Find · you were on Alternative': 'Bul olarak soruldu · önceki mod: Alternatif',
  'Asked as Find · you were on Research': 'Bul olarak soruldu · önceki mod: Araştırma',
  'Asked as Alternative · you were on Find': 'Alternatif olarak soruldu · önceki mod: Bul',
  'Asked as Alternative · you were on Research': 'Alternatif olarak soruldu · önceki mod: Araştırma',
  'Asked as Research · you were on Find': 'Araştırma olarak soruldu · önceki mod: Bul',
  'Asked as Research · you were on Alternative': 'Araştırma olarak soruldu · önceki mod: Alternatif',
});

// Source credibility
Object.assign(translations, {
  'Official source': 'Resmî kaynak',
  'Press': 'Basın',
  'Community': 'Topluluk',
  'Shop listing': 'Mağaza ilanı',
  'Unverified site': 'Doğrulanmamış site',
  'Reported, not confirmed': 'Bildirildi, doğrulanmadı',
  'Check an official notice before acting on these': 'Bunlara göre hareket etmeden önce resmî bir bildirime bak',
});

// The live log under a running answer
Object.assign(translations, {
  'Searched': 'Arama yaptı',
  'Read': 'Sayfa okudu',
  'Thinking': 'Düşünüyor',
  'Compared': 'Karşılaştırdı',
  'Opened': 'Sayfa açtı',
  'Failed': 'Başarısız oldu',
  'Reviewing what the sources say': 'Kaynakların ne dediğine bakıyor',
  'Writing the answer': 'Yanıtı yazıyor',
  'Hide the steps': 'Adımları gizle',
  'Show the steps': 'Adımları göster',
  /* Step details the engine writes into that log. */
  'Answered from this device’s recent answer cache.': 'Bu telefondaki son yanıt önbelleğinden yanıtlandı.',
  'Trying a quick answer for a static question.': 'Sabit bilgi gerektiren soru için hızlı yanıt deneniyor.',
  'Answered quickly for a static question.': 'Sabit bilgi gerektiren soru hızlı yanıtlandı.',
  'The quick model is busy; asking the fallback model instead.': 'Hızlı model meşgul; yerine yedek model soruluyor.',
  'The quick answer needs research; continuing with research.': 'Hızlı yanıt için araştırma gerekiyor; araştırmayla devam ediliyor.',
  'The quick answer failed; continuing with research.': 'Hızlı yanıt alınamadı; araştırmayla devam ediliyor.',
  'The research model is busy; continuing with the fallback model.': 'Araştırma modeli meşgul; yedek modelle devam ediliyor.',
  'Enough readable evidence from distinct sources; moving to the answer.': 'Farklı kaynaklardan yeterli kanıt var; yanıta geçiliyor.',
  'Searches stopped finding new pages; moving to the answer.': 'Aramalar yeni sayfa bulmuyor; yanıta geçiliyor.',
  'Stopped before the first stage finished.': 'İlk aşama bitmeden durdu.',
  'The run reached a call cap before every stage could finish.': 'Çalışma, tüm aşamalar bitmeden çağrı sınırına ulaştı.',
  'A provider call failed; the report keeps the stages that finished.': 'Bir sağlayıcı çağrısı başarısız oldu; rapor biten aşamaları koruyor.',
});
(patterns as (readonly [RegExp, Replacement])[]).push(
  /* The folded log's summary: "Searched 3 times · read 5 pages". */
  [/^Searched (\d+) times?$/, '$1 kez arandı'],
  [/^Read (\d+) pages?$/, '$1 sayfa okundu'],
  [/^read (\d+) pages?$/, '$1 sayfa okundu'],
  [/^Compared (\d+) products?$/, '$1 ürün karşılaştırıldı'],
  [/^compared (\d+) products?$/, '$1 ürün karşılaştırıldı'],
  /* The running line, in the present tense. */
  [/^Searching “(.+)”…$/, '“$1” aranıyor…'],
  [/^Reading (.+)…$/, '$1 okunuyor…'],
  [/^Comparing (\d+) products?…$/, '$1 ürün karşılaştırılıyor…'],
  [/^Comparing (.+)…$/, '$1 karşılaştırılıyor…'],
  [/^Opening (.+)…$/, '$1 açılıyor…'],
  [/^Reviewing the sources…$/, 'Kaynaklar gözden geçiriliyor…'],
  /* The folded log's rows, in the past tense. */
  [/^Searched “(.+)”$/, '“$1” arandı'],
  [/^Read (.+)$/, '$1 okundu'],
  [/^Compared (.+)$/, '$1 karşılaştırıldı'],
  [/^Opened (.+)$/, '$1 açıldı'],
  [/^Failed: (.+)$/, 'Başarısız: $1'],
);

// Prices on other sites
Object.assign(translations, {
  'Other sellers': 'Diğer satıcılar',
});
(patterns as (readonly [RegExp, Replacement])[]).push(
  [/^Cheaper at (.+): (.+)$/, 'Daha ucuz: $1 $2'],
);

// Shops: provider errors, card kinds and the credibility lines.
Object.assign(translations, {
  'Google Maps key': 'Google Haritalar anahtarı',
  'Yandex key': 'Yandex anahtarı',
  'Optional · shops and photos': 'İsteğe bağlı · mağazalar ve fotoğraflar',
  'Optional · shops in Türkiye': 'İsteğe bağlı · Türkiye’deki mağazalar',
  'Shop search isn’t available on this server yet': 'Mağaza arama bu sunucuda henüz yok.',
  'Add a Google Maps or Yandex key to find shops.': 'Mağaza bulmak için Google Haritalar veya Yandex anahtarı ekle.',
  'The map service could not be reached.': 'Harita servisine ulaşılamadı.',
  'The map service did not answer in time.': 'Harita servisi zamanında yanıt vermedi.',
  'The map key was refused.': 'Harita anahtarı reddedildi.',
  'The map service is rate-limited.': 'Harita servisi hız sınırında.',
  'The place could not be found.': 'Yer bulunamadı.',
  'The shop search had no words in it.': 'Mağaza aramasında aranacak bir şey yoktu.',
  'A shop search needs an area or the reader’s location': 'Mağaza araması için bir bölge ya da okuyucunun konumu gerekli',
  'Authorised dealer': 'Yetkili bayi',
  'Car service': 'Oto servis',
  'Car parts': 'Yedek parça',
  'Fuel station': 'Akaryakıt istasyonu',
  'Car dealer': 'Oto galeri',
  'Electronics store': 'Elektronik mağazası',
  'Appliance store': 'Beyaz eşya mağazası',
  Shop: 'Mağaza',
  'Listed as an authorised dealer': 'Yetkili bayi listesinde',
  'Regulator or scam reports in search results': 'Arama sonuçlarında denetim veya dolandırıcılık bildirimi',
});
const turkishFloat = (value: string) => value.replace('.', ',');
(patterns as (readonly [RegExp, Replacement])[]).push(
  [/^The map service answered (\d+)\.$/, 'Harita servisi $1 yanıtını verdi.'],
  [/^Rated (\d+[.,]\d+) \((\d+) reviews\)$/, (_, score: string, count: string) => `${turkishFloat(score)} puan (${count} değerlendirme)`],
  [/^Rated (\d+[.,]\d+)$/, (_, score: string) => `${turkishFloat(score)} puan`],
  [/^(\d+) complaints on Şikayetvar · (\d+) resolved$/, 'Şikayetvar’da $1 şikayet · $2 çözüldü'],
  [/^(\d+) complaints on Şikayetvar$/, 'Şikayetvar’da $1 şikayet'],
  [/^(\d+) complaints on search results · (\d+) resolved$/, 'Arama sonuçlarında $1 şikayet · $2 çözüldü'],
  [/^(\d+) complaints on search results$/, 'Arama sonuçlarında $1 şikayet'],
);

// The vault: the things the reader owns, their warranty and upkeep.
Object.assign(translations, {
  'Your things': 'Eşyaların',
  'Add an item': 'Bir eşya ekle',
  'Edit item': 'Eşyayı düzenle',
  'Delete item': 'Eşyayı sil',
  'Delete?': 'Silinsin mi?',
  'Name': 'Ad',
  'e.g. Espresso machine': 'örn. Espresso makinesi',
  'Acme': 'Acme',
  'X1': 'X1',
  'Serial number': 'Seri numarası',
  'Optional': 'İsteğe bağlı',
  'Purchase date': 'Satın alma tarihi',
  'Warranty': 'Garanti',
  'Warranty (months)': 'Garanti (ay)',
  'USD': 'USD',
  'Receipt photo': 'Fiş fotoğrafı',
  'Kept on this phone. Never uploaded.': 'Bu telefonda saklanır. Hiçbir yere yüklenmez.',
  'Replace receipt photo': 'Fiş fotoğrafını değiştir',
  'Add receipt photo': 'Fiş fotoğrafı ekle',
  'Remove photo': 'Fotoğrafı kaldır',
  'Notes': 'Notlar',
  'Anything worth remembering': 'Hatırlamaya değer bir şey',
  'Saving…': 'Kaydediliyor…',
  'Add a name for this item.': 'Bu eşyaya bir ad ver.',
  'Use the date format YYYY-MM-DD.': 'Tarihi YYYY-AA-GG biçiminde gir.',
  'Enter a price like 249.90.': '249,90 gibi bir fiyat gir.',
  'Use a three-letter currency code, like USD.': 'USD gibi üç harfli bir para birimi kodu kullan.',
  'Warranty months must be a whole number.': 'Garanti süresi tam sayı ay olmalı.',
  'The photo could not be kept. Try again.': 'Fotoğraf saklanamadı. Yeniden dene.',
  'Had issues': 'Sorun çıkardı',
  'Still solid': 'Hâlâ sağlam',
  'Save without a note': 'Not eklemeden kaydet',
  'Check-ins': 'Kontroller',
  'Never checked in': 'Henüz kontrol edilmedi',
  'Maintenance': 'Bakım',
  'Add maintenance': 'Bakım ekle',
  'Nothing to keep up with yet.': 'Henüz takip edilecek bir bakım yok.',
  'What needs doing?': 'Ne yapılması gerekiyor?',
  'Interval (days)': 'Aralık (gün)',
  'The clock starts today.': 'Süre bugünden başlar.',
  'Add task': 'Görev ekle',
  'Save task': 'Görevi kaydet',
  'Edit task': 'Görevi düzenle',
  'Use a whole number of days, 1 or more.': '1 veya daha fazla tam sayı gün gir.',
  'Add a name for this task.': 'Bu göreve bir ad ver.',
  'How is it holding up?': 'Nasıl gidiyor?',
  'Keep what you own in one calm place. Everything stays on this phone.':
    'Sahip oldukların tek bir sakin yerde. Her şey bu telefonda kalır.',
  'Nothing here yet': 'Henüz burada bir şey yok',
  'Keep what you own in one calm place: warranty, receipts and upkeep.':
    'Sahip olduklarını tek bir sakin yerde tut: garanti, fişler ve bakım.',
  'Your things is full. Remove an item first.': 'Eşyaların dolu. Önce bir eşya çıkar.',
  'That item is no longer here.': 'O eşya artık burada değil.',
  'Warranty ends soon': 'Garanti yakında bitiyor',
  'Maintenance due': 'Bakım zamanı',
  'Warranty and maintenance reminders for what you own.':
    'Sahip oldukların için garanti ve bakım hatırlatmaları.',
  'Warranty ended': 'Garanti bitti',
  'Warranty ends today': 'Garanti bugün bitiyor',
  'Clean filter': 'Filtreyi temizle',
  'Descale': 'Kireç çöz',
  'Backflush': 'Geri yıka',
  'Battery check': 'Pil kontrolü',
  'Software update': 'Yazılım güncellemesi',
  'Custom': 'Özel',
  'Due today': 'Bugün yapılmalı',
  'Checked just now': 'Az önce kontrol edildi',
  'Checked today': 'Bugün kontrol edildi',
  'Checked yesterday': 'Dün kontrol edildi',
});

(patterns as (readonly [RegExp, Replacement])[]).push(
  [/^(\d+) items?$/, '$1 eşya'],
  [/^(\d+) in warranty$/, '$1 garantide'],
  [/^(\d+) overdue$/, '$1 gecikmiş'],
  [/^(\d+) due soon$/, '$1 yakında'],
  [/^(\d+) with issues$/, '$1 sorunlu'],
  [/^Spent (.+)$/, 'Harcanan: $1'],
  [/^Details for (.+)$/, '$1 ayrıntıları'],
  [/^Still solid: (.+)$/, '$1 hâlâ sağlam'],
  [/^Had issues: (.+)$/, '$1 sorun çıkardı'],
  [/^Serial: (.+)$/, 'Seri no: $1'],
  [/^In warranty · (\d+) days? left$/, 'Garantide · $1 gün kaldı'],
  [/^Warranty ends in (\d+) days?$/, 'Garanti $1 gün sonra bitiyor'],
  [/^Every (\d+) days?$/, 'Her $1 günde bir'],
  [/^Due in (\d+) days?$/, '$1 gün sonra'],
  [/^Overdue by (\d+) days?$/, '$1 gün gecikti'],
  [/^Checked (\d+) days? ago$/, '$1 gün önce kontrol edildi'],
  [/^Checked on (.+)$/, '$1 tarihinde kontrol edildi'],
);

/* -------------------------------------------------- composer, modes, attach -- */
Object.assign(translations, {
  'Quick': 'Hızlı',
  'Deep': 'Derin',
  'Mode': 'Mod',
  'Photos': 'Fotoğraflar',
  'Add': 'Ekle',
  'Fill': 'Tamamla',
  'Suggestions': 'Öneriler',
  'suggestion': 'öneri',
  'suggestions': 'öneri',
  'Recent photos': 'Son fotoğraflar',
  'Albums': 'Albümler',
  'Soon': 'Yakında',
  'Priorities': 'Öncelikler',
  'default': 'varsayılan',
  'Close': 'Kapat',
  'Save': 'Kaydet',
  'Cancel': 'Vazgeç',
  'Include used': 'İkinci el dahil',
  "Don't save this check": 'Bu kontrolü kaydetme',
  'Attach this photo': 'Bu fotoğrafı ekle',
  'Attach photo': 'Fotoğraf ekle',
  'Photo access is off. You can still use the system picker.': 'Fotoğraf erişimi kapalı. Sistem seçicisini yine kullanabilirsin.',
  'Allow camera access to take a photo.': 'Fotoğraf çekmek için kamera erişimine izin ver.',
  'One listing, label or photo is enough.': 'Bir ilan, etiket ya da fotoğraf yeter.',
  'Close the photo grid': 'Fotoğraf ızgarasını kapat',
  'See all photos': 'Tüm fotoğrafları gör',
  'Kriko reads your photos only when you attach one. It does not scan the library in the background or send anything you did not pick.': 'Kriko fotoğraflarını yalnızca birini eklediğinde okur. Albümünü arka planda taramaz, seçmediğin hiçbir şeyi göndermez.',
  'Allow photo access': 'Fotoğraf erişimine izin ver',
  'Use the system photo picker': 'Sistem fotoğraf seçicisini kullan',
  'All photos': 'Tüm fotoğraflar',
  'Choose more photos': 'Daha fazla fotoğraf seç',
  'Only the photos you allowed are shown.': 'Yalnızca izin verdiğin fotoğraflar gösteriliyor.',
  'No photos yet.': 'Henüz fotoğraf yok.',
  'From your things': 'Eşyalarından',
  'Answering. You can stop it.': 'Yanıt yazılıyor. Durdurmak için dokun.',
  'Answer stopped.': 'Yanıt durduruldu.',
  'Answer finished.': 'Yanıt tamamlandı.',
  'There is no link on the clipboard.': 'Panoda bağlantı yok.',
  'The clipboard could not be read.': 'Pano okunamadı.',
  'Stops the answer and keeps what has arrived.': 'Yanıtı durdurur, gelen kısmı korur.',
  'Sends your question.': 'Sorunu gönderir.',
  'Reads the listing on your screen.': 'Ekranındaki ilanı okur.',
  'Opens a photo, barcode, camera or link. Hold and slide for recent photos.': 'Fotoğraf, barkod, kamera veya bağlantı ekler. Son fotoğraflar için basılı tutup kaydır.',
  'Opens the mode and depth sheet.': 'Mod ve derinlik sayfasını açar.',
  'Type a question first.': 'Önce bir soru yaz.',
  'What you are asking for.': 'Neyi sorduğunu belirler.',
  'Opens the budget field.': 'Bütçe alanını açar.',
  'Auto sets the search budget. Deep costs about 2 questions.': 'Otomatik, arama bütçesini kendi ayarlar. Derin ≈ 2 soru.',
  'Shops uses your location only while you ask for nearby shops.': 'Mağazalar konumunu yalnızca yakındaki mağazaları sorduğunda kullanır.',
  'Release to attach.': 'Bırak ve ekle.',
  'Sends this question.': 'Bu soruyu gönderir.',
  'Fills the field without sending.': 'Alanı doldurur, göndermez.',
  'Tap to complete · does not send.': 'Dokun ve tamamla · göndermez.',
  'Reads the listing on screen.': 'Ekrandaki ilanı oku.',
  'Hold the label to the camera.': 'Etiketi kameraya tut.',
  'Take a photo.': 'Fotoğraf çek.',
  'Pick one with the system picker.': 'Sistem seçicisiyle birini seç.',
  'Uses the address on your clipboard.': 'Panodaki adresi kullan.',
  'A product you already own.': 'Zaten sahip olduğun bir ürün.',
  'Keeps this check out of your history.': 'Bu kontrolü geçmişe kaydetmez.',
  'Kriko decides what to check.': 'Neyi kontrol edeceğine Kriko karar verir.',
  'Find a product to buy.': 'Satın almak için bir ürün bul.',
  'Look at what to buy instead.': 'Aklındaki ürünün yerine bak.',
  'Investigate one product down to its sources.': 'Tek ürünü kaynaklara kadar incele.',
  'Shops near you, with prices and records.': 'Yakınındaki mağazaları fiyat ve kayıtla göster.',
});
