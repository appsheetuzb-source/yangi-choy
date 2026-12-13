"use client";
import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { adminKabi, egaIdlari, type AuthUser } from "./auth";

/**
 * Ro'yxat sahifasi ochilganda agent filtri "o'ziniki"ga tanlanadi (lib/auth.ts egaIdlari) — qatorlar darhol ko'rinadi;
 * Admin2 ga Adminniki ham. Sahifa ochiq turganda "o'ziniki" ro'yxati o'zgarsa (Admin2 qo'shildi, o'chirildi yoki lavozimi
 * almashdi), filtr faqat foydalanuvchi unga TEGMAGAN bo'lsa yangilanadi. Agent filtri yo'q lavozimda (Sotuvchi...) — har doim.
 */
export function useEgaFiltri(user: AuthUser | null, setFiltr: Dispatch<SetStateAction<string[]>>): void {
  const kalit = egaIdlari(user).join(",");
  const filtrBor = adminKabi(user);
  const oldingi = useRef("");
  useEffect(() => {
    if (!kalit) return;
    const eski = oldingi.current;
    oldingi.current = kalit;
    setFiltr(p => (!eski || !filtrBor || p.join(",") === eski ? kalit.split(",") : p));
  }, [kalit, filtrBor, setFiltr]);
}
