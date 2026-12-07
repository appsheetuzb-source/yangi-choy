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
  izoh?: string;         // qayta urinish bilan yetgan: "2-urinishda (oldin: ETIMEDOUT)"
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

/** "fetch failed" ortidagi asl sabab (undici: e.cause.code — ETIMEDOUT, ECONNRESET, EAI_AGAIN, ...) */
function tarmoqSababi(e: unknown): string {
  const c = (e as { cause?: { code?: string; message?: string; errors?: { code?: string }[] } })?.cause;
  const kodlar = c?.errors?.map(x => x?.code).filter(Boolean) || [];
  const kod = c?.code || (kodlar.length ? [...new Set(kodlar)].join("/") : "") || c?.message || "";
  return String(kod || (e instanceof Error ? e.message : e) || "noma'lum").slice(0, 120);
}

// Tarmoq xatosida qayta urinish oralig'i (ms). Bunday xato — so'rov Telegramga YETMAGAN (ulanish
// o'rnatilmadi/uzildi), shuning uchun qayta yuborish xavfsiz; vaqtinchalik uzilish xabarni yo'qotmasin.
const TARMOQ_KUTISH = [1_000, 3_000];

const kut = (ms: number) => new Promise(res => setTimeout(res, ms));

/** Bitta xabar.
 *  • Tarmoq xatosi ("fetch failed": ulanish o'rnatilmadi/uzildi) — 1 s va 3 s dan keyin yana 2 marta urinadi.
 *  • 429 (flood control) — Telegram aytgan vaqtni (≤30 s) kutib BIR marta qayta urinadi.
 *  • Telegram 20 s ichida javob bermasa — kutish to'xtatiladi va qayta URINILMAYDI (so'rov yetib
 *    borgan bo'lishi mumkin — xabar ikki marta ketmasin).
 *  `izoh` — qayta urinish bilan yetgan bo'lsa nima bo'lgani (jurnal uchun). */
async function bittaYubor(m: Manzil, text: string): Promise<{ ok: boolean; data: TgJavob; error?: string; izoh?: string }> {
  let tarmoqXato = 0, flood = false;
  const sabablar: string[] = [];
  const izoh = () => (sabablar.length ? `${sabablar.length + 1}-urinishda (oldin: ${[...new Set(sabablar)].join(", ")})` : undefined);
  for (;;) {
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
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
        return { ok: false, data: null, error: "Telegram 20 soniyada javob bermadi", izoh: izoh() };
      }
      const sabab = tarmoqSababi(e);
      sabablar.push(sabab);
      console.error(`[telegram] tarmoq xatosi (${tarmoqXato + 1}-urinish):`, sabab);
      if (tarmoqXato < TARMOQ_KUTISH.length) { await kut(TARMOQ_KUTISH[tarmoqXato++]); continue; }
      return { ok: false, data: null, error: `Tarmoq xatosi (${[...new Set(sabablar)].join(", ")}) — ${sabablar.length} marta urinildi` };
    }
    if (data?.ok === true) return { ok: true, data, izoh: izoh() };
    if (data?.error_code === 429 && !flood) {
      flood = true;
      sabablar.push("429 flood");
      await kut(Math.min(30, Math.max(1, Number(data.parameters?.retry_after) || 1)) * 1000);
      continue;
    }
    return { ok: false, data, error: data ? tgXatoMatni(data) : "Telegram javobi o'qilmadi", izoh: izoh() };
  }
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

  const asl = await ketmaKet(m, qismlar);
  const i = asl.yetdi;
  const xato = asl.xato;
  jurnalga({
    vaqt: toshkentVaqti(), agent, agentNomi: m.agentNomi, kimga: chatNomi(asl.oxirgi, m), chat: m.chatId, bot: m.bot,
    ok: i === jami, ...(i < jami ? { xato } : {}), ...(asl.izoh ? { izoh: asl.izoh } : {}), sarlavha, qismlar: `${i}/${jami}`,
  });
  if (i === jami) return { ok: true, data: asl.oxirgi, yuborildi: jami, jami };

  // Zaxira: foydalanuvchi guruhi o'rniga asosiy guruh (faqat yetkazilmagan qismlar)
  const asosiy = asosiyManzil();
  if (m.agentChati && asosiy && asosiy.chatId !== m.chatId) {
    const kim = m.agentNomi || agent;
    const ogoh = `⚠️ «${kim}» guruhiga yuborib bo'lmadi: ${xato.slice(0, 200)}\n\n`;
    const qolgan = qismlar.slice(i);
    const z = await ketmaKet(asosiy, qolgan, ogoh);
    jurnalga({
      vaqt: toshkentVaqti(), agent, agentNomi: m.agentNomi, kimga: chatNomi(z.oxirgi, asosiy), chat: asosiy.chatId, bot: "asosiy",
      ok: z.yetdi === qolgan.length, ...(z.yetdi < qolgan.length ? { xato: z.xato } : {}), ...(z.izoh ? { izoh: z.izoh } : {}),
      sarlavha, qismlar: `${z.yetdi}/${qolgan.length}`, zaxira: true,
    });
    if (z.yetdi === qolgan.length) return { ok: true, zaxira: true, error: xato, data: z.oxirgi, yuborildi: jami, jami };
  }
  return { ok: false, error: xato, yuborildi: i, jami };
}

/** Qismlarni ketma-ket yuboradi; birinchi o'tmaganida to'xtaydi. `oldQoshimcha` — 1-qism boshiga. */
async function ketmaKet(m: Manzil, qismlar: string[], oldQoshimcha = "") {
  let oxirgi: TgJavob = null, xato = "", yetdi = 0;
  const izohlar: string[] = [];
  for (; yetdi < qismlar.length; yetdi++) {
    const r = await bittaYubor(m, (yetdi === 0 ? oldQoshimcha : "") + qismlar[yetdi]);
    if (r.izoh) izohlar.push(qismlar.length > 1 ? `${yetdi + 1}-qism: ${r.izoh}` : r.izoh);
    if (!r.ok) { xato = r.error || "Telegram rad etdi"; break; }
    oxirgi = r.data;
  }
  return { oxirgi, xato, yetdi, izoh: izohlar.join("; ") };
}
