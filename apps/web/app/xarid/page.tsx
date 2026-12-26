"use client";
import { fetchSheet, afterWrite } from "@/lib/sheet-cache";
import { useScrollLock } from "@/lib/use-scroll-lock";
import FabAdd from "@/components/FabAdd";
import ProductDrawer from "@/components/ProductDrawer";
import IzohSelect from "@/components/IzohSelect";
import { useIzohOptions } from "@/lib/useIzohOptions";
import { taminotchiNomi, ochirilganmi } from "@/lib/taminotchi-nom";
import { xaridFoizi, foizMatn } from "@/lib/chegirma";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { usePersistedState } from "@/lib/usePersistedState";
import { qidiruvMos } from "@/lib/qidiruv";
import { belgiHa, belgiYoz, ozgarganlar } from "@/lib/belgi";
import { savatAlmashtir, savatOqi, savatTekshir, type Urinish } from "@/lib/savat-yoz";
import { blokdagiDona, blokMosla, blokYukla, blokSaqla } from "@/lib/blok";
import { fmtSon } from "@/lib/birlik";
import { useAuth } from "@/lib/AuthContext";
import { xaridOmborlari, standartXaridOmbori, savatOmbori, boshqaOmborlilar } from "@/lib/xarid-ombor";
import XaridOmbor, { XaridOmborOgohi } from "@/components/XaridOmbor";
import { OMBOR_BELGI, omborTugmasiKerakmi, xaridOmborgaKirgan } from "@/lib/ombor-transfer";
import { omborBelgilariBilan, omborBelgisiniKuzat, omborBelgisiniYoz } from "@/lib/kutilayotgan-xarid";
import HaYoq from "@/components/HaYoq";

interface Xarid {
  Xarid_ID: string; Sana: string; Sotuv_Raqami: string;
  Taminotchi_ID: string; Vaqt: string; Izoh: string; Yil: string; Oy: string;
  Akt_sverka?: string; Qoshdi?: string;
  Omborga?: string;   // «Omborga» belgisi (lib/ombor-transfer.ts OMBOR_BELGI) — Akt sverka'dan alohida
}

// Kompyuterdagi jadval ustunlari: sarlavha va qatorlar bir xil. «Akt sverka» — pul hisob-kitobi, «Omborga» — mahsulot omborga qo'shilganmi
// Qat'iy ustunlar jami 706 px — «Omborga» qo'shilishidan oldingi 730 px dan kam: Ta'minotchi ustuni hech bir ekranda toraymaydi
const XGRID = "40px 92px 72px 1fr 112px 104px 100px 100px 86px";
interface XaridSavat {
  X_Savat: string; Xarid_ID: string; Mahsulot_ID: string; Ombor_ID: string;
  Soni: string; Narxi: string; Narx_som: string; Foiz: string; Foizli_narx_dollar: string;
  Summa_Som: string; Jami_Summa: string;
  Blok?: string;   // nechta blok bilan kiritilgani ("" — oddiy dona); Soni baribir JAMI dona (lib/blok.ts)
}
interface Taminotchi { Taminotchi_ID: string; Ism: string; Boshlangich_som?: string; Boshlangich_Balans?: string; Status?: string; }
interface XTolov { X_Tolov_ID: string; Taminotchi_ID: string; Valyuta: string; Summa: string; Som: string; Summa_dollar: string; Dollar: string; }
interface Mahsulot {
  Mahsulot_ID: string; Nomi: string; Kg: string; Ombor_ID: string;
  Sotuv_dollar: string; Sotuv_som: string; Tan_dollar: string; Tan_som: string;
  Birlik?: string; Blokdagi_dona?: string;
}
// Blok rejimi (Blok !== undefined): Blok va Dona kiritiladi, Soni = Blok × n + Dona hisoblanadi (blokMosla) — sotuvdagidek
interface SavatItem {
  id: string; Mahsulot_ID: string; Soni: string; Narxi: string; Narx_som: string; Foiz: string;
  Blok?: string; Dona?: string;
  Ombor_ID?: string;   // tahrirda: qatorning saqlangan ombori (ombor qayta tanlanmasa — shu joyida qoladi)
}

const OY_NOMLARI = ["Yanvar","Fevral","Mart","Aprel","May","Iyun","Iyul","Avgust","Sentabr","Oktabr","Noyabr","Dekabr"];

function uid()  { return Math.random().toString(36).slice(2, 10); }
function num(v: string|number|undefined) {
  return parseFloat(String(v||"0").replace(/\s/g,"").replace(",",".")) || 0;
}
// Float artefaktini tozalash (Sheets USER_ENTERED ~15 sig fig kabi) — haqiqiy qiymat o'zgarmaydi
function s15(n: number) { return String(Number(n.toPrecision(15))); }
function fmtSom(v: string|number|undefined) {
  const n=num(v); return n?n.toLocaleString("ru-RU")+" so'm":"—";
}
function fmtUsd(v: string|number|undefined) {
  const n=num(v);
  return n?"$"+n.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
}
function fmtRaqam(r: string) { return r || "—"; }
function nowStr() {
  const d=new Date();
  const t=new Date(d.toLocaleString("en-US",{timeZone:"Asia/Tashkent"}));
  const pad=(n:number)=>String(n).padStart(2,"0");
  const dd=pad(t.getDate()),mm=pad(t.getMonth()+1),yy=String(t.getFullYear());
  const hh=pad(t.getHours()),mi=pad(t.getMinutes()),ss=pad(t.getSeconds());
  return { sana:`${dd}.${mm}.${yy}`, vaqt:`${hh}:${mi}:${ss}` };
}
function sanaFromIso(iso:string){ const [y,m,d]=(iso||"").split("-"); return (d&&m&&y) ? (d+"."+m+"."+y) : ""; }
function isoFromSana(sana:string){ const mm=(sana||"").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return mm ? (mm[3]+"-"+mm[2].padStart(2,"0")+"-"+mm[1].padStart(2,"0")) : ""; }

