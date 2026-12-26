// Ombor ko'p-skladli (multi-warehouse) inventar uchun umumiy yordamchilar.
//
// SEMANTIKA:
//   Ombor_ID  = MANBA ombor  (mahsulot qayerdan CHIQADI — chiqim, minus)
//   Ombor_2   = QABUL ombor  (transfer qayerga TUSHADI — kirim, plus; faqat do'konga sotuvda to'ladi)
//
// Qoldiq (har ombor w, mahsulot p):
//   INV[w][p] = Σ Xarid[Ombor_ID=w] + Σ Sotuv[Ombor_2=w] − Σ Sotuv[Ombor_ID=w]
//   (Xarid — omborga kirgan xaridlar: Prixod «Omborga» belgisi bo'yicha, pastda xaridOmborgaKirgan)
// Global qoldiq: G[p] = Σ_w INV[w][p] = Σ Xarid − Σ(Ombor_2 BO'SH) Sotuv
// (Transfer qatorlari — Ombor_2 to'la — global hisobda o'zaro qisqaradi, double-count bo'lmaydi.)

import { adminHuquqi, boshAdminmi } from "./lavozim";

export interface MijozLike { Dokon_Ombor_ID?: string }
export interface FoydalanuvchiLike { Foydalanuvchi_ID: string; Ombor_ID?: string; Lavozim?: string }

const t = (v: unknown) => String(v ?? "").trim();

/**
 * Mijoz do'konmi? Do'kon bo'lsa — uning ombori (Dokon_Ombor_ID), aks holda "".
 * Do'kon aniqlash DETERMINISTIK: Mijozlar jadvalidagi aniq Dokon_Ombor_ID ustuni bo'yicha
 * (evristikaga tayanmaydi — oddiy mijozlar noto'g'ri "transfer" bo'lib qolmasligi uchun).
 */
export function dokonOmbor(mijoz: MijozLike | undefined | null): string {
  return t(mijoz?.Dokon_Ombor_ID);
}

/**
 * Foydalanuvchi.Ombor_ID — vergul bilan ajratilgan ro'yxat ("a, b, c"; Gazna_ID kabi). Bo'sh = ombor biriktirilmagan.
 * Tartib saqlanadi (takrorlar olib tashlanadi): BIRINCHISI — foydalanuvchining ASOSIY ombori.
 */
export function parseOmborIds(raw: unknown): string[] {
  const out: string[] = [];
  for (const s of String(raw ?? "").split(",")) { const v = s.trim(); if (v && !out.includes(v)) out.push(v); }
  return out;
}

/**
 * Asosiy (birinchi) ombor. Inventar hisobi va sotuvda ayirish FAQAT shu bo'yicha — qo'shimcha omborlar
 * faqat KO'RISH huquqini beradi. Shu sabab bitta omborli foydalanuvchilar uchun hisob avvalgidek qoladi.
 */
export function asosiyOmbor(raw: unknown): string {
  return parseOmborIds(raw)[0] || "";
}

/** Foydalanuvchi_ID → asosiy Ombor_ID xaritasi (agentning biriktirilgan ombori). */
export function omborByAgent(users: FoydalanuvchiLike[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const u of users) { const id = t(u.Foydalanuvchi_ID); if (id) m[id] = asosiyOmbor(u.Ombor_ID); }
  return m;
}

/**
 * Do'kon (shop) omborlari to'plami — Sotuvchi (Admin/Admin2 EMAS) foydalanuvchilarning ASOSIY omborlari,
 * bosh Admin omborlaridan (asosiy) TASHQARI. FOYDALANUVCHI ma'lumotidan quriladi (Ombor_ID + Lavozim):
 *  - BARQAROR — mijoz Dokon_Ombor_ID keshiga bog'liq emas (do'kon o'z omboridan sotishi kafolatlanadi)
 *  - Legacy " Ombor_2"=Asosiy ni transferdan ajratish uchun ham ishlatiladi (Asosiy do'kon ombori emas)
 *  - Qo'shimcha (2-, 3-...) omborlar hisobga OLINMAYDI: sotuvchiga faqat ko'rish uchun "Asosiy ombor"
 *    berilsa, u do'kon omboriga aylanib, eski Ombor_2=Asosiy qatorlari transferga o'tib ketmasin.
 *  - Admin2 QATNASHMAYDI: uning ombori do'kon qo'shmaydi ham, do'konni ro'yxatdan chiqarmaydi ham. Aks holda Admin2 ga
 *    do'kon ombori tanlansa, o'sha do'konga barcha transferlar hisobdan tushib, hammada qoldiq buzilardi.
 * Admin/Admin2 ning lavozimi yoki ombori almashishi to'plamni o'zgartirsa — Foydalanuvchi formasi ogohlantiradi.
 */
