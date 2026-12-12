import { mountIdeas } from "./rewrite-editor.js";
import { post, escapeHtml as e, showToast } from "../api.js";
import { icon } from "../art.js";
import { experiment } from "../sandboxes/sandbox-host.js";

const field = (key, label, min, max, value) => `<div class="parameter">
  <label for="${key}Value">${e(label)}</label>
  <input type="number" id="${key}Value" data-field="${key}" min="${min}" max="${max}" value="${value}" required>
  <input type="range" aria-label="${e(label)}滑块" min="${min}" max="${max}" value="${value}">
  <small>${min}</small><small>${max}</small></div>`;

function predictionPrompt(f) {
  if (!f) return "";
  return `<div class="forecast" role="group" aria-labelledby="forecast-question">
    <p id="forecast-question"><span>先猜猜</span>${e(f.question)}</p>
    <div>${f.choices.map((label, i) => `<button type="button" data-forecast="${i}" aria-pressed="false">${e(label)}</button>`).join("")}</div>
  </div>`;
}

function review(x) {
  const f = x.reflection;
  if (!f) return `<p>原来，${e(x.insight)}</p>`;
  return `<div class="forecast-review">
    <small>${e(f.mode)} · ${f.reference ? "AI 参考" : "验算回看"}</small>
    ${f.comparison ? `<strong>${e(f.comparison)}</strong>` : ""}
    <p>${e(f.explanation)}</p>
  </div>`;
}

export function challengePanel(p, selected, next) {
  const x = p.exam,
    c = x.change;
  if (x.phase === "edit") {
    const growth = p.experiment?.kind === "growth";
    const changed = !!x.proposal;
    const modes = x.modes || [];
    const tools = `<div class="directions" role="group" aria-label="改题方式">${!changed ? `<button data-mode="" aria-pressed="true">${c ? "改数字" : "建议题"}</button>` : ""}${modes.map((s) => `<button data-mode="${s}" aria-pressed="false">${s}</button>`).join("")}</div>
 <div class="rewrite" hidden><label for="idea">你想怎么考小阶？</label>
 <textarea rows="3" id="idea" maxlength="180" placeholder="写下你的改法，也可以换个建议"></textarea>
 <div class="idea-meta"><small role="status" class="idea-info"></small><button class="restore-idea" hidden>恢复我的改法</button></div>
 <div class="idea-actions"><button class="idea-example">↻ 换个建议</button><button class="create-idea">预览新题 →</button></div></div>`;
    if (changed)
      return `<div class="comparison"><small>${e(x.proposal.mode)} · 改法</small><p>${e(x.proposal.request)}</p></div>
 ${predictionPrompt(x.forecast)}
 ${next("确认，考小阶", "confirm-challenge")}<details class="edit-again"><summary>继续修改</summary>${tools}<button data-action="discard-rewrite">放弃预览，返回编辑</button></details>`;
    return `${tools}<div class="number-idea">
      ${
        c
          ? `<p>${e(x.invitation || "拖动数字，或选个新问法试试。")}</p>
      <form class="editor">
        ${growth ? field("start", "一月销量（本）", 1, Math.min(10000, c.max - 1), p.experiment.params.start) : ""}
        ${field("value", c.label, growth ? 2 : c.min, c.max, c.next)}
        <div role="status" class="edit-status"></div>
        </form>`
          : "<p>这道参考题已由 AI 复核，暂时无法独立验算。直接拿它考小阶吧。</p>"
      }
      ${predictionPrompt(x.forecast)}
      ${next("出题考小阶", "challenge", c ? `<button type="button" class="suggest">${icon("swap")} 换一道建议题</button>` : "")}</div>
 ${x.goals?.length ? `<section class="targets"><strong>想让小阶挑战什么？</strong><div>${x.goals.map((g) => `<button data-goal="${g.id}">${e(g.label)}</button>`).join("")}</div></section>` : ""}`;
  }
  if (x.phase === "teach")
    return `<div class="scratch" role="status">
      <p>${e(x.thought)}</p>
      ${x.applied?.length ? x.applied.map((s) => `<p class="applied">${e(s)}</p>`).join("") : `<strong>${e(x.doubt)}</strong>`}
      ${p.feedback ? `<p class="reply">${e(p.feedback)}</p>` : ""}
    </div>
    ${x.tip ? `<aside class="note">${icon("spark")} 再想一步 · ${e(x.tip)}</aside>` : ""}
    <h2>你想提醒小阶什么？</h2>
    <div class="choices teach-rules">${x.rules
      .map(({ id, label }) => {
        const known = x.learned.includes(id),
          on = known || selected.includes(id);
        return `<button data-action="rule" data-id="${id}" aria-pressed="${on}" ${known ? 'disabled class="learned"' : ""}>
        <b>${on ? icon("check") : ""}</b><span>${e(label)}${known ? "<small>小阶记住了</small>" : ""}</span></button>`;
      })
      .join("")}</div>
    ${next("让小阶再试试", "teach")}`;
  return `${review(x)}
 ${x.goal ? `<p class="goal-check">出题目标 · ${e(x.goal)}</p>` : ""}
    <div class="worked">${x.lines.map((line, i) => `<div><b>${i + 1}</b><span>${e(line)}</span></div>`).join("")}
    <strong>${e(x.answer)}</strong></div>
    <details class="done"><summary>再核对一遍</summary><p>${e(x.details)}</p></details>
    <details class="recap" open><summary>这一路，你教会了我什么？</summary>
 <p>你教我的关键一步 · ${e(x.insight)}</p>
 <p>最初猜想 · ${e(p.bet[p.choice + 1] || "还不确定")}</p>
 ${(p.observations || []).map((s) => `<p>动手探索 · ${e(s.task)}</p>`).join("")}
 ${p.correction ? `<p>修正草稿 · ${e(p.correction)}</p>` : ""}
 ${p.memory ? `<p>我记得上次你教过我，${e(p.memory)}。</p>` : ""}
 ${(x.applied || []).map((s) => `<p>${e(s)}</p>`).join("")}</details>
 <p class="label">${e(p.outcome)}${p.outcome !== "AI 参考" ? "" : " · 不计入掌握记录"}</p>
    <div class="finish row"><a href="#/">换个问题</a><a href="#/history">查看学习足迹</a>${next("再出一道考小阶", "again")}</div>`;
}

