"use client";
// «Ha / Yo'q» tugmasi — Prixod ro'yxatidagi «Akt sverka» tugmasi bilan bir xil ko'rinish. Faol bo'lmagan tomon bosilganda
// onTanla chaqiriladi; band (saqlanmoqda) bo'lsa xira va bosilmaydi. Hozircha «Omborga» belgisi uchun (lib/kutilayotgan-xarid.ts).
export default function HaYoq({ ha, onTanla, band = false, kichik = false, nom, title }: {
  ha: boolean;
  onTanla: (ha: boolean) => void;
  band?: boolean;
  kichik?: boolean;          // kompyuterdagi jadval qatori uchun ixchamroq
  nom?: string;              // data-ha-yoq (sinov va qidirish uchun)
  title?: string;
}) {
  const tugma = (faol: boolean, rang: string): React.CSSProperties => ({
    padding: kichik ? "4px 12px" : "5px 14px", fontSize: kichik ? 11 : 12, fontWeight: 700, border: "none",
    cursor: faol ? "default" : "pointer", background: faol ? rang : "var(--white)", color: faol ? "#fff" : "var(--text-3)",
  });
  return (
    <div role="group" aria-label={nom} title={title} data-ha-yoq={nom} data-holat={ha ? "ha" : "yoq"}
      style={{ display: "inline-flex", justifySelf: "start", width: "fit-content", flexShrink: 0, borderRadius: 20, overflow: "hidden", border: "1.5px solid var(--border)",
        opacity: band ? 0.6 : 1, pointerEvents: band ? "none" : "auto" }}>
      <button type="button" aria-pressed={ha} onClick={() => !ha && onTanla(true)} style={{ ...tugma(ha, "#16a34a"), borderRight: "1.5px solid var(--border)" }}>
        Ha
      </button>
      <button type="button" aria-pressed={!ha} onClick={() => ha && onTanla(false)} style={tugma(!ha, "#ef4444")}>
        Yo&apos;q
      </button>
    </div>
  );
}
