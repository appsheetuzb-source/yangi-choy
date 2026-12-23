"use client";
// «Bor: 120 dona» — mahsulotning hozirgi qoldig'i (lib/useQoldiq.ts). Qoldiq yo'q (≤ 0) yoki kiritilgan miqdor
// qoldiqdan ko'p bo'lsa — qizil. Faqat ko'rsatadi, saqlashga to'sqinlik qilmaydi.
import { fmtSon } from "@/lib/birlik";

export default function QoldiqBelgi({ bor, soni, birlik, qisqa, style }: {
  bor: number | undefined;
  soni?: number;            // shu sotuvda kiritilgan miqdor (berilsa — qoldiqdan oshsa qizil)
  birlik?: string;
  qisqa?: boolean;          // tor joyda: «Bor:» yozuvisiz
  style?: React.CSSProperties;
}) {
  if (bor === undefined) return null;
  const kam = bor <= 0 || (soni !== undefined && soni > 0 && soni > bor);
  return (
    <span data-qoldiq="" title={kam ? "Omborda yetarli emas — hozirgi qoldiq" : "Hozir omborda bor (shu sotuv ayiriladigan omborda)"}
      style={{ display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0, whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, lineHeight: 1.2,
        padding: "3px 8px", borderRadius: 20, background: kam ? "#fef2f2" : "#f0fdf4", color: kam ? "#dc2626" : "#15803d",
        border: `1px solid ${kam ? "#fecaca" : "#bbf7d0"}`, ...style }}>
      {!qisqa && <span style={{ fontWeight: 600 }}>Bor:</span>}
      <b style={{ fontWeight: 800 }}>{fmtSon(bor)}</b>{birlik ? ` ${birlik}` : ""}
    </span>
  );
}
