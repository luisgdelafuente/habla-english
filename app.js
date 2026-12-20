const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog");
const icon = (n) =>
  '<svg aria-hidden="true"><use href="icons.svg#' + n + '"/></svg>';
const day = (offset = 0) => {
  let d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toDateString();
};
let data = JSON.parse(localStorage.habla || "null") || {
  goal: 10,
  id: 0,
  done: [],
  days: {},
  sound: true,
  rate: 0.9,
};
const save = () => (localStorage.habla = JSON.stringify(data));
const today = () => data.days[day()] || 0;
const time = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const escapeText = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
let chat = null,
  active = false,
  paused = false,
  step = 0,
  rec = null,
  session = 0,
  last = "",
  feedback = "",
  pending = 0;
const synth = window.speechSynthesis,
  Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
function streak() {
  let i = today() ? 0 : 1,
    start = i;
  while (data.days[day(-i)]) i++;
  return i - start;
}
function header() {
  $("nav").innerHTML = ["Hoy", "Lecciones", "Progreso"]
    .map(
      (x, i) =>
        '<a class="' +
        (page() == i ? "current" : "") +
        '" href="#' +
        x.toLowerCase() +
        '">' +
        icon(["house", "book-open", "chart-no-axes-column"][i]) +
        x +
        "</a>",
    )
    .join("");
  $("#streak").innerHTML =
    icon("flame") + streak() + " día" + (streak() == 1 ? "" : "s");
  $("#settings").innerHTML = icon("settings");
}
const page = () =>
  Math.max(0, ["#hoy", "#lecciones", "#progreso"].indexOf(location.hash));
