// Savati bor hujjatni (sotuv, prixod) tahrirlash va o'chirish. Tahrirda savat yangi ID bilan qayta yozilib, eski qatorlari o'chiriladi:
// ekran eskirgan yoki oldingi saqlash yarim yo'lda uzilgan bo'lsa, mahsulotlar ikki marta yozilib qolmasligi (mijoz qarzi va
// ombor ham ikki baravar bo'lardi) shu yerda ta'minlanadi.
import { afterWrite } from "@/lib/sheet-cache";

type Qator = Record<string, string>;

/**
 * Shu oynadan boshlanib, oxiriga yetmagan saqlash tegib ulgurgan qatorlar: ID → bazadagi qatori (o'chirilayotgan) yoki
 * null (yangi yozilayotgan). Oyna ochilganda bo'shatiladi. «Saqlash» qayta bosilganda shu qatorlar begona o'zgarish
 * hisoblanmaydi — saqlash to'xtagan joyidan to'g'ri tugaydi.
 */
export type Urinish = Map<string, Qator | null>;

const idsi = (q: object, idColumn: string) => String((q as Qator)[idColumn] ?? "").trim();
const son = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
const teng = (x: unknown, y: unknown) => { const a = String(x ?? ""), b = String(y ?? ""); return a === b || (a !== "" && b !== "" && son(a) === son(b)); };
/** Ekrandagi qator bazadagidekmi — faqat berilgan ustunlar bo'yicha */
const bazadagidek = (a: Qator, b: Qator | undefined, ustunlar: string[]) => !!b && ustunlar.every(k => !(k in b) || teng(a[k], b[k]));

/** Hujjatning savati keshdan emas, BAZADAN. O'qib bo'lmasa — null (bo'sh savat bilan adashtirilmasin). */
export async function savatOqi(sheet: string, egaUstuni: string, egaId: string): Promise<Qator[] | null> {
  try {
    const q = new URLSearchParams({ range: sheet, filterColumn: egaUstuni, filterValue: egaId });
    const r = await (await fetch(`/api/sheets?${q}`, { cache: "no-store" })).json() as { headers?: string[]; data?: Qator[] };
    return r.headers?.length ? r.data || [] : null;
  } catch {
    return null;
  }
}

/**
 * Tahrirni saqlashdan OLDIN: oyna ochilgandan beri savat bazada o'zgarmaganmi. O'zgarmagan bo'lsa — har jadvalning bazadagi
 * qatorlari; aks holda null: sababini o'zi aytadi, `yangila` ekranga yangi holatni yuklaydi, chaqiruvchi hech narsa yozmaydi.
 * «Berildi» belgisi (Check) va qator izohi solishtirilmaydi — chaqiruvchi ularni bazadagi qatordan oladi.
 */
export async function savatTekshir(egaUstuni: string, egaId: string, jadvallar: { sheet: string; idColumn: string; ochilgandagi: object[] }[],
  urinish: Urinish, yangila: () => void): Promise<Qator[][] | null> {
  const bazada: Qator[][] = [];
  for (const q of await Promise.all(jadvallar.map(j => savatOqi(j.sheet, egaUstuni, egaId)))) {
    if (!q) { alert("Saqlanmadi: internet aloqasini tekshirib, qayta urinib ko'ring."); return null; }
    bazada.push(q);
  }
  const ozgargan = jadvallar.some(({ idColumn, ochilgandagi }, i) => {
    const begona = (q: object) => !urinish.has(idsi(q, idColumn));
    const hozir = bazada[i].filter(begona), asl = (ochilgandagi as Qator[]).filter(begona), b = new Map(hozir.map(q => [idsi(q, idColumn), q]));
    return hozir.length !== asl.length || asl.some(a => !bazadagidek(a, b.get(idsi(a, idColumn)), Object.keys(a).filter(k => k !== "Check" && k !== "Izoh")));
  });
  if (!ozgargan) return bazada;
  jadvallar.forEach(j => afterWrite(j.sheet));
  yangila();
  alert("Saqlanmadi: mahsulotlar ro'yxati bazada boshqacha — uni shu orada boshqa foydalanuvchi o'zgartirgan yoki oldingi saqlash uzilib qolgan.\n\nYangi holati yuklandi: oynani yopib, qayta oching.");
  return null;
}

const QATOR_USTUNLARI: Record<string, string[]> = {
  Sotuv_Savat: ["Mahsulot_ID", "Soni", "Som_Narx"], Sotuv_savat_dollar: ["Mahsulot_ID", "Soni", "Narx"],
  Xarid_Savat: ["Mahsulot_ID", "Soni", "Narxi", "Narx_som", "Foiz"],
};

/**
 * Savat qatorini JOYIDA tuzatishdan oldin: mahsuloti, soni yoki narxi bazada ekrandagidan boshqacha (yoki o'chirilgan) qatorlar.
 * Ularni shu orada boshqa foydalanuvchi o'zgartirgan — eskirgan ekrandagi son uning tuzatishini bosib ketmasin.
 * `egaUstuni` — qatorlarni bazadan qaysi ustun bo'yicha o'qish (bitta qatorda o'zining ID'si). O'qib bo'lmasa — null.
 */
export async function eskirganlari<T extends object>(sheet: string, idColumn: string, egaUstuni: string, qatorlar: T[]): Promise<T[] | null> {
  if (!qatorlar.length) return [];
  const bazada = await savatOqi(sheet, egaUstuni, idsi(qatorlar[0], egaUstuni));
  if (!bazada) return null;
  const b = new Map(bazada.map(q => [idsi(q, idColumn), q]));
  return qatorlar.filter(q => !bazadagidek(q as Qator, b.get(idsi(q, idColumn)), QATOR_USTUNLARI[sheet]));
}

/**
 * Savatni almashtiradi: AVVAL yangi qatorlar (bitta so'rovda), KEYIN eskilari o'chiriladi — server yangilarini qabul qilmasa
 * yoki internet uzilsa, mahsulotlar bazadan yo'qolib qolmaydi. Birinchi xatoda to'xtaydi va false qaytaradi: chaqiruvchi
 * oynani ochiq qoldirib, qayta urinishni so'raydi.
 */
export async function savatAlmashtir(jadvallar: { sheet: string; idColumn: string; eski: Qator[]; yangi: Record<string, string | number>[] }[],
  urinish: Urinish = new Map()): Promise<boolean> {
  const yoz = async (method: "DELETE" | "POST", body: object) => {
    const res = await fetch("/api/sheets", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error("savat yozilmadi");
  };
  try {
    for (const { sheet, idColumn, yangi } of jadvallar) {
      if (!yangi.length) continue;
      yangi.forEach(q => urinish.set(idsi(q, idColumn), null));
      await yoz("POST", { sheet, rows: yangi });
    }
    for (const { sheet, idColumn, eski } of jadvallar) for (const q of eski) {
      const idValue = idsi(q, idColumn);
      if (!idValue) continue;   // ID'siz qatorni server o'chira olmaydi — saqlash shunda to'xtab, har bosishda savat ko'paymasin
      if (!urinish.has(idValue)) urinish.set(idValue, q);
      await yoz("DELETE", { sheet, idColumn, idValue });
    }
    return true;
  } catch {
    return false;
  } finally {
    jadvallar.forEach(j => afterWrite(j.sheet));
  }
}
