"use client";

import { fetchSheet, fetchSheetWhere, afterWrite } from "@/lib/sheet-cache";
import { useEffect, useState, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { birlikOf, miqdor3 } from "@/lib/birlik";
import { useAuth } from "@/lib/AuthContext";
import { userOmborIds, adminKabi } from "@/lib/auth";
import OmborBiriktirilmagan from "@/components/OmborBiriktirilmagan";
import { belgiYoz } from "@/lib/belgi";
import { readOmbor2, shopWarehouseSet, xaridOmborgaKirgan, type FoydalanuvchiLike } from "@/lib/ombor-transfer";

interface Mahsulot {
  Mahsulot_ID: string; Nomi: string; Rasm: string;
  Sotuv_som: string; Sotuv_dollar: string;
  Tan_som: string; Tan_dollar: string;
  Kg: string; Birlik?: string; Ombor_ID: string;
}
interface XaridSavat {
  X_Savat: string; Sana: string; Mahsulot_ID: string; Xarid_ID: string;
  Soni: string; Narxi: string; Narx_som: string; Summa_Som: string; Ombor_ID?: string;
}
interface Xarid { Xarid_ID: string; Taminotchi_ID: string; Sana: string; Sotuv_Raqami?: string; Akt_sverka?: string; Omborga?: string; }
interface Taminotchi { Taminotchi_ID: string; Ism: string; }
interface SotuvSavatRow {
  Savat_ID: string; Sotuv_ID: string; Mahsulot_ID: string;
  Soni: string; Som_Narx: string; Summa_som: string; Ombor_ID?: string;
}
interface SotuvSavatDollarRow {
  Savat_ID: string; Sotuv_ID: string; Mahsulot_ID: string;
  Soni: string; Narx: string; Summa: string; Ombor_ID?: string;
}
interface Sotuv { Sotuv_ID: string; Sana: string; Mijoz_ID: string; }
interface Mijoz { Mijoz_ID: string; Ism: string; }

type PriceField = "Sotuv_som" | "Sotuv_dollar" | "Tan_som" | "Tan_dollar";

interface TxRow {
  id: string;
  sana: string;
  vaqt: string;
  manba: string;
  manbaType: "taminotchi" | "mijoz";
  izoh: string;
  kirim: number;
  chiqim: number;
  sortKey: string;
  valyuta: "som" | "dollar";
  linkId: string;
  linkType: "xarid" | "sotuv";
  narxSom: number;
  narxDollar: number;
  summaSom: number;
  summaDollar: number;
  qty: number;          // xom miqdor (Soni) — view bo'yicha kirim/chiqimga taqsimlash uchun
  srcOmbor: string;     // manba ombor (Ombor_ID)
  destOmbor: string;    // qabul ombor (Ombor_2) — faqat transferda
  kutilmoqda?: boolean; // xarid «Omborga: Yo'q» — omborga hali qo'shilmagan (lib/ombor-transfer.ts xaridOmborgaKirgan)
  ichki?: boolean;      // shu ko'rinishdagi omborlar orasida ko'chirish juftligi (chiqim + qabul) — qoldiqqa ta'siri 0
}

function num(v: string | number | undefined) {
  return parseFloat(String(v || "0").replace(/\s/g, "").replace(",", ".")) || 0;
}
function fmtNum(v: number) {
  return v.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}
// Dona mahsulotda butun bo'lmagan miqdor (2,5 dona; 1 blok = 12,5 dona) — qoldiqdagi «,5» shunday qatorlardan
function kasrmi(v: number) { return Math.abs(v - Math.round(v)) > 1e-6; }
function fmtSom(v: number) { return v ? v.toLocaleString("ru-RU") + " so'm" : "—"; }
function fmtUsd(v: number) {
  return v ? "$" + v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
}
function parseSana(s: string) {
  if (!s || !s.includes(".")) return null;
  const [dd, mm, yyyy] = s.split(".");
  return new Date(Number(yyyy), Number(mm) - 1, Number(dd));
}
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function inRange(sana: string, from: string, to: string) {
  const d = parseSana(sana);
  if (!d) return false;
  if (from) { const f = new Date(from); f.setHours(0,0,0,0); if (d < f) return false; }
  if (to)   { const t = new Date(to);   t.setHours(23,59,59,999); if (d > t) return false; }
  return true;
}
function uniq(values: Array<string | undefined>) {
  return Array.from(new Set(values.map(v => String(v || "").trim()).filter(Boolean)));
}
// ID lar bo'yicha fetch — ko'p ID bo'lsa URL juda uzun bo'lib xato bermasligi uchun
// parallel bo'laklarga bo'lib yuboramiz (tez qoladi, ishonchli bo'ladi).
async function fetchWhereChunked(range: string, column: string, ids: string[], chunk = 150): Promise<{ data: unknown[] }> {
  if (!ids.length) return { data: [] };
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += chunk) parts.push(ids.slice(i, i + chunk));
  const results = await Promise.all(parts.map(p => fetchSheetWhere(range, column, p)));
  return { data: results.flatMap(r => (r.data || []) as unknown[]) };
}