function MultiSelect({ items, value, onChange, placeholder, fullWidth }: {
  items:{id:string;label:string}[]; value:string[]; onChange:(ids:string[])=>void; placeholder?:string; fullWidth?:boolean;
}) {
  const [open,setOpen]=useState(false); const [q,setQ]=useState(""); const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const h=(e:MouseEvent)=>{ if(ref.current&&!ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown",h); return ()=>document.removeEventListener("mousedown",h);
  },[]);
  const list=items.filter(i=>i.label.toLowerCase().includes(q.toLowerCase()));
  const toggle=(id:string)=>onChange(value.includes(id)?value.filter(v=>v!==id):[...value,id]);
  const label=value.length===0?(placeholder||"Tanlang..."): value.length===1?(items.find(i=>i.id===value[0])?.label||""):(`${value.length} ta tanlangan`);
  return (
    <div ref={ref} style={{position:"relative", minWidth: fullWidth ? undefined : 180, flex: fullWidth ? 1 : undefined}}>
      <div onClick={()=>{setOpen(o=>!o);setQ("");}}
        style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 12px",background:"var(--white)",border:"1px solid var(--border)",borderRadius:"var(--radius)",cursor:"pointer",fontSize:13,fontWeight:600,color:value.length?"var(--text)":"var(--text-3)",gap:8,whiteSpace:"nowrap"}}>
        <span style={{overflow:"hidden",textOverflow:"ellipsis"}}>{label}</span>
        {value.length>0&&(
          <span onClick={e=>{e.stopPropagation();onChange([]);}} style={{display:"flex",alignItems:"center",color:"var(--text-3)",flexShrink:0}}>
            <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
          </span>
        )}
        <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{color:"var(--text-3)",transform:open?"rotate(180deg)":"none",transition:"transform .15s",flexShrink:0}}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
      {open&&(
        <div style={{position:"absolute",top:"calc(100% + 4px)",left:0,zIndex:200,minWidth:"100%",background:"var(--white)",border:"1px solid var(--border)",borderRadius:"var(--radius)",boxShadow:"var(--shadow)",overflow:"hidden"}}>
          <div style={{padding:"8px",borderBottom:"1px solid var(--border)"}}>
            <input autoFocus value={q} onChange={e=>setQ(e.target.value)} placeholder="Qidirish..."
              style={{width:"100%",padding:"6px 10px",border:"1px solid var(--border)",borderRadius:8,fontSize:13,outline:"none",boxSizing:"border-box"}}/>
          </div>
          <div style={{maxHeight:240,overflowY:"auto",overscrollBehavior:"contain"}}
            onTouchMove={e=>e.stopPropagation()}>
            {list.length===0&&<div style={{padding:"12px 14px",fontSize:13,color:"var(--text-3)"}}>Topilmadi</div>}
            {list.map(i=>{
              const checked=value.includes(i.id);
              return (
                <div key={i.id} onClick={()=>toggle(i.id)}
                  style={{display:"flex",alignItems:"center",gap:10,padding:"9px 14px",fontSize:13,cursor:"pointer",background:checked?"var(--bg)":"transparent",fontWeight:checked?700:400}}
                  onMouseEnter={e=>(e.currentTarget.style.background="var(--bg)")}
                  onMouseLeave={e=>(e.currentTarget.style.background=checked?"var(--bg)":"transparent")}>
                  <div style={{width:16,height:16,borderRadius:4,border:checked?"none":"1.5px solid var(--border)",background:checked?"var(--primary)":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all .12s"}}>
                    {checked&&<svg width="10" height="10" fill="none" stroke="#fff" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>}
                  </div>
                  {i.label}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SearchSelect({ items, value, onChange, placeholder, clearable, onAddNew }: {
  items:{id:string;label:string}[]; value:string; onChange:(id:string)=>void; placeholder?:string; clearable?:boolean; onAddNew?:(query:string)=>void;
}) {
  const [q,setQ]=useState(""); const [open,setOpen]=useState(false); const ref=useRef<HTMLDivElement>(null);
  const [pos,setPos]=useState<{top:number;left:number;width:number}|null>(null);
  const selected=items.find(i=>i.id===value);
  const place=()=>{ const el=ref.current; if(!el) return; const r=el.getBoundingClientRect(); setPos({top:r.bottom+4,left:r.left,width:r.width}); };
  useEffect(()=>{
    if(!open) return;
    const h=(e:MouseEvent)=>{ if(ref.current&&!ref.current.contains(e.target as Node)) setOpen(false); };
    const re=()=>place();
    document.addEventListener("mousedown",h);
    window.addEventListener("resize",re); window.addEventListener("scroll",re,true);
    return ()=>{ document.removeEventListener("mousedown",h); window.removeEventListener("resize",re); window.removeEventListener("scroll",re,true); };
  },[open]);
  const list=items.filter(i=>i.id&&(i.label||"").trim()&&i.label.toLowerCase().includes(q.toLowerCase())).slice(0,60);
  return (
    <div ref={ref} style={{position:"relative"}}>
      <div onClick={()=>{ if(!open) place(); setOpen(o=>!o); setQ(""); }}
        style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 14px",background:"var(--bg)",border:"1px solid var(--border)",borderRadius:"var(--radius)",cursor:"pointer",fontSize:14,fontWeight:selected?400:600,color:selected?"var(--text)":"var(--text-2)"}}>
        <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{selected?selected.label:placeholder||"Tanlang..."}</span>
        <span style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          {clearable&&value&&(
            <span onClick={e=>{e.stopPropagation();onChange("");setOpen(false);}} title="Bekor qilish"
              style={{display:"flex",alignItems:"center",justifyContent:"center",width:18,height:18,borderRadius:4,cursor:"pointer",color:"var(--text-3)"}}
              onMouseEnter={e=>(e.currentTarget.style.background="var(--border)")} onMouseLeave={e=>(e.currentTarget.style.background="transparent")}>
              <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12"/></svg>
            </span>
          )}
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{color:"var(--text-3)",transform:open?"rotate(180deg)":"none",transition:"transform .15s"}}>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
          </svg>
        </span>
      </div>
      {open&&pos&&(
        <div style={{position:"fixed",top:pos.top,left:pos.left,width:pos.width,zIndex:1000,background:"var(--white)",border:"1px solid var(--border)",borderRadius:"var(--radius)",boxShadow:"var(--shadow)",overflow:"hidden"}}>
          <div style={{padding:"8px",borderBottom:"1px solid var(--border)"}}>
            <input autoFocus value={q} onChange={e=>setQ(e.target.value)} placeholder="Qidirish..."
              style={{width:"100%",padding:"7px 10px",border:"1px solid var(--border)",borderRadius:8,fontSize:13,outline:"none"}}/>
          </div>
          <div style={{maxHeight:220,overflowY:"auto",overscrollBehavior:"contain"}}
            onTouchMove={e=>e.stopPropagation()}>
            {list.length===0?<div style={{padding:"12px 14px",fontSize:13,color:"var(--text-3)"}}>Topilmadi</div>
              :list.map(i=>(
                <div key={i.id} onClick={()=>{onChange(i.id);setOpen(false);setQ("");}}
                  style={{padding:"10px 14px",fontSize:13,cursor:"pointer",fontWeight:i.id===value?700:400,background:i.id===value?"var(--bg)":"transparent",color:i.id===value?"var(--primary)":"var(--text)"}}
                  onMouseEnter={e=>(e.currentTarget.style.background="var(--bg)")}
                  onMouseLeave={e=>(e.currentTarget.style.background=i.id===value?"var(--bg)":"transparent")}>
                  {i.label}
                </div>
              ))}
            {onAddNew && q.trim() && !items.some(i=>(i.label||"").trim().toLowerCase()===q.trim().toLowerCase()) && (
              <div onClick={()=>{ onAddNew(q.trim()); setOpen(false); setQ(""); }}
                style={{padding:"10px 14px",fontSize:13,cursor:"pointer",fontWeight:700,color:"var(--primary)",borderTop:"1px solid var(--border)",background:"#f0f9ff"}}>
                + &quot;{q.trim()}&quot; — yangi mahsulot qo&apos;shish
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Mobile product row for add/edit — MODUL darajasida: sahifa ichida e'lon qilinsa har tugma
// bosilganda qayta yaratilib, input fokusni yo'qotardi (telefonda kursor keyingi maydonga sakrardi)
// ── Blok bilan kiritish (lib/blok.ts) — sotuv formasidagidek ─────────────
// Mahsulotda "Blokdagi dona soni" bo'lsa MIQDOR [blok][dona] bilan kiritiladi: Soni = blok × n + dona (jami dona).
function XBlokDona({ s, onUpdate, style }: {
  s: SavatItem; onUpdate: (id:string, field:keyof SavatItem, val:string)=>void; style: React.CSSProperties;
}) {
  const st: React.CSSProperties = { flex: 1, minWidth: 0, width: "100%", outline: "none", textAlign: "center", boxSizing: "border-box", ...style };
  return (
    <div style={{ display: "flex", gap: 4, minWidth: 0 }}>
      <input value={s.Blok ?? ""} onChange={e=>onUpdate(s.id,"Blok",e.target.value)} placeholder="blok" title="Blok soni" type="number" style={st}/>
      <input value={s.Dona || ""} onChange={e=>onUpdate(s.id,"Dona",e.target.value)} placeholder="dona" title="Blokdan tashqari ortiqcha dona" type="number" style={st}/>
    </div>
  );
}
/** "Blok: 1 × 24 = 24 dona" — kompyuterda qatorning o'zida (mahsulot yonida, MIQDOR'dan oldin) */
function XBlokIzoh({ s, mMap, style }: { s: SavatItem; mMap: Record<string, Mahsulot>; style?: React.CSSProperties }) {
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

function MobileProductRow({ s, idx, onUpdate, onRemove, mItems, chegirmaHa, narxError, onAddNew, mMap }: {
  s: SavatItem;
  idx?: number;
  onUpdate: (id:string, field:keyof SavatItem, val:string)=>void;
  onRemove: (id:string)=>void;
  mItems: {id:string;label:string}[];
  chegirmaHa: boolean;
  narxError?: boolean;
  onAddNew?: (id:string, query:string)=>void;
  mMap: Record<string, Mahsulot>;
}) {
  const foiz = chegirmaHa ? num(s.Foiz) : 0;
  const jamiS = num(s.Soni)*num(s.Narx_som)*(1 - foiz/100);
  const jamiU = num(s.Soni)*num(s.Narxi)*(1 - foiz/100);
  return (
    <div style={{background:"var(--bg)",borderRadius:"var(--radius)",padding:"12px",marginBottom:10,border:"1px solid var(--border)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
        <span style={{fontSize:11,fontWeight:700,color:"var(--text-3)"}}>
          {typeof idx === "number" ? `#${idx + 1} · MAHSULOT` : "MAHSULOT"}
        </span>
        <button onClick={()=>onRemove(s.id)} style={{width:28,height:28,borderRadius:8,border:"none",background:"#fee2e2",color:"#ef4444",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v=>onUpdate(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot tanlang..." onAddNew={onAddNew?(name)=>onAddNew(s.id,name):undefined}/>
      <div style={{marginTop:8}}>
        <label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",display:"block",marginBottom:4}}>MIQDOR</label>
        {s.Blok!==undefined
          ? <XBlokDona s={s} onUpdate={onUpdate} style={{padding:"9px 4px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,fontWeight:700}}/>
          : <input value={s.Soni} onChange={e=>onUpdate(s.id,"Soni",e.target.value)} placeholder="0" type="number"
              style={{width:"100%",padding:"9px 10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",textAlign:"center",boxSizing:"border-box"}}/>}
        <XBlokIzoh s={s} mMap={mMap} style={{display:"inline-block",marginTop:6}}/>
      </div>
      <div style={{marginTop:8}}>
        <label style={{fontSize:10,fontWeight:600,color:"#2563eb",display:"block",marginBottom:4}}>NARX ($)</label>
        <input value={s.Narxi} onChange={e=>onUpdate(s.id,"Narxi",e.target.value)} placeholder="0.00" inputMode="decimal"
          style={{width:"100%",padding:"9px 10px",border:`1px solid ${narxError?"#ef4444":"#bfdbfe"}`,borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",color:"#2563eb",textAlign:"center",boxSizing:"border-box"}}/>
        {jamiU!==0&&<div style={{fontSize:12,fontWeight:800,color:"#2563eb",textAlign:"right",marginTop:4}}>
          Jami: ${jamiU.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}
        </div>}
      </div>
      <div style={{marginTop:8}}>
        <label style={{fontSize:10,fontWeight:600,color:narxError?"#ef4444":"var(--text-3)",display:"block",marginBottom:4}}>NARX (SO&apos;M)</label>
        <input value={s.Narx_som} onChange={e=>onUpdate(s.id,"Narx_som",e.target.value)} placeholder="0" inputMode="numeric"
          style={{width:"100%",padding:"9px 10px",border:`1px solid ${narxError?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",textAlign:"center",boxSizing:"border-box"}}/>
        {jamiS!==0&&<div style={{fontSize:12,fontWeight:800,color:"var(--text)",textAlign:"right",marginTop:4}}>
          Jami: {jamiS.toLocaleString("ru-RU")} so&apos;m
        </div>}
      </div>
      {chegirmaHa&&(
        <div style={{marginTop:8}}>
          <label style={{fontSize:10,fontWeight:600,color:"#d97706",display:"block",marginBottom:4}}>CHEGIRMA (%)</label>
          <input value={s.Foiz} onChange={e=>onUpdate(s.id,"Foiz",e.target.value)} placeholder="0" inputMode="decimal"
            style={{width:"100%",padding:"9px 10px",border:"1px solid #fde68a",borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",color:"#d97706",textAlign:"center",boxSizing:"border-box"}}/>
        </div>
      )}
      {narxError&&!!num(s.Narxi)&&!!num(s.Narx_som)&&(
        <p style={{fontSize:11,fontWeight:600,color:"#ef4444",marginTop:6}}>So&apos;m va dollar narxlardan birini tanlash kerak</p>
      )}
    </div>
  );
}

export default function XaridPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [xaridlar, setXaridlar]           = useState<Xarid[]>([]);
  const [savatMap, setSavatMap]           = useState<Record<string,XaridSavat[]>>({});
  const [savatTayyor, setSavatTayyor]     = useState(false);   // savatlar keldimi: kelmasdan tahrir ochilsa mahsulotlar bo'sh yoki eski ko'rinardi
  const [xtolov, setXtolov]               = useState<XTolov[]>([]);
  const [taminotchilar, setTaminotchilar] = useState<Taminotchi[]>([]);
  const [tMap, setTMap]                   = useState<Record<string,string>>({});
  const [tStatus, setTStatus]             = useState<Record<string,string>>({});
  const [mahsulotlar, setMahsulotlar]     = useState<Mahsulot[]>([]);
  const [mMap, setMMap]                   = useState<Record<string,Mahsulot>>({});
  const [omborlar, setOmborlar]           = useState<{Ombor_ID:string;Nomi:string}[]>([]);
  const [loading, setLoading]             = useState(true);
  const [error, setError]                 = useState<string|null>(null);
  const [search, setSearch]               = usePersistedState("flt:xarid:search", "");
  const [isMobile, setIsMobile]           = useState(false);

  const now = new Date();
  const [filterOy, setFilterOy]   = usePersistedState("flt:xarid:filterOy", String(now.getMonth()+1));
  const [filterYil, setFilterYil] = usePersistedState("flt:xarid:filterYil", String(now.getFullYear()));
  const [filterT, setFilterT]     = usePersistedState<string[]>("flt:xarid:filterT", []);

  const [addOpen, setAddOpen]             = useState(false);
  const [saving, setSaving]               = useState(false);
  const [taminotchiId, setTaminotchiId]   = useState("");
  const [izoh, setIzoh]                   = useState("");
  const [addSana, setAddSana]             = useState(() => isoFromSana(nowStr().sana));
  const [savat, setSavat]                 = useState<SavatItem[]>([]);
  const [detailXarid, setDetailXarid]     = useState<Xarid|null>(null);
  const [editAsl, setEditAsl]             = useState<XaridSavat[]>([]);   // oyna ochilgandagi savat
  const urinish = useRef<Urinish>(new Map());   // shu oynadan boshlanib uzilib qolgan saqlash (lib/savat-yoz.ts)
  const [editTaminotchi, setEditTaminotchi] = useState("");
  const [editIzoh, setEditIzoh]           = useState("");
  const [editSavat, setEditSavat]         = useState<SavatItem[]>([]);
  const [editSaving, setEditSaving]       = useState(false);
  const [chegirmaHa, setChegirmaHa]           = useState(false);
  const [chegirmaFoiz, setChegirmaFoiz]       = useState("");
  const [editChegirmaHa, setEditChegirmaHa]   = useState(false);
  const [editChegirmaFoiz, setEditChegirmaFoiz] = useState("");
  const [triedSave, setTriedSave]             = useState(false);
  const [editTriedSave, setEditTriedSave]     = useState(false);
  const [deleteTarget, setDeleteTarget]   = useState<Xarid|null>(null);
  const [newProd, setNewProd]             = useState<{ onDone:(id:string)=>void; name:string; ombor:string } | null>(null);
  // Xarid qaysi omborga tushadi (lib/xarid-ombor.ts): "" — standart (foydalanuvchining asosiy ombori)
  const [addOmbor, setAddOmbor]           = useState("");
  const [editOmbor, setEditOmbor]         = useState("");
  const [editOmborOzgardi, setEditOmborOzgardi] = useState(false);   // tanlanmasa — tahrirdagi qatorlar o'z omborida qoladi

  // Modal ochilganda orqa fon scroll'i qulflanadi (faqat forma ichi scroll bo'ladi)
  useScrollLock(addOpen || !!detailXarid || !!deleteTarget);
  const [deleting, setDeleting]           = useState(false);

  useEffect(()=>{
    const check=()=>setIsMobile(window.innerWidth<768);
    check();
    window.addEventListener("resize",check);
    return ()=>window.removeEventListener("resize",check);
  },[]);

  // jim=true — saqlash/tahrirlash/o'chirishdan keyingi yangilash: ro'yxat ekranda QOLADI (spinner ko'rsatilmaydi).
  // Aks holda sahifa qisqarib, skroll tepaga tushib ketardi — foydalanuvchi qayerda bo'lsa, o'sha joyda qolsin.
  // Jim yangilash xato bersa — joriy ro'yxat o'z holicha qoladi (xato oynasi bilan almashtirilmaydi).
  const loadData = useCallback((delay=0, jim=false)=>{
    if(!jim) setLoading(true);
    setSavatTayyor(false);
    setTimeout(()=>{
      const boshlandi=Date.now();
      // Faza 1 — yengil (list DARHOL ko'rinadi)
      Promise.all([
        fetchSheet("Xarid"),
        fetchSheet("Taminotchi"),
        fetchSheet("Mahsulot"),
        fetchSheet("Ombor"),
      ]).then(([xR,tR,mR,oR])=>{
        if(xR.error) throw new Error(xR.error);
        const pDate=(s:string)=>{const[d,mo,y]=(s||"").split(".").map(Number);return(y||0)*10000+(mo||0)*100+(d||0);};
        const pTime=(v:string)=>{const[h,m,s]=(v||"").split(":").map(Number);return(h||0)*3600+(m||0)*60+(s||0);};
        const sorted=[...(xR.data as Xarid[])].sort((a,b)=>{const dd=pDate(b.Sana)-pDate(a.Sana);return dd!==0?dd:pTime(b.Vaqt)-pTime(a.Vaqt);});
        // O'qish yo'lda turganda bosilgan «Omborga» belgisi eski javob bilan qaytib ketmasin (lib/kutilayotgan-xarid.ts)
        setXaridlar(omborBelgilariBilan(sorted,boshlandi));
        const t=tR.data as Taminotchi[];
        setTaminotchilar(t);
        const tm:Record<string,string>={};
        const tst:Record<string,string>={};
        t.forEach(i=>{tm[i.Taminotchi_ID]=i.Ism; tst[i.Taminotchi_ID]=i.Status||"";});
        setTMap(tm); setTStatus(tst);
        // ta'minotchi boshlang'ich bo'sh qolsin
        const mArr=(mR.data as Mahsulot[]).filter(m=>m.Nomi);
        setMahsulotlar(mArr);
        const mm:Record<string,Mahsulot>={};
        mArr.forEach(m=>{mm[m.Mahsulot_ID]=m;});
        setMMap(mm);
        const oArr=((oR.data as {Ombor_ID:string;Nomi:string}[])||[]).filter(o=>o.Ombor_ID);
        setOmborlar(oArr);
      }).catch(e=>{ if(!jim) setError(e instanceof Error?e.message:"Xatolik"); })
        .finally(()=>{
          if(!jim) setLoading(false);
          // Faza 2 — og'ir Xarid_Savat + X_Tolov FONDA (jami/qoldiq ~1-2s da to'ladi)
          // Sovuq server / tarmoq uzilishida bo'sh/xato javobda QAYTA urinadi (refresh kerak bo'lmasin)
          const loadHeavy = (attempt:number)=>{
            Promise.all([fetchSheet("Xarid_Savat"), fetchSheet("X_Tolov")]).then(([xsR,xtR])=>{
              if(!xsR?.headers?.length || xsR.error) throw new Error("heavy incomplete");
              const sm:Record<string,XaridSavat[]>={};
              ((xsR.data||[]) as XaridSavat[]).forEach(s=>{
                const key=String(s.Xarid_ID||"").trim();
                if(!key) return;
                if(!sm[key])sm[key]=[];
                sm[key].push(s);
              });
              setSavatMap(sm); setSavatTayyor(true);
              setXtolov((xtR.data as XTolov[]) || []);
            }).catch(()=>{
              if(attempt<5) setTimeout(()=>loadHeavy(attempt+1), Math.min(1000*Math.pow(2,attempt),8000));
            });
          };
          loadHeavy(0);
        });
    },delay);
  },[]);

  useEffect(()=>{loadData();},[loadData]);

  // Yangi mahsulot qo'shilganda bo'sh Foiz maydonini global chegirma % bilan to'ldiradi
  useEffect(()=>{
    if(!chegirmaHa||!chegirmaFoiz) return;
    setSavat(p=>{
      const hasEmpty=p.some(r=>!r.Foiz);
      if(!hasEmpty) return p;
      return p.map(r=>!r.Foiz?{...r,Foiz:chegirmaFoiz}:r);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[savat.length]);

  useEffect(()=>{
    if(!editChegirmaHa||!editChegirmaFoiz) return;
    setEditSavat(p=>{
      const hasEmpty=p.some(r=>!r.Foiz);
      if(!hasEmpty) return p;
      return p.map(r=>!r.Foiz?{...r,Foiz:editChegirmaFoiz}:r);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[editSavat.length]);

  const [togglingId, setTogglingId] = useState<string|null>(null);

  async function toggleAkt(x: Xarid) {
    setTogglingId(x.Xarid_ID);
    const newVal = belgiHa(x.Akt_sverka) ? "FALSE" : "TRUE";
    const saqlandi = await belgiYoz("Xarid", "Xarid_ID", x.Xarid_ID, { Akt_sverka: newVal });
    afterWrite("Xarid");   // ta'minotchi sahifasi va akt sverka keshdagi eski belgini ko'rsatmasin
    if (saqlandi) setXaridlar(p => p.map(r => r.Xarid_ID===x.Xarid_ID ? {...r, Akt_sverka: newVal} : r));
    setTogglingId(null);
  }

  // «Omborga» belgisi: Ha — xarid mahsulotlari omborga qo'shiladi, Yo'q — qo'shilmaydi (Akt sverka'ga tegilmaydi)
  const [omborBand, setOmborBand] = useState<string|null>(null);
  // Eski xaridda tugma yashiriladi (omborTugmasiKerakmi); shu oynada bosilgani esa ko'rinib qoladi — xato bosilsa qaytarib bo'lsin
  const [omborBosilgan, setOmborBosilgan] = useState<ReadonlySet<string>>(()=>new Set());
  const omborTugmasi = (x: Xarid) => omborBosilgan.has(x.Xarid_ID) || omborTugmasiKerakmi(x as unknown as Record<string, unknown>);
  async function toggleOmbor(x: Xarid, ha: boolean) {
    setOmborBand(x.Xarid_ID);
    setOmborBosilgan(s => s.has(x.Xarid_ID) ? s : new Set(s).add(x.Xarid_ID));
    const saqlandi = await omborBelgisiniYoz(x.Xarid_ID, ha);
    if (saqlandi) setXaridlar(p => p.map(r => r.Xarid_ID===x.Xarid_ID ? {...r, [OMBOR_BELGI]: ha ? "TRUE" : "FALSE"} : r));
    setOmborBand(null);
  }
  // Belgi xarid sahifasida bosilib, javobi ro'yxatga qaytilgandan keyin kelsa ham — ro'yxatda saqlangan qiymat ko'rinsin
  useEffect(()=>omborBelgisiniKuzat((xid,qiymat)=>
    setXaridlar(p=>p.map(r=>String(r.Xarid_ID).trim()===xid?{...r,[OMBOR_BELGI]:qiymat}:r))),[]);

  const filtered = useMemo(()=>xaridlar.filter(x=>{
    if (!x.Xarid_ID || (!x.Sotuv_Raqami && !x.Sana && !x.Taminotchi_ID)) return false;
    const matchOy  = !filterOy  || String(parseInt(x.Oy||"0")) === filterOy;
    const matchYil = !filterYil || x.Yil === filterYil;
    const matchT   = filterT.length===0 || filterT.includes(x.Taminotchi_ID);
    const tNomi = taminotchiNomi(x.Taminotchi_ID, tMap[x.Taminotchi_ID], "", tStatus[x.Taminotchi_ID]);
    // Qidiruv: ta'minotchi, raqam, sana, izoh VA summa (xarid jami so'm/$) — lib/qidiruv.ts
    const sv = search ? (savatMap[String(x.Xarid_ID||"").trim()]||[]) : [];
    const matchSearch = !search || qidiruvMos(search, [tNomi, x.Sotuv_Raqami, x.Sana, x.Izoh],
      [sv.reduce((ss,r)=>ss+num(r.Summa_Som),0), sv.reduce((ss,r)=>ss+num(r.Jami_Summa),0)]);
    return matchOy && matchYil && matchT && matchSearch;
  }),[xaridlar,filterOy,filterYil,filterT,tMap,tStatus,savatMap,search]);

  const totalUsd = useMemo(()=>filtered.reduce((s,x)=>s+(savatMap[String(x.Xarid_ID||"").trim()]||[]).reduce((ss,r)=>ss+num(r.Jami_Summa),0),0),[filtered,savatMap]);
  const totalSom = useMemo(()=>filtered.reduce((s,x)=>s+(savatMap[String(x.Xarid_ID||"").trim()]||[]).reduce((ss,r)=>ss+num(r.Summa_Som),0),0),[filtered,savatMap]);

  // Windowing — ro'yxatni bo'lib render qilish (skroll tezligi uchun)
  const [shown,setShown]=useState(60);
  const moreRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{ setShown(60); },[filterOy,filterYil,filterT,search]);
  useEffect(()=>{
    const el=moreRef.current; if(!el) return;
    const io=new IntersectionObserver(es=>{ if(es[0].isIntersecting) setShown(n=>n+60); });
    io.observe(el); return ()=>io.disconnect();
  },[filtered.length]);

  const years = useMemo(()=>{
    const y=[...new Set(xaridlar.map(x=>x.Yil).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
    if(!y.includes(String(now.getFullYear()))) y.unshift(String(now.getFullYear()));
    return y;
  },[xaridlar]);

  function addItem(){
    setSavat(p=>[...p,{id:uid(),Mahsulot_ID:"",Soni:"",Narxi:"",Narx_som:"",Foiz:chegirmaHa?chegirmaFoiz:""}]);
  }
  function updateItem(id:string,field:keyof SavatItem,val:string){
    setSavat(p=>p.map(s=>{
      if(s.id!==id) return s;
      const u={...s,[field]:val};
      if(field==="Mahsulot_ID"){const m=mMap[val];if(m){u.Narxi=m.Tan_dollar||"";u.Narx_som=m.Tan_som||"";}}
      return blokMosla(u,field,mMap);   // blokli mahsulot: [blok][dona] → Soni = blok × n + dona
    }));
  }
  function addEditItem(){
    const first=mahsulotlar[0];
    setEditSavat(p=>[...p,{id:uid(),Mahsulot_ID:first?.Mahsulot_ID||"",Soni:"",Narxi:first?.Tan_dollar||"",Narx_som:first?.Tan_som||"",Foiz:editChegirmaHa?editChegirmaFoiz:""}]);
  }
  function updateEditItem(id:string,field:keyof SavatItem,val:string){
    setEditSavat(p=>p.map(s=>{
      if(s.id!==id) return s;
      const u={...s,[field]:val};
      if(field==="Mahsulot_ID"){const m=mMap[val];if(m){u.Narxi=m.Tan_dollar||"";u.Narx_som=m.Tan_som||"";}}
      return blokMosla(u,field,mMap);
    }));
  }

  function startEdit(x:Xarid){
    if(!savatTayyor){ alert("Mahsulotlar hali yuklanmoqda — bir lahza kuting (1-2 soniya) va qayta urinib ko'ring. Takrorlansa, sahifani yangilang."); return; }
    setDetailXarid(x);
    setEditTaminotchi(x.Taminotchi_ID);
    setEditIzoh(x.Izoh||"");
    setEditAsl(savatMap[x.Xarid_ID]||[]);
    urinish.current=new Map();
    const items=(savatMap[x.Xarid_ID]||[]).map(s=>({
      id:uid(), Mahsulot_ID:s.Mahsulot_ID, Soni:s.Soni, Narxi:s.Narxi, Narx_som:s.Narx_som, Foiz:s.Foiz||"", Ombor_ID:s.Ombor_ID||"",
      ...blokYukla(s.Soni,s.Blok,mMap[s.Mahsulot_ID]),   // blokli qator blok rejimida ochiladi
    }));
    setEditSavat(items);
    setEditOmbor(savatOmbori(savatMap[x.Xarid_ID]||[]).asosiy); setEditOmborOzgardi(false);
    const hasChegirma=items.some(s=>num(s.Foiz)>0);
    setEditChegirmaHa(hasChegirma);
    setEditChegirmaFoiz(hasChegirma?(items.find(s=>num(s.Foiz)>0)?.Foiz||""):"");
    setEditTriedSave(false);
  }

  // Yangi xarid oyna yopilmaguncha BITTA: xarid yozilib, mahsulotlari saqlanmay qolsa (internet uzildi, server 502 qaytardi) yoki
  // javobi kelmasa — qayta «Saqlash» shu xaridni bazadagi holatidan davom ettiradi. Avval har bosish yangi xarid (o'sha raqam
  // bilan) ochib, yozilib ulgurgan mahsulotlar ikki marta hisoblanardi. Oyna qayta ochilganda bo'shatiladi
  const yangiXarid=useRef<{xaridId:string;raqam:string;vaqt:string}|null>(null);

  async function handleSave(){
    if(!taminotchiId||savat.filter(s=>s.Mahsulot_ID&&s.Soni).length===0) return;
    const narxInvalid=savat.filter(s=>s.Mahsulot_ID&&s.Soni).some(s=>{const a=!!num(s.Narxi),b=!!num(s.Narx_som);return (!a&&!b)||(a&&b);});
    if(narxInvalid){setTriedSave(true);return;}
    setSaving(true);
    const s = addSana ? sanaFromIso(addSana) : nowStr().sana;
    try{
      const oldingi=yangiXarid.current;
      const xs=oldingi||{xaridId:uid(),raqam:String(Math.max(...xaridlar.map(x=>num(x.Sotuv_Raqami)),0)+1),vaqt:nowStr().vaqt};
      yangiXarid.current=xs;
      const {xaridId,raqam:nextRaqam,vaqt:v}=xs;
      const [,mo,y]=s.split("."); const oy=mo.replace(/^0/,"");
      const yangila=()=>{afterWrite("Xarid");afterWrite("Xarid_Savat");loadData(0,true);};
      // Qayta urinish — bazada nima yozilib ulgurgani o'qiladi (o'qib bo'lmasa — hech narsa yozilmaydi)
      let bazadagi:Record<string,string>[]=[], bazaSavati:Record<string,string>[]=[];
      if(oldingi){
        const [a,b]=await Promise.all([savatOqi("Xarid","Xarid_ID",xaridId),savatOqi("Xarid_Savat","Xarid_ID",xaridId)]);
        if(!a||!b){ alert("Saqlanmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return; }
        bazadagi=a; bazaSavati=b;
      }
      if(!bazadagi.length){
        // Xaridning o'zi saqlanmasa — mahsulotlari ham yozilmaydi: egasiz qatorlar Prixod ro'yxatida ko'rinmay,
        // «Omborga» belgisisiz omborga qo'shilib qolardi. Yangi xarid omborga «Omborga: Ha» bosilgach qo'shiladi
        const xaridYozildi=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({sheet:"Xarid",row:{Xarid_ID:xaridId,Yil:y,Oy:oy,Sana:s,Sotuv_Raqami:nextRaqam,Taminotchi_ID:taminotchiId,Vaqt:v,Izoh:izoh,Akt_sverka:"FALSE",[OMBOR_BELGI]:"FALSE",Change:"1",Foiz_som:"",Foiz_summa_som:"0",Foiz_dollar:"",Foiz_summasi_dollar:"0"}})})
          .then(r=>r.ok?r.json():null).then(j=>!!j?.success).catch(()=>false);
        if(!xaridYozildi){ yangila(); alert("Xarid saqlanmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return; }
      }else{
        // Xarid oldingi urinishda yozilgan — keyin oynada o'zgartirilgan ta'minotchi, sana yoki izoh unga ham yoziladi
        const farq=ozgarganlar<Record<string,string>>(bazadagi[0],{Taminotchi_ID:taminotchiId,Izoh:izoh,Sana:s,Yil:y,Oy:oy});
        if(Object.keys(farq).length&&!await belgiYoz("Xarid","Xarid_ID",xaridId,farq as Record<string,string>)){
          alert("Xarid saqlanmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return;
        }
      }
      // Mahsulotlar BITTA so'rovda (lib/savat-yoz.ts): yo hammasi yoziladi, yo hech biri. Avval har biri alohida yozilib, birortasi
      // saqlanmasa jimgina tushib qolardi — xarid summasi, ta'minotchi qarzi va ombor kam chiqardi. Qayta urinishda oldingisidan
      // bazada qolgan qatorlar oynadagilari bilan almashtiriladi
      const qatorlar=savat.map((r,i)=>({r,i})).filter(({r})=>r.Mahsulot_ID&&r.Soni).map(({r,i})=>{
        const m=mMap[r.Mahsulot_ID];
        return {X_Savat:uid(),Yil:y,Oy:oy,Sana:s,Raqam:String(i+1),Xarid_ID:xaridId,Ombor_ID:addOmborEff||m?.Ombor_ID||"",Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Blok:blokSaqla(r),Narxi:r.Narxi,Narx_som:r.Narx_som,Foiz:chegirmaHa?(r.Foiz||""):"",Foizli_narx:chegirmaHa&&num(r.Foiz)>0?s15(num(r.Narx_som)*(1-num(r.Foiz)/100)):"0",Foizli_narx_dollar:chegirmaHa&&num(r.Foiz)>0?s15(num(r.Narxi)*(1-num(r.Foiz)/100)):r.Narxi,Jami_Summa:s15(chegirmaHa&&num(r.Foiz)>0?num(r.Soni)*num(r.Narxi)*(1-num(r.Foiz)/100):num(r.Soni)*num(r.Narxi)),Summa_Som:s15(chegirmaHa&&num(r.Foiz)>0?num(r.Soni)*num(r.Narx_som)*(1-num(r.Foiz)/100):num(r.Soni)*num(r.Narx_som)),Vaqt:`${s} ${v}`};
      });
      if(!await savatAlmashtir([{sheet:"Xarid_Savat",idColumn:"X_Savat",eski:bazaSavati,yangi:qatorlar}])){
        yangila(); alert("Mahsulotlar saqlanmadi — oyna yopilmadi, «Saqlash»ni yana bosing."); return;
      }
      yangiXarid.current=null;
      setAddOpen(false); setIzoh(""); setSavat([]); setChegirmaHa(false);
      // Jim yangilash — ro'yxat ekrandan olinmaydi, skroll joyi saqlashdan oldingidek qoladi
      afterWrite("Xarid"); afterWrite("Xarid_Savat"); loadData(1000, true);
    } finally{setSaving(false);}
  }

  async function handleUpdate(){
    if(!detailXarid||!editTaminotchi) return;
    const editNarxInvalid=editSavat.filter(r=>r.Mahsulot_ID&&r.Soni).some(r=>{const a=!!num(r.Narxi),b=!!num(r.Narx_som);return (!a&&!b)||(a&&b);});
    if(editNarxInvalid){setEditTriedSave(true);return;}
    setEditSaving(true);
    try{
      const bazada=await savatTekshir("Xarid_ID",detailXarid.Xarid_ID,[{sheet:"Xarid_Savat",idColumn:"X_Savat",ochilgandagi:editAsl}],
        urinish.current,()=>{afterWrite("Xarid");loadData(0,true);});
      if(!bazada) return;
      // Faqat o'zgargan maydonlar — oyna ochiq turganda boshqa foydalanuvchi qo'ygan akt belgisi qaytib ketmasin.
      // Xaridning o'zi saqlanmasa (yoki uni boshqa odam o'chirib yuborgan bo'lsa) savatga ham tegilmaydi
      if(!await belgiYoz("Xarid","Xarid_ID",detailXarid.Xarid_ID,{Xarid_ID:detailXarid.Xarid_ID,...ozgarganlar<Xarid>(detailXarid,{Taminotchi_ID:editTaminotchi,Izoh:editIzoh})} as Record<string,string>)){
        alert("Xarid saqlanmadi — qayta urinib ko'ring."); return;
      }
      const validEdit=editSavat.filter(r=>r.Mahsulot_ID&&r.Soni);
      // Bu oynada sana o'zgartirilmaydi — qatorlar bazadagi o'z sanasida qoladi (ro'yxatdagi xarid sanasi eskirgan bo'lishi mumkin)
      const sana=(bazada[0][0]||[...urinish.current.values()].find(Boolean))?.Sana||detailXarid.Sana;
      const [,mo,y]=sana.split(".");
      const qatorlar=validEdit.map((r,i)=>{
        const m=mMap[r.Mahsulot_ID];
        const foizRow=editChegirmaHa&&num(r.Foiz)>0;
        return {
          X_Savat:uid(),Yil:y,Oy:mo.replace(/^0/,""),Sana:sana,Raqam:String(i+1),
          Xarid_ID:detailXarid.Xarid_ID,Ombor_ID:editQatorOmbori(r)||m?.Ombor_ID||"",
          Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Blok:blokSaqla(r),Narxi:r.Narxi,Narx_som:r.Narx_som,
          Foiz:editChegirmaHa?(r.Foiz||""):"",
          Foizli_narx:foizRow?s15(num(r.Narx_som)*(1-num(r.Foiz)/100)):"0",
          Foizli_narx_dollar:foizRow?s15(num(r.Narxi)*(1-num(r.Foiz)/100)):r.Narxi,
          Jami_Summa:s15(foizRow?num(r.Soni)*num(r.Narxi)*(1-num(r.Foiz)/100):num(r.Soni)*num(r.Narxi)),
          Summa_Som:s15(foizRow?num(r.Soni)*num(r.Narx_som)*(1-num(r.Foiz)/100):num(r.Soni)*num(r.Narx_som)),
          Vaqt:sana,
        };
      });
      const yozildi=await savatAlmashtir([{sheet:"Xarid_Savat",idColumn:"X_Savat",eski:bazada[0],yangi:qatorlar}],urinish.current);
      afterWrite("Xarid");
      if(!yozildi){ alert("Saqlash oxiriga yetmadi — oynani yopmasdan «Saqlash» tugmasini yana bosing."); return; }
      setDetailXarid(p=>p?.Xarid_ID===detailXarid.Xarid_ID?null:p);   // shu orada ochilgan boshqa xarid oynasi yopilmasin
      // Jim yangilash — ro'yxat ekrandan olinmaydi, skroll joyi saqlashdan oldingidek qoladi
      loadData(1000, true);
    } finally{setEditSaving(false);}
  }

  async function handleDelete(){
    if(!deleteTarget) return;
    setDeleting(true);
    try{
      // Savat ekrandan emas, bazadan o'qiladi: shu orada qo'shilgan mahsulot egasiz qolib ketmasin. O'chmasa — xaridning o'zi ham qoladi
      const savati=await savatOqi("Xarid_Savat","Xarid_ID",deleteTarget.Xarid_ID);
      if(!savati||!await savatAlmashtir([{sheet:"Xarid_Savat",idColumn:"X_Savat",eski:savati,yangi:[]}])){
        alert("Xarid o'chirilmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return;
      }
      await fetch("/api/sheets",{method:"DELETE",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sheet:"Xarid",idColumn:"Xarid_ID",idValue:deleteTarget.Xarid_ID})});
      // Ro'yxatdan darhol olib tashlanadi, bazadan jim yangilanadi — skroll joyi o'zgarmaydi
      const ochirildi=deleteTarget.Xarid_ID;
      setXaridlar(p=>p.filter(r=>r.Xarid_ID!==ochirildi));
      afterWrite("Xarid"); afterWrite("Xarid_Savat"); setDeleteTarget(null); loadData(800, true);
    } finally{setDeleting(false);}
  }


  const jamiUsd=savat.reduce((s,r)=>s+num(r.Soni)*num(r.Narxi),0);
  const jamiSom=savat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx_som),0);
  const editJamiUsd=editSavat.reduce((s,r)=>s+num(r.Soni)*num(r.Narxi),0);
  const editJamiSom=editSavat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx_som),0);
  const tItems=useMemo(()=>taminotchilar.filter(t=>t.Taminotchi_ID&&(t.Ism||"").trim()).map(t=>({id:t.Taminotchi_ID,label:t.Ism})),[taminotchilar]);
  const mItems=useMemo(()=>mahsulotlar.map(m=>({id:m.Mahsulot_ID,label:m.Nomi})),[mahsulotlar]);
  const izohOpts = useIzohOptions("Xarid");
  // Ombor — xarid shu omborga tushadi: foydalanuvchiga belgilangan ombor(lar)dan, bir nechta bo'lsa tanlanadi (lib/xarid-ombor.ts)
  const tanlovOmborlar=useMemo(()=>xaridOmborlari(user,omborlar),[user,omborlar]);
  const standartOmbor=useMemo(()=>standartXaridOmbori(user,tanlovOmborlar,mahsulotlar),[user,tanlovOmborlar,mahsulotlar]);
  const addOmborEff=tanlovOmborlar.some(o=>o.Ombor_ID===addOmbor)?addOmbor:standartOmbor;
  const editOmborEff=editOmbor||standartOmbor;
  // Tahrirda ombor qayta tanlanmasa — har qator saqlangan omborida qoladi (yangi qator — tanlangan omborga)
  const editQatorOmbori=(r:{Ombor_ID?:string})=>editOmborOzgardi?editOmborEff:(r.Ombor_ID||editOmborEff);

  // Tanlangan ta'minotchining eski qoldig'i (boshlang'ich + jami xarid - jami to'lov)
  const tEski=useMemo(()=>{
    if(!taminotchiId) return null;
    const t=taminotchilar.find(i=>i.Taminotchi_ID===taminotchiId);
    const bSom=num(t?.Boshlangich_som), bUsd=num(t?.Boshlangich_Balans);
    const xSom=xaridlar.filter(x=>x.Taminotchi_ID===taminotchiId).reduce((s,x)=>s+(savatMap[String(x.Xarid_ID||"").trim()]||[]).reduce((ss,r)=>ss+num(r.Summa_Som),0),0);
    const xUsd=xaridlar.filter(x=>x.Taminotchi_ID===taminotchiId).reduce((s,x)=>s+(savatMap[String(x.Xarid_ID||"").trim()]||[]).reduce((ss,r)=>ss+num(r.Jami_Summa),0),0);
    const tSom=xtolov.filter(p=>p.Taminotchi_ID===taminotchiId).reduce((s,p)=>s+(p.Valyuta!=="Dollar"?num(p.Summa||p.Som):0),0);
    const tUsd=xtolov.filter(p=>p.Taminotchi_ID===taminotchiId).reduce((s,p)=>s+(p.Valyuta==="Dollar"?num(p.Summa_dollar||p.Dollar):0),0);
    return { som: bSom+xSom-tSom, usd: bUsd+xUsd-tUsd };
  },[taminotchiId, taminotchilar, xaridlar, savatMap, xtolov]);

  const modalOverlay: React.CSSProperties = {
    position:"fixed",inset:0,zIndex:50,background:"rgba(15,42,76,.42)",backdropFilter:"blur(4px)",
    display:"flex", alignItems: isMobile ? "flex-end" : "center",
    justifyContent:"center", padding: isMobile ? 0 : 20,
  };
  const modalBox: React.CSSProperties = {
    background:"var(--white)", width:"100%",
    maxWidth: isMobile ? "100%" : 1100,
    borderRadius: isMobile ? "20px 20px 0 0" : 16,
    display:"flex", flexDirection:"column",
    maxHeight: isMobile ? "95dvh" : "94vh",
  };
  // "Yangi xarid" formasi TO'LIQ OYNADA ochiladi va chetdagi bo'sh joyni bosganda
  // YOPILMAYDI — faqat X, "Bekor" va "Saqlash" tugmalari yopadi (tasodifan yopilib,
  // kiritilgan savat yo'qolib qolmasligi uchun).
  const fullOverlay: React.CSSProperties = {
    position:"fixed", inset:0, zIndex:50, background:"rgba(15,42,76,.42)", backdropFilter:"blur(4px)",
    display:"flex", alignItems:"stretch", justifyContent:"center", padding:0,
  };
  const fullBox: React.CSSProperties = {
    background:"var(--white)", width:"100%", maxWidth:"100%",
    borderRadius:0, display:"flex", flexDirection:"column",
    height:"100dvh", maxHeight:"100dvh",
  };

  return (
    <>
      {/* ── Header ── */}
      <header className="header">
        <div className="header__inner">
          <div style={{display:"flex",flexDirection:"column",gap:2}}>
            <h1 className="header__title" style={{paddingLeft:4}}>Prixod</h1>
            <span style={{fontSize:11,color:"var(--text-3)",paddingLeft:4}}>Barcha xaridlar ro&apos;yxati</span>
          </div>
          <div className="header__spacer"/>
        </div>
      </header>

      {isMobile && <FabAdd onClick={()=>{yangiXarid.current=null;setTaminotchiId("");setIzoh("");setAddSana(isoFromSana(nowStr().sana));setSavat([]);setChegirmaHa(false);setChegirmaFoiz("");setTriedSave(false);setAddOmbor("");setAddOpen(true);}} />}

      <div className="page-content">
        {loading&&<div className="spinner--page"/>}
        {error&&<div className="error-box"><p>{error}</p></div>}

        {!loading&&!error&&(
          <>
            {/* Stats */}
            <div style={{
              position: isMobile ? undefined : "sticky",
              top: isMobile ? undefined : 56,
              zIndex: isMobile ? undefined : 11,
              background: isMobile ? undefined : "var(--bg)",
              paddingBottom: isMobile ? 0 : 16,
              marginBottom: isMobile ? 14 : 8,
            }}>
              <div style={{display:"grid",gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,1fr)",gap: isMobile ? 10 : 14}}>
                <StatCard label="JAMI XARIDLAR" value={String(filtered.length)} isMobile={isMobile}/>
                <StatCard label="JAMI SUMMA ($)" value={totalUsd!==0?"$"+Math.abs(totalUsd).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}):"$0.00"} color="#2563eb" isMobile={isMobile}/>
                <div style={{gridColumn: isMobile ? "1 / -1" : undefined}}>
                  <StatCard label="JAMI SUMMA (SO'M)" value={totalSom!==0?totalSom.toLocaleString("ru-RU"):"0"} isMobile={isMobile}/>
                </div>
              </div>
            </div>

            {/* Table Card */}
            <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)"}}>

              {/* MOBILE toolbar */}
              {isMobile ? (
                <div style={{padding:"12px 14px",borderBottom:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:10}}>
                  <div className="search">
                    <span className="search__icon"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg></span>
                    <input className="search__input" placeholder="Ta'minotchi, summa, sana, izoh..." value={search} onChange={e=>setSearch(e.target.value)}/>
                    {search&&<button className="search__clear" onClick={()=>setSearch("")}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button>}
                  </div>
                  <MultiSelect items={taminotchilar.map(t=>({id:t.Taminotchi_ID,label:t.Ism}))} value={filterT} onChange={setFilterT} placeholder="Ta'minotchi..." fullWidth/>
                  <div style={{display:"flex",gap:8}}>
                    <select value={filterOy} onChange={e=>setFilterOy(e.target.value)}
                      style={{flex:1,padding:"8px 10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha oylar</option>
                      {OY_NOMLARI.map((n,i)=><option key={i+1} value={String(i+1)}>{n}</option>)}
                    </select>
                    <select value={filterYil} onChange={e=>setFilterYil(e.target.value)}
                      style={{flex:1,padding:"8px 10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha yillar</option>
                      {years.map(y=><option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <span style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>Jami: {filtered.length} ta xarid</span>
                </div>
              ) : (
                /* DESKTOP sticky wrapper */
                <div style={{position:"sticky",top:156,zIndex:10,background:"var(--white)",borderRadius:"var(--radius-xl) var(--radius-xl) 0 0"}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,padding:"14px 20px",borderBottom:"1px solid var(--border)",flexWrap:"wrap"}}>
                    <div style={{display:"flex",alignItems:"center",padding:"0 14px",height:36,background:"var(--bg)",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:700,color:"var(--text)",whiteSpace:"nowrap"}}>Jami: {filtered.length} ta</div>
                    <select value={filterYil} onChange={e=>setFilterYil(e.target.value)}
                      style={{width:"auto",padding:"8px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha yillar</option>
                      {years.map(y=><option key={y} value={y}>{y}</option>)}
                    </select>
                    <select value={filterOy} onChange={e=>setFilterOy(e.target.value)}
                      style={{width:"auto",padding:"8px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha oylar</option>
                      {OY_NOMLARI.map((n,i)=><option key={i+1} value={String(i+1)}>{n}</option>)}
                    </select>
                    <div className="search" style={{maxWidth:220}}>
                      <span className="search__icon"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg></span>
                      <input className="search__input" placeholder="Ta'minotchi, summa, sana, izoh..." value={search} onChange={e=>setSearch(e.target.value)}/>
                      {search&&<button className="search__clear" onClick={()=>setSearch("")}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button>}
                    </div>
                    <MultiSelect items={taminotchilar.map(t=>({id:t.Taminotchi_ID,label:t.Ism}))} value={filterT} onChange={setFilterT} placeholder="Ta'minotchi..."/>
                    <span style={{flex:1}}/>
                    <button className="btn btn--primary" onClick={()=>{yangiXarid.current=null;setTaminotchiId("");setIzoh("");setAddSana(isoFromSana(nowStr().sana));setSavat([]);setChegirmaHa(false);setChegirmaFoiz("");setTriedSave(false);setAddOmbor("");setAddOpen(true);}}>
                      <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                      Yangi xarid
                    </button>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:XGRID,padding:"10px 20px",background:"var(--bg)",borderBottom:"1px solid var(--border)"}}>
                    {["#","Sana","Raqam","Ta'minotchi","Summa (so'm)","Summa ($)","Akt sverka","Omborga",""].map(h=>(
                      <span key={h} style={{fontSize:10,fontWeight:700,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".04em"}}>{h}</span>
                    ))}
                  </div>
                </div>
              )}

              {filtered.length===0&&(
                <div style={{padding:"48px 20px",textAlign:"center",color:"var(--text-3)",fontSize:13}}>Xarid topilmadi</div>
              )}

              {/* MOBILE cards */}
              {isMobile ? (
                <div style={{display:"flex",flexDirection:"column"}}>
                  {filtered.slice(0,shown).map((x,idx)=>{
                    const savati=savatMap[String(x.Xarid_ID||"").trim()]||[];
                    const tNomi=taminotchiNomi(x.Taminotchi_ID, tMap[x.Taminotchi_ID], "—", tStatus[x.Taminotchi_ID]);
                    const tOchirilgan=ochirilganmi(x.Taminotchi_ID, tMap[x.Taminotchi_ID], tStatus[x.Taminotchi_ID]);
                    const xaridSom=savati.reduce((s,r)=>s+num(r.Summa_Som),0);
                    const xaridUsd=savati.reduce((s,r)=>s+num(r.Jami_Summa),0);
                    const chFoiz=xaridFoizi(savati);
                    const isHa=String(x.Akt_sverka||"").toUpperCase()==="TRUE";
                    return (
                      <div key={x.Xarid_ID}
                        style={{padding:"14px",borderBottom:idx<filtered.length-1?"1px solid var(--border)":"none",background:"var(--white)",borderLeft:`3px solid ${isHa?"#16a34a":"#ef4444"}`}}>
                        {/* Row 1: raqam + ta'minotchi + actions */}
                        <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:8}}>
                          <div style={{cursor:"pointer",flex:1}} onClick={()=>router.push(`/xarid/${x.Xarid_ID}`)}>
                            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:3}}>
                              <span style={{fontSize:12,fontWeight:800,color:"var(--primary)",background:"#f0fdf4",padding:"2px 8px",borderRadius:6,border:"1px solid #bbf7d0"}}>
                                #{fmtRaqam(x.Sotuv_Raqami)}
                              </span>
                              <span style={{fontSize:11,color:"var(--text-3)"}}>{x.Sana}</span>
                            </div>
                            <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                              <p style={{fontSize:14,fontWeight:800,color:tOchirilgan?"var(--text-3)":"var(--text)",fontStyle:tOchirilgan?"italic":"normal"}}>{tNomi}</p>
                              {chFoiz>0&&<span style={{fontSize:13.5,fontWeight:800,color:"#b45309",background:"#fef3c7",border:"1.5px solid #f59e0b",padding:"3px 11px",borderRadius:20,whiteSpace:"nowrap",letterSpacing:".01em",lineHeight:1.35}} title="Ta'minotchi bergan chegirma">Chegirma −{foizMatn(chFoiz)}</span>}
                            </div>
                            {x.Izoh&&<p style={{fontSize:11,color:"var(--text-3)",marginTop:1}}>{x.Izoh}</p>}
                          </div>
                          <div style={{display:"flex",gap:6,flexShrink:0,marginLeft:8}}>
                            <button onClick={()=>{
                                sessionStorage.setItem(`xchek_${x.Xarid_ID}`,JSON.stringify({savat:savati,mMap}));
                                const p=new URLSearchParams({sana:x.Sana||"",firma:tNomi,raqam:x.Sotuv_Raqami||"",tid:x.Taminotchi_ID});
                                router.push(`/xarid/${x.Xarid_ID}/chek?${p.toString()}`);
                              }} title="Chek"
                              style={{width:34,height:34,borderRadius:10,border:"1px solid #ddd6fe",background:"#f5f3ff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#7c3aed"}}>
                              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                            </button>
                            <button onClick={()=>startEdit(x)}
                              style={{width:34,height:34,borderRadius:10,border:"1px solid #dbeafe",background:"#eff6ff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#2563eb"}}>
                              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                            </button>
                            <button onClick={()=>setDeleteTarget(x)}
                              style={{width:34,height:34,borderRadius:10,border:"1px solid #fee2e2",background:"#fff1f2",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#ef4444"}}>
                              <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                            </button>
                          </div>
                        </div>
                        {/* Row 2: summalar + «Akt sverka» (pul hisob-kitobi) va «Omborga» (mahsulot omborga qo'shilganmi) belgilari */}
                        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                          {xaridSom>0&&<span style={{fontSize:13,fontWeight:800}}>{xaridSom.toLocaleString("ru-RU")} so&apos;m</span>}
                          {xaridUsd>0&&<span style={{fontSize:13,fontWeight:800,color:"#2563eb"}}>${xaridUsd.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}</span>}
                          <span style={{marginLeft:"auto",display:"inline-flex",alignItems:"center",justifyContent:"flex-end",gap:"6px 12px",flexWrap:"wrap"}}>
                            <span style={{display:"inline-flex",alignItems:"center",gap:5}}>
                              <span style={{fontSize:10.5,fontWeight:700,color:"var(--text-3)",whiteSpace:"nowrap"}}>Akt sverka</span>
                              <div data-ha-yoq="akt" style={{display:"inline-flex",borderRadius:20,overflow:"hidden",border:"1.5px solid var(--border)",opacity:togglingId===x.Xarid_ID?0.5:1,pointerEvents:togglingId===x.Xarid_ID?"none":"auto"}}>
                                <button onClick={()=>!isHa&&toggleAkt(x)}
                                  style={{padding:"5px 14px",fontSize:12,fontWeight:700,border:"none",borderRight:"1.5px solid var(--border)",cursor:isHa?"default":"pointer",background:isHa?"#16a34a":"var(--white)",color:isHa?"#fff":"var(--text-3)"}}>
                                  Ha
                                </button>
                                <button onClick={()=>isHa&&toggleAkt(x)}
                                  style={{padding:"5px 14px",fontSize:12,fontWeight:700,border:"none",cursor:isHa?"pointer":"default",background:!isHa?"#ef4444":"var(--white)",color:!isHa?"#fff":"var(--text-3)"}}>
                                  Yo&apos;q
                                </button>
                              </div>
                            </span>
                            {omborTugmasi(x)&&<span style={{display:"inline-flex",alignItems:"center",gap:5}}>
                              <span style={{fontSize:10.5,fontWeight:700,color:"var(--text-3)",whiteSpace:"nowrap"}}>Omborga</span>
                              <HaYoq nom="omborga" ha={xaridOmborgaKirgan(x as unknown as Record<string, unknown>)} band={omborBand===x.Xarid_ID}
                                onTanla={ha=>toggleOmbor(x,ha)}/>
                            </span>}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* DESKTOP table rows */
                <>
                  {filtered.slice(0,shown).map((x,idx)=>{
                    const savati=savatMap[String(x.Xarid_ID||"").trim()]||[];
                    const tNomi=taminotchiNomi(x.Taminotchi_ID, tMap[x.Taminotchi_ID], "—", tStatus[x.Taminotchi_ID]);
                    const tOchirilgan=ochirilganmi(x.Taminotchi_ID, tMap[x.Taminotchi_ID], tStatus[x.Taminotchi_ID]);
                    const xaridSom=savati.reduce((s,r)=>s+num(r.Summa_Som),0);
                    const xaridUsd=savati.reduce((s,r)=>s+num(r.Jami_Summa),0);
                    const chFoiz=xaridFoizi(savati);
                    const isHa=String(x.Akt_sverka||"").toUpperCase()==="TRUE";
                    const rowBg=isHa?"#dcfce7":"#fee2e2";
                    const rowBgHover=isHa?"#bbf7d0":"#fecaca";
                    return (
                      <div key={x.Xarid_ID}
                        style={{display:"grid",gridTemplateColumns:XGRID,padding:"13px 20px",alignItems:"center",borderBottom:idx<filtered.length-1?"1px solid var(--border)":"none",transition:"background .12s",cursor:"default",background:rowBg}}
                        onMouseEnter={e=>(e.currentTarget.style.background=rowBgHover)}
                        onMouseLeave={e=>(e.currentTarget.style.background=rowBg)}>
                        <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)"}}>{idx+1}</span>
                        <span style={{fontSize:13,fontWeight:700}}>{x.Sana}</span>
                        <span style={{fontSize:12,fontWeight:800,color:"var(--primary)",background:"#f0fdf4",padding:"3px 8px",borderRadius:6,display:"inline-block",width:"fit-content"}}>
                          {fmtRaqam(x.Sotuv_Raqami)}
                        </span>
                        <div style={{cursor:"pointer"}} onClick={()=>router.push(`/xarid/${x.Xarid_ID}`)}>
                          <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                            <p style={{fontSize:13,fontWeight:700,color:tOchirilgan?"var(--text-3)":"var(--text)",fontStyle:tOchirilgan?"italic":"normal"}}>{tNomi}</p>
                            {chFoiz>0&&<span style={{fontSize:13.5,fontWeight:800,color:"#b45309",background:"#fef3c7",border:"1.5px solid #f59e0b",padding:"3px 11px",borderRadius:20,whiteSpace:"nowrap",letterSpacing:".01em",lineHeight:1.35}} title="Ta'minotchi bergan chegirma">Chegirma −{foizMatn(chFoiz)}</span>}
                          </div>
                          {x.Izoh&&<p style={{fontSize:11,color:"var(--text-3)",marginTop:1}}>{x.Izoh}</p>}
                        </div>
                        <span style={{fontSize:13,fontWeight:700}}>{xaridSom!==0?xaridSom.toLocaleString("ru-RU"):"—"}</span>
                        <span style={{fontSize:13,fontWeight:700,color:xaridUsd!==0?"#2563eb":"var(--text-3)"}}>{xaridUsd!==0?"$"+xaridUsd.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}):"—"}</span>
                        <div data-ha-yoq="akt" style={{display:"inline-flex",justifySelf:"start",width:"fit-content",borderRadius:20,overflow:"hidden",border:"1.5px solid var(--border)",opacity:togglingId===x.Xarid_ID?0.6:1,pointerEvents:togglingId===x.Xarid_ID?"none":"auto"}}>
                          <button onClick={()=>!isHa&&toggleAkt(x)}
                            style={{padding:"4px 12px",fontSize:11,fontWeight:700,border:"none",borderRight:"1.5px solid var(--border)",cursor:isHa?"default":"pointer",background:isHa?"#16a34a":"var(--white)",color:isHa?"#fff":"var(--text-3)"}}>
                            Ha
                          </button>
                          <button onClick={()=>isHa&&toggleAkt(x)}
                            style={{padding:"4px 12px",fontSize:11,fontWeight:700,border:"none",cursor:isHa?"pointer":"default",background:!isHa?"#ef4444":"var(--white)",color:!isHa?"#fff":"var(--text-3)"}}>
                            Yo&apos;q
                          </button>
                        </div>
                        {omborTugmasi(x)
                          ? <HaYoq kichik nom="omborga" ha={xaridOmborgaKirgan(x as unknown as Record<string, unknown>)} band={omborBand===x.Xarid_ID}
                              onTanla={ha=>toggleOmbor(x,ha)} title="Mahsulotlar omborga qo'shilganmi (Akt sverka'dan alohida)"/>
                          : <span data-ombor-tugmasiz=""/>}
                        <div style={{display:"flex",gap:4,justifyContent:"flex-end"}}>
                          <button className="icon-btn icon-btn--purple" title="Chek — chop etish" onClick={()=>{
                              sessionStorage.setItem(`xchek_${x.Xarid_ID}`,JSON.stringify({savat:savati,mMap}));
                              const p=new URLSearchParams({sana:x.Sana||"",firma:tNomi,raqam:x.Sotuv_Raqami||"",tid:x.Taminotchi_ID});
                              router.push(`/xarid/${x.Xarid_ID}/chek?${p.toString()}`);
                            }}>
                            <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                          </button>
                          <button className="icon-btn icon-btn--blue" onClick={()=>startEdit(x)}>
                            <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                          </button>
                          <button className="icon-btn icon-btn--red" onClick={()=>setDeleteTarget(x)}>
                            <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {filtered.length>0&&(
                    <div style={{display:"flex",justifyContent:"flex-end",gap:20,padding:"12px 20px",borderTop:"2px solid var(--border)",background:"var(--bg)"}}>
                      <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)",alignSelf:"center"}}>Jami:</span>
                      {totalSom>0&&<span style={{fontSize:14,fontWeight:800}}>{fmtSom(totalSom)}</span>}
                      {totalUsd>0&&<span style={{fontSize:14,fontWeight:800,color:"#2563eb"}}>{fmtUsd(totalUsd)}</span>}
                    </div>
                  )}
                </>
              )}
              {shown<filtered.length && (
                <div ref={moreRef} style={{padding:"14px",textAlign:"center",color:"var(--text-3)",fontSize:12,fontWeight:600}}>
                  Yuklanmoqda… ({shown}/{filtered.length})
                </div>
              )}
            </div>
            {/* Telefonda pastki o'ngdagi «+» tugmasi (FabAdd) oxirgi kartadagi «Omborga» tugmasini yopib qo'ymasin */}
            {isMobile && <div aria-hidden style={{height:72}}/>}
          </>
        )}
      </div>

      {/* ── Edit Modal ── */}
      {detailXarid&&(
        <div style={modalOverlay} onClick={()=>setDetailXarid(null)}>
          <div style={modalBox} onClick={e=>e.stopPropagation()}>
            {isMobile&&<div style={{width:40,height:4,borderRadius:2,background:"var(--border)",margin:"12px auto 0"}}/>}
            <div style={{display:"flex",alignItems:"center",gap:16,padding:"16px 20px",borderBottom:"1px solid var(--border)"}}>
              <div style={{width:40,height:40,borderRadius:12,background:"#eff6ff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <svg width="18" height="18" fill="none" stroke="#2563eb" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
              </div>
              <div style={{flex:1}}>
                <h2 style={{fontSize:16,fontWeight:800,marginBottom:1}}>Xarid #{detailXarid.Sotuv_Raqami}</h2>
                <p style={{fontSize:11,color:"var(--text-3)"}}>{detailXarid.Sana}</p>
              </div>
              <button onClick={()=>setDetailXarid(null)} style={{width:32,height:32,borderRadius:8,border:"1px solid var(--border)",background:"var(--white)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
                <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>
              <div style={{display:"grid",gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",gap:12,marginBottom:14}}>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Ta&apos;minotchi *</label>
                  <SearchSelect items={tItems} value={editTaminotchi} onChange={setEditTaminotchi} placeholder="Ta'minotchi tanlang..."/>
                </div>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Izoh</label>
                  <IzohSelect value={editIzoh} onChange={v=>setEditIzoh(v)} options={izohOpts} placeholder="Ixtiyoriy..."
                    style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                </div>
              </div>
              {/* Ombor — xarid qaysi omborga tushgan (lib/xarid-ombor.ts) */}
              <div style={{marginBottom:12}}>
                <XaridOmbor value={editOmborEff} omborlar={tanlovOmborlar} barcha={omborlar} onChange={v=>{setEditOmbor(v);setEditOmborOzgardi(true);}}/>
              </div>
              <XaridOmborOgohi aralash={editOmborOzgardi?undefined:savatOmbori(editAsl).hammasi} boshqa={boshqaOmborlilar(editSavat,mMap,editQatorOmbori)} xaridOmbori={editOmborEff} barcha={omborlar}/>
              <div style={{marginBottom:16}}>
                <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:8}}>Chegirma bormi?</label>
                <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                  <div style={{display:"inline-flex",borderRadius:20,overflow:"hidden",border:"1.5px solid var(--border)"}}>
                    <button onClick={()=>{setEditChegirmaHa(true);}} style={{padding:"7px 20px",fontSize:13,fontWeight:700,border:"none",borderRight:"1.5px solid var(--border)",cursor:"pointer",background:editChegirmaHa?"var(--primary)":"var(--white)",color:editChegirmaHa?"#fff":"var(--text-3)"}}>Ha</button>
                    <button onClick={()=>{setEditChegirmaHa(false);setEditChegirmaFoiz("");setEditSavat(p=>p.map(r=>({...r,Foiz:""})));}} style={{padding:"7px 20px",fontSize:13,fontWeight:700,border:"none",cursor:"pointer",background:!editChegirmaHa?"var(--primary)":"var(--white)",color:!editChegirmaHa?"#fff":"var(--text-3)"}}>Yo&apos;q</button>
                  </div>
                  {editChegirmaHa&&(
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      <input value={editChegirmaFoiz} onChange={e=>{setEditChegirmaFoiz(e.target.value);setEditSavat(p=>p.map(r=>({...r,Foiz:e.target.value})));}}
                        placeholder="0" inputMode="decimal"
                        style={{width:90,padding:"7px 12px",border:"1.5px solid #fde68a",borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",color:"#d97706",textAlign:"center"}}/>
                      <span style={{fontSize:14,fontWeight:700,color:"#d97706"}}>%</span>
                    </div>
                  )}
                </div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
                <span style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em"}}>MAHSULOTLAR</span>
                <button onClick={addEditItem} style={{display:"flex",alignItems:"center",gap:4,padding:"5px 12px",border:"1px solid var(--border)",borderRadius:8,fontSize:12,fontWeight:600,background:"var(--white)",cursor:"pointer",color:"var(--text-2)"}}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                  Qo&apos;shish
                </button>
              </div>
              {!isMobile&&editSavat.length>0&&(
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,paddingBottom:6,borderBottom:"1px solid var(--border)"}}>
                  <div style={{width:28,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>&#8470;</span></div>
                  <div style={{flex:3,minWidth:0}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>MAHSULOT</span></div>
                  <div style={{width:editSavat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>MIQDOR</span></div>
                  <div style={{width:100,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"#2563eb",letterSpacing:".04em"}}>NARX ($)</span></div>
                  <div style={{width:120,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>NARX (SO&apos;M)</span></div>
                  {editChegirmaHa&&<div style={{width:70,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"#d97706",letterSpacing:".04em"}}>CHEGIRMA</span></div>}
                  <div style={{minWidth:110,textAlign:"right"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>JAMI</span></div>
                  <div style={{width:36}}/>
                </div>
              )}
              {isMobile ? (
                editSavat.map((s,idx)=>{
                  const a=!!num(s.Narxi),b=!!num(s.Narx_som);const ne=editTriedSave&&!!s.Mahsulot_ID&&!!s.Soni&&((!a&&!b)||(a&&b));
                  return <MobileProductRow key={s.id} s={s} idx={idx} mMap={mMap} onUpdate={updateEditItem} onRemove={id=>setEditSavat(p=>p.filter(r=>r.id!==id))} mItems={mItems} chegirmaHa={editChegirmaHa} narxError={ne} onAddNew={(rowId,name)=>setNewProd({ name, ombor: editOmborEff || omborlar[0]?.Ombor_ID || "", onDone:(id)=>updateEditItem(rowId,"Mahsulot_ID",id) })}/>;
                })
              ) : (
                editSavat.map((s,idx)=>{
                  const foiz=editChegirmaHa?num(s.Foiz):0;
                  const jS=num(s.Soni)*num(s.Narx_som)*(1-foiz/100);
                  const jU=num(s.Soni)*num(s.Narxi)*(1-foiz/100);
                  const a=!!num(s.Narxi),b=!!num(s.Narx_som);const ne=editTriedSave&&!!s.Mahsulot_ID&&!!s.Soni&&((!a&&!b)||(a&&b));const bothFilled=ne&&a&&b;
                  return (
                  <div key={s.id} style={{marginBottom:bothFilled?2:8}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{width:28,flexShrink:0,textAlign:"center",fontSize:13,fontWeight:700,color:"var(--text-3)"}}>{idx+1}</span>
                    <div style={{flex:3,minWidth:0}}><SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v=>updateEditItem(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." onAddNew={(name)=>setNewProd({ name, ombor: editOmborEff || omborlar[0]?.Ombor_ID || "", onDone:(id)=>updateEditItem(s.id,"Mahsulot_ID",id) })}/></div>
                    <XBlokIzoh s={s} mMap={mMap} style={{flexShrink:0,whiteSpace:"nowrap"}}/>
                    {s.Blok!==undefined
                      ? <div style={{width:editSavat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0}}><XBlokDona s={s} onUpdate={updateEditItem} style={{padding:"10px 4px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600}}/></div>
                      : <input type="number" value={s.Soni} onChange={e=>updateEditItem(s.id,"Soni",e.target.value)} placeholder="Miqdor" style={{width:editSavat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0,boxSizing:"border-box",padding:"10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>}
                    <input value={s.Narxi} onChange={e=>updateEditItem(s.id,"Narxi",e.target.value)} placeholder="Narx ($)" style={{width:100,padding:"10px",border:`1px solid ${ne?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",color:"#2563eb",textAlign:"center"}}/>
                    <input value={s.Narx_som} onChange={e=>updateEditItem(s.id,"Narx_som",e.target.value)} placeholder="Narx (so'm)" style={{width:120,padding:"10px",border:`1px solid ${ne?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>
                    {editChegirmaHa&&<input value={s.Foiz} onChange={e=>updateEditItem(s.id,"Foiz",e.target.value)} placeholder="%" inputMode="decimal" style={{width:70,padding:"10px",border:"1px solid #fde68a",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",color:"#d97706",textAlign:"center"}}/>}
                    <div style={{minWidth:110,padding:"10px",background:"var(--bg)",borderRadius:"var(--radius)",fontSize:13,fontWeight:700,textAlign:"right"}}>
                      {num(s.Soni)!==0?(jS!==0?jS.toLocaleString("ru-RU"):jU!==0?"$"+jU.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}):"—"):"—"}
                    </div>
                    <button onClick={()=>setEditSavat(p=>p.filter(r=>r.id!==s.id))} style={{width:36,height:40,borderRadius:8,border:"none",background:"#dbeafe",color:"#2563eb",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:20,fontWeight:700}}>−</button>
                    </div>
                    {bothFilled&&<p style={{fontSize:11,fontWeight:600,color:"#ef4444",margin:"2px 0 6px 0"}}>So&apos;m va dollar narxlardan birini tanlash kerak</p>}
                  </div>
                  );
                })
              )}
              {editSavat.length>0&&(()=>{
                const foizSom=editChegirmaHa?editSavat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx_som)*(num(r.Foiz)/100),0):0;
                const foizUsd=editChegirmaHa?editSavat.reduce((s,r)=>s+num(r.Soni)*num(r.Narxi)*(num(r.Foiz)/100),0):0;
                const netSom=editJamiSom-foizSom;
                const netUsd=editJamiUsd-foizUsd;
                const hasDiscount=editChegirmaHa&&(foizSom>0||foizUsd>0);
                return (
                  <div style={{marginTop:4,background:"var(--bg)",borderRadius:"var(--radius)",overflow:"hidden"}}>
                    {hasDiscount&&(
                      <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"8px 14px",borderBottom:"1px solid var(--border)"}}>
                        <span style={{fontSize:12,fontWeight:600,color:"var(--text-3)"}}>Chegirmadan oldingi summa:</span>
                        {editJamiSom>0&&<span style={{fontSize:13,fontWeight:700}}>{fmtSom(editJamiSom)}</span>}
                        {editJamiUsd>0&&<span style={{fontSize:13,fontWeight:700,color:"#2563eb"}}>{fmtUsd(editJamiUsd)}</span>}
                      </div>
                    )}
                    {hasDiscount&&(
                      <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"8px 14px",borderBottom:"1px solid var(--border)",background:"#fffbeb"}}>
                        <span style={{fontSize:12,fontWeight:700,color:"#d97706"}}>Chegirma:</span>
                        {foizSom>0&&<span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>-{foizSom.toLocaleString("ru-RU")} so&apos;m</span>}
                        {foizUsd>0&&<span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>-${foizUsd.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}</span>}
                      </div>
                    )}
                    <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"10px 14px"}}>
                      <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)"}}>{hasDiscount?"Jami summa:":"Jami:"}</span>
                      {(hasDiscount?netSom:editJamiSom)>0&&<span style={{fontSize:14,fontWeight:800}}>{fmtSom(hasDiscount?netSom:editJamiSom)}</span>}
                      {(hasDiscount?netUsd:editJamiUsd)>0&&<span style={{fontSize:14,fontWeight:800,color:"#2563eb"}}>{fmtUsd(hasDiscount?netUsd:editJamiUsd)}</span>}
                    </div>
                  </div>
                );
              })()}
            </div>
            <div style={{display:"flex",gap:10,padding:"16px 20px",borderTop:"1px solid var(--border)",paddingBottom:isMobile?"max(16px, env(safe-area-inset-bottom))":16}}>
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setDetailXarid(null)}>Bekor</button>
              <button className="btn btn--primary" style={{flex:2}} onClick={handleUpdate}
                disabled={editSaving||!editTaminotchi||editSavat.filter(s=>s.Mahsulot_ID&&s.Soni).length===0}>
                {editSaving&&<span className="spinner"/>} Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Modal ── */}
      {addOpen&&(
        <div style={fullOverlay}>
          <div style={fullBox}>
            <div style={{display:"flex",flexDirection:isMobile?"column":"row",alignItems:isMobile?"stretch":"center",gap:isMobile?12:16,padding:"16px 20px",borderBottom:"1px solid var(--border)"}}>
              <div style={{display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
                <div style={{width:40,height:40,borderRadius:12,background:"#fff7ed",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  <svg width="18" height="18" fill="none" stroke="#f97316" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                </div>
                <div>
                  <h2 style={{fontSize:16,fontWeight:800,marginBottom:2}}>Yangi xarid</h2>
                  <input type="date" value={addSana} onChange={e=>setAddSana(e.target.value)} style={{fontSize:12,fontWeight:600,padding:"4px 6px",border:"1px solid var(--border)",borderRadius:"var(--radius)",outline:"none",color:"var(--text-2)"}} />
                </div>
              </div>
              <div style={{width:isMobile?"100%":260,flexShrink:1,minWidth:0}}>
                <SearchSelect items={tItems} value={taminotchiId} onChange={setTaminotchiId} placeholder="Ta'minotchi" clearable/>
                {taminotchiId && tEski && (
                  <div style={{display:"flex",gap:8,alignItems:"center",marginTop:4,flexWrap:"wrap"}}>
                    <span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em"}}>QOLDIQ:</span>
                    {(tEski.som!==0||tEski.usd===0)&&<span style={{fontSize:12,fontWeight:800,color:tEski.som>0?"#ef4444":tEski.som<0?"#2563eb":"#16a34a"}}>{tEski.som.toLocaleString("ru-RU")} so&apos;m</span>}
                    {tEski.usd!==0&&<span style={{fontSize:12,fontWeight:800,color:tEski.usd>0?"#ef4444":"#2563eb"}}>{fmtUsd(tEski.usd)}</span>}
                  </div>
                )}
              </div>
              {/* Ombor — xarid shu omborga tushadi (lib/xarid-ombor.ts) */}
              <XaridOmbor yonma value={addOmborEff} omborlar={tanlovOmborlar} barcha={omborlar} onChange={setAddOmbor} izoh="«Omborga: Ha» bosilgach omborga qo'shiladi"/>
              <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
                <span style={{fontSize:12,fontWeight:600,color:"var(--text-2)",whiteSpace:"nowrap"}}>Chegirma bormi?</span>
                <div style={{display:"inline-flex",borderRadius:20,overflow:"hidden",border:"1.5px solid var(--border)"}}>
                  <button onClick={()=>{setChegirmaHa(true);}} style={{padding:"7px 16px",fontSize:13,fontWeight:700,border:"none",borderRight:"1.5px solid var(--border)",cursor:"pointer",background:chegirmaHa?"var(--primary)":"var(--white)",color:chegirmaHa?"#fff":"var(--text-3)"}}>Ha</button>
                  <button onClick={()=>{setChegirmaHa(false);setChegirmaFoiz("");setSavat(p=>p.map(r=>({...r,Foiz:""})));}} style={{padding:"7px 16px",fontSize:13,fontWeight:700,border:"none",cursor:"pointer",background:!chegirmaHa?"var(--primary)":"var(--white)",color:!chegirmaHa?"#fff":"var(--text-3)"}}>Yo&apos;q</button>
                </div>
                {chegirmaHa&&(
                  <div style={{display:"flex",alignItems:"center",gap:4}}>
                    <input value={chegirmaFoiz} onChange={e=>{setChegirmaFoiz(e.target.value);setSavat(p=>p.map(r=>({...r,Foiz:e.target.value})));}}
                      placeholder="0" inputMode="decimal"
                      style={{width:70,padding:"7px 10px",border:"1.5px solid #fde68a",borderRadius:"var(--radius)",fontSize:14,fontWeight:700,outline:"none",color:"#d97706",textAlign:"center"}}/>
                    <span style={{fontSize:14,fontWeight:700,color:"#d97706"}}>%</span>
                  </div>
                )}
              </div>
              <button onClick={()=>setAddOpen(false)} style={{width:32,height:32,borderRadius:8,border:"1px solid var(--border)",background:"var(--white)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginLeft:"auto"}}>
                <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>

              <XaridOmborOgohi boshqa={boshqaOmborlilar(savat,mMap,()=>addOmborEff)} xaridOmbori={addOmborEff} barcha={omborlar}/>
              {/* Xariddan keyingi qoldiq — faqat savatda summa bo'lsa */}
              {taminotchiId && tEski && (jamiSom>0 || jamiUsd>0) && (
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap",background:"var(--bg)",border:"1px solid var(--border)",borderRadius:"var(--radius)",padding:"11px 14px",marginBottom:14}}>
                  <span style={{fontSize:12,fontWeight:600,color:"var(--text-3)"}}>Xariddan keyingi qoldiq:</span>
                  <span style={{display:"flex",gap:10}}>
                    {((tEski.som+jamiSom)!==0||(tEski.usd+jamiUsd)===0)&&<span style={{fontSize:14,fontWeight:800,color:(tEski.som+jamiSom)>0?"#ef4444":(tEski.som+jamiSom)<0?"#2563eb":"#16a34a"}}>{(tEski.som+jamiSom).toLocaleString("ru-RU")} so&apos;m</span>}
                    {(tEski.usd+jamiUsd)!==0&&<span style={{fontSize:14,fontWeight:800,color:(tEski.usd+jamiUsd)>0?"#ef4444":"#2563eb"}}>{fmtUsd(tEski.usd+jamiUsd)}</span>}
                  </span>
                </div>
              )}

              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
                <span style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em"}}>MAHSULOTLAR</span>
              </div>
              {savat.length===0&&(
                <div style={{padding:"24px",textAlign:"center",background:"var(--bg)",borderRadius:"var(--radius)",border:"1.5px dashed var(--border)",marginBottom:10}}>
                  <p style={{fontSize:13,color:"var(--text-3)",marginBottom:10}}>Mahsulot qo&apos;shilmagan</p>
                  <button className="btn btn--outline btn--sm" onClick={addItem}>+ Mahsulot qo&apos;shish</button>
                </div>
              )}
              {!isMobile&&savat.length>0&&(
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,paddingBottom:6,borderBottom:"1px solid var(--border)"}}>
                  <div style={{width:28,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>&#8470;</span></div>
                  <div style={{flex:3,minWidth:0}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>MAHSULOT</span></div>
                  <div style={{width:savat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>MIQDOR</span></div>
                  <div style={{width:100,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"#2563eb",letterSpacing:".04em"}}>NARX ($)</span></div>
                  <div style={{width:120,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>NARX (SO&apos;M)</span></div>
                  {chegirmaHa&&<div style={{width:70,textAlign:"center"}}><span style={{fontSize:10,fontWeight:700,color:"#d97706",letterSpacing:".04em"}}>CHEGIRMA</span></div>}
                  <div style={{minWidth:110,textAlign:"right"}}><span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".04em"}}>JAMI</span></div>
                  <div style={{width:36}}/>
                </div>
              )}
              {isMobile ? (
                savat.map((s,idx)=>{
                  const a=!!num(s.Narxi),b=!!num(s.Narx_som);const ne=triedSave&&!!s.Mahsulot_ID&&!!s.Soni&&((!a&&!b)||(a&&b));
                  return <MobileProductRow key={s.id} s={s} idx={idx} mMap={mMap} onUpdate={updateItem} onRemove={id=>setSavat(p=>p.filter(r=>r.id!==id))} mItems={mItems} chegirmaHa={chegirmaHa} narxError={ne} onAddNew={(rowId,name)=>setNewProd({ name, ombor: addOmborEff || omborlar[0]?.Ombor_ID || "", onDone:(id)=>updateItem(rowId,"Mahsulot_ID",id) })}/>;
                })
              ) : (
                savat.map((s,idx)=>{
                  const foiz=chegirmaHa?num(s.Foiz):0;
                  const jS=num(s.Soni)*num(s.Narx_som)*(1-foiz/100);
                  const jU=num(s.Soni)*num(s.Narxi)*(1-foiz/100);
                  const a=!!num(s.Narxi),b=!!num(s.Narx_som);const ne=triedSave&&!!s.Mahsulot_ID&&!!s.Soni&&((!a&&!b)||(a&&b));const bothFilled=ne&&a&&b;
                  return (
                  <div key={s.id} style={{marginBottom:bothFilled?2:8}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{width:28,flexShrink:0,textAlign:"center",fontSize:13,fontWeight:700,color:"var(--text-3)"}}>{idx+1}</span>
                    <div style={{flex:3,minWidth:0}}><SearchSelect items={mItems} value={s.Mahsulot_ID} onChange={v=>updateItem(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." onAddNew={(name)=>setNewProd({ name, ombor: addOmborEff || omborlar[0]?.Ombor_ID || "", onDone:(id)=>updateItem(s.id,"Mahsulot_ID",id) })}/></div>
                    <XBlokIzoh s={s} mMap={mMap} style={{flexShrink:0,whiteSpace:"nowrap"}}/>
                    {s.Blok!==undefined
                      ? <div style={{width:savat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0}}><XBlokDona s={s} onUpdate={updateItem} style={{padding:"10px 4px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600}}/></div>
                      : <input type="number" value={s.Soni} onChange={e=>updateItem(s.id,"Soni",e.target.value)} placeholder="Miqdor" style={{width:savat.some(r=>r.Blok!==undefined)?150:90,flexShrink:0,boxSizing:"border-box",padding:"10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>}
                    <input value={s.Narxi} onChange={e=>updateItem(s.id,"Narxi",e.target.value)} placeholder="Narx ($)" style={{width:100,padding:"10px",border:`1px solid ${ne?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",color:"#2563eb",textAlign:"center"}}/>
                    <input value={s.Narx_som} onChange={e=>updateItem(s.id,"Narx_som",e.target.value)} placeholder="Narx (so'm)" style={{width:120,padding:"10px",border:`1px solid ${ne?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>
                    {chegirmaHa&&<input value={s.Foiz} onChange={e=>updateItem(s.id,"Foiz",e.target.value)} placeholder="%" inputMode="decimal" style={{width:70,padding:"10px",border:"1px solid #fde68a",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",color:"#d97706",textAlign:"center"}}/>}
                    <div style={{minWidth:110,padding:"10px",background:"var(--bg)",borderRadius:"var(--radius)",fontSize:13,fontWeight:700,textAlign:"right"}}>
                      {num(s.Soni)!==0?(jS!==0?jS.toLocaleString("ru-RU"):jU!==0?"$"+jU.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2}):"—"):"—"}
                    </div>
                    <button onClick={()=>setSavat(p=>p.filter(r=>r.id!==s.id))} style={{width:36,height:40,borderRadius:8,border:"none",background:"#dbeafe",color:"#2563eb",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:20,fontWeight:700}}>−</button>
                  </div>
                  {bothFilled&&<p style={{fontSize:11,fontWeight:600,color:"#ef4444",margin:"2px 0 6px 0"}}>So&apos;m va dollar narxlardan birini tanlash kerak</p>}
                  </div>
                  );
                })
              )}
              <button onClick={addItem} style={{display:"flex",alignItems:"center",gap:4,padding:"8px 14px",border:"1px solid var(--border)",borderRadius:8,fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",color:"var(--text-2)",marginTop:6,width:isMobile?"100%":undefined,justifyContent:"center"}}>
                <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                Qo&apos;shish
              </button>
              {savat.length>0&&(()=>{
                const foizSom=chegirmaHa?savat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx_som)*(num(r.Foiz)/100),0):0;
                const foizUsd=chegirmaHa?savat.reduce((s,r)=>s+num(r.Soni)*num(r.Narxi)*(num(r.Foiz)/100),0):0;
                const netSom=jamiSom-foizSom;
                const netUsd=jamiUsd-foizUsd;
                const hasDiscount=chegirmaHa&&(foizSom>0||foizUsd>0);
                return (
                  <div style={{marginTop:8,background:"var(--bg)",borderRadius:"var(--radius)",overflow:"hidden"}}>
                    {hasDiscount&&(
                      <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"8px 14px",borderBottom:"1px solid var(--border)"}}>
                        <span style={{fontSize:12,fontWeight:600,color:"var(--text-3)"}}>Chegirmadan oldingi summa:</span>
                        {jamiSom!==0&&<span style={{fontSize:13,fontWeight:700}}>{fmtSom(jamiSom)}</span>}
                        {jamiUsd!==0&&<span style={{fontSize:13,fontWeight:700,color:"#2563eb"}}>{fmtUsd(jamiUsd)}</span>}
                      </div>
                    )}
                    {hasDiscount&&(
                      <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"8px 14px",borderBottom:"1px solid var(--border)",background:"#fffbeb"}}>
                        <span style={{fontSize:12,fontWeight:700,color:"#d97706"}}>Chegirma:</span>
                        {foizSom>0&&<span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>-{foizSom.toLocaleString("ru-RU")} so&apos;m</span>}
                        {foizUsd>0&&<span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>-${foizUsd.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}</span>}
                      </div>
                    )}
                    <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"10px 14px"}}>
                      <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)"}}>{hasDiscount?"Jami summa:":"Jami:"}</span>
                      {(hasDiscount?netSom:jamiSom)!==0&&<span style={{fontSize:14,fontWeight:800}}>{fmtSom(hasDiscount?netSom:jamiSom)}</span>}
                      {(hasDiscount?netUsd:jamiUsd)!==0&&<span style={{fontSize:14,fontWeight:800,color:"#2563eb"}}>{fmtUsd(hasDiscount?netUsd:jamiUsd)}</span>}
                    </div>
                  </div>
                );
              })()}
              <div style={{marginTop:16}}>
                <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Izoh</label>
                <IzohSelect value={izoh} onChange={v=>setIzoh(v)} options={izohOpts} placeholder="Qo'shimcha izoh..."
                  style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
              </div>
            </div>
            <div style={{display:"flex",gap:10,padding:"16px 20px",borderTop:"1px solid var(--border)",paddingBottom:isMobile?"max(16px, env(safe-area-inset-bottom))":16}}>
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setAddOpen(false)}>Bekor</button>
              <button className="btn btn--primary" style={{flex:2}} onClick={handleSave}
                disabled={saving||!taminotchiId||savat.filter(s=>s.Mahsulot_ID&&s.Soni).length===0}>
                {saving&&<span className="spinner"/>} Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      {deleteTarget&&(
        <div className="modal-overlay" onClick={()=>setDeleteTarget(null)}>
          <div className="confirm" onClick={e=>e.stopPropagation()}>
            <div className="confirm__icon">
              <svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </div>
            <h3 className="confirm__title">O&apos;chirishni tasdiqlang</h3>
            <p className="confirm__text"><strong>Xarid #{deleteTarget.Sotuv_Raqami}</strong> va barcha savat elementlari o&apos;chiriladi.</p>
            <div className="confirm__actions">
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setDeleteTarget(null)}>Bekor</button>
              <button className="btn btn--red" style={{flex:1}} onClick={handleDelete} disabled={deleting}>
                {deleting&&<span className="spinner"/>} O&apos;chirish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Yangi mahsulot — to'liq forma (Mahsulot sahifasidagidek) ── */}
      <ProductDrawer
        open={!!newProd}
        onClose={() => setNewProd(null)}
        omborlar={tanlovOmborlar}
        editTarget={null}
        initialNomi={newProd?.name || ""}
        defaultOmborId={newProd?.ombor || ""}
        onSaved={(saved) => {
          setMahsulotlar(p => [...p, saved as Mahsulot]);
          setMMap(p => ({ ...p, [saved.Mahsulot_ID]: saved as Mahsulot }));
          newProd?.onDone(saved.Mahsulot_ID);
        }}
      />
    </>
  );
}

function StatCard({ label, value, color, isMobile }: { label: string; value: string; color?: string; isMobile?: boolean }) {
  return (
    <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)",padding: isMobile ? "14px 16px" : "20px 24px"}}>
      <p style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em",marginBottom: isMobile ? 8 : 10}}>{label}</p>
      <p style={{fontSize: isMobile ? 17 : 26,fontWeight:800,color:color||"var(--text)",lineHeight:1}}>{value}</p>
    </div>
  );
}
