"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, CHIQISH_SABABI_KEY } from "@/lib/AuthContext";
import { birinchiOyna } from "@/lib/auth";

const SABAB_MATNI: Record<string, string> = {
  parol: "Parolingiz o'zgartirildi — barcha qurilmalardan chiqarildingiz. Yangi parol bilan qaytadan kiring.",
  nofaol: "Hisobingiz nofaol qilingan. Administrator bilan bog'laning.",
  sessiya: "Sessiya tugadi. Qaytadan kiring.",
};

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();

  // Nima uchun tizimdan chiqarilgani (AuthContext yozadi). Sahifa auth yuklanguncha hech narsa chizmaydi,
  // shuning uchun bu yerda sessionStorage'dan o'qish gidratsiya farqini keltirmaydi.
  const [chiqish] = useState<{ sabab?: string; pochta?: string } | null>(() => {
    if (typeof window === "undefined") return null;
    try { return JSON.parse(sessionStorage.getItem(CHIQISH_SABABI_KEY) || "null"); } catch { return null; }
  });
  const xabar = chiqish ? (SABAB_MATNI[chiqish.sabab || ""] || SABAB_MATNI.sessiya) : "";

  const [pochta, setPochta] = useState(() => (chiqish?.pochta && chiqish.pochta.includes("@") ? chiqish.pochta : ""));
  const [parol, setParol]   = useState("");
  const [showP, setShowP]   = useState(false);
  const [error, setError]   = useState("");
  const [busy, setBusy]     = useState(false);

  // Kirgan foydalanuvchi — o'ziga ochiq birinchi oynaga (Bosh sahifa yopiq bo'lishi mumkin — lib/oynalar.ts).
  // Muvaffaqiyatli kirishda ham shu ishlaydi (login() user'ni o'rnatadi).
  useEffect(() => {
    if (!loading && user) router.replace(birinchiOyna(user) ?? "/");
  }, [user, loading, router]);

  // Xabar bir marta ko'rsatiladi — sahifa yangilansa qayta chiqmaydi
  useEffect(() => { try { sessionStorage.removeItem(CHIQISH_SABABI_KEY); } catch { /* */ } }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pochta || !parol) { setError("Login va parolni kiriting"); return; }
    setBusy(true); setError("");
    const err = await login(pochta, parol);
    if (err) { setError(err); setBusy(false); }
    // Muvaffaqiyatli — yo'naltirishni yuqoridagi effekt qiladi (yangi user bilan, o'ziga ochiq oynaga)
  }

  if (loading) return null;

  return (
    <>
      <style>{`
        @keyframes teaDrift {
          0%   { transform: translate(0,0) scale(1); }
          50%  { transform: translate(30px,-26px) scale(1.12); }
          100% { transform: translate(0,0) scale(1); }
        }
        @keyframes teaLeaf {
          0%   { transform: translateY(0) rotate(0deg); }
          50%  { transform: translateY(-16px) rotate(12deg); }
          100% { transform: translateY(0) rotate(0deg); }
        }
      `}</style>
    <div style={{
      minHeight: "100vh", position: "relative", overflow: "hidden",
      display: "flex", alignItems: "center", justifyContent: "center",
      background: "linear-gradient(135deg, #eef6ee 0%, #e6f1e8 45%, #f5efe2 100%)",
    }}>
      {/* Choy ranglaridagi harakatlanuvchi yumshoq doiralar */}
      <div style={{ position:"absolute", width:340, height:340, top:-80, left:-60, borderRadius:"50%", background:"radial-gradient(circle, rgba(122,176,108,.40), transparent 70%)", filter:"blur(8px)", animation:"teaDrift 14s ease-in-out infinite" }} />
      <div style={{ position:"absolute", width:300, height:300, bottom:-70, right:-50, borderRadius:"50%", background:"radial-gradient(circle, rgba(212,165,116,.38), transparent 70%)", filter:"blur(8px)", animation:"teaDrift 18s ease-in-out infinite reverse" }} />
      <div style={{ position:"absolute", width:240, height:240, top:"42%", right:"12%", borderRadius:"50%", background:"radial-gradient(circle, rgba(99,170,140,.30), transparent 70%)", filter:"blur(10px)", animation:"teaDrift 22s ease-in-out infinite" }} />
      {/* Suzuvchi choy barglari */}
      <svg style={{ position:"absolute", top:"17%", left:"14%", opacity:.5, animation:"teaLeaf 7s ease-in-out infinite" }} width="34" height="34" viewBox="0 0 24 24" fill="#5f9e6b"><path d="M4 20s2-9 9-13c4-2 7-3 7-3s-1 3-3 7c-4 9-13 9-13 9z"/></svg>
      <svg style={{ position:"absolute", bottom:"21%", left:"22%", opacity:.45, animation:"teaLeaf 9s ease-in-out infinite 1s" }} width="26" height="26" viewBox="0 0 24 24" fill="#7ab06c"><path d="M4 20s2-9 9-13c4-2 7-3 7-3s-1 3-3 7c-4 9-13 9-13 9z"/></svg>
      <svg style={{ position:"absolute", top:"30%", right:"9%", opacity:.4, animation:"teaLeaf 8s ease-in-out infinite .5s" }} width="30" height="30" viewBox="0 0 24 24" fill="#9bbf86"><path d="M4 20s2-9 9-13c4-2 7-3 7-3s-1 3-3 7c-4 9-13 9-13 9z"/></svg>
      <div style={{
        position: "relative", zIndex: 1,
        width: "100%", maxWidth: 400, padding: "0 20px",
        animation: "fadeIn .3s ease",
      }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{
            width: 52, height: 52, borderRadius: 16,
            background: "linear-gradient(135deg, #2f81f7, #1f6feb)",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 8px 24px rgba(47,129,247,.4)",
            marginBottom: 16,
          }}>
            <svg width="28" height="28" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              {/* Choy piyolasi (tea cup) + bug' */}
              <path d="M18 8h1a3 3 0 010 6h-1"/>
              <path d="M4 8h14v6a5 5 0 01-5 5H9a5 5 0 01-5-5V8z"/>
              <path d="M7 1.5c-.6 1 .6 1.6 0 2.6M11 1.5c-.6 1 .6 1.6 0 2.6M15 1.5c-.6 1 .6 1.6 0 2.6"/>
            </svg>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: "var(--text)", marginBottom: 6 }}>
            Musaffo Tea
          </h1>
          <p style={{ fontSize: 13, color: "var(--text-2)" }}>Boshqaruv tizimiga kirish</p>
        </div>

        {/* Card */}
        <div style={{
          background: "var(--white)",
          border: "1px solid var(--border-2)",
          borderRadius: 20,
          padding: "28px 28px",
          boxShadow: "0 12px 36px rgba(30,64,124,.16)",
        }}>
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 18 }}>

            {/* Tizimdan chiqarilish sababi (masalan, parol boshqa qurilmada o'zgartirilgan) */}
            {xabar && !error && (
              <div style={{
                padding: "10px 14px", borderRadius: 10,
                background: "#fffbeb", border: "1px solid #fcd34d",
                fontSize: 13, color: "#92400e", fontWeight: 600, lineHeight: 1.45,
              }}>
                {xabar}
              </div>
            )}

            {/* Login */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>
                Login (pochta)
              </label>
              <input
                type="email"
                value={pochta}
                onChange={e => setPochta(e.target.value)}
                placeholder="email@example.com"
                autoFocus
                style={{
                  width: "100%", padding: "11px 14px",
                  background: "var(--bg-2)", border: "1px solid var(--border-2)",
                  borderRadius: 10, color: "var(--text)", fontSize: 14, outline: "none",
                  transition: "border-color .15s, box-shadow .15s",
                }}
                onFocus={e => { e.target.style.borderColor = "var(--primary)"; e.target.style.boxShadow = "0 0 0 3px var(--primary-glow)"; }}
                onBlur={e  => { e.target.style.borderColor = "var(--border-2)"; e.target.style.boxShadow = "none"; }}
              />
            </div>

            {/* Parol */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>
                Parol
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type={showP ? "text" : "password"}
                  value={parol}
                  onChange={e => setParol(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    width: "100%", padding: "11px 44px 11px 14px",
                    background: "var(--bg-2)", border: "1px solid var(--border-2)",
                    borderRadius: 10, color: "var(--text)", fontSize: 14, outline: "none",
                    transition: "border-color .15s, box-shadow .15s",
                  }}
                  onFocus={e => { e.target.style.borderColor = "var(--primary)"; e.target.style.boxShadow = "0 0 0 3px var(--primary-glow)"; }}
                  onBlur={e  => { e.target.style.borderColor = "var(--border-2)"; e.target.style.boxShadow = "none"; }}
                />
                <button type="button" onClick={() => setShowP(s => !s)} style={{
                  position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
                  color: "var(--text-3)", transition: "color .15s",
                }}
                onMouseEnter={e => (e.currentTarget.style.color = "var(--text)")}
                onMouseLeave={e => (e.currentTarget.style.color = "var(--text-3)")}>
                  {showP
                    ? <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>
                    : <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                  }
                </button>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div style={{
                padding: "10px 14px", borderRadius: 10,
                background: "var(--red-bg)", border: "1px solid rgba(248,81,73,.3)",
                fontSize: 13, color: "var(--red)", fontWeight: 600,
              }}>
                {error}
              </div>
            )}

            {/* Submit */}
            <button type="submit" disabled={busy} style={{
              width: "100%", padding: "12px",
              background: busy ? "var(--border-2)" : "linear-gradient(135deg, #2f81f7, #1f6feb)",
              color: busy ? "var(--text-3)" : "#fff",
              borderRadius: 10, fontSize: 15, fontWeight: 700,
              cursor: busy ? "not-allowed" : "pointer",
              transition: "all .2s",
              boxShadow: busy ? "none" : "0 4px 16px rgba(47,129,247,.4)",
              transform: "translateY(0)",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
            onMouseEnter={e => { if (!busy) e.currentTarget.style.transform = "translateY(-1px)"; }}
            onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; }}>
              {busy
                ? <><span className="spinner" style={{ borderTopColor: "var(--text-2)", borderColor: "var(--border)" }}/> Kirilmoqda...</>
                : "Kirish"
              }
            </button>
          </form>
        </div>

        <p style={{ textAlign: "center", marginTop: 20, fontSize: 12, color: "var(--text-3)" }}>
          Parolni unutdingizmi? Administrator bilan bog&apos;laning.
        </p>
      </div>
    </div>
    </>
  );
}
