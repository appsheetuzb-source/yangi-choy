// Global client-side cache — sahifalar o'rtasida ma'lumot saqlanadi (module-level singleton).
// Stale-While-Revalidate: keshlangan ma'lumot DARHOL qaytariladi, kerak bo'lsa fonda jim yangilanadi.
// In-flight dedup: bir xil range'ga bir vaqtdagi so'rovlar bitta tarmoq so'rovini bo'lishadi.

export interface SheetData {
  headers: string[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any[];
  error?: string;
}

interface CacheEntry {
  data: SheetData;
  ts: number;
}

const STORE: Record<string, CacheEntry> = {};
const FRESH = 90_000;        // 90s — bu vaqt ichida umuman qayta yuklamaymiz
const STALE = 30 * 60_000;   // 30min — bu vaqt ichida keshdan qaytarib, fonda yangilaymiz

// Hozir ketayotgan so'rovlar (range bo'yicha) — takroriy fetch'ni oldini oladi
const pending: Record<string, Promise<SheetData>> = {};

function cacheKey(range: string) {
  return range.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function filterKey(range: string, column: string, values: string[]) {
  const encodedValues = values.map((v) => encodeURIComponent(String(v || "").trim())).join(",");
  return `${cacheKey(range)}__where__${cacheKey(column)}__${encodedValues}`;
}

// Har yozuvda ortadi. So'rov yo'lda turganda shu jadvalga yozilgan bo'lsa, u olib kelgan (yozuvdan OLDINGI) qatorlar keshga
// qo'yilmaydi — aks holda hozirgina qo'yilgan belgi boshqa sahifadan qaytilganda yarim soatgacha eskisi bo'lib turardi.
const YOZUV: Record<string, number> = {};
const yozuvi = (range: string) => YOZUV[cacheKey(range)] || 0;
function yozildi(range: string) {
  const base = cacheKey(range);
  YOZUV[base] = (YOZUV[base] || 0) + 1;
  // Keyingi o'qish ham yozuvdan oldin ketgan so'rovga qo'shilib olmasin — yangisi yuboriladi
  for (const key of Object.keys(pending)) {
    if (key === base || key.startsWith(`${base}__where__`)) delete pending[key];
  }
}

// Shu ekranda hozirgina yozilgan ustunlar (lib/belgi.ts belgiYoz). Sahifa jim yangilanayotganda bosilgan «Ha» belgisi undan
// OLDIN yuborilgan so'rovning javobi bilan yana «Yo'q» bo'lib qolmasin: javobdagi o'sha qatorga yozilgan qiymat qo'yiladi.
interface YangiUstun { ts: number; idColumn: string; idValue: string; ustunlar: Record<string, string>; }
const YANGI: Record<string, YangiUstun[]> = {};
export function ustunYozildi(range: string, idColumn: string, idValue: string, ustunlar: Record<string, string>) {
  const key = cacheKey(range), ts = Date.now();
  YANGI[key] = [...(YANGI[key] || []).filter((y) => ts - y.ts < 5 * 60_000), { ts, idColumn, idValue, ustunlar }];
}
function yangisiBilan(range: string, data: SheetData, boshlandi: number): SheetData {
  const yangi = (YANGI[cacheKey(range)] || []).filter((y) => y.ts >= boshlandi);
  if (!yangi.length || !Array.isArray(data.data)) return data;
  return { ...data, data: data.data.map((r) => yangi.reduce((q, y) => (String(q[y.idColumn]) === y.idValue ? { ...q, ...y.ustunlar } : q), r)) };
}

function deleteRangeCache(range: string) {
  yozildi(range);
  const base = cacheKey(range);
  for (const key of Object.keys(STORE)) {
    if (key === base || key.startsWith(`${base}__where__`)) delete STORE[key];
  }
}

function ageOfKey(key: string) {
  const e = STORE[key];
  return e ? Date.now() - e.ts : Infinity;
}

function ageOf(range: string) {
  return ageOfKey(cacheKey(range));
}

function cachedDataByKey(key: string) {
  return STORE[key]?.data;
}

function cachedData(range: string) {
  return cachedDataByKey(cacheKey(range));
}

export function getCachedSheet(range: string): SheetData | null {
  const e = STORE[cacheKey(range)];
  if (e && Date.now() - e.ts < STALE) return e.data;
  return null;
}

function setCachedSheet(range: string, data: SheetData) {
  STORE[cacheKey(range)] = { data, ts: Date.now() };
}

export function invalidateSheet(range?: string) {
  if (range) deleteRangeCache(range);
  else Object.keys(STORE).forEach((k) => delete STORE[k]);
}

// Berilgan range'larni serverdan oladi (kerakli yangi so'rovlarni bitta batch qiladi,
// allaqachon ketayotganlarini esa qayta so'ramaydi). Har range uchun Promise qaytaradi.
function fetchRangesNow(ranges: string[]): Record<string, Promise<SheetData>> {
  const result: Record<string, Promise<SheetData>> = {};
  const toFetch: string[] = [];
  const queued: Record<string, string> = {};
  const queuedAliases: Record<string, string[]> = {};
  for (const r of ranges) {
    const key = cacheKey(r);
    if (key in pending) result[r] = pending[key];
    else {
      if (!(key in queued)) {
        queued[key] = r;
        toFetch.push(r);
      }
      (queuedAliases[key] ||= []).push(r);
    }
  }
  if (toFetch.length > 0) {
    const boshlandi = Date.now(), boshida = toFetch.map(yozuvi);
    const batchP = (async (): Promise<Record<string, SheetData>> => {
      const url = toFetch.length === 1
        ? `/api/sheets?range=${encodeURIComponent(toFetch[0])}`
        : `/api/sheets?ranges=${encodeURIComponent(toFetch.join(","))}`;
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      const results: Record<string, SheetData> = toFetch.length === 1
        ? { [toFetch[0]]: json as SheetData }
        : ((json.results || {}) as Record<string, SheetData>);
      toFetch.forEach((r, i) => {
        const data = yangisiBilan(r, results[r] || { headers: [], data: [] }, boshlandi);
        results[r] = data;
        if (data.headers?.length > 0 && yozuvi(r) === boshida[i]) setCachedSheet(r, data);
      });
      return results;
    })();
    for (const r of toFetch) {
      const key = cacheKey(r);
      const p: Promise<SheetData> = batchP
        .then((results) => results[r] || { headers: [], data: [] })
        .finally(() => { if (pending[key] === p) delete pending[key]; });
      pending[key] = p;
      for (const alias of queuedAliases[key] || [r]) result[alias] = p;
    }
  }
  return result;
}

export async function fetchSheet(range: string): Promise<SheetData> {
  const a = ageOf(range);
  if (a < FRESH) return cachedData(range)!;                // yangi — darhol
  const ps = fetchRangesNow([range]);
  if (a < STALE) return cachedData(range)!;                // eskirgan — keshdan + fonda yangilanadi
  return ps[range];                                         // umuman yo'q / juda eski — kutamiz
}

// Hozirgi holat kerak bo'lganda (masalan Xarid keshi savatdan eskiroq — lib/kutilayotgan-xarid.ts): YANGI so'rov ketadi.
// Shu paytgacha yo'lda turgan so'rovlarga qo'shilmaydi, ularning (eskiroq) javobi keyin kelsa ham keshga yozilmaydi.
// Keshdagi nusxa O'CHIRILMAYDI: javob kelsa almashtiriladi, kelmasa (tarmoq) — boshqa sahifalar eski nusxa bilan ishlashda davom etadi.
export async function fetchSheetTarmoqdan(range: string): Promise<SheetData> {
  yozildi(range);
  return fetchRangesNow([range])[range];
}

// So'rov manzili uzunligi chegarasi: sayt serveri (nginx) ~8 KB dan uzun URL'ni 414 bilan rad etadi.
// Masalan "41 DOKON" mijozining 746 ta sotuv ID'si bitta so'rovga sig'masdi — so'rov rad etilib, mijoz
// sahifasida barcha sotuv summalari 0 va qarz katta manfiy chiqardi. Shuning uchun ko'p qiymat BO'LAKLARGA
// bo'linib so'raladi va natijalar birlashtiriladi (har bo'lak o'z kesh kaliti bilan saqlanadi).
const WHERE_MAX_BELGI = 1800;   // bir so'rovdagi filterValues uzunligi (kodlangan) — har qanday proksi uchun xavfsiz
function whereBolaklari(values: string[]): string[][] {
  const bolaklar: string[][] = [];
  let joriy: string[] = [], uz = 0;
  for (const v of values) {
    const l = encodeURIComponent(v).length + 3;   // + vergul (%2C)
    if (joriy.length && uz + l > WHERE_MAX_BELGI) { bolaklar.push(joriy); joriy = []; uz = 0; }
    joriy.push(v); uz += l;
  }
  if (joriy.length) bolaklar.push(joriy);
  return bolaklar;
}

export async function fetchSheetWhere(range: string, column: string, value: string | string[]): Promise<SheetData> {
  const values = (Array.isArray(value) ? value : [value]).map((v) => String(v || "").trim()).filter(Boolean);
  if (values.length === 0) return { headers: [], data: [] };
  const bolaklar = whereBolaklari(values);
  if (bolaklar.length > 1) {
    const qismlar = await Promise.all(bolaklar.map((b) => fetchSheetWhere(range, column, b)));
    // Birorta bo'lak xato bersa — QISMAN natija qaytarilmaydi (summalar noto'g'ri chiqardi), xato qaytadi
    const xato = qismlar.find((q) => q.error || !q.headers?.length);
    if (xato) return { headers: [], data: [], error: xato.error || "Ma'lumot to'liq yuklanmadi" };
    return { headers: qismlar[0].headers, data: qismlar.flatMap((q) => q.data || []) };
  }
  const key = filterKey(range, column, values);
  const a = ageOfKey(key);
  if (a < FRESH) return cachedDataByKey(key)!;
  if (!(key in pending)) {
    const boshlandi = Date.now(), boshida = yozuvi(range);
    const p: Promise<SheetData> = (async () => {
      const params = new URLSearchParams({ range, filterColumn: column });
      if (values.length === 1) params.set("filterValue", values[0]);
      else params.set("filterValues", values.join(","));
      const res = await fetch(`/api/sheets?${params.toString()}`, { cache: "no-store" });
      const data = yangisiBilan(range, await res.json() as SheetData, boshlandi);
      if (data.headers?.length > 0 && yozuvi(range) === boshida) STORE[key] = { data, ts: Date.now() };
      return data;
    })().finally(() => { if (pending[key] === p) delete pending[key]; });
    pending[key] = p;
  }
  if (a < STALE) return cachedDataByKey(key)!;
  return pending[key];
}

// Bir nechta jadval — yangi/eskirganlarini keshdan, faqat kerak bo'lganini kutamiz
export async function fetchSheets(ranges: string[]): Promise<Record<string, SheetData>> {
  const out: Record<string, SheetData> = {};
  const need: string[] = [];       // age >= FRESH — fetch kerak (eskirgan yoki yo'q)
  const awaitList: string[] = [];  // age >= STALE — natijani kutamiz
  for (const r of ranges) {
    const a = ageOf(r);
    if (a < FRESH) { out[r] = cachedData(r)!; }
    else {
      need.push(r);
      if (a >= STALE) awaitList.push(r);
      else out[r] = cachedData(r)!;  // eskirgan — keshdan darhol (fonda yangilanadi)
    }
  }
  if (need.length > 0) {
    const ps = fetchRangesNow(need);
    for (const r of awaitList) out[r] = await ps[r];
  }
  return out;
}

// Aniq raqam kerak bo'lganda (masalan hozirgi qoldiq): FRESH dan eski jadval tarmoqdan KUTIB olinadi —
// fetchSheets kabi 30 daqiqagacha eski kesh qaytmaydi. Yangilari keshdan.
export async function fetchSheetsYangi(ranges: string[]): Promise<Record<string, SheetData>> {
  const out: Record<string, SheetData> = {};
  const need = ranges.filter((r) => ageOf(r) >= FRESH);
  for (const r of ranges) if (!need.includes(r)) out[r] = cachedData(r)!;
  if (need.length > 0) {
    const ps = fetchRangesNow(need);
    for (const r of need) out[r] = await ps[r];
  }
  return out;
}

// Yozish operatsiyalaridan keyin chaqiriladi — keshni tozalaydi (keyingi fetch fresh bo'ladi)
export function afterWrite(sheetName: string) {
  deleteRangeCache(sheetName);
}

function deleteFilteredKeys(range: string) {
  yozildi(range);
  const base = cacheKey(range);
  for (const key of Object.keys(STORE)) {
    if (key.startsWith(`${base}__where__`)) delete STORE[key];
  }
}

// To'liq range keshini O'CHIRMASDAN yangilaydi — yangi qatorlarni qo'shadi.
// Shunda og'ir jadval (masalan Sotuv_Savat) qayta to'liq tortilmaydi va ro'yxat
// summalar bilan DARHOL ko'rinadi. Filtrlangan (__where__) keshlar tozalanadi (kichik, qayta yuklanadi).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function appendSheetRows(range: string, rows: any[]) {
  const base = cacheKey(range);
  const e = STORE[base];
  if (e && rows.length > 0) {
    STORE[base] = { data: { headers: e.data.headers, data: [...e.data.data, ...rows] }, ts: Date.now() };
  }
  deleteFilteredKeys(range);
}

// To'liq range keshidan berilgan id'lar bo'yicha qatorlarni olib tashlaydi (kesh iliq qoladi).
export function removeSheetRows(range: string, idColumn: string, ids: string[]) {
  const base = cacheKey(range);
  const e = STORE[base];
  if (e) {
    const idSet = new Set(ids.map((x) => String(x)));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const next = (e.data.data as any[]).filter((r) => !idSet.has(String(r?.[idColumn])));
    STORE[base] = { data: { headers: e.data.headers, data: next }, ts: Date.now() };
  }
  deleteFilteredKeys(range);
}

// Eski qatorlarni olib tashlab, yangilarini qo'shadi (tahrirlash uchun).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function replaceSheetRows(range: string, idColumn: string, removeIds: string[], addRows: any[]) {
  const base = cacheKey(range);
  const e = STORE[base];
  if (e) {
    const idSet = new Set(removeIds.map((x) => String(x)));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const kept = (e.data.data as any[]).filter((r) => !idSet.has(String(r?.[idColumn])));
    STORE[base] = { data: { headers: e.data.headers, data: [...kept, ...addRows] }, ts: Date.now() };
  }
  deleteFilteredKeys(range);
}