// Keep an unsubmitted guess in this tab. A different preview version or a
// different numeric edit must never inherit a prediction for the previous one.
function mountPrediction(root, p, values) {
  const key = "forecast:" + p.sessionId;
  const buttons = [...root.querySelectorAll("[data-forecast]")];
  const base = () => JSON.stringify([p.version, values()]);
  let choice;
  function select(index) {
    choice = p.exam.forecast?.choices[index];
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
    try {
      if (choice === undefined) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ base: base(), index }));
    } catch {}
  }
  for (const [i, btn] of buttons.entries())
    btn.onclick = () => select(btn.getAttribute("aria-pressed") === "true" ? -1 : i);
  function restore() {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(key));
    } catch {}
    select(saved?.base === base() ? saved.index : -1);
  }
  return { restore, read: () => choice };
}

export function mountEditor(root, p, formulas, compare, send) {
  const q = (s) => root.querySelector(s),
    form = q(".editor"),
    x = p.exam;
  const key = "exam:" + p.sessionId,
    graph = q("#graph"),
    title = q(".newproblem");
  const fields = form ? [...form.querySelectorAll("[data-field]")] : [];
  const values = () => Object.fromEntries(fields.map((f) => [f.dataset.field, f.valueAsNumber]));
  const button = q('[data-action="challenge"]');
  function display(v) {
    title.innerHTML = compare(p.rawProblem, v.text);
    formulas(title);
    if (graph)
      experiment(
        graph,
        v.experiment,
        p.sessionId + "-exam-" + JSON.stringify(v.experiment.params) + (p.finished ? "-done" : ""),
        p.finished,
      );
  }
  display(x);
  if (!q("#idea")) return;
  const guess = mountPrediction(root, p, values);
  if (!form) {
    guess.restore();
    mountIdeas(root, p, send, values, () => "");
    return () => send(x.proposal ? "confirm-challenge" : "challenge", { prediction: guess.read() });
  }
  const status = q(".edit-status");
  let revision = 0,
    timer;
  const invalid = () => {
    const f = fields.find((el) => !el.validity.valid);
    if (f) return `请填写 ${f.min} 到 ${f.max} 之间的整数。`;
    const { value, start } = values();
    if (start !== undefined && start >= value) return "三月销量要大于一月销量。";
    return "";
  };
  const problem = () => {
    if (invalid()) return invalid();
    const { value, start } = values();
    const original = p.experiment.params;
    if (value === original[x.change.key] && (start === undefined || start === original.start))
      return "试试一个和原题不同的数字。";
    return "";
  };
  function refresh() {
    const token = ++revision;
    clearTimeout(timer);
    sessionStorage.setItem(key, JSON.stringify(fields.map((f) => f.value)));
    updateIdeas();
    guess.restore();
    status.textContent = problem();
    button.disabled = !!status.textContent;
    if (q(".forecast")) q(".forecast").hidden = button.disabled;
    if (invalid()) return;
    const inputs = values();
    timer = setTimeout(async () => {
      try {
        const v = await post("step", {
          sessionId: p.sessionId,
          version: p.version,
          action: "preview",
          ...inputs,
        });
        if (token === revision && form.isConnected) display(v);
      } catch (err) {
        if (token === revision && form.isConnected)
          status.textContent = "预览暂未更新，可重新调整数字或直接出题。";
      }
    }, 90);
  }
  function update(field, value) {
    field.value = value;
    field.nextElementSibling.value = value;
  }
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(key));
  } catch {}
  fields.forEach((f, i) => {
    const bar = f.nextElementSibling;
    if (typeof saved?.[i] === "string") update(f, saved[i]);
    bar.oninput = () => {
      f.value = bar.value;
      refresh();
    };
    f.oninput = () => {
      bar.value = f.value;
      refresh();
    };
  });
  const updateIdeas = mountIdeas(root, p, send, values, invalid);
  if (saved) refresh();
  else guess.restore();
  q(".suggest").onclick = () => {
    const { min, max, key: prop } = x.change,
      original = p.experiment.params,
      current = values().value;
    if (fields.length === 2) update(fields[0], original.start);
    const candidates =
      fields.length === 2
        ? [110, 120, 125, 130, 150, 200, 300]
            .map((n) => (original.start * n * n) / 10000)
            .filter((n) => Number.isInteger(n) && Number.isInteger(Math.sqrt(original.start * n)))
        : [];
    const offset = Math.floor(Math.random() * (max - min + 1));
    let v = candidates.find((n) => n !== current && n !== original[prop] && n >= min && n <= max);
    for (let i = 0; v === undefined && i <= max - min; i++) {
      const t = min + ((offset + i) % (max - min + 1));
      if (t !== current && t !== original[prop]) v = t;
    }
    if (v === undefined) return showToast("这个范围内暂时没有其他建议题。");
    update(fields.at(-1), v);
    refresh();
  };
  const submit = () => {
    if (problem()) return showToast(problem(), true);
    clearTimeout(timer);
    revision++;
    send("challenge", { ...values(), prediction: guess.read() });
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    submit();
  };
  return submit;
}
