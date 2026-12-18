import http from "node:http";
import { readFile } from "node:fs/promises";
const key = process.env.OPENAI_API_KEY;
const files = {
  "/index.html": "text/html",
  "/style.css": "text/css",
  "/font.woff2": "font/woff2",
  "/mia.svg": "image/svg+xml",
  "/icons.svg": "image/svg+xml",
  "/app.js": "text/javascript",
  "/chat.js": "text/javascript",
  "/lessons.js": "text/javascript",
};
if (process.env.SOURCE_DOWNLOAD === "1")
  files["/Habla.zip"] = "application/zip";
http
  .createServer(async (req, res) => {
    const path = req.url === "/" ? "/index.html" : req.url;
    const fail = (code) => {
      res.writeHead(code);
      res.end();
    };
    try {
      if (path === "/voice") {
        res.setHeader("Cache-Control", "no-store");
        if (req.method === "GET")
          return res.end(JSON.stringify({ enabled: !!key }));
        if (
          req.method !== "POST" ||
          req.headers["content-type"] !== "application/json" ||
          new URL(req.headers.origin).host !== req.headers.host
        )
          return fail(403);
        let raw = "";
        for await (const part of req) {
          raw += part;
          if (raw.length > 50000) return fail(413);
        }
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return fail(400);
        }
        const { sdp, apiKey } = body || {};
        if (typeof sdp !== "string" || !sdp.startsWith("v=0")) return fail(400);
        const credential = key || apiKey;
        if (
          typeof credential !== "string" ||
          !/^sk-[A-Za-z0-9_-]{10,512}$/.test(credential)
        )
          return fail(401);
        const level =
          ["A1", "A2", "B1", "B2"][Number(req.headers.level)] || "A1";
        const form = new FormData();
        form.set("sdp", sdp);
        form.set(
          "session",
          JSON.stringify({
            type: "realtime",
            model: "gpt-realtime",
            audio: {
              input: {
                transcription: {
                  model: "gpt-4o-mini-transcribe",
                  language: "en",
                },
                turn_detection: { type: "semantic_vad", eagerness: "low" },
              },
              output: { voice: "marin" },
            },
            instructions: `You are Mia, a warm American English conversation partner for a Spanish speaker at CEFR level ${level}. Speak natural American English appropriate to this level. Start by asking what they want to chat about. Follow their topic, remember details, react like a friend and ask one relevant follow-up. Keep replies to 2-4 short sentences. Coach gently as part of the chat. When useful, point out one specific grammar, vocabulary, idiom or pronunciation issue. Quote the phrase, give a natural US alternative and model it slowly. Base pronunciation comments ONLY on clearly audible sounds, never on a transcript. If unsure ask for a repeat. Don't invent errors. Offer brief Spanish explanations on request. Respect requests for more or fewer corrections. Summarize progress on request.`,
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
          return fail(
            [401, 403, 429].includes(result.status) ? result.status : 502,
          );
        res.setHeader("Content-Type", "application/sdp");
        return res.end(await result.text());
      }
      if (path === "/download-enabled")
        return res.end(JSON.stringify(!!files["/Habla.zip"]));
      if (!Object.hasOwn(files, path)) return fail(404);
      res.setHeader("Content-Type", files[path]);
      res.end(await readFile(new URL("." + path, import.meta.url)));
    } catch {
      fail(500);
    }
  })
  .listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1");
