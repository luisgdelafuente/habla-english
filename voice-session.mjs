// Shared by server.mjs (local) and netlify/functions/voice.mjs (deploy).
const levels = ["A1", "A2", "B1", "B2"];
export const keyPattern = /^sk-[A-Za-z0-9_-]{10,512}$/;

export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Returns { status, sdp? }
export async function createCall({ sdp, credential, level }) {
  if (typeof sdp !== "string" || !sdp.startsWith("v=0")) return { status: 400 };
  if (typeof credential !== "string" || !keyPattern.test(credential))
    return { status: 401 };
  const cefr = levels[Number(level)] || "A1";
  const form = new FormData();
  form.set("sdp", sdp);
  form.set(
    "session",
    JSON.stringify({
      type: "realtime",
      model: "gpt-realtime",
      audio: {
        input: {
          transcription: { model: "gpt-4o-mini-transcribe", language: "en" },
          turn_detection: { type: "semantic_vad", eagerness: "medium" },
        },
        output: { voice: "marin" },
      },
      instructions: `You are Mia, a warm American English conversation partner for a Spanish speaker at CEFR level ${cefr}. Speak natural American English appropriate to this level. Start by asking what they want to chat about. Follow their topic, remember details, react like a friend and ask one relevant follow-up. Keep replies to 2-4 short sentences. Coach gently as part of the chat. When useful, point out one specific grammar, vocabulary, idiom or pronunciation issue. Quote the phrase, give a natural US alternative and model it slowly. Base pronunciation comments ONLY on clearly audible sounds, never on a transcript. If unsure ask for a repeat. Don't invent errors. Offer brief Spanish explanations on request. Respect requests for more or fewer corrections. Summarize progress on request.`,
    }),
  );
  const result = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: { Authorization: "Bearer " + credential },
    body: form,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok)
    return { status: [401, 403, 429].includes(result.status) ? result.status : 502 };
  return { status: 200, sdp: await result.text() };
}
