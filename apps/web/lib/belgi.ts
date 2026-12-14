// Bazaga FAQAT o'zgargan ustunlarni yozish: bir bosishda qo'yiladigan belgilar (akt «Ha/Yo'q», sotuvni «Tasdiqlash»,
// mahsulot «Berildi», mahsulot narxi) va tahrir oynalari.
import { ustunYozildi } from "@/lib/sheet-cache";

/**
 * AKT belgisi «Ha» mi. Bazada "True", "true" va Sheets davridan qolgan "TRUE" aralash — uchalasi ham «Ha».
 * («Berildi» belgisi boshqacha o'qiladi: "FALSE" bo'lmasa — berilgan.)
 */
export function belgiHa(v: unknown): boolean {
  return String(v ?? "").trim().toUpperCase() === "TRUE";
}

/**
 * Bazaga FAQAT berilgan ustunlarni yozadi. Butun qator yozilsa, ekran ochiq turganda boshqa foydalanuvchi
 * shu qatorga kiritgan tuzatish (summa, izoh, mijoz) eskisi bilan bosib ketilardi.
 * Saqlanmasa (server rad etsa yoki internet uzilsa) — false: tugma holati o'zgarmasligi kerak.
 * Foydalanuvchiga xabarni SaveToast o'zi chiqaradi.
 */
export async function belgiYoz(sheet: string, idColumn: string, idValue: string, ustunlar: Record<string, string>): Promise<boolean> {
  try {
    const res = await fetch("/api/sheets", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheet, idColumn, idValue, row: ustunlar }),
    });
    if (res.ok) ustunYozildi(sheet, idColumn, idValue, ustunlar);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Tahrir oynasida haqiqatan O'ZGARTIRILGAN maydonlar (oyna ochilgandagi qatorga nisbatan) — bazaga faqat shular yoziladi.
 * Aks holda oyna ochiq turganda boshqa foydalanuvchi tuzatgan narx, balans yoki agent eskisiga qaytib ketardi.
 */
export function ozgarganlar<T extends object>(ochilgandagi: T, forma: Partial<T>): Partial<T> {
  const asl = ochilgandagi as Record<string, unknown>;
  return Object.fromEntries(Object.entries(forma).filter(([k, v]) => String(v ?? "") !== String(asl[k] ?? ""))) as Partial<T>;
}

const son = (v: unknown) => parseFloat(String(v || "0").replace(/\s/g, "").replace(",", ".")) || 0;
const PUL_SON = ["Som", "Dollar", "Summa", "Summa_dollar", "Dollar_Kursi"], PUL_MATN = ["Valyuta", "Gazna_ID", "Gazna_dollar_ID"], SANA = ["Sana", "Oy", "Yil"];

/**
 * To'lov tahririda bazaga yoziladigan ustunlar. Summa, valyuta, kurs va kassa bir-biriga bog'liq: bittasi o'zgarsa hammasi birga
 * yoziladi, hech biri o'zgarmasa (faqat izoh yoki sana tuzatilgan) pulga tegilmaydi — shu orada boshqa foydalanuvchi to'g'rilagan
 * summa eskisiga qaytib ketmaydi. Sana, oy va yil ham birga. Bo'sh summa bilan "0" — bir xil.
 */
export function tolovOzgarishi<T extends object>(ochilgandagi: T, forma: Partial<T>): Partial<T> {
  const a = ochilgandagi as Record<string, unknown>, f = forma as Record<string, unknown>;
  const farqli = (k: string) => k in f && (PUL_SON.includes(k) ? Math.abs(son(a[k]) - son(f[k])) > 0.005 : String(a[k] ?? "") !== String(f[k] ?? ""));
  const guruhlar = [[...PUL_SON, ...PUL_MATN], SANA];
  return Object.fromEntries(Object.entries(f).filter(([k]) => (guruhlar.find(g => g.includes(k)) || [k]).some(farqli))) as Partial<T>;
}
