import { OYNALAR, standartOynalar, oynaKaliti, oynaBeriladimi } from "./oynalar";
import { adminHuquqi, boshAdminmi } from "./lavozim";

export interface AuthUser {
  id: string;
  nomi: string;
  lavozim: string; // "Admin" | "Admin2" | "Sotuvchi" | ... (lib/lavozim.ts)
  pochta: string;
  omborId?: string; // asosiy (birinchi) biriktirilgan ombor ID
  omborIds?: string[]; // foydalanuvchiga biriktirilgan BARCHA omborlar (birinchisi — asosiy)
  gaznaIds?: string[]; // foydalanuvchiga biriktirilgan gazna ID'lari
  // Admin belgilagan ko'rinadigan oynalar (menyu manzillari, lib/oynalar.ts). null/yo'q — lavozim bo'yicha standart
  oynalar?: string[] | null;
  // Kimning ma'lumoti bilan ishlaydi (server hisoblaydi — lib/sessiya-server.ts sessiyaKorinishi). To'g'ridan-to'g'ri
  // emas, pastdagi egaId() / egaIdlari() orqali o'qilsin: eski saqlangan sessiyada bu maydonlar yo'q.
  egaId?: string;
  egalar?: string[];
}

const KEY = "yc_user";

export function getUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch { return null; }
}

export function setUser(user: AuthUser) {
  localStorage.setItem(KEY, JSON.stringify(user));
}

export function clearUser() {
  localStorage.removeItem(KEY);
}

/** Barcha ma'lumotni ko'radi va o'zgartiradi: Admin va Admin2 (lib/lavozim.ts) */
export function adminKabi(user: AuthUser | null): boolean {
  return adminHuquqi(user?.lavozim);
}

/**
 * "O'ziniki" hisoblanadigan foydalanuvchilar — ro'yxatlardagi boshlang'ich agent filtri va to'lov formasidagi mijozlar:
 * Admin2 → o'zi va Adminlar; Admin → o'zi va Admin2 lar; qolganlar → faqat o'zi.
 */
export function egaIdlari(user: AuthUser | null): string[] {
  if (!user?.id) return [];
  return Array.isArray(user.egalar) && user.egalar.length > 0 ? user.egalar : [user.id];
}

/** Bitta agent tanlanadigan joylar uchun standart (yangi sotuv, Klient, Foyda): Admin2 → asosiy Admin, qolganlar → o'zi */
export function egaId(user: AuthUser | null): string {
  return user?.egaId || user?.id || "";
}

// Vergul bilan ajratilgan Gazna_ID matnini massivga aylantirish
export function parseGaznaIds(raw?: string): string[] {
  return (raw || "").split(",").map(s => s.trim()).filter(Boolean);
}

// Foydalanuvchiga ko'rinadigan gaznalar: Admin/Admin2 → barchasi, boshqalar → o'ziga biriktirilgan (Gazna_ID)
export function gaznaForUser<T extends { Gazna_ID: string }>(user: AuthUser | null, gaznalar: T[]): T[] {
  if (!user) return [];
  if (adminKabi(user)) return gaznalar;
  const ids = user.gaznaIds || [];
  return gaznalar.filter(g => ids.includes(g.Gazna_ID));
}

// Foydalanuvchiga biriktirilgan omborlar (birinchisi — asosiy). Eski saqlangan sessiyada omborIds bo'lmasa —
// omborId dan olinadi (server /api/auth/me javobi kelguncha).
export function userOmborIds(user: AuthUser | null): string[] {
  if (!user) return [];
  if (Array.isArray(user.omborIds)) return user.omborIds.map(s => String(s).trim()).filter(Boolean);
  return (user.omborId || "").split(",").map(s => s.trim()).filter(Boolean);
}

// Ko'rinadigan omborlar cheklovi — Foydalanuvchi oynasida tanlangan omborlar, Admin/Admin2 uchun ham:
//  null — cheklov yo'q (Admin/Admin2 ga ombor tanlanmagan: barcha omborlar);
//  massiv — faqat shu omborlar (bo'sh — hech qaysi: Admin bo'lmagan va ombor biriktirilmagan foydalanuvchi).
// Admin2 ga ombor tanlanmagan bo'lsa server asosiy Adminning ro'yxatini beradi (lib/sessiya-server.ts).
export function omborCheklovi(user: AuthUser | null): string[] | null {
  if (!user) return [];
  const ids = userOmborIds(user);
  return adminKabi(user) && ids.length === 0 ? null : ids;
}

