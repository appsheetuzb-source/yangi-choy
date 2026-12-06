// Telegram'ga SERVER tomonidan xabar yuborish — /api/telegram va cron (muhlat eslatmasi) uchun umumiy.
// Yo'naltirish:
// - Default: .env.local dagi TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (asosiy guruh).
// - Agar `agent` (Foydalanuvchi_ID) berilsa va o'sha foydalanuvchiga Telegram_Chat belgilangan bo'lsa —
//   xabar o'sha chatga boradi: Telegram_Token ham bo'lsa — foydalanuvchining O'Z boti orqali,
//   bo'lmasa — asosiy bot orqali. Bot Foydalanuvchilar oynasida ulanadi (/api/telegram/sozlama).
//   Chat belgilanmagan foydalanuvchining xabarlari asosiy guruhga boradi.
import { getSheetData } from "./sheets";
import { TOKEN_RE, CHAT_RE } from "./telegram-format";
export { TOKEN_RE, CHAT_RE };

// Telegram bitta xabar chegarasi 4096 belgi — zaxira bilan
export const MAX_UZUNLIK = 3800;

type Manzil = {
  token: string; chatId: string;
  agentChati: boolean;          // foydalanuvchining o'z chati (asosiy guruh emas)
  bot: "shaxsiy" | "asosiy";
  agentNomi: string;
};

function asosiyManzil(): Manzil | null {
  const token = process.env.TELEGRAM_BOT_TOKEN || "", chatId = process.env.TELEGRAM_CHAT_ID || "";
  return token && chatId ? { token, chatId, agentChati: false, bot: "asosiy", agentNomi: "" } : null;
}

async function manzil(agentId?: string): Promise<Manzil | null> {
  const asosiy = asosiyManzil();
  const id = String(agentId || "").trim();
  if (id) {
    try {
      const fRes = await getSheetData("Foydalanuvchi");
      const u = (fRes.data as Record<string, string>[]).find(
        (x) => String(x.Foydalanuvchi_ID || "").trim() === id,
      );
      const t = String(u?.Telegram_Token || "").trim();
      const c = String(u?.Telegram_Chat || "").trim();
      const agentNomi = String(u?.Nomi || "").trim();
      if (c && CHAT_RE.test(c)) {                  // agentning o'z chati/guruhi
        const shaxsiy = !!t && TOKEN_RE.test(t);   // o'z boti; bo'lmasa — asosiy bot
        const token = shaxsiy ? t : (asosiy?.token || "");
        if (token) return { token, chatId: c, agentChati: true, bot: shaxsiy ? "shaxsiy" : "asosiy", agentNomi };
      }
      if (asosiy) return { ...asosiy, agentNomi };
    } catch { /* sozlanmagan bo'lsa default'ga tushamiz */ }
  }
  return asosiy;
}

// ── Telegram jurnali: har bir yuborish urinishi (admin Foydalanuvchilar sahifasida ko'radi) ──
// Xotirada oxirgi 500 ta (bitta PM2 jarayoni); server qayta ishga tushsa tozalanadi. Xatolar PM2 logiga ham yoziladi.
export interface JurnalYozuv {
  vaqt: string;          // Toshkent vaqti
  agent: string;         // Foydalanuvchi_ID ("" — asosiy/cron)
  agentNomi: string;
  kimga: string;         // chat nomi (Telegram javobidan) yoki ID
  chat: string;
  bot: "shaxsiy" | "asosiy";
  ok: boolean;
  xato?: string;
  sarlavha: string;      // xabarning birinchi qatori + mijoz
  qismlar: string;       // "1/1"
  zaxira?: boolean;      // foydalanuvchi guruhiga yetmagani uchun asosiy guruhga yuborilgan
}
const JURNAL_MAX = 500;
const g = globalThis as unknown as { __tgJurnal?: JurnalYozuv[] };
const JURNAL: JurnalYozuv[] = (g.__tgJurnal ||= []);

function jurnalga(y: JurnalYozuv) {
  JURNAL.push(y);
  if (JURNAL.length > JURNAL_MAX) JURNAL.splice(0, JURNAL.length - JURNAL_MAX);
  if (!y.ok) console.error("[telegram] yuborilmadi:", JSON.stringify(y));
}
/** Eng yangisi birinchi */
export function telegramJurnali(): JurnalYozuv[] { return [...JURNAL].reverse(); }

