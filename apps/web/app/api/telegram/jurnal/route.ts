import { NextRequest, NextResponse } from "next/server";
import { sessiyaTalab, adminmi } from "@/lib/sessiya-server";
import { telegramJurnali } from "@/lib/telegram-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Telegram jurnali (FAQAT Admin): oxirgi yuborish urinishlari — qachon, kimga, yetdimi yoki xatosi.
// Xotirada saqlanadi (server qayta ishga tushsa — tozalanadi). Xabar matni emas, faqat sarlavhasi.
export async function GET(req: NextRequest) {
  const s = await sessiyaTalab(req);
  if ("javob" in s) return s.javob;
  if (!adminmi(s.u)) return NextResponse.json({ error: "Faqat Admin" }, { status: 403 });
  return NextResponse.json({ jurnal: telegramJurnali() }, { headers: { "Cache-Control": "no-store" } });
}
