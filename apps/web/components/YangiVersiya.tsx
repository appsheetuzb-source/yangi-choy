"use client";
// Dastur yangilangan (yangi deploy), lekin telefonda/brauzerda eski nusxa ochiq qolgan bo'lsa — «Dastur yangilandi» taklifi.
// O'rnatilgan ilova kunlab qayta yuklanmay turishi mumkin: shunda yangi tuzatishlar (masalan to'lov tahririda «Mijoz»
// maydoni) ko'rinmay qolardi. Ilova oldinga chiqqanda va har 10 daqiqada /api/health dagi versiya solishtiriladi.
// Avtomatik qayta yuklanmaydi — ochiq formadagi kiritilgan ma'lumot yo'qolmasin; foydalanuvchi o'zi bosadi.
import { useEffect, useState } from "react";

export default function YangiVersiya() {
  const [bor, setBor] = useState(false);
  useEffect(() => {
    const joriy = process.env.NEXT_PUBLIC_VERSIYA;   // build paytida yozilgan (next.config.ts)
    if (!joriy) return;                             // lokal build — versiya yo'q
    let oxirgi = 0, tirik = true;
    const tekshir = async () => {
      if (document.visibilityState !== "visible" || Date.now() - oxirgi < 60_000) return;
      oxirgi = Date.now();
      try {
        const j = await (await fetch("/api/health", { cache: "no-store" })).json() as { v?: string };
        if (tirik && j?.v && j.v !== joriy) setBor(true);
      } catch { /* tarmoq yo'q — keyingi safar */ }
    };
    void tekshir();
    const t = setInterval(tekshir, 10 * 60_000);
    document.addEventListener("visibilitychange", tekshir);
    window.addEventListener("focus", tekshir);
    return () => { tirik = false; clearInterval(t); document.removeEventListener("visibilitychange", tekshir); window.removeEventListener("focus", tekshir); };
  }, []);
  if (!bor) return null;
  return (
    <div role="status" data-yangi-versiya=""
      style={{ position: "fixed", top: "max(10px, env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", zIndex: 2000,
        display: "flex", alignItems: "center", gap: 10, padding: "8px 8px 8px 14px", borderRadius: 24, background: "#1e3a8a", color: "#fff",
        boxShadow: "0 6px 20px rgba(15,42,76,.35)", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", maxWidth: "calc(100vw - 20px)" }}>
      <span>Dastur yangilandi</span>
      <button onClick={() => window.location.reload()}
        style={{ border: "none", borderRadius: 18, padding: "6px 14px", background: "#fff", color: "#1e3a8a", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>
        Yangilash
      </button>
    </div>
  );
}
