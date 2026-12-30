// Steady reminders. The phone uploads its next 7 days of reminders, a timer calls "tick" every minute,
// and due ones are sent as push notifications.
// Auth is done here: each device proves itself with its own random key, the timer with a secret.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const secret = () => { try { return JSON.parse(env("SUPABASE_SECRET_KEYS")).default || env("SUPABASE_SERVICE_ROLE_KEY"); } catch { return env("SUPABASE_SERVICE_ROLE_KEY"); } };
const db = createClient(env("SUPABASE_URL"), secret(), { auth: { persistSession: false } });

const SITE = "https://johnricky31.github.io";
const okOrigin = (o: string) => o === SITE || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
// only real push services, so this function can't be used to call other sites
const okPush = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && !x.port && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(x.hostname); } catch { return false; } };
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function config() {
  const read = async () => { const { data, error } = await db.from("push_config").select().single(); if (error) throw error; return data; };
  let c = await read();
  if (!c.public_key) {
    const k = webpush.generateVAPIDKeys();
    await db.from("push_config").update({ public_key: k.publicKey, private_key: k.privateKey }).is("public_key", null).eq("id", true);
    c = await read();
  }
  return c;
}

type Row = { device_id: string; endpoint: string; p256dh: string; auth: string; title: string; body: string; tag: string };
async function send(c: { public_key: string; private_key: string }, r: Row) {
  const d = webpush.generateRequestDetails({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, JSON.stringify({ title: r.title, body: r.body, tag: r.tag }), {
    vapidDetails: { subject: SITE, publicKey: c.public_key, privateKey: c.private_key }, TTL: 900, urgency: "high",
  });
  const res = await fetch(d.endpoint, { method: "POST", headers: d.headers as Record<string, string>, body: d.body as unknown as BodyInit, redirect: "error", signal: AbortSignal.timeout(10000) });
  if (res.status === 404 || res.status === 410) await db.from("devices").delete().eq("id", r.device_id); // notifications were turned off on that phone
  if (!res.ok) console.error("push failed", res.status, (await res.text()).slice(0, 200));
  return res.status;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = { "content-type": "application/json", vary: "origin" };
  if (okOrigin(origin)) Object.assign(headers, { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  try {
    const text = await req.text();
    if (text.length > 120000) return reply({ error: "too large" }, 413);
    const b = JSON.parse(text);
    const c = await config();

    if (b.action === "tick") {
      if (req.headers.get("x-cron") !== c.cron_secret) return reply({ error: "not allowed" }, 401);
      const { data, error } = await db.rpc("claim_due");
      if (error) throw error;
      const out = await Promise.allSettled((data as Row[]).map((r) => send(c, r)));
      return reply({ due: out.length, sent: out.filter((x) => x.status === "fulfilled" && x.value < 300).length });
    }
    if (b.action === "key") return reply({ publicKey: c.public_key });

    if (typeof b.device !== "string" || !/^[0-9a-f]{64}$/.test(b.device)) return reply({ error: "bad device" }, 400);
    const key_hash = await sha(b.device);

    if (b.action === "off") {
      const { error } = await db.from("devices").delete().eq("key_hash", key_hash);
      if (error) throw error;
      return reply({ ok: true });
    }
    if (b.action === "save") {
      const s = b.subscription, k = s?.keys;
      if (!okPush(s?.endpoint) || s.endpoint.length > 1000 || !/^[\w-]{80,100}=*$/.test(k?.p256dh ?? "") || !/^[\w-]{16,32}=*$/.test(k?.auth ?? "")) return reply({ error: "bad subscription" }, 400);
      if (!Array.isArray(b.reminders) || b.reminders.length > 300) return reply({ error: "bad reminders" }, 400);
      const { data, error } = await db.from("devices").upsert({ key_hash, endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth, updated_at: new Date().toISOString() }, { onConflict: "key_hash" }).select("id").single();
      if (error) throw error;
      const r = await db.rpc("replace_reminders", { p_device: data.id, p_items: b.reminders });
      if (r.error) throw r.error;
      return reply({ ok: true, saved: r.data });
    }
    if (b.action === "test") {
      const { data } = await db.from("devices").select().eq("key_hash", key_hash).maybeSingle();
      if (!data) return reply({ error: "reminders are off" }, 404);
      const status = await send(c, { ...data, device_id: data.id, title: "Reminders are on", body: "This is how Steady will call you.", tag: "test" });
      return reply({ ok: status < 300, status });
    }
    return reply({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "server error" }, 500);
  }
});
