import {explore} from "./explore.js";
const n = (x) => Number(x.toFixed(3));
const line = (x, y, X, Y, extra = "") => `<path d="M${x} ${y}L${X} ${Y}" ${extra}/>`;
const dot = (x, y, open = false) =>
  `<circle cx="${x}" cy="${y}" r="6" stroke="#133f36" fill="${open ? "#fff" : "#f2b84b"}"/>`;
const rect = (x, y, w, h, fill = "#b1e0c4") =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${fill}" rx="2"/>`;
const label = (x, y, v) =>
  `<text x="${x}" y="${y}" fill="#103f36" stroke="none" font-size="14" text-anchor="middle">${v}</text>`;
const dash = 'stroke-dasharray="4 5" opacity=".65"';
const range = (label, min, max, value, step = 1) => ({ label, min, max, value, step });
const graphs = {
  growth: (p) => [range("试一试二月销量（本）", p.start, p.end, p.start)],
  angles: (p) => [range("观察第几个角", 1, 3, 1)],
  area: (p) => [range("顶点位置", 0, 100, 43)],
  road: (p) => [range("平移进度", 0, 100, 0), range("路宽", 0, Math.min(p.w, p.h), 1, 0.1)],
  garden: (p) => [range("垂直边长", 0, p.l / 2, Math.max(0.1, Math.floor(p.l * 1.7) / 10), 0.1)],
  profit: () => [range("降价（元）", 0, 40, 5)],
  percent: () => [range("涨降幅度（%）", 0, 100, 0)],
  curve: () => [range("参数 k", -2, 4, 2, 0.1)],
  quad: (p) => [range("常数项", Math.min(-12, p.c - 2), Math.max(12, p.c + 2), p.c)],
  line: (p) => [range("横坐标 x", Math.min(-6, p.x - 2), Math.max(6, p.x + 2), 0)],
  axis: (p) => [
    range("端点", Math.floor(p.b / p.a) - 6, Math.ceil(p.b / p.a) + 6, Math.floor(p.b / p.a) - 2, 0.1),
  ],
  balance: (p) => [range("两边同时加上", -Math.max(10, Math.abs(p.b)), Math.max(10, Math.abs(p.b)), 0)],
  ratio: (p) => [range("试探 x", 0, Math.max(10, Math.ceil((1.6 * p.a * p.c) / p.b)), 0, 0.1)],
  dice: () => [],
};
function plot(a, b, c, x, span) {
  const f = (t) => a * t * t + b * t + c;
  const d = b * b - 4 * a * c;
  const roots = a
    ? d < 0
      ? []
      : [(-b + Math.sqrt(d)) / (2 * a), (-b - Math.sqrt(d)) / (2 * a)]
    : b
      ? [-c / b]
      : [];
  const vx = a ? -b / (2 * a) : 0;
  const width = Math.max(5, span || 0, ...roots.map((v) => Math.abs(v) + 1));
  const height = Math.max(4, Math.abs(f(vx)) * 1.3, Math.abs(c) + 1, Math.abs(f(x || 0)) + 1);
  const X = (x) => 175 + (155 * x) / width,
    Y = (y) => 99 - (80 * y) / height;
  let g = line(6, 99, 340, 99) + line(175, 6, 175, 190) + label(338, 116, "x") + label(190, 17, "y");
  let path = "";
  for (let i = -176; i <= 176; i++) path += (path ? "L" : "M") + (175 + i) + " " + n(Y(f((i * width) / 155)));
  g += `<path d="${path}" stroke-width="3" stroke="#16866b"/>`;
  for (const r of roots) g += dot(X(r), 99);
  if (a)
    g +=
      line(X(vx), 99, X(vx), Y(f(vx)), dash) +
      dot(X(vx), Y(f(vx))) +
      label(175, 193, `顶点 (${n(vx)}, ${n(f(vx))})`);
  if (x !== undefined) g += dot(X(x), Y(f(x))) + line(X(x), 99, X(x), Y(f(x)), dash);
  return [
    g,
    (a ? "抛物线" : "直线") +
      " · 横轴交点 " +
      ([...new Set(roots.map(n))].join("、") || "无") +
      (x !== undefined ? ` · (${n(x)}, ${n(f(x))})` : ""),
  ];
}
function draw(kind, p, [x, y], s) {
  switch (kind) {
    case "growth": {
      const end = (x * x) / p.start;
      const k = 124 / Math.max(p.end, end);
      const bars = [p.start, x, end].map((v, i) => {
        const left = 36 + 106 * i,
          y = 165 - v * k;
        return (
          rect(left, y, 62, 165 - y, i === 1 ? "#f9d58b" : "#b1e0c4") +
          label(left + 31, y - 10, n(v)) +
          label(left + 31, 187, ["一月", "二月", "三月"][i])
        );
      });
      const hit = x * x === p.start * p.end;
      return [
        bars.join("") + line(8, 165 - p.end * k, 342, 165 - p.end * k, dash),
        "按相同增长率推算 · 三月目标 " +
          p.end +
          " 本 · " +
          (hit ? "刚好达到" : end > p.end ? "高于目标" : "低于目标"),
      ];
    }
    case "angles": {
      const parts = [p.a, p.b, p.c],
        total = p.a + p.b + p.c;
      const point = (t) => [175 - 142 * Math.cos(t), 166 - 142 * Math.sin(t)].map(n).join(" ");
      let start = 0;
      const arcs = parts.map((part, i) => {
        const end = start + (Math.PI * part) / total;
        const arc = `<path d="M175 166 L${point(start)} A142 142 0 0 1 ${point(end)} Z" fill="${i + 1 === x ? "#f9d58b" : "#d9eee4"}"/>`;
        start = end;
        return arc;
      });
      return [
        arcs.join("") + label(175, 189, "三个内角拼成一个平角"),
        "第 " + x + " 个角占 " + parts[x - 1] + " 份 · 一共 " + total + " 份",
      ];
    }
    case "line":
      return plot(0, p.a, p.b, x, Math.abs(p.x) + 2);
    case "quad":
      return plot(p.a, p.b, x);
    case "curve":
      return plot(x - 1, p.b, p.c);
    case "area": {
      const a = x * 3 + 25,
        k = Math.min(216 / p.base, 130 / p.h),
        b = 175 - (p.base * k) / 2,
        h = 167 - p.h * k;
      return [
        line(16, h, 334, h, dash) +
          line(16, 167, 334, 167, dash) +
          `<path fill="#b1e0c4" d="M${b} 167H${350 - b}L${a} ${h}Z"/>` +
          line(a, h, a, 167, dash) +
          dot(a, h) +
          label(a, h - 10, "P") +
          label(175, 187, "底 " + p.base),
        `高 ${p.h} · 面积 ${(p.base * p.h) / 2} cm²`,
      ];
    }
    case "road": {
      const k = Math.min(298 / p.w, 154 / p.h),
        w = k * p.w,
        h = k * p.h,
        a = 175 - w / 2,
        b = 98 - h / 2;
      return [
        rect(a, b, w, h) +
          rect(a + ((w - y * k) * (1 + x / 100)) / 2, b, y * k, h, "#fff5d9") +
          rect(a, b + ((h - y * k) * (1 - x / 100)) / 2, w, y * k, "#fff5d9"),
        `剩余面积 ${n((p.w - y) * (p.h - y))} ㎡ · 目标 ${p.s} ㎡`,
      ];
    }
    case "garden": {
      const k = 290 / Math.max(p.w, p.l),
        side = n(p.l - 2 * x);
      return [
        rect(26, 26, k * side, x * k, side > p.w ? "#f8d793" : "#b1e0c4") +
          line(26, 22, 26 + p.w * k, 22, 'stroke-width="6"') +
          label(175, 192, "墙长 " + p.w + " m") +
          line(26 + p.w * k, 20, 26 + p.w * k, 177, dash),
        `平行边 ${n(side)} m · 面积 ${n(x * side)} ㎡${side > p.w ? " · 超出墙长" : ""}`,
      ];
    }
    case "balance": {
      const left = p.b + x,
        right = p.c + x;
      const weights = [82, 268]
        .map((t, i) => rect(t - 28, 116, 56, 22, i ? "#ffc961" : "#a7d1ed") + label(t, 132, i ? "右" : "左"))
        .join("");
      return [
        weights +
          line(44, 84, 306, 84) +
          `<path d="M175 83l-18 80h36Z" fill="#f5c75e"/>` +
          [82, 268]
            .map(
              (t, i) =>
                dot(t, 84) +
                line(t, 84, t - 64, 140) +
                line(t, 84, t + 64, 140) +
                rect(t - 66, 140, 132, 9) +
                label(t, 60, i ? right : `${p.a}x ${left < 0 ? "−" : "+"} ${Math.abs(left)}`),
            )
            .join(""),
        `左右同时变化 ${x}，等式仍然成立。`,
      ];
    }
    case "ratio": {
      const v = x / p.a,
        w = p.c / p.b,
        k = 240 / Math.max(v, w);
      return [
        rect(50, 55, v * k, 25) +
          rect(50, 115, w * k, 25, "#f4bd5c") +
          label(175, 39, "左侧比值") +
          label(175, 105, "右侧比值"),
        "左侧 " + n(v) + " · 右侧 " + n(w),
      ];
    }
    case "dice": {
      const total = s.counts.reduce((a, b) => a + b, 0);
      const scale = 140 / Math.max(0.2, ...s.counts.map((v) => v / (total || 1)));
      let g = label(177, 14, "点数和的出现频率");
      for (let i = 0; i < 11; i++) {
        const theory = (6 - Math.abs(i - 5)) / 36,
          actual = total ? s.counts[i] / total : 0,
          u = 17 + i * 31;
        g +=
          rect(u - 10, 166 - actual * scale, 20, actual * scale, i + 2 === p.sum ? "#f2b84b" : "#90cbb2") +
          line(u - 10, 166 - theory * scale, u + 10, 166 - theory * scale) +
          label(u, 188, i + 2);
      }
      return [
        g,
        `已掷 ${total} 次 · 和为 ${p.sum} 的频率 ${total ? n((s.counts[p.sum - 2] / total) * 100) + "%" : "—"} · 横线为理论概率`,
      ];
    }
    case "axis": {
      const left = s.dir === "left",
        u = 21 + (308 * (x - s.min)) / (s.max - s.min);
      const ticks = Array.from({ length: 7 }, (_, i) => {
        const t = Math.round(s.min + (i * (s.max - s.min)) / 6),
          x = 21 + (308 * (t - s.min)) / (s.max - s.min);
        return line(x, 91, x, 101) + label(x, 121, t);
      }).join("");
      return [
        ticks +
          line(10, 96, 340, 96) +
          line(u, 96, left ? 10 : 340, 96, 'stroke="#16866b" stroke-width="6"') +
          dot(u, 96, s.open) +
          label(u, 73, x),
        `试画区间 x ${left ? (s.open ? "＜" : "≤") : s.open ? "＞" : "≥"} ${x}，代入原式检查。`,
      ];
    }
    case "percent": {
      const vals = [p.price, (p.price * (100 + x)) / 100, (p.price * (10000 - x * x)) / 10000];
      return [
        vals
          .map(
            (v, i) =>
              rect(
                32 + 110 * i,
                165 - (v / p.price) * 68,
                66,
                (v / p.price) * 68,
                i === 2 ? "#f5c75e" : "#b1e0c4",
              ) +
              label(65 + 110 * i, 156 - (v / p.price) * 68, n(v)) +
              label(65 + 110 * i, 185, ["原价", "涨价后", "降价后"][i]),
          )
          .join(""),
        "第二次调价的基数为 " + n(vals[1]) + " 元",
      ];
    }
    case "profit": {
      const f = (t) => (40 - t) * (20 + 2 * t);
      const y = (t) => 174 - f(t) / 9;
      const u = 26 + x * 7.5;
      return [
        line(26, 12, 26, 174) +
          line(26, 174, 335, 174) +
          line(26, y(0) - (p.target - f(0)) / 9, 326, 174 - p.target / 9, dash) +
          `<path d="M26 ${y(0)}Q176 ${174 - 2000 / 9} 326 174" stroke-width="3" stroke="#16866b"/>` +
          line(u, 174, u, y(x), dash) +
          dot(u, y(x)) +
          label(175, 194, "降价（元）") +
          label(67, 14, "日利润"),
        `单件赚 ${40 - x} 元 · 售出 ${20 + 2 * x} 件 · 共 ${f(x)} 元`,
      ];
    }
  }
}

