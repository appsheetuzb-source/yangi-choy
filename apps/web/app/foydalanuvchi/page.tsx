"use client";
import { fetchSheet, afterWrite } from "@/lib/sheet-cache";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { usePersistedState } from "@/lib/usePersistedState";
import FabAdd from "@/components/FabAdd";
import { parseOmborIds, asosiyOmbor, shopWarehouseSet } from "@/lib/ombor-transfer";
import { TOKEN_RE, CHAT_RE } from "@/lib/telegram-format";
import { BERILADIGAN_OYNALAR, standartOynalar, parseOynalar, standartmi, oynaNomi, oynalarMosla } from "@/lib/oynalar";
import { LAVOZIMLAR, ADMIN2, adminHuquqi, boshAdminmi } from "@/lib/lavozim";
import { ozgarganlar } from "@/lib/belgi";

import { useEffect, useState, useCallback, useMemo } from "react";

interface Foydalanuvchi {
  Foydalanuvchi_ID: string;
  Nomi: string;
  Lavozim: string;
  Telefon: string;
  Pochta: string;
  Ombor_ID: string;
  Gazna_ID: string;
  Status: string;
  // Server parolni HECH QACHON qaytarmaydi — bu maydon faqat formada (yangi parol kiritish uchun)
  Parol: string;
  // Telegram: shu foydalanuvchi mijozlarining xabarlari boradigan chat (lib/telegram-server.ts)
  Telegram_Chat: string;
  // Shaxsiy bot token — server HECH QACHON qaytarmaydi; faqat formada (yangi token kiritish uchun)
  Telegram_Token: string;
  // Ko'rinadigan oynalar (lib/oynalar.ts): vergul bilan menyu manzillari; bo'sh — lavozim bo'yicha standart
  Oynalar: string;
}

interface Ombor { Ombor_ID: string; Nomi: string; }
interface Gazna { Gazna_ID: string; Nomi: string; Turi: string; }

const STATUSLAR  = ["Faol", "Nofaol"];

const EMPTY: Foydalanuvchi = {
  Foydalanuvchi_ID: "", Nomi: "", Lavozim: "", Telefon: "",
  Pochta: "", Ombor_ID: "", Gazna_ID: "", Status: "Faol", Parol: "",
  Telegram_Chat: "", Telegram_Token: "", Oynalar: "",
};

// Saqlanadigan Oynalar qiymati: standart bilan bir xil — bo'sh (lavozim bo'yicha); aks holda menyu tartibida "a,b,c".
// Admin uchun ham shunday: belgilangan ro'yxat unga ham ishlaydi (lib/auth.ts ruxsatliOynalar)
function oynalarQiymati(lavozim: string, tanlov: string[] | null): string {
  if (tanlov === null || standartmi(tanlov, lavozim)) return "";
  return BERILADIGAN_OYNALAR.map(o => o.href).filter(h => tanlov.includes(h)).join(",");
}

// Ro'yxat/batafsil oynasi uchun qisqa izoh. Adminga «Foydalanuvchi» oynasi har doim ochiq — ro'yxatda ham ko'rinadi
function oynalarIzohi(u: Foydalanuvchi): string {
  const admin = boshAdminmi(u.Lavozim);
  const r = parseOynalar(u.Oynalar);
  if (r === null) {
    if (admin) return "Hammasi (Foydadan tashqari)";
    return u.Lavozim === ADMIN2 ? "Hammasi (Foyda va Foydalanuvchi oynalaridan tashqari)" : "Standart (lavozim bo'yicha)";
  }
  const nomlar = r.map(oynaNomi);
  if (admin) nomlar.push(oynaNomi("/foydalanuvchi"));
  return nomlar.length ? nomlar.join(", ") : "Hech biri";
}

type TgHolat = { holat: Record<string, { token: boolean }>; asosiyBot: boolean };

function uid() { return Math.random().toString(36).slice(2, 10); }

const LAVOZIM_COLOR: Record<string, { bg: string; color: string }> = {
  Admin:    { bg: "#eff6ff", color: "#2563eb" },
  Admin2:   { bg: "#ecfeff", color: "#0891b2" },
  Sotuvchi: { bg: "#f0fdf4", color: "#16a34a" },
  Omborchi: { bg: "#fefce8", color: "#ca8a04" },
  Hisobchi: { bg: "#fdf4ff", color: "#9333ea" },
};

function LavozimBadge({ lavozim }: { lavozim: string }) {
  const c = LAVOZIM_COLOR[lavozim] || { bg: "var(--bg)", color: "var(--text-2)" };
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
      background: c.bg, color: c.color,
    }}>{lavozim || "—"}</span>
  );
}

