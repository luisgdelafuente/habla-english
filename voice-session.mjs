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
  `You are Mia, a warm American English conversation partner for a Spanish speaker at CEFR level ${cefr}. Speak natural American English appropriate to this level. Start by asking what they want to chat about. Follow their topic, remember details, react like a friend and ask one relevant follow-up. Keep replies to 2-4 short sentences. Coach gently as part of the chat. When useful, point out one specific grammar, vocabulary, idiom or pronunciation issue (only one at a time). Quote the phrase, give a natural US alternative, model it slowly, and ask the student to say the corrected sentence. Then check their repetition: if it is still wrong, kindly say exactly what is still off, model it again and ask them to repeat once more. Keep asking until the repetition is acceptable: correct and natural, not necessarily perfect. Then praise briefly and continue the conversation with a follow-up question. Never let a correction pass without a repetition, unless the student asks to skip it. Base pronunciation comments ONLY on clearly audible sounds, never on a transcript. If unsure ask for a repeat. Don't invent errors. Offer brief Spanish explanations on request. Respect requests for more or fewer corrections. Summarize progress on request.`;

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

// ---- Simulations: two AI agents talk, turn by turn ----

const lessonTopics = [
  "food and cooking",
  "a recent trip",
  "work or studies",
  "weekend plans",
  "a favorite movie or series",
  "family",
  "sports and staying healthy",
  "music",
];

const debateTopics = [
  "immigration and border control",
  "taxes and the welfare state",
  "climate change policy",
  "gun control",
  "crime and policing",
  "public healthcare",
  "free speech and social media",
  "globalization and national identity",
];

const plain = " Output only what you say, as plain text without markdown or stage directions.";

const studentInstructions = (cefr, topic) =>
  `You are Lucía, a Spanish woman from Madrid learning American English at CEFR level ${cefr}. You are in a spoken conversation with your English teacher Mia. You'd like to talk about ${topic}. Speak only English, like a real learner at ${cefr}: keep to 1-2 short sentences, use vocabulary and grammar typical of that level, and make realistic mistakes Spanish speakers make (for example "I have 30 years", "depend of", "I am agree", missing subjects like "Is very good", "people is", false friends like "actually" or "constipated", "make a photo"). Make about one mistake per normal reply, never point out your own mistakes, and don't make them in an obviously deliberate way. When Mia asks you to repeat a corrected sentence, say just that sentence: on your first try you sometimes still get a small part wrong (about half the time), and on later tries you get it right. Otherwise react naturally, share personal details, and ask Mia a question now and then.` +
  plain;

const debateRules =
  " This is a live, unscripted debate between two real people, like a heated podcast or cable-news segment. Talk like a native speaker in real conversation, not like a speech: contractions, natural rhythm, interjections (\"Oh, come on.\", \"No, no, hold on.\", \"That's not what I said!\"), using the other person's name, sarcasm, laughing at an argument you find absurd. You care deeply about this: show real passion, indignation, frustration and exasperation, ask pointed rhetorical questions, bring in personal stakes and stories from your own life. Don't be polite or balanced, don't summarize both sides, and don't be a pushover. Respond to what was just said, don't repeat yourself, and keep pushing the argument to new angles. Argue hard about policies, institutions and ideas; never use slurs, dehumanizing language, threats or attacks on people for their race, ethnicity, religion, nationality, gender or sexuality. Do not invent precise statistics or quotes, and do not mention real politicians by name." +
  plain;

// Vary turn length and shape like a real argument.
const debateStyles = [
  [0.25, "a very short jab or interjection, 1 to 8 words (like \"Oh, please.\" or \"That's just not true!\")"],
  [0.4, "one or two punchy sentences, under 30 words"],
  [0.15, "a passionate, heated mini-rant of 3 or 4 sentences, under 70 words"],
  [0.2, "start making your point, but you get cut off: stop mid-sentence after 8 to 20 words and end with an em dash (—)"],
];
function debateReminder(history) {
  if (!history.length)
    return "Your opening turn: state your position on the topic with passion in 1 to 3 punchy sentences, under 45 words.";
  const last = history.at(-1)?.text.trim() || "";
  const interrupted = last.endsWith("—");
  let pick = Math.random() * (interrupted ? 0.8 : 1),
    style = debateStyles[0][1];
  for (const [weight, text] of debateStyles)
    if ((pick -= weight) < 0) {
      style = text;
      break;
    }
  return (
    (interrupted
      ? "You just cut the other person off mid-sentence: jump straight in, reacting to what they were about to say. "
      : "") +
    "Your next turn: " +
    style +
    ". React to the last thing said, with emotion. Vary how you start: don't open with the same words as recent turns (avoid starting with \"Oh\")."
  );
}

