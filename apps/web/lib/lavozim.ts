// Lavozimlar — YAGONA manba (server ham, brauzer ham import qiladi).
//
//   Admin  — bosh admin: barcha ma'lumot, barcha oynalar, foydalanuvchilarni boshqarish.
//   Admin2 — ma'lumot va amallar bo'yicha Admin bilan BIR XIL (barcha agentlar, omborlar, kassalar, foyda),
//            lekin qaysi oynalar ko'rinishini bosh Admin belgilaydi (lib/oynalar.ts). Foydalanuvchilarni
//            boshqara olmaydi — aks holda o'ziga qo'yilgan cheklovni o'zi olib tashlardi.
//   Qolganlar — faqat o'ziga tegishli ma'lumot.
//
// Shuning uchun ikki xil tekshiruv bor, aralashtirmang:
//   adminHuquqi(lavozim) — "barcha ma'lumotni ko'radimi?" (Admin va Admin2)
//   boshAdminmi(lavozim) — "hamma oynani ochadimi, foydalanuvchilarni boshqaradimi?" (faqat Admin)

export const ADMIN = "Admin";
export const ADMIN2 = "Admin2";

/** Foydalanuvchi formasidagi tartibda */
export const LAVOZIMLAR: readonly string[] = [ADMIN, ADMIN2, "Sotuvchi", "Omborchi", "Hisobchi"];

const t = (v: unknown) => String(v ?? "").trim();

export function boshAdminmi(lavozim: unknown): boolean {
  return t(lavozim) === ADMIN;
}

export function adminHuquqi(lavozim: unknown): boolean {
  const l = t(lavozim);
  return l === ADMIN || l === ADMIN2;
}