function toshkentVaqti(): string {
  return new Date().toLocaleString("ru-RU", { timeZone: "Asia/Tashkent", hour12: false }).replace(",", "");
}
function sarlavhaOl(qismlar: string[]): string {
  const qatorlar = (qismlar[0] || "").split("\n").map(s => s.trim()).filter(Boolean);
  const mijoz = qatorlar.find(s => s.startsWith("👤"));
  return [qatorlar[0] || "", mijoz && mijoz !== qatorlar[0] ? mijoz : ""].filter(Boolean).join(" · ").slice(0, 140);
}

type TgApiJavob = { ok?: boolean; result?: unknown; error_code?: number; description?: string } | null;

/** Telegram Bot API chaqiruvi (token TOKEN_RE dan o'tgan bo'lishi SHART). Tarmoq xatosida null. */
export async function tgApi(token: string, metod: string, body?: Record<string, unknown>): Promise<TgApiJavob> {
  if (!TOKEN_RE.test(token)) return { ok: false, error_code: 401, description: "Unauthorized" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${metod}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(15_000),
    });
    return (await r.json().catch(() => null)) as TgApiJavob;
  } catch { return null; }
}

/** Telegram xatosini foydalanuvchiga tushunarli matnga aylantirish */
export function tgXatoMatni(j: TgApiJavob): string {
  if (!j) return "Telegram bilan bog'lanib bo'lmadi. Qayta urinib ko'ring.";
  const d = String(j.description || "");
  if (j.error_code === 401 || j.error_code === 404) return "Bot token noto'g'ri (BotFather bergan tokenni to'liq nusxalang).";
  if (/chat not found/i.test(d)) return "Chat topilmadi: foydalanuvchi botga /start yozmagan yoki bot guruhga qo'shilmagan.";
  if (/blocked|kicked|not a member|deactivated/i.test(d)) return "Bot bloklangan yoki guruhdan chiqarilgan — botni qayta qo'shing / /start yozing.";
  if (/conflict|webhook/i.test(d)) return "Bu botga webhook o'rnatilgan — chatlar ro'yxatini olib bo'lmaydi. Chat ID'ni qo'lda kiriting.";
  return "Telegram rad etdi: " + (d || "noma'lum xato");
}

/** Uzun matnni qator chegarasidan bo'laklarga ajratadi (har biri `max` dan oshmaydi) */
export function bolakla(text: string, max = MAX_UZUNLIK): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    const qism = line.length > max ? line.slice(0, max) : line;
    if (cur && cur.length + 1 + qism.length > max) { out.push(cur); cur = qism; }
    else cur = cur ? cur + "\n" + qism : qism;
  }
  if (cur) out.push(cur);
  return out;
}

type TgJavob = {
  ok?: boolean; error_code?: number; description?: string; parameters?: { retry_after?: number };
  result?: { chat?: { title?: string; username?: string; first_name?: string } };
} | null;

/** Bitta xabar. 429 (flood control) da Telegram aytgan vaqtni (≤30 s) kutib BIR marta qayta urinadi.
 *  Tarmoq xatosida qayta urinmaydi — javob yo'qolgan bo'lsa xabar ikki marta ketib qolmasin.
 *  Telegram 20 s ichida javob bermasa — kutish to'xtatiladi (so'rov osilib qolmasin). */
