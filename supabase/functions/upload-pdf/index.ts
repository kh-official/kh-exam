// KH EXAM V4.8 — Free Supabase Edge Function: 1-Click PDF Upload to GitHub + Instant jsDelivr CDN
// Deploy via Supabase CLI or Dashboard -> Edge Functions -> New Function ('upload-pdf')
// Required Secret in Supabase Dashboard: GITHUB_PAT (Fine-grained token with Contents: Write on kh-official/kh-exam)
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const token = Deno.env.get("GITHUB_PAT");
    if (!token) {
      return new Response(JSON.stringify({ error: "GITHUB_PAT secret not configured on Supabase" }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }
    const { path, contentBase64, message } = await req.json();
    if (!path || !contentBase64 || !String(path).startsWith("public/pdfs/") || !String(path).endsWith(".pdf")) {
      return new Response(JSON.stringify({ error: "Invalid PDF path" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }
    const repo = Deno.env.get("GITHUB_REPO") || "kh-official/kh-exam";
    const branch = Deno.env.get("GITHUB_BRANCH") || "main";
    const apiUrl = `https://api.github.com/repos/${repo}/contents/${path}`;

    // Check if file exists to get sha for clean overwrite
    let sha: string | undefined;
    const headRes = await fetch(`${apiUrl}?ref=${branch}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }
    });
    if (headRes.ok) {
      const existing = await headRes.json();
      sha = existing?.sha;
    }

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: message || `Upload study PDF: ${path}`,
        content: contentBase64,
        branch,
        ...(sha ? { sha } : {}),
      }),
    });
    if (!putRes.ok) {
      const errTxt = await putRes.text();
      return new Response(JSON.stringify({ error: errTxt }), {
        status: putRes.status, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    const cdnUrl = `https://cdn.jsdelivr.net/gh/${repo}@${branch}/${path}`;
    return new Response(JSON.stringify({ ok: true, path, url: cdnUrl }), {
      headers: { ...CORS, "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" }
    });
  }
});
