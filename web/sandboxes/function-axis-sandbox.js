import { escapeHtml } from "../api.js";

/**
 * FunctionAxisSandbox — Calm original Sijie palette (#0f766e / #173f3b / #607572)
 */
export function mountFunctionAxisSandbox(container, params = {}) {
  const fnType = params.fnType || "quadratic";
  const sliders = Array.isArray(params.sliders) && params.sliders.length
    ? params.sliders
    : fnType === "number_line"
      ? [{ name: "bound", label: "临界点", min: -5, max: 5, step: 0.5, default: 0 }]
      : [
          { name: "a", label: "系数 a", min: -2, max: 2, step: 0.2, default: 1 },
          { name: "b", label: "系数 b", min: -4, max: 4, step: 0.5, default: 0 },
          { name: "c", label: "系数 c", min: -4, max: 4, step: 0.5, default: 0 }
        ];

  const vals = {};
  for (const s of sliders) vals[s.name] = Number(s.default ?? 1);

  container.innerHTML = `
    <div class="sijie-sandbox">
      <div class="sijie-sandbox-head">
        <span>${fnType === "number_line" ? "数轴临界点图示" : "函数图像实时联动"}</span>
        ${fnType === "quadratic" ? `<button type="button" class="ghost small-button" data-snap-zero>将 a 调到 0 观察退化</button>` : ""}
      </div>
      <div class="sijie-svg-frame">
        <svg viewBox="0 0 540 ${fnType === "number_line" ? 130 : 240}" data-fn-svg></svg>
      </div>
      <div class="sijie-sliders">
        ${sliders.map(s => `
          <div class="sijie-slider-item">
            <label><span>${escapeHtml(s.label || s.name)}</span><strong data-val="${escapeHtml(s.name)}">${vals[s.name]}</strong></label>
            <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${vals[s.name]}" data-slider="${escapeHtml(s.name)}">
          </div>
        `).join("")}
      </div>
      <div style="margin-top:8px;font-size:13px;color:var(--muted);" data-fn-note>${escapeHtml(params.note || "")}</div>
    </div>
  `;

  const svg = container.querySelector("[data-fn-svg]");
  const noteEl = container.querySelector("[data-fn-note]");

  function draw() {
    if (fnType === "number_line") {
      const bound = Number(vals.bound ?? 0);
      const op = params.op || "<";
      const minX = -6, maxX = 6;
      const toX = v => 35 + ((v - minX) / (maxX - minX)) * 470;
      const bx = toX(Math.max(minX, Math.min(maxX, bound)));
      const inclusive = op === "≤" || op === "≥" || op === "<=" || op === ">=";
      const toRight = op === ">" || op === "≥" || op === ">=";
      let ticks = "";
      for (let i = minX; i <= maxX; i++) {
        const tx = toX(i);
        ticks += `<line x1="${tx}" y1="74" x2="${tx}" y2="88" stroke="#607572" stroke-width="1.6"/><text x="${tx}" y="106" text-anchor="middle" font-size="11.5" fill="#607572">${i}</text>`;
      }
      svg.innerHTML = `
        <rect width="540" height="130" fill="#ffffff"/>
        <line x1="20" y1="81" x2="520" y2="81" stroke="#173f3b" stroke-width="2"/>
        <rect x="${toRight ? bx : 20}" y="44" width="${Math.max(0, toRight ? 520 - bx : bx - 20)}" height="37" fill="#dff4ef"/>
        <line x1="${bx}" y1="44" x2="${toRight ? 520 : 20}" y2="44" stroke="#0f766e" stroke-width="3"/>
        <line x1="${bx}" y1="44" x2="${bx}" y2="81" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="4 3"/>
        ${ticks}
        <circle cx="${bx}" cy="44" r="6.5" fill="${inclusive ? "#0f766e" : "#ffffff"}" stroke="#0f766e" stroke-width="2.5"/>
        <text x="${bx}" y="26" text-anchor="middle" font-size="12.5" font-weight="700" fill="#115e59">x ${op} ${bound.toFixed(1)}</text>
      `;
      noteEl.textContent = `当前数轴解集：x ${op} ${bound.toFixed(1)}（${inclusive ? "实心包含端点" : "空心不含端点"}）`;
      return;
    }

    const sx = x => 270 + x * 40;
    const sy = y => 120 - y * 21;
    const a = Number(vals.a ?? 1);
    const b = Number(vals.b ?? 0);
    const c = Number(vals.c ?? 0);

    let paths = "";
    let badge = "";
    let stroke = "#0f766e";

    if (fnType === "inverse") {
      const k = a || 0.2;
      const segs = [[], []];
      for (let x = -6; x <= 6; x += 0.12) {
        if (Math.abs(x) < 0.22) continue;
        const y = k / x;
        if (Math.abs(y) < 8) segs[x < 0 ? 0 : 1].push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
      }
      paths = segs.filter(s => s.length > 1).map(s => `<polyline points="${s.join(" ")}" fill="none" stroke="#0f766e" stroke-width="2.6"/>`).join("");
      badge = `y = ${k.toFixed(1)} / x`;
      noteEl.textContent = k > 0 ? "k > 0：图像在一、三象限内各自递减（跨象限不能直接比较）。" : "k < 0：图像在二、四象限内各自递增。";
    } else if (fnType === "linear") {
      const pts = [];
      for (let x = -6; x <= 6; x += 0.5) {
        const y = a * x + b;
        if (Math.abs(y) < 10) pts.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
      }
      paths = `<polyline points="${pts.join(" ")}" fill="none" stroke="#0f766e" stroke-width="2.6"/>`;
      badge = `y = ${a.toFixed(1)}x + (${b.toFixed(1)})`;
      noteEl.textContent = Math.abs(a) < 1e-6 ? "斜率 a = 0：退化为水平直线。" : a > 0 ? "斜率 > 0：y 随 x 增大而增大。" : "斜率 < 0：y 随 x 增大而减小。";
    } else {
      const isDeg = Math.abs(a) < 1e-6;
      stroke = isDeg ? "#b45309" : "#0f766e";
      const pts = [];
      for (let x = -6; x <= 6.01; x += 0.12) {
        const y = a * x * x + b * x + c;
        if (Math.abs(y) < 9) pts.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
      }
      paths = `<polyline points="${pts.join(" ")}" fill="none" stroke="${stroke}" stroke-width="2.6"/>`;
      badge = isDeg
        ? `a = 0 退化直线：y = ${b.toFixed(1)}x + (${c.toFixed(1)})`
        : `y = ${a.toFixed(1)}x² + (${b.toFixed(1)})x + (${c.toFixed(1)})`;
      const delta = b * b - 4 * a * c;
      noteEl.textContent = isDeg
        ? "退化临界点：二次项系数 a = 0，抛物线退化为一条直线。"
        : `开口${a > 0 ? "向上" : "向下"} · 判别式 Δ = ${delta.toFixed(2)}（${delta > 1e-6 ? "与 x 轴有 2 个交点" : Math.abs(delta) <= 1e-6 ? "与 x 轴有 1 个交点" : "与 x 轴无交点"}）`;
    }

    svg.innerHTML = `
      <rect width="540" height="240" fill="#ffffff"/>
      <line x1="18" y1="120" x2="522" y2="120" stroke="#9fc8c1" stroke-width="1.3"/>
      <line x1="270" y1="12" x2="270" y2="228" stroke="#9fc8c1" stroke-width="1.3"/>
      <text x="512" y="114" font-size="11.5" fill="#607572">x</text>
      <text x="276" y="22" font-size="11.5" fill="#607572">y</text>
      ${paths}
      <rect x="14" y="12" width="240" height="26" rx="6" fill="#eff9f6" stroke="#cfe1de"/>
      <text x="22" y="29" font-size="12" font-weight="700" fill="${stroke}">${badge}</text>
    `;
  }

  container.querySelectorAll("[data-slider]").forEach(input => {
    input.addEventListener("input", () => {
      const key = input.dataset.slider;
      vals[key] = Number(input.value);
      const out = container.querySelector(`[data-val="${key}"]`);
      if (out) out.textContent = String(vals[key]);
      draw();
    });
  });

  container.querySelector("[data-snap-zero]")?.addEventListener("click", () => {
    const sl = container.querySelector('[data-slider="a"]');
    if (sl) {
      sl.value = "0";
      vals.a = 0;
      const out = container.querySelector('[data-val="a"]');
      if (out) out.textContent = "0";
      draw();
    }
  });

  draw();
}
