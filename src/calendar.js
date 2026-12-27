// ---------- Calendar: your squad times as events ----------
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// "Match starts: Saturday, January 02, 2027 @ 8:30 AM" -> Date (local time)
function matchTime(text, label) {
  const m = String(text).match(new RegExp(`${label}:\\s*\\w+,\\s*(\\w+)\\s+(\\d{1,2}),\\s*(\\d{4})(?:\\s*@\\s*(\\d{1,2}):(\\d{2})\\s*([AP])M)?`, 'i'));
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (month === -1) return null;
  const hour = m[4] ? (Number(m[4]) % 12) + (m[6].toUpperCase() === 'P' ? 12 : 0) : 0;
  return new Date(Number(m[3]), month, Number(m[2]), hour, m[4] ? Number(m[5]) : 0);
}

// When does this entry shoot? The squad name may hold a weekday and a time ("Sunday 1:00").
// Without AM / PM the match hours decide, else 7:00-11:59 is morning.
// Returns { start: Date, end: Date, allDay }
function entryTime({ squad = '', starts, ends, day }) {
  const first = starts || (/^\d{4}-\d{2}-\d{2}$/.test(day || '') ? new Date(...day.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) : null);
  if (!first) return null;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const date = addDays(first, 0);
  const last = ends ? addDays(ends, 0) : addDays(first, 6);
  let on = date;
  const named = squad.toLowerCase().match(/\b(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|nes|ur)?(?:day)?\b/);
  if (named) {
    const want = DAYS.findIndex((d) => d.startsWith(named[1]));
    for (let d = date; d <= last; d = addDays(d, 1)) if (d.getDay() === want) { on = d; break; }
  }
  const t = squad.match(/\b(\d{1,2}):(\d{2})\s*(?:([ap])\.?m\b)?/i) || squad.match(/\b(\d{1,2})()\s*([ap])\.?m\b/i);
  if (t && Number(t[1]) <= 23 && Number(t[2] || 0) < 60) {
    let hour = Number(t[1]);
    if (t[3]) hour = (hour % 12) + (t[3].toLowerCase() === 'p' ? 12 : 0);
    else if (hour >= 1 && hour <= 12) {
      const [am, pm] = [hour % 12, (hour % 12) + 12];
      const open = starts && ends && ends.getHours() > starts.getHours();
      const fits = (h) => h >= starts.getHours() - 1 && h <= ends.getHours() + 1;
      if (open && fits(am) !== fits(pm)) hour = fits(am) ? am : pm;
      else hour = am >= 7 ? am : pm;
    }
    const start = new Date(on.getFullYear(), on.getMonth(), on.getDate(), hour, Number(t[2] || 0));
    return { start, end: new Date(start.getTime() + 2 * 3600e3), allDay: false }; // length unknown: two hours
  }
  const oneDay = starts && ends && ends > starts && ends.toDateString() === starts.toDateString();
  if (oneDay && !named) return { start: starts, end: ends, allDay: false };
  return { start: on, end: addDays(on, 1), allDay: true };
}

const pad2 = (n) => String(n).padStart(2, '0');
const calDay = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
const calStamp = (d, allDay) => calDay(d) + (allDay ? '' : `T${pad2(d.getHours())}${pad2(d.getMinutes())}00`); // local wall time, no zone

function icsFile(events) {
  const text = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const fold = (line) => { // at most 75 bytes per line, never inside a character
    const out = [];
    let part = '';
    let size = 0;
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length;
      if (size + n > 74) { out.push(part); part = ' '; size = 1; }
      part += ch;
      size += n;
    }
    return out.concat(part).join('\r\n');
  };
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PractiScore Plus//EN', 'CALSCALE:GREGORIAN'];
  events.forEach((e) => {
    const kind = e.allDay ? ';VALUE=DATE' : '';
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@practiscore-plus`, `DTSTAMP:${now}`, `LAST-MODIFIED:${now}`, `SEQUENCE:${e.seq || 0}`, `DTSTART${kind}:${calStamp(e.start, e.allDay)}`, `DTEND${kind}:${calStamp(e.end, e.allDay)}`,
      `SUMMARY:${text(e.title)}`, `DESCRIPTION:${text(e.details)}`);
    if (e.place) lines.push(`LOCATION:${text(e.place)}`);
    lines.push('END:VEVENT');
  });
  return lines.concat('END:VCALENDAR', '').map(fold).join('\r\n');
}

// Same entry, same id, so a second import updates the event. The registration address is private, so only a hash of it is used.
function shortHash(s) {
  let h = 5381;
  let k = 52711;
  for (const ch of s) { const c = ch.codePointAt(0); h = Math.imul(h, 33) ^ c; k = Math.imul(k, 31) ^ c; }
  return (h >>> 0).toString(36) + (k >>> 0).toString(36);
}

// ---------- Which entries are in the calendar already ----------
// A calendar cannot be asked, so remember what went into the last file, per account, in this browser:
// { entry id: { print, seq, title, start } }. "print" changes when the time, squad or Division changes.
const calendarKey = () => 'calendar:' + personKey(store.get(ACCOUNT, ''));
function loadCalendar() {
  const c = store.get(calendarKey(), null);
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
}
const eventPrint = (e) => shortHash([calStamp(e.start, e.allDay), calStamp(e.end, e.allDay), e.title, e.details].join('|'));

// -> { fresh, changed, known: events; gone: remembered future entries that are no longer listed }
function compareCalendar(events, saved, listed, now = Date.now()) {
  const out = { fresh: [], changed: [], known: [], gone: [] };
  events.forEach((e) => {
    const old = saved[e.uid];
    (!old ? out.fresh : old.print === eventPrint(e) ? out.known : out.changed).push(e);
  });
  out.gone = Object.entries(saved).filter(([uid, x]) => !listed.has(uid) && x && Date.parse(x.start) > now).map(([uid, x]) => ({ uid, ...x }));
  return out;
}