export default function MahsulotDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = adminKabi(user);
  // Biriktirilgan BARCHA omborlar (bir nechta bo'lishi mumkin)
  const myOmborsKey = userOmborIds(user).join(",");

  const [mahsulot, setMahsulot]       = useState<Mahsulot | null>(null);
  const [txAll, setTxAll]             = useState<TxRow[]>([]);
  const [shopWH, setShopWH]           = useState<Set<string>>(new Set()); // do'kon omborlari (Foydalanuvchi'dan)
  const [omborNomi, setOmborNomi]     = useState<Record<string, string>>({});
  const [avgSotuvSom, setAvgSotuvSom] = useState(0);
  const [avgSotuvUsd, setAvgSotuvUsd] = useState(0);
  const [loading, setLoading]         = useState(true);
  const [imgErr, setImgErr]     = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const yuborilganNarx = useRef<Partial<Record<PriceField, string | null>>>({});   // serverga oxirgi yuborilgan narx (javobi hali kelmagan bo'lishi mumkin); null — saqlangani noma'lum
  const [prices, setPrices]     = useState<Record<PriceField, string>>({
    Sotuv_som: "", Sotuv_dollar: "", Tan_som: "", Tan_dollar: "",
  });
  const [saving, setSaving] = useState<PriceField | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo]     = useState(todayISO());
  const [q, setQ] = useState("");
  const [faqatKasr, setFaqatKasr] = useState(false);   // «Harakatlar»: faqat kasr miqdorli qatorlar (dona mahsulotda)

  useEffect(() => { const c = () => setIsMobile(window.innerWidth < 768); c(); window.addEventListener("resize", c); return () => window.removeEventListener("resize", c); }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      fetchSheetWhere("Mahsulot", "Mahsulot_ID", id),
      fetchSheetWhere("Xarid_Savat", "Mahsulot_ID", id),
      fetchSheetWhere("Sotuv_Savat", "Mahsulot_ID", id),
      fetchSheetWhere("Sotuv_savat_dollar", "Mahsulot_ID", id),
      fetchSheet("Foydalanuvchi"),
      fetchSheet("Ombor"),
    ]).then(async ([mRes, xsRes, ssRes, ssdRes, fRes, oRes]) => {
      const shopWHlocal = shopWarehouseSet((fRes.data as FoydalanuvchiLike[]) || []);
      setShopWH(shopWHlocal);
      {
        const nm: Record<string, string> = {};
        ((oRes.data || []) as Record<string, string>[]).forEach(o => {
          const oid = String(o.Ombor_ID || "").trim();
          if (oid) nm[oid] = String(o.Nomi || "").trim() || oid;
        });
        setOmborNomi(nm);
      }
      // Transfer = Ombor_2 do'kon ombori bo'lsa (legacy " Ombor_2"=Asosiy — transfer EMAS, oddiy sotuv)
      const isTransfer = (r: Record<string, unknown>) => { const d = readOmbor2(r); return !!d && shopWHlocal.has(d); };
      const m = (mRes.data as Mahsulot[])[0] || null;
      setMahsulot(m);
      if (m) setPrices({
        Sotuv_som: m.Sotuv_som || "", Sotuv_dollar: m.Sotuv_dollar || "",
        Tan_som: m.Tan_som || "", Tan_dollar: m.Tan_dollar || "",
      });

      const xaridIds = uniq((xsRes.data as XaridSavat[]).map(r => r.Xarid_ID));
      const sotuvIds = uniq([
        ...(ssRes.data as SotuvSavatRow[]).map(r => r.Sotuv_ID),
        ...(ssdRes.data as SotuvSavatDollarRow[]).map(r => r.Sotuv_ID),
      ]);
      const [xRes, sotRes] = await Promise.all([
        fetchWhereChunked("Xarid", "Xarid_ID", xaridIds),
        fetchWhereChunked("Sotuv", "Sotuv_ID", sotuvIds),
      ]);
      const taminotchiIds = uniq((xRes.data as Xarid[]).map(x => x.Taminotchi_ID));
      const mijozIds = uniq((sotRes.data as Sotuv[]).flatMap(s => {
        const raw = s.Mijoz_ID || "";
        return raw.includes(".") ? [raw, raw.split(".")[1]] : [raw];
      }));
      const [tRes, mijRes] = await Promise.all([
        fetchWhereChunked("Taminotchi", "Taminotchi_ID", taminotchiIds),
        fetchWhereChunked("Mijozlar", "Mijoz_ID", mijozIds),
      ]);

      const xaridMap: Record<string, Xarid> = {};
      (xRes.data as Xarid[]).forEach(x => { xaridMap[x.Xarid_ID] = x; });
      const taminotchiMap: Record<string, string> = {};
      (tRes.data as Taminotchi[]).forEach(t => { taminotchiMap[t.Taminotchi_ID] = t.Ism; });
      const sotuvMap: Record<string, Sotuv> = {};
      (sotRes.data as Sotuv[]).forEach(s => { sotuvMap[s.Sotuv_ID] = s; });
      const mijozMap: Record<string, string> = {};
      (mijRes.data as Mijoz[]).forEach(m => { mijozMap[m.Mijoz_ID] = m.Ism; });

      function getMijozNomi(s: Sotuv) {
        // Mijoz_ID "Sotuv_ID.Mijoz_ID" formatida keladi
        const rawId = s.Mijoz_ID || "";
        const mijozId = rawId.includes(".") ? rawId.split(".")[1] : rawId;
        return mijozMap[mijozId] || mijozMap[rawId] || "";
      }

      const kirimTx: TxRow[] = (xsRes.data as XaridSavat[])
        .filter(r => r.Mahsulot_ID === id && r.Sana)
        .map(r => {
          const xarid = xaridMap[r.Xarid_ID];
          const tNomi = xarid ? (taminotchiMap[xarid.Taminotchi_ID] || "Ta'minotchi") : "Ta'minotchi";
          // Xarid «Omborga: Ha» bo'lmaguncha omborga kirmaydi — ro'yxatda turadi, qoldiqqa qo'shilmaydi
          const kutilmoqda = !!xarid && !xaridOmborgaKirgan(xarid as unknown as Record<string, unknown>);
          return {
            id: r.X_Savat || Math.random().toString(),
            sana: r.Sana,
            vaqt: "",
            manba: tNomi,
            manbaType: "taminotchi" as const,
            izoh: kutilmoqda ? "Xarid · «Omborga: Yo'q» — omborga hali qo'shilmagan" : "Xarid",
            kirim: kutilmoqda ? 0 : num(r.Soni),
            kutilmoqda,
            chiqim: 0,
            sortKey: r.Sana.split(".").reverse().join(""),
            valyuta: "som" as const,
            linkId: r.Xarid_ID,
            linkType: "xarid" as const,
            narxSom: num(r.Narx_som),
            narxDollar: num(r.Narxi),
            summaSom: num(r.Summa_Som),
            summaDollar: num(r.Soni) * num(r.Narxi),
            qty: num(r.Soni), srcOmbor: String(r.Ombor_ID || "").trim(), destOmbor: "",
          };
        });

      const chiqimSom: TxRow[] = (ssRes.data as SotuvSavatRow[])
        .filter(r => r.Mahsulot_ID === id)
        .map(r => {
          const s = sotuvMap[r.Sotuv_ID];
          if (!s?.Sana) return null;
          return {
            id: r.Savat_ID || Math.random().toString(),
            sana: s.Sana,
            vaqt: "",
            manba: getMijozNomi(s) || "Mijoz",
            manbaType: "mijoz" as const,
            izoh: "Sotuv (so'm)",
            kirim: 0,
            chiqim: num(r.Soni),
            sortKey: s.Sana.split(".").reverse().join(""),
            valyuta: "som" as const,
            linkId: r.Sotuv_ID,
            linkType: "sotuv" as const,
            narxSom: num(r.Som_Narx),
            narxDollar: 0,
            summaSom: num(r.Summa_som),
            summaDollar: 0,
            qty: num(r.Soni), srcOmbor: String(r.Ombor_ID || "").trim(), destOmbor: readOmbor2(r as unknown as Record<string, unknown>),
          };
        })
        .filter(Boolean) as TxRow[];

      const chiqimDollar: TxRow[] = (ssdRes.data as SotuvSavatDollarRow[])
        .filter(r => r.Mahsulot_ID === id)
        .map(r => {
          const s = sotuvMap[r.Sotuv_ID];
          if (!s?.Sana) return null;
          return {
            id: r.Savat_ID || Math.random().toString(),
            sana: s.Sana,
            vaqt: "",
            manba: getMijozNomi(s) || "Mijoz",
            manbaType: "mijoz" as const,
            izoh: "Sotuv ($)",
            kirim: 0,
            chiqim: num(r.Soni),
            sortKey: s.Sana.split(".").reverse().join(""),
            valyuta: "dollar" as const,
            linkId: r.Sotuv_ID,
            linkType: "sotuv" as const,
            narxSom: 0,
            narxDollar: num(r.Narx),
            summaSom: 0,
            summaDollar: num(r.Summa),
            qty: num(r.Soni), srcOmbor: String(r.Ombor_ID || "").trim(), destOmbor: readOmbor2(r as unknown as Record<string, unknown>),
          };
        })
        .filter(Boolean) as TxRow[];

      const all = [...kirimTx, ...chiqimSom, ...chiqimDollar]
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
      setTxAll(all);

      // O'rtacha sotuv narxi — transfer (Ombor_2 to'la) qatorlarini hisobga olmaydi (ichki ko'chirish, real sotuv emas)
      const somRows = (ssRes.data as SotuvSavatRow[]).filter(r => r.Mahsulot_ID === id && num(r.Soni) > 0 && num(r.Som_Narx) > 0 && !isTransfer(r as unknown as Record<string, unknown>));
      const usdRows = (ssdRes.data as SotuvSavatDollarRow[]).filter(r => r.Mahsulot_ID === id && num(r.Soni) > 0 && num(r.Narx) > 0 && !isTransfer(r as unknown as Record<string, unknown>));
      const totalSomKg  = somRows.reduce((s, r) => s + num(r.Soni), 0);
      const totalSomSum = somRows.reduce((s, r) => s + num(r.Soni) * num(r.Som_Narx), 0);
      const totalUsdKg  = usdRows.reduce((s, r) => s + num(r.Soni), 0);
      const totalUsdSum = usdRows.reduce((s, r) => s + num(r.Soni) * num(r.Narx), 0);
      setAvgSotuvSom(totalSomKg > 0 ? totalSomSum / totalSomKg : 0);
      setAvgSotuvUsd(totalUsdKg > 0 ? totalUsdSum / totalUsdKg : 0);
      setLoading(false);
    }).catch(() => {
      // Xato bo'lsa ham sahifa abadiy "loading"da qolmasin (kirib bo'lmay qolmasin)
      setLoading(false);
    });
  }, [id]);

  async function saveField(field: PriceField) {
    if (!mahsulot) return;
    const yangi = prices[field];
    // Maydonga shunchaki kirib chiqilsa hech narsa yozilmaydi. Narx o'zgargan bo'lsa FAQAT shu narx yoziladi —
    // sahifa ochiq turganda boshqa foydalanuvchi o'zgartirgan narxlar eskisiga qaytib ketmaydi
    const oxirgi = yuborilganNarx.current[field];
    if (oxirgi !== null && yangi === (oxirgi ?? (mahsulot[field] || ""))) return;
    yuborilganNarx.current[field] = yangi;
    setSaving(field);
    const saqlandi = await belgiYoz("Mahsulot", "Mahsulot_ID", mahsulot.Mahsulot_ID, { [field]: yangi });
    afterWrite("Mahsulot");
    if (saqlandi) setMahsulot(p => p && { ...p, [field]: yangi });
    else if (yuborilganNarx.current[field] === yangi) yuborilganNarx.current[field] = null;   // saqlanmadi (yoki javobi yo'qoldi) — keyingi safar albatta yuboriladi
    setSaving(null);
  }

  // View-ga moslash: Admin → GLOBAL (transferlar net-zero, balansga ta'sir qilmaydi);
  // non-admin → O'Z OMBORLARI (ularga o'tkazma = kirim, ulardan sotuv = chiqim; o'z omborlari orasidagi
  // ko'chirish — chiqim + qabul, jami qoldiqqa ta'sir qilmaydi). null = GLOBAL; ombori yo'q non-admin pastda to'xtatiladi.
  const viewOmborlar = useMemo(() => !myOmborsKey ? null : new Set(myOmborsKey.split(",")), [myOmborsKey]);
  const viewTxAll = useMemo<TxRow[]>(() => {
    return txAll.flatMap(t => {
      const src = t.srcOmbor, qty = t.qty || 0;
      // Ombor_2 ni FAQAT do'kon ombori bo'lsa transfer deb hisoblaymiz (legacy " Ombor_2"=Asosiy e'tiborsiz)
      const dest = (t.destOmbor && shopWH.has(t.destOmbor)) ? t.destOmbor : "";
      if (t.linkType === "xarid") {
        if (viewOmborlar && !viewOmborlar.has(src)) return [];           // do'kon: faqat o'z omborlari xaridi
        return [{ ...t, kirim: t.kutilmoqda ? 0 : qty, chiqim: 0 }];
      }
      // sotuv
      const srcMeniki = !viewOmborlar || viewOmborlar.has(src);
      const destMeniki = !!dest && (!viewOmborlar || viewOmborlar.has(dest));
      if (!viewOmborlar || (srcMeniki && destMeniki)) {                  // GLOBAL (admin) yoki o'z omborlari orasida
        if (dest && destMeniki) {
          // Do'kon omboriga sotuv = ICHKI KO'CHIRISH. Avval bu qator BUTUNLAY yashirilardi
          // (return null) — shuning uchun haqiqiy sotuv mahsulot tarixida ko'rinmasdi.
          // Endi ikkita qator chiqariladi: manbadan CHIQIM va qabul qiluvchi omborga KIRIM.
          // Ikkalasi global qoldiqda bir-birini yo'q qiladi, ya'ni "HOZIRDA BOR" o'zgarmaydi,
          // lekin sotuv Chiqim ro'yxatida ko'rinadi.
          const dNom = omborNomi[dest] || "Do'kon ombori";
          return [
            { ...t, kirim: 0, chiqim: qty, izoh: (t.izoh ? t.izoh + " · " : "") + "→ " + dNom, ichki: true },
            { ...t, id: t.id + ":qabul", kirim: qty, chiqim: 0,
              manba: dNom, manbaType: "taminotchi" as const,
              izoh: (t.izoh ? t.izoh + " · " : "") + "qabul (ko'chirish)", ichki: true },
          ];
        }
        return [{ ...t, kirim: 0, chiqim: qty }];
      }
      // DO'KON view
      if (srcMeniki) return [{ ...t, kirim: 0, chiqim: qty }];                                         // do'kon sotdi
      if (destMeniki) return [{ ...t, kirim: qty, chiqim: 0, izoh: t.izoh + " · qabul" }];             // do'konga o'tkazma
      return [];                                                         // bu omborlarga aloqasiz
    });
  }, [txAll, viewOmborlar, shopWH, omborNomi]);

  // Admin bo'lmasa va ombor biriktirilmagan bo'lsa — barcha omborlarning harakati ochilib qolmasin
  // (viewOmborlar null = GLOBAL ko'rinish faqat admin uchun)
  if (user && !isAdmin && !myOmborsKey) return <OmborBiriktirilmagan sarlavha="Mahsulot"/>;

  if (loading) return (
    <div className="page-content" style={{ display: "flex", justifyContent: "center", paddingTop: 80 }}>
      <div className="spinner--page"/>
    </div>
  );
  if (!mahsulot) return (
    <div className="page-content">
      <div className="empty">
        <div className="empty__icon">📦</div>
        <p className="empty__title">Mahsulot topilmadi</p>
        <button className="btn btn--outline" onClick={() => router.back()}>← Orqaga</button>
      </div>
    </div>
  );

  // Bu sahifa BITTA mahsulot haqida - barcha miqdorlar o'sha mahsulotning birligida ko'rsatiladi.
  // (Ilgari hamma joyda "kg" deb yozilgan edi, aslida Soni yig'indisi - ya'ni dona - ko'rsatilardi.)
  const bir = birlikOf(mahsulot);

  const inRangeTx = viewTxAll.filter(t => inRange(t.sana, dateFrom, dateTo));

  // Kasr miqdorlar (blok o'lchami 12,5 / 13,3) yig'ilganda suzuvchi nuqta qoldig'i qolmasin: har yig'indi
  // 3 xonaga keltiriladi (39,9 − 3×13,3 = −3,5e-15 → 0; "−0" yoki qizil "0" chiqmaydi)
  const davrKirim  = miqdor3(inRangeTx.reduce((s, t) => s + t.kirim, 0));
  const davrChiqim = miqdor3(inRangeTx.reduce((s, t) => s + t.chiqim, 0));
  const davrSof    = miqdor3(davrKirim - davrChiqim);
  const joriyBalans = miqdor3(viewTxAll.reduce((s, t) => s + t.kirim - t.chiqim, 0));

  // Running balance (oldest→newest, then display newest on top)
  let running = 0;
  const withBalance = [...viewTxAll]
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map(t => {
      running += t.kirim - t.chiqim;                  // aniq yig'indi (joriyBalans bilan bir xil tartib)
      return { ...t, balans: miqdor3(running) };      // faqat ko'rsatish uchun: -3,5e-15 / -0 → 0
    })
    .reverse();

  // Dona mahsulot qoldig'ida kasr («,5») bo'lsa — qaysi harakatlardan kelganini ko'rsatish. Qoldiq butun bo'lsa
  // (12,5 + 37,5 = 50) tushuntiradigan narsa yo'q — ko'rsatilmaydi. Omborga kirmagan xarid va shu ko'rinishdagi
  // ko'chirish juftligi (chiqim + qabul, yig'indisi 0) qoldiqqa ta'sir qilmaydi — sanalmaydi.
  const kasrBalans = bir === "dona" && kasrmi(joriyBalans);
  const kasrQator = (t: TxRow) => kasrBalans && !t.kutilmoqda && !t.ichki && kasrmi(t.kirim - t.chiqim);
  const kasrSoni = viewTxAll.filter(kasrQator).length;
  const qLower = q.trim().toLowerCase();
  // Sana va qidiruv bo'yicha — yuqoridagi Kirim/Chiqim panellari ham shundan
  const filteredOddiy = withBalance.filter(t => {
    if (!inRange(t.sana, dateFrom, dateTo)) return false;
    if (qLower) {
      // Matn (mijoz nomi, izoh, sana) yoki raqam (summa, narx, miqdor — bo'shliqlarsiz) bo'yicha
      const textHay = `${t.manba} ${t.izoh} ${t.sana}`.toLowerCase();
      const qDigits = qLower.replace(/\D/g, "");
      // butun ko'rinish (12,5 → "13") ham, aniq kasr raqamlari (12,5 → "125") ham — "12,5" deb qidirilsa topilsin.
      // qty — omborga hali kirmagan xarid miqdori ham (kirim 0, kulrang «(100 dona)») topilsin
      const nums = [t.summaSom, t.summaDollar, t.narxSom, t.narxDollar, t.kirim, t.chiqim, t.qty]
        .flatMap(n => [String(Math.round(n)), String(miqdor3(Math.abs(n))).replace(/\D/g, "")]);
      const textOk = textHay.includes(qLower);
      const numOk = qDigits.length > 0 && nums.some(n => n.includes(qDigits));
      if (!textOk && !numOk) return false;
    }
    return true;
  });
  // «Faqat shularni ko'rsatish» — faqat Harakatlar jadvali: qoldiqdagi kasr BARCHA sanalardagi harakatlardan,
  // shuning uchun sana/qidiruvdan qat'i nazar o'sha qatorlarning hammasi (ogohlantirishdagi son bilan bir xil)
  const filteredWithBalance = faqatKasr && kasrSoni > 0 ? withBalance.filter(kasrQator) : filteredOddiy;
  // Kasr qatorlarining bir qismini sana/qidiruv yashirgan bo'lsa — ogohlantirishdagi son hammasi ekani aytiladi
  const kasrYashirin = kasrSoni > 0 && filteredOddiy.filter(kasrQator).length < kasrSoni;

  const sofColor = davrSof >= 0 ? "var(--primary)" : "#ef4444";

  return (
    <>
      <header className="header">
        <div className="header__inner" style={{ gap: 10, flexWrap: "wrap" }}>
          <button onClick={() => router.back()} style={{
            display: "flex", alignItems: "center", gap: 6, padding: "6px 12px",
            border: "1px solid var(--border)", borderRadius: "var(--radius)",
            background: "var(--white)", cursor: "pointer", fontSize: 13,
            fontWeight: 600, color: "var(--text-2)", flexShrink: 0,
          }}>
            <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/>
            </svg>
            Orqaga
          </button>

          <h1 style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", whiteSpace: "nowrap", flexShrink: 0 }}>
            {mahsulot.Nomi}
          </h1>

          <div style={{ flex: 1 }}/>

          <div style={{ position: "relative", flexShrink: 0 }}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Qidirish (mijoz, izoh, narx)..."
              style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "6px 26px 6px 28px", background: "var(--white)", color: "var(--text)", width: 200, maxWidth: "42vw", outline: "none" }}/>
            <svg width="13" height="13" fill="none" stroke="var(--text-3)" viewBox="0 0 24 24" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)" }}>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
            </svg>
            {q && <button onClick={() => setQ("")} style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", cursor: "pointer", color: "var(--text-3)", display: "flex", padding: 0 }}>
              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
            </button>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: "var(--radius)",
                padding: "5px 8px", background: "var(--white)", color: "var(--text)", cursor: "pointer" }}/>
            <span style={{ color: "var(--text-3)", fontSize: 13 }}>—</span>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: "var(--radius)",
                padding: "5px 8px", background: "var(--white)", color: "var(--text)", cursor: "pointer" }}/>
          </div>
        </div>
      </header>

      <div className="page-content">

        {/* Mahsulot kartasi */}
        <div style={{
          background: "var(--white)", borderRadius: "var(--radius-xl)",
          boxShadow: "var(--shadow-sm)", overflow: "hidden",
          display: "flex", gap: 0, marginBottom: 20,
        }}>
          <div style={{
            width: 120, minHeight: 120, flexShrink: 0, background: "var(--bg)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            {!imgErr && mahsulot.Rasm
              ? <img src={`/api/image?path=${encodeURIComponent(mahsulot.Rasm)}`}
                  alt={mahsulot.Nomi} onError={() => setImgErr(true)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : <span style={{ fontSize: 40 }}>📦</span>}
          </div>
          <div style={{ flex: 1, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 2 }}>{mahsulot.Nomi}</h2>
            {([
              { field: "Sotuv_som"    as PriceField, label: "Sotuv (so'm)", blue: false, show: true },
              { field: "Tan_som"      as PriceField, label: "Tan (so'm)",   blue: false, show: num(mahsulot.Tan_som) > 0 },
              { field: "Sotuv_dollar" as PriceField, label: "Sotuv ($)",    blue: true,  show: true },
              { field: "Tan_dollar"   as PriceField, label: "Tan ($)",      blue: true,  show: num(mahsulot.Tan_dollar) > 0 },
            ].filter(r => r.show)).map(({ field, label, blue }) => (
              <div key={field} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-2)", flexShrink: 0 }}>{label}</span>
                <div style={{ position: "relative" }}>
                  <input
                    value={prices[field]}
                    onChange={e => setPrices(p => ({ ...p, [field]: e.target.value }))}
                    onKeyDown={e => { if (e.key === "Enter") saveField(field); }}
                    onBlur={() => saveField(field)}
                    style={{
                      width: 130, padding: "5px 10px", borderRadius: 8,
                      border: "1.5px solid var(--border)", outline: "none",
                      fontSize: 13, fontWeight: 700, textAlign: "right",
                      background: "var(--bg)", color: blue ? "#2563eb" : "var(--text)",
                    }}
                    onFocus={e => { e.currentTarget.style.borderColor = blue ? "#2563eb" : "var(--primary)"; e.currentTarget.style.background = "var(--white)"; }}
                    onBlurCapture={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.background = "var(--bg)"; }}
                  />
                  {saving === field && (
                    <span style={{ position: "absolute", right: -22, top: "50%", transform: "translateY(-50%)" }}>
                      <span className="spinner" style={{ width: 13, height: 13, borderColor: "rgba(0,0,0,.1)", borderTopColor: "var(--primary)" }} />
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Moliyaviy natijalar + Summary cards */}
        {(() => {
          // viewTxAll — transfer (Ombor_2 to'la) qatorlari chiqarib tashlangan; SOTILDI faqat REAL chiqim (chiqim>0).
          // Shu tariqa ichki do'kon-o'tkazma sotuv/foyda sifatida ikki marta sanalmaydi.
          const olindiDollar  = viewTxAll.filter(t => t.linkType === "xarid").reduce((s, t) => s + t.summaDollar, 0);
          const sotildiDollar = viewTxAll.filter(t => t.chiqim > 0).reduce((s, t) => s + t.summaDollar, 0);
          const farqDollar    = sotildiDollar - olindiDollar;
          const olindiSom     = viewTxAll.filter(t => t.linkType === "xarid").reduce((s, t) => s + t.summaSom, 0);
          const sotildiSom    = viewTxAll.filter(t => t.chiqim > 0).reduce((s, t) => s + t.summaSom, 0);
          const farqSom       = sotildiSom - olindiSom;
          const fc = (v: number) => v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const fs = (v: number) => v.toLocaleString("ru-RU", { maximumFractionDigits: 0 });

          const kirimCount  = viewTxAll.filter(t => t.linkType === "xarid" && !t.kutilmoqda).length;   // omborga kirmagan («Omborga: Yo'q») xarid KIRIM miqdoriga ham, soniga ham qo'shilmaydi
          const chiqimCount = viewTxAll.filter(t => t.chiqim > 0).length;

          const Card = ({ label, value, sub, color, bg, border }: { label: string; value: string; sub?: string; color: string; bg: string; border?: string }) => (
            <div style={{ background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", border: border || "1px solid var(--border)", padding: isMobile ? "11px 12px" : "16px 20px", minWidth: 0 }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".06em", marginBottom: 8 }}>{label}</p>
              <p style={{ fontSize: isMobile ? 14 : 17, fontWeight: 800, color, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis" }}>{value}</p>
              {sub && <p style={{ fontSize: isMobile ? 10 : 11, color: "var(--text-3)", marginTop: 4, fontWeight: 600 }}>{sub}</p>}
            </div>
          );

          return (
            <>
              {/* Dollar + So'm olindi/sotildi — 2 ustunli */}
              {(olindiDollar > 0 || sotildiDollar > 0 || olindiSom > 0 || sotildiSom > 0) && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: isMobile ? 8 : 12, marginBottom: 12 }}>
                  {olindiDollar > 0  && <Card label="OLINDI ($)"    value={`$${fc(olindiDollar)}`}   color="#16a34a" bg="#dcfce7" />}
                  {sotildiDollar > 0 && <Card label="SOTILDI ($)"   value={`$${fc(sotildiDollar)}`}  color="#2563eb" bg="#dbeafe" />}
                  {olindiSom > 0     && <Card label="OLINDI (SO'M)" value={`${fs(olindiSom)} so'm`}  color="#16a34a" bg="#dcfce7" />}
                  {sotildiSom > 0    && <Card label="SOTILDI (SO'M)"value={`${fs(sotildiSom)} so'm`} color="#2563eb" bg="#dbeafe" />}
                </div>
              )}
              {/* KG cards — 3 ustunli */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: isMobile ? 8 : 12, marginBottom: isMobile ? 16 : 24 }}>
                <Card label="KIRIM"       value={`+${fmtNum(davrKirim)} ${bir}`}  sub={`${kirimCount} ta operatsiya`}  color="#16a34a" bg="#dcfce7" />
                <Card label="CHIQIM"      value={`-${fmtNum(davrChiqim)} ${bir}`} sub={`${chiqimCount} ta operatsiya`} color="#ef4444" bg="#fee2e2" />
                <Card label="HOZIRDA BOR" value={`${fmtNum(joriyBalans)} ${bir}`} color={joriyBalans >= 0 ? "var(--primary)" : "#ef4444"} bg={joriyBalans >= 0 ? "#dcfce7" : "#fee2e2"} border={`2px solid ${joriyBalans >= 0 ? "var(--primary)" : "#ef4444"}`} />
              </div>

              {/* Kirim / Chiqim — yonma-yon alohida panellar */}
              {(() => {
                // Har qatorning SOF harakati: musbat = omborga kirdi, manfiy = ombordan chiqdi.
                // Oddiy xarid +, oddiy sotuv −; qaytarish (manfiy soni) esa avtomat teskari tomonga tushadi.
                const sof = (t: TxRow) => (t.kirim || 0) - (t.chiqim || 0);
                // «Faqat shularni ko'rsatish» (kasr) panellarga tegmaydi — u faqat pastdagi Harakatlar jadvali uchun
                const kirimRows  = filteredOddiy.filter(t => sof(t) > 0);
                const chiqimRows = filteredOddiy.filter(t => sof(t) < 0);

                const Panel = ({ tur, rows }: { tur: "Kirim" | "Chiqim"; rows: typeof filteredWithBalance }) => {
                  const green = tur === "Kirim";
                  const acc   = green ? "#16a34a" : "#ef4444";
                  const accBg = green ? "#dcfce7" : "#fee2e2";
                  const jami  = rows.reduce((s, t) => s + Math.abs(sof(t)), 0);
                  return (
                    <div style={{ background: "var(--white)", borderRadius: "var(--radius-xl)", border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)", overflow: "hidden", minWidth: 0 }}>
                      <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20, background: accBg, color: acc, whiteSpace: "nowrap" }}>{tur}</span>
                          <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-3)", whiteSpace: "nowrap" }}>{rows.length} ta operatsiya</p>
                        </div>
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: acc, whiteSpace: "nowrap" }}>{green ? "+" : "−"}{fmtNum(jami)} {bir}</span>
                      </div>
                      {rows.length === 0 ? (
                        <p style={{ padding: "22px 18px", fontSize: 13, color: "var(--text-3)", textAlign: "center" }}>Ma&apos;lumot yo&apos;q</p>
                      ) : isMobile ? (
                        <div>
                          {rows.map((tx, i) => {
                            const isDollar = tx.narxDollar > 0 && tx.narxSom === 0;
                            const narx = isDollar ? `$${tx.narxDollar.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}` : tx.narxSom > 0 ? tx.narxSom.toLocaleString("ru-RU") + " so'm" : "—";
                            return (
                              <div key={tx.id + i} onClick={() => router.push(`/${tx.linkType}/${tx.linkId}`)}
                                style={{ padding: "12px 16px", borderBottom: i < rows.length - 1 ? "1px solid var(--border)" : "none", cursor: "pointer" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                                  <span style={{ fontSize: 13, fontWeight: 700 }}>{tx.sana}</span>
                                  <span style={{ fontSize: 13, fontWeight: 700, color: acc }}>{green ? "+" : "−"}{fmtNum(Math.abs(sof(tx)))} {bir}</span>
                                </div>
                                <div style={{ fontSize: 12.5, fontWeight: 600, color: tx.manbaType === "taminotchi" ? "#2563eb" : "#7c3aed", marginBottom: 8 }}>{tx.manba}</div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <span style={{ fontSize: 12.5, fontWeight: 600, color: isDollar ? "#2563eb" : "var(--text)" }}>{narx}</span>
                                  <span style={{ fontSize: 12.5, fontWeight: 800, color: tx.balans >= 0 ? "var(--text)" : "#ef4444" }}>Qoldiq: {fmtNum(tx.balans)} {bir}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                              <tr style={{ background: "var(--bg)" }}>
                                {["SANA", green ? "KIMDAN" : "KIMGA", "MIQDOR", "NARXI", "QOLDIQ (UMUMIY)"].map(h => (
                                  <th key={h} style={{ padding: "9px 14px", fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".05em", textAlign: "left", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((tx, i) => {
                                const isDollar  = tx.narxDollar > 0 && tx.narxSom === 0;
                                const narx      = isDollar ? `$${tx.narxDollar.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}` : tx.narxSom > 0 ? tx.narxSom.toLocaleString("ru-RU") + " so'm" : "—";
                                const narxColor = isDollar ? "#2563eb" : "var(--text)";
                                const balColor  = tx.balans >= 0 ? "var(--text)" : "#ef4444";
                                return (
                                  <tr key={tx.id + i} style={{ borderBottom: i < rows.length - 1 ? "1px solid var(--border)" : "none", cursor: "pointer" }}
                                    onClick={() => router.push(`/${tx.linkType}/${tx.linkId}`)}
                                    onMouseEnter={e => (e.currentTarget.style.background = "var(--bg)")}
                                    onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                                    <td style={{ padding: "10px 14px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{tx.sana}</td>
                                    <td style={{ padding: "10px 14px", fontSize: 12, fontWeight: 600, color: tx.manbaType === "taminotchi" ? "#2563eb" : "#7c3aed", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tx.manba}</td>
                                    <td style={{ padding: "10px 14px", fontSize: 12, fontWeight: 700, color: acc, whiteSpace: "nowrap" }}>
                                      {green ? "+" : "−"}{fmtNum(Math.abs(sof(tx)))} {bir}
                                    </td>
                                    <td style={{ padding: "10px 14px", fontSize: 12, fontWeight: 600, color: narxColor, whiteSpace: "nowrap" }}>{narx}</td>
                                    <td title="Shu amaldan keyingi UMUMIY ombor qoldig'i — kirim va chiqim birgalikda hisoblanadi, shuning uchun bitta panel ichida sakrab ko'rinishi mumkin"
                                      style={{ padding: "10px 14px", fontSize: 12, fontWeight: 800, color: balColor, whiteSpace: "nowrap" }}>{fmtNum(tx.balans)} {bir}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                };

                return (
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16, alignItems: "start", marginBottom: 24 }}>
                    <Panel tur="Kirim"  rows={kirimRows} />
                    <Panel tur="Chiqim" rows={chiqimRows} />
                  </div>
                );
              })()}
            </>
          );
        })()}

        {/* Table */}
        <div style={{
          background: "var(--white)", borderRadius: "var(--radius-xl)",
          border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)", overflow: "hidden",
        }}>
          <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--border)" }}>
            <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>
              Harakatlar ({filteredWithBalance.length} ta)
            </p>
            {kasrSoni > 0 && (
              <div data-kasr-ogoh="" style={{ marginTop: 10, background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "var(--radius)", padding: "9px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <p style={{ flex: "1 1 260px", fontSize: 12.5, fontWeight: 600, color: "#b45309", lineHeight: 1.45 }}>
                  {`⚠ Qoldiqdagi kasr son (masalan «,5») shu ${kasrSoni} ta harakatdan${kasrYashirin ? " (sana va qidiruvdan qat'i nazar)" : ""}: mahsulot dona bilan sanaladi, lekin bu qatorlarda butun bo'lmagan miqdor yozilgan — 2,5 dona kabi kiritilgan yoki blok o'lchami kasr (1 blok = 12,5 dona).`}
                </p>
                <button onClick={() => setFaqatKasr(v => !v)} data-kasr-tugma=""
                  style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #f59e0b", background: faqatKasr ? "#f59e0b" : "var(--white)", color: faqatKasr ? "#fff" : "#b45309", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {faqatKasr ? "Hammasini ko'rsatish" : "Faqat shularni ko'rsatish"}
                </button>
              </div>
            )}
          </div>

          {filteredWithBalance.length === 0 ? (
            <div style={{ padding: 48, textAlign: "center" }}>
              <p style={{ fontSize: 14, color: "var(--text-3)" }}>Ma&apos;lumot topilmadi</p>
            </div>
          ) : isMobile ? (
            <div>
              {filteredWithBalance.map((tx, i) => (
                <div key={tx.id + i} onClick={() => router.push(`/${tx.linkType}/${tx.linkId}`)}
                  style={{ padding: "12px 16px", borderBottom: i < filteredWithBalance.length - 1 ? "1px solid var(--border)" : "none", cursor: "pointer" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 5 }}>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700 }}>{tx.sana}</p>
                      {tx.vaqt && <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 1 }}>{tx.vaqt}</p>}
                    </div>
                    {tx.kutilmoqda
                      ? <span title="«Omborga: Yo'q» — qoldiqqa qo'shilmagan" style={{ fontSize: 13, fontWeight: 700, color: "var(--text-3)", whiteSpace: "nowrap" }}>({fmtNum(tx.qty)} {bir})</span>
                      : <span style={{ fontSize: 13, fontWeight: 800, color: tx.kirim > 0 ? "#16a34a" : "#ef4444", whiteSpace: "nowrap" }}>{tx.kirim !== 0 ? `${tx.kirim > 0 ? "+" : "−"}${fmtNum(Math.abs(tx.kirim))}` : `-${fmtNum(tx.chiqim)}`} {bir}</span>}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: tx.manbaType === "taminotchi" ? "#2563eb" : "#7c3aed" }}>{tx.manba}</div>
                  {tx.izoh && <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 3 }}>{tx.izoh}</div>}
                  {kasrQator(tx) && <span data-kasr-qator="" style={{ display: "inline-block", marginTop: 4, padding: "1px 8px", borderRadius: 20, background: "#fef3c7", color: "#b45309", fontSize: 11, fontWeight: 700 }}>kasr son</span>}
                  <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 5 }}>Balans: <b style={{ color: tx.balans >= 0 ? "var(--text)" : "#ef4444" }}>{fmtNum(tx.balans)} {bir}</b></div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "var(--bg)" }}>
                    {["SANA", "MIJOZ", "IZOH"].map(h => (
                      <th key={h} style={{
                        padding: "10px 16px", fontSize: 10, fontWeight: 700,
                        color: "var(--text-3)", letterSpacing: ".06em", textAlign: "left",
                        borderBottom: "1px solid var(--border)", whiteSpace: "nowrap",
                      }}>{h}</th>
                    ))}
                    <th style={{ padding: "10px 16px", fontSize: 10, fontWeight: 700,
                      color: "#16a34a", letterSpacing: ".06em", textAlign: "right",
                      borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>
                      KIRIM
                      <span style={{ marginLeft: 5, background: "#dcfce7", color: "#16a34a", borderRadius: 20, padding: "1px 7px", fontSize: 10, fontWeight: 800 }}>
                        {filteredWithBalance.filter(t => t.kirim !== 0 || t.kutilmoqda).length}
                      </span>
                    </th>
                    <th style={{ padding: "10px 16px", fontSize: 10, fontWeight: 700,
                      color: "#ef4444", letterSpacing: ".06em", textAlign: "right",
                      borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>
                      CHIQIM
                      <span style={{ marginLeft: 5, background: "#fee2e2", color: "#ef4444", borderRadius: 20, padding: "1px 7px", fontSize: 10, fontWeight: 800 }}>
                        {filteredWithBalance.filter(t => t.chiqim > 0).length}
                      </span>
                    </th>
                    <th style={{ padding: "10px 16px", fontSize: 10, fontWeight: 700,
                      color: "var(--text-3)", letterSpacing: ".06em", textAlign: "right",
                      borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>BALANS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWithBalance.map((tx, i) => (
                    <tr key={tx.id + i}
                      onClick={() => router.push(`/${tx.linkType}/${tx.linkId}`)}
                      style={{ borderBottom: "1px solid var(--border)", cursor: "pointer" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "var(--bg)")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                      <td style={{ padding: "10px 16px", whiteSpace: "nowrap" }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{tx.sana}</p>
                        {tx.vaqt && <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>{tx.vaqt}</p>}
                      </td>
                      <td style={{ padding: "10px 16px" }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: tx.manbaType === "taminotchi" ? "#2563eb" : "#7c3aed" }}>
                          {tx.manba}
                        </span>
                      </td>
                      <td style={{ padding: "10px 16px", fontSize: 13, color: "var(--text-2)" }}>
                        {tx.izoh || "—"}
                        {kasrQator(tx) && <span data-kasr-qator="" style={{ marginLeft: 6, padding: "1px 8px", borderRadius: 20, background: "#fef3c7", color: "#b45309", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>kasr son</span>}
                      </td>
                      <td style={{ padding: "10px 16px", fontSize: 13, fontWeight: 700,
                        color: tx.kirim < 0 ? "#ef4444" : "#16a34a", textAlign: "right", whiteSpace: "nowrap" }}>
                        {tx.kutilmoqda
                          ? <span title="«Omborga: Yo'q» — qoldiqqa qo'shilmagan" style={{ color: "var(--text-3)", fontWeight: 600 }}>({fmtNum(tx.qty)} {bir})</span>
                          : tx.kirim !== 0 ? `${tx.kirim > 0 ? "+" : "−"}${fmtNum(Math.abs(tx.kirim))} ${bir}` : "—"}
                      </td>
                      <td style={{ padding: "10px 16px", fontSize: 13, fontWeight: 700,
                        color: "#ef4444", textAlign: "right", whiteSpace: "nowrap" }}>
                        {tx.chiqim > 0 ? `-${fmtNum(tx.chiqim)} ${bir}` : "—"}
                      </td>
                      <td style={{ padding: "10px 16px", fontSize: 13, fontWeight: 800,
                        color: tx.balans >= 0 ? "var(--text)" : "#ef4444", textAlign: "right", whiteSpace: "nowrap" }}>
                        {fmtNum(tx.balans)} {bir}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>


    </>
  );
}