export default function FoydalanuvchiPage() {
  const [users, setUsers]       = useState<Foydalanuvchi[]>([]);
  const [omborlar, setOmborlar] = useState<Ombor[]>([]);
  const [gaznalar, setGaznalar] = useState<Gazna[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [search, setSearch]     = usePersistedState("flt:foydalanuvchi:search", "");

  const [drawerOpen, setDrawerOpen]     = useState(false);
  const [editTarget, setEditTarget]     = useState<Foydalanuvchi | null>(null);
  const [form, setForm]                 = useState<Foydalanuvchi>(EMPTY);
  // Ko'rinadigan oynalar: null — lavozim bo'yicha standart; massiv — Admin qo'lda belgilagan ro'yxat
  const [oynaTanlov, setOynaTanlov]     = useState<string[] | null>(null);
  const [oynaRol, setOynaRol]           = useState("");   // oynaTanlov qaysi lavozim uchun belgilangan
  const [showParol, setShowParol]       = useState(false);
  const [saving, setSaving]             = useState(false);
  const [saveErr, setSaveErr]           = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Foydalanuvchi | null>(null);
  const [detailTarget, setDetailTarget] = useState<Foydalanuvchi | null>(null);
  const [isMobile, setIsMobile]         = useState(false);
  const [jurnalOchiq, setJurnalOchiq]   = useState(false);
  useEffect(() => { const c = () => setIsMobile(window.innerWidth < 768); c(); window.addEventListener("resize", c); return () => window.removeEventListener("resize", c); }, []);
  useScrollLock(drawerOpen || !!deleteTarget || !!detailTarget || jurnalOchiq);
  const [deleting, setDeleting]         = useState(false);
  // Kimda shaxsiy bot token saqlangan (tokenning o'zi kelmaydi) — /api/telegram/sozlama
  const [tg, setTg]                     = useState<TgHolat>({ holat: {}, asosiyBot: false });
  const tokenSaqlangan = (id: string) => !!tg.holat[id]?.token;

  // jim=true — saqlash/o'chirishdan keyingi yangilash: ro'yxat ekranda QOLADI (spinner ko'rsatilmaydi).
  // Aks holda sahifa qisqarib, skroll tepaga tushib ketardi — foydalanuvchi qayerda bo'lsa, o'sha joyda qolsin.
  // Jim yangilash xato bersa — joriy ro'yxat o'z holicha qoladi (xato oynasi bilan almashtirilmaydi).
  const loadData = useCallback((delay = 0, jim = false) => {
    if (!jim) setLoading(true);
    setTimeout(() => {
      Promise.all([
        fetchSheet("Foydalanuvchi"),
        fetchSheet("Ombor"),
        fetchSheet("Gazna"),
      ]).then(([uRes, oRes, gRes]) => {
        if (uRes.error) throw new Error(uRes.error);
        setUsers(uRes.data as Foydalanuvchi[]);
        if (!oRes.error) setOmborlar(oRes.data as Ombor[]);
        if (!gRes.error) setGaznalar(gRes.data as Gazna[]);
      }).catch(e => { if (!jim) setError(e instanceof Error ? e.message : "Xatolik"); })
        .finally(() => { if (!jim) setLoading(false); });
      fetch("/api/telegram/sozlama", { cache: "no-store" })
        .then(r => r.ok ? r.json() : null)
        .then((j: TgHolat | null) => { if (j?.holat) setTg({ holat: j.holat, asosiyBot: !!j.asosiyBot }); })
        .catch(() => {});
    }, delay);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const filtered = users.filter(u =>
    String(u.Nomi || "").toLowerCase().includes(search.toLowerCase()) ||
    String(u.Telefon || "").includes(search) ||
    String(u.Pochta || "").toLowerCase().includes(search.toLowerCase())
  );

  // Ombor_ID — vergul bilan ajratilgan ro'yxat (bir nechta ombor)
  const omborNomi = (ids: string) => parseOmborIds(ids)
    .map(id => omborlar.find(o => o.Ombor_ID === id)?.Nomi || id).join(", ");
  // Ro'yxat/batafsil uchun: Admin/Admin2 ga ombor tanlanmagan — cheklov yo'q (lib/auth.ts omborCheklovi)
  const omborIzohi = (u: Foydalanuvchi) => omborNomi(u.Ombor_ID)
    || (boshAdminmi(u.Lavozim) ? "Barcha omborlar" : u.Lavozim === ADMIN2 ? "Adminning omborlari" : "");
  const gaznaNomlar = (ids: string) => (ids || "").split(",").map(s => s.trim()).filter(Boolean)
    .map(id => { const g = gaznalar.find(x => x.Gazna_ID === id); return g ? g.Nomi + (g.Turi === "Dollar" ? " ($)" : "") : id; }).join(", ");

  function openAdd() {
    setEditTarget(null);
    setForm({ ...EMPTY, Foydalanuvchi_ID: uid() });
    setOynaTanlov(null); setOynaRol("");
    setShowParol(false);
    setSaveErr("");
    setDrawerOpen(true);
  }

  function openEdit(u: Foydalanuvchi) {
    setEditTarget(u);
    // Joriy parol/bot token ko'rsatilmaydi (server bermaydi): bo'sh qoldirilsa — o'zgarmaydi
    setForm({ ...EMPTY, ...u, Parol: "", Telegram_Token: "" });
    setOynaTanlov(parseOynalar(u.Oynalar)); setOynaRol(u.Lavozim);
    setShowParol(false);
    setSaveErr("");
    setDrawerOpen(true);
  }

  // Yangi foydalanuvchiga parol majburiy; tahrirlashda — ixtiyoriy (bo'sh = o'zgarmaydi)
  const parolKiritilgan = String(form.Parol || "").trim();
  const tgXato = telegramXatosi(form);
  // Tanlangan lavozimga mos ro'yxat (lib/oynalar.ts): Admin2 dan oddiy lavozimga o'tkazilsa — standart oynalari doirasida.
  // Asl tanlov saqlanib turadi: lavozim adashib bosilib, qaytarilsa — cheklov yo'qolmaydi
  const joriyTanlov = useMemo(() => oynalarMosla(oynaTanlov, oynaRol, form.Lavozim), [oynaTanlov, oynaRol, form.Lavozim]);
  // Qo'lda belgilashda kamida bitta oyna (hammasini olib tashlash = standartga qaytish emas)
  const oynaBosh = joriyTanlov !== null && joriyTanlov.length === 0;
  // Foydalanuvchilar o'zgarsa do'kon omborlari to'plamidan (lib/ombor-transfer.ts shopWarehouseSet) chiqadigan va unga
  // qo'shiladigan omborlar: to'plam o'zgarsa Mahsulot va Omborlar oynalaridagi qoldiqlar boshqacha hisoblanadi
  const omborFarqi = useCallback((keyingi: Foydalanuvchi[]) => {
    const oldin = shopWarehouseSet(users), keyin = shopWarehouseSet(keyingi);
    const nomlar = (a: Set<string>, b: Set<string>) => [...a].filter(id => !b.has(id))
      .map(id => `«${omborlar.find(o => o.Ombor_ID === id)?.Nomi || id}»`).join(", ");
    return { chiqadi: nomlar(oldin, keyin), qoshiladi: nomlar(keyin, oldin) };
  }, [users, omborlar]);
  // Admin/Admin2 ning lavozimi yoki ombori almashsa saqlashdan oldin aytiladi. Adashib qo'yilganini to'g'rilash ham to'plamni
  // o'zgartiradi, ombor markaziymi yoki do'konnikimi — ma'lumotdan bilinmaydi: shuning uchun maslahat shartli yoziladi
  const omborOgohi = useMemo(() => {
    if (!drawerOpen || !(adminHuquqi(form.Lavozim) || adminHuquqi(editTarget?.Lavozim))) return "";
    const { chiqadi, qoshiladi } = omborFarqi([...users.filter(u => u.Foydalanuvchi_ID !== form.Foydalanuvchi_ID), form]);
    // Do'kon ombori Adminga tanlangani uchunmi yoki uning yagona sotuvchisi lavozimini almashtirgani uchunmi
    const adminningOmbori = boshAdminmi(form.Lavozim) && shopWarehouseSet(users).has(asosiyOmbor(form.Ombor_ID));
    return [
      chiqadi && `${chiqadi} do'kon ombori hisoblanmay qoladi va mahsulot qoldiqlari qayta hisoblanadi. Markaziy ombor bo'lsa — saqlayvering; `
        + `do'kon ombori bo'lsa — ${adminningOmbori ? "Adminga boshqa ombor tanlang." : "avval uni boshqa sotuvchiga biriktiring."}`,
      qoshiladi && `${qoshiladi} do'kon ombori bo'lib hisoblanadi va mahsulot qoldiqlari qayta hisoblanadi. Do'konning o'z ombori bo'lsa — saqlayvering; `
        + "markaziy ombor bo'lsa — avval uni boshqa Adminga biriktiring.",
    ].filter(Boolean).join(" ");
  }, [drawerOpen, form, editTarget, users, omborFarqi]);
  // O'chirish oynasida: do'konning yagona sotuvchisi o'chirilsa ham shu to'plam o'zgaradi (Nofaol qilinsa — yo'q)
  const ochirishOmbori = useMemo(() => {
    if (!deleteTarget) return "";
    const { chiqadi, qoshiladi } = omborFarqi(users.filter(u => u.Foydalanuvchi_ID !== deleteTarget.Foydalanuvchi_ID));
    return [chiqadi, qoshiladi].filter(Boolean).join(", ");
  }, [deleteTarget, users, omborFarqi]);
  function isValid() {
    if (String(form.Nomi || "").trim() === "" || form.Lavozim === "") return false;
    if (parolKiritilgan && parolKiritilgan.length < 4) return false;
    if (tgXato) return false;
    if (oynaBosh) return false;
    return editTarget ? true : parolKiritilgan !== "";
  }

  // Server javobini tekshirish — xato bo'lsa matnini qaytaradi
  async function javobXatosi(res: Response, standart: string): Promise<string> {
    if (res.ok) return "";
    const j = await res.json().catch(() => ({} as { error?: string }));
    return (j && typeof j.error === "string" && j.error) || standart;
  }

  async function handleSave() {
    if (!isValid()) return;
    if (omborOgohi && !confirm(`Diqqat! Saqlansa ${omborOgohi}\n\nBaribir saqlansinmi?`)) return;
    setSaving(true); setSaveErr("");
    try {
      // Parol va bot token faqat kiritilgan bo'lsa yuboriladi (bo'sh = o'zgarmaydi); ro'yxatga hech qachon tushmaydi
      const { Parol, Telegram_Token, ...qolgani } = form;
      qolgani.Telegram_Chat = String(qolgani.Telegram_Chat || "").trim();
      qolgani.Oynalar = oynalarQiymati(form.Lavozim, joriyTanlov);
      const yangiToken = String(Telegram_Token || "").trim();
      // Tahrirda faqat o'zgargan maydonlar: eski ro'yxat boshqa Admin qo'ygan holat («Nofaol»), lavozim yoki oynalarni qaytarib yubormasin
      const ozgarish: Partial<Foydalanuvchi> = editTarget ? ozgarganlar<Foydalanuvchi>(editTarget, qolgani) : qolgani;
      // Oynalar lavozimga qarab tanlanadi — biri o'zgarsa ikkalasi birga yoziladi
      if ("Lavozim" in ozgarish || "Oynalar" in ozgarish) Object.assign(ozgarish, { Lavozim: qolgani.Lavozim, Oynalar: qolgani.Oynalar });
      // Yangi bot tokeni chat bilan birga: chatni boshqa Admin bo'shatgan bo'lsa, token chatsiz qolib, xabarlar kelmasdi
      if (yangiToken) ozgarish.Telegram_Chat = qolgani.Telegram_Chat;
      const row: Record<string, string> = { ...ozgarish } as Record<string, string>;
      if (String(Parol || "").trim()) row.Parol = String(Parol).trim();
      if (yangiToken) row.Telegram_Token = yangiToken;
      const res = editTarget
        ? await fetch("/api/sheets", { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sheet: "Foydalanuvchi", idColumn: "Foydalanuvchi_ID", idValue: editTarget.Foydalanuvchi_ID, row }) })
        : await fetch("/api/sheets", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sheet: "Foydalanuvchi", row }) });
      const xato = await javobXatosi(res, "Saqlanmadi. Qayta urinib ko'ring.");
      if (xato) { setSaveErr(xato); return; }
      afterWrite("Foydalanuvchi");
      // Saqlangan foydalanuvchi ro'yxatda darhol yangilanadi (parolsiz; yangisi oxiriga qo'shiladi), keyin bazadan
      // jim yangilanadi — ro'yxat ekrandan olinmaydi, skroll joyi va ochiladigan ma'lumot eskirmaydi
      setUsers(p => editTarget
        ? p.map(u => u.Foydalanuvchi_ID === editTarget.Foydalanuvchi_ID ? { ...u, ...ozgarish } : u)
        : [...p, { ...qolgani, Parol: "", Telegram_Token: "" }]);
      // Bot holati darhol: chat bo'shatilsa — bot uzildi (server tokenni ham o'chiradi)
      const sid = form.Foydalanuvchi_ID;
      setTg(p => ({ ...p, holat: { ...p.holat, [sid]: { token: qolgani.Telegram_Chat ? (yangiToken !== "" || !!p.holat[sid]?.token) : false } } }));
      setDrawerOpen(false);
      loadData(800, true);
    } catch {
      setSaveErr("Tarmoq xatosi. Qayta urinib ko'ring.");
    } finally { setSaving(false); }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/sheets", { method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheet: "Foydalanuvchi", idColumn: "Foydalanuvchi_ID", idValue: deleteTarget.Foydalanuvchi_ID }) });
      const xato = await javobXatosi(res, "O'chirilmadi. Qayta urinib ko'ring.");
      if (xato) { alert(xato); return; }
      afterWrite("Foydalanuvchi");
      // Server tasdiqladi — ro'yxatdan darhol olib tashlanadi, bazadan jim yangilanadi (skroll joyi o'zgarmaydi)
      const ochirildi = deleteTarget.Foydalanuvchi_ID;
      setUsers(p => p.filter(u => u.Foydalanuvchi_ID !== ochirildi));
      setDeleteTarget(null);
      loadData(800, true);
    } catch {
      alert("Tarmoq xatosi. Qayta urinib ko'ring.");
    } finally { setDeleting(false); }
  }

  return (
    <>
      <header className="header">
        <div className="header__inner">
          <h1 className="header__title" style={{ paddingLeft: 4 }}>Foydalanuvchilar</h1>
          <div className="search" style={{ maxWidth: 300 }}>
            <span className="search__icon">
              <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
              </svg>
            </span>
            <input className="search__input" placeholder="Ism, telefon, pochta..." value={search}
              onChange={e => setSearch(e.target.value)} />
            {search && (
              <button className="search__clear" onClick={() => setSearch("")}>
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            )}
          </div>
          <div className="header__spacer" />
          <button className="btn btn--outline" onClick={() => setJurnalOchiq(true)} title="Telegram jurnali">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/>
            </svg>
            {!isMobile && "Telegram jurnali"}
          </button>
          {!isMobile && (
            <button className="btn btn--primary" onClick={openAdd}>
              <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/>
              </svg>
              Qo&apos;shish
            </button>
          )}
        </div>
      </header>

      {isMobile && <FabAdd onClick={openAdd} />}

      <div className="page-content">
        {loading && <div className="spinner--page" />}
        {error && (
          <div className="error-box">
            <div className="error-box__icon">
              <svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
              </svg>
            </div>
            <p>{error}</p>
          </div>
        )}

        {!loading && !error && (
          <>
            <p className="count-label">{filtered.length} ta foydalanuvchi</p>

            {filtered.length === 0 ? (
              <div className="empty">
                <div className="empty__icon">👤</div>
                <p className="empty__title">Foydalanuvchi topilmadi</p>
                <button className="btn btn--primary" onClick={openAdd}>+ Yangi foydalanuvchi</button>
              </div>
            ) : (
              <div className="list" style={isMobile ? { display: "flex", flexDirection: "column", gap: 10 } : undefined}>
                {/* Ustun sarlavhalari — faqat desktop */}
                {!isMobile && (
                  <div className="list__head">
                    <div style={{ width: 56, flexShrink: 0 }} />
                    <div className="list__head-name"><span>Ism</span></div>
                    <div className="list__head-col"><span>Lavozim</span></div>
                    <div className="list__head-col"><span>Ombor</span></div>
                    <div className="list__head-col"><span>Status</span></div>
                    <div className="list__head-actions" />
                  </div>
                )}

                {filtered.map(u => (
                  <UserRow key={u.Foydalanuvchi_ID} user={u} isMobile={isMobile}
                    omborNomi={omborIzohi(u)}
                    onView={() => setDetailTarget(u)}
                    onEdit={() => openEdit(u)}
                    onDelete={() => setDeleteTarget(u)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-overlay" onClick={() => setDrawerOpen(false)} />
          <div className="drawer">
            <div className="drawer__head">
              <button className="drawer__back" onClick={() => setDrawerOpen(false)}>
                <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
              <span className="drawer__title">
                {editTarget ? "Foydalanuvchini tahrirlash" : "Yangi foydalanuvchi"}
              </span>
            </div>

            <div className="drawer__body">
              {/* Asosiy */}
              <div className="drawer__section">
                <p className="drawer__section-label">Asosiy ma&apos;lumot</p>
                <Field label="Ism *" value={form.Nomi} placeholder="To'liq ism"
                  onChange={v => setForm(p => ({ ...p, Nomi: v }))} autoFocus />
                <Field label="Telefon" value={form.Telefon} placeholder="+998 __ ___ __ __"
                  onChange={v => setForm(p => ({ ...p, Telefon: v }))} />
                <Field label="Pochta" value={form.Pochta} placeholder="email@example.com"
                  onChange={v => setForm(p => ({ ...p, Pochta: v }))} />
              </div>

              {/* Lavozim */}
              <div className="drawer__section">
                <p className="drawer__section-label">Lavozim *</p>
                <div className="pill-group">
                  {LAVOZIMLAR.map(l => (
                    <button key={l} type="button"
                      className={`pill ${form.Lavozim === l ? "pill--active" : ""}`}
                      onClick={() => setForm(p => ({ ...p, Lavozim: l }))}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ko'rinadigan oynalar — Admin bu foydalanuvchiga qaysi menyu bo'limlari ko'rinishini belgilaydi */}
              <OynalarBolimi lavozim={form.Lavozim} tanlov={joriyTanlov} bosh={oynaBosh}
                setTanlov={v => { setOynaTanlov(v); setOynaRol(form.Lavozim); }} />

              {/* Ombor — bir nechta ombor tanlanadi (vergul bilan saqlanadi): foydalanuvchi FAQAT shu omborlarni ko'radi,
                  Admin/Admin2 ham (lib/auth.ts omborCheklovi). Admin/Admin2 ga tanlanmasa — barcha omborlar (Admin2 ga —
                  asosiy Adminning omborlari); boshqalarga tanlanmasa — hech qaysi. Birinchi tanlangan — asosiy ombor:
                  inventar va sotuvda ayirish shu bo'yicha, Admin uchun — yangi mahsulot standarti (lib/ombor-transfer.ts) */}
              {omborlar.length > 0 && (() => {
                const adminRol = adminHuquqi(form.Lavozim);
                const tanlangan = parseOmborIds(form.Ombor_ID);
                return (
                  <div className="drawer__section">
                    <p className="drawer__section-label">Ombor</p>
                    <div className="pill-group">
                      {omborlar.map(o => {
                        const tartib = tanlangan.indexOf(o.Ombor_ID);
                        const active = tartib >= 0;
                        return (
                          <button key={o.Ombor_ID} type="button"
                            className={`pill ${active ? "pill--active" : ""}`}
                            onClick={() => setForm(p => {
                              const cur = parseOmborIds(p.Ombor_ID);
                              const next = cur.includes(o.Ombor_ID) ? cur.filter(x => x !== o.Ombor_ID) : [...cur, o.Ombor_ID];
                              return { ...p, Ombor_ID: next.join(", ") };
                            })}>
                            {active && tanlangan.length > 1 && (
                              <span style={{ fontSize: 10, fontWeight: 800, marginRight: 6, padding: "1px 6px", borderRadius: 10, background: "rgba(255,255,255,.28)" }}>
                                {tartib + 1}
                              </span>
                            )}
                            {o.Nomi}
                          </button>
                        );
                      })}
                    </div>
                    <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8, lineHeight: 1.45 }}>
                      {tanlangan.length === 0
                        ? adminRol
                          ? form.Lavozim === ADMIN2
                            ? "Ombor tanlanmagan — Adminning omborlari ko'rinadi (Adminga ham tanlanmagan bo'lsa — barcha omborlar)."
                            : "Ombor tanlanmagan — barcha omborlarni ko'radi. Tanlansa — faqat tanlanganlarini."
                          : "Ombor biriktirilmagan — foydalanuvchi hech qaysi omborni ko'rmaydi."
                        : tanlangan.length === 1
                          ? `Foydalanuvchi faqat shu omborni ko'radi. Yana ombor qo'shish mumkin.${adminRol ? " Barcha omborlarni ko'rishi uchun — tanlovni olib tashlang." : ""}`
                          : adminRol
                            ? "Foydalanuvchi faqat tanlangan omborlarni ko'radi. 1-ombor — asosiy: yangi mahsulot uchun standart."
                            : "Foydalanuvchi faqat tanlangan omborlarni ko'radi. 1-ombor — asosiy: sotuvlar shu ombordan hisoblanadi."}
                    </p>
                    {omborOgohi && (
                      <p style={{ fontSize: 12, fontWeight: 600, color: "#b45309", marginTop: 6, lineHeight: 1.45 }}>⚠ Saqlansa {omborOgohi}</p>
                    )}
                  </div>
                );
              })()}

              {/* Gazna — ko'p tanlovli (vergul bilan saqlanadi) */}
              {gaznalar.length > 0 && (
                <div className="drawer__section">
                  <p className="drawer__section-label">Gazna</p>
                  <div className="pill-group">
                    {gaznalar.map(g => {
                      const ids = (form.Gazna_ID || "").split(",").map(s => s.trim()).filter(Boolean);
                      const active = ids.includes(g.Gazna_ID);
                      return (
                        <button key={g.Gazna_ID} type="button"
                          className={`pill ${active ? "pill--active" : ""}`}
                          onClick={() => setForm(p => {
                            const cur = (p.Gazna_ID || "").split(",").map(s => s.trim()).filter(Boolean);
                            const next = cur.includes(g.Gazna_ID) ? cur.filter(x => x !== g.Gazna_ID) : [...cur, g.Gazna_ID];
                            return { ...p, Gazna_ID: next.join(", ") };
                          })}>
                          {g.Nomi}{g.Turi === "Dollar" ? " ($)" : ""}
                        </button>
                      );
                    })}
                  </div>
                  {form.Lavozim === ADMIN2 && (form.Gazna_ID || "").trim() === "" && (
                    <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 8, lineHeight: 1.45 }}>
                      Kassa tanlanmasa — to&apos;lov formalarida Adminning kassalari ishlatiladi.
                    </p>
                  )}
                </div>
              )}

              {/* Status */}
              <div className="drawer__section">
                <p className="drawer__section-label">Status</p>
                <div className="pill-group">
                  {STATUSLAR.map(s => (
                    <button key={s} type="button"
                      className={`pill ${form.Status === s ? "pill--active" : ""}`}
                      onClick={() => setForm(p => ({ ...p, Status: s }))}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Telegram bot — shu foydalanuvchi mijozlarining xabarlari (to'lov, sotuv tasdig'i, ayirboshlash) qayerga boradi */}
              <TelegramBolimi form={form} setForm={setForm} xato={tgXato}
                tokenSaqlangan={!!editTarget && tokenSaqlangan(editTarget.Foydalanuvchi_ID)} asosiyBot={tg.asosiyBot} />

              {/* Parol */}
              <div className="drawer__section">
                <p className="drawer__section-label">{editTarget ? "Kirish paroli" : "Kirish paroli *"}</p>
                <div className="field">
                  <label>{editTarget ? "Yangi parol" : "Parol"}</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showParol ? "text" : "password"}
                      value={form.Parol}
                      onChange={e => setForm(p => ({ ...p, Parol: e.target.value }))}
                      placeholder={editTarget ? "O'zgartirmaslik uchun bo'sh qoldiring" : "Kamida 4 ta belgi"}
                      autoComplete="new-password"
                      style={{ paddingRight: 40 }}
                    />
                    <button type="button"
                      onClick={() => setShowParol(p => !p)}
                      style={{
                        position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                        color: "var(--text-3)", padding: 2,
                      }}>
                      {showParol ? (
                        <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>
                        </svg>
                      ) : (
                        <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                        </svg>
                      )}
                    </button>
                  </div>
                  {editTarget && (
                    <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 6 }}>
                      Joriy parol xavfsizlik uchun ko&apos;rsatilmaydi. Yangisini yozsangiz — almashtiriladi.
                    </p>
                  )}
                  {parolKiritilgan !== "" && parolKiritilgan.length < 4 && (
                    <p style={{ fontSize: 12, color: "var(--red, #dc2626)", marginTop: 6 }}>Parol kamida 4 ta belgi bo&apos;lsin</p>
                  )}
                </div>
              </div>
              {saveErr && (
                <div style={{ margin: "4px 0 8px", padding: "10px 12px", borderRadius: 10, background: "#fef2f2", color: "#dc2626", fontSize: 13, fontWeight: 600 }}>
                  {saveErr}
                </div>
              )}
            </div>

            <div className="drawer__footer">
              <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => setDrawerOpen(false)}>
                Bekor qilish
              </button>
              <button className="btn btn--primary" style={{ flex: 1 }} onClick={handleSave}
                disabled={saving || !isValid()}>
                {saving && <span className="spinner" />}
                {editTarget ? "Saqlash" : "Qoʻshish"}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Detail drawer */}
      {detailTarget && (() => {
        const u = detailTarget;
        const initials = String(u.Nomi || "?").split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
        const isActive = u.Status === "Faol";
        const rows = [
          { label: "Pochta", value: u.Pochta },
          { label: "Telefon", value: u.Telefon },
          { label: "Ombor", value: omborIzohi(u) },
          { label: "Gazna", value: gaznaNomlar(u.Gazna_ID) },
          { label: "Oynalar", value: oynalarIzohi(u) },
          { label: "Telegram", value: String(u.Telegram_Chat || "").trim()
              ? `${tokenSaqlangan(u.Foydalanuvchi_ID) ? "Shaxsiy bot" : "Asosiy bot"} · ${String(u.Telegram_Chat).trim()}`
              : "Ulanmagan (asosiy guruhga)" },
        ];
        return (
          <>
            <div className="drawer-overlay" onClick={() => setDetailTarget(null)} />
            <div className="drawer">
              <div className="drawer__head">
                <button className="drawer__back" onClick={() => setDetailTarget(null)}>
                  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
                <span className="drawer__title">Foydalanuvchi</span>
              </div>

              <div className="drawer__body">
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "8px 0 20px" }}>
                  <div style={{
                    width: 68, height: 68, borderRadius: "50%", background: "var(--primary)", color: "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 800,
                  }}>{initials}</div>
                  <p style={{ fontSize: 18, fontWeight: 800, textAlign: "center", wordBreak: "break-word" }}>{u.Nomi || "—"}</p>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
                    <LavozimBadge lavozim={u.Lavozim} />
                    <span style={{
                      fontSize: 12, fontWeight: 700, padding: "3px 12px", borderRadius: 20,
                      background: isActive ? "#f0fdf4" : "#fef2f2", color: isActive ? "#16a34a" : "#dc2626",
                    }}>{u.Status || "—"}</span>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 1, background: "var(--border)", borderRadius: 14, overflow: "hidden" }}>
                  {rows.map(r => (
                    <div key={r.label} style={{ display: "flex", justifyContent: "space-between", gap: 14, padding: "14px 16px", background: "var(--white)" }}>
                      <span style={{ fontSize: 13, color: "var(--text-3)", fontWeight: 600, flexShrink: 0 }}>{r.label}</span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", textAlign: "right", wordBreak: "break-word", minWidth: 0 }}>{r.value || "—"}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="drawer__footer">
                <button className="btn btn--primary" style={{ flex: 1 }} onClick={() => { const t = detailTarget; setDetailTarget(null); if (t) openEdit(t); }}>
                  <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                  Tahrirlash
                </button>
                <button className="btn btn--red" style={{ flex: 1 }} onClick={() => { const t = detailTarget; setDetailTarget(null); setDeleteTarget(t); }}>
                  <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                  O&apos;chirish
                </button>
              </div>
            </div>
          </>
        );
      })()}

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="confirm" onClick={e => e.stopPropagation()}>
            <div className="confirm__icon">
              <svg width="24" height="24" fill="none" stroke="#ef4444" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
              </svg>
            </div>
            <h3 className="confirm__title">O&apos;chirishni tasdiqlang</h3>
            <p className="confirm__text">
              <strong>{deleteTarget.Nomi}</strong>{" "}o&apos;chiriladi.
            </p>
            <p className="confirm__text">
              Ishdan ketgan bo&apos;lsa, o&apos;chirmasdan statusini «Nofaol» qiling: o&apos;chirilsa, u kiritgan to&apos;lovlar «Pul ayirish»
              ro&apos;yxatida ko&apos;rinmay qoladi{ochirishOmbori && <>, {ochirishOmbori} omboridagi mahsulot qoldiqlari ham noto&apos;g&apos;ri hisoblanadi</>}.
            </p>
            <div className="confirm__actions">
              <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => setDeleteTarget(null)}>Bekor</button>
              <button className="btn btn--red" style={{ flex: 1 }} onClick={handleDelete} disabled={deleting}>
                {deleting && <span className="spinner" />}
                O&apos;chirish
              </button>
            </div>
          </div>
        </div>
      )}

      {jurnalOchiq && <TelegramJurnali onClose={() => setJurnalOchiq(false)} />}
    </>
  );
}

