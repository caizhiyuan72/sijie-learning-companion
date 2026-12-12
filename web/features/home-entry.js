import { apiFetch, escapeHtml as esc, showToast } from "../api.js";
import { buddy, icon, scene } from "../art.js";
import { timeline } from "./blind-spot-summary.js";

const draft = { image: "", name: "", text: "", source: "" };
try {
  draft.text = sessionStorage.getItem("draft") || "";
} catch {}
const today = new Date();
let index = Math.floor(
  (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(2026, 11, 12)) / 86400000,
);
async function compress(file) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}
export function home(root, records, begin, active) {
  root.innerHTML = `<div class="home">
    <div class="hello"><div><h1>今天，想弄懂<span>什么</span>？</h1><p>有些数学题，换个角度就明白了。</p></div>${buddy()}</div>
    <form class="composer">
      <div id="note" hidden></div>
      <div class="note" id="review-error" role="status" hidden></div>
      <textarea maxlength="4000" rows="3" aria-label="题目文字" placeholder="把你正在思考的数学题放在这里，或粘贴一张题图…"></textarea>
      <div id="preview"></div>
      <div class="row"><button type="button" class="upload">${icon("image")}添加题图</button>
      <input hidden type="file" accept="image/jpeg,image/png,image/webp">
      <button class="primary">开始思考 ${icon("arrow")}</button></div>
    </form>
    <div class="section row"><h2>${icon("spark")}今日探索</h2><button id="swap">${icon("swap")} 换一道</button></div>
    <div id="daily"></div>
    ${records.length ? `<div class="section row"><h2>${icon("book")}最近的思考</h2><a href="#/history">全部足迹 ${icon("arrow")}</a></div>${timeline(records.slice(0, 3))}` : ""}
  </div>`;
  const $ = (s) => root.querySelector(s);
  const text = $("textarea"),
    file = $("input"),
    note = $("#note"),
    failure = $("#review-error"),
    primary = $(".primary"),
    preview = $("#preview");
  let confirmed = false,
    busy = false;
  function lock(value) {
    busy = value;
    for (const btn of root.querySelectorAll("button,input,textarea")) btn.disabled = value;
    primary.innerHTML =
      (busy
        ? "正在整理…"
        : !failure.hidden
          ? "重新尝试"
          : confirmed
            ? "确认题意，开始"
            : draft.image
              ? "识别题目"
              : "开始思考") + icon("arrow");
  }
  function previewImage() {
    preview.innerHTML = draft.image
      ? `<div><img src="${draft.image}" alt="已选题图"><span>${esc(draft.name)}</span><button type="button" aria-label="移除题图">${icon("close")}</button></div>`
      : "";
    if (draft.image)
      preview.querySelector("button").onclick = () => {
        draft.image = "";
        previewImage();
      };
    confirmed = false;
    note.hidden = true;
    failure.hidden = true;
    lock(false);
  }
  text.value = draft.text;
  text.oninput = () => {
    draft.text = text.value;
    if (!failure.hidden) {
      failure.hidden = true;
      lock(busy);
    }
    try {
      sessionStorage.setItem("draft", draft.text);
    } catch {}
  };
  async function load(f) {
    if (!f || busy) return;
    lock(true);
    try {
      draft.image = await compress(f);
      draft.source = text.value;
      draft.name = f.name;
      previewImage();
    } catch {
      showToast("图片读取失败，请选择 PNG、JPG 或 WebP。", true);
    } finally {
      file.value = "";
      lock(false);
    }
  }
  previewImage();
  $(".upload").onclick = () => file.click();
  file.onchange = () => load(file.files[0]);
  text.onpaste = (e) => {
    if (e.clipboardData.files.length) {
      e.preventDefault();
      load(e.clipboardData.files[0]);
    }
  };
  const form = $("form");
  form.ondragover = (e) => e.preventDefault();
  form.ondrop = (e) => {
    e.preventDefault();
    load(e.dataTransfer.files[0]);
  };
  async function start(puzzleId) {
    if (busy) return;
    if (!puzzleId && !text.value.trim() && (!draft.image || confirmed)) {
      text.focus();
      return showToast("先写下题目或添加一张题图。");
    }
    failure.hidden = true;
    lock(true);
    try {
      const review = await begin(
        puzzleId ? { puzzleId } : { rawProblem: text.value, imageBase64: confirmed ? null : draft.image },
      );
      if (review) {
        text.value = review.draft;
        text.oninput();
        note.hidden = false;
        note.textContent = review.clarification;
        confirmed = true;
        text.rows = 6;
        text.style.minHeight = "160px";
        if (draft.image) {
          const retry = document.createElement("button");
          retry.type = "button";
          retry.textContent = "重新识别";
          retry.onclick = () => {
            text.value = draft.source;
            confirmed = false;
            start();
          };
          note.append(retry);
        }
      } else if (!puzzleId) {
        draft.image = "";
        draft.text = "";
        try {
          sessionStorage.removeItem("draft");
        } catch {}
      }
    } catch (e) {
      if (!puzzleId && e.code === "AI_VERIFICATION_FAILED") {
        failure.textContent =
          draft.image && !confirmed
            ? "小阶没能核对清楚题图。图片已保留，可以重试，或补充关键数字和条件。"
            : "这次讲解没有通过核验。题目已保留，可以重试，或补充条件和要求。";
        failure.hidden = false;
      } else showToast(e.message, true);
    } finally {
      lock(false);
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    start();
  };
  text.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") form.requestSubmit();
  };
  async function showDaily() {
    $("#swap").disabled = true;
    try {
      const { puzzle: p, nextIndex } = await apiFetch("/api/session/daily-puzzle?index=" + index);
      if (!active()) return;
      $("#daily").innerHTML =
        `<button class="explore" type="button"><span class="copy"><strong>${esc(p.title)}</strong><span>${esc(p.hook)}</span>
        <span class="go"><b>试试看 ${icon("arrow")}</b><small>${icon("clock")}约 3 分钟</small></span></span>${scene(p.kind)}</button>`;
      $(".explore").onclick = () => start(p.id);
      $("#swap").onclick = () => {
        index = nextIndex;
        showDaily();
      };
    } catch {
      if (active()) {
        $("#daily").textContent = "题库加载失败，点击换一道重试。";
        $("#swap").onclick = showDaily;
      }
    } finally {
      if (active()) $("#swap").disabled = busy;
    }
  }
  showDaily();
}
