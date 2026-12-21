// KH EXAM V5.3 — Smart Schedule Image Parser (Gemini 2.5 Flash Vision — Free Tier)
// Deploy on Supabase Dashboard -> Edge Functions -> New Function: `parse-schedule-image`
// Add Secret: GEMINI_API_KEY (from https://aistudio.google.com/apikey — Free!)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ ok: false, error: "MISSING_GEMINI_API_KEY" }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }
    const { kind, imageBase64, mimeType = "image/jpeg", subjectNames = [] } = await req.json();
    if (!kind || !imageBase64) {
      return new Response(JSON.stringify({ ok: false, error: "MISSING_FIELDS" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    const subHint = subjectNames.length ? `Known Arabic subject names in this term: ${subjectNames.join(" | ")}. Match extracted subject names to these exact names whenever possible.` : "";
    let prompt = "";
    if (kind === "agenda") {
      prompt = `Extract the Arabic university academic agenda from this image into STRICT JSON ONLY (no markdown fences):
{
  "agenda": {
    "termStart": "YYYY-MM-DD or empty",
    "quiz1Start": "YYYY-MM-DD or empty",
    "midtermStart": "YYYY-MM-DD or empty",
    "quiz2Start": "YYYY-MM-DD or empty",
    "practicalStart": "YYYY-MM-DD or empty",
    "carryoverStart": "YYYY-MM-DD or empty",
    "lastLecture": "YYYY-MM-DD or empty",
    "finalStart": "YYYY-MM-DD or empty",
    "termEnd": "YYYY-MM-DD or empty"
  },
  "holidays": [
    { "name": "Arabic holiday name", "date": "YYYY-MM-DD", "endDate": "YYYY-MM-DD or empty if 1 day" }
  ]
}
Convert Arabic months accurately (سبتمبر=09, أكتوبر=10, نوفمبر=11, ديسمبر=12, يناير=01, فبراير=02, مارس=03, أبريل=04, مايو=05, يونيو=06). For multi-day holidays (e.g. 3 أيام), compute endDate = date + (days - 1).`;
    } else if (kind === "exam_sched") {
      prompt = `Extract the Arabic university exam schedule table from this image into STRICT JSON ONLY (no markdown fences):
{
  "rows": [
    { "subjectName": "Arabic subject name", "scheduleType": "final|midterm|practical|makeup", "examDate": "YYYY-MM-DD", "examTime": "HH:MM (24h)", "examEndTime": "HH:MM (24h)", "syllabusNotes": "" }
  ]
}
${subHint}
Convert ص (AM) and م (PM) accurately to 24-hour HH:MM (e.g., 10:00 ص -> 10:00, 12:00 م -> 12:00, 2:00 م -> 14:00).`;
    } else {
      prompt = `Extract the Arabic university lectures and sections weekly timetable from this image into STRICT JSON ONLY (no markdown fences). Pay careful attention to ROTATED VERTICAL Arabic text, merged double-section rows (1-2, 3-4, 5-6, 7-8, 9-10, 11-12, 13-14, 15-16), and Group labels (A, B, C):
{
  "rows": [
    {
      "group": "A|B|C",
      "sessionKind": "lecture|section",
      "section": "1-2|3-4|5-6|7-8|9-10|11-12|13-14|15-16 or empty for lecture",
      "dayOfWeek": 6,
      "subjectName": "Arabic subject name",
      "startTime": "HH:MM (24h)",
      "endTime": "HH:MM (24h)",
      "lectureHall": "Hall/Room name",
      "doctorName": "Doctor/TA name"
    }
  ]
}
dayOfWeek mapping: Saturday(السبت)=6, Sunday(الأحد)=0, Monday(الاثنين)=1, Tuesday(الثلاثاء)=2, Wednesday(الأربعاء)=3, Thursday(الخميس)=4. Skip Rest/إجازة days.
${subHint}`;
    }

    const gemUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";
    const gemResp = await fetch(gemUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey.trim()
      },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: imageBase64 } }
          ]
        }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
      })
    });

    if (!gemResp.ok) {
      const errTxt = await gemResp.text();
      return new Response(JSON.stringify({ ok: false, error: `GEMINI_API_${gemResp.status}`, detail: errTxt.slice(0, 300) }), {
        status: 502, headers: { ...CORS, "Content-Type": "application/json" }
      });
    }
    const gemJson = await gemResp.json();
    const rawText = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);

    return new Response(JSON.stringify({ ok: true, data: parsed }), {
      status: 200, headers: { ...CORS, "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" }
    });
  }
});
