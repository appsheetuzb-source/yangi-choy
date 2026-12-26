"use client";
// Prixod formalarida «Ombor»: xarid qaysi omborga tushishi doim ko'rinadi (lib/xarid-ombor.ts).
// Tanlash mumkin bo'lgan ombor bittadan ko'p bo'lsa — ro'yxat, aks holda nomi. Joriy qiymat ro'yxatda bo'lmasa
// (tahrirlanayotgan eski xarid foydalanuvchiga ko'rinmaydigan omborda) — u ham ko'rsatiladi, jimgina almashmaydi.

interface Ombor { Ombor_ID: string; Nomi: string }

export default function XaridOmbor({ value, omborlar, barcha, onChange, yonma, yorliqsiz, izoh }: {
  value: string;
  omborlar: Ombor[];        // tanlash mumkin bo'lganlar
  barcha: Ombor[];          // nomlarni topish uchun (barcha omborlar)
  onChange?: (id: string) => void;
  yonma?: boolean;          // sarlavha qatorida: yorliq yonida
  yorliqsiz?: boolean;      // yorliq tashqarida (drawer bo'limi sarlavhasi)
  izoh?: string;            // ostida kichik izoh (masalan «Omborga» belgisi qoidasi)
}) {
  const nomi = (id: string) => barcha.find(o => o.Ombor_ID === id)?.Nomi || id || "—";
  const variantlar = value && !omborlar.some(o => o.Ombor_ID === value) ? [{ Ombor_ID: value, Nomi: nomi(value) }, ...omborlar] : omborlar;
  const yorliq = yonma
    ? <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", whiteSpace: "nowrap" }}>Ombor:</span>
    : <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", display: "block", marginBottom: 6 }}>Ombor</label>;
  const qiymat = onChange && variantlar.length > 1
    ? (
      <select value={value} onChange={e => onChange(e.target.value)} title="Xarid shu omborga tushadi" data-xarid-ombor=""
        style={{ padding: "7px 32px 7px 12px", borderRadius: 10, border: "1.5px solid var(--primary)", backgroundColor: "var(--white)", fontSize: 13, fontWeight: 700,
          color: "var(--text)", outline: "none", maxWidth: yonma ? 220 : "100%", width: yonma ? undefined : "100%", cursor: "pointer" }}>
        {variantlar.map(o => <option key={o.Ombor_ID} value={o.Ombor_ID}>{o.Nomi}</option>)}
      </select>
    )
    : (
      <span title="Xarid shu omborga tushadi" data-xarid-ombor=""
        style={{ display: "inline-block", padding: "6px 12px", borderRadius: 20, background: "var(--primary-glow)", color: "var(--primary)",
          fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>
        {nomi(value)}
      </span>
    );
  const izohSatr = izoh ? <span data-xarid-akt-izoh="" style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", lineHeight: 1.3 }}>{izoh}</span> : null;
  if (yonma) {
    const qator = <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, minWidth: 0 }}>{yorliq}{qiymat}</div>;
    // Izoh bilan blok torayishi mumkin (flexShrink 1, eng kami — ombor qatori eni): o'rtacha ekranda izoh qatorga
    // sig'masa ikki qatorga o'raladi, yonidagi Ta'minotchi tanlovini siqib qo'ymaydi
    return izohSatr ? <div style={{ display: "flex", flexDirection: "column", gap: 3, flexShrink: 1 }}>{qator}{izohSatr}</div> : qator;
  }
  return <div>{!yorliqsiz && yorliq}{qiymat}{izohSatr && <div style={{ marginTop: 4 }}>{izohSatr}</div>}</div>;
}

/** Ogohlantirishlar: tahrirda qatorlar har xil omborda; mahsulotning o'z ombori xarid omboridan farqli */
export function XaridOmborOgohi({ aralash, boshqa, xaridOmbori, barcha }: {
  aralash?: string[];                                  // tahrirda: qatorlar turgan omborlar (2 tadan ko'p bo'lsa ko'rsatiladi)
  boshqa: { soni: number; omborlar: string[] };        // lib/xarid-ombor.ts boshqaOmborlilar
  xaridOmbori: string;
  barcha: Ombor[];
}) {
  const nomi = (id: string) => `«${barcha.find(o => o.Ombor_ID === id)?.Nomi || id}»`;
  const satrlar: string[] = [];
  if (aralash && aralash.length > 1)
    satrlar.push(`Bu xarid qatorlari har xil omborda: ${aralash.map(nomi).join(", ")}. Boshqa ombor tanlansa — hammasi o'sha omborga o'tadi.`);
  if (boshqa.soni > 0)
    satrlar.push(`${boshqa.soni} ta mahsulot ${boshqa.omborlar.map(nomi).join(", ")} omboriga biriktirilgan, xarid esa ${nomi(xaridOmbori)} ga tushadi: sotuvda qoldiq mahsulotning o'z omboridan ayiriladi.`);
  if (!satrlar.length) return null;
  return (
    <div data-xarid-ombor-ogoh="" style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "var(--radius)", padding: "9px 12px", marginBottom: 12 }}>
      {satrlar.map((s, i) => <p key={i} style={{ fontSize: 12, fontWeight: 600, color: "#b45309", lineHeight: 1.45, marginTop: i ? 4 : 0 }}>⚠ {s}</p>)}
    </div>
  );
}
