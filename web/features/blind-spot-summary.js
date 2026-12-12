import { escapeHtml as esc, showToast } from "../api.js";
import { icon, buddy } from "../art.js";

export const timeline = (records) =>
  records
    .map(
      (r) => `<a class="record" href="#/learn/${encodeURIComponent(r.id)}">
  <div><strong>${esc(r.topic)}</strong><small>${esc(r.problem)}</small></div>
  <time>${new Date(r.updatedAt).toLocaleDateString("zh-CN")}</time>
  <span>${r.finished ? esc(r.outcome) : "继续探索"} ${icon("arrow")}</span></a>`,
    )
    .join("");

export function footprints(root, records, begin) {
  const rules = [...new Set(records.map((r) => r.rule).filter(Boolean))];
  const reviews = new Map();
  for (const r of records) if (r.finished && r.verified && !reviews.has(r.kind)) reviews.set(r.kind, r);
  const methods = new Map();
  for (const r of records) for (const h of r.habits || []) if (!methods.has(h.id)) methods.set(h.id, h);
  const habits = [...methods.values()];
  const needs = [...reviews.values()].filter((r) => r.review.length);
  root.innerHTML = `<div class="home history"><div class="hello"><div><h1>我的学习足迹</h1><p>${records.length ? "从上次停下的地方，继续想一想。" : "完成第一次思考后，就能在这里回顾你的方法。"}</p></div>${buddy("happy")}</div>
  ${
    records.length
      ? `<h2>${icon("trail")}最近的思考</h2>${timeline(records.slice(0, 3))}
     ${records.length > 3 ? `<details class="older"><summary>更早的记录（${records.length - 3}）</summary>${timeline(records.slice(3))}</details>` : ""}`
      : `<a href="#/" class="primary">开始第一道题 ${icon("arrow")}</a>`
  }
  ${
    needs.length
      ? `<h2>${icon("spark")}值得再想想</h2>
  ${needs.map((r, i) => `<button class="review" data-i="${i}">${esc(r.review[0])}<span>再试一次 ${icon("arrow")}</span></button>`).join("")}`
      : ""
  }
  ${
    habits.length
      ? `<h2>${icon("pen")}我的解题习惯</h2><p>按最近一次作答整理。隔一天，换个情境再试试。</p>
 ${habits.map((h, i) => `<div class="habit"><div><strong>${esc(h.label)}</strong><small>${h.label === h.point ? "" : esc(h.point) + " · "}${esc(h.status)}</small></div>${h.transfer ? `<button data-transfer="${i}">独立试一题 ${icon("arrow")}</button>` : ""}</div>`).join("")}`
      : ""
  }
  ${
    rules.length
      ? `<h2>${icon("book")}我发现的规律</h2>
  ${rules.map((rule) => `<details class="rule"><summary>${esc(rule)}</summary>${timeline(records.filter((r) => r.rule === rule))}</details>`).join("")}`
      : ""
  }
  </div>`;
  for (const btn of root.querySelectorAll("[data-i],[data-transfer]"))
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await begin(
          btn.dataset.transfer !== undefined
            ? { puzzleId: habits[btn.dataset.transfer].transfer, solo: true }
            : { practiceId: needs[btn.dataset.i].id },
        );
      } catch (e) {
        showToast(e.message, true);
        btn.disabled = false;
      }
    };
}
