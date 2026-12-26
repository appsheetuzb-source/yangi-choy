"use client";
// Sotuv formasi va sotuv sahifasi: mahsulotning HOZIRGI qoldig'i — sotuv qaysi ombordan ayirilsa, o'sha omborda.
// Hisob «Mahsulot va ombor» sahifasidagi bilan bir xil (lib/ombor-transfer.ts computeInvByOmbor, manbaOmbor).
import { useCallback, useEffect, useState } from "react";
import { fetchSheets, fetchSheetsYangi, type SheetData } from "./sheet-cache";
import { computeInvByOmbor, manbaOmbor, omborByAgent, shopWarehouseSet, type FoydalanuvchiLike } from "./ombor-transfer";
import { kutilayotganXaridlarAniq } from "./kutilayotgan-xarid";

// Xarid — «Omborga» belgisi uchun: xarid faqat «Omborga: Ha» bo'lsa omborga kiradi (lib/ombor-transfer.ts)
const JADVALLAR = ["Xarid_Savat", "Sotuv_Savat", "Sotuv_savat_dollar", "Foydalanuvchi", "Xarid"];

interface Hisob { inv: Record<string, Record<string, number>>; shop: Set<string>; agentOmbor: Record<string, string> }

async function hisobla(rr: Record<string, SheetData>): Promise<Hisob | null> {
  // Birortasi to'liq kelmasa — noto'g'ri raqam ko'rsatilmaydi
  if (!JADVALLAR.every(k => rr[k]?.headers?.length && !rr[k].error)) return null;
  const users = (rr["Foydalanuvchi"].data || []) as FoydalanuvchiLike[];
  const shop = shopWarehouseSet(users);
  const kutilayotgan = await kutilayotganXaridlarAniq(rr["Xarid_Savat"].data, rr["Xarid"].data);
  const { inv } = computeInvByOmbor(rr["Xarid_Savat"].data, rr["Sotuv_Savat"].data, rr["Sotuv_savat_dollar"].data, shop, kutilayotgan);
  return { inv, shop, agentOmbor: omborByAgent(users) };
}

/**
 * faol=false bo'lsa hech narsa yuklanmaydi. yangila yoki yangila2 o'zgarsa (masalan forma qayta ochilganda) qayta hisoblanadi;
 * bular har renderda yangi massiv/obyekt bo'lmasin — aks holda to'xtovsiz qayta yuklanadi.
 * Avval keshdagi bilan darhol ko'rsatiladi, keyin 90 soniyadan eski jadvallar serverdan olinib, aniq raqam bilan almashtiriladi.
 */
export function useQoldiq(faol: boolean, yangila?: unknown, yangila2?: unknown) {
  const [h, setH] = useState<Hisob | null>(null);
  useEffect(() => {
    if (!faol) return;
    let tirik = true;
    fetchSheets(JADVALLAR)
      .then(async rr => { const x = tirik ? await hisobla(rr) : null; if (x && tirik) setH(x); })
      .then(() => fetchSheetsYangi(JADVALLAR))
      .then(async rr => { const x = tirik ? await hisobla(rr) : null; if (x && tirik) setH(x); })
      .catch(() => {});
    return () => { tirik = false; };
  }, [faol, yangila, yangila2]);

  /** Shu agent sotganda mahsulot ayiriladigan ombordagi qoldiq; hisob tayyor bo'lmasa — undefined */
  const manbada = useCallback((agentId: string, mahsulotId: string, mahsulotOmbori: string | undefined): number | undefined => {
    if (!h || !mahsulotId) return undefined;
    const o = manbaOmbor(h.agentOmbor[agentId], h.shop, String(mahsulotOmbori || "").trim());
    return h.inv[o || "__none__"]?.[mahsulotId] ?? 0;
  }, [h]);

  /** Aniq ombordagi qoldiq (saqlangan sotuv qatori — Ombor_ID dan ayirilgan) */
  const omborda = useCallback((omborId: string | undefined, mahsulotId: string): number | undefined => {
    if (!h || !mahsulotId) return undefined;
    return h.inv[String(omborId || "").trim() || "__none__"]?.[mahsulotId] ?? 0;
  }, [h]);

  return { tayyor: !!h, manbada, omborda };
}
