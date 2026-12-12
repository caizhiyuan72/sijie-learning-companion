import { apiFetch, escapeHtml as e } from "../api.js";
const stages = ["直觉", "理解", "找茬", "考考小阶"];
function evidence(row) {
  const describe = (ev) => {
    const when = new Date(ev.time).toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const prefix = `<time>${when}</time>`;
    if (ev.result === "report")
      return (
        prefix +
        `学生自述用过「${e(ev.used.join("、"))}」${ev.omitted.length ? `，未勾选「${e(ev.omitted.join("、"))}」` : ""}`
      );
    if (ev.result === "skip") return prefix + "跳过条件追问";
    if (ev.result === "help") return prefix + "请求帮助";
    const status = { wrong: "错选", correct: "答对", partial: "部分正确" }[ev.result];
    return (
      prefix +
      `<b>${status}</b> ${e(ev.answer)}${ev.help ? " · " + ["", "提示", "拆解", "局部示范"][ev.help] : ""}`
    );
  };
  return `<section class="trace"><h3>${e(row.name)}<small>${stages[row.stage]} · ${e(row.status)}${row.status === "反复求助" ? (row.resolved ? " · 后来答对" : " · 暂无错选") : ""}</small></h3><p>${e(row.problem)}</p><strong>${e(row.events.find((v) => v.task)?.task)}</strong><ol>${row.events.map((ev) => `<li>${describe(ev)}</li>`).join("")}</ol></section>`;
}
const tabs = ["共性卡点", "学生", "题目"];
function regroup(groups, tab) {
  if (!tab) return groups;
  const m = new Map();
  for (const g of groups)
    for (const row of g.rows) {
      const key = tab === 1 ? row.student : row.problem;
      if (!m.has(key))
        m.set(key, { point: tab === 1 ? row.name : row.problem, rows: [], tags: new Set(), open: 0 });
      const item = m.get(key);
      item.rows.push(row);
      item.tags.add(g.point);
      if (row.status === "待修正") item.open++;
    }
  return [...m.values()].sort((a, b) => b.open - a.open);
}
export function diagnostics(root, token, report) {
  let tab = 0,
    groups = [],
    list = [],
    query = "",
    serial = 0;
  const headers = { "X-Teacher-Token": token };
  root.hidden = false;
  root.innerHTML = `<div class="diag-head"><h2>课堂诊断</h2><select aria-label="时间范围"><option value="1">今天</option><option value="7" selected>近 7 天</option><option value="30">近 30 天</option><option value="custom">自定义日期</option></select></div>
 <form hidden><label>从<input required aria-label="开始日期" type="date"></label><label>至<input required aria-label="结束日期" type="date"></label><button>查询</button></form>
 <div class="diag-tabs">${tabs.map((t, i) => `<button data-tab="${i}">${t}</button>`).join("")}</div>
 <div class="diag-body"></div><p class="diag-foot"></p>
 <dialog aria-labelledby="diag-title"><div class="diag-head"><h2 id="diag-title"></h2><button data-close aria-label="关闭详情">关闭 ×</button></div><div class="diag-detail"></div></dialog>`;
  const q = (s) => root.querySelector(s),
    body = q(".diag-body"),
    foot = q(".diag-foot"),
    modal = q("dialog"),
    form = q("form");
  function render() {
    root
      .querySelectorAll("[data-tab]")
      .forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.tab) === tab));
    list = regroup(groups, tab);
    if (!list.length) {
      body.innerHTML = "<p>这段时间还没有错选或反复求助记录。学生练习后，点刷新查看。</p>";
      return;
    }
    body.innerHTML =
      `<div class="diag-row diag-label"><span>${tabs[tab]}</span><span>${tab ? "未修正记录" : "未修正 / 涉及"}</span><span>${tab ? "相关卡点" : "作答涉及的条件"}</span><span>${tab ? "最近一次错选" : "典型错误"}</span></div>` +
      list
        .map((g, i) => {
          const condition = tab ? [...g.tags].join("、") : g.related[0]?.label || g.conditions[0]?.label;
          const error = tab
            ? g.rows
                .flatMap((r) => r.events)
                .filter((ev) => ev.mistake)
                .sort((a, b) => b.time.localeCompare(a.time))[0]?.mistake
            : g.errors[0]?.label;
          return `<button class="diag-row" data-item="${i}"><strong>${e(g.point)}</strong><b class="${g.open ? "pending" : "resolved"}">${g.open}${tab ? " 条" : " / " + g.count + " 人"}</b><span>${tab ? "卡点" : g.related.length ? "关联" : g.conditions.length ? "未勾选" : "条件"} · ${e(condition || "暂无条件证据")}</span><span>${error ? "错选 · " + e(error) : "反复求助 · 暂无错选"}</span></button>`;
        })
        .join("");
  }
  async function refresh() {
    const n = ++serial,
      days = q("select").value;
    query =
      days === "custom"
        ? new URLSearchParams({ from: form[0].value, to: form[1].value }).toString()
        : "days=" + days;
    body.textContent = "正在核对作答记录…";
    foot.textContent = "";
    groups = [];
    try {
      const data = await apiFetch("/api/teacher/diagnostics?" + query, { headers });
      if (n !== serial) return;
      groups = data.groups;
      render();
      report(`${groups.length} 个卡点 · ${data.students} 位同学`);
      foot.textContent = `${data.students} 位同学有错选或反复求助记录，按未修正人数排序。未勾选不代表不会用。仅统计有程序验算的作答，排除 ${data.reference} 条参考题事件和 ${data.unknown} 份缺少作答证据的记录。`;
    } catch (err) {
      if (n === serial) {
        body.textContent = "";
        report(err.message, true);
      }
    }
  }
  function detail(i) {
    const g = list[i];
    q("#diag-title").textContent = g.point;
    const notes = (title, items) =>
      items.length
        ? `<h3>${title}</h3>${items.map((v) => `<p>${e(v.label)} · ${v.count} 人</p>`).join("")}`
        : "";
    q(".diag-detail").innerHTML =
      (tab
        ? ""
        : `<p class="diagnostic-counts">${Object.entries(g.totals)
            .map(([k, v]) => `<span>${e(k)} <b>${v}</b> 人</span>`)
            .join("")}</p>` +
          notes("错选关联的条件 · 建议追问", g.related) +
          notes("未勾选的条件 · 学生自述", g.conditions) +
          notes("实际错选", g.errors) +
          (g.prompts
            ? `<details class="blackboard"><summary>课堂追问与练习</summary>${g.prompts.map((s, i) => `<p><b>${["追问", "反例", "同类题", "跨章题"][i]}</b>　${e(s)}</p>`).join("")}</details>`
            : "") +
          `<button class="advice">请 AI 给出教学建议</button><div role="status"></div>`) +
      g.rows.map(evidence).join("");
    modal.showModal();
    modal.scrollTop = 0;
    const b = q(".advice");
    if (b)
      b.onclick = async () => {
        const dest = b.nextElementSibling;
        b.disabled = true;
        dest.textContent = "正在分析匿名统计…";
        try {
          const data = await apiFetch(
            "/api/teacher/advice?" + query + "&point=" + encodeURIComponent(g.point),
            { headers, method: "POST" },
          );
          dest.innerHTML =
            "<h3>AI 推测 · 供备课参考</h3>" +
            Object.entries({
              cause: "可能原因",
              ask: "追问",
              example: "反例",
              practice: "巩固",
              explore: "探索",
            })
              .map(([k, label]) => `<p><b>${label}</b>　${e(data[k])}</p>`)
              .join("");
        } catch (err) {
          dest.textContent = err.message;
          b.disabled = false;
        }
      };
  }
  root.onclick = (ev) => {
    const d = ev.target.closest("button")?.dataset;
    if (!d) return;
    if (d.tab !== undefined) {
      tab = Number(d.tab);
      render();
    }
    if (d.item !== undefined) detail(Number(d.item));
    if (d.close !== undefined) modal.close();
  };
  q("select").onchange = () => {
    form.hidden = q("select").value !== "custom";
    if (form.hidden) refresh();
  };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    refresh();
  };
  refresh();
  return {
    dispose() {
      serial++;
      modal.close();
      root.onclick = null;
      root.replaceChildren();
      root.hidden = true;
    },
  };
}
