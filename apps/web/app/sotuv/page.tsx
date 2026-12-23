"use client";
import { fetchSheet, fetchSheets, afterWrite, appendSheetRows } from "@/lib/sheet-cache";
import { useScrollLock } from "@/lib/use-scroll-lock";
import IzohSelect from "@/components/IzohSelect";
import { useIzohOptions } from "@/lib/useIzohOptions";
import FabAdd from "@/components/FabAdd";
import ProductDrawer, { type ProductRow } from "@/components/ProductDrawer";
import { useAuth } from "@/lib/AuthContext";
import { userOmborIds, omborForUser, adminKabi, egaId } from "@/lib/auth";
import { useEgaFiltri } from "@/lib/useEgaFiltri";
import { dokonOmbor, manbaOmbor, omborByAgent, shopWarehouseSet } from "@/lib/ombor-transfer";
import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { birlikOf, fmtSon } from "@/lib/birlik";
import { blokdagiDona, blokMosla, blokYukla, blokSaqla, blokMatn } from "@/lib/blok";
import { somSumma } from "@/lib/summa";
import { useQoldiq } from "@/lib/useQoldiq";
import QoldiqBelgi from "@/components/QoldiqBelgi";
import { qidiruvMos } from "@/lib/qidiruv";
import { belgiYoz } from "@/lib/belgi";
import { savatAlmashtir, savatOqi, savatTekshir, type Urinish } from "@/lib/savat-yoz";
import { mijozEskiQarz, balansSnapshot } from "@/lib/mijoz-balans";
import { usePersistedState } from "@/lib/usePersistedState";
import { useRouter } from "next/navigation";
import { sotuvTasdiqXabari } from "@/lib/telegram-xabar";

interface Sotuv {
  Sotuv_ID: string; Yil: string; Oy: string; Sana: string; Status: string;
  Sotuv_Raqami: string; Agent: string; Mijoz_ID: string;
  Balans: string; Balans_dollar: string; Izoh: string; Vaqt: string; Chek?: string;
}
// Blok — nechta blok bilan kiritilgani ("" — blokSIZ). Soni baribir JAMI DONA (lib/blok.ts)
interface SotuvSavatRow {
  Savat_ID: string; Sotuv_ID: string; Mahsulot_ID: string;
  Soni: string; Som_Narx: string; Summa_som: string; Kurs: string; Check: string;
  Blok?: string;
}
interface SotuvSavatDollarRow {
  Savat_ID: string; Sotuv_ID: string; Mahsulot_ID: string;
  Soni: string; Narx: string; Summa: string; Kurs: string; Check: string;
  Blok?: string;
}
interface Foydalanuvchi { Foydalanuvchi_ID: string; Nomi: string; Ombor_ID?: string; Lavozim?: string; }
interface Mijoz { Mijoz_ID: string; Ism: string; Telefon: string; Agent: string; Dokon_Ombor_ID?: string; Boshlangich_Balans_som?: string; Boshlangich_Balans_dollar?: string; }
interface Mahsulot {
  Mahsulot_ID: string; Nomi: string; Ombor_ID: string;
  Sotuv_dollar: string; Sotuv_som: string;
  Tan_som: string; Tan_dollar: string;
  Birlik?: string;
  Blokdagi_dona?: string;
}
interface KursRow { Sana: string; Kurs: string; Vaqt?: string; }
interface SavatItem {
  id: string; Mahsulot_ID: string; Soni: string; Som_Narx: string; Narx: string;
  valyuta: "som" | "dollar"; Check: string;
  // Blok rejimi (Blok !== undefined): Blok va Dona kiritiladi, Soni = Blok × n + Dona hisoblanadi (blokMosla)
  Blok?: string; Dona?: string;
  Savat_ID?: string;   // tahrirda — bazadagi qatori («Berildi» belgisi va izohi saqlanib qolishi uchun)
}
interface STolov {
  Tolov_ID: string; Sotuv_ID: string; Mijoz_ID: string; Agent: string;
  Yil: string; Oy: string; Sana: string; Valyuta: string; Turi: string;
  Som: string; Dollar: string; Summa: string; Summa_dollar: string;
  Izoh: string; Dollar_Kursi: string; Vaqt: string; Check?: string;
}

const OY_NOMLARI = ["Yanvar","Fevral","Mart","Aprel","May","Iyun","Iyul","Avgust","Sentabr","Oktabr","Noyabr","Dekabr"];

function uid() { return Math.random().toString(36).slice(2, 10); }
function num(v: string|number|undefined) {
  return parseFloat(String(v||"0").replace(/\s/g,"").replace(",",".")) || 0;
}
function fmtSom(v: number) { return v ? v.toLocaleString("ru-RU") + " so'm" : "—"; }
function fmtUsd(v: number) {
  return v ? "$" + v.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:4}) : "—";
}

