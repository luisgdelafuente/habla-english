import { createCall, sameText } from "../../voice-session.mjs";

// Netlify env vars: OPENAI_API_KEY (required), HABLA_PASSCODE (strongly recommended).
export default async (req) => {
  const key = process.env.OPENAI_API_KEY;
  const passcode = process.env.HABLA_PASSCODE;
  const headers = { "Cache-Control": "no-store" };
  const fail = (status) => new Response(null, { status, headers });
  if (req.method === "GET")
    return Response.json({ enabled: !!key, passcode: !!passcode }, { headers });
  const origin = req.headers.get("origin");
  if (
    req.method !== "POST" ||
    req.headers.get("content-type") !== "application/json" ||
    !origin ||
    new URL(origin).host !== new URL(req.url).host
  )
    return fail(403);
  const raw = await req.text();
  if (raw.length > 50000) return fail(413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400);
  }
  if (passcode && !sameText(body?.passcode, passcode)) return fail(423);
  const result = await createCall({
    sdp: body?.sdp,
    credential: key || body?.apiKey,
    level: req.headers.get("level"),
  });
  if (result.status !== 200) return fail(result.status);
  return new Response(result.sdp, {
    headers: { ...headers, "Content-Type": "application/sdp" },
  });
};

export const config = { path: "/voice" };
