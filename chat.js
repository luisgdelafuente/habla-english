async function openChat() {
  dialog.innerHTML = `<div class="row"><h2>Empezar a hablar</h2><button aria-label="Cerrar" onclick="dialog.close()">${icon("x")}</button></div><p style="margin-top:18px">Habla de cualquier tema con Mia. Recibe sugerencias de pronunciación, vocabulario y gramática. La voz en directo envía audio a OpenAI.</p><button id="live" class="primary" disabled onclick="beginChat(true)">${icon("mic")} Voz en directo</button><p id="availability" role="status">Comprobando conexión…</p><button class="retry" onclick="beginChat(false)">${icon("message-circle")} Practicar con guía</button><button id="sim" class="retry" disabled onclick="beginSimulation('lesson')">${icon("users")} Ver una simulación</button><button id="debate" class="retry" disabled onclick="beginSimulation('debate')">${icon("globe")} Ver un debate</button><p>La guía usa preguntas preparadas y corrige algunas expresiones por escrito. No evalúa la pronunciación. El navegador puede enviar audio a su servicio de voz.</p>`;
  dialog.showModal();
  const liveButton = $("#live");
  let enabled = false,
    needsPasscode = false;
  try {
    ({ enabled, passcode: needsPasscode } = await (
      await fetch("/voice", { signal: AbortSignal.timeout(8000) })
    ).json());
  } catch {
    if ($("#live") === liveButton)
      $("#availability").textContent =
        "No se pudo comprobar el servidor. Recarga la página.";
    return;
  }
  if ($("#live") !== liveButton || !dialog.open) return;
  $("#availability").textContent = "";
  $("#sim").disabled = $("#debate").disabled = !enabled;
  if (document.featurePolicy?.allowsFeature("microphone") === false) {
    $("#availability").textContent =
      "La vista previa bloquea el micrófono. Usa «Open in browser» para abrir Habla en una pestaña independiente.";
    return;
  }
  if (enabled) {
    if (needsPasscode && !localStorage.hablaPasscode)
      liveButton.insertAdjacentHTML(
        "beforebegin",
        `<div id="keyPanel"><label for="passcode">Código de acceso</label><input id="passcode" type="password" autocomplete="current-password" spellcheck="false" maxlength="200"><p>Solo la primera vez. Se guarda en este dispositivo.</p></div>`,
      );
    liveButton.disabled = false;
    liveButton.onclick = () => {
      const field = $("#passcode");
      if (field) {
        if (!field.value.trim()) {
          $("#availability").textContent = "Escribe el código de acceso.";
          field.focus();
          return;
        }
        localStorage.hablaPasscode = field.value.trim();
      }
      beginChat(true);
    };
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices) {
    $("#availability").textContent =
      "Abre Habla en una pestaña segura con acceso al micrófono.";
    return;
  }
  liveButton.insertAdjacentHTML(
    "beforebegin",
    `<div id="keyPanel"><label for="voiceKey">Clave de API de OpenAI</label><input id="voiceKey" type="password" placeholder="sk-…" autocomplete="off" spellcheck="false" maxlength="515"><p>Solo para esta llamada. El servidor de Habla usa la clave para conectar con OpenAI y no la guarda. La API se cobra por separado.</p><a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">Obtener una clave ↗</a></div>`,
  );
  const field = $("#voiceKey");
  liveButton.disabled = false;
  field.oninput = () => {
    $("#availability").textContent = "";
  };
  liveButton.onclick = () => {
    if (!/^sk-[A-Za-z0-9_-]{10,512}$/.test(field.value.trim())) {
      $("#availability").textContent =
        "Pega la clave completa de OpenAI que empieza por sk- en el campo de arriba.";
      field.focus();
      return;
    }
    beginChat(true);
  };
  field.onkeydown = (e) => {
    if (e.key === "Enter") liveButton.click();
  };
  dialog.addEventListener(
    "close",
    () => {
      field.value = "";
    },
    { once: true },
  );
}
// Bluetooth headsets and some sound cards go to sleep between sentences and
// clip the first word when they wake up. An inaudible tone keeps them awake.
function keepAudioAwake() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(),
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.frequency.value = 30;
    gain.gain.value = 0.002;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    ctx.resume();
    return () => ctx.close();
  } catch {
    return () => {};
  }
}
function closeChat() {
  if (!chat) return;
  const old = chat;
  chat = null;
  old.stream?.getTracks().forEach((t) => t.stop());
  old.pc?.close();
  old.audio?.pause();
  old.wake?.();
  $("#settings").disabled = false;
}
function endChat() {
  const sim = chat?.sim;
  stop();
  header();
  $(".session").innerHTML =
    (sim
      ? "<h2>" + (sim === "debate" ? "Debate terminado" : "Simulación terminada") + "</h2>"
      : "<h2>Conversación terminada</h2><p>" + time(session) + " de práctica</p>") +
    $(".transcript").outerHTML +
    '<button class="primary" onclick="render()">Volver a hoy</button>';
}
function fitHeader() {
  document.documentElement.style.setProperty(
    "--header",
    $("header").offsetHeight + "px",
  );
}
addEventListener("resize", fitHeader);
function logLine(text, mine = false, name = mine ? "Tú" : "Mia") {
  const el = document.createElement("p");
  el.textContent = name + " · " + text;
  if (mine) el.className = "student";
  const box = $(".transcript");
  box.prepend(el);
  box.scrollTop = 0;
  if (!mine && !chat.live && !chat.sim && data.sound && synth) {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = data.rate;
    synth.speak(u);
  }
  return el;
}
async function beginChat(live) {
  const input = $("#voiceKey");
  let apiKey = live ? input?.value.trim() : undefined;
  if (input) input.value = "";
  dialog.close();
  $("#settings").disabled = true;
  const c = (chat = { live, count: 0, wake: keepAudioAwake() });
  session = 0;
  paused = false;
  active = !live;
  main.innerHTML = `<section class="session chat"><div class="row"><span></span><b>${live ? "En directo" : "Con guía"} · ${levels[Math.floor(data.id / 4)].slice(0, 2)}</b><span id="timer">0:00</span></div><img src="mia.svg" alt="Mia"><h2>Habla con Mia</h2><div class="transcript" aria-live="polite"></div><p id="status" role="status">${live ? "Permite el acceso al micrófono en tu navegador para empezar." : "Habla o escribe en inglés."}</p>${live ? '<div class="chat-actions"><button id="mute" class="primary" disabled>Pausar</button><button class="primary end" onclick="endChat()">Terminar</button></div>' : '<form><input required aria-label="Mensaje" placeholder="Escribe en inglés"><button aria-label="Enviar">' + icon("arrow-right") + '</button></form><div class="chat-actions"><button id="talk" class="primary" onclick="listen()">Responder</button><button class="primary end" onclick="endChat()">Terminar</button></div>'}</section>`;
  fitHeader();
  if (!live) {
    logLine(
      "Hey! How was your day? We can talk about food, work, travel, or anything you like.",
    );
    $("main form").onsubmit = (e) => {
      e.preventDefault();
      discuss($("main input").value);
    };
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (chat !== c) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    $("#status").textContent = "Conectando con Mia…";
    c.stream = stream;
    const pc = (c.pc = new RTCPeerConnection()),
      audio = (c.audio = new Audio());
    audio.autoplay = true;
    pc.ontrack = (e) => (audio.srcObject = e.streams[0]);
    const track = stream.getAudioTracks()[0];
    pc.addTrack(track, stream);
    const dc = pc.createDataChannel("oai-events");
    dc.onopen = () => {
      if (chat !== c) return;
      active = true;
      $("#status").textContent = "Micrófono activo · Habla con Mia";
      $("#mute").disabled = false;
      $("#mute").onclick = () => {
        track.enabled = !track.enabled;
        paused = !track.enabled;
        audio.muted = paused;
        $("#mute").textContent = paused ? "Continuar" : "Pausar";
        $("#status").textContent = paused
          ? "En pausa · Mia no te escucha"
          : "Micrófono activo · Habla con Mia";
      };
      dc.send(JSON.stringify({ type: "response.create" }));
    };
    dc.onmessage = (e) => {
      if (chat !== c) return;
      const event = JSON.parse(e.data),
        lines = (c.lines ||= {}),
        id = event.item_id;
      const show = (mine, text) => {
        lines[id] ||= logLine("", mine);
        lines[id].textContent = (mine ? "Tú · " : "Mia · ") + text;
      };
      // Reserve the learner's line as soon as they stop talking, so it sits
      // in the right place even though its transcript arrives later.
      if (event.type === "input_audio_buffer.committed") show(true, "…");
      if (
        event.type === "conversation.item.input_audio_transcription.completed"
      ) {
        if (event.transcript.trim()) show(true, event.transcript.trim());
        else lines[id]?.remove();
      }
      // Stream Mia's words as she speaks instead of waiting for the end.
      if (event.type === "response.output_audio_transcript.delta")
        show(false, (lines[id]?.textContent.slice(6) || "") + event.delta);
      if (event.type === "response.output_audio_transcript.done")
        show(false, event.transcript);
      if (event.type === "error") failed();
    };
    pc.onconnectionstatechange = () => {
      if (["closed", "failed", "disconnected"].includes(pc.connectionState))
        failed();
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const r = await fetch("/voice", {
      method: "POST",
      signal: AbortSignal.timeout(25000),
      headers: {
        "Content-Type": "application/json",
        level: Math.floor(data.id / 4),
      },
      body: JSON.stringify({
        sdp: offer.sdp,
        apiKey,
        passcode: localStorage.hablaPasscode,
      }),
      redirect: "error",
      cache: "no-store",
    });
    apiKey = undefined;
    if (chat !== c) return;
    if (r.status === 423) delete localStorage.hablaPasscode;
    if (!r.ok)
      return failed(
        {
          401: "Clave no válida. Comprueba tu clave de API de OpenAI.",
          403: "Acceso denegado. Abre la vista en el navegador y comprueba los permisos del proyecto.",
          423: "Código de acceso incorrecto. Vuelve a intentarlo.",
          429: "Comprueba tu saldo y los límites de uso de la API.",
        }[r.status],
      );
    await pc.setRemoteDescription({ type: "answer", sdp: await r.text() });
    setTimeout(() => {
      if (chat === c && !active) failed();
    }, 15000);
  } catch (error) {
    failed(
      error.name === "NotAllowedError"
        ? "Permite el acceso al micrófono. Si estás en la vista previa, abre Habla en el navegador."
        : undefined,
    );
  }
  function failed(message) {
    if (chat !== c) return;
    stop();
    $("#status").textContent =
      message ||
      "Sin conexión de voz. Comprueba el micrófono y la configuración del servidor.";
    $("#mute").outerHTML =
      '<button class="primary" onclick="render();openChat()">Volver a intentar</button>';
  }
}
const corrections = [
  [/\bi(?: am|['’]m) agree\b/i, "I agree."],
  [/\bi have (\d+) years(?: old)?\b/i, "I am $1 years old."],
  [/\bdepend(?:s)? of\b/i, "depend on / depends on"],
  [/\bpeople is\b/i, "people are"],
  [/\bi am boring\b/i, "I’m bored (si te aburres)."],
  [/\bmake a photo\b/i, "take a photo"],
  [/\bi like (play|go|eat|read|watch)\b/i, "I like to $1"],
  [/\bmore better\b/i, "better"],
  [/\bdiscuss about\b/i, "discuss + topic"],
  [/\b(?:i am|i'm) (teacher|student|doctor)\b/i, "I’m a $1."],
];
function discuss(s) {
  if (!s.trim()) return;
  abort();
  logLine(s, true);
  $("main input").value = "";
  $("#talk").textContent = "Responder";
  $("#status").textContent = "Habla o escribe en inglés.";
  let correction = corrections.find(([pattern]) => pattern.test(s));
  if (correction) {
    let [pattern, fix] = correction;
    $("#status").textContent =
      "Sugerencia · " +
      s.match(pattern)[0] +
      " → " +
      s.match(pattern)[0].replace(pattern, fix);
  }
  const topics = [
    [
      /food|eat|dinner|cook|pizza|lunch/i,
      [
        "What dish would you recommend?",
        "How do you make it?",
        "Who do you usually share it with?",
      ],
    ],
    [
      /work|job|school|study/i,
      [
        "What’s a typical day like for you?",
        "What part do you enjoy most?",
        "What would you change about it?",
      ],
    ],
    [
      /travel|trip|vacation|visit/i,
      [
        "Where would you love to go next?",
        "What would you do there?",
        "Would you go alone or with friends?",
      ],
    ],
    [
      /bad|sad|tired|stress/i,
      ["I’m sorry to hear that. What happened?", "What helps you unwind?"],
    ],
    [
      /music|movie|sport|soccer|play/i,
      ["How did you get into that?", "Who do you share that interest with?"],
    ],
  ];
  let t = topics.find(([re]) => re.test(s));
  if (t && chat.topic !== t[0].source) {
    chat.topic = t[0].source;
    chat.questions = t[1];
  }
  let general = [
    "Can you tell me a little more about that?",
    "How does that make you feel?",
    "Can you give me an example?",
    "What would you like to happen next?",
    "What else is on your mind?",
  ];
  logLine(chat.questions?.shift() || general[chat.count++ % general.length]);
}
window.onpagehide = stop;

// ---- Simulation: an AI student (Lucía) talks with Mia, with voices ----
const simulations = {
  lesson: {
    tag: "Simulación",
    title: "Lucía habla con Mia",
    roles: ["teacher", "student"],
    names: { teacher: "Mia", student: "Lucía" },
    turns: 20,
  },
  debate: {
    tag: "Debate en directo",
    title: "Daniel vs. Victor",
    noLevel: true,
    roles: () => (Math.random() < 0.5 ? ["left", "right"] : ["right", "left"]),
    names: { left: "Daniel", right: "Victor" },
    turns: 200, // keeps going until Terminar
  },
};
async function beginSimulation(mode) {
  const sim = simulations[mode],
    roles = typeof sim.roles === "function" ? sim.roles() : sim.roles;
  dialog.close();
  $("#settings").disabled = true;
  // One audio element, unlocked during the click so later turns can autoplay (iOS).
  const audio = new Audio();
  audio.src =
    "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
  audio.play().catch(() => {});
  const c = (chat = {
    sim: mode,
    audio,
    history: [],
    paused: false,
    wake: keepAudioAwake(),
  });
  session = 0;
  paused = false;
  active = false;
  const level = Math.floor(data.id / 4),
    topic = Math.floor(Math.random() * 8),
    turns = sim.turns;
  main.innerHTML = `<section class="session chat"><div class="row"><span></span><b>${sim.tag}${sim.noLevel ? "" : " · " + levels[level].slice(0, 2)}</b><span></span></div><img src="mia.svg" alt="Mia"><h2>${sim.title}</h2><p id="topic"></p><div class="transcript" aria-live="polite"></div><p id="status" role="status">Preparando la conversación…</p><div class="chat-actions"><button id="mute" class="primary">Pausar</button><button class="primary end" onclick="endChat()">Terminar</button></div></section>`;
  fitHeader();
  const status = (text) => chat === c && ($("#status").textContent = text);
  $("#mute").onclick = () => {
    c.paused = !c.paused;
    $("#mute").textContent = c.paused ? "Continuar" : "Pausar";
    if (c.paused) {
      audio.pause();
      status("En pausa");
    } else {
      if (audio.src.startsWith("blob:") && !audio.ended) audio.play().catch(() => {});
      status(c.speaking || "");
      c.resume?.();
    }
  };
  const post = (path, body) =>
    fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, passcode: localStorage.hablaPasscode }),
      signal: AbortSignal.timeout(30000),
    }).then((r) => {
      if (!r.ok) throw r.status;
      return r;
    });
  // Fetch one line's text, then its voice.
  const nextLine = async (role) => {
    const { text, topic: subject } = await (
      await post("/simulate", { mode, role, level, topic, history: c.history })
    ).json();
    if (chat === c && !c.topic && mode === "debate")
      $("#topic").textContent = "Tema · " + (c.topic = subject);
    const blob = await (await post("/speak", { role, text })).blob();
    return { role, text, url: URL.createObjectURL(blob) };
  };
  const waitResume = () =>
    new Promise((resolve) => {
      if (!c.paused) return resolve();
      c.resume = () => {
        c.resume = null;
        resolve();
      };
    });
  const play = (url) =>
    new Promise((resolve) => {
      audio.onended = audio.onerror = resolve;
      audio.src = url;
      if (!c.paused) audio.play().catch(resolve);
    });
  try {
    let role = roles[0],
      pending = nextLine(role);
    for (let turn = 0; turn < turns; turn++) {
      const line = await pending;
      if (chat !== c) return;
      await waitResume();
      if (chat !== c) return;
      c.history.push({ role: line.role, text: line.text });
      const second = line.role === roles[1];
      logLine(line.text, second, sim.names[line.role]);
      // Prepare the next line while this one is playing.
      role = second ? roles[0] : roles[1];
      pending = turn < turns - 1 ? nextLine(role) : null;
      pending?.catch(() => {});
      c.speaking = sim.names[line.role] + " está hablando…";
      status(c.speaking);
      await play(line.url);
      URL.revokeObjectURL(line.url);
      if (chat !== c) return;
      c.speaking = "";
      status(c.paused ? "En pausa" : "…");
    }
    endChat();
  } catch (error) {
    status(
      error === 429
        ? "Comprueba tu saldo y los límites de uso de la API."
        : "No se pudo continuar la simulación. Inténtalo de nuevo.",
    );
  }
}
