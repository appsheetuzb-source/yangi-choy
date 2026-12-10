import { OYNALAR, STANDART_OYNALAR, oynaKaliti, oynaBeriladimi } from "./oynalar";

export interface AuthUser {
  id: string;
  nomi: string;
  lavozim: string; // "Admin" | "Sotuvchi" | "Omborchi" | ...
  pochta: string;
  omborId?: string; // asosiy (birinchi) biriktirilgan ombor ID
  omborIds?: string[]; // foydalanuvchiga biriktirilgan BARCHA omborlar (birinchisi — asosiy)
  gaznaIds?: string[]; // foydalanuvchiga biriktirilgan gazna ID'lari
  // Admin belgilagan ko'rinadigan oynalar (menyu manzillari, lib/oynalar.ts). null/yo'q — lavozim bo'yicha standart
  oynalar?: string[] | null;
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

export function isAdmin(user: AuthUser | null) {
  return user?.lavozim === "Admin";
}

export function isSotuvchi(user: AuthUser | null) {
  return user?.lavozim === "Sotuvchi";
}

// Vergul bilan ajratilgan Gazna_ID matnini massivga aylantirish
export function parseGaznaIds(raw?: string): string[] {
  return (raw || "").split(",").map(s => s.trim()).filter(Boolean);
}

// Foydalanuvchiga ko'rinadigan gaznalar: Admin → barchasi, boshqalar → o'ziga biriktirilgan (Gazna_ID)
export function gaznaForUser<T extends { Gazna_ID: string }>(user: AuthUser | null, gaznalar: T[]): T[] {
  if (!user) return [];
  if (user.lavozim === "Admin") return gaznalar;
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

// Foydalanuvchiga ko'rinadigan omborlar: Admin → barchasi, boshqalar → faqat o'ziga biriktirilganlar
export function omborForUser<T extends { Ombor_ID: string }>(user: AuthUser | null, omborlar: T[]): T[] {
  if (!user) return [];
  if (user.lavozim === "Admin") return omborlar;
  const ids = userOmborIds(user);
  return omborlar.filter(o => ids.includes(String(o.Ombor_ID || "").trim()));
}

// Foydalanuvchiga ochiq oynalar (menyu manzillari, lib/oynalar.ts): Admin — hammasi; Oynalar belgilanmagan
// (yoki eski saqlangan sessiyada maydon yo'q) — lavozim bo'yicha standart, ya'ni avvalgi holat.
export function ruxsatliOynalar(user: AuthUser | null): string[] {
  if (!user) return [];
  if (isAdmin(user)) return OYNALAR.map(o => o.href);
  const r: readonly unknown[] = Array.isArray(user.oynalar) ? user.oynalar : STANDART_OYNALAR;
  return r.filter((h): h is string => oynaBeriladimi(h));
}

// Sahifani ochish mumkinmi: manzil tegishli oynasiga keltiriladi (eng uzun mos — "/sotuv" ruxsati
// "/sotuv/tolov" ni ochmaydi). Hech qaysi oynaga tegishli bo'lmagan sahifalar — faqat Admin.
export function canAccess(user: AuthUser | null, path: string): boolean {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const k = oynaKaliti(path);
  return !!k && ruxsatliOynalar(user).includes(k);
}

// Kirgandan keyin yoki bosh sahifa yopiq bo'lsa ochiladigan oyna: Bosh sahifa → Sotuvlar → menyu tartibida
// birinchi ochiq oyna. Hech qaysi oyna ochiq bo'lmasa — null.
export function birinchiOyna(user: AuthUser | null): string | null {
  if (!user) return null;
  return ["/", "/sotuv", ...OYNALAR.map(o => o.href)].find(h => canAccess(user, h)) ?? null;
}
