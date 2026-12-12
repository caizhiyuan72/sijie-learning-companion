import { post, showToast, escapeHtml as e } from "../api.js";
import { buddy, icon } from "../art.js";
import { experiment } from "../sandboxes/sandbox-host.js";
import { challengePanel, mountEditor } from "./teach.js";

const names = ["直觉", "理解", "找茬", "考考小阶"];
const next = (label, action, secondary = "") =>
  `<div class="next">${secondary}<button class="primary" data-action="${action}">${label} ${icon("arrow")}</button></div>`;
const choices = (options, action, selected = []) =>
  `<div class="choices">${options.map(({ id, label }, i) => `<button data-action="${action}" data-id="${id}" aria-pressed="${selected.includes(id)}"><b>${action === "rule" && selected.includes(id) ? icon("check") : String.fromCharCode(65 + i)}</b><span>${e(label)}</span></button>`).join("")}</div>`;
const compare = (a, b) =>
  b.includes("$")
    ? e(b)
    : b
        .split(/(-?\d+(?:\.\d+)?)/)
        .map((part, i) =>
          i % 2 && !a.split(/(-?\d+(?:\.\d+)?)/).includes(part) ? "<mark>" + e(part) + "</mark>" : e(part),
        )
        .join("");
function formulas(root) {
  if (!window.katex) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode())
    if (!walk.currentNode.parentElement.closest("svg,textarea,script,.katex,.guide-progress"))
      nodes.push(walk.currentNode);
  for (const n of nodes) {
    const s = n.textContent;
    const regex = /\$([^$\n]+)\$|(?:[−-]?\d+|[xkySmnΔ(])[xkymnSΔ\d ()+×²÷=≥≤<>≠±√%/−.-]*[xkymnSΔ\d²)%]/g;
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const m of s.matchAll(regex)) {
      if (!m[1] && !/[xkymnSΔ=+×≥≤<>÷≠±√/−²]/.test(m[0])) continue;
      let expr = (m[1] || m[0])
        .replaceAll("²", "^2")
        .replaceAll("−", "-")
        .replaceAll("×", "\\times ")
        .replaceAll("÷", "\\div ")
        .replaceAll("√Δ", "\\sqrt{\\Delta}")
        .replaceAll("Δ", "\\Delta ")
        .replace(/√(\d+)/g, "\\sqrt{$1}")
        .replace(/(?<!\\)%/g, "\\%");
      if (!m[1]) expr = expr.replace(/(\d+)\/(\d+)/g, "\\frac{$1}{$2}");
      const el = document.createElement("span");
      try {
        window.katex.render(expr, el, {
          trust: false,
          throwOnError: true,
          maxExpand: 150,
          maxSize: 6,
          output: "html",
        });
        el.setAttribute("aria-label", m[0]);
      } catch {
        continue;
      }
      frag.append(s.slice(pos, m.index), el);
      pos = m.index + m[0].length;
    }
    if (pos) {
      frag.append(s.slice(pos));
      n.replaceWith(frag);
    }
  }
}
function conditionCheck(p, page, repeat = false) {
  const c = p.conditionCheck;
  if (!c || c.stage !== page) return "";
  return `<aside class="condition-check" aria-labelledby="condition-title">
    <button data-action="dismiss" aria-label="跳过条件追问">跳过</button>
    <details ${repeat ? "" : "open"}><summary id="condition-title">你刚才用到了哪些条件？</summary>
    <div class="condition-list">${c.facts.map((s, i) => `<label><input type="checkbox" value="${i}"><span>${e(s)}</span></label>`).join("")}</div>
    <div class="row"><small>可多选，不计对错</small><button class="secondary" data-action="report">告诉小阶</button></div></details>
  </aside>`;
}
function guideTop(p, mode) {
  const s = p.guide;
  return `<div class="companion guide-top">${buddy(mode)}
   <div class="guide-progress" aria-live="polite" aria-atomic="true">
   <strong>第 ${s.number} / ${s.count} 步</strong>
   <div aria-hidden="true">${Array.from({ length: s.count }, (_, i) => `<i class="${i < s.number ? "filled" : ""}"></i>`).join("")}</div>
   </div>
   ${p.studioVersion ? `<button data-action="skip">我懂了，跳过 ${icon("arrow")}</button>` : ""}
 </div>`;
}
function guide(p, repeat) {
  const s = p.guide;
  const feedback = p.skipped ? s.feedback : p.feedback;
  const hints = [s.hint, s.small !== s.hint ? s.small : null].filter(Boolean);
  return `<div class="current-task">
    ${s.decision ? `<p class="math"><small>${e(s.original)}</small><br>${s.demo ? "小阶示范" : "你的选择"} · ${e(s.decision)}</p>` : ""}
    <h2>${e(s.ask)}</h2>
    ${hints.length ? `<aside class="note cue" role="status">${icon("bulb")}<div>${hints.map((t) => `<p>${e(t)}</p>`).join("")}</div></aside>` : feedback ? `<div role="status" class="note">${e(feedback)}</div>` : ""}
    ${choices(s.choices, "guide")}
    <div class="help">${s.help < 3 ? `<button data-action="hint">${icon("spark")}${["给我一点提示", "拆成小问题", "示范这一步"][s.help]}</button>` : ""}
    <details><summary>${icon("bubble")}我想问小阶</summary><form><input placeholder="这一步哪里没想通？" aria-label="问小阶" required maxlength="150"><button>发送</button></form></details></div>
    </div>
    ${conditionCheck(p, 1, repeat)}
    ${p.notes.length ? `<section class="notes"><h3>已经完成的推导</h3>${p.notes.map((n) => `<details class="done"><summary>${icon("check")}<span>${e(n.result)}</span></summary>${e(n.ask)}<p>${e(n.why)}</p></details>`).join("")}</section>` : ""}`;
}
function draft(p) {
  return `<h2>${p.repair ? "一起看看修正后的草稿" : "哪一行需要改一改？"}</h2>
    <div class="sheet">${p.draft.map((d, i) => `<button data-action="line" data-id="${i}" class="${i === p.selected ? "circled" : ""}" ${p.repairs ? "disabled" : ""}><b>0${i + 1}</b><span><small>${e(d.ask)}</small>${p.repair && i === p.selected ? `<del>${e(d.text)}</del> <ins>${e(p.repair)}</ins>` : e(d.text)}</span></button>`).join("")}</div>
    ${p.feedback && p.stage === 2 ? `<div role="status" class="note">${e(p.feedback)}</div>` : ""}
    ${p.repair ? `<p class="note">${e(p.correction)}${p.replay?.length ? `<br>接着推 · ${p.replay.map(e).join(" → ")}` : ""}</p>` : p.repairs ? "<h3>怎么改这一行？</h3>" + choices(p.repairs, "repair") : p.reasons ? "<h3>用哪条依据可以纠正我？</h3>" + choices(p.reasons, "reason") : ""}
    ${conditionCheck(p, 2)}
    ${
      p.solution
        ? `<details class="solution"><summary>核对完整解答</summary>${p.notes.map((n) => `<p>${e(n.result)} · ${e(n.why)}</p>`).join("")}<p>${e(p.solution.details)}</p><strong>${e(p.solution.answer)}</strong></details>
    ${next(p.repair ? "去考考小阶" : "跳过找茬，去考小阶", "next")}`
        : '<p class="lock-info">修正这份草稿后，就能核对完整解答。</p><button data-action="back-guide">返回理解</button>'
    }`;
}
function variant(p, rules) {
  const v = p.variant,
    c = p.change;
  return `<h2>${p.finished ? "这一题，我们想明白了" : "换个条件，你会怎么选？"}</h2>
   <p class="newproblem">${compare(p.rawProblem, v.text)}</p>
   ${!v.picked ? choices(v.choices, "predict") : `<p class="math">${icon("check")} ${e(v.choices.find((o) => o.id === v.picked).label)}</p>`}
   ${v.picked && !p.finished ? "选出所有能帮小阶做对的提醒" + choices(p.rules, "rule", rules) + next("让小阶试一试", "verify") : ""}
   ${
     p.finished
       ? `<p>${e(p.demo)}</p><div class="note"><strong>${e(p.outcome)}</strong><p>${e(p.rule)}</p><small>最初的猜想 · ${e(p.bet[p.choice + 1] || "还不确定")}</small></div>
    ${
      c
        ? `<details class="mutation" ${p.mutation ? "open" : ""}><summary>改一个条件，再试试</summary>
      <form><label>${e(c.label)} <input aria-label="修改参数" type="number" min="${c.min}" max="${c.max}" value="${p.mutation?.value ?? c.next}" required></label><button>验算</button></form>
      ${p.mutation ? `<p>${e(p.mutation.details)}</p><strong>${e(p.mutation.answer)}</strong><div id="changed"></div>` : ""}
    </details>`
        : ""
    }
    <div class="row finish"><a href="#/">换个问题</a>${p.verified ? next("再练一道", "practice") : '<a href="#/history">查看足迹</a>'}</div>`
       : ""
   }`;
}

