import { NextResponse } from "next/server";
import { getSheetData } from "@/lib/sheets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Deploy smoke test (GitHub Actions) uchun OCHIQ tekshiruv: server va baza ishlayaptimi.
// Ma'lumot qaytarmaydi — faqat {ok} va build versiyasi {v}. Kurs jadvali 5 daqiqa keshlanadi, shuning uchun
// ko'p so'rov bazaga yuk bermaydi (deploydan keyingi birinchi so'rov esa haqiqatan bazadan o'qiydi).
export async function GET() {
  let ok = false;
  try { ok = ((await getSheetData("Kurs")).headers || []).length > 0; } catch { ok = false; }
  // v — shu deployning versiyasi (next.config.ts NEXT_PUBLIC_VERSIYA): brauzerdagi eski nusxa buni o'zinikiga solishtiradi
  return NextResponse.json({ ok, v: process.env.NEXT_PUBLIC_VERSIYA || "" }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
