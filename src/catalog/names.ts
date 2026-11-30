/**
 * The name of every catalog category, in each language.
 *
 * Kept here rather than in `data/*.json` so the browser can list its categories
 * without parsing a pack: a category's file is read only when it is opened.
 * Generated from the packs by tools/build-catalog.py; keep it in step with them.
 */

import type { CatalogText } from '../engine/catalog';

export const CATEGORY_NAMES: Readonly<Record<string, CatalogText>> = {
  '3d-printers': { en: "3D printers", tr: "3D yazıcılar" },
  'air-conditioners': { en: "Air conditioners", tr: "Klimalar" },
  'air-fryers': { en: "Air fryers", tr: "Hava fritözleri" },
  'cars': { en: "Cars", tr: "Arabalar" },
  'child-car-seats': { en: "Child car seats & strollers", tr: "Çocuk oto koltukları ve bebek arabaları" },
  'consumer-drones': { en: "Drones", tr: "Dronlar" },
  'cookers': { en: "Cookers, ovens and hobs", tr: "Fırınlar, ocaklar ve ocak üstleri" },
  'dishwashers': { en: "Dishwashers", tr: "Bulaşık makineleri" },
  'drill': { en: "Cordless drills (example)", tr: "Cordless drills (example)" },
  'dryers': { en: "Tumble dryers", tr: "Kurutma makineleri" },
  'electric-bikes': { en: "Electric bikes", tr: "Elektrikli bisikletler" },
  'electric-cars': { en: "Electric cars", tr: "Elektrikli arabalar" },
  'electric-scooters': { en: "Electric scooters", tr: "Elektrikli scooterlar" },
  'espresso-machines': { en: "Espresso & coffee machines", tr: "Espresso & kahve makineleri" },
  'game-consoles': { en: "Gaming consoles", tr: "Oyun konsolları" },
  'graphics-cards': { en: "Graphics cards", tr: "Ekran kartları" },
  'heaters': { en: "Electric space heaters", tr: "Elektrikli alan ısıtıcıları" },
  'hoverboards': { en: "Hoverboards & Self-Balancing Scooters", tr: "Hoverboard'lar ve Kendinden Dengeli Scooter'lar" },
  'laptops': { en: "Laptops", tr: "Dizüstü bilgisayarlar" },
  'over-ear-headphones': { en: "Over-ear noise-cancelling headphones", tr: "Kulak üstü gürültü önleyici kulaklık" },
  'power-banks': { en: "Anker power banks", tr: "Anker power bankleri" },
  'power-strips': { en: "Power strips and surge protectors", tr: "Priz çoklayıcılar ve dalgalanma koruyucuları" },
  'premium-earbuds': { en: "Premium earbuds", tr: "Premium kulaklıklar" },
  'pressure-cookers': { en: "Instant Pot electric pressure cookers", tr: "Instant Pot elektrikli düdüklü tencereler" },
  'refrigerators': { en: "Refrigerators", tr: "Buzdolapları" },
  'robot-vacuums': { en: "Robot vacuums", tr: "Robot süpürgeler" },
  'smartphones': { en: "Smartphones", tr: "Akıllı telefonlar" },
  'tablets': { en: "Tablets", tr: "Tabletler" },
  'televisions': { en: "Televisions", tr: "Televizyonlar" },
  'washing-machines': { en: "Washing machines", tr: "Çamaşır makineleri" },
  'wearable-watches': { en: "Smartwatches and Fitness Bands", tr: "Akıllı Saatler ve Fitness Bileklikleri" },
  'wireless-earbuds': { en: "Wireless earbuds", tr: "Kablosuz kulaklıklar" },
};
