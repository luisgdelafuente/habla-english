import { simulateTurn, speakText, sameText } from "../../voice-session.mjs";

// Handles /simulate (next line of the AI student or Mia) and /speak (text to mp3).
export default async (req) => {
  const headers = { "Cache-Control": "no-store" };
  const fail = (status) => new Response(null, { status, headers });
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
  const passcode = process.env.HABLA_PASSCODE;
  if (passcode && !sameText(body?.passcode, passcode)) return fail(423);
  const args = { ...body, credential: process.env.OPENAI_API_KEY || body?.apiKey };
  if (new URL(req.url).pathname === "/simulate") {
    const result = await simulateTurn(args);
    if (result.status !== 200) return fail(result.status);
    return Response.json({ text: result.text, topic: result.topic }, { headers });
  }
  const result = await speakText(args);
  if (result.status !== 200) return fail(result.status);
  return new Response(result.audio, {
    headers: { ...headers, "Content-Type": "audio/mpeg" },
  });
};

export const config = { path: ["/simulate", "/speak"] };