export function shopWarehouseSet(foydalanuvchilar: FoydalanuvchiLike[]): Set<string> {
  const adminOmbor = new Set<string>();
  for (const u of foydalanuvchilar) { const o = asosiyOmbor(u.Ombor_ID); if (boshAdminmi(u.Lavozim) && o) adminOmbor.add(o); }
  const s = new Set<string>();
  for (const u of foydalanuvchilar) {
    const o = asosiyOmbor(u.Ombor_ID);
    if (o && t(u.Lavozim) && !adminHuquqi(u.Lavozim) && !adminOmbor.has(o)) s.add(o);
  }
  return s;
}

/**
 * Sotuv qatori qaysi ombordan AYIRILADI (Ombor_ID = manba ombor).
 * Sotuvchi-AGENT (login user emas) bo'yicha aniqlanadi — admin do'kon nomidan sotsa ham to'g'ri.
 * - Agar agent DO'KON omboriga biriktirilgan bo'lsa (agentOmbor ∈ shopWarehouses) → o'sha do'kon ombori
 * - Aks holda → mahsulotning uy-ombori (o'zgarmaydi — mavjud sotuvlar uchun regressiya yo'q)
 */
export function manbaOmbor(agentOmbor: string | undefined, shopWarehouses: Set<string>, mahsulotOmborId: string): string {
  const a = t(agentOmbor);
  if (a && shopWarehouses.has(a)) return a;
  return t(mahsulotOmborId);
}

/**
 * Sotuv_Savat qatorlarida "Ombor_2" ustunining HAQIQIY kaliti.
 * Eski Google Sheets sarlavhasida boshida bo'shliq bo'lishi mumkin (" Ombor_2") —
 * yozish/o'qishda aynan mos kalit kerak, aks holda jimgina tushib qoladi.
 * Namuna qatordan topadi; topilmasa toza "Ombor_2" (migratsiyadan keyingi PG holati).
 */
export function ombor2Key(sampleRow?: Record<string, unknown> | null): string {
  if (sampleRow) {
    const k = Object.keys(sampleRow).find((x) => x.trim() === "Ombor_2");
    if (k) return k;
  }
  return "Ombor_2";
}

function numv(v: unknown) { return parseFloat(String(v ?? "0").replace(/\s/g, "").replace(",", ".")) || 0; }

/**
 * Prixod «Omborga» belgisi (2026-12-25, foydalanuvchi qarori): xarid mahsulotlari omborga «Omborga: Ha» bo'lganda
 * qo'shiladi, «Yo'q» bo'lsa qo'shilmaydi. «Akt sverka» — pul hisob-kitobi (ta'minotchi bilan solishtirish), omborga
 * ALOQASI YO'Q (24.12 dagi birinchi variantda ombor shunga bog'langan edi — bu xato edi).
 * Tasdiq OMBOR_QOIDA_SANA dan boshlab (2026-12-26, foydalanuvchi: "tasdiqlash tugmasi bugundan keyingilarga ishlasin";
 * avval chegara xarid raqami — 1104 edi). Belgi qo'yilmagan xarid (ustun bo'sh — belgidan oldingi yozuvlar yoki eski nusxadagi ilova):
 *   sanasi OMBOR_QOIDA_SANA dan OLDIN (yoki sanasi yo'q) — avvalgidek omborda;
 *   sanasi OMBOR_QOIDA_SANA va KEYIN — tasdiqlanmagan, omborda emas. Yangi xarid formasi doim «Yo'q» yozadi.
 * Belgi qo'yilsa — u hal qiladi (eski xaridda ham). Belgisiz xarid sanasi tahrirda o'zgartirilsa, holati belgi bilan
 * yozib qo'yiladi (app/xarid/[id]/page.tsx handleUpdate) — sana chegaradan o'tib, ombordan chiqib yoki kirib ketmasin.
 */
export const OMBOR_BELGI = "Omborga";
export const OMBOR_QOIDA_SANA = "26.12.2026";

/** "kk.oo.yyyy" → yyyymmdd (solishtirish uchun); boshqacha yozilgan bo'lsa — null */
function sanaKaliti(v: unknown): number | null {
  const m = t(v).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : null;
}
const QOIDA_KALITI = sanaKaliti(OMBOR_QOIDA_SANA) ?? 0;

/** Belgi qo'yilmaganda tasdiq kerakmi — sanasi OMBOR_QOIDA_SANA va undan keyin (sanasiz yoki oldingi — eski xarid) */
export function omborQoidasidagiXarid(x: Record<string, unknown>): boolean {
  const k = sanaKaliti(x.Sana);
  return k !== null && k >= QOIDA_KALITI;
}

/** Xarid mahsulotlari omborga KIRGANMI: «Omborga» belgisi (lib/belgi.ts belgiHa kabi o'qiladi); qo'yilmagan bo'lsa — eskisi ha, yangisi yo'q */
export function xaridOmborgaKirgan(x: Record<string, unknown>): boolean {
  const v = t(x[OMBOR_BELGI]).toUpperCase();
  if (v === "TRUE") return true;
  if (v === "FALSE") return false;
  return !omborQoidasidagiXarid(x);
}

