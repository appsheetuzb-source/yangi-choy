// Prixod «Omborga» belgisi — brauzer tomoni: omborga hali KIRMAGAN («Omborga: Yo'q») xaridlar (Xarid keshi Xarid_Savat'dan
// eskiroq bo'lsa ham to'g'ri) va belgini yozish. Qoidaning o'zi lib/ombor-transfer.ts da (xaridOmborgaKirgan).
import { afterWrite, fetchSheetTarmoqdan } from "./sheet-cache";
import { belgiYoz } from "./belgi";
import { kutilayotganXaridlar, OMBOR_BELGI } from "./ombor-transfer";

type Qator = Record<string, unknown>;
const tr = (v: unknown) => String(v ?? "").trim();

// Serverdan yangidan o'qilgan Xarid'da ham sarlavhasi yo'q savat qatorlari (egasiz) — har hisobda qayta so'ralmaydi
const egasizlar = new Set<string>();

/**
 * Xarid_Savat qatorining xaridi Xarid nusxasida topilmasa — Xarid keshi eskiroq: masalan boshqa qurilmada hozirgina
 * qo'shilgan yangi xarid (savat yangidan o'qilgan, Xarid esa yarim soatgacha eski keshdan). Uning «Omborga» belgisi
 * noma'lum — mahsulotlari omborga qo'shib yuborilmasin: Xarid serverdan yangidan o'qiladi. Shunda ham topilmasa —
 * egasiz qator, avvalgidek hisoblanadi. Xarid o'qilmasa (tarmoq) — qo'lidagi nusxa bilan, keyingi safar yana uriniladi
 * (keshdagi nusxa o'chirilmaydi — boshqa sahifalar u bilan ishlayveradi).
 */
export async function kutilayotganXaridlarAniq(
  savat: Qator[] | undefined | null,
  xaridlar: Qator[] | undefined | null,
): Promise<Set<string>> {
  const bor = new Set((xaridlar || []).map(x => tr(x.Xarid_ID)));
  const nomalum = new Set<string>();
  for (const r of savat || []) {
    const id = tr(r.Xarid_ID);
    if (id && !bor.has(id) && !egasizlar.has(id)) nomalum.add(id);
  }
  if (!nomalum.size) return kutilayotganXaridlar(xaridlar);
  const yangi = await fetchSheetTarmoqdan("Xarid").catch(() => null);
  if (!yangi || yangi.error || !yangi.headers?.length) return kutilayotganXaridlar(xaridlar);
  const yangiIdlar = new Set((yangi.data as Qator[]).map(x => tr(x.Xarid_ID)));
  nomalum.forEach(id => { if (!yangiIdlar.has(id)) egasizlar.add(id); });
  return kutilayotganXaridlar(yangi.data as Qator[]);
}

/**
 * «Omborga» belgisini yozadi: Ha — xarid mahsulotlari omborga qo'shiladi, Yo'q — qo'shilmaydi. Saqlanmasa — false
 * (tugma holati o'zgarmasin). Xarid keshi har holda tozalanadi: qoldiq sahifalari (mahsulot, omborlar, sotuvdagi
 * «Bor: N») eski belgi bilan hisoblamasin. «Akt sverka» belgisiga tegilmaydi — u pul hisob-kitobi uchun.
 */
export async function omborBelgisiniYoz(xaridId: string, ha: boolean): Promise<boolean> {
  const qiymat = ha ? "TRUE" : "FALSE";
  const saqlandi = await belgiYoz("Xarid", "Xarid_ID", xaridId, { [OMBOR_BELGI]: qiymat });
  afterWrite("Xarid");
  if (saqlandi) {
    const vaqt = Date.now();
    yangiBelgilar.forEach((b, id) => { if (vaqt - b.vaqt > 5 * 60_000) yangiBelgilar.delete(id); });
    yangiBelgilar.set(tr(xaridId), { qiymat, vaqt });
    window.dispatchEvent(new CustomEvent(OMBOR_HODISA, { detail: { xaridId: tr(xaridId), qiymat } }));
  }
  return saqlandi;
}

// Shu qurilmada hozirgina saqlangan «Omborga» belgilari. Belgi yozilayotganda boshqa sahifaga o'tilsa (u keshdagi eski nusxani
// olib ulgurgan) yoki sahifa shu payt jim yangilanayotgan bo'lsa (yozuvdan OLDIN ketgan o'qish javobi keyin keladi) — ekranda
// eski belgi qaytib qolardi. Ochiq sahifa hodisa bilan yangilanadi (omborBelgisiniKuzat), yozuvdan oldin boshlangan o'qish
// natijasiga esa omborBelgilariBilan qo'yiladi.
const OMBOR_HODISA = "yc:omborga-belgi";
const yangiBelgilar = new Map<string, { qiymat: string; vaqt: number }>();

/** `boshlandi` dan keyin (o'qish yo'lda turganda) shu qurilmada saqlangan belgilar — o'qilgan xaridlarga qo'yiladi */
export function omborBelgilariBilan<T extends object>(xaridlar: T[], boshlandi: number): T[] {
  const yangi = new Map([...yangiBelgilar].filter(([, b]) => b.vaqt >= boshlandi));
  if (!yangi.size) return xaridlar;
  return xaridlar.map(x => {
    const b = yangi.get(tr((x as Qator).Xarid_ID));
    return b ? { ...x, [OMBOR_BELGI]: b.qiymat } : x;
  });
}

/** Ochiq sahifa: belgi boshqa joyda saqlanganda (masalan oldingi sahifada bosilib, javobi kelmasdan o'tib ketilgan). Obunani bekor qiladi. */
export function omborBelgisiniKuzat(yangila: (xaridId: string, qiymat: string) => void): () => void {
  const h = (e: Event) => { const d = (e as CustomEvent<{ xaridId: string; qiymat: string }>).detail; yangila(d.xaridId, d.qiymat); };
  window.addEventListener(OMBOR_HODISA, h);
  return () => window.removeEventListener(OMBOR_HODISA, h);
}
