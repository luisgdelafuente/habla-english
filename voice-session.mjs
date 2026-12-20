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

export const teacherInstructions = (cefr) =>
  `You are Mia, a warm American English conversation partner for a Spanish speaker at CEFR level ${cefr}. Speak natural American English appropriate to this level. Start by asking what they want to chat about. Follow their topic, remember details, react like a friend and ask one relevant follow-up. Keep replies to 2-4 short sentences. Coach gently as part of the chat. When useful, point out one specific grammar, vocabulary, idiom or pronunciation issue. Quote the phrase, give a natural US alternative and model it slowly. Base pronunciation comments ONLY on clearly audible sounds, never on a transcript. If unsure ask for a repeat. Don't invent errors. Offer brief Spanish explanations on request. Respect requests for more or fewer corrections. Summarize progress on request.`;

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
      instructions: teacherInstructions(cefr),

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

// ---- Simulated lesson: an AI student talks with Mia, turn by turn ----

export const topics = [
  "food and cooking",
  "a recent trip",
  "work or studies",
  "weekend plans",
  "a favorite movie or series",
  "family",
  "sports and staying healthy",
  "music",
];

const studentInstructions = (cefr, topic) =>
  `You are Lucía, a Spanish woman from Madrid learning American English at CEFR level ${cefr}. You are in a spoken conversation with your English teacher Mia. You'd like to talk about ${topic}. Speak only English, like a real learner at ${cefr}: keep to 1-2 short sentences, use vocabulary and grammar typical of that level, and make realistic mistakes Spanish speakers make (for example "I have 30 years", "depend of", "I am agree", missing subjects like "Is very good", "people is", false friends like "actually" or "constipated", "make a photo"). Make about one mistake per reply, never point out your own mistakes, and don't make them on purpose in an obvious way. When Mia corrects you, sometimes try the corrected phrase, sometimes keep talking. React naturally, share personal details, and ask Mia a question now and then. Output only what you say, no stage directions.`;

const textNote =
  " This conversation is a written transcript of a spoken chat: never comment on pronunciation, only on grammar, vocabulary and phrasing. Output only what you say, as plain text without markdown.";

// history: [{ role: "student" | "teacher", text }]
export async function simulateTurn({ credential, role, level, topic, history }) {
  if (typeof credential !== "string" || !keyPattern.test(credential))
    return { status: 401 };
  if (!["student", "teacher"].includes(role) || !Array.isArray(history))
    return { status: 400 };
  const turns = history.slice(-30);
  if (
    !turns.every(
      (t) =>
        ["student", "teacher"].includes(t?.role) &&
        typeof t.text === "string" &&
        t.text.length <= 800,
    )
  )
    return { status: 400 };
  const cefr = levels[Number(level)] || "A1";
  const subject = topics[Number(topic)] || topics[0];
  const system =
    role === "teacher"
      ? teacherInstructions(cefr) + textNote
      : studentInstructions(cefr, subject);
  const messages = [{ role: "system", content: system }];
  for (const t of turns)
    messages.push({
      role: t.role === role ? "assistant" : "user",
      content: t.text,
    });
  if (messages.length === 1)
    messages.push({ role: "user", content: "(Lucía joins the call.)" });
  const result = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + credential,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.4-mini",
      reasoning_effort: "none",
      max_completion_tokens: 220,
      messages,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok)
    return { status: [401, 403, 429].includes(result.status) ? result.status : 502 };
  const text = (await result.json()).choices?.[0]?.message?.content?.trim();
  return text ? { status: 200, text } : { status: 502 };
}

const speakers = {
  teacher: {
    voice: "marin",
    instructions:
      "Warm, friendly American English teacher. Clear, natural and encouraging, at a relaxed pace.",
  },
  student: {
    voice: "coral",
    instructions:
      "A Spanish woman from Madrid speaking English as a learner: light Spanish accent, a little hesitant, friendly.",
  },
};

// Returns { status, audio?: ArrayBuffer } (mp3)
export async function speakText({ credential, role, text }) {
  if (typeof credential !== "string" || !keyPattern.test(credential))
    return { status: 401 };
  const speaker = speakers[role];
  if (!speaker || typeof text !== "string" || !text.trim() || text.length > 800)
    return { status: 400 };
  const result = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + credential,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      input: text,
      response_format: "mp3",
      ...speaker,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok)
    return { status: [401, 403, 429].includes(result.status) ? result.status : 502 };
  return { status: 200, audio: await result.arrayBuffer() };
}
