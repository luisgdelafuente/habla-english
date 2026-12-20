import http from "node:http";
import { readFile } from "node:fs/promises";
import {
  createCall,
  sameText,
  simulateTurn,
  speakText,
} from "./voice-session.mjs";
const key = process.env.OPENAI_API_KEY;
const passcode = process.env.HABLA_PASSCODE;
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
          return res.end(JSON.stringify({ enabled: !!key, passcode: !!passcode }));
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
        if (passcode && !sameText(body?.passcode, passcode)) return fail(423);
        const result = await createCall({
          sdp: body?.sdp,
          credential: key || body?.apiKey,
          level: req.headers.level,
        });
        if (result.status !== 200) return fail(result.status);
        res.setHeader("Content-Type", "application/sdp");
        return res.end(result.sdp);
      }
      if (path === "/simulate" || path === "/speak") {
        res.setHeader("Cache-Control", "no-store");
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
        if (passcode && !sameText(body?.passcode, passcode)) return fail(423);
        const args = { ...body, credential: key || body?.apiKey };
        if (path === "/simulate") {
          const result = await simulateTurn(args);
          if (result.status !== 200) return fail(result.status);
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify({ text: result.text, topic: result.topic }));
        }
        const result = await speakText(args);
        if (result.status !== 200) return fail(result.status);
        res.setHeader("Content-Type", "audio/mpeg");
        return res.end(Buffer.from(result.audio));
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