// Foydalanuvchiga ko'rinadigan omborlar (omborCheklovi bo'yicha)
export function omborForUser<T extends { Ombor_ID: string }>(user: AuthUser | null, omborlar: T[]): T[] {
  const ids = omborCheklovi(user);
  if (ids === null) return omborlar;
  return omborlar.filter(o => ids.includes(String(o.Ombor_ID || "").trim()));
}

// To'lovni TAHRIRLASHDA tanlash mumkin bo'lgan mijozlar: yangi to'lovdagilar ("o'ziniki" — egaIdlari), Admin/Admin2 ga
// qo'shimcha — to'lovni kiritgan agentniki va joriy mijozning agentiniki (boshqa agentning to'lovini tuzatayotganda).
// To'lovning JORIY mijozi har doim ro'yxatda (agenti almashgan bo'lsa ham nomi ko'rinsin).
export function tolovMijozlari<T extends { Mijoz_ID: string; Agent?: string }>(
  user: AuthUser | null, mijozlar: T[], tolov: { Mijoz_ID: string; Agent?: string } | null,
): T[] {
  if (!user || !tolov) return [];
  const s = (v: unknown) => String(v ?? "").trim();
  const joriyId = s(tolov.Mijoz_ID);
  const agentlar = new Set(egaIdlari(user).map(s));
  if (adminKabi(user)) {
    agentlar.add(s(tolov.Agent));
    agentlar.add(s(mijozlar.find(m => s(m.Mijoz_ID) === joriyId)?.Agent));
  }
  agentlar.delete("");
  return mijozlar.filter(m => s(m.Mijoz_ID) !== "" && (s(m.Mijoz_ID) === joriyId || agentlar.has(s(m.Agent))));
}

// Foydalanuvchiga ochiq oynalar (menyu manzillari, lib/oynalar.ts): Admin belgilagan Oynalar — Admin uchun ham;
// belgilanmagan (yoki eski saqlangan sessiyada maydon yo'q) — lavozim bo'yicha standart (Admin/Admin2 — Foydadan
// tashqari hammasi). Adminga faqat-Admin oynalari (Foydalanuvchi) har doim ochiq: o'zini bloklab qo'yolmaydi.
export function ruxsatliOynalar(user: AuthUser | null): string[] {
  if (!user) return [];
  const r: readonly unknown[] = Array.isArray(user.oynalar) ? user.oynalar : standartOynalar(user.lavozim);
  const ochiq = r.filter((h): h is string => oynaBeriladimi(h));
  if (!boshAdminmi(user.lavozim)) return ochiq;
  return OYNALAR.filter(o => o.faqatAdmin || ochiq.includes(o.href)).map(o => o.href);
}

// Sahifani ochish mumkinmi: manzil tegishli oynasiga keltiriladi (eng uzun mos — "/sotuv" ruxsati
// "/sotuv/tolov" ni ochmaydi). Hech qaysi oynaga tegishli bo'lmagan sahifalar — faqat Admin.
export function canAccess(user: AuthUser | null, path: string): boolean {
  if (!user) return false;
  const k = oynaKaliti(path);
  if (!k) return boshAdminmi(user.lavozim);
  return ruxsatliOynalar(user).includes(k);
}

// Foyda raqamlari (Bosh sahifa, Statistika, sotuv sahifasi, eski Ombor sahifasi) — faqat «Foyda» oynasi ochiq
// bo'lganlarga. Bu oyna hech qaysi standartga kirmaydi: Admin uni aniq belgilagan foydalanuvchigagina ochiladi.
export function foydaKorinadi(user: AuthUser | null): boolean {
  return canAccess(user, "/foyda");
}

// Kirgandan keyin yoki bosh sahifa yopiq bo'lsa ochiladigan oyna: Bosh sahifa → Sotuvlar → menyu tartibida
// birinchi ochiq oyna. Hech qaysi oyna ochiq bo'lmasa — null.
export function birinchiOyna(user: AuthUser | null): string | null {
  if (!user) return null;
  return ["/", "/sotuv", ...OYNALAR.map(o => o.href)].find(h => canAccess(user, h)) ?? null;
}
