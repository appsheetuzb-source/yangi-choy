"use client";
import { useEffect, useRef, useState } from "react";

/** Qidiruvli tanlagich (Pul ayirish ro'yxati va to'lov sahifasi) */
export default function SearchSelect({ items, value, onChange, placeholder }: {
  items:{id:string;label:string}[]; value:string; onChange:(id:string)=>void; placeholder?:string;
}) {
  const [q,setQ] = useState(""); const [open,setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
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
        <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ color: "var(--text-3)", transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
        </svg>
      </div>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 300, background: "var(--white)", border: "1px solid var(--border)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
          <div style={{ padding: "8px", borderBottom: "1px solid var(--border)" }}>
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Qidirish..."
              style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 13, outline: "none" }}/>
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto", overscrollBehavior: "contain" }} onTouchMove={e => e.stopPropagation()}>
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
