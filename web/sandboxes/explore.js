import { escapeHtml as e } from "../api.js";
const gold = "#f2b84b",
  mint = "#9ad8bb",
  blue = "#cbdef4";
const rect = (x, y, w, h, c = mint) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${c}"/>`;
const path = (d, c = "none", attr = "") => `<path d="${d}" fill="${c}" ${attr}/>`;
const label = (x, y, t) =>
  `<text x="${x}" y="${y}" fill="#103f36" stroke="none" font-size="13" text-anchor="middle">${e(t)}</text>`;
const dot = (x, y, c = gold) => `<circle cx="${x}" cy="${y}" r="6" fill="${c}"/>`;
const dash = 'stroke-dasharray="4 5"';
const axis = path("M23 80H296m-7 -5 7 5 -7 5M160 16V143");
const names = {
  growth: ["一月", "二月", "三月"],
  percent: ["原价", "涨后", "降后"],
  balance: ["未知量", "乘系数", "加常数"],
  line: ["变量", "常数"],
  profit: ["销量", "单件利润"],
  garden: ["篱笆", "墙"],
  ratio: ["左边", "右边"],
  angles: ["部分", "整体"],
};
const handles = {
  triangle: "沿平行线移动",
  shift: "平移小路",
  fan: "移动分界线",
  roots: "平移示意曲线",
  fence: "调整围栏形状",
  slope: "上下平移",
};
const toggles = {
  scale: ["只加左边", "两边都加"],
  base: ["看第一次", "看第二次"],
  market: ["原来", "降价后"],
  overlap: ["看横路", "叠上竖路"],
  mirror: ["原位置", "左右翻转"],
  swap: ["原点数", "交换点数"],
  endpoint: ["不含端点", "包含端点"],
  degree: ["保留二次项", "遮住二次项"],
  fold: ["分开", "拼在一起"],
  chain: ["顺着看", "倒着看"],
  pair: ["看左边", "看右边"],
};
function scene(type, t, topic, faces, selected) {
  const a = names[topic] || ["条件", "关系", "目标"];
  const dx = 40 + 240 * t;
  switch (type) {
    case "base":
      return (
        [0, 1, 2]
          .map(
            (i) =>
              label(36, 36 + i * 46, a[i]) +
              rect(70, 21 + i * 46, [130, 174, topic === "growth" ? 230 : 116][i], 22, i === t ? gold : mint),
          )
          .join("") + path(`M${t ? 244 : 200} 12v136`, "none", dash)
      );
    case "market":
      return (
        rect(40, t ? 65 : 29, 58, t ? 51 : 87, gold) +
        label(69, 139, "单件利润") +
        Array.from({ length: t ? 10 : 5 }, (_, i) =>
          rect(142 + (i % 5) * 29, 89 - Math.floor(i / 5) * 31, 24, 27, i > 4 ? blue : mint),
        ).join("") +
        label(211, 139, "一天卖出的件数")
      );
    case "triangle":
      return (
        path("M18 30H302M18 130H302", "none", dash) +
        path(`M78 130L${dx} 30 247 130Z`, mint) +
        path(`M${dx} 30v100h10v-10h-10`, "none", dash) +
        dot(dx, 30)
      );
    case "fold":
      return path("M55 130V42H235Z", mint) + path(t ? "M55 42H235V130Z" : "M79 21H259V109Z", gold);
    case "shift":
    case "overlap": {
      const x = 139 + 105 * t,
        y = 63 + 47 * t;
      return (
        rect(49, 16, 222, 120, mint) +
        rect(49, y, 222, 26, "#fffdf4") +
        (type === "overlap" && !t ? "" : rect(x, 16, 27, 120, "#fffdf4") + rect(x, y, 27, 26, gold))
      );
    }
    case "fence": {
      const w = 230 - 140 * t,
        h = 35 + 70 * t;
      return (
        rect(76, 23, 168, 12, gold) +
        path(`M${160 - w / 2} 38v${h}h${w}v-${h}`, mint, 'stroke-width="4"') +
        dot(160 + w / 2, 38 + h) +
        label(160, 17, "墙")
      );
    }
    case "slope":
      return axis + path(`M58 ${100 + 64 * t}l204 -104`, "none", 'stroke-width="4"') + dot(160, 48 + 64 * t);
    case "roots":
      return axis + path(`M61 ${-62 + 80 * t}q99 204 198 0`, "none", 'stroke-width="4"');
    case "degree":
      return (
        rect(26, 50, 92, 50, t ? "#efefe6" : gold) +
        label(72, 80, t ? "？" : "二次项") +
        label(132, 80, "＋") +
        rect(151, 50, 141, 50) +
        label(222, 80, "一次项和常数项")
      );
    case "scale":
      return (
        path("M160 68L137 137H183Z", blue) +
        `<g transform="rotate(${t ? 0 : -9} 160 68)">` +
        path("M33 68H287", "none", 'stroke-width="4"') +
        rect(64, 37, 41, 29) +
        rect(215, 37, 41, 29) +
        rect(73, 15, 23, 20, gold) +
        (t ? rect(224, 15, 23, 20, gold) : "") +
        "</g>" +
        dot(160, 68)
      );
    case "mirror":
      return axis + dot(t ? 243 : 77, 80) + dot(t ? 119 : 201, 80, blue) + label(160, 103, "原点");
    case "endpoint":
      return (
        path("M20 80H296m-7 -5 7 5 -7 5") +
        path("M117 80H285", "none", 'stroke-width="5" stroke="#16866b"') +
        dot(117, 80, t ? gold : "white") +
        label(117, 111, "端点")
      );
    case "fan":
      return (
        path("M46 125a114 114 0 0 1 228 0Z", mint) +
        path(
          `M160 125L${160 + 114 * Math.cos(0.35 + t * 1.75)} ${125 - 114 * Math.sin(0.35 + t * 1.75)} M160 125L56 78`,
        )
      );
    case "roll":
    case "swap":
      return (t ? [...faces].reverse() : faces)
        .map(
          (n, i) =>
            rect(60 + 119 * i, 34, 82, 82, i ? blue : gold) +
            [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n - 1]
              .map((j) => dot(79 + 119 * i + 22 * (j % 3), 53 + Math.floor(j / 3) * 22, "#103f36"))
              .join(""),
        )
        .join("");
    case "chain":
      return (t ? [...a].reverse() : a)
        .map(
          (s, i) =>
            rect(17 + i * 106, 52, 74, 48, i === 0 ? gold : mint) +
            label(54 + i * 106, 81, s) +
            (i < 2 ? label(106 + i * 106, 81, "→") : ""),
        )
        .join("");
    case "pair":
      return (
        a
          .map((s, i) => rect(28 + i * 155, 49, 109, 53, t === i ? gold : blue) + label(82 + i * 155, 80, s))
          .join("") +
        label(160, 80, "↔") +
        label(160, 133, `想一想，${a[t]}受什么影响？`)
      );
    default:
      return (
        rect(26, 46, 85, 58, selected.length ? gold : blue) +
        label(69, 80, "条件") +
        path("M111 75H212m-7 -6 7 6 -7 6", "none", dash) +
        rect(213, 46, 80, 58) +
        label(253, 80, "目标") +
        label(161, 57, "怎样联系？")
      );
  }
}
export function explore(host, p) {
  let index = 0;
  const render = () => {
    const { type, task, observation } = p.activities[index],
      control = handles[type],
      labels = toggles[type];
    let t = control?.length ? 0.35 : 0,
      faces = [2, 5],
      selected = [];
    host.innerHTML = `<div class="activity"><small>${p.ai ? "AI 设计" : "探索练习"} · 示意图不按原题比例</small>
 <p>${e(task)}</p><svg class="plot" viewBox="0 0 320 156" fill="none" stroke="#103f36" stroke-width="1.8" stroke-linejoin="round" aria-label="${e(task)}" role="img"></svg>
 <div class="lab-tools">${control ? `<label>${control}<input type="range" min="0" max="100" value="35"></label>` : labels ? labels.map((s, i) => `<button data-toggle="${i}">${s}</button>`).join("") : type === "roll" ? "<button data-roll>再掷一次</button>" : p.facts.map((s, i) => `<button data-fact="${i}">${e(s)}</button>`).join("")}</div>
 ${observation ? `<p class="observe">${e(observation)}</p>` : ""}<div class="lab-nav">${p.activities.length > 1 ? `<button data-cycle>下一项 · ${index + 1}/${p.activities.length}</button>` : ""}${p.canReturn ? '<button data-action="previous-exploration">上个角度</button>' : ""}${p.canReturn !== undefined ? '<button data-action="switch-exploration">换个角度 ↻</button>' : ""}</div></div>`;
    const draw = () => {
      host.querySelector("svg").innerHTML = scene(type, t, p.topic, faces, selected);
      host
        .querySelectorAll("[data-toggle]")
        .forEach((btn) => btn.setAttribute("aria-pressed", +btn.dataset.toggle === t));
      host.querySelectorAll("[data-fact]").forEach((btn, i) => {
        const order = selected.indexOf(i);
        btn.setAttribute("aria-pressed", order >= 0);
        btn.textContent =
          order < 0 ? p.facts[i] : type === "omit" ? "已遮住 · 点击还原" : order + 1 + " · " + p.facts[i];
      });
    };
    host.oninput = (ev) => {
      t = Number(ev.target.value) / 100;
      draw();
    };
    host.onclick = (ev) => {
      const d = ev.target.closest("button")?.dataset;
      if (!d) return;
      if (d.cycle !== undefined) {
        index = (index + 1) % p.activities.length;
        return render();
      }
      if (d.toggle !== undefined) t = +d.toggle;
      if (d.roll !== undefined) faces = faces.map(() => Math.floor(Math.random() * 6) + 1);
      if (d.fact !== undefined) {
        const i = +d.fact;
        selected = selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i];
      }
      draw();
    };
    draw();
  };
  render();
}