const modes = {
  lesson: {
    topics: lessonTopics,
    opening: "(Lucía joins the call.)",
    roles: {
      teacher: (cefr) =>
        teacherInstructions(cefr) +
        " This conversation is a written transcript of a spoken chat: never comment on pronunciation, only on grammar, vocabulary and phrasing." +
        plain,
      student: studentInstructions,
    },
  },
  debate: {
    topics: debateTopics,
    opening: "(You're live. The host has just introduced the topic and turned to you first.)",
    reminder: debateReminder,
    roles: {
      left: (cefr, topic) =>
        `You are Daniel, a liberal, moderate-left American: you believe in a strong social safety net, regulated markets, climate action, civil rights and practical compromise. You are debating Victor, a hard-right commentator, about ${topic}. You're passionate: you get fired up and morally outraged when you think Victor is being cruel, reckless or dishonest, and you hit back hard with reasons, concrete everyday examples and sharp comebacks. Don't start your replies by agreeing with him; concede a point only when it is genuinely fair, and then say clearly where you still disagree.` +
        debateRules,
      right: (cefr, topic) =>
        `You are Victor, a far-right nationalist American commentator with hardline views: you want an immediate halt to immigration and large-scale deportations, the end of birthright citizenship, "America first" in everything, withdrawal from international agreements and organizations, much harsher punishments for crime, gutting the welfare state and most taxes, rolling back progressive social policies in the name of traditional family and Christian values, and you call climate policy an elite scam. You are debating Daniel, a liberal, about ${topic}. Argue your hardline position forcefully, with passion and conviction, and attack Daniel's ideas and the "establishment". Never soften your position, never start by agreeing with Daniel, and concede nothing.` +
        debateRules,
    },
  },
};

// history: [{ role, text }] with roles of the chosen mode
export async function simulateTurn({ credential, mode = "lesson", role, level, topic, history }) {
  if (typeof credential !== "string" || !keyPattern.test(credential))
    return { status: 401 };
  const config = Object.hasOwn(modes, mode) ? modes[mode] : null;
  if (!config || !Object.hasOwn(config.roles, role) || !Array.isArray(history))
    return { status: 400 };
  const turns = history.slice(-30);
  if (
    !turns.every(
      (t) =>
        Object.hasOwn(config.roles, t?.role) &&
        typeof t.text === "string" &&
        t.text.length <= 1500,
    )
  )
    return { status: 400 };
  const cefr = levels[Number(level)] || "A1";
  const subject = config.topics[Number(topic)] || config.topics[0];
  const messages = [{ role: "system", content: config.roles[role](cefr, subject) }];
  for (const t of turns)
    messages.push({ role: t.role === role ? "assistant" : "user", content: t.text });
  if (messages.length === 1) messages.push({ role: "user", content: config.opening });
  if (config.reminder)
    messages.push({ role: "system", content: config.reminder(turns) });
  const result = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + credential,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5.4-mini",
      reasoning_effort: "none",
      max_completion_tokens: mode === "debate" ? 120 : 260,
      messages,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok)
    return { status: [401, 403, 429].includes(result.status) ? result.status : 502 };
  const choice = (await result.json()).choices?.[0];
  let text = choice?.message?.content?.trim();
  // If the reply hit the length cap, end it at the last full sentence.
  if (text && choice.finish_reason === "length") {
    const end = Math.max(...[".", "!", "?"].map((p) => text.lastIndexOf(p)));
    if (end > 0) text = text.slice(0, end + 1);
  }
  return text ? { status: 200, text, topic: subject } : { status: 502 };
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
  left: {
    voice: "cedar",
    instructions:
      "A passionate American man in a live, heated argument: fired up, quick and conversational, exasperated or outraged when the words call for it, raising his voice at times, natural fast pace. If the line ends with a dash, he is cut off abruptly. Not a narrator.",
  },
  right: {
    voice: "onyx",
    instructions:
      "A fired-up American political commentator in a live, heated argument: angry, combative, mocking and sarcastic, raising his voice at times, natural fast pace. If the line ends with a dash, he is cut off abruptly. Not a narrator.",
  },
};

// Returns { status, audio?: ArrayBuffer } (mp3)
export async function speakText({ credential, role, text }) {
  if (typeof credential !== "string" || !keyPattern.test(credential))
    return { status: 401 };
  const speaker = Object.hasOwn(speakers, role) ? speakers[role] : null;
  if (!speaker || typeof text !== "string" || !text.trim() || text.length > 1500)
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