export function experiment(host, { kind, params: p }, key, solved = false) {
  if(kind==="explore")return explore(host,p);
  const controls = graphs[kind]?.(p);
  if (!controls) return;
  if (solved && kind === "growth") {
    const middle = Math.sqrt(p.start * p.end);
    if (Number.isInteger(middle)) controls[0].value = middle;
  }
  if (solved && kind === "angles") controls[0].value = [p.a, p.b, p.c].indexOf(Math.max(p.a, p.b, p.c)) + 1;
  const k = "lab:" + key;
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(k));
  } catch {}
  if (
    !Array.isArray(saved?.values) ||
    saved.values.length !== controls.length ||
    saved.values.some((v, i) => !Number.isFinite(v) || v < controls[i].min || v > controls[i].max) ||
    !Array.isArray(saved.counts) ||
    saved.counts.length !== 11 ||
    saved.counts.some((n) => !Number.isSafeInteger(n) || n < 0)
  )
    saved = null;
  const s = saved || {
    values: controls.map((c) => c.value),
    counts: Array(11).fill(0),
    open: true,
    dir: "left",
    min: controls[0]?.min,
    max: controls[0]?.max,
  };
  s.min = controls[0]?.min;
  s.max = controls[0]?.max;
  const extra =
    kind === "dice"
      ? ["掷一次", "掷 100 次", "重置"]
      : kind === "axis"
        ? ["开 / 闭端点", "切换方向"]
        : kind === "road"
          ? ["平移到边缘"]
          : [];
  host.innerHTML = `<svg class="plot" viewBox="0 0 350 200" fill="none" stroke="#28584a" stroke-width="1.6" role="img" aria-label="交互数学图示"></svg>
    <output></output>${controls.map((c) => `<label>${c.label}<strong></strong><input type="range" min="${c.min}" max="${c.max}" step="${c.step}"></label>`).join("")}
    <div class="tools">${extra.map((t) => `<button class="secondary">${t}</button>`).join("")}</div>`;
  const svg = host.querySelector("svg");
  const ranges = [...host.querySelectorAll("input")];
  function update() {
    const [g, note] = draw(kind, p, s.values, s);
    svg.innerHTML = g;
    host.querySelector("output").textContent = note;
    if (kind === "road")
      host.querySelector("button").textContent = s.values[0] === 100 ? "移回中央" : "平移到边缘";
    ranges.forEach((el, i) => {
      el.value = s.values[i];
      el.previousElementSibling.textContent = el.value;
    });
    try {
      sessionStorage.setItem(k, JSON.stringify(s));
    } catch {}
  }
  ranges.forEach(
    (el, i) =>
      (el.oninput = () => {
        s.values[i] = el.valueAsNumber;
        update();
      }),
  );
  host.querySelectorAll("button").forEach(
    (el, i) =>
      (el.onclick = () => {
        if (kind === "dice") {
          if (i === 2) s.counts.fill(0);
          else
            for (let j = 0; j < (i ? 100 : 1); j++)
              s.counts[Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6)]++;
        } else if (kind === "axis") {
          if (i) s.dir = s.dir === "left" ? "right" : "left";
          else s.open = !s.open;
        } else if (kind === "road") {
          const start = s.values[0],
            to = start === 100 ? 0 : 100,
            at = performance.now();
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const frame = (t) => {
              const progress = Math.min(1, (t - at) / 270);
              s.values[0] = Math.round(start + (to - start) * progress);
              update();
              if (progress < 1 && host.isConnected) requestAnimationFrame(frame);
            };
            return requestAnimationFrame(frame);
          }
          s.values[0] = to;
        }
        update();
      }),
  );
  if (["axis", "area", "line", "profit"].includes(kind)) {
    svg.classList.add("draggable");
    const drag = (ev) => {
      const box = svg.getBoundingClientRect(),
        x = ((ev.clientX - box.left) * 350) / box.width;
      const v =
        kind === "axis"
          ? s.min + ((x - 21) * (s.max - s.min)) / 308
          : kind === "area"
            ? (x - 25) / 3
            : kind === "profit"
              ? (x - 26) / 7.5
              : ((x - 175) * Math.max(5, Math.abs(p.x) + 2, Math.abs(p.b / p.a) + 1)) / 155;
      ranges[0].value = v;
      ranges[0].oninput();
    };
    svg.onpointerdown = (ev) => {
      svg.setPointerCapture(ev.pointerId);
      drag(ev);
    };
    svg.onpointermove = (ev) => {
      if (svg.hasPointerCapture(ev.pointerId)) drag(ev);
    };
  }
  update();
}
