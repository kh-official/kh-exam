// KH EXAM V5.0 — Closed-App Background Web Push Edge Function ('send-push')
// Required Supabase Secrets:
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY
//   (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically by Supabase!)
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const pub = Deno.env.get("VAPID_PUBLIC_KEY");
    const priv = Deno.env.get("VAPID_PRIVATE_KEY");
    const sbUrl = Deno.env.get("SUPABASE_URL");
    const sbKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!pub || !priv || !sbUrl || !sbKey) {
      return new Response(JSON.stringify({ error: "Missing VAPID or Supabase secrets" }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    webpush.setVapidDetails("mailto:admin@kh-exam.app", pub, priv);
    const sb = createClient(sbUrl, sbKey);
    const { title, body, targetUserKey, excludeUserKey, groupId } = await req.json();

    let query = sb.from("kh_push_subscriptions").select("endpoint, user_key, subscription, muted_groups");
    if (targetUserKey) query = query.eq("user_key", String(targetUserKey).toLowerCase());
    const { data: rows, error } = await query;
    if (error) throw error;

    const payload = JSON.stringify({
      title: title || "KH EXAM",
      body: body || "",
      url: "./"
    });

    let sent = 0;
    const deadEndpoints: string[] = [];
    await Promise.all(
      (rows || []).map(async (r) => {
        if (excludeUserKey && r.user_key === String(excludeUserKey).toLowerCase()) return;
        if (groupId && r.muted_groups && r.muted_groups[groupId]) return;
        try {
          await webpush.sendNotification(r.subscription, payload, { TTL: 86400, urgency: 'high' });
          sent += 1;
        } catch (err: any) {
          const code = err?.statusCode || 0;
          if (code === 404 || code === 410) deadEndpoints.push(r.endpoint);
        }
      })
    );

    if (deadEndpoints.length) {
      await sb.from("kh_push_subscriptions").delete().in("endpoint", deadEndpoints);
    }

    return new Response(JSON.stringify({ ok: true, sent, cleaned: deadEndpoints.length }), {
      headers: { ...CORS, "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" }
    });
  }
});
