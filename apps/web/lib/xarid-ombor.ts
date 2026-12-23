// Prixod: xarid qaysi omborga tushadi (Xarid_Savat.Ombor_ID — kirim, lib/ombor-transfer.ts computeInvByOmbor).
// Foydalanuvchiga belgilangan ombor ko'rsatiladi; bir nechta bo'lsa — tanlanadi (app/xarid, app/xarid/[id]).
import { omborForUser, userOmborIds, type AuthUser } from "./auth";

interface OmborLike { Ombor_ID: string }
const t = (v: unknown) => String(v ?? "").trim();

/**
 * Prixodda tanlanadigan omborlar — foydalanuvchi ko'radiganlari (Admin ham: lib/auth.ts omborCheklovi).
 * Ombori biriktirilmagan oddiy foydalanuvchiga — hammasi: Prixod umumiy oyna, xarid omborsiz qolmasin.
 */
export function xaridOmborlari<T extends OmborLike>(user: AuthUser | null, omborlar: T[]): T[] {
  const k = omborForUser(user, omborlar);
  if (k.length === 0) return omborlar;
  // Foydalanuvchiga belgilangan tartibda: 1-ombor (asosiy) ro'yxat boshida
  const tartib = userOmborIds(user), o = (x: T) => { const i = tartib.indexOf(t(x.Ombor_ID)); return i < 0 ? tartib.length : i; };
  return [...k].sort((a, b) => o(a) - o(b));
}

/**
 * Yangi xarid uchun standart ombor: foydalanuvchining birinchi (asosiy) ombori; tanlanmagan bo'lsa (cheklovsiz Admin) —
 * mahsulotlar eng ko'p biriktirilgan ombor (avval xarid har doim mahsulotning o'z omboriga tushardi).
 */
export function standartXaridOmbori(user: AuthUser | null, tanlov: OmborLike[], mahsulotlar: { Ombor_ID?: string }[]): string {
  const ids = tanlov.map(o => t(o.Ombor_ID)).filter(Boolean);
  const oziniki = userOmborIds(user).find(id => ids.includes(id));
  if (oziniki) return oziniki;
  const soni = new Map<string, number>();
  for (const m of mahsulotlar) { const o = t(m.Ombor_ID); if (ids.includes(o)) soni.set(o, (soni.get(o) || 0) + 1); }
  let eng = "";
  for (const [o, n] of soni) if (!eng || n > (soni.get(eng) || 0)) eng = o;
  return eng || ids[0] || "";
}

/** Saqlangan xarid qatorlarining ombori: eng ko'p uchraydigani va barcha xillari (ko'p uchraganidan boshlab) */
export function savatOmbori(rows: { Ombor_ID?: string }[]): { asosiy: string; hammasi: string[] } {
  const soni = new Map<string, number>();
  for (const r of rows) { const o = t(r.Ombor_ID); if (o) soni.set(o, (soni.get(o) || 0) + 1); }
  const hammasi = [...soni.keys()].sort((a, b) => (soni.get(b) || 0) - (soni.get(a) || 0));
  return { asosiy: hammasi[0] || "", hammasi };
}

/**
 * Savatdagi mahsulotlardan o'z ombori xarid omboridan farq qiladiganlari: sotuvda (do'kon sotuvchisidan boshqa) qoldiq
 * mahsulotning o'z omboridan ayiriladi — omborlar bo'yicha qoldiq bir-biriga mos kelmay qolishi mumkin.
 */
export function boshqaOmborlilar(
  rows: { Mahsulot_ID: string; Ombor_ID?: string }[], mahsulot: Record<string, { Ombor_ID?: string } | undefined>, xaridOmbori: (r: { Ombor_ID?: string }) => string,
): { soni: number; omborlar: string[] } {
  const omborlar: string[] = []; let soni = 0;
  for (const r of rows) {
    if (!r.Mahsulot_ID) continue;
    const oz = t(mahsulot[r.Mahsulot_ID]?.Ombor_ID), x = t(xaridOmbori(r));
    if (oz && x && oz !== x) { soni++; if (!omborlar.includes(oz)) omborlar.push(oz); }
  }
  return { soni, omborlar };
}
