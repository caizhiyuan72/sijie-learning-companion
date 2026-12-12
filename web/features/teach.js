import { post, escapeHtml as e, showToast } from "../api.js";
import { icon } from "../art.js";
import { experiment } from "../sandboxes/sandbox-host.js";

const field = (key, label, min, max, value) => `<div class="parameter">
  <label for="${key}Value">${e(label)}</label>
  <input type="number" id="${key}Value" data-field="${key}" min="${min}" max="${max}" value="${value}" required>
  <input type="range" aria-label="${e(label)}滑块" min="${min}" max="${max}" value="${value}">
  <small>${min}</small><small>${max}</small></div>`;

export function challengePanel(p, selected, next) {
  const x = p.exam,
    c = x.change;
  if (x.phase === "edit") {
    const growth = x.experiment?.kind === "growth";
    return `<h2>轮到你出题了</h2>
      ${
        c
          ? `<p>试试改动琥珀色的数字，看看小阶能不能解开。</p>
      <form class="editor">
        ${growth ? field("start", "一月销量（本）", 1, Math.min(10000, c.max - 1), p.experiment.params.start) : ""}
        ${field("value", c.label, growth ? 2 : c.min, c.max, c.next)}
        <div role="status" class="edit-status"></div>
        <button type="button" class="suggest">${icon("swap")} 换一道建议题</button>
      </form>`
          : "<p>这道参考题已由 AI 复核，暂时无法独立验算。直接拿它考小阶吧。</p>"
      }
      ${next("出题考小阶", "challenge")}`;
  }
  if (x.phase === "teach")
    return `<div class="scratch" role="status">
      <p>${e(x.thought)}</p>
      <strong>${e(x.doubt)}</strong>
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
  return `<h2>我学会了！</h2><p>原来，${e(x.insight)}</p>
    <div class="worked">${x.lines.map((line, i) => `<div><b>${i + 1}</b><span>${e(line)}</span></div>`).join("")}
    <strong>${e(x.answer)}</strong></div>
    <details class="done" open><summary>再核对一遍</summary><p>${e(x.details)}</p></details>
    <p class="label">${e(p.outcome)}${p.verified ? "" : " · 不计入掌握记录"}</p>
    <div class="finish row"><a href="#/">换个问题</a><a href="#/history">查看学习足迹</a>${next("再出一道考小阶", "again")}</div>`;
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
  if (!form) return () => send("challenge");
  const status = q(".edit-status");
  let revision = 0,
    timer;
  const problem = () => {
    const f = fields.find((el) => !el.validity.valid);
    if (f) return `请填写 ${f.min} 到 ${f.max} 之间的整数。`;
    const { value, start } = values();
    if (start !== undefined && start >= value) return "三月销量要大于一月销量。";
    const original = p.experiment.params;
    if (value === original[x.change.key] && (start === undefined || start === original.start))
      return "试试一个和原题不同的数字。";
    return "";
  };
  function refresh() {
    const token = ++revision;
    clearTimeout(timer);
    sessionStorage.setItem(key, JSON.stringify(fields.map((f) => f.value)));
    status.textContent = problem();
    button.disabled = !!status.textContent;
    if (button.disabled) return;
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
  if (saved) refresh();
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
    send("challenge", values());
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    submit();
  };
  return submit;
}
