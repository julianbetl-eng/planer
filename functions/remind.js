// Kiedy przypomnieć o wpisie Planera. Ta sama logika jest w index.html (calcRem).
// Domyślnie: wydarzenie z godziną 15 min przed, zadanie z godziną o tej godzinie,
// wpis bez godziny o 9:00 w dniu terminu. Pole `rem`: "" = domyślnie, "none" = bez, liczba = minut przed.
const TZ = "Europe/Warsaw";
const FMT = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const offsetMin = ms => { const p = {}; for (const { type, value } of FMT.formatToParts(new Date(ms))) p[type] = +value; return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000; };
const localMs = (date, hm) => { const [y, m, d] = date.split("-").map(Number), [H, M] = hm.split(":").map(Number), g = Date.UTC(y, m - 1, d, H, M); let t = g - offsetMin(g) * 60000; t = g - offsetMin(t) * 60000; return t; };
const pad = n => String(n).padStart(2, "0");
const nextDate = (s, r) => {
  const [y, m, d] = s.split("-").map(Number), dt = new Date(Date.UTC(y, m - 1, d));
  if (r === "daily") dt.setUTCDate(dt.getUTCDate() + 1);
  else if (r === "weekly") dt.setUTCDate(dt.getUTCDate() + 7);
  else if (r === "monthly" || r === "yearly") { dt.setUTCDate(1); r === "monthly" ? dt.setUTCMonth(dt.getUTCMonth() + 1) : dt.setUTCFullYear(dt.getUTCFullYear() + 1); dt.setUTCDate(Math.min(d, new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate())); }
  else return null;
  return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate());
};
const timed = it => !!it.start && !it.allDay && /^\d{2}:\d{2}$/.test(it.start);
// Zwraca { at, date } następnego przypomnienia po chwili `now`, albo null.
function nextReminder(it, now) {
  if (!it || !(it.kind === "task" || it.kind === "event") || it.done || it.hol || !/^\d{4}-\d{2}-\d{2}$/.test(it.date || "")) return null;
  const rem = it.rem ?? "";
  if (rem === "none") return null;
  const off = rem !== "" && isFinite(+rem) ? +rem : it.kind === "event" && timed(it) ? 15 : 0, hm = timed(it) ? it.start : "09:00";
  const at = d => localMs(d, hm) - off * 60000;
  let d = it.date;
  if (it.kind === "event" && it.repeat && it.repeat !== "none") for (let i = 0; i < 4000 && d && at(d) <= now; i++) d = nextDate(d, it.repeat);
  if (!d) return null;
  const t = at(d);
  return t > now ? { at: t, date: d } : null;
}
const todayIn = ms => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(ms));
function bodyOf(it, date, now) {
  const t = todayIn(now), tm = todayIn(now + 86400000), [, m, d] = date.split("-");
  const day = date === t ? "Dziś" : date === tm ? "Jutro" : d + "." + m;
  return (timed(it) ? day + " o " + it.start : "Termin: " + day.toLowerCase()) + (it.cat === "firma" ? " · Firma" : "");
}
module.exports = { nextReminder, bodyOf, localMs, nextDate, TZ };