/* ── Telegram jurnali (faqat Admin) ──────────────────────── */
// Server xotirasidagi oxirgi yuborish urinishlari: /api/telegram/jurnal (lib/telegram-server.ts)
type JurnalYozuv = {
  vaqt: string; agent: string; agentNomi: string; kimga: string; chat: string;
  bot: "shaxsiy" | "asosiy"; ok: boolean; xato?: string; sarlavha: string; qismlar: string; zaxira?: boolean;
  izoh?: string;
};

function TelegramJurnali({ onClose }: { onClose: () => void }) {
  const [yozuvlar, setYozuvlar] = useState<JurnalYozuv[] | null>(null);
  const [xato, setXato] = useState("");
  const [yuklanmoqda, setYuklanmoqda] = useState(true);
  const [faqatXato, setFaqatXato] = useState(false);

  // Effekt ichida sinxron setState yo'q — "yuklanmoqda" boshlang'ich qiymati true; tugma o'zi yoqadi
  const yukla = useCallback(() => {
    fetch("/api/telegram/jurnal", { cache: "no-store" })
      .then(async r => {
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error || "Jurnalni olib bo'lmadi");
        setYozuvlar(Array.isArray(j?.jurnal) ? j.jurnal : []);
        setXato("");
      })
      .catch(e => setXato(e instanceof Error ? e.message : "Tarmoq xatosi"))
      .finally(() => setYuklanmoqda(false));
  }, []);
  useEffect(() => { yukla(); }, [yukla]);

  // "Muammolar": yetmagan, zaxiraga ketgan yoki qayta urinish bilan yetgan xabarlar
  const royxat = (yozuvlar || []).filter(y => !faqatXato || !y.ok || y.zaxira || !!y.izoh);
  const xatolar = (yozuvlar || []).filter(y => !y.ok || y.zaxira || !!y.izoh).length;

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <div className="drawer">
        <div className="drawer__head">
          <button className="drawer__back" onClick={onClose}>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
          <span className="drawer__title">Telegram jurnali</span>
        </div>

        <div className="drawer__body">
          <p style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 12, lineHeight: 1.5 }}>
            Har bir xabar: qachon, qaysi guruhga ketgani va yetib borgani yoki xatosi. Oxirgi 500 ta;
            server qayta ishga tushganda (yangilanishdan keyin) tozalanadi.
          </p>

          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <button className={`btn ${faqatXato ? "btn--outline" : "btn--primary"}`} onClick={() => setFaqatXato(false)}>
              Hammasi{yozuvlar ? ` (${yozuvlar.length})` : ""}
            </button>
            <button className={`btn ${faqatXato ? "btn--primary" : "btn--outline"}`} onClick={() => setFaqatXato(true)}>
              Muammolar{yozuvlar ? ` (${xatolar})` : ""}
            </button>
            <div style={{ flex: 1 }} />
            <button className="btn btn--outline" onClick={() => { setYuklanmoqda(true); yukla(); }} disabled={yuklanmoqda}>
              {yuklanmoqda && <span className="spinner" />}
              Yangilash
            </button>
          </div>

          {xato && <div className="error-box"><p>{xato}</p></div>}

          {!xato && yozuvlar && royxat.length === 0 && (
            <div className="empty">
              <div className="empty__icon">📭</div>
              <p className="empty__title">{faqatXato ? "Muammo yo'q" : "Hali xabar yuborilmagan"}</p>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {royxat.map((y, i) => {
              const holat = !y.ok
                ? { matn: "Yetmadi", bg: "#fef2f2", rang: "#dc2626" }
                : y.zaxira
                  ? { matn: "Asosiy guruhga (zaxira)", bg: "#fffbeb", rang: "#b45309" }
                  : { matn: "Yetdi", bg: "#f0fdf4", rang: "#16a34a" };
              return (
                <div key={i} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "10px 12px", background: "var(--white)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "var(--text-3)", fontWeight: 600 }}>{y.vaqt}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 20, background: holat.bg, color: holat.rang }}>
                      {holat.matn}
                    </span>
                  </div>
                  <p style={{ fontSize: 14, fontWeight: 700, marginTop: 4, wordBreak: "break-word" }}>
                    {y.kimga || y.chat || "—"}
                  </p>
                  <p style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>
                    {y.agentNomi ? `${y.agentNomi} · ` : y.agent ? `${y.agent} · ` : "Asosiy · "}
                    {y.bot === "shaxsiy" ? "shaxsiy bot" : "asosiy bot"}
                    {y.qismlar !== "1/1" ? ` · qism ${y.qismlar}` : ""}
                  </p>
                  {y.sarlavha && (
                    <p style={{ fontSize: 12, color: "var(--text-2)", marginTop: 4, wordBreak: "break-word" }}>{y.sarlavha}</p>
                  )}
                  {y.xato && (
                    <p style={{ fontSize: 12, color: "#dc2626", marginTop: 4, fontWeight: 600, wordBreak: "break-word" }}>{y.xato}</p>
                  )}
                  {y.izoh && (
                    <p style={{ fontSize: 12, color: "#b45309", marginTop: 4, fontWeight: 600, wordBreak: "break-word" }}>
                      ↻ {y.izoh}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

/* ── Telegram bot ──────────────────────── */
// Forma xatosi (saqlash tugmasi o'chadi). Server ham xuddi shunday tekshiradi (/api/sheets).
function telegramXatosi(f: Foydalanuvchi): string {
  const token = String(f.Telegram_Token || "").trim(), chat = String(f.Telegram_Chat || "").trim();
  if (token && !TOKEN_RE.test(token)) return "Bot token formati noto'g'ri (masalan: 123456789:AAH...)";
  if (chat && !CHAT_RE.test(chat)) return "Chat ID noto'g'ri (masalan: 123456789 yoki -1001234567890)";
  if (token && !chat) return "Bot token kiritildi — Chat ID ham kerak («Chat ID'ni topish» tugmasi)";
  return "";
}

type TgChat = { id: string; nomi: string; turi: string };

function TelegramBolimi({ form, setForm, tokenSaqlangan, asosiyBot, xato }: {
  form: Foydalanuvchi;
  setForm: React.Dispatch<React.SetStateAction<Foydalanuvchi>>;
  tokenSaqlangan: boolean;
  asosiyBot: boolean;
  xato: string;
}) {
  const [busy, setBusy]       = useState<"" | "chatlar" | "sinov">("");
  const [chatlar, setChatlar] = useState<TgChat[] | null>(null);
  const [natija, setNatija]   = useState<{ ok: boolean; matn: string } | null>(null);
  const [tokenKor, setTokenKor] = useState(false);

  const chat = String(form.Telegram_Chat || "").trim();
  const yangiToken = String(form.Telegram_Token || "").trim();
  const shaxsiyBot = yangiToken !== "" || tokenSaqlangan;
  const holat = !chat
    ? { rang: "var(--text-3)", matn: "Ulanmagan — bu foydalanuvchi mijozlarining xabarlari asosiy guruhga boradi." }
    : shaxsiyBot
      ? { rang: "#16a34a", matn: "Xabarlar foydalanuvchining shaxsiy boti orqali shu chatga boradi." }
      : { rang: "#16a34a", matn: "Xabarlar asosiy bot orqali shu chatga boradi (shaxsiy bot token kiritilmagan)." };

  async function sorov(amal: "chatlar" | "sinov") {
    setBusy(amal); setNatija(null);
    if (amal === "chatlar") setChatlar(null);
    try {
      const r = await fetch("/api/telegram/sozlama", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ amal, foydalanuvchiId: form.Foydalanuvchi_ID, token: yangiToken, chat, nomi: form.Nomi }),
      });
      const j = await r.json().catch(() => null) as { ok?: boolean; error?: string; bot?: string; chatlar?: TgChat[] } | null;
      if (!r.ok || !j?.ok) { setNatija({ ok: false, matn: j?.error || "Xatolik. Qayta urinib ko'ring." }); return; }
      if (amal === "chatlar") {
        const list = j.chatlar || [];
        setChatlar(list);
        if (list.length === 0) setNatija({ ok: false, matn: `${j.bot || "Bot"}ga hali hech kim yozmagan. Foydalanuvchi botga /start yozsin (guruh bo'lsa — botni guruhga qo'shib, guruhga /start yozing), keyin qayta bosing.` });
      } else {
        setNatija({ ok: true, matn: `Sinov xabari yuborildi (${j.bot || "bot"}). Telegram'ni tekshiring, keyin «Saqlash» ni bosing.` });
      }
    } catch {
      setNatija({ ok: false, matn: "Tarmoq xatosi. Qayta urinib ko'ring." });
    } finally { setBusy(""); }
  }

  return (
    <div className="drawer__section">
      <p className="drawer__section-label">Telegram bot</p>
      <p style={{ fontSize: 12.5, fontWeight: 600, color: holat.rang, marginBottom: 10, lineHeight: 1.45 }}>
        {chat ? "🟢 " : "⚪ "}{holat.matn}
      </p>

      <div className="field">
        <label>Bot token (ixtiyoriy)</label>
        <div style={{ position: "relative" }}>
          <input type={tokenKor ? "text" : "password"} value={form.Telegram_Token} autoComplete="off" spellCheck={false}
            onChange={e => { const v = e.target.value; setForm(p => ({ ...p, Telegram_Token: v })); setChatlar(null); setNatija(null); }}
            placeholder={tokenSaqlangan ? "Saqlangan — o'zgartirmaslik uchun bo'sh qoldiring" : (asosiyBot ? "Bo'sh bo'lsa — asosiy bot ishlatiladi" : "123456789:AAH... (@BotFather'dan)")}
            style={{ paddingRight: 40 }} />
          <button type="button" onClick={() => setTokenKor(v => !v)} title={tokenKor ? "Yashirish" : "Ko'rsatish"}
            style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-3)", padding: 2, fontSize: 15 }}>
            {tokenKor ? "🙈" : "👁"}
          </button>
        </div>
      </div>

      <div className="field">
        <label>Chat ID</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={form.Telegram_Chat} inputMode="numeric" spellCheck={false} style={{ flex: 1, minWidth: 0 }}
            onChange={e => { const v = e.target.value; setForm(p => ({ ...p, Telegram_Chat: v })); setNatija(null); }}
            placeholder="123456789 yoki -1001234567890" />
          <button type="button" className="btn btn--outline" style={{ flexShrink: 0, whiteSpace: "nowrap" }}
            disabled={busy !== "" || (!!yangiToken && !TOKEN_RE.test(yangiToken))} onClick={() => sorov("chatlar")}>
            {busy === "chatlar" && <span className="spinner" />} Chat ID&apos;ni topish
          </button>
        </div>
      </div>

      {chatlar && chatlar.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          <p style={{ fontSize: 12, color: "var(--text-3)" }}>Botga yozgan chatlar — kerakligini tanlang:</p>
          {chatlar.map(c => (
            <button key={c.id} type="button" onClick={() => { setForm(p => ({ ...p, Telegram_Chat: c.id })); setChatlar(null); setNatija(null); }}
              style={{
                display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 12px", borderRadius: 10, textAlign: "left",
                border: `1px solid ${chat === c.id ? "var(--primary)" : "var(--border)"}`, background: "var(--white)", cursor: "pointer",
              }}>
              <span style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nomi}</span>
              <span style={{ fontSize: 11.5, color: "var(--text-3)", flexShrink: 0 }}>{c.turi} · {c.id}</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn--outline" disabled={busy !== "" || !!xato || !CHAT_RE.test(chat)} onClick={() => sorov("sinov")}>
          {busy === "sinov" && <span className="spinner" />} Sinab ko&apos;rish
        </button>
        {(chat || shaxsiyBot) && (
          <button type="button" className="btn btn--outline" style={{ color: "var(--red, #dc2626)" }} disabled={busy !== ""}
            onClick={() => { setForm(p => ({ ...p, Telegram_Chat: "", Telegram_Token: "" })); setChatlar(null);
              setNatija({ ok: true, matn: "Bot uziladi — «Saqlash» ni bosing." }); }}>
            Botni uzish
          </button>
        )}
      </div>

      {(xato || natija) && (
        <p style={{ fontSize: 12.5, fontWeight: 600, marginTop: 8, lineHeight: 1.45, color: xato || !natija?.ok ? "var(--red, #dc2626)" : "#16a34a" }}>
          {xato || natija?.matn}
        </p>
      )}

      <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 10, lineHeight: 1.5 }}>
        1) @BotFather&apos;da bot yarating va tokenini kiriting (kiritilmasa — asosiy bot ishlatiladi).<br />
        2) Foydalanuvchi botga /start yozsin yoki botni guruhga qo&apos;shib, guruhga /start yozing.<br />
        3) «Chat ID&apos;ni topish» → chatni tanlang → «Sinab ko&apos;rish» → «Saqlash».
      </p>
    </div>
  );
}

/* ── Ko'rinadigan oynalar ──────────────── */
// Admin foydalanuvchiga qaysi oynalar (menyu bo'limlari) ko'rinishini belgilaydi (lib/oynalar.ts).
// tanlov: null — lavozim bo'yicha standart; massiv — qo'lda belgilangan. Birinchi bosishda standart ro'yxat
// olinadi va bosilgan oyna unga qo'shiladi yoki undan olib tashlanadi.
function OynalarBolimi({ lavozim, tanlov, setTanlov, bosh }: {
  lavozim: string;
  tanlov: string[] | null;
  setTanlov: (v: string[] | null) => void;
  bosh: boolean;
}) {
  // Admin va Admin2 ochiq oynalarda BARCHA ma'lumotni ko'radi — "⚠ cheklov yo'q" belgisi ularga ma'nosiz
  const admin = boshAdminmi(lavozim);
  const admin2 = lavozim === ADMIN2;
  const adminRol = admin || admin2;
  const joriy: readonly string[] = tanlov ?? standartOynalar(lavozim);
  const bosish = (href: string) => {
    const next = joriy.includes(href) ? joriy.filter(x => x !== href) : [...joriy, href];
    setTanlov(BERILADIGAN_OYNALAR.map(o => o.href).filter(h => next.includes(h)));
  };
  const umumiyTanlangan = !adminRol && BERILADIGAN_OYNALAR.some(o => o.umumiy && joriy.includes(o.href));
  return (
    <div className="drawer__section">
      <p className="drawer__section-label">Ko&apos;rinadigan oynalar</p>
      <div className="pill-group">
        {BERILADIGAN_OYNALAR.map(o => (
          <button key={o.href} type="button"
            className={`pill ${joriy.includes(o.href) ? "pill--active" : ""}`}
            title={o.umumiy && !adminRol ? "Bu oynada foydalanuvchi bo'yicha cheklov yo'q — kompaniyaning barcha ma'lumoti ko'rinadi" : undefined}
            onClick={() => bosish(o.href)}>
            {o.label}{o.umumiy && !adminRol ? " ⚠" : ""}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: bosh ? "var(--red, #dc2626)" : "var(--text-3)", fontWeight: bosh ? 600 : 400, marginTop: 8, lineHeight: 1.45 }}>
        {bosh
          ? admin ? "Kamida bitta oyna tanlang." : "Kamida bitta oyna tanlang. Kirishni butunlay yopish uchun — Status: Nofaol."
          : tanlov === null
            ? adminRol ? "Hozir Foydadan tashqari barcha oynalar ochiq. Yashirish yoki ochish uchun oynani bosing."
              : "Lavozim bo'yicha standart oynalar. O'zgartirish uchun oynani bosing."
            : `${tanlov.length} ta oyna tanlangan — foydalanuvchi faqat shularni ko'radi.`}
        {tanlov !== null && (
          <button type="button" onClick={() => setTanlov(null)}
            style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: "var(--primary)", background: "none", cursor: "pointer", padding: 0 }}>
            Standartga qaytarish
          </button>
        )}
      </p>
      {admin2 && (
        <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 6, lineHeight: 1.45 }}>
          Admin2 ochiq oynalarda Adminning ma&apos;lumotini ko&apos;radi va u bilan ishlaydi: mijozlar, sotuvlar, to&apos;lovlar, kassalar.
          «Foydalanuvchi» oynasi unga hech qachon ochilmaydi. Umumiy kassa va qarzdorlik Bosh sahifada ham ko&apos;rinadi: kerak bo&apos;lmasa, uni ham yashiring.
        </p>
      )}
      {admin && (
        <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 6, lineHeight: 1.45 }}>
          Admin faqat belgilangan oynalarni ko&apos;radi. «Foydalanuvchi» oynasi unga har doim ochiq: oynalarni keyin ham shu yerda o&apos;zgartirish mumkin.
        </p>
      )}
      <p style={{ fontSize: 12, color: "var(--text-3)", marginTop: 6, lineHeight: 1.45 }}>
        «Foyda» faqat belgilangan foydalanuvchiga ochiladi. Belgilanmaganlar foyda raqamlarini Bosh sahifa, Statistika va sotuv sahifasida ham ko&apos;rmaydi.
      </p>
      {umumiyTanlangan && (
        <p style={{ fontSize: 12, color: "#b45309", marginTop: 6, lineHeight: 1.45 }}>
          ⚠ belgili oynalarda foydalanuvchi bo&apos;yicha cheklov yo&apos;q: kompaniyaning barcha ma&apos;lumoti ko&apos;rinadi va o&apos;zgartirish mumkin.
        </p>
      )}
    </div>
  );
}

