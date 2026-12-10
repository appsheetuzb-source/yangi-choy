// Oynalar (menyu bo'limlari) ko'rinishi. Admin har bir foydalanuvchiga qaysi oynalar ko'rinishini
// Foydalanuvchi sahifasida, foydalanuvchini tahrirlab belgilaydi → Foydalanuvchi.Oynalar ustuni
// (vergul bilan ajratilgan menyu manzillari, masalan "/,/sotuv,/mijozlar").
//  - Bo'sh — lavozim bo'yicha standart (STANDART_OYNALAR: Admin bo'lmaganlar shu paytgacha ocha olgan oynalar).
//  - Admin har doim BARCHA oynalarni ko'radi (o'zini bloklab qo'yolmaydi).
// Menyu (Sidebar), sahifaga kirish tekshiruvi (AppShell → lib/auth.ts canAccess), bosh sahifa havolalari,
// Foydalanuvchi formasi va server (saqlashda tozalash, push qabul qiluvchilar) shu ro'yxatdan foydalanadi.
// Server ham, brauzer ham import qiladi — JSX va brauzer API'si yo'q.
//
// MUHIM: bu interfeysni (menyu va sahifalarni) boshqaradi. Ma'lumotlar sahifalar ichida lavozim bo'yicha
// cheklanadi; oyna yashirilgani API orqali o'qishni to'smaydi.

export interface Oyna {
  href: string;
  label: string;
  /** Admin bo'lmagan foydalanuvchiga Oynalar belgilanmagan bo'lsa ko'rinadi */
  standart?: boolean;
  /** Faqat Admin — boshqalarga berib bo'lmaydi (server bu jadvalga yozishni Admin'ga cheklagan) */
  faqatAdmin?: boolean;
  /** Oynada foydalanuvchi bo'yicha cheklov yo'q — kompaniyaning barcha ma'lumoti ko'rinadi va o'zgartiriladi */
  umumiy?: boolean;
}

// Menyu tartibida (Sidebar shu tartibda chizadi)
export const OYNALAR: readonly Oyna[] = [
  { href: "/",                 label: "Bosh sahifa",          standart: true },
  { href: "/dollar-kursi",     label: "Dollar kursi",         umumiy: true },
  { href: "/sotuv",            label: "Sotuvlar",             standart: true },
  { href: "/sotuv/tolov",      label: "Pul ayirish",          standart: true },
  { href: "/mijozlar",         label: "Klient",               standart: true },
  { href: "/akt-sverka",       label: "Akt-sverka",           standart: true },
  { href: "/ogohlantirish",    label: "Ogohlantirish",        umumiy: true },
  { href: "/mahsulot",         label: "Mahsulot va ombor",    standart: true },
  { href: "/omborlar",         label: "Omborlar",             umumiy: true },
  { href: "/taminotchi",       label: "Firma",                umumiy: true },
  { href: "/akt-sverka-firma", label: "Firma akt-sverka",     umumiy: true },
  { href: "/xarid",            label: "Prixod",               umumiy: true },
  { href: "/xarid/tolov",      label: "Firmadan pul ayirish", umumiy: true },
  { href: "/xarajat",          label: "Xarajatlar",           standart: true },
  { href: "/gazna",            label: "Kassa",                standart: true },
  { href: "/statistika",       label: "Statistika",           umumiy: true },
  { href: "/foyda",            label: "Foyda" },
  { href: "/muhlat",           label: "Muhlat belgilash",     umumiy: true },
  { href: "/foydalanuvchi",    label: "Foydalanuvchi",        faqatAdmin: true },
];

const OYNA: Record<string, Oyna> = Object.fromEntries(OYNALAR.map(o => [o.href, o]));

/** Foydalanuvchiga berish mumkin bo'lgan oynalar (menyu tartibida) */
export const BERILADIGAN_OYNALAR: readonly Oyna[] = OYNALAR.filter(o => !o.faqatAdmin);

/** Admin bo'lmagan foydalanuvchiga Oynalar belgilanmaganda ochiq oynalar */
export const STANDART_OYNALAR: readonly string[] = OYNALAR.filter(o => o.standart).map(o => o.href);

export function oynaNomi(href: string): string {
  return OYNA[href]?.label || href;
}

export function oynaBeriladimi(href: unknown): boolean {
  const o = typeof href === "string" ? OYNA[href] : undefined;
  return !!o && !o.faqatAdmin;
}

/** Menyuda yo'q, lekin boshqa oyna bilan birga ochiladigan sahifalar */
const TAXALLUS: Record<string, string> = {
  "/narx-chek": "/mahsulot",   // «Mijoz cheki» — Mahsulot va ombor oynasidan ochiladi
};

const mos = (yol: string, href: string) => yol === href || yol.startsWith(href + "/");

/**
 * Sahifa manzili → u tegishli menyu oynasi. "/" faqat aynan o'zi; qolganlari — eng uzun mos manzil:
 * "/sotuv/tolov/7" → "/sotuv/tolov", "/sotuv/7/chek" → "/sotuv", "/akt-sverka-firma" ≠ "/akt-sverka".
 * Hech qaysi oynaga tegishli bo'lmasa — null (bunday sahifani faqat Admin ochadi).
 */
export function oynaKaliti(path: string): string | null {
  let yol = String(path || "").split(/[?#]/)[0];
  if (yol.length > 1) yol = yol.replace(/\/+$/, "") || "/";
  if (!yol.startsWith("/")) return null;
  if (yol === "/") return "/";
  let eng: string | null = null;
  for (const o of OYNALAR) {
    if (o.href !== "/" && mos(yol, o.href) && (!eng || o.href.length > eng.length)) eng = o.href;
  }
  if (eng) return eng;
  for (const [t, k] of Object.entries(TAXALLUS)) if (mos(yol, t)) return k;
  return null;
}

/**
 * Foydalanuvchi.Oynalar (matn yoki massiv) → menyu tartibidagi takrorsiz ro'yxat.
 * Bo'sh — null (lavozim bo'yicha standart). Noma'lum va faqat-Admin manzillar tashlanadi;
 * qiymat bor-u, birorta to'g'ri oyna qolmasa — [] (hech qaysi oyna ochilmaydi).
 */
export function parseOynalar(raw: unknown): string[] | null {
  const qismlar = (Array.isArray(raw) ? raw : String(raw ?? "").split(","))
    .map(s => String(s ?? "").trim())
    .filter(Boolean);
  if (qismlar.length === 0) return null;
  const bor = new Set(qismlar);
  return BERILADIGAN_OYNALAR.filter(o => bor.has(o.href)).map(o => o.href);
}

/** Tanlov standart ro'yxat bilan bir xilmi (tartibdan qat'i nazar) */
export function standartmi(tanlov: readonly string[]): boolean {
  const t = new Set(tanlov);
  return t.size === STANDART_OYNALAR.length && STANDART_OYNALAR.every(h => t.has(h));
}
