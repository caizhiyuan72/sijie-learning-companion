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
  market: ["甲店", "乙店", "丙店"],
  overlap: ["看横路", "叠上竖路"],
  mirror: ["原位置", "左右翻转"],
  swap: ["原点数", "交换点数"],
  endpoint: ["不含端点", "包含端点"],
  degree: ["保留二次项", "遮住二次项"],
  fold: ["分开", "拼在一起"],
  chain: ["顺着看", "倒着看"],
  pair: ["看左边", "看右边"],
};
const shops = [
  [9, 4],
  [6, 8],
  [3, 12],
];
function reflect(type, t, topic, faces, selected) {
  switch (type) {
    case "market": {
      const [unit, sold] = shops[t];
      return `${["甲", "乙", "丙"][t]}店赚 ${unit} × ${sold} = ${unit * sold} 元。再换一家比较，哪家卖得最多？`;
    }
    case "base":
      return `这次选了「${names[topic][t]}」。试着指一指，变化的那一段从哪里开始？`;
    case "chain":
      return t ? "倒着走时，怎样撤销刚才的动作？" : "从第一格到第二格，什么量变了？";
    case "triangle":
      return "顶点移动了。看看虚线的长度，面积跟着变了吗？";
    case "fence":
      return 230 - 140 * t > 168
        ? "靠墙的一段超出了墙，哪部分没有围住？"
        : "靠墙的一段能放下了。篱笆的总长度变了吗？";
    case "roots":
      return t === 0.5
        ? "刚好相切，这个位置应该怎么算？"
        : t < 0.5
          ? "还没有交点，再移一移会怎样？"
          : "曲线穿过了横轴，能找到两处交点吗？";
    case "roll":
    case "swap":
      return `这次是 ${faces.join(" 和 ")}，和为 ${faces[0] + faces[1]}。交换颜色后，结果变了吗？`;
    case "scale":
      return t ? "两侧都加了砝码，横梁现在怎样？" : "只有一边加了砝码，看横梁往哪边倾斜。";
    case "overlap":
    case "shift":
      return "留意交叉的那一块，计算时它出现了几次？";
    case "mirror":
      return "比较两个颜色的左右次序，翻转后有什么变化？";
    case "endpoint":
      return t ? "实心点包含端点，题目允许取等号吗？" : "空心点排除了端点，题目允许取等号吗？";
    case "slope":
      return "对照横轴，直线的倾斜方向有没有变化？";
    case "degree":
      return "看剩下的项，最高次数是多少？";
    case "pair":
      return "回到题目，这两个量通过哪条条件联系起来？";
    case "fold":
      return "拼合前后，每一块的面积变了吗？";
    case "fan":
      return "各部分变化时，总角度变了吗？";
    default:
      return selected.length ? "对照你选的条件，还缺少哪条信息？" : "再选择一条条件试试。";
  }
}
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
              rect(70, 21 + i * 46, [128, 160, topic === "growth" ? 200 : 120][i], 22, i === t ? gold : mint),
          )
          .join("") + path(`M${t ? 230 : 198} 12v136`, "none", dash)
      );
    case "market":
      return shops
        .map(([u, n], i) => {
          const x = 9 + i * 103;
          return (
            rect(x, 20, 94, 116, i === t ? gold : i === 1 ? blue : mint) +
            path("M" + x + " 52h94") +
            label(x + 47, 42, ["甲店", "乙店", "丙店"][i]) +
            label(x + 47, 76, "每件赚 " + u + " 元") +
            label(x + 47, 102, "卖 " + n + " 件") +
            (i === t ? label(x + 47, 123, u * n + " 元") : "")
          );
        })
        .join("");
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
        label(
          69,
          80,
          selected.length ? (type === "omit" ? "遮住" : "选中") + selected.length + " 条" : "条件",
        ) +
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
      labels = toggles[type],
      factTask = ["facts", "omit", "sequence"].includes(type);
    let t = type === "market" ? -1 : control?.length ? 0.35 : 0,
      faces = [2, 5],
      selected = [];
    host.innerHTML = `<div class="activity"><small>${p.ai ? "AI 设计" : "探索练习"}${factTask ? "" : " · 示意图不按原题比例"}</small>
 <p>${type === "market" ? "另看三家小店，先猜哪家赚得最多，再点店名验算。" : e(task)}</p><svg class="plot" viewBox="${factTask ? "0 28 320 96" : "0 0 320 156"}" fill="none" stroke="#103f36" stroke-width="1.8" stroke-linejoin="round" aria-label="${e(task)}" role="img"></svg>
 <div class="lab-tools">${control ? `<label>${control}<input type="range" min="0" max="100" value="35"></label>` : labels ? labels.map((s, i) => `<button data-toggle="${i}">${s}</button>`).join("") : type === "roll" ? "<button data-roll>再掷一次</button>" : p.facts.map((s, i) => `<button data-fact="${i}">${e(s)}</button>`).join("")}</div>
 <output class="reflection" aria-live="polite" hidden></output>${observation ? `<p class="observe">${e(observation)}</p>` : ""}<div class="lab-nav">${p.activities.length > 1 ? `<button data-cycle>下一项 · ${index + 1}/${p.activities.length}</button>` : ""}${p.canReturn ? '<button data-action="previous-exploration">上个角度</button>' : ""}${p.canReturn !== undefined ? '<button data-action="switch-exploration">换个角度 ↻</button>' : ""}</div></div>`;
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
    const tried = () => {
      draw();
      const output = host.querySelector("output");
      output.hidden = false;
      output.textContent = reflect(type, t, p.topic, faces, selected);
      host.dispatchEvent(new CustomEvent("tried", { detail: type, bubbles: true }));
    };
    host.oninput = (ev) => {
      t = Number(ev.target.value) / 100;
      tried();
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
      if (d.toggle !== undefined || d.roll !== undefined || d.fact !== undefined) tried();
    };
    draw();
  };
  render();
}
