#!/usr/bin/env python3
"""Synchronizacja Google Calendar -> Planer (przez skrzynkę poleceń w Firestore).

Użycie:
  python3 gcal_sync.py WYDARZENIA.json [WIECEJ.json ...] [--dry-run]

WYDARZENIA.json to odpowiedź list_events z Google Calendar (obiekt z polem "events")
albo sama lista wydarzeń. Kod skrzynki bierze ze zmiennej PLANER_INBOX_KEY.
Skrypt niczego nie czyta z Planera: wysyła tylko polecenia "sync", które Planer
wykonuje sam (dodaje nowe, aktualizuje zmienione, nie cofa odhaczeń).
"""
import json, os, re, sys, time, urllib.request, datetime, statistics

PROJECT = "planer-82f56"
API_KEY = "AIzaSyD_NzAzoqeySVdGa5EaSDT07izMKCKFv0A"  # publiczny klucz aplikacji webowej
FIRMA = re.compile(r"\[księgowa\]|alior|zus|vat|pit|ksef|bdo|faktur|infakt|sklep|tik ?tok|marsell|raport|spis z natury|składk|ulg|ceidg|p24|przelewy24|neopak|regulamin|prawnik", re.I)


def load(paths):
    ev = []
    for p in paths:
        d = json.load(open(p, encoding="utf-8"))
        ev += d.get("events", []) if isinstance(d, dict) else d
    return ev


def clean(title):
    t = title.strip()
    done = t.startswith("✓")
    t = re.sub(r"^✓\s*", "", t)
    t = re.sub(r"^\[Księgowa\]\s*", "", t, flags=re.I)
    return t.strip(), done


def when(e):
    s, en = e.get("start", {}), e.get("end", {})
    if "date" in s:
        return s["date"], "", "", True
    a = s["dateTime"]
    b = en.get("dateTime", "")
    return a[:10], a[11:16], (b[11:16] if b[:10] == a[:10] else ""), False


def repeat_of(dates):
    if len(dates) < 2:
        return "yearly"
    ds = sorted(datetime.date.fromisoformat(d) for d in dates)
    gap = statistics.median((b - a).days for a, b in zip(ds, ds[1:]))
    if gap <= 1:
        return "daily"
    if 6 <= gap <= 8:
        return "weekly"
    if 27 <= gap <= 32:
        return "monthly"
    if gap >= 360:
        return "yearly"
    return "none"


def to_items(events, today):
    groups, single = {}, []
    for e in events:
        if e.get("status") == "cancelled" or not e.get("summary"):
            continue
        if e.get("eventType", "DEFAULT") not in ("DEFAULT", "FROM_GMAIL"):
            continue
        (groups.setdefault(e["recurringEventId"], []) if e.get("recurringEventId") else single).append(e)
    out = []

    def item(e, gid, rep):
        title, done = clean(e["summary"])
        date, start, end, allday = when(e)
        firma = bool(FIRMA.search(e["summary"]))
        it = {
            "id": "gc-" + gid, "kind": "task" if firma else "event", "cat": "firma" if firma else "osobiste",
            "title": title[:200], "date": date, "start": start, "end": end if not firma else "",
            "allDay": allday, "repeat": rep, "prio": 0, "note": (e.get("description") or "")[:2000],
            "done": done, "doneAt": 0,
        }
        if firma:
            it["list"] = "l-firma"
        else:
            it["cal"] = "kalendarz"
        return it

    for e in single:
        out.append(item(e, e["id"], "none"))
    for gid, inst in groups.items():
        inst.sort(key=lambda x: when(x)[0])
        nxt = next((x for x in inst if when(x)[0] >= today and not clean(x["summary"])[1]), inst[-1])
        out.append(item(nxt, gid, repeat_of([when(x)[0] for x in inst])))
    return out


def post(key, doc_id, items):
    url = (f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/"
           f"inbox/{key}/ops?documentId={doc_id}&key={API_KEY}")
    body = {"fields": {"type": {"stringValue": "add"}, "kind": {"stringValue": "sync"},
                       "status": {"stringValue": "new"},
                       "note": {"stringValue": json.dumps(items, ensure_ascii=False)}}}
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"}, method="POST")
    json.load(urllib.request.urlopen(req, timeout=30))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dry-run" in sys.argv
    if not args:
        sys.exit(__doc__)
    today = datetime.date.today().isoformat()
    items = to_items(load(args), today)
    print(f"Wydarzeń do synchronizacji: {len(items)}")
    for it in sorted(items, key=lambda x: x["date"]):
        print(f"  {it['date']} {it['start'] or '     '} {'✓' if it['done'] else ' '} [{it['cat']}] {it['title'][:70]} ({it['repeat']})")
    if dry:
        return
    key = os.environ.get("PLANER_INBOX_KEY")
    if not key:
        sys.exit("Brak PLANER_INBOX_KEY")
    stamp = time.strftime("%Y%m%d%H%M%S")
    for n, i in enumerate(range(0, len(items), 40)):
        post(key, f"sync-{stamp}-{n}", items[i:i + 40])
        print(f"Wysłano paczkę sync-{stamp}-{n}")


if __name__ == "__main__":
    main()
