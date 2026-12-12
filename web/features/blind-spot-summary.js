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
  const needs = [...reviews.values()].filter((r) => r.review.length);
  root.innerHTML = `<div class="home history"><div class="hello"><div><h1>我的学习足迹</h1><p>从上次停下的地方，继续想一想。</p></div>${buddy("happy")}</div>
  <h2>${icon("spark")}值得再想想</h2>
  ${needs.map((r, i) => `<button class="review" data-i="${i}">${esc(r.review[0])}<span>再试一次 ${icon("arrow")}</span></button>`).join("") || "<p>完成变式后，这里会根据你的实际尝试推荐练习。</p>"}
  <h2>${icon("book")}我发现的规律</h2>
  ${rules.map((rule) => `<details class="rule"><summary>${esc(rule)}</summary>${timeline(records.filter((r) => r.rule === rule))}</details>`).join("") || "<p>独立验算过的题目完成后会出现在这里。</p>"}
  <h2>${icon("trail")}最近的思考</h2>
  ${timeline(records) || '<a href="#/" class="primary">开始第一道题</a>'}</div>`;
  for (const btn of root.querySelectorAll("[data-i]"))
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await begin({ practiceId: needs[btn.dataset.i].id });
      } catch (e) {
        showToast(e.message, true);
        btn.disabled = false;
      }
    };
}
