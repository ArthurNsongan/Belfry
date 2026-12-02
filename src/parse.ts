// Quick-add parser: pulls a due time out of what the user typed.
// English and French: "in 20m", "dans 2h", "in 1h30", "at 15:30", "à 15h", "3pm",
// "tomorrow 9am", "demain 8h30", "tomorrow" (= 9:00). Text without a time is a note.

export interface Parsed {
  title: string;
  /** null when no time was found. */
  dueAt: number | null;
}

const IN_RE = /\b(?:in|dans)\s+(\d{1,4})\s*(h(?:ours?|eures?)?|m(?:in(?:utes?|s)?)?)?(?:\s*(\d{1,2})\s*(?:m(?:in)?)?)?\b/i;
const DAY_RE = /\b(tomorrow|tmrw|demain)\b/i;
// "at 15:30", "à 15h30", "@ 9", "at 3pm", or a bare "15h30" / "3pm" / "15:30".
// The prefix uses a whitespace lookbehind, not \b: JS \b ignores accented letters ("à").
const AT_RE =
  /(?:(?<=^|\s)(?:at|à|@)\s*)?\b(\d{1,2})(?:(?::|h)(\d{2})?|\s*(am|pm))(?:\s*(am|pm))?(?=\s|$|[.,!?])/i;
const AT_PREFIX_RE = /(?<=^|\s)(?:at|à|@)\s*(\d{1,2})\b(?![:h\d])/i;

function strip(text: string, match: RegExpExecArray): string {
  return (text.slice(0, match.index) + " " + text.slice(match.index + match[0].length)).replace(/\s+/g, " ").trim();
}

export function parseQuick(input: string, now = new Date()): Parsed {
  let text = input.trim();

  // Relative: "in 20m", "dans 2h", "in 1h30".
  const rel = IN_RE.exec(text);
  if (rel) {
    const n = Number(rel[1]);
    const unit = (rel[2] ?? "m").toLowerCase();
    const extra = rel[3] ? Number(rel[3]) : 0;
    const mins = unit.startsWith("h") ? n * 60 + extra : n;
    if (mins > 0 && mins <= 7 * 24 * 60) {
      return { title: strip(text, rel) || text, dueAt: now.getTime() + mins * 60_000 };
    }
  }

  // Day word.
  let dayOffset = 0;
  const day = DAY_RE.exec(text);
  if (day) {
    dayOffset = 1;
    text = strip(text, day);
  }

  // Clock time.
  let hour: number | null = null;
  let minute = 0;
  const at = AT_RE.exec(text);
  const atPrefix = at ? null : AT_PREFIX_RE.exec(text);
  const m = at ?? atPrefix;
  if (m) {
    hour = Number(m[1]);
    minute = at && at[2] ? Number(at[2]) : 0;
    const ampm = (at?.[3] ?? at?.[4])?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) hour = null;
    else text = strip(text, m);
  }

  if (hour === null && dayOffset === 0) return { title: input.trim(), dueAt: null };

  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour ?? 9, hour === null ? 0 : minute);
  // A time already past today means the next occurrence.
  if (dayOffset === 0 && d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return { title: text || input.trim(), dueAt: d.getTime() };
}

/** "today 15:30", "tomorrow 09:00", "Fri 12/05 18:00". */
export function describeDue(dueAt: number, now = new Date()): string {
  const d = new Date(dueAt);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(now)) / 86_400_000);
  if (days === 0) return `today ${time}`;
  if (days === 1) return `tomorrow ${time}`;
  if (days === -1) return `yesterday ${time}`;
  return `${d.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "2-digit" })} ${time}`;
}