export function workspace(root, steps, initial, active) {
  let p = initial,
    page =
      p.stage === 1 &&
      !p.guide.hint &&
      !p.guide.decision &&
      !p.notes.length &&
      !sessionStorage.getItem("guided:" + p.sessionId)
        ? 0
        : p.stage;
  const rulesKey = "rules:" + p.sessionId;
  let rules = (sessionStorage.getItem(rulesKey) || "").split(",").filter(Boolean),
    busy = false;
  const queryKey = "question:" + p.sessionId;
  const q = (s) => root.querySelector(s);
  const compact = matchMedia("(max-width: 800px)");
  const chosen = () => p.bet[p.choice + 1] || "还不确定，先试试看";
  async function send(action, extra = {}) {
    if (busy) return;
    busy = true;
    root.setAttribute("aria-busy", "true");
    try {
      if (action === "switch-exploration" && q("[data-action=switch-exploration]"))
        q("[data-action=switch-exploration]").textContent = "换个角度想想…";
      if (extra.question) q(".help form button").textContent = "思考中…";
      if (action === "practice" || action === "again") {
        const n = await post(
          "start",
          action === "again" ? { challengeId: p.sessionId } : { practiceId: p.sessionId },
        );
        if (active()) location.hash = "/learn/" + n.sessionId;
        return;
      }
      const observed = (sessionStorage.getItem("tried:" + p.sessionId) || "").split(",").filter(Boolean);
      const res = await post("step", {
        observed,
        sessionId: p.sessionId,
        version: p.version,
        action,
        ...extra,
      });
      if (!active()) return;
      sessionStorage.removeItem("tried:" + p.sessionId);
      const old = page,
        oldStep = p.guide?.number;
      if (action === "mutate") sessionStorage.removeItem("change:" + p.sessionId);
      if (["challenge", "confirm-challenge"].includes(action)) {
        for (const prefix of ["exam:", "forecast:", "rewrite:"])
          sessionStorage.removeItem(prefix + p.sessionId);
      }
      if (["teach", "challenge", "confirm-challenge"].includes(action)) {
        sessionStorage.removeItem(rulesKey);
        rules = [];
      }
      p = res;
      if (!["bet", "switch-exploration", "previous-exploration", "condition-check"].includes(action))
        page = p.skipped && ["guide", "hint"].includes(action) ? (p.guide ? 1 : 2) : p.stage;
      if ((!(p.skipped ? p.guide?.feedback : p.feedback) && action === "guide") || extra.question)
        sessionStorage.removeItem(queryKey);
      render(
        old !== page ||
          (page === 1 && oldStep !== p.guide?.number) ||
          ["teach", "challenge", "confirm-challenge", "rewrite-problem"].includes(action),
      );
      if (action.endsWith("exploration")) {
        if (q(".lab")) {
          q(".lab").open = true;
          if (compact.matches) q(".lab").scrollIntoView({ block: "start" });
        }
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      busy = false;
      root.removeAttribute("aria-busy");
      if (active() && q("[data-action=switch-exploration]"))
        q("[data-action=switch-exploration]").textContent = "换个角度 ↻";
      if (active() && q(".help form button")) q(".help form button").textContent = "发送";
    }
  }
  function render(scroll = false) {
    const samePage = q(".workbench")?.dataset.stage === String(page);
    const openUnlessFolded = (selector, defaultOpen) => {
      const existing = samePage && q(selector);
      return (existing ? existing.open : defaultOpen) ? "open" : "";
    };
    const checkState = samePage ? q(".condition-check details")?.open : undefined;
    const marked = samePage
      ? [...root.querySelectorAll(".condition-check input:checked")].map((n) => n.value)
      : [];
    const expanded = page === 0 || !compact.matches;
    const exam = page === 3 && p.exam;
    const mode = p.finished
      ? "happy"
      : p.feedback || exam?.phase === "teach"
        ? "ask"
        : p.repair && page === 2
          ? "aha"
          : ["think", "work", "ask", "find"][page];
    const intro =
      page === 0
        ? `<h2>${e(p.bet[0])}</h2><p>${p.choice !== undefined ? "带着猜想动手试试，看看哪条证据能支持它。" : p.solo ? "这次先独立试一试，需要时仍可以求助。" : "先猜一猜，不计对错。等会儿换你当老师，帮小阶改草稿。"}</p>
      ${choices(
        [...p.bet.slice(1), "还不确定，先试试看"].map((label, i) => ({ id: String(i), label })),
        "bet",
        [String(p.choice)],
      )}
      ${p.choice !== undefined ? next("开始分步思考", "continue") : ""}`
        : "";
    steps.innerHTML = names
      .map(
        (n, i) =>
          `<button class="${i < p.stage ? "visited" : ""}" aria-current="${page === i ? "step" : "false"}" data-page="${i}" ${i > p.stage ? "disabled" : ""}><b>${i + 1}</b>${n}</button>`,
      )
      .join("");
    steps.onclick = (ev) => {
      if (!active() || busy) return;
      const btn = ev.target.closest("button");
      if (!btn || btn.disabled) return;
      page = +btn.dataset.page;
      render(true);
    };
    const verified = exam ? (exam.verified ?? p.verified) : p.verified;
    const stamp = verified
      ? `<small class="verified">${icon("check")}${exam ? "可独立验算" : "已独立验算"}</small>`
      : "";
    const labOpen = openUnlessFolded(".lab", expanded);
    const repeat =
      labOpen && ["facts", "omit", "sequence"].includes(p.experiment?.params?.activities?.[0]?.type);
    const lab = (exam ? exam.experiment : p.experiment)
      ? `<details class="lab" ${labOpen}>
        <summary>${icon("spark")}${exam ? "新题图示" : "动手试试"}</summary><div id="graph"></div>
      </details>`
      : "";
    const problem = `<details class="problem" ${openUnlessFolded(".problem", !exam && expanded)}>
      <summary>${icon("book")}<span>${exam ? "对照原题" : e(p.topic)}</span>${exam ? "" : stamp}</summary>
      <p>${e(p.rawProblem)}</p>
      ${!exam && p.choice !== undefined && page > 0 ? `<p class="guess">我的猜想 · ${e(chosen())}</p>` : ""}
    </details>`;
    const paper = `<section class="paper ${exam ? "exam-paper" : ""}" aria-label="${exam ? "你的考题" : "题目与探索"}">
      ${exam ? `<div class="exam-caption">${icon("book")} 你的考题 ${stamp}</div><p class="newproblem"></p>` : ""}
      ${verified ? "" : `<small class="unverified">AI 参考 · 未独立验算，不计入掌握记录</small>`}
      ${problem}${lab}
    </section>`;
    const guiding = page === 1 && p.guide;
    const examTitle =
      exam?.phase === "edit"
        ? exam.proposal
          ? "这样出题可以吗？"
          : "轮到你出题了"
        : exam?.phase === "teach"
          ? "小阶的尝试"
          : exam?.phase === "done"
            ? "我学会了！"
            : "考考小阶";
    const heading = guiding
      ? guideTop(p, mode)
      : `<div class="companion">${buddy(mode)}
        <h3>${["先猜一猜", "回顾推导", "小阶的草稿纸", examTitle][page]}</h3></div>`;
    let task;
    if (page === 0) task = intro;
    if (page === 1)
      task = guiding
        ? guide(p, repeat)
        : p.notes.map((n) => `<div class="math">${e(n.result)}</div><p>${e(n.why)}</p>`).join("") +
          next("查看草稿", "continue");
    if (page === 2) task = draft(p);
    if (page === 3) task = exam ? challengePanel(p, rules, next) : variant(p, rules);
    root.innerHTML = `<div class="workbench" data-stage="${page}">${paper}
      <article>${heading}
       <div class="task-body">
         ${p.feedback && !exam && page === 3 ? `<div role="status" class="note">${e(p.feedback)}</div>` : ""}
         ${task}${page === 3 ? conditionCheck(p, page) : ""}
       </div>
      </article></div>`;
    formulas(root);
    const submitExam = exam && mountEditor(root, p, formulas, compare, send);
    if (!exam && q("#graph")) {
      q("#graph").addEventListener("tried", (ev) => {
        const k = "tried:" + p.sessionId;
        const values = new Set((sessionStorage.getItem(k) || "").split(",").filter(Boolean));
        values.add(ev.detail);
        sessionStorage.setItem(k, [...values].join(","));
      });
      experiment(q("#graph"), p.experiment, p.sessionId);
    }
    if (checkState !== undefined && q(".condition-check details"))
      q(".condition-check details").open = checkState;
    for (const input of root.querySelectorAll(".condition-check input"))
      input.checked = marked.includes(input.value);
    if (q("#changed")) experiment(q("#changed"), p.mutation, p.sessionId + "-" + p.mutation.value);
    if (q(".help input")) {
      const field = q(".help input");
      field.value = sessionStorage.getItem(queryKey) || "";
      field.oninput = () => sessionStorage.setItem(queryKey, field.value);
      q("form").onsubmit = (ev) => {
        ev.preventDefault();
        send("hint", { question: field.value });
      };
    }
    if (q(".mutation input")) {
      const field = q(".mutation input");
      const key = "change:" + p.sessionId;
      if (sessionStorage.getItem(key) !== null) field.value = sessionStorage.getItem(key);
      field.oninput = () => {
        sessionStorage.setItem(key, field.value);
        for (const node of q(".mutation").querySelectorAll(":scope > p,:scope > strong,#changed"))
          node.hidden = true;
      };
    }
    if (q(".mutation form"))
      q(".mutation form").onsubmit = (ev) => {
        ev.preventDefault();
        send("mutate", { value: q(".mutation input").valueAsNumber });
      };
    root.onclick = (ev) => {
      const btn = ev.target.closest("button[data-action]");
      if (!btn || busy || !active()) return;
      const { action, id } = btn.dataset;
      if (action === "challenge" || action === "confirm-challenge") return submitExam();
      if (action === "dismiss" || action === "report") {
        const ids =
          action === "dismiss"
            ? []
            : [...root.querySelectorAll(".condition-check input:checked")].map((n) => +n.value);
        if (!ids.length && action === "report") return showToast("选一个用到的条件，或直接跳过。");
        return send("condition-check", { ids });
      }
      if (action.endsWith("exploration")) return send(action);
      if (action === "back-guide") {
        page = 1;
        return render(true);
      }
      if (action === "skip" && p.skipped) {
        page = 2;
        return render(true);
      }
      if (action === "continue") sessionStorage.setItem("guided:" + p.sessionId, "1");
      if (action === "continue" || (action === "next" && page < p.stage)) {
        page++;
        return render(true);
      }
      if (
        page < p.stage &&
        !(page === 0 && action === "bet") &&
        !(page === 1 && p.guide && action === "guide")
      )
        return;
      if (action === "bet" && p.choice !== undefined)
        return showToast("最初的想法已记录，可以在图上验证它。");
      if (action === "rule") {
        rules = rules.includes(id) ? rules.filter((x) => x !== id) : rules.concat(id);
        sessionStorage.setItem(rulesKey, rules.join(","));
        return render();
      }
      if (["teach", "verify"].includes(action) && !rules.length) return showToast("先选出你想给小阶的提醒。");
      send(action, { id, index: Number(id), selectedRuleIds: rules });
    };
    if (page === 3 && q(".mutation input") && sessionStorage.getItem("change:" + p.sessionId) !== null) {
      q(".mutation").open = true;
      q(".mutation input").oninput();
    }
    if (scroll) window.scrollTo({ top: 0 });
    else if (page === 0 && p.choice !== undefined && compact.matches)
      q(".lab")?.scrollIntoView({ block: "start" });
  }
  function adaptLayout() {
    if (!active() || page === 0) return;
    if (q(".lab")) q(".lab").open = !compact.matches;
    if (page !== 3 && q(".problem")) q(".problem").open = !compact.matches;
  }
  compact.addEventListener("change", adaptLayout);
  render();
  return () => compact.removeEventListener("change", adaptLayout);
}
