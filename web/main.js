import { apiFetch, post, escapeHtml as esc, showToast } from "./api.js";
import { icon, buddy } from "./art.js";
import { home } from "./features/home-entry.js";
import { footprints } from "./features/blind-spot-summary.js";
import { workspace } from "./features/apprentice-card-flow.js";

const root = document.querySelector("main"),
  steps = document.querySelector("#steps");
const menu = document.querySelector("#menu");
document.querySelector("#history").insertAdjacentHTML("afterbegin", icon("trail"));
menu.querySelector("summary").insertAdjacentHTML("beforeend", icon("more"));
document.addEventListener("click", (e) => {
  if (!menu.contains(e.target) || e.target.closest("a")) menu.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu.open = false;
});
apiFetch("/api/status")
  .then((s) => (document.querySelector("#status").textContent = s.configured ? "AI 已配置" : "内置题库可用"))
  .catch(() => {});
let generation = 0;
async function route() {
  const here = ++generation;
  const active = () => generation === here;
  root.innerHTML = '<div class="loading">' + buddy("work") + "正在翻开笔记…</div>";
  steps.innerHTML = "";
  window.scrollTo(0, 0);
  const [, key, id] = location.hash.split("/");
  const begin = async (body) => {
    const p = await post("start", body);
    if (!active()) return;
    if (p.status === "clarify") return p;
    location.hash = "/learn/" + p.sessionId;
  };
  try {
    if (key === "learn") {
      const p = await post("resume", { sessionId: id });
      if (active()) workspace(root, steps, p, active);
    } else {
      const { records } = await post("history");
      if (!active()) return;
      if (key === "history") footprints(root, records, begin);
      else home(root, records, begin, active);
    }
  } catch (err) {
    if (active()) {
      root.innerHTML = `<div class="loading">${buddy("ask")}${esc(err.message)}<button>重试</button><a href="#/">返回首页</a></div>`;
      root.querySelector("button").onclick = route;
    }
  }
}
window.addEventListener("hashchange", route);
route();
