"use client";
import { fetchSheet, fetchSheetWhere, afterWrite } from "@/lib/sheet-cache";

import { Fragment, useEffect, useState, useRef, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import IzohSelect from "@/components/IzohSelect";
import { useIzohOptions } from "@/lib/useIzohOptions";
import { taminotchiNomi, ochirilganmi, nomiYoqolgan } from "@/lib/taminotchi-nom";
import { useAuth } from "@/lib/AuthContext";
import { adminKabi } from "@/lib/auth";
import { xaridFoizi, foizMatn, foizKiritma, qatorFoizi } from "@/lib/chegirma";
import { blokdagiDona, blokMosla, blokYukla, blokSaqla, blokTahrir, blokMatn } from "@/lib/blok";
import { fmtSon } from "@/lib/birlik";
import { xaridOmborlari, standartXaridOmbori, savatOmbori, boshqaOmborlilar } from "@/lib/xarid-ombor";
import { OMBOR_BELGI, omborTugmasiKerakmi, xaridOmborgaKirgan } from "@/lib/ombor-transfer";
import { omborBelgilariBilan, omborBelgisiniKuzat, omborBelgisiniYoz } from "@/lib/kutilayotgan-xarid";
import XaridOmbor, { XaridOmborOgohi } from "@/components/XaridOmbor";
import HaYoq from "@/components/HaYoq";
import { matnEni } from "@/lib/matn-eni";
import { belgiYoz, ozgarganlar } from "@/lib/belgi";
import { eskirganlari, savatAlmashtir, savatOqi, savatTekshir, type Urinish } from "@/lib/savat-yoz";

interface Xarid {
  Xarid_ID: string; Sana: string; Sotuv_Raqami: string;
  Taminotchi_ID: string; Vaqt: string; Izoh: string; Yil: string; Oy: string;
  Akt_sverka?: string;
  Omborga?: string;   // «Omborga» belgisi (lib/ombor-transfer.ts OMBOR_BELGI) — Akt sverka'dan alohida
}
interface XaridSavat {
  X_Savat: string; Xarid_ID: string; Mahsulot_ID: string; Ombor_ID: string;
  Soni: string; Narxi: string; Narx_som: string;
  Summa_Som: string; Jami_Summa: string;
  Foiz?: string; Foizli_narx?: string; Foizli_narx_dollar?: string;
  Blok?: string;   // nechta blok bilan kiritilgani ("" — oddiy dona); Soni baribir JAMI dona (lib/blok.ts)
}
interface Taminotchi { Taminotchi_ID: string; Ism: string; Status?: string; }
interface Mahsulot {
  Mahsulot_ID: string; Nomi: string; Ombor_ID: string;
  Tan_dollar: string; Tan_som: string;
  Birlik?: string; Blokdagi_dona?: string;
}
interface SavatItem {
  id: string; Mahsulot_ID: string; Soni: string; Narxi: string; Narx_som: string;
  // Chegirma FOIZI (13 = 13%). Tahrirlashda saqlanib qolishi uchun qator bilan birga olib yuriladi —
  // avval bu maydon yo'q edi va har tahrirda Foiz:"" yozilib chegirma o'chib ketardi.
  Foiz?: string;
  // Blok rejimi (Blok !== undefined): Blok va Dona kiritiladi, Soni = Blok × n + Dona (blokMosla)
  Blok?: string; Dona?: string;
  Ombor_ID?: string;   // tahrirda: qatorning saqlangan ombori (ombor qayta tanlanmasa — shu joyida qoladi)
}

function uid() { return Math.random().toString(36).slice(2, 10); }

// ── Blok bilan kiritish (lib/blok.ts) — Prixod formasidagidek ─────────────
// MIQDOR blok rejimida: [blok][dona] yonma-yon (Soni'ni blokMosla hisoblaydi)
function DBlokDona({ s, onUpdate, style }: {
  s: SavatItem; onUpdate: (id: string, field: keyof SavatItem, val: string) => void; style: React.CSSProperties;
}) {
  const st: React.CSSProperties = { flex: 1, minWidth: 0, width: "100%", outline: "none", textAlign: "center", boxSizing: "border-box", ...style };
  return (
    <div style={{ display: "flex", gap: 4, minWidth: 0 }}>
      <input value={s.Blok ?? ""} onChange={e => onUpdate(s.id, "Blok", e.target.value)} placeholder="blok" title="Blok soni" type="number" style={st}/>
      <input value={s.Dona || ""} onChange={e => onUpdate(s.id, "Dona", e.target.value)} placeholder="dona" title="Blokdan tashqari ortiqcha dona" type="number" style={st}/>
    </div>
  );
}
/** "Blok: 1 × 24 = 24 dona" — qatorning o'zida, MIQDOR'dan oldin */
function DBlokIzoh({ s, mMap, style }: { s: SavatItem; mMap: Record<string, Mahsulot>; style?: React.CSSProperties }) {
  const n = blokdagiDona(mMap[s.Mahsulot_ID]);
  if (s.Blok === undefined || !s.Mahsulot_ID || !n) return null;
  const d = num(s.Dona);
  const b = (v: string) => <b style={{ color: "var(--text)", fontWeight: 700 }}>{v}</b>;
  return (
    <div style={{ fontSize: 11.5, fontWeight: 500, color: "var(--text-2)", background: "var(--bg)", borderRadius: 8, padding: "5px 10px", lineHeight: 1.4, ...style }}>
      Blok: {b(s.Blok || "0")} × {b(fmtSon(n))}{d !== 0 && <> {d > 0 ? "+" : "−"} {b(fmtSon(Math.abs(d)))} dona</>} = {b(fmtSon(num(s.Soni)))} dona
    </div>
  );
}
function sanaToIso(sana: string): string {
  const m = String(sana || "").trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
function isoToSana(iso: string): string {
  const m = String(iso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}
function num(v: string | number | undefined) {
  return parseFloat(String(v || "0").replace(/\s/g, "").replace(",", ".")) || 0;
}
// Mahsulot narxi BITTA valyutada (Prixod formasidagidek, app/xarid/page.tsx): ikkalasi yozilsa, qator xarid summasiga so'mda ham,
// dollarda ham qo'shilib, ta'minotchi qarzi ortiqcha chiqardi. Mahsulot tanlanganda ikkala tan narxi ham qo'yiladi — birini o'chirish kerak
function narxXatomi(r: SavatItem) {
  if (!r.Mahsulot_ID || !r.Soni) return false;
  return !!num(r.Narxi) === !!num(r.Narx_som);
}
function fmt(v: string | number | undefined) {
  const n = num(v); return n ? n.toLocaleString("ru-RU") : "0";
}
function fmtSom(v: string | number | undefined) {
  const n = num(v); return n ? n.toLocaleString("ru-RU") + " so'm" : "—";
}
function fmtUsd(v: string | number | undefined) {
  const n = num(v);
  return n ? "$" + n.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
}

function SearchSelect({ items, value, onChange, placeholder }: {
  items: { id: string; label: string }[]; value: string;
  onChange: (id: string) => void; placeholder?: string;
}) {
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = items.find(i => i.id === value);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  const list = items.filter(i => i.label.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div onClick={() => { setOpen(o => !o); setQ(""); }}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "var(--radius)", cursor: "pointer", fontSize: 14, color: selected ? "var(--text)" : "var(--text-3)" }}>
        <span>{selected ? selected.label : placeholder || "Tanlang..."}</span>
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 200, background: "var(--white)", border: "1px solid var(--border)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{ padding: "8px", borderBottom: "1px solid var(--border)" }}>
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Qidirish..."
              style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 13, outline: "none" }}/>
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto" }}>
            {list.length === 0
              ? <div style={{ padding: "12px 14px", fontSize: 13, color: "var(--text-3)" }}>Topilmadi</div>
              : list.map(i => (
                <div key={i.id} onClick={() => { onChange(i.id); setOpen(false); setQ(""); }}
                  style={{ padding: "10px 14px", fontSize: 13, cursor: "pointer", fontWeight: i.id === value ? 700 : 400, background: i.id === value ? "var(--bg)" : "transparent", color: i.id === value ? "var(--primary)" : "var(--text)" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "var(--bg)")}
                  onMouseLeave={e => (e.currentTarget.style.background = i.id === value ? "var(--bg)" : "transparent")}>
                  {i.label}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function XaridDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [xarid, setXarid]             = useState<Xarid | null>(null);
  const { user } = useAuth();
  const isAdmin = adminKabi(user);
  const [savat, setSavat]             = useState<XaridSavat[]>([]);
  // Tahrirlash oynasidagi chegirma (yangi xarid formasidagi kabi)
  const [editChegHa, setEditChegHa]     = useState(false);
  const [editChegFoiz, setEditChegFoiz] = useState("");
  // Xarid chegirmasi (butun xaridga bitta foiz)
  const [chegOpen, setChegOpen]     = useState(false);
  const [chegHa, setChegHa]         = useState(false);
  const [chegFoiz, setChegFoiz]     = useState("");
  const [chegSaving, setChegSaving] = useState(false);
  // O'chirilgan ta'minotchini qaytarish
  const [qaytarOpen, setQaytarOpen]     = useState(false);
  const [qaytarSaving, setQaytarSaving] = useState(false);
  const [qaytarInfo, setQaytarInfo]     = useState<{ xarid: number; tolov: number } | null>(null);
  const [qaytarForm, setQaytarForm]     = useState({ Ism: "", Telefon: "", Boshlangich_som: "", Boshlangich_Balans: "" });
  const [taminotchilar, setTaminotchilar] = useState<Taminotchi[]>([]);
  const [tMap, setTMap]               = useState<Record<string, string>>({});
  const [tStatus, setTStatus]         = useState<Record<string, string>>({});
  const [mahsulotlar, setMahsulotlar] = useState<Mahsulot[]>([]);
  const [mMap, setMMap]               = useState<Record<string, Mahsulot>>({});
  const [loading, setLoading]         = useState(true);
  const izohOpts = useIzohOptions("Xarid");

  // Edit drawer
  const [editOpen, setEditOpen]             = useState(false);
  const [editTaminotchi, setEditTaminotchi] = useState("");
  const [editIzoh, setEditIzoh]             = useState("");
  const [editSana, setEditSana]             = useState("");   // ISO (YYYY-MM-DD)
  const [editSavat, setEditSavat]           = useState<SavatItem[]>([]);
  const [editAsl, setEditAsl]               = useState<XaridSavat[]>([]);   // oyna ochilgandagi savat
  const urinish = useRef<Urinish>(new Map());   // shu oynadan boshlanib uzilib qolgan saqlash (lib/savat-yoz.ts)
  const [editSaving, setEditSaving]         = useState(false);
  const [editNarxTekshir, setEditNarxTekshir] = useState(false);   // «Saqlash» bosilgan — narxi xato qatorlar ko'rsatiladi

  const [isAddMode, setIsAddMode] = useState(false);

  // «Omborga» belgisi (lib/kutilayotgan-xarid.ts): Ha — xarid mahsulotlari omborga qo'shiladi, Yo'q — qo'shilmaydi
  const [omborBand, setOmborBand] = useState(false);
  // Eski xaridda blok yashiriladi (omborTugmasiKerakmi); shu sahifada bosilgan bo'lsa ko'rinib qoladi — xato bosilsa qaytarib bo'lsin
  const [omborBosilgan, setOmborBosilgan] = useState("");
  async function omborgaBelgi(ha: boolean) {
    if (!xarid) return;
    setOmborBand(true);
    setOmborBosilgan(xarid.Xarid_ID);
    const saqlandi = await omborBelgisiniYoz(xarid.Xarid_ID, ha);
    if (saqlandi) setXarid(x => x ? { ...x, [OMBOR_BELGI]: ha ? "TRUE" : "FALSE" } : x);
    setOmborBand(false);
  }
  // Belgi boshqa sahifada bosilib, javobi shu sahifa ochilgandan keyin kelsa ham — ekranda saqlangan qiymat ko'rinsin
  useEffect(() => omborBelgisiniKuzat((xid, qiymat) =>
    setXarid(x => x && String(x.Xarid_ID).trim() === xid ? { ...x, [OMBOR_BELGI]: qiymat } : x)), []);

  // Edit single savat item
  const [editRowItem, setEditRowItem]     = useState<XaridSavat | null>(null);
  const [editRowSoni, setEditRowSoni]     = useState("");
  const [editRowNarxi, setEditRowNarxi]   = useState("");
  const [editRowNarxSom, setEditRowNarxSom] = useState("");
  const [editRowSaving, setEditRowSaving] = useState(false);

  // Delete confirm
  const [deleteOpen, setDeleteOpen]   = useState(false);
  const [deleting, setDeleting]       = useState(false);
  const [deleteSavat, setDeleteSavat] = useState<XaridSavat | null>(null);

  // Ombor — xarid qaysi omborga tushgan va tahrirda/qo'shishda qaysi omborga tushadi (lib/xarid-ombor.ts)
  const [omborlar, setOmborlar] = useState<{ Ombor_ID: string; Nomi: string }[]>([]);
  const [editOmbor, setEditOmbor] = useState("");            // "" — xaridning o'z ombori (yoki standart)
  const [editOmborOzgardi, setEditOmborOzgardi] = useState(false);   // tanlanmasa — tahrirdagi qatorlar o'z omborida qoladi
  useEffect(() => {
    fetchSheet("Ombor").then(r => setOmborlar(((r.data || []) as { Ombor_ID: string; Nomi: string }[]).filter(o => o.Ombor_ID))).catch(() => {});
  }, []);
  const tanlovOmborlar = useMemo(() => xaridOmborlari(user, omborlar), [user, omborlar]);
  const xaridOmbori = useMemo(() => savatOmbori(savat), [savat]);
  const standartOmbor = useMemo(() => xaridOmbori.asosiy || standartXaridOmbori(user, tanlovOmborlar, mahsulotlar),
    [xaridOmbori, user, tanlovOmborlar, mahsulotlar]);
  const editOmborEff = editOmbor || standartOmbor;
  const editQatorOmbori = (r: { Ombor_ID?: string }) => editOmborOzgardi ? editOmborEff : (r.Ombor_ID || editOmborEff);
  const omborNomi = (oid: string) => omborlar.find(o => o.Ombor_ID === oid)?.Nomi || oid;

  // jim=true — saqlash/o'chirishdan keyingi yangilash: sahifa ekranda QOLADI (spinner bilan almashtirilmaydi).
  // Aks holda butun sahifa spinnerga almashib, skroll tepaga tushib ketardi — foydalanuvchi qayerda bo'lsa, o'sha joyda qolsin.
  // Jim yangilash xato bersa — joriy ma'lumot o'z holicha qoladi.
  function loadData(jim = false) {
    if (!jim) setLoading(true);
    const boshlandi = Date.now();
    Promise.all([
      fetchSheetWhere("Xarid", "Xarid_ID", id),
      fetchSheetWhere("Xarid_Savat", "Xarid_ID", id),
      fetchSheet("Taminotchi"),
      fetchSheet("Mahsulot"),
    ]).then(([xR, xsR, tR, mR]) => {
      // Jim yangilashda xato javob kelsa (401/500/503 {error} yoki o'qish xatosi → headers bo'sh) — joriy ma'lumot
      // ekranda qoladi (aks holda xom javob bilan sahifa buzilardi yoki bo'shab qolardi)
      if (jim && [xR, xsR, tR, mR].some(r => (r as { error?: string }).error || !Array.isArray(r.data) || !r.headers?.length)) return;
      // O'qish yo'lda turganda bosilgan «Omborga» belgisi eski javob bilan qaytib ketmasin (lib/kutilayotgan-xarid.ts)
      const x = omborBelgilariBilan((xR.data as Xarid[]).slice(0, 1), boshlandi)[0] || null;
      setXarid(x);
      setSavat(xsR.data as XaridSavat[]);
      const t = tR.data as Taminotchi[];
      setTaminotchilar(t);
      const tm: Record<string, string> = {};
      const tst: Record<string, string> = {};
      t.forEach(i => { tm[i.Taminotchi_ID] = i.Ism; tst[i.Taminotchi_ID] = i.Status || ""; });
      setTMap(tm); setTStatus(tst);
      const mArr = (mR.data as Mahsulot[]).filter(m => m.Nomi);
      setMahsulotlar(mArr);
      const mm: Record<string, Mahsulot> = {};
      mArr.forEach(m => { mm[m.Mahsulot_ID] = m; });
      setMMap(mm);
    }).finally(() => { if (!jim) setLoading(false); });
  }

  useEffect(() => { if (id) loadData(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  function openEdit() {
    if (!xarid) return;
    setIsAddMode(false);
    setEditNarxTekshir(false);
    {
      const f = xaridFoizi(savat);
      setEditChegHa(f > 0);
      setEditChegFoiz(f > 0 ? foizKiritma(f) : "");
    }
    setEditTaminotchi(xarid.Taminotchi_ID);
    setEditIzoh(xarid.Izoh || "");
    setEditSana(sanaToIso(xarid.Sana));
    setEditAsl(savat);
    urinish.current = new Map();
    setEditSavat(savat.map(s => ({ id: uid(), Mahsulot_ID: s.Mahsulot_ID, Soni: s.Soni, Narxi: s.Narxi, Narx_som: s.Narx_som, Foiz: qatorFoizi(s) > 0 ? String(qatorFoizi(s)) : "", Ombor_ID: s.Ombor_ID || "", ...blokYukla(s.Soni, s.Blok, mMap[s.Mahsulot_ID]) })));
    setEditOmbor(""); setEditOmborOzgardi(false);
    setEditOpen(true);
  }

  function updateEditItem(itemId: string, field: keyof SavatItem, val: string) {
    setEditSavat(p => p.map(s => {
      if (s.id !== itemId) return s;
      const u = { ...s, [field]: val };
      if (field === "Mahsulot_ID") { const m = mMap[val]; if (m) { u.Narxi = m.Tan_dollar || ""; u.Narx_som = m.Tan_som || ""; } }
      return blokMosla(u, field, mMap);   // blokli mahsulot: [blok][dona] → Soni = blok × n + dona
    }));
  }

  async function handleUpdate() {
    if (!xarid || !editTaminotchi) return;
    if (editSavat.some(narxXatomi)) { setEditNarxTekshir(true); return; }
    // Tahrirlashda sana o'zgartirilishi mumkin; qo'shish rejimida xaridning o'z sanasi
    const sana = (!isAddMode && isoToSana(editSana)) || xarid.Sana;
    setEditSaving(true);
    try {
      const [, mo, y] = sana.split(".");
      if (isAddMode) {
        // Xaridning o'zi bazada borligi tekshiriladi: boshqa qurilmada o'chirilgan bo'lsa, mahsulot egasiz yozilib —
        // Prixod ro'yxatida ko'rinmay, «Omborga» belgisisiz omborga qo'shilib qolardi (lib/kutilayotgan-xarid.ts)
        const [bazadagi, bazaSavati] = await Promise.all([
          savatOqi("Xarid", "Xarid_ID", xarid.Xarid_ID),
          savatOqi("Xarid_Savat", "Xarid_ID", xarid.Xarid_ID),
        ]);
        if (!bazadagi || !bazaSavati) { alert("Saqlanmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return; }
        if (!bazadagi.length) { alert("Bu xarid o'chirilgan — mahsulot qo'shilmadi."); afterWrite("Xarid"); loadData(true); return; }
        // Faqat yangi qatorlarni qo'shish — eskilarni o'chirmaslik. Qator kaliti (X_Savat) — oynadagi qatorning o'z id'si:
        // oldingi urinishda bazaga yozilib, javobi kelmay qolgan qator (internet uzildi, server 502 qaytardi) qayta
        // bosilganda IKKINCHI marta yozilmaydi. Yozilmagani oynada qoladi: qayta bosilsa faqat o'sha yoziladi
        const bazadagiQator = new Map(bazaSavati.map(q => [String(q.X_Savat ?? "").trim(), q]));
        const yozilgan = new Set<string>(), yozilmagan = new Set<string>();
        for (let i = 0; i < editSavat.length; i++) {
          const r = editSavat[i]; if (!r.Mahsulot_ID || !r.Soni) continue;
          const m = mMap[r.Mahsulot_ID];
          const qator: Record<string, string> = {
              X_Savat: r.id, Yil: y, Oy: mo.replace(/^0/, ""), Sana: sana,
              Raqam: String(savat.length + i + 1), Xarid_ID: xarid.Xarid_ID, Ombor_ID: editOmborEff || m?.Ombor_ID || "",
              Mahsulot_ID: r.Mahsulot_ID, Soni: r.Soni, Blok: blokSaqla(r), Narxi: r.Narxi, Narx_som: r.Narx_som,
              // Chegirma saqlanadi va summalarga qo'llanadi (avval Foiz:"" yozilib yo'qolardi,
              // summalar esa chegirmasiz hisoblanib xaridni oshirib ko'rsatardi)
              ...(() => { const f = editChegHa ? num(editChegFoiz) : 0, k = f > 0 ? 1 - f / 100 : 1; return {
                Foiz: f > 0 ? String(f) : "",
                Foizli_narx: f > 0 ? String(num(r.Narx_som) * k) : "0",
                Foizli_narx_dollar: f > 0 ? String(num(r.Narxi) * k) : r.Narxi,
                Jami_Summa: String(num(r.Soni) * num(r.Narxi) * k),
                Summa_Som: String(num(r.Soni) * num(r.Narx_som) * k),
              }; })(),
              Vaqt: sana,
          };
          // Oldingi urinishda yozilib, javobi kelmagan qator: keyin oynada tuzatilgan bo'lsa — bazadagisi tuzatiladi, aks holda
          // tegilmaydi (qator raqami solishtirilmaydi — u savatdagi qatorlar soniga qarab siljiydi)
          const bor = bazadagiQator.get(r.id);
          const farq = bor ? ozgarganlar<Record<string, string>>(bor, qator) : {};
          delete farq.X_Savat; delete farq.Raqam;
          const yozildi = bor
            ? !Object.keys(farq).length || await belgiYoz("Xarid_Savat", "X_Savat", r.id, farq as Record<string, string>)
            : await fetch("/api/sheets", { method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sheet: "Xarid_Savat", row: qator }) }).then(res => res.ok).catch(() => false);
          (yozildi ? yozilgan : yozilmagan).add(r.id);
        }
        if (yozilmagan.size) {
          // Oynadan faqat yozilganlari olinadi — qolgan qatorlarga tegilmaydi
          afterWrite("Xarid_Savat"); setEditSavat(p => p.filter(q => !yozilgan.has(q.id))); loadData(true);
          alert(`${yozilmagan.size} ta mahsulot saqlanmadi — oynada qoldi, «Saqlash»ni yana bosing.`); return;
        }
      } else {
        // Tahrirlash — xarid ma'lumotlarini yangilash + savatni to'liq almashtirish
        const bazada = await savatTekshir("Xarid_ID", xarid.Xarid_ID, [{ sheet: "Xarid_Savat", idColumn: "X_Savat", ochilgandagi: editAsl }],
          urinish.current, () => { afterWrite("Xarid"); loadData(true); });
        if (!bazada) return;
        // Faqat o'zgargan maydonlar — oyna ochiq turganda boshqa foydalanuvchi qo'ygan akt belgisi qaytib ketmasin.
        // Sana doim: pastda savat qatorlari ham shu sanaga qayta yoziladi. Xaridning o'zi saqlanmasa — savatga ham tegilmaydi
        // Belgisiz xarid sanasi o'zgarsa — hozirgi holati «Omborga» belgisi bilan yoziladi: sana tasdiq chegarasidan
        // (lib/ombor-transfer.ts OMBOR_QOIDA_SANA) o'tib, mahsulotlari ombordan chiqib yoki tasdiqsiz kirib ketmasin
        const omborHolati = sana !== xarid.Sana && !String(xarid[OMBOR_BELGI] ?? "").trim()
          ? { [OMBOR_BELGI]: xaridOmborgaKirgan(xarid as unknown as Record<string, unknown>) ? "TRUE" : "FALSE" } : {};
        if (!await belgiYoz("Xarid", "Xarid_ID", xarid.Xarid_ID,
          { ...ozgarganlar<Xarid>(xarid, { Taminotchi_ID: editTaminotchi, Izoh: editIzoh }), Sana: sana, Yil: y, Oy: mo.replace(/^0/, ""), ...omborHolati } as Record<string, string>)) {
          alert("Xarid saqlanmadi — qayta urinib ko'ring."); return;
        }
        const qatorlar: Record<string, string>[] = [];
        for (let i = 0; i < editSavat.length; i++) {
          const r = editSavat[i]; if (!r.Mahsulot_ID || !r.Soni) continue;
          const m = mMap[r.Mahsulot_ID];
          qatorlar.push({
              X_Savat: uid(), Yil: y, Oy: mo.replace(/^0/, ""), Sana: sana,
              Raqam: String(i + 1), Xarid_ID: xarid.Xarid_ID, Ombor_ID: editQatorOmbori(r) || m?.Ombor_ID || "",
              Mahsulot_ID: r.Mahsulot_ID, Soni: r.Soni, Blok: blokSaqla(r), Narxi: r.Narxi, Narx_som: r.Narx_som,
              // Chegirma saqlanadi va summalarga qo'llanadi (avval Foiz:"" yozilib yo'qolardi,
              // summalar esa chegirmasiz hisoblanib xaridni oshirib ko'rsatardi)
              ...(() => { const f = editChegHa ? num(editChegFoiz) : 0, k = f > 0 ? 1 - f / 100 : 1; return {
                Foiz: f > 0 ? String(f) : "",
                Foizli_narx: f > 0 ? String(num(r.Narx_som) * k) : "0",
                Foizli_narx_dollar: f > 0 ? String(num(r.Narxi) * k) : r.Narxi,
                Jami_Summa: String(num(r.Soni) * num(r.Narxi) * k),
                Summa_Som: String(num(r.Soni) * num(r.Narx_som) * k),
              }; })(),
              Vaqt: sana,
          });
        }
        const yozildi = await savatAlmashtir([{ sheet: "Xarid_Savat", idColumn: "X_Savat", eski: bazada[0], yangi: qatorlar }], urinish.current);
        if (!yozildi) { afterWrite("Xarid"); alert("Saqlash oxiriga yetmadi — oynani yopmasdan «Saqlash» tugmasini yana bosing."); return; }
      }
      afterWrite("Xarid");
      afterWrite("Xarid_Savat");
      setEditOpen(false);
      setIsAddMode(false);
      setTimeout(() => loadData(true), 800);
    } finally { setEditSaving(false); }
  }

  function openAddItem() {
    if (!xarid) return;
    const first = mahsulotlar[0];
    setIsAddMode(true);
    setEditNarxTekshir(false);
    // Yangi mahsulotga xarid chegirmasi qo'llanadi (handleUpdate). Avval tahrir oynasidan qolgan holat ishlatilib,
    // chegirmali xaridga qo'shilgan mahsulot chegirmasiz yozilardi — xarid summasi va ta'minotchi qarzi ortiqcha chiqardi
    {
      const f = xaridFoizi(savat);
      setEditChegHa(f > 0);
      setEditChegFoiz(f > 0 ? foizKiritma(f) : "");
    }
    setEditOmbor(""); setEditOmborOzgardi(false);
    setEditTaminotchi(xarid.Taminotchi_ID);
    setEditIzoh(xarid.Izoh || "");
    setEditSavat([{ id: uid(), Mahsulot_ID: first?.Mahsulot_ID || "", Soni: "", Narxi: first?.Tan_dollar || "", Narx_som: first?.Tan_som || "", Foiz: xaridFoizi(savat) > 0 ? String(xaridFoizi(savat)) : "" }]);
    setEditOpen(true);
  }

  async function handleEditRowSave() {
    if (!editRowItem || !xarid) return;
    setEditRowSaving(true);
    try {
      // Qator JOYIDA tuzatiladi (o'chirib qayta qo'shilmaydi): shu orada boshqa foydalanuvchi savatni qayta saqlagan bo'lsa,
      // eskisi o'chmay, mahsulot ikki marta yozilib qolardi
      const eskirgan = await eskirganlari("Xarid_Savat", "X_Savat", "X_Savat", [editRowItem]);
      const yangi: Record<string, string> = {
          Ombor_ID: editRowItem.Ombor_ID || mMap[editRowItem.Mahsulot_ID]?.Ombor_ID || "",
          Soni: editRowSoni, Blok: blokTahrir(editRowItem, editRowSoni, editRowItem.Mahsulot_ID, mMap[editRowItem.Mahsulot_ID]),
          Narxi: editRowNarxi, Narx_som: editRowNarxSom,
          // Qatorning o'z chegirmasi saqlanadi va summalarga qo'llanadi
          ...(() => { const f = qatorFoizi(editRowItem), k = f > 0 ? 1 - f / 100 : 1; return {
            Foiz: f > 0 ? String(f) : "",
            Foizli_narx: f > 0 ? String(num(editRowNarxSom) * k) : "0",
            Foizli_narx_dollar: f > 0 ? String(num(editRowNarxi) * k) : editRowNarxi,
            Jami_Summa: String(num(editRowSoni) * num(editRowNarxi) * k),
            Summa_Som: String(num(editRowSoni) * num(editRowNarxSom) * k),
          }; })(),
      };
      const saqlandi = eskirgan?.length === 0 && await belgiYoz("Xarid_Savat", "X_Savat", editRowItem.X_Savat, yangi);
      afterWrite("Xarid_Savat");
      if (eskirgan?.length) setEditRowItem(null);   // tahrir yopiladi — boshqa odam qo'ygan son ko'rinsin
      if (!saqlandi) { afterWrite("Xarid"); loadData(true); alert("Saqlanmadi — sahifa yangilandi. Mahsulotni tekshirib, qayta urinib ko'ring."); return; }
      setSavat(p => p.map(r => r.X_Savat === editRowItem.X_Savat ? { ...r, ...yangi } : r));
      setEditRowItem(null);
      setTimeout(() => loadData(true), 600);
    } finally { setEditRowSaving(false); }
  }

  async function handleDeleteSavatItem(s: XaridSavat) {
    await fetch("/api/sheets", { method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheet: "Xarid_Savat", idColumn: "X_Savat", idValue: s.X_Savat }) });
    afterWrite("Xarid_Savat");
    // Qator ro'yxatdan darhol olib tashlanadi, bazadan jim yangilanadi — skroll joyi o'zgarmaydi
    setSavat(p => p.filter(r => r !== s));
    setDeleteSavat(null);
    setTimeout(() => loadData(true), 600);
  }

  async function handleDeleteXarid() {
    if (!xarid) return;
    setDeleting(true);
    try {
      // Savat ekrandan emas, bazadan o'qiladi: shu orada qo'shilgan mahsulot egasiz qolib ketmasin. O'chmasa — xaridning o'zi ham qoladi
      const savati = await savatOqi("Xarid_Savat", "Xarid_ID", xarid.Xarid_ID);
      if (!savati || !await savatAlmashtir([{ sheet: "Xarid_Savat", idColumn: "X_Savat", eski: savati, yangi: [] }])) {
        alert("Xarid o'chirilmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return;
      }
      await fetch("/api/sheets", { method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheet: "Xarid", idColumn: "Xarid_ID", idValue: xarid.Xarid_ID }) });
      afterWrite("Xarid");
      afterWrite("Xarid_Savat");
      router.push("/xarid");
    } finally { setDeleting(false); }
  }

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => { const c = () => setIsMobile(window.innerWidth < 768); c(); window.addEventListener("resize", c); return () => window.removeEventListener("resize", c); }, []);

  const tItems = useMemo(() => taminotchilar.map(t => ({ id: t.Taminotchi_ID, label: t.Ism })), [taminotchilar]);
  const mItems = useMemo(() => mahsulotlar.map(m => ({ id: m.Mahsulot_ID, label: m.Nomi })), [mahsulotlar]);

  const jamiSumma    = useMemo(() => savat.reduce((s, r) => s + num(r.Summa_Som), 0), [savat]);
  const jamiSummaUsd = useMemo(() => savat.reduce((s, r) => s + Math.abs(num(r.Jami_Summa)), 0), [savat]);
  const editJamiSom  = useMemo(() => editSavat.reduce((s, r) => s + num(r.Soni) * num(r.Narx_som), 0), [editSavat]);
  const editJamiUsd  = useMemo(() => editSavat.reduce((s, r) => s + num(r.Soni) * num(r.Narxi), 0), [editSavat]);

  if (loading) return (
    <div className="page-content" style={{ display: "flex", justifyContent: "center", paddingTop: 80 }}>
      <div className="spinner--page"/>
    </div>
  );

  if (!xarid) return (
    <div className="page-content">
      <div className="empty">
        <div className="empty__icon">🛒</div>
        <p className="empty__title">Xarid topilmadi</p>
        <button className="btn btn--outline" onClick={() => router.back()}>← Orqaga</button>
      </div>
    </div>
  );

  function openCheg() {
    const f = xaridFoizi(savat);
    setChegHa(f > 0);
    setChegFoiz(f > 0 ? foizKiritma(f) : "");
    setChegOpen(true);
  }

  // Foizni xaridning BARCHA savat qatorlariga qo'llaydi va summalarni qayta hisoblaydi.
  // Formula app/xarid/page.tsx dagi bilan AYNAN bir xil (asos narx — Narx_som / Narxi,
  // chegirma esa Foizli_narx va summalarga qo'llanadi).
  async function handleChegirma() {
    if (!xarid) return;
    setChegSaving(true);
    const f = chegHa ? num(chegFoiz) : 0;
    const bor = f > 0;
    const k = bor ? 1 - f / 100 : 1;
    const s15 = (n: number) => String(Number(n.toPrecision(15)));
    try {
      // Soni va narxi ekrandan emas, BAZADAN olinadi va faqat chegirma ustunlari yoziladi: sahifa ochiq turganda boshqa foydalanuvchi
      // tuzatgan son yoki narx eskisiga qaytib ketmaydi
      const savati = await savatOqi("Xarid_Savat", "Xarid_ID", xarid.Xarid_ID);
      let yozildi = !!savati;
      for (const r of savati || []) {
        yozildi = await belgiYoz("Xarid_Savat", "X_Savat", r.X_Savat, {
            Foiz: bor ? String(f) : "",
            Foizli_narx: bor ? s15(num(r.Narx_som) * k) : "0",
            Foizli_narx_dollar: bor ? s15(num(r.Narxi) * k) : r.Narxi,
            Jami_Summa: s15(num(r.Soni) * num(r.Narxi) * k),
            Summa_Som: s15(num(r.Soni) * num(r.Narx_som) * k),
        });
        if (!yozildi) break;
      }
      afterWrite("Xarid_Savat");
      if (!yozildi) { alert("Chegirma to'liq saqlanmadi — internet aloqasini tekshirib, «Saqlash»ni yana bosing."); return; }
      setChegOpen(false);
      setTimeout(() => loadData(true), 800);
    } finally { setChegSaving(false); }
  }

  async function openQaytar() {
    setQaytarForm({ Ism: "", Telefon: "", Boshlangich_som: "", Boshlangich_Balans: "" });
    setQaytarInfo(null);
    setQaytarOpen(true);
    try {
      const tid = String(xarid?.Taminotchi_ID || "").trim();
      const [xR, pR] = await Promise.all([
        fetchSheetWhere("Xarid", "Taminotchi_ID", tid),
        fetchSheetWhere("X_Tolov", "Taminotchi_ID", tid),
      ]);
      setQaytarInfo({ xarid: (xR.data || []).length, tolov: (pR.data || []).length });
    } catch { setQaytarInfo({ xarid: 0, tolov: 0 }); }
  }

  async function handleQaytar() {
    if (!xarid || !qaytarForm.Ism.trim()) return;
    setQaytarSaving(true);
    try {
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, "0");
      const vaqt = `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
      // AYNAN o'sha Taminotchi_ID bilan yoziladi — shunda barcha xarid va to'lovlar
      // avtomat qayta bog'lanadi (ular hech qachon o'chmagan, faqat karta yo'q edi).
      await fetch("/api/sheets", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheet: "Taminotchi", row: {
          Taminotchi_ID: xarid.Taminotchi_ID,
          Ism: qaytarForm.Ism.trim(),
          Telefon: qaytarForm.Telefon.trim(),
          Valyuta: "So'm",
          Boshlangich_Balans: qaytarForm.Boshlangich_Balans.trim(),
          Boshlangich_som: qaytarForm.Boshlangich_som.trim(),
          Qoshilgan_Vaqt: vaqt,
          Qoshdi: user?.pochta || "",
        } }) });
      afterWrite("Taminotchi");
      setQaytarOpen(false);
      setTimeout(() => loadData(true), 800);
    } finally { setQaytarSaving(false); }
  }

  const tNomi = taminotchiNomi(xarid.Taminotchi_ID, tMap[xarid.Taminotchi_ID], "—", tStatus[xarid.Taminotchi_ID]);
  const tOchirilgan = ochirilganmi(xarid.Taminotchi_ID, tMap[xarid.Taminotchi_ID], tStatus[xarid.Taminotchi_ID]);
  // Qaytarish formasi FAQAT nomi butunlay yo'qolganda kerak (eski qattiq o'chirish).
  // Yumshoq o'chirilganda nom saqlanib qolgan — Firma sahifasidan bir bosishda tiklanadi.
  const tNomiYoq = nomiYoqolgan(xarid.Taminotchi_ID, tMap[xarid.Taminotchi_ID]);
  const raqam = xarid.Sotuv_Raqami || "—";
  // SONI ustuni: blok qatori bo'lsa eng uzun "1 blok + 1 dona = 25" BIR QATORGA sig'adigan kenglik (lib/matn-eni.ts)
  const xSoniW = Math.min(220, savat.reduce((w, r) => {
    const bm = blokMatn(r.Soni, r.Blok, mMap[r.Mahsulot_ID]);
    return bm ? Math.max(w, Math.ceil(matnEni(bm + " =", 11, 600) + 4 + matnEni(fmt(r.Soni), 14, 700)) + 20) : w;
  }, 120));
  const xGrid = `48px 1fr ${xSoniW}px 140px 160px 72px`;

  return (
    <>
      {/* ── Header ── */}
      {/* Balandlik qat'iy emas (eng kami --header-h): tor ekranda sarlavha o'ralsa — sarlavha cho'ziladi, kontent ustiga chiqmaydi */}
      <header className="header" style={{ borderBottom: "1px solid var(--border)", height: "auto", minHeight: "var(--header-h)" }}>
        <div className="header__inner" style={{ gap: isMobile ? 10 : 12, flexWrap: isMobile ? "wrap" : "nowrap", height: "auto", minHeight: "calc(var(--header-h) - 1px)", paddingTop: 6, paddingBottom: 6 }}>
          <button onClick={() => router.back()}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--white)", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "var(--text-2)", flexShrink: 0 }}>
            <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
            Orqaga
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1 style={{ fontSize: isMobile ? 17 : 20, fontWeight: 800, lineHeight: 1.2 }}>Xarid #{raqam}</h1>
              <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>
                {xarid.Sana}
                {/* Xarid qaysi omborga tushgan — telefonda sarlavha tor, pastda (kontent boshida) ko'rsatiladi */}
                {!isMobile && xaridOmbori.hammasi.length > 0 && <> · Ombor: <b data-xarid-ombor-sarlavha="" style={{ color: "var(--text-2)" }}>{xaridOmbori.hammasi.map(omborNomi).join(", ")}</b></>}
              </p>
            </div>
            <button onClick={() => {
                if (!xarid) return;
                sessionStorage.setItem(`xchek_${xarid.Xarid_ID}`, JSON.stringify({ savat, mMap }));
                const p = new URLSearchParams({ sana: xarid.Sana, firma: tNomi, raqam, tid: xarid.Taminotchi_ID });
                router.push(`/xarid/${xarid.Xarid_ID}/chek?${p.toString()}`);
              }} title="Chek — chop etish"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: isMobile ? "8px 11px" : "8px 16px", border: "1px solid #ddd6fe", borderRadius: "var(--radius)", background: "#f5f3ff", cursor: "pointer", fontSize: 13, fontWeight: 700, color: "#7c3aed", flexShrink: 0 }}>
              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>{!isMobile && <span>Chek</span>}
            </button>
            <button onClick={openEdit} title="Tahrirlash"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: isMobile ? "8px 11px" : "8px 16px", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--white)", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "var(--text-2)", flexShrink: 0 }}>
              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>{!isMobile && <span>Tahrirlash</span>}
            </button>
            <button onClick={() => setDeleteOpen(true)} title="O'chirish"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: isMobile ? "8px 11px" : "8px 16px", border: "1px solid #fecaca", borderRadius: "var(--radius)", background: "var(--white)", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#ef4444", flexShrink: 0 }}>
              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>{!isMobile && <span>O&apos;chirish</span>}
            </button>
          </div>
        </div>
      </header>

      <div className="page-content" style={{ maxWidth: 1000 }}>

        {isMobile && xaridOmbori.hammasi.length > 0 && (
          <p style={{ fontSize: 12.5, color: "var(--text-3)", marginBottom: 10 }}>
            Ombor: <b data-xarid-ombor-sarlavha="" style={{ color: "var(--text-2)" }}>{xaridOmbori.hammasi.map(omborNomi).join(", ")}</b>
          </p>
        )}
        {/* «Omborga» belgisi (lib/ombor-transfer.ts): Ha — xarid mahsulotlari omborga qo'shilgan, Yo'q — qo'shilmagan.
            «Akt sverka» — pul hisob-kitobi, bunga aloqasi yo'q. Sarlavhada emas: telefonda sarlavha tor — uzun satr uni cho'zib yuborardi.
            Eski (26.12.2026 dan oldingi) omborda turgan xaridda ko'rsatilmaydi — tasdiq kerak emas (lib/ombor-transfer.ts omborTugmasiKerakmi) */}
        {(() => {
          if (omborBosilgan !== xarid.Xarid_ID && !omborTugmasiKerakmi(xarid as unknown as Record<string, unknown>)) return null;
          const kirgan = xaridOmborgaKirgan(xarid as unknown as Record<string, unknown>);
          return (
            <div data-xarid-ombor-holat={kirgan ? "ha" : "yoq"} style={{ display: "flex", alignItems: "center", gap: "8px 12px", flexWrap: "wrap", background: kirgan ? "#f0fdf4" : "#fffbeb", border: `1px solid ${kirgan ? "#bbf7d0" : "#fde68a"}`, borderRadius: "var(--radius)", padding: "8px 12px", marginBottom: isMobile ? 12 : 16 }}>
              <p style={{ flex: "1 1 220px", fontSize: 13, fontWeight: 700, color: kirgan ? "#15803d" : "#b45309", lineHeight: 1.4 }}>
                {kirgan ? "✓ Mahsulotlar omborga qo'shilgan" : "⏳ Mahsulotlar omborga hali qo'shilmagan — «Ha» bosilganda qo'shiladi"}
              </p>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)" }}>Omborga</span>
                <HaYoq nom="omborga" ha={kirgan} band={omborBand} onTanla={omborgaBelgi}/>
              </span>
            </div>
          );
        })()}

        {/* ── Stats ── */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,1fr)", gap: isMobile ? 10 : 16, marginBottom: isMobile ? 16 : 24 }}>
          <div onClick={() => router.push(`/taminotchi/${xarid.Taminotchi_ID}`)} style={{ gridColumn: isMobile ? "1 / -1" : undefined, background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", padding: isMobile ? "16px 18px" : "20px 24px", cursor: "pointer" }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".06em", marginBottom: 10 }}>TA&apos;MINOTCHI</p>
            <p style={{ fontSize: isMobile ? (tOchirilgan ? 15 : 17) : (tOchirilgan ? 17 : 20), fontWeight: 800, color: tOchirilgan ? "var(--text-3)" : "var(--primary)", fontStyle: tOchirilgan ? "italic" : "normal" }}>{tNomi}</p>
            {/* Karta bosilsa firmaga o'tadi — ichidagi tugmalarda stopPropagation shart (aks holda oynasi ochilmay, sahifa almashib ketadi) */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
              <p style={{ fontSize: 12, color: "var(--text-3)" }}>{xarid.Sana}</p>
              {tNomiYoq && isAdmin && (
                <button onClick={e => { e.stopPropagation(); openQaytar(); }}
                  title="O'chirilgan ta'minotchi kartasini qaytarish — xaridlar va to'lovlar yana nomi bilan ko'rinadi"
                  style={{ fontSize: 11, fontWeight: 700, color: "var(--primary)", background: "var(--white)", border: "1px solid var(--primary)", padding: "2px 10px", borderRadius: 20, cursor: "pointer", whiteSpace: "nowrap" }}>
                  ↩ Qaytarish
                </button>
              )}
              {xaridFoizi(savat) > 0 ? (
                <button onClick={e => { e.stopPropagation(); openCheg(); }} title="Chegirmani o'zgartirish"
                  style={{ fontSize: 11.5, fontWeight: 800, color: "#b45309", background: "#fef3c7", border: "1.5px solid #f59e0b", padding: "2px 10px", borderRadius: 20, whiteSpace: "nowrap", cursor: "pointer" }}>
                  Chegirma −{foizMatn(xaridFoizi(savat))} ✎
                </button>
              ) : (
                <button onClick={e => { e.stopPropagation(); openCheg(); }} title="Bu xaridga chegirma qo'shish"
                  style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-2)", background: "var(--white)", border: "1px dashed var(--border)", padding: "2px 10px", borderRadius: 20, whiteSpace: "nowrap", cursor: "pointer" }}>
                  + Chegirma
                </button>
              )}
            </div>
          </div>
          <div style={{ background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", padding: isMobile ? "13px 14px" : "20px 24px", minWidth: 0 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".06em", marginBottom: 10 }}>JAMI MAHSULOT</p>
            <p style={{ fontSize: isMobile ? 20 : 26, fontWeight: 800, color: "var(--text)" }}>
              {savat.length} <span style={{ fontSize: 14, fontWeight: 600 }}>ta</span>
            </p>
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--text-2)", marginTop: 4 }}>
              {fmt(savat.reduce((s, r) => s + num(r.Soni), 0))} <span style={{ fontSize: 11, fontWeight: 600 }}>kg</span>
            </p>
          </div>
          <div style={{ background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", padding: isMobile ? "13px 14px" : "20px 24px", minWidth: 0 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".06em", marginBottom: 10 }}>JAMI SUMMA</p>
            {jamiSumma !== 0 && <p style={{ fontSize: isMobile ? 16 : 22, fontWeight: 800, color: "var(--text)" }}>{jamiSumma.toLocaleString("ru-RU")} <span style={{fontSize:12,fontWeight:600}}>so&apos;m</span></p>}
            {jamiSummaUsd !== 0 && <p style={{ fontSize: isMobile ? 16 : 22, fontWeight: 800, color: "#2563eb", marginTop: jamiSumma!==0?4:0 }}>${jamiSummaUsd.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}</p>}
            {jamiSumma === 0 && jamiSummaUsd === 0 && <p style={{ fontSize: isMobile ? 16 : 22, fontWeight: 800 }}>0</p>}
          </div>
        </div>

        {/* ── Mahsulotlar ── */}
        <div style={{ background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>Mahsulotlar</span>
            <button onClick={openAddItem}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--white)", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "var(--text-2)" }}>
              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
              Yangi mahsulot
            </button>
          </div>
          {!isMobile && (
          <div style={{ display: "grid", gridTemplateColumns: xGrid, padding: "10px 20px", background: "var(--bg)", borderBottom: "1px solid var(--border)" }}>
            {["#", "MAHSULOT", "SONI", "NARX", "JAMI", ""].map(h => (
              <span key={h} style={{ fontSize: 10, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".05em" }}>{h}</span>
            ))}
          </div>
          )}
          {savat.length === 0 && (
            <div style={{ padding: "32px 20px", textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>Mahsulot topilmadi</div>
          )}
          {savat.map((s, i) => {
            const m = mMap[s.Mahsulot_ID];
            const isEditing = editRowItem?.X_Savat === s.X_Savat;
            const jami = isEditing
              ? num(editRowSoni) * (num(editRowNarxSom) || num(editRowNarxi))
              : num(s.Soni) * (num(s.Narx_som) || num(s.Narxi));
            const narx = num(s.Narx_som) > 0 ? num(s.Narx_som) : num(s.Narxi);
            if (isMobile) return (
              <div key={s.X_Savat || i} style={{ padding: "12px 16px", borderBottom: i < savat.length - 1 ? "1px solid var(--border)" : "none", background: isEditing ? "#f0f9ff" : "transparent" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{i + 1}. {m?.Nomi || "—"}</span>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    {isEditing ? (<>
                      <button onClick={handleEditRowSave} disabled={editRowSaving} style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "#dcfce7", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#16a34a" }}>{editRowSaving ? <span className="spinner" style={{ width: 12, height: 12 }}/> : <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7"/></svg>}</button>
                      <button onClick={() => setEditRowItem(null)} style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "#fee2e2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#ef4444" }}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button>
                    </>) : (<>
                      <button onClick={() => { setEditRowItem(s); setEditRowSoni(s.Soni); setEditRowNarxi(s.Narxi); setEditRowNarxSom(s.Narx_som); }} style={{ width: 30, height: 30, borderRadius: 8, border: "1px solid #dbeafe", background: "#eff6ff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#2563eb" }}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>
                      <button onClick={() => setDeleteSavat(s)} style={{ width: 30, height: 30, borderRadius: 8, border: "1px solid #fee2e2", background: "#fef2f2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#ef4444" }}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>
                    </>)}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {isEditing ? (
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input autoFocus value={editRowSoni} onChange={e => setEditRowSoni(e.target.value)} type="number" style={{ width: 58, padding: "6px 8px", border: "1.5px solid var(--primary)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700, outline: "none", textAlign: "center" }}/>
                      <span style={{ color: "var(--text-3)" }}>×</span>
                      <input value={num(editRowNarxSom) > 0 ? editRowNarxSom : editRowNarxi} onChange={e => num(editRowNarxSom) > 0 ? setEditRowNarxSom(e.target.value) : setEditRowNarxi(e.target.value)} inputMode="decimal" style={{ width: 88, padding: "6px 8px", border: "1.5px solid var(--primary)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700, outline: "none", textAlign: "center" }}/>
                      <span style={{ fontSize: 13, fontWeight: 800, color: "var(--primary)" }}>= {fmt(jami)}</span>
                    </span>
                  ) : (
                    <span style={{ fontSize: 13, color: "var(--text-2)" }}>{fmt(s.Soni)}{blokMatn(s.Soni, s.Blok, m) ? <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-3)" }}> ({blokMatn(s.Soni, s.Blok, m)})</span> : null} × {fmt(narx)} = <b style={{ color: "var(--text)", fontSize: 14 }}>{fmt(jami)} {num(s.Narx_som) > 0 ? "so'm" : "$"}</b></span>
                  )}
                </div>
              </div>
            );
            return (
              <div key={s.X_Savat || i} style={{
                display: "grid", minWidth: isMobile ? 660 : undefined, gridTemplateColumns: xGrid,
                padding: isEditing ? "8px 20px" : "13px 20px", alignItems: "center",
                borderBottom: i < savat.length - 1 ? "1px solid var(--border)" : "none",
                background: isEditing ? "#f0f9ff" : "transparent",
              }}>
                <span style={{ fontSize: 13, color: "var(--text-3)" }}>{i + 1}</span>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{m?.Nomi || "—"}</span>

                {isEditing ? (
                  <input type="number" autoFocus value={editRowSoni} onChange={e => setEditRowSoni(e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", border: "1.5px solid var(--primary)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700, outline: "none", textAlign: "center" }}/>
                ) : blokMatn(s.Soni, s.Blok, m) ? (
                  // Blok bilan kiritilgan — YONMA-YON, blok sondan oldin: "2 blok = 32"
                  <span style={{ display: "flex", alignItems: "baseline", columnGap: 4, whiteSpace: "nowrap" }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)" }}>{blokMatn(s.Soni, s.Blok, m)} =</span>
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{fmt(s.Soni)}</span>
                  </span>
                ) : (
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{fmt(s.Soni)}</span>
                )}

                {isEditing ? (
                  <input value={num(editRowNarxSom) > 0 ? editRowNarxSom : editRowNarxi}
                    onChange={e => num(editRowNarxSom) > 0 ? setEditRowNarxSom(e.target.value) : setEditRowNarxi(e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", border: "1.5px solid var(--primary)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700, outline: "none", textAlign: "center" }}/>
                ) : (
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{fmt(narx)}</span>
                )}

                <span style={{ fontSize: 14, fontWeight: 800, color: isEditing ? "var(--primary)" : "var(--text)" }}>{fmt(jami)}</span>

                <div style={{ display: "flex", gap: 4 }}>
                  {isEditing ? (
                    <>
                      <button onClick={handleEditRowSave} disabled={editRowSaving}
                        style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "#dcfce7", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#16a34a" }}>
                        {editRowSaving ? <span className="spinner" style={{ width: 12, height: 12 }}/> : <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7"/></svg>}
                      </button>
                      <button onClick={() => setEditRowItem(null)}
                        style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "#fee2e2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#ef4444" }}>
                        <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
                      </button>
                    </>
                  ) : (
                  <>
                  <button onClick={() => { setEditRowItem(s); setEditRowSoni(s.Soni); setEditRowNarxi(s.Narxi); setEditRowNarxSom(s.Narx_som); }}
                    style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#2563eb" }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#dbeafe")}
                    onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                  </button>
                  <button onClick={() => setDeleteSavat(s)}
                    style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#ef4444" }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#fee2e2")}
                    onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                    <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  </button>
                  </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

      </div>

      {/* ── Yangi mahsulot Modal (add mode) ── */}
      {/* Saqlanayotganda oyna yopilmaydi: yopilib «Tahrirlash» ochilsa, saqlash natijasi uning ro'yxatini almashtirib yuborardi */}
      {editOpen && isAddMode && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(15,42,76,.42)", backdropFilter: "blur(4px)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20 }}
          onClick={() => { if (!editSaving) setEditOpen(false); }}>
          <div style={{ background: "var(--white)", borderRadius: isMobile ? "20px 20px 0 0" : 16, width: isMobile ? "100%" : "97vw", maxWidth: isMobile ? "100%" : 900, height: isMobile ? undefined : "92vh", maxHeight: isMobile ? "92dvh" : undefined, display: "flex", flexDirection: "column", overflow: "hidden" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 24px", borderBottom: "1px solid var(--border)" }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: "#fff7ed", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <svg width="20" height="20" fill="none" stroke="#f97316" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
              </div>
              <div style={{ flex: 1 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Yangi mahsulot qo&apos;shish</h2>
                <p style={{ fontSize: 12, color: "var(--text-3)" }}>Xarid #{raqam} — {tNomi}</p>
              </div>
              <button onClick={() => { if (!editSaving) setEditOpen(false); }} disabled={editSaving} style={{ width: 36, height: 36, borderRadius: 8, border: "1px solid var(--border)", background: "var(--white)", cursor: editSaving ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
              {/* Ombor — yangi qatorlar shu omborga tushadi (standart: xaridning o'z ombori) */}
              <div style={{ marginBottom: 12 }}>
                <XaridOmbor value={editOmborEff} omborlar={tanlovOmborlar} barcha={omborlar} onChange={v => { setEditOmbor(v); setEditOmborOzgardi(true); }} />
              </div>
              <XaridOmborOgohi boshqa={boshqaOmborlilar(editSavat, mMap, () => editOmborEff)} xaridOmbori={editOmborEff} barcha={omborlar} />
              <div style={{ marginBottom: 10 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)", letterSpacing: ".06em" }}>MAHSULOTLAR</span>
              </div>
              {editSavat.map(s => {
                const jamiTxt = num(s.Soni) > 0
                  ? num(s.Narx_som) > 0
                    ? (num(s.Soni) * num(s.Narx_som)).toLocaleString("ru-RU")
                    : num(s.Narxi) > 0
                      ? "$" + (num(s.Soni) * num(s.Narxi)).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                      : "—"
                  : "—";
                const narxXato = editNarxTekshir && narxXatomi(s);
                const ikkalasi = narxXato && !!num(s.Narxi) && !!num(s.Narx_som);
                const narxChegara = narxXato ? "1px solid #ef4444" : "1px solid var(--border)";
                const ikkalasiIzoh = ikkalasi && (
                  <p data-narx-xato="" style={{ fontSize: 11, fontWeight: 600, color: "#ef4444", margin: isMobile ? "6px 0 0" : "0 0 8px" }}>So&apos;m va dollar narxlardan birini tanlash kerak</p>
                );
                if (isMobile) return (
                  <div key={s.id} style={{ marginBottom: 10, padding: "10px 12px", background: "var(--bg-2)", borderRadius: "var(--radius)", border: "1px solid var(--border)" }}>
                    <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v => updateEditItem(s.id, "Mahsulot_ID", v)} placeholder="Mahsulot..."/>
                      </div>
                      <button onClick={() => setEditSavat(p => p.filter(r => r.id !== s.id))} style={{ width: 38, height: 38, borderRadius: 8, border: "none", background: "#fee2e2", color: "#ef4444", cursor: "pointer", flexShrink: 0, fontSize: 20, fontWeight: 700, lineHeight: 1 }}>−</button>
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      {s.Blok !== undefined
                        ? <div style={{ width: 110 }}><DBlokDona s={s} onUpdate={updateEditItem} style={{ padding: "8px 4px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600 }}/></div>
                        : <input value={s.Soni} onChange={e => updateEditItem(s.id, "Soni", e.target.value)} placeholder="Soni" type="number"
                            style={{ width: 56, padding: "8px 6px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", textAlign: "center" }}/>}
                      <DBlokIzoh s={s} mMap={mMap} style={{ order: 9, flexBasis: "100%" }}/>
                      <input value={s.Narxi} onChange={e => updateEditItem(s.id, "Narxi", e.target.value)} placeholder="$" inputMode="decimal"
                        style={{ width: 74, padding: "8px 6px", border: narxChegara, borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", color: "#2563eb", textAlign: "center" }}/>
                      <input value={s.Narx_som} onChange={e => updateEditItem(s.id, "Narx_som", e.target.value)} placeholder="so'm" inputMode="decimal"
                        style={{ width: 86, padding: "8px 6px", border: narxChegara, borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", textAlign: "center" }}/>
                      <span style={{ flex: 1, minWidth: 0, textAlign: "right", fontSize: 13, fontWeight: 800, color: num(s.Narx_som) > 0 ? "var(--text)" : "#2563eb" }}>= {jamiTxt}</span>
                    </div>
                    {ikkalasiIzoh}
                  </div>
                );
                return (
                <Fragment key={s.id}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: ikkalasi ? 2 : 8 }}>
                  <div style={{ flex: 3, minWidth: 0 }}>
                    <SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v => updateEditItem(s.id, "Mahsulot_ID", v)} placeholder="Mahsulot..."/>
                  </div>
                  <DBlokIzoh s={s} mMap={mMap} style={{ flexShrink: 0, whiteSpace: "nowrap" }}/>
                  {s.Blok !== undefined
                    ? <div style={{ width: 150, flexShrink: 0 }}><DBlokDona s={s} onUpdate={updateEditItem} style={{ padding: "10px 4px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600 }}/></div>
                    : <input type="number" value={s.Soni} onChange={e => updateEditItem(s.id, "Soni", e.target.value)} placeholder="Miqdor"
                        style={{ width: 90, padding: "10px 10px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", textAlign: "center" }}/>}
                  <input value={s.Narxi} onChange={e => updateEditItem(s.id, "Narxi", e.target.value)} placeholder="Narx ($)"
                    style={{ width: 100, padding: "10px 10px", border: narxChegara, borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", color: "#2563eb", textAlign: "center" }}/>
                  <input value={s.Narx_som} onChange={e => updateEditItem(s.id, "Narx_som", e.target.value)} placeholder="Narx (so'm)"
                    style={{ width: 120, padding: "10px 10px", border: narxChegara, borderRadius: "var(--radius)", fontSize: 13, fontWeight: 600, outline: "none", textAlign: "center" }}/>
                  <div style={{ minWidth: 110, padding: "10px 10px", background: "var(--bg)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700, textAlign: "right", color: num(s.Narx_som) > 0 ? "var(--text)" : "#2563eb" }}>
                    {jamiTxt}
                  </div>
                  <button onClick={() => setEditSavat(p => p.filter(r => r.id !== s.id))}
                    style={{ width: 36, height: 40, borderRadius: 8, border: "none", background: "#dbeafe", color: "#2563eb", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 20, fontWeight: 700, lineHeight: 1 }}>
                    −
                  </button>
                </div>
                {ikkalasiIzoh}
                </Fragment>
                );
              })}
              <button onClick={() => { const first = mahsulotlar[0]; setEditSavat(p => [...p, { id: uid(), Mahsulot_ID: first?.Mahsulot_ID || "", Soni: "", Narxi: first?.Tan_dollar || "", Narx_som: first?.Tan_som || "", Foiz: xaridFoizi(savat) > 0 ? String(xaridFoizi(savat)) : "" }]); }}
                style={{ display: "flex", alignItems: "center", gap: 4, padding: "7px 14px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, fontWeight: 600, background: "var(--white)", cursor: "pointer", color: "var(--text-2)", marginTop: 4 }}>
                <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                Qo&apos;shish
              </button>
              {editSavat.length > 0 && (
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 16, padding: "10px 14px", background: "var(--bg)", borderRadius: "var(--radius)", marginTop: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)" }}>Jami:</span>
                  {editJamiSom > 0 && <span style={{ fontSize: 14, fontWeight: 700 }}>{fmtSom(editJamiSom)}</span>}
                  {editJamiUsd > 0 && <span style={{ fontSize: 14, fontWeight: 700, color: "#2563eb" }}>{fmtUsd(editJamiUsd)}</span>}
                </div>
              )}
              {/* Xarid chegirmasi yangi mahsulotga ham qo'llanadi (openAddItem) — summa chegirmagacha ko'rsatilgan */}
              {editChegHa && num(editChegFoiz) > 0 && (
                <p data-qoshish-chegirma="" style={{ marginTop: 6, textAlign: "right", fontSize: 12, fontWeight: 700, color: "#b45309" }}>
                  {`Xarid chegirmasi −${foizMatn(num(editChegFoiz))} qo'llanadi`}
                </p>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "16px 24px", borderTop: "1px solid var(--border)" }}>
              <button className="btn btn--outline" disabled={editSaving} onClick={() => { if (!editSaving) setEditOpen(false); }}>Bekor</button>
              <button className="btn btn--primary" onClick={handleUpdate}
                disabled={editSaving || editSavat.filter(s => s.Mahsulot_ID && s.Soni).length === 0}>
                {editSaving && <span className="spinner"/>} Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Drawer (tahrirlash mode) ── */}
      {editOpen && !isAddMode && (
        <>
          <div className="drawer-overlay" onClick={() => setEditOpen(false)}/>
          <div className="drawer" style={{ width: 520 }}>
            <div className="drawer__head">
              <button className="drawer__back" onClick={() => setEditOpen(false)}>
                <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
              </button>
              <span className="drawer__title">Xarid #{raqam} tahrirlash</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn--outline btn--sm" onClick={() => setEditOpen(false)}>Bekor</button>
                <button className="btn btn--primary btn--sm" onClick={handleUpdate}
                  disabled={editSaving || !editTaminotchi || !editSana || editSavat.filter(s => s.Mahsulot_ID && s.Soni).length === 0}>
                  {editSaving && <span className="spinner"/>} Saqlash
                </button>
              </div>
            </div>
            <div className="drawer__body">
              <div className="drawer__section">
                <p className="drawer__section-label">Ta&apos;minotchi *</p>
                <SearchSelect items={tItems} value={editTaminotchi} onChange={setEditTaminotchi} placeholder="Ta'minotchi tanlang..."/>
              </div>
              <div className="drawer__section">
                <p className="drawer__section-label">Sana *</p>
                <div className="field"><input type="date" value={editSana} onChange={e => setEditSana(e.target.value)} /></div>
              </div>
              <div className="drawer__section">
                <p className="drawer__section-label">Izoh</p>
                <div className="field"><IzohSelect value={editIzoh} onChange={v => setEditIzoh(v)} options={izohOpts} placeholder="Ixtiyoriy..."/></div>
              </div>
              <div className="drawer__section">
                <p className="drawer__section-label">Ombor</p>
                <XaridOmbor yorliqsiz value={editOmborEff} omborlar={tanlovOmborlar} barcha={omborlar} onChange={v => { setEditOmbor(v); setEditOmborOzgardi(true); }} />
                <div style={{ marginTop: 8 }}>
                  <XaridOmborOgohi aralash={editOmborOzgardi ? undefined : xaridOmbori.hammasi} boshqa={boshqaOmborlilar(editSavat, mMap, editQatorOmbori)} xaridOmbori={editOmborEff} barcha={omborlar} />
                </div>
              </div>
              <div className="drawer__section">
                <p className="drawer__section-label">Chegirma bormi?</p>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ display: "inline-flex", borderRadius: 10, overflow: "hidden", border: "1px solid var(--border)" }}>
                    <button type="button" onClick={() => setEditChegHa(true)}
                      style={{ padding: "7px 20px", fontSize: 13, fontWeight: 700, border: "none", cursor: "pointer",
                        background: editChegHa ? "var(--primary)" : "var(--white)", color: editChegHa ? "#fff" : "var(--text-2)" }}>Ha</button>
                    <button type="button" onClick={() => setEditChegHa(false)}
                      style={{ padding: "7px 20px", fontSize: 13, fontWeight: 700, border: "none", borderLeft: "1px solid var(--border)", cursor: "pointer",
                        background: !editChegHa ? "var(--primary)" : "var(--white)", color: !editChegHa ? "#fff" : "var(--text-2)" }}>Yo&apos;q</button>
                  </div>
                  {editChegHa && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input value={editChegFoiz} onChange={e => setEditChegFoiz(e.target.value)} inputMode="decimal" placeholder="0"
                        style={{ width: 90, padding: "8px 12px", border: "1px solid #f59e0b", borderRadius: "var(--radius)", fontSize: 14, fontWeight: 700, outline: "none", textAlign: "center" }}/>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#b45309" }}>%</span>
                    </div>
                  )}
                </div>
                {editChegHa && num(editChegFoiz) > 0 && (
                  <p style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 8 }}>
                    Foiz barcha mahsulotlarga qo&apos;llanadi. Jami:{" "}
                    <b style={{ color: "#b45309" }}>
                      {Math.round(editSavat.reduce((a, r) => a + num(r.Soni) * num(r.Narx_som), 0) * (1 - num(editChegFoiz) / 100)).toLocaleString("ru-RU")} so&apos;m
                    </b>
                  </p>
                )}
              </div>
              <div className="drawer__section">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <p className="drawer__section-label" style={{ margin: 0 }}>Mahsulotlar</p>
                  <button className="btn btn--primary btn--sm" onClick={() => {
                    const first = mahsulotlar[0];
                    setEditSavat(p => [...p, { id: uid(), Mahsulot_ID: first?.Mahsulot_ID || "", Soni: "", Narxi: first?.Tan_dollar || "", Narx_som: first?.Tan_som || "", Foiz: xaridFoizi(savat) > 0 ? String(xaridFoizi(savat)) : "" }]);
                  }}>
                    <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg> Yangi
                  </button>
                </div>
                {editSavat.map((s, i) => (
                  <div key={s.id} style={{ background: "var(--bg)", borderRadius: "var(--radius-lg)", padding: "12px", marginBottom: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-3)" }}>#{i + 1}</span>
                      <button className="icon-btn icon-btn--red" style={{ width: 26, height: 26 }} onClick={() => setEditSavat(p => p.filter(r => r.id !== s.id))}>
                        <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
                      </button>
                    </div>
                    <div className="field" style={{ marginBottom: 8 }}>
                      <SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v => updateEditItem(s.id, "Mahsulot_ID", v)} placeholder="Mahsulot tanlang..."/>
                    </div>
                    <div className="grid-2">
                      <div className="field"><label>{s.Blok !== undefined ? "Miqdor (blok / dona)" : "Miqdor (kg)"}</label>
                        {s.Blok !== undefined
                          ? <DBlokDona s={s} onUpdate={updateEditItem} style={{ padding: "10px 6px" }}/>
                          : <input type="number" value={s.Soni} onChange={e => updateEditItem(s.id, "Soni", e.target.value)} placeholder="0"/>}
                        <DBlokIzoh s={s} mMap={mMap} style={{ display: "inline-block", marginTop: 6 }}/></div>
                      <div className="field"><label>Narxi ($)</label><input value={s.Narxi} onChange={e => updateEditItem(s.id, "Narxi", e.target.value)} placeholder="0.00" style={{ color: "#2563eb", fontWeight: 700 }}/></div>
                      <div className="field"><label>Narxi (so&apos;m)</label><input value={s.Narx_som} onChange={e => updateEditItem(s.id, "Narx_som", e.target.value)} placeholder="0"/></div>
                      <div className="field"><label>Jami</label>
                        <div style={{ padding: "10px 14px", background: "var(--white)", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 13, fontWeight: 700 }}>
                          {num(s.Soni) && num(s.Narx_som) ? fmtSom(num(s.Soni) * num(s.Narx_som))
                            : num(s.Soni) && num(s.Narxi) ? <span style={{ color: "#2563eb" }}>{fmtUsd(num(s.Soni) * num(s.Narxi))}</span> : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                {editSavat.length > 0 && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 16, padding: "10px 14px", background: "var(--bg)", borderRadius: "var(--radius)" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)" }}>Jami:</span>
                    {editJamiSom > 0 && <span style={{ fontSize: 14, fontWeight: 700 }}>{fmtSom(editJamiSom)}</span>}
                    {editJamiUsd > 0 && <span style={{ fontSize: 14, fontWeight: 700, color: "#2563eb" }}>{fmtUsd(editJamiUsd)}</span>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Xarid chegirmasini belgilash ── */}
      {chegOpen && (
        <div className="modal-overlay" onClick={() => !chegSaving && setChegOpen(false)}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border)" }}>
              <p style={{ fontSize: 16, fontWeight: 800 }}>Chegirma</p>
              <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 3 }}>
                Foiz xaridning BARCHA mahsulotlariga qo&apos;llanadi va summalar qayta hisoblanadi.
              </p>
            </div>

            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Chegirma bormi?</label>
                <div style={{ display: "inline-flex", borderRadius: 10, overflow: "hidden", border: "1px solid var(--border)" }}>
                  <button onClick={() => setChegHa(true)}
                    style={{ padding: "7px 20px", fontSize: 13, fontWeight: 700, border: "none", cursor: "pointer",
                      background: chegHa ? "var(--primary)" : "var(--white)", color: chegHa ? "#fff" : "var(--text-2)" }}>Ha</button>
                  <button onClick={() => setChegHa(false)}
                    style={{ padding: "7px 20px", fontSize: 13, fontWeight: 700, border: "none", borderLeft: "1px solid var(--border)", cursor: "pointer",
                      background: !chegHa ? "var(--primary)" : "var(--white)", color: !chegHa ? "#fff" : "var(--text-2)" }}>Yo&apos;q</button>
                </div>
              </div>

              {chegHa && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Foiz (%)</label>
                  <input value={chegFoiz} onChange={e => setChegFoiz(e.target.value)} inputMode="decimal" placeholder="masalan 13" autoFocus
                    style={{ width: 140, padding: "10px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 15, fontWeight: 700, outline: "none" }}/>
                </div>
              )}

              <div style={{ background: "var(--bg)", borderRadius: "var(--radius)", padding: "10px 14px", fontSize: 12.5, fontWeight: 600, color: "var(--text-2)" }}>
                {(() => {
                  const f = chegHa ? num(chegFoiz) : 0;
                  const k = f > 0 ? 1 - f / 100 : 1;
                  const asosSom = savat.reduce((a, r) => a + num(r.Soni) * num(r.Narx_som), 0);
                  const asosUsd = savat.reduce((a, r) => a + num(r.Soni) * num(r.Narxi), 0);
                  return (
                    <>
                      <div>Chegirmasiz: {asosSom > 0 ? Math.round(asosSom).toLocaleString("ru-RU") + " so'm" : ""}{asosUsd > 0 ? (asosSom > 0 ? " · " : "") + "$" + asosUsd.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) : ""}</div>
                      <div style={{ marginTop: 4, color: f > 0 ? "#b45309" : "var(--text-3)" }}>
                        Chegirma bilan: {asosSom > 0 ? Math.round(asosSom * k).toLocaleString("ru-RU") + " so'm" : ""}{asosUsd > 0 ? (asosSom > 0 ? " · " : "") + "$" + (asosUsd * k).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) : ""}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, padding: "16px 20px", borderTop: "1px solid var(--border)" }}>
              <button className="btn btn--outline" style={{ flex: 1 }} disabled={chegSaving} onClick={() => setChegOpen(false)}>Bekor</button>
              <button className="btn btn--primary" style={{ flex: 2 }}
                disabled={chegSaving || (chegHa && num(chegFoiz) <= 0)}
                onClick={handleChegirma}>
                {chegSaving && <span className="spinner"/>} Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── O'chirilgan ta'minotchini qaytarish ── */}
      {qaytarOpen && (
        <div className="modal-overlay" onClick={() => !qaytarSaving && setQaytarOpen(false)}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border)" }}>
              <p style={{ fontSize: 16, fontWeight: 800 }}>Ta&apos;minotchini qaytarish</p>
              <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 3 }}>
                Xaridlar va to&apos;lovlar o&apos;chmagan — ular shu ta&apos;minotchi ID siga bog&apos;langan holda turibdi.
                Karta qaytarilishi bilan hammasi yana nomi bilan ko&apos;rinadi.
              </p>
            </div>

            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ background: "var(--bg)", borderRadius: "var(--radius)", padding: "10px 14px", fontSize: 12.5, fontWeight: 600, color: "var(--text-2)" }}>
                <div>Ta&apos;minotchi ID: <b>{xarid.Taminotchi_ID}</b></div>
                {qaytarInfo
                  ? <div style={{ marginTop: 4 }}>
                      Bog&apos;langan: <b>{qaytarInfo.xarid}</b> ta xarid · <b>{qaytarInfo.tolov}</b> ta to&apos;lov
                    </div>
                  : <div style={{ marginTop: 4, color: "var(--text-3)" }}>Bog&apos;langan yozuvlar sanalmoqda…</div>}
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Nomi *</label>
                <input value={qaytarForm.Ism} onChange={e => setQaytarForm(p => ({ ...p, Ism: e.target.value }))}
                  placeholder="Ta'minotchi nomi" autoFocus
                  style={{ width: "100%", padding: "10px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 14, outline: "none", boxSizing: "border-box" }}/>
                <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: 4 }}>
                  Asl nom ilovada saqlanmagan — o&apos;chirilganda yo&apos;qolgan. Uni qo&apos;lda kiriting.
                </p>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Telefon</label>
                <input value={qaytarForm.Telefon} onChange={e => setQaytarForm(p => ({ ...p, Telefon: e.target.value }))}
                  placeholder="Ixtiyoriy"
                  style={{ width: "100%", padding: "10px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 14, outline: "none", boxSizing: "border-box" }}/>
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Boshlang&apos;ich qarz (so&apos;m)</label>
                  <input value={qaytarForm.Boshlangich_som} onChange={e => setQaytarForm(p => ({ ...p, Boshlangich_som: e.target.value }))}
                    inputMode="decimal" placeholder="0"
                    style={{ width: "100%", padding: "10px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 14, outline: "none", boxSizing: "border-box" }}/>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Boshlang&apos;ich qarz ($)</label>
                  <input value={qaytarForm.Boshlangich_Balans} onChange={e => setQaytarForm(p => ({ ...p, Boshlangich_Balans: e.target.value }))}
                    inputMode="decimal" placeholder="0"
                    style={{ width: "100%", padding: "10px 14px", border: "1px solid var(--border)", borderRadius: "var(--radius)", fontSize: 14, outline: "none", boxSizing: "border-box" }}/>
                </div>
              </div>
              <p style={{ fontSize: 11, color: "var(--text-3)", marginTop: -4 }}>
                Boshlang&apos;ich qarz noto&apos;g&apos;ri kiritilsa ta&apos;minotchi qoldig&apos;i xato chiqadi — bilmasangiz 0 qoldiring, keyin Firma kartasidan to&apos;g&apos;rilash mumkin.
              </p>
            </div>

            <div style={{ display: "flex", gap: 10, padding: "16px 20px", borderTop: "1px solid var(--border)" }}>
              <button className="btn btn--outline" style={{ flex: 1 }} disabled={qaytarSaving}
                onClick={() => setQaytarOpen(false)}>Bekor</button>
              <button className="btn btn--primary" style={{ flex: 2 }}
                disabled={qaytarSaving || !qaytarForm.Ism.trim()}
                onClick={handleQaytar}>
                {qaytarSaving && <span className="spinner"/>} Qaytarish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete savat item confirm ── */}
      {deleteSavat && (
        <div className="modal-overlay" onClick={() => setDeleteSavat(null)}>
          <div className="confirm" onClick={e => e.stopPropagation()}>
            <div className="confirm__icon"><svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></div>
            <h3 className="confirm__title">Mahsulotni o&apos;chirish</h3>
            <p className="confirm__text"><strong>{mMap[deleteSavat.Mahsulot_ID]?.Nomi || "Mahsulot"}</strong> savatdan o&apos;chiriladi.</p>
            <div className="confirm__actions">
              <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => setDeleteSavat(null)}>Bekor</button>
              <button className="btn btn--red" style={{ flex: 1 }} onClick={() => handleDeleteSavatItem(deleteSavat)}>O&apos;chirish</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete xarid confirm ── */}
      {deleteOpen && (
        <div className="modal-overlay" onClick={() => setDeleteOpen(false)}>
          <div className="confirm" onClick={e => e.stopPropagation()}>
            <div className="confirm__icon"><svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></div>
            <h3 className="confirm__title">Xaridni o&apos;chirish</h3>
            <p className="confirm__text"><strong>Xarid #{raqam}</strong> va barcha savat elementlari o&apos;chiriladi.</p>
            <div className="confirm__actions">
              <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => setDeleteOpen(false)}>Bekor</button>
              <button className="btn btn--red" style={{ flex: 1 }} onClick={handleDeleteXarid} disabled={deleting}>
                {deleting && <span className="spinner"/>} O&apos;chirish
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
