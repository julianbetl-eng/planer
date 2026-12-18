// Serwer przypomnień Planera: co minutę szuka wpisów z nadchodzącym przypomnieniem
// (pole remindAt, ustawiane przez aplikację) i wysyła powiadomienie push na zapisane urządzenia.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onRequest } = require("firebase-functions/v2/https");
const { setGlobalOptions, logger } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const webpush = require("web-push");
const { nextReminder, bodyOf, TZ } = require("./remind");

admin.initializeApp();
const db = admin.firestore();
setGlobalOptions({ region: "europe-west1", maxInstances: 2, memory: "256MiB" });
const APP = "https://julianbetl-eng.github.io/planer/";

// Klucze VAPID powstają przy pierwszym użyciu i leżą w Firestore poza zasięgiem aplikacji (_server/vapid).
let vapid = null;
async function keys() {
  if (vapid) return vapid;
  const ref = db.doc("_server/vapid");
  let s = await ref.get();
  if (!s.exists) { const k = webpush.generateVAPIDKeys(); try { await ref.create({ publicKey: k.publicKey, privateKey: k.privateKey }); } catch (e) { /* utworzone równolegle */ } s = await ref.get(); }
  vapid = s.data();
  webpush.setVapidDetails(APP, vapid.publicKey, vapid.privateKey);
  return vapid;
}

async function sendTo(uid, payload) {
  const subs = await db.collection("users/" + uid + "/push").get();
  let sent = 0;
  await Promise.all(subs.docs.map(async d => {
    const s = d.data();
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 3600, urgency: "high" }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await d.ref.delete(); else logger.warn("push", e.statusCode, e.body); }
  }));
  return sent;
}

exports.reminders = onSchedule({ schedule: "every 1 minutes", timeZone: TZ, retryCount: 0 }, async () => {
  const now = Date.now();
  const snap = await db.collectionGroup("items").where("remindAt", "<=", now + 30000).where("remindAt", ">", now - 6 * 3600000).get();
  if (snap.empty) return;
  await keys();
  for (const doc of snap.docs) {
    const users = doc.ref.parent.parent;
    if (!users || users.parent.id !== "users") continue;
    const it = doc.data(), cur = nextReminder(it, it.remindAt - 1);
    if (cur && Math.abs(cur.at - it.remindAt) < 60000) await sendTo(users.id, { title: it.title || "Planer", body: bodyOf(it, cur.date, now), tag: doc.id, url: APP });
    const nx = nextReminder(it, Math.max(now, it.remindAt) + 1000);
    await doc.ref.update({ remindAt: nx ? nx.at : admin.firestore.FieldValue.delete(), remindedAt: it.remindAt });
  }
});

// GET ?a=key – klucz publiczny do zapisu urządzenia; POST ?a=test – próbne powiadomienie (tylko zalogowany).
exports.api = onRequest({ cors: ["https://julianbetl-eng.github.io"], invoker: "public" }, async (req, res) => {
  try {
    if (req.method === "GET" && req.query.a === "key") { const k = await keys(); res.json({ key: k.publicKey }); return; }
    if (req.method === "POST" && req.query.a === "test") {
      const tok = (req.get("Authorization") || "").replace(/^Bearer /, "");
      let uid; try { uid = (await admin.auth().verifyIdToken(tok)).uid; } catch (e) { res.status(401).json({ error: "auth" }); return; }
      await keys();
      res.json({ sent: await sendTo(uid, { title: "Planer", body: "Przypomnienia działają ✓", tag: "test", url: APP }) });
      return;
    }
    res.status(404).json({ error: "not found" });
  } catch (e) { logger.error(e); res.status(500).json({ error: "server" }); }
});