/**
 * «Omborga» Ha/Yo'q tugmasi ko'rsatiladimi (2026-12-26, foydalanuvchi: "eski xaridlarda omborga tugmasini yashir"):
 * OMBOR_QOIDA_SANA dan oldingi va omborda turgan xaridda — yo'q (tasdiq kerak emas). Sanasi shu kundan boshlab bo'lsa yoki
 * «Yo'q» belgili bo'lsa (masalan, o'tgan sana bilan kiritilgan yangi xarid) — ko'rinadi, aks holda uni tasdiqlab bo'lmasdi.
 */
export function omborTugmasiKerakmi(x: Record<string, unknown>): boolean {
  return omborQoidasidagiXarid(x) || !xaridOmborgaKirgan(x);
}

/** Omborga hali KIRMAGAN xaridlar («Omborga: Yo'q») — Xarid_ID to'plami (computeInvByOmbor uchun) */
export function kutilayotganXaridlar(xaridlar: Record<string, unknown>[] | undefined | null): Set<string> {
  const s = new Set<string>();
  for (const x of xaridlar || []) { const id = t(x.Xarid_ID); if (id && !xaridOmborgaKirgan(x)) s.add(id); }
  return s;
}

/**
 * Per-ombor inventar hisobi (mahsulot va omborlar sahifalari uchun YAGONA manba).
 *   Xarid_Savat  → +Soni  Ombor_ID ga (kirim) — `kutilayotgan` xaridlar qatorlari bundan mustasno («Omborga: Yo'q»)
 *   Sotuv_*      → −Soni  Ombor_ID dan (chiqim/manba); Ombor_2 to'la bo'lsa +Soni Ombor_2 ga (transfer qabul)
 * Qaytadi: inv[ombor][mahsulot] va global[mahsulot] (barcha omborlar yig'indisi — transferlar qisqaradi).
 */
export function computeInvByOmbor(
  xarid: Record<string, string>[],
  sotuvSom: Record<string, string>[],
  sotuvDollar: Record<string, string>[],
  shopWarehouses: Set<string>,
  kutilayotgan: Set<string>,     // kutilayotganXaridlar(Xarid jadvali)
): { inv: Record<string, Record<string, number>>; global: Record<string, number> } {
  const inv: Record<string, Record<string, number>> = {};
  const bump = (ombor: string | undefined, mid: string, d: number) => {
    const o = t(ombor) || "__none__";
    if (!inv[o]) inv[o] = {};
    inv[o][mid] = (inv[o][mid] || 0) + d;
  };
  (xarid || []).forEach((r) => { if (r.Mahsulot_ID && !kutilayotgan.has(t(r.Xarid_ID))) bump(r.Ombor_ID, r.Mahsulot_ID, numv(r.Soni)); });
  const sale = (r: Record<string, string>) => {
    if (!r.Mahsulot_ID) return;
    bump(r.Ombor_ID, r.Mahsulot_ID, -numv(r.Soni));
    const dest = readOmbor2(r);
    // Ombor_2 ni FAQAT haqiqiy do'kon ombori bo'lsa transfer deb hisoblaymiz.
    // Eski " Ombor_2"=Asosiy (legacy) do'kon ombori emas → e'tiborsiz (oddiy sotuv Asosiy'ni kamaytiradi).
    if (dest && shopWarehouses.has(dest)) bump(dest, r.Mahsulot_ID, numv(r.Soni));
  };
  (sotuvSom || []).forEach(sale);
  (sotuvDollar || []).forEach(sale);
  // Kasr miqdorlar (blok o'lchami 12,5 / 13,3, kg) yig'ilganda suzuvchi nuqta qoldig'i qoladi: 39,9 − 3×13,3 =
  // −3,5e-15 — "0" o'rniga manfiy/nol bo'lmagan qoldiq bo'lib ko'rinmasin. Natija 6 xonaga keltiriladi
  // (miqdorlar 3 xonagacha yoziladi — hech narsa yo'qolmaydi), −0 → 0.
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
  for (const o of Object.keys(inv)) for (const mid of Object.keys(inv[o])) inv[o][mid] = r6(inv[o][mid]);
  const global: Record<string, number> = {};
  for (const o of Object.keys(inv)) for (const mid of Object.keys(inv[o])) global[mid] = (global[mid] || 0) + inv[o][mid];
  for (const mid of Object.keys(global)) global[mid] = r6(global[mid]);
  return { inv, global };
}

/** Qator obyektidan Ombor_2 qiymatini bo'shliqli/toza kalitdan qat'i nazar o'qish.
 *  || ishlatiladi (?? emas): bo'sh toza "Ombor_2" ("") to'la " Ombor_2" ni yashirmasligi uchun
 *  (PG/Sheets bo'sh katakni "" qilib beradi, shuning uchun ikkala ustun birga bo'lsa muhim). */
export function readOmbor2(row: Record<string, unknown>): string {
  return t(row["Ombor_2"] || row[" Ombor_2"] || "");
}