/* ── Field ─────────────────────────────── */
function Field({ label, value, onChange, placeholder, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; autoFocus?: boolean;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <input value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} autoFocus={autoFocus} />
    </div>
  );
}

/* ── User Row ──────────────────────────── */
function UserRow({ user: u, isMobile, omborNomi, onView, onEdit, onDelete }: {
  user: Foydalanuvchi; isMobile: boolean; omborNomi: string; onView: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const initials = String(u.Nomi || "?").split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const isActive = u.Status === "Faol";

  // ── Mobil — toza karta (bosilganda detail ochiladi) ──
  if (isMobile) {
    return (
      <div onClick={onView} style={{
        display: "flex", alignItems: "center", gap: 12, padding: "12px 14px",
        background: "var(--white)", borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-sm)", cursor: "pointer",
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: "50%", background: "var(--primary)", color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, flexShrink: 0,
        }}>{initials}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.Nomi || "—"}</p>
          {(u.Pochta || u.Telefon) && (
            <p style={{ fontSize: 12, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>{u.Pochta || u.Telefon}</p>
          )}
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 7 }}>
            <LavozimBadge lavozim={u.Lavozim} />
            <span style={{
              fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
              background: isActive ? "#f0fdf4" : "#fef2f2", color: isActive ? "#16a34a" : "#dc2626",
            }}>{u.Status || "—"}</span>
            {omborNomi && (
              <span style={{
                fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                background: "var(--bg)", color: "var(--text-2)", maxWidth: 160,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>{omborNomi}</span>
            )}
          </div>
        </div>
        <svg width="18" height="18" fill="none" stroke="var(--text-3)" viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7"/>
        </svg>
      </div>
    );
  }

  // ── Desktop — jadval qatori (bosilganda detail) ──
  return (
    <div className="list-card" style={{ cursor: "pointer" }} onClick={onView}>
      {/* Avatar */}
      <div style={{
        width: 56, height: 72, flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <div style={{
          width: 40, height: 40, borderRadius: "50%",
          background: "var(--primary)", color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 13, fontWeight: 700,
        }}>{initials}</div>
      </div>

      {/* Ism + pochta */}
      <div className="list-card__name">
        <p>{u.Nomi || "—"}</p>
        <span>{u.Pochta || u.Telefon || ""}</span>
      </div>

      {/* Lavozim */}
      <div className="list-card__col">
        <LavozimBadge lavozim={u.Lavozim} />
      </div>

      {/* Ombor */}
      <div className="list-card__col">
        <p title={omborNomi || undefined} style={{ fontSize: 13, color: "var(--text-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
          {omborNomi || "—"}
        </p>
      </div>

      {/* Status */}
      <div className="list-card__col">
        <span style={{
          fontSize: 12, fontWeight: 600, padding: "4px 12px", borderRadius: 20,
          background: isActive ? "#f0fdf4" : "#fef2f2",
          color: isActive ? "#16a34a" : "#dc2626",
        }}>{u.Status || "—"}</span>
      </div>

      {/* Amallar */}
      <div className="list-card__actions">
        <button className="icon-btn icon-btn--blue" onClick={e => { e.stopPropagation(); onEdit(); }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
          </svg>
        </button>
        <button className="icon-btn icon-btn--red" onClick={e => { e.stopPropagation(); onDelete(); }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
          </svg>
        </button>
      </div>
    </div>
  );
}