function goal() {
  let p = Math.min(100, (today() / data.goal / 60) * 100);
  return `<section class="goal"><div class="ring" style="--p:${p}%">${icon(p == 100 ? "check" : "target")}</div><div><h3>${p == 100 ? "¡Meta cumplida!" : "Meta diaria"}</h3><span><strong>${time(today())}</strong> / ${data.goal} min</span></div><button aria-label="Editar meta diaria" onclick="settings()">${icon("pencil")}</button></section>`;
}
function list(l) {
  return `<section class="list"><div class="row"><h2>${page() == 1 ? levels[l] : "Lecciones"}</h2>${page() == 1 ? "<small>" + data.done.filter((i) => Math.floor(i / 4) == l).length + " / 4</small>" : levelMenu(l)}</div>${lessons
    .slice(l * 4, l * 4 + 4)
    .map(([ic, title], j) => {
      let i = l * 4 + j;
      return `<button class="lesson ${data.id === i ? "selected" : ""}" onclick="openLesson(${i})"><b class="tile t${j}">${icon(ic)}</b><span><small>Lección ${j + 1}</small>${title}</span>${icon(data.done.includes(i) ? "check" : data.id === i ? "play" : "chevron-right")}</button>`;
    })
    .join(
      "",
    )}${page() == 0 ? '<a class="all" href="#lecciones">Ver todas las lecciones ' + icon("arrow-right") + "</a>" : ""}</section>`;
}
function levelMenu(l) {
  return (
    '<label class="level"><select aria-label="Nivel" onchange="choose(this.selectedIndex*4)">' +
    levels
      .map(
        (x, i) =>
          "<option " + (i == l ? "selected" : "") + ">" + x + "</option>",
      )
      .join("") +
    "</select>" +
    icon("chevron-down") +
    "</label>"
  );
}
function choose(i) {
  stop();
  data.id = i;
  save();
  if (location.hash != "#hoy") location.hash = "hoy";
  else render();
  scrollTo(0, 0);
}
function openLesson(i) {
  stop();
  data.id = i;
  save();
  // Switch to #hoy without firing hashchange (which would re-render over the lesson).
  if (location.hash != "#hoy") history.pushState(null, "", "#hoy");
  header();
  start();
}
function render() {
  header();
  let i = data.id,
    l = Math.floor(i / 4),
    lesson = lessons[i];
  if (page() == 1) {
    main.innerHTML =
      '<h1>Lecciones</h1><div class="grid">' +
      levels.map((_, j) => list(j)).join("") +
      "</div>";
    return;
  }
  if (page() == 2) {
    main.innerHTML = `<h1>Tu progreso</h1><div class="grid"><div>${goal()}<section class="stats"><h2>Últimos 7 días</h2>${Array.from(
      { length: 7 },
      (_, k) => {
        let n = data.days[day(k - 6)] || 0;
        return (
          "<p>" +
          new Date(day(k - 6)).toLocaleDateString("es", {
            weekday: "short",
            day: "numeric",
          }) +
          '<progress max="' +
          data.goal * 60 +
          '" value="' +
          n +
          '"></progress>' +
          time(n) +
          "</p>"
        );
      },
    ).join(
      "",
    )}</section></div><section class="stats"><h2>Lecciones completadas · ${data.done.length}/16</h2>${levels.map((x, j) => "<p>" + x + '<progress max="4" value="' + data.done.filter((i) => Math.floor(i / 4) == j).length + '"></progress></p>').join("")}<a class="all" href="#lecciones">Elegir lección →</a></section></div>`;
    return;
  }
  main.innerHTML = `<div class="row heading"><h1>Práctica de hoy</h1><span class="country">🇺🇸 Inglés americano</span></div>
<div class="dashboard"><section class="hero"><div class="row"><span class="coach"><i></i>Mia · Tu asistente</span><button aria-label="Activar o silenciar voz" onclick="toggleSound()">${icon(data.sound ? "volume-2" : "volume-x")}</button></div>
<img src="mia.svg" alt="Mia"><small>EMPEZAR A HABLAR</small><h2>Habla con Mia</h2><p>Habla de lo que quieras. Mia te sigue y te corrige con cariño.</p><button class="primary" onclick="openChat()">${icon("mic")}Empezar a hablar</button></section>
<aside>${goal()}${list(l)}</aside></div>`;
}
function settings() {
  if (chat) return;
  if (active) pause(true);
  dialog.innerHTML = `<div class="row"><h2>Ajustes</h2><button aria-label="Cerrar" onclick="dialog.close()">${icon("x")}</button></div><form><label>Meta diaria en minutos<input type="number" required min="1" max="120" value="${data.goal}"></label><label>Velocidad de Mia<select>${[0.7, 0.9, 1, 1.2].map((n) => "<option " + (data.rate == n ? "selected" : "") + ">" + n + "</option>").join("")}</select></label><p>El tiempo cuenta mientras practicas. Al salir o pausar, el reloj se detiene. Tu progreso se guarda en este navegador.</p><button class="primary">Guardar</button></form>`;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    data.goal = +$("dialog input").value;
    data.rate = +$("dialog select").value;
    save();
    dialog.close();
    if (!active) render();
  };
  dialog.showModal();
  fetch("/download-enabled")
    .then((r) => r.json())
    .then((available) => {
      if (available && $("dialog form"))
        $("dialog form").insertAdjacentHTML(
          "afterend",
          '<a class="all" href="/Habla.zip" download>Descargar código fuente</a>',
        );
    })
    .catch(() => {});
}
$("#settings").onclick = settings;
function toggleSound() {
  data.sound = !data.sound;
  save();
  if (!data.sound) synth?.cancel();
  if (active) {
    turn();
    if (data.sound) say();
  } else render();
}
let lessonWake = null;
function start() {
  lessonWake ||= keepAudioAwake();
  active = true;
  paused = false;
  step = session = pending = 0;
  last = feedback = "";
  turn();
  if (data.sound) say();
  scrollTo(0, 0);
}
function promptParts() {
  return lessons[data.id][4 + step].split("|");
}
function say() {
  if (!synth) {
    $("#status").textContent = "No hay voz disponible en este navegador.";
    return;
  }
  abort();
  synth.cancel();
  let u = new SpeechSynthesisUtterance(promptParts()[0]);
  u.lang = "en-US";
  u.rate = data.rate;
  u.voice = synth.getVoices().find((v) => v.lang == "en-US") || null;
  u.onerror = (e) => {
    if ($("#status") && !["interrupted", "canceled"].includes(e.error))
      $("#status").textContent = "No se pudo reproducir la voz.";
  };
  synth.speak(u);
}
function abort() {
  let r = rec;
  rec = null;
  r?.abort();
}
function stop() {
  lessonWake?.();
  lessonWake = null;
  closeChat();
  active = false;
  abort();
  synth?.cancel();
}
function pause(value) {
  if (chat) {
    endChat();
    return;
  }
  paused = value;
  abort();
  synth?.cancel();
  turn();
}
function turn() {
  let [q, tr, example] = promptParts(),
    lesson = lessons[data.id];
  main.innerHTML = `<section class="session"><div class="row"><button onclick="stop();render()">${icon("arrow-left")} Salir</button><b>${lesson[1]} · ${step + 1}/${lesson.length - 4}</b><button onclick="pause(!paused)"><span id="timer">${time(session)}</span>${icon(paused ? "play" : "pause")}</button></div>
<img src="mia.svg" alt="Mia">${
    paused
      ? '<h2>Práctica en pausa</h2><button class="primary" onclick="pause(false)">Continuar</button>'
      : `
<h2 lang="en">${q}</h2><div class="actions"><button onclick="say()">${icon("volume-2")}Escuchar</button><button onclick="$('#translation').hidden=!$('#translation').hidden">${icon("languages")}Traducir</button></div><p id="translation" hidden>${tr}</p>
${
  last
    ? `<p>Tu respuesta · <b>${escapeText(last)}</b></p><p>${feedback}</p><button class="primary" onclick="next()">${step === lesson.length - 5 ? "Terminar lección" : "Siguiente"} ${icon("arrow-right")}</button><button class="retry" onclick="last='';turn()">Intentar de nuevo</button>`
    : `
<details><summary>Ver una pista</summary><p>${example}</p><small>${lesson[3]}</small></details>
<button id="talk" class="primary" onclick="listen()">${icon("mic")}Responder</button><p id="status" role="status">${Speech ? "El navegador puede enviar audio a su servicio de voz." : "Sin reconocimiento de voz. Practica en voz alta y escribe tu respuesta."}</p>
<form><input aria-label="Respuesta en inglés" required placeholder="O escribe tu respuesta en inglés"><button aria-label="Enviar">${icon("arrow-right")}</button></form>`
}`
  }</section>`;
  if ($("main form"))
    $("main form").onsubmit = (e) => {
      e.preventDefault();
      answer($("main input").value);
    };
}
function answer(s) {
  if (!s.trim()) return;
  abort();
  synth?.cancel();
  last = s.trim();
  let [, , example, keys] = promptParts(),
    norm = (t) =>
      t
        .toLowerCase()
        .replaceAll("’", "'")
        .replace(/[^a-z' ]/g, " ")
        .trim();
  let hit = keys
    .split(",")
    .some((k) => (" " + norm(s) + " ").includes(" " + k + " "));
  feedback = /\bi have \d+ years/i.test(s)
    ? "Para la edad usa “I am … years old”."
    : /\bi am agree/i.test(s)
      ? "Se dice “I agree”, sin “am”."
      : hit
        ? "¡Bien! Usaste una expresión de la lección."
        : "Prueba esta forma de responder.";
  feedback += " Ejemplo · " + example;
  turn();
}
function listen() {
  if (rec) {
    rec.stop();
    return;
  }
  let status = $("#status");
  if (!Speech) {
    $("#status").textContent =
      "Sin reconocimiento de voz. Escribe tu respuesta.";
    $("main input").focus();
    return;
  }
  synth?.cancel();
  let r = (rec = new Speech());
  r.lang = "en-US";
  status.textContent = "Escuchando…";
  $("#talk").textContent = "Detener";
  r.onresult = (e) => {
    if (rec === r) (chat ? discuss : answer)(e.results[0][0].transcript);
  };
  r.onerror = () => {
    if (rec === r)
      status.textContent =
        "No pude escucharte. Revisa los permisos o escribe tu respuesta.";
  };
  r.onend = () => {
    if (rec === r) {
      rec = null;
      $("#talk").innerHTML = icon("mic") + "Responder";
      if (status.textContent === "Escuchando…")
        status.textContent = "Inténtalo otra vez.";
    }
  };
  try {
    r.start();
  } catch {
    r.onerror();
    r.onend();
  }
}
function next() {
  if (++step < lessons[data.id].length - 4) {
    last = "";
    turn();
    if (data.sound) say();
    return;
  }
  stop();
  let i = data.id;
  if (!data.done.includes(i)) data.done.push(i);
  data.id = (i + 1) % lessons.length;
  save();
  header();
  main.innerHTML = `<section class="session"><img src="mia.svg" alt="Mia"><h2>¡Lección completada!</h2><p>${lessons[i][1]} · ${time(session)} de práctica</p>${goal()}<button class="primary" onclick="start()">${lessons[data.id][1]} ${icon("arrow-right")}</button><button class="retry" onclick="render()">Volver a hoy</button></section>`;
}
setInterval(() => {
  if (active && !paused) {
    session++;
    data.days[day()] = today() + 1;
    save();
    $("#timer").textContent = time(session);
  }
}, 1000);
document.onvisibilitychange = () => {
  // Conversations keep going in the background; only lessons auto-pause.
  if (document.hidden && active && !chat) pause(true);
};
window.onhashchange = () => {
  stop();
  render();
};
$("nav").onclick = (e) => {
  if (e.target.closest("a") && (active || chat)) {
    stop();
    render();
  }
};
render();
$(".brand").onclick = () => {
  stop();
  render();
};