async function bittaYubor(m: Manzil, text: string): Promise<{ ok: boolean; data: TgJavob; error?: string }> {
  for (let urinish = 0; urinish < 2; urinish++) {
    let data: TgJavob = null;
    try {
      const r = await fetch(`https://api.telegram.org/bot${m.token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: m.chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(20_000),
      });
      data = (await r.json().catch(() => null)) as TgJavob;
    } catch (e) {
      const vaqt = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      return { ok: false, data: null, error: vaqt ? "Telegram 20 soniyada javob bermadi" : `Tarmoq xatosi: ${e instanceof Error ? e.message : e}` };
    }
    if (data?.ok === true) return { ok: true, data };
    if (data?.error_code === 429 && urinish === 0) {
      const s = Math.min(30, Math.max(1, Number(data.parameters?.retry_after) || 1));
      await new Promise(res => setTimeout(res, s * 1000));
      continue;
    }
    return { ok: false, data, error: data ? tgXatoMatni(data) : "Telegram javobi o'qilmadi" };
  }
  return { ok: false, data: null, error: "Telegram rad etdi" };
}

export interface TgNatija {
  ok: boolean;
  error?: string;
  data?: unknown;
  yuborildi?: number;   // nechta qism yetkazildi
  jami?: number;        // jami qismlar
  zaxira?: boolean;     // foydalanuvchi guruhiga yetmadi — asosiy guruhga yuborildi
}

function chatNomi(d: TgJavob, m: Manzil): string {
  const c = d?.result?.chat;
  return String(c?.title || (c?.username ? "@" + c.username : "") || c?.first_name || m.chatId);
}

/**
 * Oddiy matn (parse_mode yo'q). `text` massiv bo'lsa — har element alohida xabar (chaqiruvchi o'zi
 * bo'lgan); bitta uzun matn bo'lsa qator chegarasidan bo'linadi. Birinchi o'tmagan qismda to'xtaydi
 * va nechta qism yetkazilganini qaytaradi.
 * Foydalanuvchining o'z guruhiga yetmasa — yetkazilmagan qismlar ogohlantirish bilan ASOSIY guruhga
 * yuboriladi (xabar yo'qolmasin). Har urinish Telegram jurnaliga yoziladi.
 */
export async function telegramYuborServer(text: string | string[], agentId?: string): Promise<TgNatija> {
  const qismlar = (Array.isArray(text) ? text : [text]).flatMap(t => (t ? bolakla(t) : []));
  if (qismlar.length === 0) return { ok: false, error: "text yo'q" };
  const agent = String(agentId || "").trim();
  const sarlavha = sarlavhaOl(qismlar);
  const jami = qismlar.length;
  const m = await manzil(agent);
  // Sozlanmagan bo'lsa jim qaytamiz — chaqiruvchi amalni buzmaslik uchun
  if (!m) {
    jurnalga({ vaqt: toshkentVaqti(), agent, agentNomi: "", kimga: "—", chat: "", bot: "asosiy", ok: false,
      xato: "Telegram sozlanmagan (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID yo'q)", sarlavha, qismlar: `0/${jami}` });
    return { ok: false, error: "Telegram sozlanmagan", yuborildi: 0, jami };
  }

  let oxirgi: TgJavob = null;
  let i = 0;
  let xato = "";
  for (; i < jami; i++) {
    const r = await bittaYubor(m, qismlar[i]);
    if (!r.ok) { xato = r.error || "Telegram rad etdi"; break; }
    oxirgi = r.data;
  }
  jurnalga({
    vaqt: toshkentVaqti(), agent, agentNomi: m.agentNomi, kimga: chatNomi(oxirgi, m), chat: m.chatId, bot: m.bot,
    ok: i === jami, ...(i < jami ? { xato } : {}), sarlavha, qismlar: `${i}/${jami}`,
  });
  if (i === jami) return { ok: true, data: oxirgi, yuborildi: jami, jami };

  // Zaxira: foydalanuvchi guruhi o'rniga asosiy guruh (faqat yetkazilmagan qismlar)
  const asosiy = asosiyManzil();
  if (m.agentChati && asosiy && asosiy.chatId !== m.chatId) {
    const kim = m.agentNomi || agent;
    const ogoh = `⚠️ «${kim}» guruhiga yuborib bo'lmadi: ${xato.slice(0, 200)}\n\n`;
    const qolgan = qismlar.slice(i);
    let k = 0;
    let zOxirgi: TgJavob = null;
    let zXato = "";
    for (; k < qolgan.length; k++) {
      const r = await bittaYubor(asosiy, (k === 0 ? ogoh : "") + qolgan[k]);
      if (!r.ok) { zXato = r.error || "Telegram rad etdi"; break; }
      zOxirgi = r.data;
    }
    jurnalga({
      vaqt: toshkentVaqti(), agent, agentNomi: m.agentNomi, kimga: chatNomi(zOxirgi, asosiy), chat: asosiy.chatId, bot: "asosiy",
      ok: k === qolgan.length, ...(k < qolgan.length ? { xato: zXato } : {}), sarlavha,
      qismlar: `${k}/${qolgan.length}`, zaxira: true,
    });
    if (k === qolgan.length) return { ok: true, zaxira: true, error: xato, data: zOxirgi, yuborildi: jami, jami };
  }
  return { ok: false, error: xato, yuborildi: i, jami };
}
