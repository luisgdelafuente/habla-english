# Habla

Run with Node.js 22 or newer. No packages to install.

    node server.mjs

Open http://localhost:3000 in Chrome. Choose a level, set a daily goal and start a lesson. Progress stays in local storage on this device. The timer measures active session time, including listening and reading. Lesson hints and guided chat use simple phrase matching. Speech recognition depends on the browser and may use a remote service.

## Live conversation

Set OPENAI_API_KEY in the server environment and restart Node. For example, in Bash run

    read -rs -p "OpenAI API key " OPENAI_API_KEY
    export OPENAI_API_KEY
    node server.mjs

Choose Conversación libre, then Voz en directo. Allow microphone access. Ask Mia to correct every mistake or summarize key improvements. The browser streams audio via WebRTC to OpenAI and displays transcripts during the session. Pronunciation suggestions are approximate. Transcripts are not saved by this app. OpenAI usage is billed separately. Keep the key out of client code and Git.

The server defaults to loopback for personal use. Keep it private. Before wider deployment add authentication, request limits and spending controls, and serve over HTTPS. Anyone with server access could otherwise initiate billable sessions. Use HOST and PORT to configure binding.

## Files

- lessons.js contains the curriculum and phrase patterns
- app.js handles lessons, voice playback and local progress
- chat.js handles guided discussion and live voice
- server.mjs serves the app and exchanges WebRTC session descriptions with OpenAI
- DM Sans and Lucide are distributed with their respective licenses

For a single test call without a configured server key, use Conversación libre and enter a project API key in the masked field. Use only a trusted private preview over HTTPS or localhost. Habla sends the key to its server to create one OpenAI session and does not persist it. The field clears on starting or closing. The server environment option above lets you avoid reentering it.

## Testing

Run `npm test` with Node.js 22+ to check the server without using OpenAI credits. For a manual test launch `npm start`, open http://localhost:3000 in a separate Chrome tab, select **Conversación libre**, then select **Voz en directo**. With no configured key, an empty submission should focus the key field and display a prompt. Enter a funded API key only for a real call. Accept microphone access, talk to Mia, then select **Terminar**. If an embedded preview blocks microphone access, open the URL directly in the browser.

## Simulation

**Empezar a hablar → Ver una simulación** plays a conversation between Lucía, an AI student at the selected level who makes typical Spanish-speaker mistakes, and Mia, using the same teacher instructions as live voice. It runs turn by turn: `/simulate` writes the next line (gpt-5.4-mini) and `/speak` voices it (gpt-4o-mini-tts, a different voice for each speaker). The next line is prepared while the current one plays. A simulation stops after 20 lines, or when you tap Terminar.

**Ver un debate** is not a lesson: it plays a live-style argument between Daniel (liberal, moderate left) and Victor (hard-right nationalist), both fictional, on a random political topic. They talk like native speakers in a heated podcast, in short turns with interruptions and emotion, and it runs until you tap Terminar. They stay within televised-debate rules: no slurs, dehumanizing language, invented statistics or real politicians.

In live voice and the lesson simulation, Mia asks for every correction to be repeated, and keeps asking until the sentence is acceptable. It needs `OPENAI_API_KEY` on the server, and is billed to that key.

## Deploy to Netlify

`netlify.toml` publishes only the browser files (to `dist/`) and runs `/voice` as a Netlify Function (`netlify/functions/voice.mjs`). The function shares its OpenAI call with `server.mjs` through `voice-session.mjs`.

In the Netlify project settings → Environment variables, set:

- `OPENAI_API_KEY`: the server key. Mark it secret and scope it to Functions.
- `HABLA_PASSCODE`: a code you share only with the learner. Without it, anyone who finds the URL can start billable voice calls. The learner enters it once per device, and the code is kept in that browser.

Also set a monthly spending limit in the OpenAI dashboard. Locally the same `HABLA_PASSCODE` variable works with `node server.mjs`.