// "DD.MM.YYYY" <-> "YYYY-MM-DD" (input type=date uchun)
function sanaToIso(sana: string): string {
  const m = String(sana || "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
function isoToSana(iso: string): { sana: string; oy: string; yil: string } | null {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { sana: `${m[3]}.${m[2]}.${m[1]}`, oy: String(parseInt(m[2], 10)), yil: m[1] };
}

function nowStr() {
  const d=new Date();
  const t=new Date(d.toLocaleString("en-US",{timeZone:"Asia/Tashkent"}));
  const pad=(n:number)=>String(n).padStart(2,"0");
  const dd=pad(t.getDate()),mm=pad(t.getMonth()+1),yy=String(t.getFullYear());
  const hh=pad(t.getHours()),mi=pad(t.getMinutes()),ss=pad(t.getSeconds());
  return { sana:`${dd}.${mm}.${yy}`, oy:String(t.getMonth()+1), yil:yy, vaqt:`${hh}:${mi}:${ss}` };
}

function SearchSelect({ items, value, onChange, placeholder, borderColor, compact, onAddNew, addLabel, oxirida }: {
  items:{id:string;label:string}[]; value:string; onChange:(id:string)=>void; placeholder?:string; borderColor?:string; compact?:boolean;
  onAddNew?:(query:string)=>void; addLabel?:string;
  oxirida?:React.ReactNode;   // maydon ichida, o'ng chetda (masalan «Bor: 120 dona»)
}) {
  const [q,setQ]=useState(""); const [open,setOpen]=useState(false); const ref=useRef<HTMLDivElement>(null);
  const [pos,setPos]=useState<{left:number;width:number;top?:number;bottom?:number;listMaxH:number}|null>(null);
  const selected=items.find(i=>i.id===value);
  const place=()=>{
    const el=ref.current; if(!el) return; const r=el.getBoundingClientRect();
    const vw=window.innerWidth, vh=window.innerHeight;
    const spaceBelow=vh-r.bottom-8, spaceAbove=r.top-8;
    const up = spaceBelow < 240 && spaceAbove > spaceBelow;     // pastda joy yetmasa — yuqoriga
    const avail = up ? spaceAbove : spaceBelow;
    const listMaxH = Math.max(120, Math.min(280, avail - 56));   // 56 ~ qidiruv qutisi
    // Dropdown kamida 260px (tor katakda ham mahsulot nomi o'qilsin), ekranga sig'sin
    const width = Math.min(Math.max(r.width, 260), vw - 16);
    let left = r.left;
    if (left + width > vw - 8) left = Math.max(8, vw - 8 - width);  // o'ng chetdan oshmasin
    if(up) setPos({left,width,bottom:vh-r.top+4,listMaxH});
    else setPos({left,width,top:r.bottom+4,listMaxH});
  };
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
        style={{display:"flex",alignItems:"center",justifyContent:compact?"flex-start":"space-between",gap:compact?3:6,padding:compact?"8px 7px":"10px 14px",background:"var(--bg)",border:`1px solid ${borderColor||"var(--border)"}`,borderRadius:"var(--radius)",cursor:"pointer",fontSize:compact?13:14,fontWeight:selected?400:600,color:selected?"var(--text)":"var(--text-2)"}}>
        <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",minWidth:0,flex:oxirida?1:undefined}}>{selected?selected.label:placeholder||"Tanlang..."}</span>
        {oxirida}
        <svg width={compact?11:14} height={compact?11:14} fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{color:"var(--text-3)",transform:open?"rotate(180deg)":"none",transition:"transform .15s",flexShrink:0}}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
      {open&&pos&&(
        <div style={{position:"fixed",top:pos.top,bottom:pos.bottom,left:pos.left,width:pos.width,zIndex:1000,background:"var(--white)",border:"1px solid var(--border)",borderRadius:"var(--radius)",boxShadow:"var(--shadow)",overflow:"hidden"}}>
          <div style={{padding:"8px",borderBottom:"1px solid var(--border)"}}>
            <input autoFocus value={q} onChange={e=>setQ(e.target.value)} placeholder="Qidirish..."
              style={{width:"100%",padding:"7px 10px",border:"1px solid var(--border)",borderRadius:8,fontSize:13,outline:"none"}}/>
          </div>
          <div style={{maxHeight:pos.listMaxH,overflowY:"auto",overscrollBehavior:"contain"}} onTouchMove={e=>e.stopPropagation()}>
            {list.length===0?<div style={{padding:"12px 14px",fontSize:13,color:"var(--text-3)"}}>Topilmadi</div>
              :list.map(i=>(
                <div key={i.id} onClick={()=>{onChange(i.id);setOpen(false);setQ("");}}
                  style={{padding:"10px 14px",fontSize:13,cursor:"pointer",fontWeight:i.id===value?700:400,background:i.id===value?"var(--bg)":"transparent",color:i.id===value?"var(--primary)":"var(--text)"}}
                  onMouseEnter={e=>(e.currentTarget.style.background="var(--bg)")}
                  onMouseLeave={e=>(e.currentTarget.style.background=i.id===value?"var(--bg)":"transparent")}>
                  {i.label}
                </div>
              ))}
          </div>
          {onAddNew&&(
            <div onClick={()=>{ const query=q.trim(); onAddNew(query); setOpen(false); setQ(""); }}
              style={{display:"flex",alignItems:"center",gap:8,padding:"11px 14px",fontSize:13,fontWeight:700,color:"var(--primary)",cursor:"pointer",borderTop:"1px solid var(--border)",background:"var(--bg)"}}
              onMouseEnter={e=>(e.currentTarget.style.background="#e6f4ea")}
              onMouseLeave={e=>(e.currentTarget.style.background="var(--bg)")}>
              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
              {q.trim()?`"${q.trim()}" — ${addLabel||"Yangi qo'shish"}`:(addLabel||"Yangi qo'shish")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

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
  const label=value.length===0?(placeholder||"Tanlang..."): value.length===1?(items.find(i=>i.id===value[0])?.label||""):`${value.length} ta tanlangan`;
  return (
    <div ref={ref} style={{position:"relative",minWidth:fullWidth?undefined:180,flex:fullWidth?1:undefined}}>
      <div onClick={()=>{setOpen(o=>!o);setQ("");}}
        style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 12px",background:"var(--white)",border:"1px solid var(--border)",borderRadius:"var(--radius)",cursor:"pointer",fontSize:13,fontWeight:600,color:value.length?"var(--text)":"var(--text-3)",gap:8,whiteSpace:"nowrap"}}>
        <span style={{overflow:"hidden",textOverflow:"ellipsis"}}>{label}</span>
        {value.length>0&&<span onClick={e=>{e.stopPropagation();onChange([]);}} style={{display:"flex",alignItems:"center",color:"var(--text-3)",flexShrink:0}}>
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
        </span>}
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
          <div style={{maxHeight:240,overflowY:"auto",overscrollBehavior:"contain"}} onTouchMove={e=>e.stopPropagation()}>
            {list.length===0&&<div style={{padding:"12px 14px",fontSize:13,color:"var(--text-3)"}}>Topilmadi</div>}
            {list.map(i=>{
              const checked=value.includes(i.id);
              return (
                <div key={i.id} onClick={()=>toggle(i.id)}
                  style={{display:"flex",alignItems:"center",gap:10,padding:"9px 14px",fontSize:13,cursor:"pointer",background:checked?"var(--bg)":"transparent",fontWeight:checked?700:400}}
                  onMouseEnter={e=>(e.currentTarget.style.background="var(--bg)")}
                  onMouseLeave={e=>(e.currentTarget.style.background=checked?"var(--bg)":"transparent")}>
                  <div style={{width:16,height:16,borderRadius:4,border:checked?"none":"1.5px solid var(--border)",background:checked?"var(--primary)":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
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

// Minimal sotuv narxi (tan narx) va u QAYERDAN olinganini tushuntiruvchi matn.
// Ogohlantirishda ko'rsatiladi - shunda "nega past deyapti" darrov ko'rinadi:
// tan so'mdami, yoki dollardagi tan bugungi kursga ko'paytirilganmi.
function minNarxInfo(s:SavatItem,kurs:string,mMap:Record<string,Mahsulot>):{min:number;izoh:string;kursYoq:boolean} {
  const m=mMap[s.Mahsulot_ID];
  const tanSom=num(m?.Tan_som||"0"), tanDollar=num(m?.Tan_dollar||"0"), k=num(kurs);
  const som=(v:number)=>Math.round(v).toLocaleString("ru-RU")+" so'm";
  if(s.valyuta==="som"){
    if(tanSom!==0) return {min:tanSom,izoh:som(tanSom),kursYoq:false};
    if(tanDollar>0&&k<=0) return {min:0,izoh:"kurs kiritilmagan",kursYoq:true};
    return {min:tanDollar*k,izoh:tanDollar>0?fmtUsd(tanDollar)+" x "+k.toLocaleString("ru-RU")+" = "+som(tanDollar*k):"belgilanmagan",kursYoq:false};
  }
  if(tanDollar!==0) return {min:tanDollar,izoh:fmtUsd(tanDollar),kursYoq:false};
  if(tanSom>0&&k<=0) return {min:0,izoh:"kurs kiritilmagan",kursYoq:true};
  return {min:k>0?tanSom/k:0,izoh:tanSom>0?som(tanSom)+" / "+k.toLocaleString("ru-RU")+" = "+fmtUsd(tanSom/k):"belgilanmagan",kursYoq:false};
}

function isBelowCost(s:SavatItem,kurs:string,mMap:Record<string,Mahsulot>):boolean {
  if(!s.Mahsulot_ID) return false;
  if(!mMap[s.Mahsulot_ID]) return false;
  const {min,kursYoq}=minNarxInfo(s,kurs,mMap);
  if(kursYoq) return true;               // kurssiz tan narxni hisoblab bo'lmaydi
  const narx=s.valyuta==="som"?num(s.Som_Narx):num(s.Narx);
  if(narx<=0) return min>0;
  return min>0&&narx<min;
}

// Soni 0 (yoki bo'sh) - qator ma'nosiz, bloklanadi.
// MANFIY soniga RUXSAT BERILADI: mijoz tovarni QAYTARGANDA minus bilan kiritiladi.
// Shunda: Summa manfiy -> mijoz qarzidan ayriladi; ombor hisobida -Soni -> tovar omborga qaytadi
// (lib/ombor-transfer.ts: bump(Ombor_ID, -Soni)); foyda ham teskari yozilib, asl sotuv foydasini bekor qiladi.
function isBadSoni(s:SavatItem):boolean {
  return !!s.Mahsulot_ID && (num(s.Som_Narx)>0||num(s.Narx)>0) && num(s.Soni)===0;
}

// Savat qatorida bitta maydon o'zgardi (yangi sotuv va tahrir formalari uchun umumiy).
// Mahsulot tanlansa narxi avtomatik qo'yiladi; so'ng blokMosla: blokli mahsulotda blok rejimi
// yoqiladi, Blok/Dona o'zgarsa Soni = Blok × n + Dona qayta hisoblanadi (lib/blok.ts).
function savatQatorYangila(s:SavatItem, field:keyof SavatItem, val:string, mMap:Record<string,Mahsulot>):SavatItem {
  const u={...s,[field]:val};
  if(field==="Mahsulot_ID"){
    const m=mMap[val];
    if(m){
      if(s.valyuta==="som"){u.Som_Narx=m.Sotuv_som||"";u.Narx="";}
      else{u.Narx=m.Sotuv_dollar||"";u.Som_Narx="";}
    }
  }
  return blokMosla(u, field, mMap);
}

// Savat qatori ustunlari. Bo'limda blok rejimidagi qator bo'lsa MIQDOR kengayadi (ikki katak: blok + dona sig'sin);
// blokli mahsulot bo'lmasa jadval avvalgidek qoladi (desktop 90px, mobil 40px). Sarlavha va qatorlar bir xil shablonda.
const savatGrid  = (blok:boolean)=>`28px 3fr ${blok?"180px":"90px"} 130px 110px 36px`;
const savatGridM = (blok:boolean)=>`13px minmax(0,1fr) ${blok?"80px":"40px"} 54px minmax(46px,auto)`;

// Blok rejimidagi MIQDOR katagi: [blok] [dona] yonma-yon. Soni alohida kiritilmaydi — blokMosla hisoblaydi.
// Manfiy blok ham mumkin (qaytarish): -1 blok → Soni = -n.
function BlokDonaInput({s,onUpdate,style,gap=6}:{
  s:SavatItem; onUpdate:(id:string,f:keyof SavatItem,v:string)=>void; style:React.CSSProperties; gap?:number;
}) {
  const st:React.CSSProperties={flex:1,minWidth:0,width:"100%",outline:"none",textAlign:"center",boxSizing:"border-box",...style};
  return (
    <div style={{display:"flex",gap,minWidth:0}}>
      <input value={s.Blok??""} onChange={e=>onUpdate(s.id,"Blok",e.target.value)} placeholder="blok" title="Blok soni" type="number" style={st}/>
      <input value={s.Dona||""} onChange={e=>onUpdate(s.id,"Dona",e.target.value)} placeholder="dona" title="Blokdan tashqari ortiqcha dona" type="number" style={st}/>
    </div>
  );
}

// Blok rejimidagi qator ostida: "Blok: 1 × 15 + 3 dona = 18 dona" — narx BIR DONA uchun, shuning uchun
// sotuvchi Soni (jami dona) qanday chiqqanini ko'rib tursin. Grid ichida 2-ustundan oxirigacha yangi qatorda turadi.
const blokSonStyle:React.CSSProperties={color:"var(--text)",fontWeight:700};
// qatorda=true (kompyuter): izoh BIRINCHI qatorda — mahsulot katagining o'ng tomonida, MIQDOR kataklaridan oldin
// (foydalanuvchi so'rovi: blok soni pastki qatorga tushmasin). Telefonda qator tor — izoh qator ostida qoladi.
function BlokIzoh({s,mMap,qatorda}:{s:SavatItem; mMap:Record<string,Mahsulot>; qatorda?:boolean}) {
  const n=blokdagiDona(mMap[s.Mahsulot_ID]);
  if(s.Blok===undefined||!s.Mahsulot_ID||!n) return null;
  const d=num(s.Dona);
  return (
    <div style={{...(qatorda?{flexShrink:0,whiteSpace:"nowrap"}:{gridColumn:"2 / -1",justifySelf:"start"}),fontSize:11.5,fontWeight:500,color:"var(--text-2)",background:"var(--bg)",borderRadius:8,padding:"5px 10px",lineHeight:1.4}}>
      Blok: <b style={blokSonStyle}>{s.Blok||0}</b> × <b style={blokSonStyle}>{fmtSon(n)}</b>
      {d!==0&&<> {d>0?"+":"−"} <b style={blokSonStyle}>{fmtSon(Math.abs(d))}</b> dona</>} = <b style={blokSonStyle}>{fmtSon(num(s.Soni))}</b> dona
    </div>
  );
}

function SavatEditor({items,onUpdate,onRemove,onAddSom,onAddDollar,jamiS,jamiD,kursVal,onKursChange,isMobile,somItems,dollarItems,mMap,onAddNewProduct,showDollar=true,qoldiq,qoldiqSoni}:{
  items:SavatItem[]; onUpdate:(id:string,f:keyof SavatItem,v:string)=>void;
  onRemove:(id:string)=>void; onAddSom:()=>void; onAddDollar:()=>void; jamiS:number; jamiD:number;
  kursVal:string; onKursChange:(v:string)=>void; isMobile:boolean;
  somItems:{id:string;label:string}[]; dollarItems:{id:string;label:string}[]; mMap:Record<string,Mahsulot>;
  onAddNewProduct?:(query:string, select:(id:string)=>void)=>void;
  showDollar?:boolean;
  qoldiq?:(mahsulotId:string)=>number|undefined;   // hozirgi qoldiq (lib/useQoldiq.ts)
  qoldiqSoni?:boolean;                              // kiritilgan miqdor qoldiqdan oshsa — qizil (yangi sotuvda)
}) {
  const somRows    = items.filter(i=>i.valyuta==="som");
  const dollarRows = items.filter(i=>i.valyuta==="dollar");
  // Bo'limda blok rejimidagi qator bormi — MIQDOR ustuni kengligi shunga qarab (savatGrid)
  const somBlok    = somRows.some(i=>i.Blok!==undefined);
  const dollarBlok = dollarRows.some(i=>i.Blok!==undefined);
  // «Bor: N» — kompyuterda mahsulot maydoni ichida (o'ng chetda), telefonda qator ostida
  const qb=(s:SavatItem)=>qoldiq&&s.Mahsulot_ID?<QoldiqBelgi bor={qoldiq(s.Mahsulot_ID)} soni={qoldiqSoni?num(s.Soni):undefined} birlik={birlikOf(mMap[s.Mahsulot_ID])}/>:null;
  return (
    <div>
      {/* So'm section */}
      <div style={{marginBottom:16}}>
        <span style={{fontSize:11,fontWeight:700,color:"#16a34a",letterSpacing:".05em",display:"block",marginBottom:8}}>SO&apos;M SAVAT</span>
        {!isMobile&&somRows.length>0&&(
          <div style={{display:"grid",gridTemplateColumns:savatGrid(somBlok),gap:8,padding:"6px 0",marginBottom:4}}>
            {["№","MAHSULOT","MIQDOR","NARX (so'm)","JAMI",""].map(h=>(
              <span key={h} style={{fontSize:isMobile?9:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".03em",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{h}</span>
            ))}
          </div>
        )}
        {somRows.map((s,idx)=>{
          const jS=somSumma(num(s.Soni),num(s.Som_Narx));
          const bc=isBelowCost(s,kursVal,mMap);
          if(isMobile) return (
            <div key={s.id} style={{display:"grid",gridTemplateColumns:savatGridM(somBlok),gap:5,alignItems:"center",marginBottom:6}}>
              <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)",textAlign:"center"}}>{idx+1}</span>
              <SearchSelect items={somItems} value={s.Mahsulot_ID} onChange={v=>onUpdate(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." compact onAddNew={onAddNewProduct?((q:string)=>onAddNewProduct(q,(id:string)=>onUpdate(s.id,"Mahsulot_ID",id))):undefined} addLabel="Yangi mahsulot qo'shish"/>
              {s.Blok!==undefined
                ? <BlokDonaInput s={s} onUpdate={onUpdate} gap={3} style={{padding:"9px 1px",border:"1.5px solid var(--primary)",borderRadius:8,fontSize:13,fontWeight:700}}/>
                : <input value={s.Soni} onChange={e=>onUpdate(s.id,"Soni",e.target.value)} placeholder="0" type="number"
                    style={{minWidth:0,width:"100%",padding:"9px 2px",border:"1.5px solid var(--primary)",borderRadius:8,fontSize:13,fontWeight:700,outline:"none",textAlign:"center",boxSizing:"border-box"}}/>}
              <input value={s.Som_Narx} onChange={e=>onUpdate(s.id,"Som_Narx",e.target.value)} placeholder="Narx" inputMode="decimal"
                style={{minWidth:0,width:"100%",padding:"9px 2px",border:`1.5px solid ${bc?"#ef4444":"var(--primary)"}`,borderRadius:8,fontSize:13,fontWeight:700,outline:"none",textAlign:"center",boxSizing:"border-box"}}/>
              {jS
                ? <span title={bc?("Tan narx: "+minNarxInfo(s,kursVal,mMap).izoh):undefined} style={{minWidth:0,fontSize:13,fontWeight:800,textAlign:"right",color:bc?"#ef4444":"#16a34a",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{bc?"past!":jS.toLocaleString("ru-RU")}</span>
                : <button onClick={()=>onRemove(s.id)} title="O'chirish" style={{justifySelf:"end",width:30,height:28,borderRadius:6,border:"1px solid #fecaca",background:"#fef2f2",color:"#ef4444",cursor:"pointer",fontSize:18,fontWeight:700,lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>−</button>}
              {s.Mahsulot_ID&&(qoldiq||s.Blok!==undefined)&&(
                <div style={{gridColumn:"2 / -1",display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}><BlokIzoh s={s} mMap={mMap}/>{qb(s)}</div>
              )}
            </div>
          );
          return (
            <div key={s.id} style={{display:"grid",gridTemplateColumns:savatGrid(somBlok),gap:8,alignItems:"center",marginBottom:8}}>
              <span style={{fontSize:13,fontWeight:700,color:"var(--text-3)",textAlign:"center"}}>{idx+1}</span>
              <div style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                <div style={{flex:1,minWidth:0}}>
                  <SearchSelect items={somItems} value={s.Mahsulot_ID} onChange={v=>onUpdate(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." oxirida={qb(s)} onAddNew={onAddNewProduct?((q:string)=>onAddNewProduct(q,(id:string)=>onUpdate(s.id,"Mahsulot_ID",id))):undefined} addLabel="Yangi mahsulot qo'shish"/>
                </div>
                <BlokIzoh s={s} mMap={mMap} qatorda/>
              </div>
              {s.Blok!==undefined
                ? <BlokDonaInput s={s} onUpdate={onUpdate} style={{padding:"10px 4px",border:"1px solid #bbf7d0",borderRadius:"var(--radius)",fontSize:13,fontWeight:600}}/>
                : <input value={s.Soni} onChange={e=>onUpdate(s.id,"Soni",e.target.value)} placeholder={birlikOf(mMap[s.Mahsulot_ID])} title={"O'lchov birligi: "+birlikOf(mMap[s.Mahsulot_ID])} type="number"
                    style={{padding:"10px",border:"1px solid #bbf7d0",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>}
              <input value={s.Som_Narx} onChange={e=>onUpdate(s.id,"Som_Narx",e.target.value)} placeholder="Narx (so'm)" inputMode="decimal"
                style={{padding:"10px",border:`1px solid ${bc?"#ef4444":"#bbf7d0"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>
              <div title={bc?("Tan narx: "+minNarxInfo(s,kursVal,mMap).izoh):(num(s.Soni)<0?"Qaytarish — summa mijoz qarzidan ayriladi, tovar omborga qaytadi":undefined)} style={{padding:"10px",background:bc?"#fef2f2":(num(s.Soni)<0?"#fff7ed":"#f0fdf4"),borderRadius:"var(--radius)",fontSize:13,fontWeight:700,textAlign:"right",color:bc?"#ef4444":(num(s.Soni)<0?"#ea580c":"#16a34a")}}>
                {bc?"Tan narxidan past!":(num(s.Soni)!==0?(jS?(num(s.Soni)<0?"↩ ":"")+jS.toLocaleString("ru-RU")+" so'm":"—"):"—")}
              </div>
              <button onClick={()=>onRemove(s.id)} style={{width:36,height:40,borderRadius:8,border:"none",background:"#fee2e2",color:"#ef4444",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:20,fontWeight:700}}>−</button>
            </div>
          );
        })}
        <button onClick={onAddSom} style={{display:"flex",alignItems:"center",gap:4,padding:"8px 14px",border:"1px solid #bbf7d0",borderRadius:8,fontSize:13,fontWeight:600,background:"#f0fdf4",cursor:"pointer",color:"#16a34a",marginTop:4,width:isMobile?"100%":undefined,justifyContent:"center"}}>
          <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg> So&apos;m mahsulot
        </button>
      </div>

      {/* Dollar section — faqat Admin (Sotuvchiga yashiriladi) */}
      {showDollar && (<div style={{marginBottom:8}}>
        <span style={{fontSize:11,fontWeight:700,color:"#2563eb",letterSpacing:".05em",display:"block",marginBottom:8}}>DOLLAR SAVAT</span>
        {!isMobile&&dollarRows.length>0&&(
          <div style={{display:"grid",gridTemplateColumns:savatGrid(dollarBlok),gap:8,padding:"6px 0",marginBottom:4}}>
            {["№","MAHSULOT","MIQDOR","NARX ($)","JAMI",""].map(h=>(
              <span key={h} style={{fontSize:isMobile?9:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".03em",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{h}</span>
            ))}
          </div>
        )}
        {dollarRows.map((s,idx)=>{
          const jU=num(s.Soni)*num(s.Narx);
          const bc=isBelowCost(s,kursVal,mMap);
          if(isMobile) return (
            <div key={s.id} style={{display:"grid",gridTemplateColumns:savatGridM(dollarBlok),gap:5,alignItems:"center",marginBottom:6}}>
              <span style={{fontSize:12,fontWeight:700,color:"var(--text-3)",textAlign:"center"}}>{idx+1}</span>
              <SearchSelect items={dollarItems} value={s.Mahsulot_ID} onChange={v=>onUpdate(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." compact onAddNew={onAddNewProduct?((q:string)=>onAddNewProduct(q,(id:string)=>onUpdate(s.id,"Mahsulot_ID",id))):undefined} addLabel="Yangi mahsulot qo'shish"/>
              {s.Blok!==undefined
                ? <BlokDonaInput s={s} onUpdate={onUpdate} gap={3} style={{padding:"9px 1px",border:"1.5px solid #2563eb",borderRadius:8,fontSize:13,fontWeight:700}}/>
                : <input value={s.Soni} onChange={e=>onUpdate(s.id,"Soni",e.target.value)} placeholder="0" type="number"
                    style={{minWidth:0,width:"100%",padding:"9px 2px",border:"1.5px solid #2563eb",borderRadius:8,fontSize:13,fontWeight:700,outline:"none",textAlign:"center",boxSizing:"border-box"}}/>}
              <input value={s.Narx} onChange={e=>onUpdate(s.id,"Narx",e.target.value)} placeholder="Narx" inputMode="decimal"
                style={{minWidth:0,width:"100%",padding:"9px 2px",border:`1.5px solid ${bc?"#ef4444":"#2563eb"}`,borderRadius:8,fontSize:13,fontWeight:700,outline:"none",textAlign:"center",color:"#2563eb",boxSizing:"border-box"}}/>
              {jU
                ? <span style={{minWidth:0,fontSize:13,fontWeight:800,textAlign:"right",color:bc?"#ef4444":"#2563eb",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{bc?"past!":fmtUsd(jU)}</span>
                : <button onClick={()=>onRemove(s.id)} title="O'chirish" style={{justifySelf:"end",width:30,height:28,borderRadius:6,border:"1px solid #fecaca",background:"#fef2f2",color:"#ef4444",cursor:"pointer",fontSize:18,fontWeight:700,lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>−</button>}
              {s.Mahsulot_ID&&(qoldiq||s.Blok!==undefined)&&(
                <div style={{gridColumn:"2 / -1",display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}><BlokIzoh s={s} mMap={mMap}/>{qb(s)}</div>
              )}
            </div>
          );
          return (
            <div key={s.id} style={{display:"grid",gridTemplateColumns:savatGrid(dollarBlok),gap:8,alignItems:"center",marginBottom:8}}>
              <span style={{fontSize:13,fontWeight:700,color:"var(--text-3)",textAlign:"center"}}>{idx+1}</span>
              <div style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                <div style={{flex:1,minWidth:0}}>
                  <SearchSelect items={dollarItems} value={s.Mahsulot_ID} onChange={v=>onUpdate(s.id,"Mahsulot_ID",v)} placeholder="Mahsulot..." oxirida={qb(s)} onAddNew={onAddNewProduct?((q:string)=>onAddNewProduct(q,(id:string)=>onUpdate(s.id,"Mahsulot_ID",id))):undefined} addLabel="Yangi mahsulot qo'shish"/>
                </div>
                <BlokIzoh s={s} mMap={mMap} qatorda/>
              </div>
              {s.Blok!==undefined
                ? <BlokDonaInput s={s} onUpdate={onUpdate} style={{padding:"10px 4px",border:"1px solid #bfdbfe",borderRadius:"var(--radius)",fontSize:13,fontWeight:600}}/>
                : <input value={s.Soni} onChange={e=>onUpdate(s.id,"Soni",e.target.value)} placeholder={birlikOf(mMap[s.Mahsulot_ID])} title={"O'lchov birligi: "+birlikOf(mMap[s.Mahsulot_ID])} type="number"
                    style={{padding:"10px",border:"1px solid #bfdbfe",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>}
              <input value={s.Narx} onChange={e=>onUpdate(s.id,"Narx",e.target.value)} placeholder="Narx ($)" inputMode="decimal"
                style={{padding:"10px",border:`1px solid ${bc?"#ef4444":"#bfdbfe"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center",color:bc?"#ef4444":"#2563eb"}}/>
              <div title={bc?("Tan narx: "+minNarxInfo(s,kursVal,mMap).izoh):(num(s.Soni)<0?"Qaytarish — summa mijoz qarzidan ayriladi, tovar omborga qaytadi":undefined)} style={{padding:"10px",background:bc?"#fef2f2":(num(s.Soni)<0?"#fff7ed":"#eff6ff"),borderRadius:"var(--radius)",fontSize:13,fontWeight:700,textAlign:"right",color:bc?"#ef4444":(num(s.Soni)<0?"#ea580c":"#2563eb")}}>
                {bc?"Tan narxidan past!":(num(s.Soni)!==0?(jU?(num(s.Soni)<0?"↩ ":"")+fmtUsd(jU):"—"):"—")}
              </div>
              <button onClick={()=>onRemove(s.id)} style={{width:36,height:40,borderRadius:8,border:"none",background:"#fee2e2",color:"#ef4444",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:20,fontWeight:700}}>−</button>
            </div>
          );
        })}
        <button onClick={onAddDollar} style={{display:"flex",alignItems:"center",gap:4,padding:"8px 14px",border:"1px solid #bfdbfe",borderRadius:8,fontSize:13,fontWeight:600,background:"#eff6ff",cursor:"pointer",color:"#2563eb",marginTop:4,width:isMobile?"100%":undefined,justifyContent:"center"}}>
          <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg> Dollar mahsulot
        </button>
      </div>)}

      {(jamiS>0||(showDollar&&jamiD>0))&&(
        <div style={{marginTop:8,background:"var(--bg)",borderRadius:"var(--radius)",overflow:"hidden"}}>
          <div style={{display:"flex",justifyContent:"flex-end",gap:16,padding:"10px 14px"}}>
            <span style={{fontSize:12,fontWeight:600,color:"var(--text-3)"}}>Jami:</span>
            {jamiS>0&&<span style={{fontSize:14,fontWeight:700,color:"#16a34a"}}>{fmtSom(jamiS)}</span>}
            {showDollar&&jamiD>0&&<span style={{fontSize:14,fontWeight:700,color:"#2563eb"}}>{fmtUsd(jamiD)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SotuvPage() {
  const router = useRouter();
  const { user } = useAuth();
  // Admin emas (Sotuvchi/Omborchi/...) — faqat o'z agentiga tegishli ma'lumotni ko'radi
  const isSotuvchi = !!user && !adminKabi(user);
  const isAdmin = adminKabi(user);
  const [sotuvlar, setSotuvlar]             = useState<Sotuv[]>([]);
  const [savatSomMap, setSavatSomMap]       = useState<Record<string,SotuvSavatRow[]>>({});
  const [savatDollarMap, setSavatDollarMap] = useState<Record<string,SotuvSavatDollarRow[]>>({});
  const [agentlar, setAgentlar]             = useState<Foydalanuvchi[]>([]);
  const [aMap, setAMap]                     = useState<Record<string,string>>({});
  const [mijozlar, setMijozlar]             = useState<Mijoz[]>([]);
  const [mahsulotlar, setMahsulotlar]       = useState<Mahsulot[]>([]);
  const [mMap, setMMap]                     = useState<Record<string,Mahsulot>>({});
  const [omborlar, setOmborlar]             = useState<{Ombor_ID:string;Nomi:string}[]>([]);
  const [newProdOpen, setNewProdOpen]       = useState(false);
  const [newProdNomi, setNewProdNomi]       = useState("");
  const newProdSelectRef                    = useRef<((id:string)=>void)|null>(null);
  const [stolovMap, setStolovMap]           = useState<Record<string,STolov[]>>({});
  // Mijoz_ID bo'yicha to'lovlar (Sotuv_ID bo'sh — umumiy to'lovlar ham hisoblanadi)
  const [stolovByMijoz, setStolovByMijoz]   = useState<Record<string,{som:number,dollar:number}>>({});
  // Og'ir balans ma'lumoti (savat+to'lov) to'liq yuklandimi — snapshot to'g'ri bo'lishi uchun saqlash shungacha bloklanadi
  const [balansReady, setBalansReady]       = useState(false);
  const [loading, setLoading]               = useState(true);
  const [error, setError]                   = useState<string|null>(null);
  const [search, setSearch]                 = usePersistedState("flt:sotuv:search", "");
  const [isMobile, setIsMobile]             = useState(false);

  const now = new Date();
  const [filterOy, setFilterOy]   = usePersistedState("flt:sotuv:filterOy", String(now.getMonth()+1));
  const [filterYil, setFilterYil] = usePersistedState("flt:sotuv:filterYil", String(now.getFullYear()));
  const [filterAgent, setFilterAgent] = usePersistedState<string[]>("flt:sotuv:filterAgent", []);
  const [viewTab, setViewTab] = usePersistedState<"all"|"som"|"dollar"|"bosh"|"bugungi"|"berilmagan">("flt:sotuv:viewTab", "all");
  // Ro'yxatni bo'lib render qilish (skroll tezligi uchun) — boshda 60 ta, pastga yetganda +60
  const [shown, setShown] = useState(60);
  const moreRef = useRef<HTMLDivElement>(null);

  const todaySana = nowStr().sana;

  // Add modal
  const [defaultKurs, setDefaultKurs] = useState("");
  const [addOpen, setAddOpen]     = useState(false);
  const [saving, setSaving]       = useState(false);
  const [addMijoz, setAddMijoz]   = useState("");
  const [addAgent, setAddAgent]   = useState("");
  const [addIzoh, setAddIzoh]     = useState("");
  const [addKurs, setAddKurs]     = useState("");
  const [savat, setSavat]         = useState<SavatItem[]>([]);
  const sana = nowStr().sana;

  // Sotuv formasidan to'g'ridan-to'g'ri yangi mijoz qo'shish (mijoz dropdown ichidan)
  // Maydonlar Klientlar sahifasidagi to'liq forma bilan bir xil
  const [newMijozOpen, setNewMijozOpen]     = useState(false);
  const [newMijozIsm, setNewMijozIsm]       = useState("");
  const [newMijozTel, setNewMijozTel]       = useState("");
  const [newMijozValyuta, setNewMijozValyuta] = useState("So'm");
  const [newMijozAgent, setNewMijozAgent]   = useState("");
  const [newMijozBoshSom, setNewMijozBoshSom]       = useState("");
  const [newMijozBoshDollar, setNewMijozBoshDollar] = useState("");
  const [newMijozSaving, setNewMijozSaving] = useState(false);

  // Edit modal
  const [detailSotuv, setDetailSotuv]   = useState<Sotuv|null>(null);
  const [editMijoz, setEditMijoz]       = useState("");
  const [editAgent, setEditAgent]       = useState("");
  // Sotuv formasida «Bor: N» — shu agent sotganda ayiriladigan ombordagi hozirgi qoldiq; forma ochilganda yangilanadi
  const qoldiqH = useQoldiq(addOpen||!!detailSotuv, `${addOpen}|${detailSotuv?.Sotuv_ID||""}`);
  const [editIzoh, setEditIzoh]         = useState("");
  const [addSana, setAddSana]             = useState("");   // YYYY-MM-DD, bo'sh = bugun
  const [editSana, setEditSana]           = useState("");   // YYYY-MM-DD
  const [editKurs, setEditKurs]         = useState("");
  const [editSavat, setEditSavat]       = useState<SavatItem[]>([]);
  const [editAsl, setEditAsl]           = useState<[SotuvSavatRow[], SotuvSavatDollarRow[]]>([[],[]]);   // oyna ochilgandagi savat (so'm, $)
  const urinish = useRef<Urinish>(new Map());   // shu oynadan boshlanib uzilib qolgan saqlash (lib/savat-yoz.ts)
  const [editSaving, setEditSaving]     = useState(false);
  const izohOpts = useIzohOptions("Sotuv");

  const [deleteTarget, setDeleteTarget] = useState<Sotuv|null>(null);
  useScrollLock(addOpen || !!detailSotuv || !!deleteTarget || newMijozOpen);
  const [deleting, setDeleting]         = useState(false);
  const [checkSaving, setCheckSaving]   = useState("");
  const [tasdiqSaving, setTasdiqSaving] = useState("");

  // Ro'yxat/jadval — mobilda kompakt mobil ko'rinish, desktopda jadval
  useEffect(()=>{
    const c=()=>setIsMobile(window.innerWidth<768);
    c(); window.addEventListener("resize",c); return ()=>window.removeEventListener("resize",c);
  },[]);
  // Savat formasi: desktopda gorizontal qator, mobilda stacklangan
  const [savatMobile, setSavatMobile] = useState(false);
  useEffect(()=>{
    const c=()=>setSavatMobile(window.innerWidth<768);
    c(); window.addEventListener("resize",c); return ()=>window.removeEventListener("resize",c);
  },[]);

  // Sotuv "Belgilangan" (tasdiqlangan) holati — Chek ustuni TRUE bo'lsa qarzga ta'sir qiladi
  // STATUS (badge): Chek bo'sh => "Tasdiqlash"; TRUE yoki FALSE => "Tasdiqlandi"
  const isTasdiq = (s: Sotuv) => String(s.Chek||"").trim() !== "";
  // QARZ hisobiga FAQAT Chek=TRUE qo'shiladi (eski dasturga mos; FALSE qarzga kirmaydi)
  // Qarz: tasdiqlangan sotuv (Chek bo'sh emas — TRUE yoki FALSE). Faqat bo'sh (Tasdiqlashga) hisobga olinmaydi.
  const qarzTrue = (s: Sotuv) => String(s.Chek||"").trim() !== "";

  async function toggleTasdiq(s: Sotuv) {
    if (tasdiqSaving) return;
    // Tasdiqlanganni bekor qilsa Chek bo'sh bo'ladi (qayta "Tasdiqlash"ga tushadi); aks holda TRUE
    const newChek = isTasdiq(s) ? "" : "TRUE";
    const chekQoy = (v: string) => setSotuvlar(prev => prev.map(x => x.Sotuv_ID===s.Sotuv_ID ? {...x, Chek:v} : x));
    setTasdiqSaving(s.Sotuv_ID);
    // Belgi bosilgan zahoti o'zgaradi: «Bo'sh» ro'yxatidan qator javob kelgandan keyin chiqsa, ro'yxat kutilmaganda
    // surilib, navbatdagi bosish boshqa sotuvga tushib qolardi. Server saqlamasa — eski holatiga qaytariladi
    chekQoy(newChek);
    const saqlandi = await belgiYoz("Sotuv", "Sotuv_ID", s.Sotuv_ID, { Chek:newChek, Status:newChek?"Tasdiqlandi":"Tasdiqlashga" });
    afterWrite("Sotuv");
    chekQoy(saqlandi ? newChek : s.Chek || "");   // saqlansa ham qayta qo'yiladi: javob kelguncha ro'yxat jim yangilangan bo'lishi mumkin
    if (saqlandi && newChek) {
      // Tasdiqlanganda sotuv qarzga qo'shiladi — mijozga Telegram (qoldiqlar chek bilan bir xil ledgerdan)
      const mj = mijozlar.find(m => String(m.Mijoz_ID||"").trim() === String(s.Mijoz_ID||"").trim());
      void sotuvTasdiqXabari({ sotuvId: s.Sotuv_ID, mijozId: s.Mijoz_ID, mijozNomi: mj?.Ism || "", agent: mj?.Agent || "" });
    }
    setTasdiqSaving("");
  }

  // jim=true — tahrirlab saqlashdan keyingi yangilash: ro'yxat ekranda QOLADI (spinner ko'rsatilmaydi).
  // Aks holda sahifa qisqarib, skroll tepaga tushib ketardi — foydalanuvchi qayerda bo'lsa, o'sha joyda qolsin.
  // Jim yangilash xato bersa — joriy ro'yxat o'z holicha qoladi (xato oynasi bilan almashtirilmaydi).
  const loadData = useCallback((delay=0, jim=false)=>{
    if(!jim) setLoading(true);
    setBalansReady(false);
    setTimeout(()=>{
      // Faza 2 — og'ir savat/to'lov sheet'lari Faza 1 bilan PARALLEL boshlanadi (kutmaydi → JAMI ustunlari tezroq to'ladi).
      // Sovuq server / tarmoq uzilishida bo'sh/xato javobda QAYTA urinadi.
      const loadHeavy = (attempt:number)=>{
        Promise.all([
          fetchSheets(["Sotuv_Savat","Sotuv_savat_dollar"]),
          fetchSheet("S_tolov"),
        ]).then(([rr, stR])=>{
          const savatR = rr["Sotuv_Savat"], savatDR = rr["Sotuv_savat_dollar"];
          if(!savatR?.headers?.length || savatR.error || !savatDR?.headers?.length || !stR?.headers?.length || stR.error)
            throw new Error("heavy incomplete");
          const sm:Record<string,SotuvSavatRow[]>={};
          ((savatR.data||[]) as SotuvSavatRow[]).forEach(r=>{ const k=String(r.Sotuv_ID||"").trim(); if(!k) return; if(!sm[k])sm[k]=[]; sm[k].push(r); });
          setSavatSomMap(sm);
          const dm:Record<string,SotuvSavatDollarRow[]>={};
          ((savatDR.data||[]) as SotuvSavatDollarRow[]).forEach(r=>{ const k=String(r.Sotuv_ID||"").trim(); if(!k) return; if(!dm[k])dm[k]=[]; dm[k].push(r); });
          setSavatDollarMap(dm);
          const stm: Record<string,STolov[]> = {}; const sbm: Record<string,{som:number,dollar:number}> = {};
          ((stR.data||[]) as STolov[]).forEach((r:STolov)=>{ const k=String(r.Sotuv_ID||"").trim(); if(k){ if(!stm[k]) stm[k]=[]; stm[k].push(r); } const mid=String(r.Mijoz_ID||"").trim(); if(!mid) return; if(!sbm[mid]) sbm[mid]={som:0,dollar:0}; const isD=String(r.Valyuta||"").toLowerCase().includes("dollar"); sbm[mid].som += (!isD?num(r.Summa):0); sbm[mid].dollar += (isD?num(r.Summa_dollar):0); });
          setStolovMap(stm); setStolovByMijoz(sbm); setBalansReady(true);
        }).catch(()=>{ if(attempt<5) setTimeout(()=>loadHeavy(attempt+1), Math.min(1000*Math.pow(2,attempt),8000)); else setBalansReady(true); });
      };
      loadHeavy(0);
      // Faza 1 — yengil sheet'lar (list DARHOL ko'rinadi)
      fetchSheets(["Sotuv","Foydalanuvchi","Mijozlar","Mahsulot","Kurs","Ombor"])
      .then((rr)=>{
        const sR=rr["Sotuv"], fR=rr["Foydalanuvchi"], mzR=rr["Mijozlar"], mhR=rr["Mahsulot"], kR=rr["Kurs"];
        setOmborlar(((rr["Ombor"]?.data||[]) as {Ombor_ID:string;Nomi:string}[]).filter(o=>o.Ombor_ID));
        if(sR.error) throw new Error(sR.error);
        // Eski dasturdagidek: sheet'dagi yaratilish tartibi bo'yicha, eng yangi qator (oxirgi qo'shilgan) tepada.
        // Ko'rsatilgan sana/vaqt yoki № emas — aynan sheet qatorlari teskari tartibda.
        const sorted=[...(sR.data as Sotuv[])].filter(s=>s.Sotuv_ID).reverse();
        setSotuvlar(sorted);

        const fArr=fR.data as Foydalanuvchi[];
        setAgentlar(fArr);
        const am:Record<string,string>={};
        fArr.forEach(f=>{am[f.Foydalanuvchi_ID]=f.Nomi;});
        setAMap(am);

        setMijozlar((mzR.data as Mijoz[]).filter(m=>m.Mijoz_ID));

        const mhArr=(mhR.data as Mahsulot[]).filter(m=>m.Nomi);
        setMahsulotlar(mhArr);
        const mm:Record<string,Mahsulot>={};
        mhArr.forEach(m=>{mm[m.Mahsulot_ID]=m;});
        setMMap(mm);

        const kursArr=((kR.data||[]) as KursRow[]).filter(k=>k.Kurs&&num(k.Kurs)>0);
        if(kursArr.length>0){
          setDefaultKurs(kursArr[kursArr.length-1].Kurs);
        }
      }).catch(e=>{ if(!jim) setError(e instanceof Error?e.message:"Xatolik"); })
        .finally(()=>{ if(!jim) setLoading(false); });
    }, delay);
  },[]);

  useEffect(()=>{loadData();},[loadData]);
  // Foydalanuvchi kirganda agent filtri "o'ziniki"ga tanlanib qoladi — sotuvlar darhol ko'rinadi (Admin2 ga — Adminniki)
  useEgaFiltri(user,setFilterAgent);

  function addSomItem() {
    setSavat(p=>[...p,{id:uid(),Mahsulot_ID:"",Soni:"",Som_Narx:"",Narx:"",valyuta:"som",Check:"TRUE"}]);
  }
  function addDollarItem() {
    setSavat(p=>[...p,{id:uid(),Mahsulot_ID:"",Soni:"",Som_Narx:"",Narx:"",valyuta:"dollar",Check:"TRUE"}]);
  }
  // Narx avto-to'ldirish + blok rejimi (blokMosla) — savatQatorYangila ichida
  function updateItem(itemId:string, field:keyof SavatItem, val:string) {
    setSavat(p=>p.map(s=>s.id!==itemId?s:savatQatorYangila(s,field,val,mMap)));
  }
  function addSomEditItem() {
    setEditSavat(p=>[...p,{id:uid(),Mahsulot_ID:"",Soni:"",Som_Narx:"",Narx:"",valyuta:"som",Check:"TRUE"}]);
  }
  function addDollarEditItem() {
    setEditSavat(p=>[...p,{id:uid(),Mahsulot_ID:"",Soni:"",Som_Narx:"",Narx:"",valyuta:"dollar",Check:"TRUE"}]);
  }
  function updateEditItem(itemId:string, field:keyof SavatItem, val:string) {
    setEditSavat(p=>p.map(s=>s.id!==itemId?s:savatQatorYangila(s,field,val,mMap)));
  }

  function openAdd() {
    // Agent — joriy foydalanuvchi (login bo'lgan user) bo'yicha avtomatik tanlanadi; Admin2 da — asosiy Admin
    setAddMijoz(""); setAddAgent(egaId(user) || agentlar[0]?.Foydalanuvchi_ID || "");
    setAddIzoh(""); setAddKurs(defaultKurs);
    setAddSana(sanaToIso(nowStr().sana));
    setSavat([{id:uid(),Mahsulot_ID:"",Soni:"",Som_Narx:"",Narx:"",valyuta:"som",Check:"TRUE"}]);
    setAddOpen(true);
  }

  async function handleSave() {
    if(!addMijoz||!addAgent) return;
    // Snapshot to'g'ri bo'lishi uchun — balans ma'lumoti to'liq yuklanmasdan saqlamaymiz
    if(!balansReady){ alert("Mijoz balansi hali yuklanmoqda — bir lahza kuting (1-2 soniya) va qayta saqlang."); return; }
    const valid=savat.filter(s=>s.Mahsulot_ID&&num(s.Soni)!==0&&(num(s.Som_Narx)||num(s.Narx)));
    // Bo'sh savat bilan ham saqlashga ruxsat beriladi — keyin mahsulot qo'shilsa avtomat saqlanadi
    setSaving(true);
    // Sana formadan olinadi (o'zgartirish mumkin), vaqt esa haqiqiy kiritish payti
    const nw=nowStr();
    const sp=isoToSana(addSana);
    const snStr=sp?sp.sana:nw.sana, oy=sp?sp.oy:nw.oy, yil=sp?sp.yil:nw.yil, vaqt=nw.vaqt;
    const sotuvId=uid();
    const maxRaqam=sotuvlar.reduce((mx,s)=>Math.max(mx,num(s.Sotuv_Raqami)),0);
    const raqam=String(maxRaqam+1);
    const kurs=addKurs||"0";
    const balSom=String(Math.round(addMijozEski?.som??0));
    const balDol=String(addMijozEski?.dollar??0);
    const newSotuv:Sotuv={Sotuv_ID:sotuvId,Yil:yil,Oy:oy,Sana:snStr,Status:"Tasdiqlashga",
      Sotuv_Raqami:raqam,Agent:addAgent,Mijoz_ID:addMijoz,Balans:balSom,Balans_dollar:balDol,Izoh:addIzoh,Vaqt:vaqt,Chek:""};
    const somRows:SotuvSavatRow[]=[];
    const dollarRows:SotuvSavatDollarRow[]=[];
    try {
      const sotuvRes=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sheet:"Sotuv",row:{
          Sotuv_ID:sotuvId,Yil:yil,Oy:oy,Sana:snStr,Status:"Tasdiqlashga",
          Sotuv_Raqami:raqam,Agent:addAgent,Mijoz_ID:addMijoz,
          // Balans = mijozning shu sotuv qo'shilgan paytdagi joriy qarzi (snapshot — keyin o'zgarmaydi)
          Balans:balSom,Balans_dollar:balDol,
          Izoh:addIzoh,Vaqt:vaqt,Foiz_som:"",Foiz_summa_som:"0",
          Foiz_dollar:"",Foiz_summasi_dollar:"0",Qoshdi:"",
          Qoshilgan_Vaqt:"",Ozgartirdi:"",Oxirgi_ozgarish:"",
          Chek:"",Chek_file:"",Chek_file_phone:"",Chek_phone:"",Change:"",Change_phone:"",
        }})});
      if(!sotuvRes.ok) throw new Error("Sotuv asosiy qatori saqlanmadi");
      // Savat qatorlarini massivga yig'ib, BITTA so'rovda (batch) yozamiz — 30+ mahsulotda ham tez va ishonchli
      const somSheetRows: Record<string,string|number>[]=[];
      const dollarSheetRows: Record<string,string|number>[]=[];
      let savatIdx=1;
      // Ombor semantikasi: Ombor_ID = MANBA (chiqim), Ombor_2 = QABUL (do'konga transfer).
      const fOmbor=omborByAgent(agentlar);                 // agent → biriktirilgan ombor
      const shopSet=shopWarehouseSet(agentlar);            // barcha do'kon omborlari
      const agentOmbor=fOmbor[addAgent];                   // sotuvchi-agentning ombori
      const dokonDest=dokonOmbor(mijozlar.find(mz=>mz.Mijoz_ID===addMijoz)); // do'kon-mijozga sotuvda uning ombori, aks holda ""
      for(const r of valid){
        const m=mMap[r.Mahsulot_ID];
        if(num(r.Som_Narx)>0){
          const savatId=uid();
          const tanSom=num(m?.Tan_som||"0");
          const tanDollar=num(m?.Tan_dollar||"0");
          const somTanNarx=tanSom!==0?tanSom:tanDollar*num(kurs);
          const foyda=num(r.Som_Narx)-somTanNarx;
          const foydaSumma=num(r.Soni)*foyda;
          const summa=String(somSumma(num(r.Soni),num(r.Som_Narx)));
          somSheetRows.push({
            Savat_ID:savatId,Yil:yil,Oy:oy,Sana:snStr,Sotuv_ID:sotuvId,Agent:addAgent,
            Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Blok:blokSaqla(r),Som_Narx:r.Som_Narx,Kurs:kurs,
            Summa_som:summa,
            Som_tan_narx:String(Math.round(somTanNarx)),Foyda:String(Math.round(foyda)),Foyda_summasi_som:String(Math.round(foydaSumma)),
            Ombor_ID:manbaOmbor(agentOmbor,shopSet,m?.Ombor_ID||""),Ombor_2:dokonDest,Raqam:String(savatIdx++),Vaqt:vaqt,Check:r.Check||"TRUE",Izoh:"",Mijoz_ID:addMijoz,
          });
          somRows.push({Savat_ID:savatId,Sotuv_ID:sotuvId,Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Som_Narx:r.Som_Narx,Summa_som:summa,Kurs:kurs,Check:r.Check||"TRUE",Blok:blokSaqla(r)});
        }
        if(num(r.Narx)>0){
          const savatId=uid();
          const tanDollar=num(m?.Tan_dollar||"0");
          const foyda=parseFloat((num(r.Narx)-tanDollar).toFixed(2));
          const foydaSumma=parseFloat((foyda*num(r.Soni)).toFixed(2));
          const narx=num(r.Narx);
          const summa=parseFloat((num(r.Soni)*narx).toFixed(4));
          const tanNarx=parseFloat(tanDollar.toFixed(2));
          dollarSheetRows.push({
            Savat_ID:savatId,Yil:yil,Oy:oy,Sana:snStr,Sotuv_ID:sotuvId,Agent:addAgent,
            Mahsulot_ID:r.Mahsulot_ID,Soni:num(r.Soni),Blok:blokSaqla(r),Narx:narx,Kurs:num(kurs),
            Summa:summa,
            Tan_narx:tanNarx,Foyda:foyda,Foyda_summasi_som:foydaSumma,
            Ombor_ID:manbaOmbor(agentOmbor,shopSet,m?.Ombor_ID||""),Ombor_2:dokonDest,Raqam:savatIdx++,Vaqt:vaqt,Check:"",Izoh:"",Mijoz_ID:addMijoz,
          });
          dollarRows.push({Savat_ID:savatId,Sotuv_ID:sotuvId,Mahsulot_ID:r.Mahsulot_ID,Soni:String(r.Soni),Narx:String(narx),Summa:String(summa),Kurs:kurs,Check:"",Blok:blokSaqla(r)});
        }
      }
      if(somSheetRows.length>0){
        const resS=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sheet:"Sotuv_Savat",rows:somSheetRows})});
        if(!resS.ok) throw new Error("So'm savat saqlanmadi");
      }
      if(dollarSheetRows.length>0){
        const resD=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sheet:"Sotuv_savat_dollar",rows:dollarSheetRows})});
        if(!resD.ok) throw new Error("Dollar savat saqlanmadi");
      }
      // Optimistik: yangi sotuv darhol ro'yxat tepasida ko'rinadi (reload kutmasdan)
      setSotuvlar(prev=>[newSotuv,...prev]);
      setSavatSomMap(prev=>({...prev,[sotuvId]:somRows}));
      setSavatDollarMap(prev=>({...prev,[sotuvId]:dollarRows}));
      afterWrite("Sotuv");
      // Og'ir savat keshini o'chirmasdan yangilaymiz — ro'yxat summalar bilan darhol ko'rinadi
      appendSheetRows("Sotuv_Savat", somSheetRows);
      appendSheetRows("Sotuv_savat_dollar", dollarSheetRows);
      setAddOpen(false);
      router.push(`/sotuv/${sotuvId}`);   // sotuv ochiladi — mahsulotni shu yerda qo'shasiz (qo'shilishi bilan saqlanadi)
    } catch(e) {
      alert("Saqlashda xatolik: "+(e instanceof Error?e.message:"noma'lum")+". Internet aloqasini tekshirib, qayta urinib ko'ring.");
    } finally { setSaving(false); }
  }

  // Savat mahsulot dropdownidan "Yangi mahsulot" — ProductDrawer ochiladi; yaratilgach savat qatoriga tanlanadi
  function openNewMahsulot(query:string, select:(id:string)=>void){
    newProdSelectRef.current = select;
    setNewProdNomi(query||"");
    setNewProdOpen(true);
  }
  function onProdSaved(saved:ProductRow){
    const m = saved as unknown as Mahsulot;
    setMahsulotlar(prev=>[...prev, m]);
    setMMap(prev=>({...prev, [saved.Mahsulot_ID]: m}));
    const sel = newProdSelectRef.current;
    setNewProdOpen(false);
    newProdSelectRef.current = null;
    if(sel) setTimeout(()=>{
      // sel — drawer ochilgan paytdagi updateItem/updateEditItem (eski closure): uning mMap'ida yangi
      // mahsulot hali YO'Q, shuning uchun u faqat Mahsulot_ID'ni qo'yadi — narx ham, blok rejimi ham
      // qo'yilmay qolardi. Shu qator(lar)ni yangi mahsulot bilan qayta moslaymiz (ID yangi — boshqa qatorga tegmaydi).
      sel(saved.Mahsulot_ID);
      const yangi:Record<string,Mahsulot>={[saved.Mahsulot_ID]:m};
      const mosla=(p:SavatItem[])=>p.map(s=>s.Mahsulot_ID===saved.Mahsulot_ID?savatQatorYangila(s,"Mahsulot_ID",saved.Mahsulot_ID,yangi):s);
      setSavat(mosla); setEditSavat(mosla);
    }, 0);
  }

  // Mijoz dropdownidan "Yangi mijoz" bosilganda — oyna ochiladi, qidiruv matni ism sifatida oldindan to'ldiriladi
  function openNewMijoz(query:string) {
    setNewMijozIsm(query||"");
    setNewMijozTel("");
    setNewMijozValyuta("So'm");
    // Agent — sotuvdagi tanlangan agent (yo'q bo'lsa joriy foydalanuvchi) oldindan tanlanadi
    setNewMijozAgent(addAgent || egaId(user));
    setNewMijozBoshSom("");
    setNewMijozBoshDollar("");
    setNewMijozOpen(true);
  }

  async function handleAddNewMijoz() {
    const ism=newMijozIsm.trim();
    if(!ism||newMijozSaving) return;
    const agent = newMijozAgent || addAgent || egaId(user);
    const boshSom = newMijozBoshSom.trim();
    const boshDollar = newMijozBoshDollar.trim();
    setNewMijozSaving(true);
    const id=uid();
    try {
      const res=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sheet:"Mijozlar",row:{
          Mijoz_ID:id, Ism:ism, Telefon:newMijozTel.trim(), Valyuta:newMijozValyuta, Agent:agent,
          Boshlangich_Balans_som:boshSom, Boshlangich_Balans_dollar:boshDollar,
        }})});
      if(!res.ok) throw new Error("Mijoz saqlanmadi");
      // Lokal ro'yxatga darhol qo'shiladi (reload kutmasdan)
      setMijozlar(prev=>[...prev,{Mijoz_ID:id,Ism:ism,Telefon:newMijozTel.trim(),Agent:agent,Boshlangich_Balans_som:boshSom,Boshlangich_Balans_dollar:boshDollar}]);
      afterWrite("Mijozlar");
      // Boshqa agent tanlangan bo'lsa — sotuv agentini ham moslab, mijoz dropdownda ko'rinishini ta'minlaymiz
      if(agent && agent!==addAgent) setAddAgent(agent);
      setAddMijoz(id);
      setNewMijozOpen(false);
    } catch(e) {
      alert("Mijoz qo'shishda xatolik: "+(e instanceof Error?e.message:"noma'lum")+". Qayta urinib ko'ring.");
    } finally { setNewMijozSaving(false); }
  }

  // Savat (Faza 2) hali kelmagan: boshlang'ich yuklashda bo'sh, tahrirdan keyingi jim yangilashda ESKI
  // (Savat_ID'lari bazada o'chirilgan). Shu payt tahrir/chek/belgi qilinsa savat ikki marta yozilishi,
  // chekda eski tovar chiqishi yoki belgi yo'qolishi mumkin — Faza 2 kelguncha kuttiramiz.
  function savatTayyor() {
    if(balansReady) return true;
    alert("Ma'lumot hali yuklanmoqda — bir lahza kuting (1-2 soniya) va qayta urinib ko'ring.");
    return false;
  }

  function openEdit(s:Sotuv) {
    if(!savatTayyor()) return;
    setDetailSotuv(s);
    setEditSana(sanaToIso(s.Sana));
    setEditMijoz(s.Mijoz_ID);
    setEditAgent(s.Agent);
    setEditIzoh(s.Izoh||"");
    const somRows=savatSomMap[s.Sotuv_ID]||[];
    const dollarRows=savatDollarMap[s.Sotuv_ID]||[];
    // blokYukla: blokli mahsulot qatori blok rejimida ochiladi (saqlangan Blok + qolgan dona), aks holda oddiy
    const combined:SavatItem[]=[
      ...somRows.map(r=>({id:uid(),Savat_ID:r.Savat_ID,Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Som_Narx:r.Som_Narx,Narx:"",valyuta:"som" as const,Check:r.Check||"TRUE",...blokYukla(r.Soni,r.Blok,mMap[r.Mahsulot_ID])})),
      ...dollarRows.map(r=>({id:uid(),Savat_ID:r.Savat_ID,Mahsulot_ID:r.Mahsulot_ID,Soni:r.Soni,Som_Narx:"",Narx:r.Narx,valyuta:"dollar" as const,Check:r.Check||"TRUE",...blokYukla(r.Soni,r.Blok,mMap[r.Mahsulot_ID])})),
    ];
    const kursVal=(somRows[0]?.Kurs||dollarRows[0]?.Kurs||defaultKurs);
    setEditKurs(kursVal);
    setEditSavat(combined);
    setEditAsl([somRows,dollarRows]);
    urinish.current=new Map();
  }

  async function handleUpdate() {
    if(!detailSotuv||!editMijoz||!editAgent) return;
    const valid=editSavat.filter(s=>s.Mahsulot_ID&&num(s.Soni)!==0&&(num(s.Som_Narx)||num(s.Narx)));
    if(valid.length===0) return;
    // Mijoz ALMASHTIRILGAN bo'lsa Balans snapshot qayta hisoblanadi — buning uchun
    // barcha savat/to'lov ma'lumoti to'liq yuklangan bo'lishi shart.
    const eskiMid=String(detailSotuv.Mijoz_ID||"").trim(), yangiMid=String(editMijoz||"").trim();
    const mijozOzgardi = eskiMid!==yangiMid;
    if(mijozOzgardi&&!balansReady){ alert("Mijoz balansi hali yuklanmoqda — bir lahza kuting (1-2 soniya) va qayta saqlang."); return; }
    setEditSaving(true);
    const kurs=editKurs||"0";
    const {sana:snStr,yil,oy,vaqt}=nowStr();
    try {
      const bazada=await savatTekshir("Sotuv_ID",detailSotuv.Sotuv_ID,[
        {sheet:"Sotuv_Savat",idColumn:"Savat_ID",ochilgandagi:editAsl[0]},
        {sheet:"Sotuv_savat_dollar",idColumn:"Savat_ID",ochilgandagi:editAsl[1]}],urinish.current,()=>{afterWrite("Sotuv");loadData(0,true);});
      if(!bazada) return;
      // Qatorning bazadagi hozirgi holati: «Berildi» belgisi va izohi shundan olinadi (oyna ochiq turganda o'zgargan bo'lishi mumkin)
      const bazadagi=(r:SavatItem)=>bazada.flat().find(x=>x.Savat_ID===r.Savat_ID)||urinish.current.get(r.Savat_ID||"");
      const izohi=(r:SavatItem)=>{ const b=bazadagi(r); return b?.Mahsulot_ID===r.Mahsulot_ID?b.Izoh||"":""; };   // boshqa mahsulot tanlansa izoh unga o'tmaydi
      // Balans snapshot doim Mijoz_ID bilan JUFT yoziladi (biri bir mijozniki, ikkinchisi boshqasiniki bo'lib qolmasin).
      // Mijoz o'zgarmagan bo'lsa — o'zi turganicha. Mijoz ALMASHTIRILGAN bo'lsa — eski snapshot ESKI mijozning qarzi edi, uni yangi mijozning
      // shu sotuvdan OLDINGI qarzi bilan almashtiramiz (aks holda chekda begona qarz ko'rinadi).
      let balPatch: Record<string,string> = { Balans:detailSotuv.Balans||"", Balans_dollar:detailSotuv.Balans_dollar||"" };
      if(mijozOzgardi){
        const mj=mjMap[yangiMid];
        const mSotuv=sotuvlar.filter(s=>String(s.Mijoz_ID||"").trim()===yangiMid);
        const sIds=mSotuv.map(s=>String(s.Sotuv_ID||"").trim()).filter(Boolean);
        const tl=stolovByMijoz[yangiMid];
        balPatch=balansSnapshot(mijozEskiQarz({
          boshSom:num(mj?.Boshlangich_Balans_som), boshDollar:num(mj?.Boshlangich_Balans_dollar),
          sotuvlar:mSotuv,
          savatSom:sIds.flatMap(id=>savatSomMap[id]||[]),
          savatDollar:sIds.flatMap(id=>savatDollarMap[id]||[]),
          tolovSom:tl?.som||0, tolovDollar:tl?.dollar||0,
          excludeSotuvId:detailSotuv.Sotuv_ID,
        }));
      }
      // Sana tahrirlangan bo'lsa Sotuv va BARCHA savat qatorlarida yangilanadi
      // (avval sana o'zgartirib bo'lmasdi — detailSotuv.Sana o'zgarmay qolardi).
      const sp = isoToSana(editSana);
      const sanaPatch = sp ? { Sana: sp.sana, Oy: sp.oy, Yil: sp.yil } : {};
      // Bazaga FAQAT oynadagi maydonlar yoziladi: oyna ochiq turganda boshqa foydalanuvchi shu sotuvni tasdiqlagan
      // (yoki bekor qilgan) bo'lsa, eskisi bilan bosib ketilmaydi. Saqlansa ro'yxatda ham darhol shu ko'rinadi (pastda)
      const ozgarish:Partial<Sotuv>={Agent:editAgent,Mijoz_ID:editMijoz,Izoh:editIzoh,...sanaPatch,...balPatch};
      // Sotuvning o'zi saqlanmasa (yoki uni boshqa odam o'chirib yuborgan bo'lsa) savatga ham tegilmaydi
      if(!await belgiYoz("Sotuv","Sotuv_ID",detailSotuv.Sotuv_ID,ozgarish as Record<string,string>)){ alert("Sotuv saqlanmadi — qayta urinib ko'ring."); return; }
      // Savatning yangi qatorlari (pastda eskilari bilan birga almashtiriladi)
      const somQatorlar:Record<string,string|number>[]=[], dollarQatorlar:Record<string,string|number>[]=[];
      const snRow=sp?sp.sana:detailSotuv.Sana; const [,moRow,yRow]=snRow.split(".");
      let savatIdx=1;
      // Ombor semantikasi (handleSave bilan bir xil): Ombor_ID=manba, Ombor_2=qabul(do'konga transfer)
      const fOmbor=omborByAgent(agentlar);
      const shopSet=shopWarehouseSet(agentlar);
      const agentOmbor=fOmbor[editAgent];
      const dokonDest=dokonOmbor(mijozlar.find(mz=>mz.Mijoz_ID===editMijoz));
      for(const r of valid){
        const m=mMap[r.Mahsulot_ID];
        if(num(r.Som_Narx)>0){
          const tanSom=num(m?.Tan_som||"0");
          const tanDollar=num(m?.Tan_dollar||"0");
          const somTanNarx=tanSom!==0?tanSom:tanDollar*num(kurs);
          const foyda=num(r.Som_Narx)-somTanNarx;
          const foydaSumma=num(r.Soni)*foyda;
          somQatorlar.push({
            Savat_ID:uid(),Yil:yRow,Oy:moRow.replace(/^0/,""),Sana:snRow,
            Sotuv_ID:detailSotuv.Sotuv_ID,Agent:editAgent,Mahsulot_ID:r.Mahsulot_ID,
            Soni:r.Soni,Blok:blokSaqla(r),Som_Narx:String(Math.round(num(r.Som_Narx))),Kurs:kurs,
            Summa_som:String(somSumma(num(r.Soni),num(r.Som_Narx))),
            Som_tan_narx:String(Math.round(somTanNarx)),Foyda:String(Math.round(foyda)),Foyda_summasi_som:String(Math.round(foydaSumma)),
            Ombor_ID:manbaOmbor(agentOmbor,shopSet,m?.Ombor_ID||""),Ombor_2:dokonDest,Raqam:String(savatIdx++),Vaqt:vaqt,
            Check:(bazadagi(r)?.Check??r.Check)||"TRUE",Izoh:izohi(r),Mijoz_ID:editMijoz,
          });
        }
        if(num(r.Narx)>0){
          const tanDollar=num(m?.Tan_dollar||"0");
          const foyda=parseFloat((num(r.Narx)-tanDollar).toFixed(2));
          const foydaSumma=parseFloat((foyda*num(r.Soni)).toFixed(2));
          const narx=num(r.Narx);
          const summa=parseFloat((num(r.Soni)*narx).toFixed(4));
          const tanNarx=parseFloat(tanDollar.toFixed(2));
          dollarQatorlar.push({
            Savat_ID:uid(),Yil:yRow,Oy:moRow.replace(/^0/,""),Sana:snRow,
            Sotuv_ID:detailSotuv.Sotuv_ID,Agent:editAgent,Mahsulot_ID:r.Mahsulot_ID,
            Soni:num(r.Soni),Blok:blokSaqla(r),Narx:narx,Kurs:num(kurs),
            Summa:summa,
            Tan_narx:tanNarx,Foyda:foyda,Foyda_summasi_som:foydaSumma,
            Ombor_ID:manbaOmbor(agentOmbor,shopSet,m?.Ombor_ID||""),Ombor_2:dokonDest,Raqam:savatIdx++,Vaqt:vaqt,
            Check:(bazadagi(r)?.Check??r.Check)==="FALSE"?"FALSE":"",Izoh:izohi(r),Mijoz_ID:editMijoz,
          });
        }
      }
      const yozildi=await savatAlmashtir([
        {sheet:"Sotuv_Savat",idColumn:"Savat_ID",eski:bazada[0],yangi:somQatorlar},
        {sheet:"Sotuv_savat_dollar",idColumn:"Savat_ID",eski:bazada[1],yangi:dollarQatorlar}],urinish.current);
      afterWrite("Sotuv");
      if(!yozildi){ alert("Saqlash oxiriga yetmadi — oynani yopmasdan «Saqlash» tugmasini yana bosing."); return; }
      // Jim yangilash kelguncha qator eski mijoz/agent/sana bilan qolmasin (Tasdiqlash xabari, chek shundan oladi)
      setSotuvlar(prev=>prev.map(x=>x.Sotuv_ID===detailSotuv.Sotuv_ID?{...x,...ozgarish}:x));
      setDetailSotuv(p=>p?.Sotuv_ID===detailSotuv.Sotuv_ID?null:p);   // shu orada ochilgan boshqa sotuv oynasi yopilmasin
      // Bazadan jim yangilanadi — ro'yxat ekrandan olinmaydi, skroll joyi saqlashdan oldingidek qoladi
      loadData(800, true);
    } finally { setEditSaving(false); }
  }

  async function handleToggleCheck(savatId: string, sotuvId: string, sheet: "Sotuv_Savat"|"Sotuv_savat_dollar", newCheck: "TRUE"|"FALSE") {
    if(!savatTayyor()) return;
    const som = sheet === "Sotuv_Savat";
    const eski = ((som ? savatSomMap : savatDollarMap)[sotuvId]||[]).find(r => r.Savat_ID===savatId)?.Check || "";
    const belgiQoy = (v: string) => som
      ? setSavatSomMap(prev => ({...prev, [sotuvId]: (prev[sotuvId]||[]).map(r => r.Savat_ID===savatId ? {...r, Check: v} : r)}))
      : setSavatDollarMap(prev => ({...prev, [sotuvId]: (prev[sotuvId]||[]).map(r => r.Savat_ID===savatId ? {...r, Check: v} : r)}));
    setCheckSaving(savatId);
    // Bosilgan zahoti o'zgaradi («Berilmagan» ro'yxati keyinroq surilib, bosish boshqa mahsulotga tushmasin); saqlanmasa — qaytariladi
    belgiQoy(newCheck);
    const saqlandi = await belgiYoz(sheet, "Savat_ID", savatId, { Check:newCheck });
    afterWrite(sheet);   // boshqa sahifadan qaytilganda keshdagi eski belgi ko'rinmasin
    belgiQoy(saqlandi ? newCheck : eski);
    setCheckSaving("");
  }

  async function handleDelete() {
    if(!deleteTarget) return;
    setDeleting(true);
    const sid=deleteTarget.Sotuv_ID;
    try {
      // Savat keshdan emas, bazadan o'qiladi: shu orada qo'shilgan mahsulot egasiz qolib ketmasin. O'chmasa — sotuvning o'zi ham qoladi
      const [som,dollar]=await Promise.all([savatOqi("Sotuv_Savat","Sotuv_ID",sid),savatOqi("Sotuv_savat_dollar","Sotuv_ID",sid)]);
      if(!som||!dollar||!await savatAlmashtir([
        {sheet:"Sotuv_Savat",idColumn:"Savat_ID",eski:som,yangi:[]},
        {sheet:"Sotuv_savat_dollar",idColumn:"Savat_ID",eski:dollar,yangi:[]}])){ alert("Sotuv o'chirilmadi — internet aloqasini tekshirib, qayta urinib ko'ring."); return; }
      await fetch("/api/sheets",{method:"DELETE",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sheet:"Sotuv",idColumn:"Sotuv_ID",idValue:sid})});
      // Optimistik: o'chirilgan sotuv darhol ro'yxatdan yo'qoladi (reload kutmasdan)
      setSotuvlar(prev=>prev.filter(s=>s.Sotuv_ID!==sid));
      setSavatSomMap(prev=>{const n={...prev};delete n[sid];return n;});
      setSavatDollarMap(prev=>{const n={...prev};delete n[sid];return n;});
      afterWrite("Sotuv"); afterWrite("Sotuv_Savat"); afterWrite("Sotuv_savat_dollar");
      setDeleteTarget(null);
    } finally { setDeleting(false); }
  }

  // Mijoz_ID -> Mijoz xaritasi (O(qator×mijoz) .find o'rniga O(1) qidiruv)
  const mjMap = useMemo(()=>{const m:Record<string,Mijoz>={};mijozlar.forEach(x=>{if(x.Mijoz_ID)m[x.Mijoz_ID]=x;});return m;},[mijozlar]);

  // Sana (oy/yil) filtrisiz baza — agent/qidiruv/sotuvchi bo'yicha. "Bo'sh" tab shundan oladi.
  const filteredNoDate = useMemo(()=>sotuvlar.filter(s=>{
    if(!s.Sotuv_ID) return false;
    // Non-admin faqat o'z sotuvlarini ko'radi
    if(isSotuvchi && user?.id && s.Agent !== user.id) return false;
    // Admin: agent tanlanmaguncha sotuv ko'rsatilmaydi (agent tanlansa — o'shaniki)
    if(isAdmin && filterAgent.length===0) return false;
    const matchAgent=filterAgent.length===0||filterAgent.includes(s.Agent);
    const mj=mjMap[s.Mijoz_ID];
    // Qidiruv: mijoz, telefon, sotuv raqami, sana, izoh VA summa (so'm/$ jami) — lib/qidiruv.ts
    const matchSearch=!search||qidiruvMos(search,
      [mj?.Ism,mj?.Telefon,s.Sotuv_Raqami,s.Sana,s.Izoh],
      [(savatSomMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa_som),0),(savatDollarMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa),0)]);
    return matchAgent&&matchSearch;
  }),[sotuvlar,filterAgent,search,mjMap,savatSomMap,savatDollarMap,isSotuvchi,isAdmin,user]);

  // Sana filtri qo'llangan baza (qolgan tablar uchun)
  const filtered = useMemo(()=>filteredNoDate.filter(s=>{
    const matchOy=!filterOy||String(parseInt(s.Oy||"0"))===filterOy;
    const matchYil=!filterYil||s.Yil===filterYil;
    return matchOy&&matchYil;
  }),[filteredNoDate,filterOy,filterYil]);

  // "Bo'sh" tab — barcha davrlardagi tasdiqlanmagan (Chek bo'sh) sotuvlar (sana filtridan qat'i nazar)
  const viewFiltered = useMemo(()=>(viewTab === "bosh" ? filteredNoDate : filtered).filter(s => {
    const hasSom = (savatSomMap[s.Sotuv_ID]||[]).length > 0;
    const hasDollar = (savatDollarMap[s.Sotuv_ID]||[]).length > 0;
    if (viewTab === "som")     return hasSom;
    if (viewTab === "dollar")  return hasDollar;
    if (viewTab === "bosh")    return String(s.Chek||"").trim()==="";
    if (viewTab === "bugungi") return s.Sana === todaySana;
    if (viewTab === "berilmagan") {
      const somRows = savatSomMap[s.Sotuv_ID] || [];
      const dollarRows = savatDollarMap[s.Sotuv_ID] || [];
      return [...somRows, ...dollarRows].some(r => {
        const c = (r.Check ?? "").toString().toUpperCase();
        return c === "FALSE";
      });
    }
    return true;
  }),[viewTab,filtered,filteredNoDate,savatSomMap,savatDollarMap,todaySana]);

  const totalSom    = useMemo(()=>viewFiltered.reduce((s,sv)=>s+(savatSomMap[sv.Sotuv_ID]||[]).reduce((ss,r)=>ss+num(r.Summa_som),0),0),[viewFiltered,savatSomMap]);
  const totalDollar = useMemo(()=>viewFiltered.reduce((s,sv)=>s+(savatDollarMap[sv.Sotuv_ID]||[]).reduce((ss,r)=>ss+num(r.Summa),0),0),[viewFiltered,savatDollarMap]);

  // Tab badge sonlari — bitta o'tishda (har render 6× .filter o'rniga)
  const tabCounts = useMemo(()=>{
    let som=0,dollar=0,bugungi=0,berilmagan=0;
    for(const s of filtered){
      const sm=savatSomMap[s.Sotuv_ID]||[]; const dm=savatDollarMap[s.Sotuv_ID]||[];
      if(sm.length>0) som++;
      if(dm.length>0) dollar++;
      if(s.Sana===todaySana) bugungi++;
      if([...sm,...dm].some(r=>(r.Check??"").toString().toUpperCase()==="FALSE")) berilmagan++;
    }
    let bosh=0; for(const s of filteredNoDate) if(String(s.Chek||"").trim()==="") bosh++;
    return {all:filtered.length, som, dollar, bosh, bugungi, berilmagan};
  },[filtered,filteredNoDate,savatSomMap,savatDollarMap,todaySana]);

  // Filtr/tab/qidiruv o'zgarsa — ko'rsatishni boshiga qaytar
  useEffect(()=>{ setShown(60); },[viewTab,filterOy,filterYil,filterAgent,search]);
  // Pastga yetganda yana 60 ta yuklash (infinite scroll)
  useEffect(()=>{
    const el=moreRef.current; if(!el) return;
    const io=new IntersectionObserver(es=>{ if(es[0].isIntersecting) setShown(n=>n+60); });
    io.observe(el); return ()=>io.disconnect();
  },[viewTab,viewFiltered.length]);

  const years = useMemo(()=>{
    const y=[...new Set(sotuvlar.map(s=>s.Yil).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
    if(!y.includes(String(now.getFullYear()))) y.unshift(String(now.getFullYear()));
    return y;
  },[sotuvlar]);

  const aItems        = useMemo(()=>agentlar.map(a=>({id:a.Foydalanuvchi_ID,label:a.Nomi})),[agentlar]);
  // Yangi sotuv: agent tanlanganda faqat o'sha agentga tegishli mijozlar
  // Mijoz.Agent maydoni Foydalanuvchi_ID saqlanadi
  const mJItems = useMemo(()=>{
    const list = addAgent
      ? mijozlar.filter(m => (m.Agent||"").trim() === addAgent.trim())
      : mijozlar;
    return list.map(m=>({id:m.Mijoz_ID,label:m.Ism+(m.Telefon?` (${m.Telefon})`:"")}));
  },[mijozlar, addAgent]);
  // Tahrirlash draweri uchun — editAgent bo'yicha filtr
  const mJItemsEdit = useMemo(()=>{
    const list = editAgent
      ? mijozlar.filter(m => (m.Agent||"").trim() === editAgent.trim())
      : mijozlar;
    return list.map(m=>({id:m.Mijoz_ID,label:m.Ism+(m.Telefon?` (${m.Telefon})`:"")}));
  },[mijozlar, editAgent]);
  const mhSomItems    = useMemo(()=>mahsulotlar.filter(m=>num(m.Sotuv_som)>0).map(m=>({id:m.Mahsulot_ID,label:m.Nomi})),[mahsulotlar]);
  const mhDollarItems = useMemo(()=>mahsulotlar.filter(m=>num(m.Sotuv_dollar)>0).map(m=>({id:m.Mahsulot_ID,label:m.Nomi})),[mahsulotlar]);

  const allUndeliveredSom = useMemo(()=>
    viewTab==="berilmagan" ? viewFiltered.flatMap(s=>(savatSomMap[s.Sotuv_ID]||[]).filter(r=>(r.Check??"").toString().toUpperCase()==="FALSE")) : [],
    [viewTab, viewFiltered, savatSomMap]);
  const allUndeliveredDollar = useMemo(()=>
    viewTab==="berilmagan" ? viewFiltered.flatMap(s=>(savatDollarMap[s.Sotuv_ID]||[]).filter(r=>(r.Check??"").toString().toUpperCase()==="FALSE")) : [],
    [viewTab, viewFiltered, savatDollarMap]);
  // "Berilmagan" jadvallari: blok bilan kiritilgan qator bo'lsa SONI ustuni kengroq — son ostida "1 blok + 3 dona"
  // (blokli qator bo'lmasa jadval avvalgidek 70px)
  const berSomSoniW    = allUndeliveredSom.some(r=>blokMatn(r.Soni,r.Blok,mMap[r.Mahsulot_ID]))?"100px":"70px";
  const berDollarSoniW = allUndeliveredDollar.some(r=>blokMatn(r.Soni,r.Blok,mMap[r.Mahsulot_ID]))?"100px":"70px";

  const jamiSom   = useMemo(()=>savat.reduce((s,r)=>s+somSumma(num(r.Soni),num(r.Som_Narx)),0),[savat]);
  const jamiDollar= useMemo(()=>savat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx),0),[savat]);
  const editJamiSom   = useMemo(()=>editSavat.reduce((s,r)=>s+somSumma(num(r.Soni),num(r.Som_Narx)),0),[editSavat]);
  const editJamiDollar= useMemo(()=>editSavat.reduce((s,r)=>s+num(r.Soni)*num(r.Narx),0),[editSavat]);

  // Tanlangan mijozning eski qarzi (boshlang'ich + jami sotuv - jami to'lov)
  const addMijozEski = useMemo(()=>{
    if(!addMijoz) return null;
    const mj=mjMap[addMijoz];
    let som=num(mj?.Boshlangich_Balans_som), dollar=num(mj?.Boshlangich_Balans_dollar);
    sotuvlar.filter(s=>s.Mijoz_ID===addMijoz && qarzTrue(s)).forEach(s=>{
      (savatSomMap[s.Sotuv_ID]||[]).forEach(r=>{ som+=num(r.Summa_som); });
      (savatDollarMap[s.Sotuv_ID]||[]).forEach(r=>{ dollar+=num(r.Summa); });
    });
    // Barcha to'lovlar (Mijoz_ID bo'yicha — umumiy/Sotuv_ID'siz to'lovlar ham) ayriladi
    const tl=stolovByMijoz[addMijoz]; if(tl){ som-=tl.som; dollar-=tl.dollar; }
    return { som, dollar };
  },[addMijoz, mijozlar, sotuvlar, savatSomMap, savatDollarMap, stolovByMijoz]);

  const modalOverlay:React.CSSProperties={position:"fixed",inset:0,zIndex:50,background:"rgba(15,42,76,.42)",backdropFilter:"blur(4px)",display:"flex",alignItems:isMobile?"flex-end":"center",justifyContent:"center",padding:isMobile?0:20};
  const modalBox:React.CSSProperties={background:"var(--white)",width:"100%",maxWidth:isMobile?"100%":900,borderRadius:isMobile?"20px 20px 0 0":16,display:"flex",flexDirection:"column",maxHeight:isMobile?"92dvh":"90vh"};
  // Sotuv add formi — mobil va desktop'da to'liq ekran (tashqariga bosilsa yopilmaydi)
  const addOverlay:React.CSSProperties={position:"fixed",inset:0,zIndex:50,background:"var(--white)",display:"flex",alignItems:"stretch",justifyContent:"center",padding:0};
  const addModalBox:React.CSSProperties={background:"var(--white)",width:"100vw",maxWidth:"none",height:"100dvh",borderRadius:0,display:"flex",flexDirection:"column",overflow:"hidden"};

  return (
    <>
      <header className="header">
        <div className="header__inner">
          <div style={{display:"flex",flexDirection:"column",gap:2}}>
            <h1 className="header__title" style={{paddingLeft:4}}>Sotuvlar</h1>
            <span style={{fontSize:11,color:"var(--text-3)",paddingLeft:4}}>Barcha sotuvlar ro&apos;yxati</span>
          </div>
          <div className="header__spacer"/>
        </div>
      </header>

      {isMobile && <FabAdd onClick={openAdd} />}

      <div className="page-content">
        {loading&&<div className="spinner--page"/>}
        {error&&<div className="error-box"><p>{error}</p></div>}

        {!loading&&!error&&(
          <>
            {/* Stats */}
            <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":(isAdmin?"repeat(3,1fr)":"repeat(2,1fr)"),gap:isMobile?10:14,marginBottom:isMobile?16:24}}>
              <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)",padding:isMobile?"14px 16px":"20px 24px"}}>
                <p style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em",marginBottom:8}}>JAMI SOTUV</p>
                <p style={{fontSize:isMobile?20:26,fontWeight:800,lineHeight:1}}>{viewFiltered.length}</p>
              </div>
              <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)",padding:isMobile?"14px 16px":"20px 24px"}}>
                <p style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em",marginBottom:8}}>JAMI SO&apos;M</p>
                <p style={{fontSize:isMobile?15:20,fontWeight:800,lineHeight:1,color:"#16a34a"}}>{totalSom?totalSom.toLocaleString("ru-RU"):"0"}</p>
              </div>
              {isAdmin && (
              <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)",padding:isMobile?"14px 16px":"20px 24px"}}>
                <p style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".06em",marginBottom:8}}>JAMI DOLLAR</p>
                <p style={{fontSize:isMobile?15:20,fontWeight:800,lineHeight:1,color:"#2563eb"}}>{totalDollar?fmtUsd(totalDollar):"$0.00"}</p>
              </div>
              )}
            </div>

            {/* View tabs */}
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:16}}>
              {([
                {key:"all",    label:"Barchasi",       count: tabCounts.all},
                {key:"som",    label:"So'm",           count: tabCounts.som},
                {key:"dollar", label:"Dollar ($)",     count: tabCounts.dollar},
                {key:"bosh",   label:"Bo'sh",          count: tabCounts.bosh},
                {key:"bugungi",    label:"Bugungi",    count: tabCounts.bugungi},
                {key:"berilmagan", label:"Berilmagan", count: tabCounts.berilmagan},
              ] as const).filter(tab=>isAdmin||tab.key!=="dollar").map(tab=>{
                const active = viewTab === tab.key;
                return (
                  <button key={tab.key} onClick={()=>setViewTab(tab.key)}
                    style={{padding:"7px 16px",borderRadius:20,border:`1.5px solid ${active?"var(--primary)":"var(--border)"}`,
                      background:active?"var(--primary)":"var(--white)",
                      color:active?"#fff":"var(--text-2)",
                      fontSize:13,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
                    {tab.label}
                    <span style={{fontSize:11,fontWeight:700,padding:"1px 7px",borderRadius:10,
                      background:active?"rgba(255,255,255,.25)":"var(--bg)"}}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",boxShadow:"var(--shadow-sm)"}}>
              {/* Toolbar */}
              {isMobile?(
                <div style={{padding:"12px 14px",borderBottom:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:10}}>
                  <div className="search">
                    <span className="search__icon"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg></span>
                    <input className="search__input" placeholder="Mijoz, summa, sana, izoh..." value={search} onChange={e=>setSearch(e.target.value)}/>
                    {search&&<button className="search__clear" onClick={()=>setSearch("")}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button>}
                  </div>
                  {isAdmin && <MultiSelect items={aItems} value={filterAgent} onChange={setFilterAgent} placeholder="Agent..." fullWidth/>}
                  <div style={{display:"flex",gap:8}}>
                    <select value={filterOy} onChange={e=>setFilterOy(e.target.value)} style={{flex:1,padding:"8px 10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha oylar</option>
                      {OY_NOMLARI.map((n,i)=><option key={i+1} value={String(i+1)}>{n}</option>)}
                    </select>
                    <select value={filterYil} onChange={e=>setFilterYil(e.target.value)} style={{flex:1,padding:"8px 10px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha yillar</option>
                      {years.map(y=><option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <div style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>Jami: {viewFiltered.length} ta sotuv</div>
                </div>
              ):(
                <div style={{position:"sticky",top:56,zIndex:10,background:"var(--white)",borderRadius:"var(--radius-xl) var(--radius-xl) 0 0"}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,padding:"14px 20px",borderBottom:"1px solid var(--border)",flexWrap:"wrap"}}>
                    <div style={{display:"flex",alignItems:"center",padding:"0 14px",height:36,background:"var(--bg)",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:700,color:"var(--text)",whiteSpace:"nowrap"}}>
                      Jami: {viewFiltered.length} ta
                    </div>
                    <select value={filterYil} onChange={e=>setFilterYil(e.target.value)} style={{width:"auto",padding:"8px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha yillar</option>
                      {years.map(y=><option key={y} value={y}>{y}</option>)}
                    </select>
                    <select value={filterOy} onChange={e=>setFilterOy(e.target.value)} style={{width:"auto",padding:"8px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:13,fontWeight:600,background:"var(--white)",cursor:"pointer",outline:"none"}}>
                      <option value="">Barcha oylar</option>
                      {OY_NOMLARI.map((n,i)=><option key={i+1} value={String(i+1)}>{n}</option>)}
                    </select>
                    <div className="search" style={{maxWidth:220}}>
                      <span className="search__icon"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg></span>
                      <input className="search__input" placeholder="Mijoz, summa, sana, izoh..." value={search} onChange={e=>setSearch(e.target.value)}/>
                      {search&&<button className="search__clear" onClick={()=>setSearch("")}><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button>}
                    </div>
                    {isAdmin && <MultiSelect items={aItems} value={filterAgent} onChange={setFilterAgent} placeholder="Agent..."/>}
                    <span style={{flex:1}}/>
                    <button className="btn btn--primary" onClick={openAdd}>
                      <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/></svg>
                      Yangi sotuv
                    </button>
                  </div>
                  {/* Table header */}
                  {viewTab!=="berilmagan"&&(
                  <div style={{display:"grid",gridTemplateColumns:"96px minmax(110px,1.1fr) minmax(120px,1.4fr) minmax(80px,.8fr) minmax(120px,1fr) minmax(50px,.5fr) 96px",padding:"8px 16px",background:"var(--bg)",borderBottom:"1px solid var(--border)"}}>
                    {["#","SANA/RAQAM","MIJOZ","AGENT","QARZ","IZOH",""].map(h=>(
                      <span key={h} style={{fontSize:10,fontWeight:700,color:"var(--text)",letterSpacing:".05em"}}>{h}</span>
                    ))}
                  </div>
                  )}
                </div>
              )}

              {viewFiltered.length===0&&<div style={{padding:"48px 20px",textAlign:"center",color:"var(--text-3)",fontSize:13}}>Sotuv topilmadi</div>}

              {/* Mobile cards */}
              {isMobile?(
                <div style={{display:"flex",flexDirection:"column"}}>
                  {viewFiltered.slice(0,shown).map((s,idx)=>{
                    const mjNomi=(mjMap[s.Mijoz_ID]?.Ism||"—");
                    const agNomi=aMap[s.Agent]||"—";
                    const jS=(savatSomMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa_som),0);
                    const jD=(savatDollarMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa),0);
                    const stRows = stolovMap[s.Sotuv_ID] || [];
                    const paidSom = stRows.reduce((t,r) => t + num(r.Summa), 0);
                    const paidDollar = stRows.reduce((t,r) => t + num(r.Summa_dollar), 0);
                    const qarzSom = jS - paidSom;
                    const qarzDollar = jD - paidDollar;
                    return (
                      <div key={s.Sotuv_ID||idx} onClick={()=>router.push(`/sotuv/${s.Sotuv_ID}`)}
                        style={{padding:"14px",borderBottom:idx<viewFiltered.length-1?"1px solid var(--border)":"none",cursor:"pointer"}}>
                        <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:8}}>
                          <div>
                            <p style={{fontSize:14,fontWeight:800,color:"var(--primary)"}}>{mjNomi}</p>
                            <p style={{fontSize:12,color:"var(--text-3)",marginTop:2}}>{s.Sana||"—"} {s.Vaqt?`· ${s.Vaqt}`:""} · #{s.Sotuv_Raqami||"—"}</p>
                            <p style={{fontSize:12,color:"var(--text-2)",marginTop:1}}>Agent: {agNomi}</p>
                          </div>
                          <div style={{display:"flex",gap:6,flexShrink:0,marginLeft:8}}>
                            <button disabled={tasdiqSaving===s.Sotuv_ID} onClick={e=>{e.stopPropagation();toggleTasdiq(s);}}
                              title={isTasdiq(s)?"Tasdiqlandi (bosib bekor qilish)":"Tasdiqlash (qarzga qo'shish)"}
                              style={{display:"flex",alignItems:"center",gap:5,padding:"7px 11px",borderRadius:10,border:`1.5px solid ${isTasdiq(s)?"#16a34a":"#f59e0b"}`,background:isTasdiq(s)?"#16a34a":"#fffbeb",cursor:"pointer",color:isTasdiq(s)?"#fff":"#b45309",fontSize:12,fontWeight:700,whiteSpace:"nowrap",opacity:tasdiqSaving===s.Sotuv_ID?.6:1}}>
                              {isTasdiq(s)&&<svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7"/></svg>}
                              {isTasdiq(s)?"Tasdiqlandi":"Tasdiqlash"}
                            </button>
                            <button onClick={e=>{e.stopPropagation();openEdit(s);}}
                              style={{width:34,height:34,borderRadius:10,border:"1px solid #dbeafe",background:"#eff6ff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#2563eb"}}>
                              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                            </button>
                            <button onClick={e=>{e.stopPropagation();setDeleteTarget(s);}}
                              style={{width:34,height:34,borderRadius:10,border:"1px solid #fee2e2",background:"#fff1f2",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#ef4444"}}>
                              <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                            </button>
                          </div>
                        </div>
                        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                          {jS!==0&&<span style={{fontSize:13,fontWeight:800,color:jS<0?"#ec4899":"#16a34a"}}>{jS.toLocaleString("ru-RU")} so&apos;m</span>}
                          {jD!==0&&<span style={{fontSize:13,fontWeight:800,color:jD<0?"#ec4899":"#2563eb"}}>{fmtUsd(jD)}</span>}
                          {!jS&&!jD&&<span style={{fontSize:12,color:"var(--text-3)"}}>{balansReady?"Savat bo’sh":"Yuklanmoqda…"}</span>}
                        </div>
                        {(paidSom>0||paidDollar>0)&&(
                          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:4}}>
                            <span style={{fontSize:11,color:"var(--text-3)",fontWeight:600}}>To&apos;landi:</span>
                            {paidSom>0&&<span style={{fontSize:11,fontWeight:700,color:"var(--text-2)"}}>{paidSom.toLocaleString("ru-RU")} so&apos;m</span>}
                            {paidDollar>0&&<span style={{fontSize:11,fontWeight:700,color:"#2563eb"}}>{fmtUsd(paidDollar)}</span>}
                          </div>
                        )}
                        {(jS>0||jD>0)&&(
                          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:2}}>
                            {jS>0&&<span style={{fontSize:11,fontWeight:700,color:qarzSom>0?"#ef4444":qarzSom<0?"#2563eb":"#16a34a"}}>{qarzSom>0?"Qarz: "+qarzSom.toLocaleString("ru-RU")+" so'm":qarzSom<0?"Ortiq: "+Math.abs(qarzSom).toLocaleString("ru-RU")+" so'm":"To'liq so'm"}</span>}
                            {jD>0&&<span style={{fontSize:11,fontWeight:700,color:qarzDollar>0?"#ef4444":qarzDollar<0?"#2563eb":"#16a34a"}}>{qarzDollar>0?"Qarz: "+fmtUsd(qarzDollar):qarzDollar<0?"Ortiq: "+fmtUsd(Math.abs(qarzDollar)):"To'liq $"}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ):(
                /* Desktop rows */
                viewTab==="berilmagan" ? (
                  <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:16}}>
                    {allUndeliveredSom.length>0&&(
                      <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",border:"1px solid var(--border)",overflow:"hidden"}}>
                        <div style={{padding:"14px 20px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",gap:10}}>
                          <span style={{fontSize:14,fontWeight:800}}>So&apos;m mahsulotlar</span>
                          <span style={{fontSize:11,fontWeight:700,color:"var(--text-3)",background:"var(--bg)",padding:"2px 8px",borderRadius:10}}>{allUndeliveredSom.length} ta</span>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:`40px 1.5fr 1fr ${berSomSoniW} 130px 130px 160px`,padding:"8px 16px",background:"var(--bg)",borderBottom:"1px solid var(--border)"}}>
                          {["#","MAHSULOT","MIJOZ","SONI","NARX","JAMI","YETKAZIB BERILDIMI?"].map(h=>(
                            <span key={h} style={{fontSize:10,fontWeight:700,color:"var(--text)",letterSpacing:".05em"}}>{h}</span>
                          ))}
                        </div>
                        {allUndeliveredSom.map((r,idx)=>{
                          const mNomi=mMap[r.Mahsulot_ID]?.Nomi||r.Mahsulot_ID;
                          const sv=sotuvlar.find(sv=>sv.Sotuv_ID===r.Sotuv_ID);
                          const mjNomi=(mjMap[sv?.Mijoz_ID||""]?.Ism||"—");
                          const isChecked=(r.Check??"").toString().toUpperCase()==="TRUE";
                          const isSav=checkSaving===r.Savat_ID;
                          const bm=blokMatn(r.Soni,r.Blok,mMap[r.Mahsulot_ID]);
                          return (
                            <div key={r.Savat_ID} style={{display:"grid",gridTemplateColumns:`40px 1.5fr 1fr ${berSomSoniW} 130px 130px 160px`,padding:"10px 16px",alignItems:"center",borderBottom:idx<allUndeliveredSom.length-1?"1px solid var(--border)":"none"}}>
                              <span style={{fontSize:12,color:"var(--text-3)"}}>{idx+1}</span>
                              <span style={{fontSize:13,fontWeight:700}}>{mNomi}</span>
                              <span style={{fontSize:12,color:"var(--text-2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{mjNomi}</span>
                              <div style={{minWidth:0}}>
                                <span style={{fontSize:13,fontWeight:600}}>{fmtSon(num(r.Soni))}</span>
                                {bm&&<p title={bm} style={{fontSize:10.5,fontWeight:600,color:"var(--text-3)",marginTop:1,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{bm}</p>}
                              </div>
                              <span style={{fontSize:13,fontWeight:600}}>{num(r.Som_Narx).toLocaleString("ru-RU")} so&apos;m</span>
                              <span style={{fontSize:13,fontWeight:700,color:"#16a34a"}}>{num(r.Summa_som).toLocaleString("ru-RU")} so&apos;m</span>
                              <div style={{display:"flex",gap:4}}>
                                <button disabled={isSav} onClick={()=>handleToggleCheck(r.Savat_ID,r.Sotuv_ID,"Sotuv_Savat","TRUE")}
                                  style={{padding:"4px 14px",borderRadius:20,border:"none",cursor:isSav?"default":"pointer",fontWeight:700,fontSize:12,background:isChecked?"#16a34a":"#f3f4f6",color:isChecked?"#fff":"var(--text-3)",opacity:isSav?.7:1}}>Ha</button>
                                <button disabled={isSav} onClick={()=>handleToggleCheck(r.Savat_ID,r.Sotuv_ID,"Sotuv_Savat","FALSE")}
                                  style={{padding:"4px 14px",borderRadius:20,border:"none",cursor:isSav?"default":"pointer",fontWeight:700,fontSize:12,background:!isChecked?"#ef4444":"#f3f4f6",color:!isChecked?"#fff":"var(--text-3)",opacity:isSav?.7:1}}>Yo&apos;q</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {allUndeliveredDollar.length>0&&(
                      <div style={{background:"var(--white)",borderRadius:"var(--radius-xl)",border:"1px solid var(--border)",overflow:"hidden"}}>
                        <div style={{padding:"14px 20px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",gap:10}}>
                          <span style={{fontSize:14,fontWeight:800}}>Dollar mahsulotlar</span>
                          <span style={{fontSize:11,fontWeight:700,color:"var(--text-3)",background:"var(--bg)",padding:"2px 8px",borderRadius:10}}>{allUndeliveredDollar.length} ta</span>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:`40px 1.5fr 1fr ${berDollarSoniW} 120px 120px 160px`,padding:"8px 16px",background:"var(--bg)",borderBottom:"1px solid var(--border)"}}>
                          {["#","MAHSULOT","MIJOZ","SONI","NARX ($)","JAMI ($)","YETKAZIB BERILDIMI?"].map(h=>(
                            <span key={h} style={{fontSize:10,fontWeight:700,color:"var(--text)",letterSpacing:".05em"}}>{h}</span>
                          ))}
                        </div>
                        {allUndeliveredDollar.map((r,idx)=>{
                          const mNomi=mMap[r.Mahsulot_ID]?.Nomi||r.Mahsulot_ID;
                          const sv=sotuvlar.find(sv=>sv.Sotuv_ID===r.Sotuv_ID);
                          const mjNomi=(mjMap[sv?.Mijoz_ID||""]?.Ism||"—");
                          const isChecked=(r.Check??"").toString().toUpperCase()==="TRUE";
                          const isSav=checkSaving===r.Savat_ID;
                          const bm=blokMatn(r.Soni,r.Blok,mMap[r.Mahsulot_ID]);
                          return (
                            <div key={r.Savat_ID} style={{display:"grid",gridTemplateColumns:`40px 1.5fr 1fr ${berDollarSoniW} 120px 120px 160px`,padding:"10px 16px",alignItems:"center",borderBottom:idx<allUndeliveredDollar.length-1?"1px solid var(--border)":"none"}}>
                              <span style={{fontSize:12,color:"var(--text-3)"}}>{idx+1}</span>
                              <span style={{fontSize:13,fontWeight:700}}>{mNomi}</span>
                              <span style={{fontSize:12,color:"var(--text-2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{mjNomi}</span>
                              <div style={{minWidth:0}}>
                                <span style={{fontSize:13,fontWeight:600}}>{fmtSon(num(r.Soni))}</span>
                                {bm&&<p title={bm} style={{fontSize:10.5,fontWeight:600,color:"var(--text-3)",marginTop:1,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{bm}</p>}
                              </div>
                              <span style={{fontSize:13,fontWeight:600,color:"#2563eb"}}>{fmtUsd(num(r.Narx))}</span>
                              <span style={{fontSize:13,fontWeight:700,color:"#2563eb"}}>{fmtUsd(num(r.Summa))}</span>
                              <div style={{display:"flex",gap:4}}>
                                <button disabled={isSav} onClick={()=>handleToggleCheck(r.Savat_ID,r.Sotuv_ID,"Sotuv_savat_dollar","TRUE")}
                                  style={{padding:"4px 14px",borderRadius:20,border:"none",cursor:isSav?"default":"pointer",fontWeight:700,fontSize:12,background:isChecked?"#16a34a":"#f3f4f6",color:isChecked?"#fff":"var(--text-3)",opacity:isSav?.7:1}}>Ha</button>
                                <button disabled={isSav} onClick={()=>handleToggleCheck(r.Savat_ID,r.Sotuv_ID,"Sotuv_savat_dollar","FALSE")}
                                  style={{padding:"4px 14px",borderRadius:20,border:"none",cursor:isSav?"default":"pointer",fontWeight:700,fontSize:12,background:!isChecked?"#ef4444":"#f3f4f6",color:!isChecked?"#fff":"var(--text-3)",opacity:isSav?.7:1}}>Yo&apos;q</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {allUndeliveredSom.length===0&&allUndeliveredDollar.length===0&&(
                      <div style={{padding:"48px 20px",textAlign:"center",color:"var(--text-3)",fontSize:13}}>Yetkazilmagan mahsulot topilmadi</div>
                    )}
                  </div>
                ) : (
                  <>
                    {viewFiltered.slice(0,shown).map((s,idx)=>{
                      const mjNomi=(mjMap[s.Mijoz_ID]?.Ism||"—");
                      const agNomi=aMap[s.Agent]||"—";
                      const jS=(savatSomMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa_som),0);
                      const jD=(savatDollarMap[s.Sotuv_ID]||[]).reduce((t,r)=>t+num(r.Summa),0);
                      const stRows = stolovMap[s.Sotuv_ID] || [];
                      const paidSom = stRows.reduce((t,r) => t + num(r.Som), 0);
                      const paidDollar = stRows.reduce((t,r) => t + num(r.Dollar), 0);
                      const qarzSom = jS - paidSom;
                      const qarzDollar = jD - paidDollar;
                      return (
                        <div key={s.Sotuv_ID||idx} onClick={()=>router.push(`/sotuv/${s.Sotuv_ID}`)}
                          style={{display:"grid",gridTemplateColumns:"96px minmax(110px,1.1fr) minmax(120px,1.4fr) minmax(80px,.8fr) minmax(120px,1fr) minmax(50px,.5fr) 96px",
                            padding:"10px 16px",alignItems:"center",borderBottom:idx<viewFiltered.length-1?"1px solid var(--border)":"none",
                            cursor:"pointer",background:"transparent",transition:"background .1s"}}
                          onMouseEnter={e=>(e.currentTarget.style.background="var(--bg)")}
                          onMouseLeave={e=>(e.currentTarget.style.background="transparent")}>
                          <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3}} onClick={e=>e.stopPropagation()}>
                            <span style={{fontSize:13,color:"var(--text-3)"}}>{idx+1}</span>
                            <button disabled={tasdiqSaving===s.Sotuv_ID} onClick={e=>{e.stopPropagation();toggleTasdiq(s);}} title={isTasdiq(s)?"Tasdiqlandi (bosib bekor qilish)":"Tasdiqlash (qarzga qo'shish)"}
                              style={{display:"flex",alignItems:"center",gap:3,padding:"3px 8px",borderRadius:20,border:`1.5px solid ${isTasdiq(s)?"#16a34a":"#f59e0b"}`,background:isTasdiq(s)?"#16a34a":"#fffbeb",cursor:"pointer",color:isTasdiq(s)?"#fff":"#b45309",fontSize:10,fontWeight:700,whiteSpace:"nowrap",lineHeight:1.4,opacity:tasdiqSaving===s.Sotuv_ID?.6:1}}>
                              {isTasdiq(s)
                                ?<><svg width="9" height="9" fill="none" stroke="#fff" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3.5} d="M5 13l4 4L19 7"/></svg>Tasdiqlandi</>
                                :"Tasdiqlash"}
                            </button>
                          </div>
                          <div>
                            <p style={{fontSize:13,fontWeight:700}}>{s.Sana||"—"}</p>
                            <p style={{fontSize:11,color:"var(--text-3)",marginTop:1}}>#{s.Sotuv_Raqami||"—"}{s.Vaqt?` · ${s.Vaqt}`:""}</p>
                          </div>
                          <div>
                            <p style={{fontSize:13,fontWeight:800,color:"var(--primary)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{mjNomi}</p>
                          </div>
                          <span style={{fontSize:12,fontWeight:600,color:"var(--text-2)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{agNomi}</span>
                          <div>
                            {jS>0&&<p style={{fontSize:12,fontWeight:700,color:qarzSom>0?"#ef4444":qarzSom<0?"#2563eb":"#16a34a"}}>{qarzSom>0?"Qarz: "+qarzSom.toLocaleString("ru-RU")+" so'm":qarzSom<0?"Ortiq: "+Math.abs(qarzSom).toLocaleString("ru-RU")+" so'm":"To'liq so'm"}</p>}
                            {jD>0&&<p style={{fontSize:12,fontWeight:700,color:qarzDollar>0?"#ef4444":qarzDollar<0?"#2563eb":"#16a34a",marginTop:jS>0?2:0}}>{qarzDollar>0?"Qarz: "+fmtUsd(qarzDollar):qarzDollar<0?"Ortiq: "+fmtUsd(Math.abs(qarzDollar)):"To'liq $"}</p>}
                            {!jS&&!jD&&<span style={{fontSize:12,color:"var(--text-3)"}}>{balansReady?"—":"…"}</span>}
                          </div>
                          <span style={{fontSize:12,color:"var(--text-2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.Izoh||"—"}</span>
                          <div style={{display:"flex",gap:4}} onClick={e=>e.stopPropagation()}>
                            <button onClick={()=>{
                              if(!savatTayyor()) return;
                              const mj=mjMap[s.Mijoz_ID];
                              const ag=aMap[s.Agent]||"";
                              const isDollar=(v:string)=>String(v||"").toLowerCase().includes("dollar")||v.trim()==="$";
                              const curPay=stolovMap[s.Sotuv_ID]||[];
                              const tolovSom=curPay.reduce((t,r)=>t+(!isDollar(r.Valyuta)?num(r.Summa):0),0);
                              const tolovDollar=curPay.reduce((t,r)=>t+(isDollar(r.Valyuta)?num(r.Summa_dollar):0),0);
                              // Eski qarz = JONLI: boshlang'ich + tasdiqlangan sotuvlar (shu sotuvdan tashqari) − barcha to'lov (shu sotuvnikidan tashqari)
                              let eskiSom=num(mj?.Boshlangich_Balans_som), eskiDollar=num(mj?.Boshlangich_Balans_dollar);
                              sotuvlar.forEach(x=>{ if(x.Mijoz_ID===s.Mijoz_ID && String(x.Chek||"").trim()!=="" && x.Sotuv_ID!==s.Sotuv_ID){
                                (savatSomMap[x.Sotuv_ID]||[]).forEach(r=>{eskiSom+=num(r.Summa_som);});
                                (savatDollarMap[x.Sotuv_ID]||[]).forEach(r=>{eskiDollar+=num(r.Summa);});
                              }});
                              const allTl=stolovByMijoz[s.Mijoz_ID]||{som:0,dollar:0};
                              eskiSom-=(allTl.som-tolovSom); eskiDollar-=(allTl.dollar-tolovDollar);
                              sessionStorage.setItem(`chek_${s.Sotuv_ID}`,JSON.stringify({savatSom:savatSomMap[s.Sotuv_ID]||[],savatDollar:savatDollarMap[s.Sotuv_ID]||[],mMap}));
                              const params=new URLSearchParams({sana:s.Sana||"",agent:ag,mijozIsm:mj?.Ism||"",mijozTel:mj?.Telefon||"",totalSom:String(eskiSom),totalDollar:String(eskiDollar),tolovSom:String(tolovSom),tolovDollar:String(tolovDollar)});
                              router.push(`/sotuv/${s.Sotuv_ID}/chek?${params}`);
                            }}
                              style={{width:30,height:30,borderRadius:8,border:"none",background:"#f5f3ff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#7c3aed"}}
                              title="Chekni ochish"
                              onMouseEnter={e=>(e.currentTarget.style.background="#ddd6fe")}
                              onMouseLeave={e=>(e.currentTarget.style.background="#f5f3ff")}>
                              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                            </button>
                            <button onClick={()=>openEdit(s)}
                              style={{width:30,height:30,borderRadius:8,border:"none",background:"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#2563eb"}}
                              onMouseEnter={e=>(e.currentTarget.style.background="#dbeafe")}
                              onMouseLeave={e=>(e.currentTarget.style.background="transparent")}>
                              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                            </button>
                            <button onClick={()=>setDeleteTarget(s)}
                              style={{width:30,height:30,borderRadius:8,border:"none",background:"transparent",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",color:"#ef4444"}}
                              onMouseEnter={e=>(e.currentTarget.style.background="#fee2e2")}
                              onMouseLeave={e=>(e.currentTarget.style.background="transparent")}>
                              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )
              )}
              {viewTab!=="berilmagan" && shown<viewFiltered.length && (
                <div ref={moreRef} style={{padding:"14px",textAlign:"center",color:"var(--text-3)",fontSize:12,fontWeight:600}}>
                  Yuklanmoqda… ({shown}/{viewFiltered.length})
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Add Modal ── */}
      {addOpen&&(
        <div style={addOverlay}>
          <div style={addModalBox}>
            <div style={{display:"flex",alignItems:"center",gap:16,padding:isMobile?"calc(14px + env(safe-area-inset-top)) 16px 14px":"16px 20px",borderBottom:"1px solid var(--border)"}}>
              <div style={{width:40,height:40,borderRadius:12,background:"#f0fdf4",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <svg width="18" height="18" fill="none" stroke="#16a34a" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
              </div>
              <div style={{flexShrink:0}}>
                <h2 style={{fontSize:16,fontWeight:800,marginBottom:2}}>Yangi sotuv</h2>
                <input type="date" value={addSana} onChange={e=>setAddSana(e.target.value)} title="Sotuv sanasi"
                  style={{fontSize:12,fontWeight:600,padding:"4px 6px",border:"1px solid var(--border)",borderRadius:"var(--radius)",background:"var(--white)",color:"var(--text)",cursor:"pointer",outline:"none"}}/>
              </div>
              {isMobile && (
                <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
                  <label style={{fontSize:11,fontWeight:600,color:"var(--text-2)"}}>Kurs:</label>
                  <input value={addKurs} onChange={e=>setAddKurs(e.target.value)} placeholder="12800" inputMode="numeric"
                    style={{width:74,padding:"7px 8px",border:`1px solid ${num(addKurs)>0&&num(addKurs)<11000?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>
                </div>
              )}
              {!isMobile && (
                <div style={{width:240,flexShrink:1,minWidth:0}}>
                  <SearchSelect items={mJItems} value={addMijoz} onChange={setAddMijoz} placeholder="Mijoz" borderColor={!addMijoz?"#ef4444":undefined} onAddNew={openNewMijoz} addLabel="Yangi mijoz qo'shish"/>
                  {addMijoz && addMijozEski && (
                    <div style={{display:"flex",gap:8,alignItems:"center",marginTop:4,flexWrap:"wrap"}}>
                      <span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em"}}>QOLDIQ:</span>
                      {(addMijozEski.som!==0||addMijozEski.dollar===0)&&<span style={{fontSize:12,fontWeight:800,color:addMijozEski.som>0?"#ef4444":addMijozEski.som<0?"#2563eb":"#16a34a"}}>{addMijozEski.som.toLocaleString("ru-RU")} so&apos;m</span>}
                      {addMijozEski.dollar!==0&&<span style={{fontSize:12,fontWeight:800,color:addMijozEski.dollar>0?"#ef4444":"#2563eb"}}>{fmtUsd(addMijozEski.dollar)}</span>}
                    </div>
                  )}
                </div>
              )}
              {!isMobile && isAdmin && (
                <div style={{width:200,flexShrink:1,minWidth:0}}>
                  <SearchSelect items={aItems} value={addAgent} onChange={v=>{setAddAgent(v);setAddMijoz("");}} placeholder="Agent" borderColor={!addAgent?"#ef4444":undefined}/>
                </div>
              )}
              {!isMobile && (
                <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)"}}>Kurs:</label>
                  <input value={addKurs} onChange={e=>setAddKurs(e.target.value)} placeholder="12800" inputMode="numeric"
                    style={{width:90,padding:"8px 10px",border:`1px solid ${num(addKurs)>0&&num(addKurs)<11000?"#ef4444":"var(--border)"}`,borderRadius:"var(--radius)",fontSize:13,fontWeight:600,outline:"none",textAlign:"center"}}/>
                </div>
              )}
              <button onClick={()=>setAddOpen(false)} style={{width:34,height:34,borderRadius:8,border:"1px solid var(--border)",background:"var(--white)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginLeft:"auto"}}>
                <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:12,overflowY:"auto",flex:1}}>
              {isMobile && (
              <div style={{display:"grid",gridTemplateColumns:"1fr",gap:12}}>
                {isAdmin && (
                  <div>
                    <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Agent *</label>
                    <SearchSelect items={aItems} value={addAgent} onChange={v=>{setAddAgent(v);setAddMijoz("");}} placeholder="Agent tanlang..." borderColor={!addAgent?"#ef4444":undefined}/>
                  </div>
                )}
                <div>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:6,minHeight:16}}>
                    <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)"}}>Mijoz *</label>
                    {addMijoz && addMijozEski && (
                      <span style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",justifyContent:"flex-end"}}>
                        <span style={{fontSize:10,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em"}}>QOLDIQ:</span>
                        {(addMijozEski.som!==0||addMijozEski.dollar===0)&&<span style={{fontSize:12,fontWeight:800,color:addMijozEski.som>0?"#ef4444":addMijozEski.som<0?"#2563eb":"#16a34a"}}>{addMijozEski.som.toLocaleString("ru-RU")} so&apos;m</span>}
                        {addMijozEski.dollar!==0&&<span style={{fontSize:12,fontWeight:800,color:addMijozEski.dollar>0?"#ef4444":"#2563eb"}}>{fmtUsd(addMijozEski.dollar)}</span>}
                      </span>
                    )}
                  </div>
                  <SearchSelect items={mJItems} value={addMijoz} onChange={setAddMijoz} placeholder="Mijoz tanlang..." borderColor={!addMijoz?"#ef4444":undefined} onAddNew={openNewMijoz} addLabel="Yangi mijoz qo'shish"/>
                </div>
              </div>
              )}

              {/* Sotuvdan keyingi qoldiq — faqat savatda summa bo'lsa */}
              {addMijoz && addMijozEski && (jamiSom>0 || jamiDollar>0) && (
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap",background:"var(--bg)",border:"1px solid var(--border)",borderRadius:"var(--radius)",padding:"11px 14px"}}>
                  <span style={{fontSize:12,fontWeight:600,color:"var(--text-3)"}}>Sotuvdan keyingi qoldiq:</span>
                  <span style={{display:"flex",gap:10}}>
                    {((addMijozEski.som+jamiSom)!==0||(addMijozEski.dollar+jamiDollar)===0)&&<span style={{fontSize:14,fontWeight:800,color:(addMijozEski.som+jamiSom)>0?"#ef4444":(addMijozEski.som+jamiSom)<0?"#2563eb":"#16a34a"}}>{(addMijozEski.som+jamiSom).toLocaleString("ru-RU")} so&apos;m</span>}
                    {isAdmin&&(addMijozEski.dollar+jamiDollar)!==0&&<span style={{fontSize:14,fontWeight:800,color:(addMijozEski.dollar+jamiDollar)>0?"#ef4444":"#2563eb"}}>{fmtUsd(addMijozEski.dollar+jamiDollar)}</span>}
                  </span>
                </div>
              )}

              <div style={{borderTop:"1px solid var(--border)",paddingTop:12}}>
                <SavatEditor items={savat} onUpdate={updateItem} onRemove={id=>setSavat(p=>p.filter(r=>r.id!==id))} onAddSom={addSomItem} onAddDollar={addDollarItem} jamiS={jamiSom} jamiD={jamiDollar} kursVal={addKurs} onKursChange={setAddKurs} isMobile={savatMobile} somItems={mhSomItems} dollarItems={mhDollarItems} mMap={mMap} onAddNewProduct={openNewMahsulot} showDollar={isAdmin}
                  qoldiq={mid=>qoldiqH.manbada(addAgent,mid,mMap[mid]?.Ombor_ID)} qoldiqSoni/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Izoh</label>
                <IzohSelect value={addIzoh} onChange={v=>setAddIzoh(v)} options={izohOpts} placeholder="Ixtiyoriy..."
                  style={{width:"100%",padding:"10px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
              </div>
            </div>
            {(() => { const bad=savat.filter(s=>isBelowCost(s,addKurs,mMap)).map(s=>{const n=mMap[s.Mahsulot_ID]?.Nomi||"";return n?n+" (tan: "+minNarxInfo(s,addKurs,mMap).izoh+")":"";}).filter(Boolean); return bad.length?(<div style={{padding:"9px 20px",background:"#fef2f2",borderTop:"1px solid #fecaca",fontSize:12.5,fontWeight:700,color:"#dc2626"}}>⚠️ Tan narxidan past — saqlab bo&apos;lmaydi: {bad.join(", ")}. Narxni to&apos;g&apos;rilang.</div>):null; })()}
            {(() => { const bad=savat.filter(isBadSoni).map(s=>mMap[s.Mahsulot_ID]?.Nomi||"").filter(Boolean); return bad.length?(<div style={{padding:"9px 20px",background:"#fef2f2",borderTop:"1px solid #fecaca",fontSize:12.5,fontWeight:700,color:"#dc2626"}}>⚠️ Soni 0 — saqlab bo&apos;lmaydi: {bad.join(", ")}. Sonini kiriting (qaytarish uchun minus bilan).</div>):null; })()}
            <div style={{display:"flex",gap:10,padding:"16px 20px",borderTop:"1px solid var(--border)",paddingBottom:isMobile?"max(16px, env(safe-area-inset-bottom))":16}}>
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setAddOpen(false)}>Bekor</button>
              <button className="btn btn--primary" style={{flex:2}} onClick={handleSave}
                disabled={saving||!addMijoz||!addAgent||savat.some(s=>isBelowCost(s,addKurs,mMap))||savat.some(isBadSoni)||(!!addMijoz&&!balansReady)}>
                {saving&&<span className="spinner"/>} {addMijoz&&!balansReady?"Balans yuklanmoqda…":"Saqlash"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Yangi mijoz (Sotuv formasidan to'g'ridan-to'g'ri) ── */}
      {/* Savatдан "Yangi mahsulot" — ProductDrawer (mahsulot/xarid bilan bir xil forma).
          Sotuv modali (z-index ~1000+) USTIDA ko'rinishi uchun yuqori stacking-context bilan o'ralgan. */}
      <div style={{ position: "relative", zIndex: 2000 }}>
        <ProductDrawer
          open={newProdOpen}
          onClose={()=>{ setNewProdOpen(false); newProdSelectRef.current=null; }}
          // Sotuvchi va Admin/Admin2 → faqat o'ziga tanlangan omborlar (bir nechta bo'lishi mumkin). Ombori yo'q bo'lsa — avvalgidek
          // barcha omborlar: aks holda yangi mahsulot omborsiz saqlanib, qoldiq hisobidan tushib qolardi
          omborlar={((isSotuvchi || adminKabi(user)) && userOmborIds(user).length>0) ? omborForUser(user, omborlar) : omborlar}
          defaultOmborId={userOmborIds(user)[0] || undefined}
          initialNomi={newProdNomi}
          onSaved={onProdSaved}
        />
      </div>

      {newMijozOpen&&(
        <div style={{position:"fixed",inset:0,zIndex:1100,background:"rgba(15,42,76,.42)",backdropFilter:"blur(4px)",display:"flex",alignItems:isMobile?"flex-end":"center",justifyContent:"center",padding:isMobile?0:20}}
          onClick={()=>{ if(!newMijozSaving) setNewMijozOpen(false); }}>
          <div onClick={e=>e.stopPropagation()}
            style={{background:"var(--white)",width:"100%",maxWidth:isMobile?"100%":440,borderRadius:isMobile?"20px 20px 0 0":16,display:"flex",flexDirection:"column",maxHeight:isMobile?"92dvh":"88vh"}}>
            {isMobile&&<div style={{width:40,height:4,borderRadius:2,background:"var(--border)",margin:"12px auto 0"}}/>}
            <div style={{display:"flex",alignItems:"center",gap:12,padding:"16px 20px",borderBottom:"1px solid var(--border)"}}>
              <button onClick={()=>setNewMijozOpen(false)} style={{width:36,height:36,borderRadius:8,border:"1px solid var(--border)",background:"var(--white)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,color:"var(--text-2)"}}>
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
              <h2 style={{fontSize:16,fontWeight:800}}>Yangi mijoz</h2>
            </div>
            <div style={{padding:"18px 20px",display:"flex",flexDirection:"column",gap:18,overflowY:"auto"}}>
              {/* Asosiy ma'lumot */}
              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <p style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em",margin:0}}>ASOSIY MA&apos;LUMOT</p>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Ism *</label>
                  <input value={newMijozIsm} onChange={e=>setNewMijozIsm(e.target.value)} placeholder="Mijoz nomi" autoFocus
                    onKeyDown={e=>{ if(e.key==="Enter") handleAddNewMijoz(); }}
                    style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box",background:"var(--bg)"}}/>
                </div>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Telefon</label>
                  <input value={newMijozTel} onChange={e=>setNewMijozTel(e.target.value)} placeholder="+998 __ ___ __ __" inputMode="tel"
                    style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box",background:"var(--bg)"}}/>
                </div>
              </div>
              {/* Valyuta */}
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                <p style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em",margin:0}}>VALYUTA</p>
                <div style={{display:"flex",gap:8}}>
                  {["So'm","Dollar","Dollar , So'm"].map(v=>(
                    <button key={v} onClick={()=>setNewMijozValyuta(v)}
                      style={{flex:1,padding:"9px 4px",borderRadius:"var(--radius)",border:`1.5px solid ${newMijozValyuta===v?"var(--primary)":"var(--border)"}`,background:newMijozValyuta===v?"#f0fdf4":"var(--white)",fontSize:11,fontWeight:700,cursor:"pointer",color:newMijozValyuta===v?"var(--primary)":"var(--text-2)"}}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              {/* Agent */}
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                <p style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em",margin:0}}>AGENT</p>
                <select value={newMijozAgent} onChange={e=>setNewMijozAgent(e.target.value)}
                  style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",background:"var(--bg)",boxSizing:"border-box"}}>
                  <option value="">— Agent tanlanmagan —</option>
                  {agentlar.map(a=><option key={a.Foydalanuvchi_ID} value={a.Foydalanuvchi_ID}>{a.Nomi}</option>)}
                </select>
              </div>
              {/* Boshlang'ich qoldiq */}
              <div style={{display:"flex",flexDirection:"column",gap:12}}>
                <p style={{fontSize:11,fontWeight:700,color:"var(--text-3)",letterSpacing:".05em",margin:0}}>BOSHLANG&apos;ICH QOLDIQ</p>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>So&apos;m</label>
                  <input value={newMijozBoshSom} onChange={e=>setNewMijozBoshSom(e.target.value)} placeholder="0" inputMode="decimal"
                    style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box",background:"var(--bg)"}}/>
                </div>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Dollar ($)</label>
                  <input value={newMijozBoshDollar} onChange={e=>setNewMijozBoshDollar(e.target.value)} placeholder="0" inputMode="decimal"
                    style={{width:"100%",padding:"10px 14px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box",background:"var(--bg)"}}/>
                </div>
              </div>
            </div>
            <div style={{display:"flex",gap:10,padding:"16px 20px",borderTop:"1px solid var(--border)",paddingBottom:isMobile?"max(16px, env(safe-area-inset-bottom))":16}}>
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setNewMijozOpen(false)}>Bekor qilish</button>
              <button className="btn btn--primary" style={{flex:2}} onClick={handleAddNewMijoz} disabled={newMijozSaving||!newMijozIsm.trim()}>
                {newMijozSaving&&<span className="spinner"/>} Qo&apos;shish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Modal ── */}
      {detailSotuv&&(
        <div style={modalOverlay} onClick={()=>setDetailSotuv(null)}>
          <div style={modalBox} onClick={e=>e.stopPropagation()}>
            {isMobile&&<div style={{width:40,height:4,borderRadius:2,background:"var(--border)",margin:"12px auto 0"}}/>}
            <div style={{display:"flex",alignItems:"center",gap:16,padding:"16px 20px",borderBottom:"1px solid var(--border)"}}>
              <div style={{width:40,height:40,borderRadius:12,background:"#eff6ff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <svg width="18" height="18" fill="none" stroke="#2563eb" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
              </div>
              <div style={{flex:1}}>
                <h2 style={{fontSize:16,fontWeight:800,marginBottom:2}}>Sotuvni tahrirlash</h2>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                  <p style={{fontSize:12,color:"var(--text-3)",fontWeight:600}}>#{detailSotuv.Sotuv_Raqami}</p>
                  <input type="date" value={editSana} onChange={e=>setEditSana(e.target.value)} title="Sotuv sanasi"
                    style={{fontSize:12,fontWeight:600,padding:"4px 6px",border:"1px solid var(--border)",borderRadius:"var(--radius)",background:"var(--white)",color:"var(--text)",cursor:"pointer",outline:"none"}}/>
                </div>
              </div>
              <button onClick={()=>setDetailSotuv(null)} style={{width:34,height:34,borderRadius:8,border:"1px solid var(--border)",background:"var(--white)",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
                <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
            <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:12,overflowY:"auto",flex:1}}>
              <div style={{display:"grid",gridTemplateColumns:(isMobile||!isAdmin)?"1fr":"1fr 1fr",gap:12}}>
                <div>
                  <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Mijoz *</label>
                  <SearchSelect items={mJItemsEdit} value={editMijoz} onChange={setEditMijoz} placeholder="Mijoz tanlang..." borderColor={!editMijoz?"#ef4444":undefined}/>
                </div>
                {isAdmin && (
                  <div>
                    <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Agent *</label>
                    <SearchSelect items={aItems} value={editAgent} onChange={v=>{ if(v!==editAgent) setEditMijoz(""); setEditAgent(v); }} placeholder="Agent tanlang..." borderColor={!editAgent?"#ef4444":undefined}/>
                  </div>
                )}
              </div>
              <div style={{borderTop:"1px solid var(--border)",paddingTop:12}}>
                <SavatEditor items={editSavat} onUpdate={updateEditItem} onRemove={id=>setEditSavat(p=>p.filter(r=>r.id!==id))} onAddSom={addSomEditItem} onAddDollar={addDollarEditItem} jamiS={editJamiSom} jamiD={editJamiDollar} kursVal={editKurs} onKursChange={setEditKurs} isMobile={savatMobile} somItems={mhSomItems} dollarItems={mhDollarItems} mMap={mMap} onAddNewProduct={openNewMahsulot} showDollar={isAdmin}
                  qoldiq={mid=>qoldiqH.manbada(editAgent,mid,mMap[mid]?.Ombor_ID)}/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:600,color:"var(--text-2)",display:"block",marginBottom:6}}>Izoh</label>
                <IzohSelect value={editIzoh} onChange={v=>setEditIzoh(v)} options={izohOpts} placeholder="Ixtiyoriy..."
                  style={{width:"100%",padding:"10px 12px",border:"1px solid var(--border)",borderRadius:"var(--radius)",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
              </div>
            </div>
            {(() => { const bad=editSavat.filter(s=>isBelowCost(s,editKurs,mMap)).map(s=>{const n=mMap[s.Mahsulot_ID]?.Nomi||"";return n?n+" (tan: "+minNarxInfo(s,editKurs,mMap).izoh+")":"";}).filter(Boolean); return bad.length?(<div style={{padding:"9px 20px",background:"#fef2f2",borderTop:"1px solid #fecaca",fontSize:12.5,fontWeight:700,color:"#dc2626"}}>⚠️ Tan narxidan past — saqlab bo&apos;lmaydi: {bad.join(", ")}. Narxni to&apos;g&apos;rilang.</div>):null; })()}
            {(() => { const bad=editSavat.filter(isBadSoni).map(s=>mMap[s.Mahsulot_ID]?.Nomi||"").filter(Boolean); return bad.length?(<div style={{padding:"9px 20px",background:"#fef2f2",borderTop:"1px solid #fecaca",fontSize:12.5,fontWeight:700,color:"#dc2626"}}>⚠️ Soni 0 — saqlab bo&apos;lmaydi: {bad.join(", ")}. Sonini kiriting (qaytarish uchun minus bilan).</div>):null; })()}
            <div style={{display:"flex",gap:10,padding:"16px 20px",borderTop:"1px solid var(--border)",paddingBottom:isMobile?"max(16px, env(safe-area-inset-bottom))":16}}>
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setDetailSotuv(null)}>Bekor</button>
              <button className="btn btn--primary" style={{flex:2}} onClick={handleUpdate}
                disabled={editSaving||!editMijoz||!editAgent||editSavat.some(s=>isBelowCost(s,editKurs,mMap))||editSavat.some(isBadSoni)}>
                {editSaving&&<span className="spinner"/>} Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      {deleteTarget&&(
        <div className="modal-overlay" onClick={()=>setDeleteTarget(null)}>
          <div className="confirm" onClick={e=>e.stopPropagation()}>
            <div className="confirm__icon"><svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></div>
            <h3 className="confirm__title">Sotuvni o&apos;chirish</h3>
            <p className="confirm__text"><strong>Sotuv #{deleteTarget.Sotuv_Raqami}</strong> va barcha savat elementlari o&apos;chiriladi.</p>
            <div className="confirm__actions">
              <button className="btn btn--outline" style={{flex:1}} onClick={()=>setDeleteTarget(null)}>Bekor</button>
              <button className="btn btn--red" style={{flex:1}} onClick={handleDelete} disabled={deleting}>
                {deleting&&<span className="spinner"/>} O&apos;chirish
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
