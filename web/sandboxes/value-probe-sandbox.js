import { escapeHtml } from "../api.js";

function safeEvalExpr(expr, varName, varValue) {
  const tokens = [];
  const src = String(expr || "").replace(/\s+/g, "");
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if ("+-*/^()".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i++;
    } else if (/[0-9.]/.test(ch)) {
      let s = "";
      while (i < src.length && /[0-9.]/.test(src[i])) s += src[i++];
      tokens.push({ t: "num", v: Number(s) });
    } else if (/[a-zA-Z_]/.test(ch)) {
      let s = "";
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) s += src[i++];
      tokens.push({ t: "num", v: s === varName ? Number(varValue) : 0 });
    } else {
      i++;
    }
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = consume().v;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parsePow();
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
      const op = consume().v;
      const right = parsePow();
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }
  function parsePow() {
    let left = parseUnary();
    if (peek()?.t === "op" && peek().v === "^") {
      consume();
      return Math.pow(left, parsePow());
    }
    return left;
  }
  function parseUnary() {
    if (peek()?.t === "op" && peek().v === "-") { consume(); return -parseUnary(); }
    if (peek()?.t === "op" && peek().v === "+") { consume(); return parseUnary(); }
    if (peek()?.t === "op" && peek().v === "(") {
      consume();
      const val = parseExpr();
      if (peek()?.v === ")") consume();
      return val;
    }
    if (peek()?.t === "num") return consume().v;
    return 0;
  }
  const result = parseExpr();
  return Number.isFinite(result) ? result : NaN;
}

/**
 * ValueProbeSandbox — Calm original Sijie palette (#0f766e / #173f3b / #cfe1de)
 */
export function mountValueProbeSandbox(container, params = {}) {
  const varName = params.variableName || "x";
  const varLabel = params.variableLabel || `试探变量 ${varName}`;
  const min = Number(params.min ?? 0);
  const max = Number(params.max ?? 20);
  const step = Number(params.step ?? 1);
  let current = Number(params.default ?? Math.round((min + max) / 2));
  const formulas = Array.isArray(params.formulas) && params.formulas.length
    ? params.formulas
    : [{ label: "表达式值", expr: varName, unit: "" }];

  const targetIdx = Number.isInteger(params.targetFormulaIndex) ? params.targetFormulaIndex : formulas.length - 1;
  const targetVal = Number.isFinite(Number(params.targetValue)) ? Number(params.targetValue) : null;

  container.innerHTML = `
    <div class="sijie-sandbox">
      <div class="sijie-sandbox-head">
        <span>数值试探图示（拖动 ${escapeHtml(varName)} 观察各量联动）</span>
        ${targetVal !== null ? `<span style="color:var(--muted);">目标值：${targetVal}</span>` : ""}
      </div>

      <div class="sijie-svg-frame" style="margin-bottom:10px;">
        <svg viewBox="0 0 540 160" data-probe-svg></svg>
      </div>

      <div class="sijie-slider-item">
        <label><span>${escapeHtml(varLabel)}</span><strong data-cur-val>${current}</strong></label>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${current}" data-probe-slider>
      </div>

      <div class="sijie-probe-grid" data-probe-cards></div>
    </div>
  `;

  const svg = container.querySelector("[data-probe-svg]");
  const slider = container.querySelector("[data-probe-slider]");
  const curValEl = container.querySelector("[data-cur-val]");
  const cardsEl = container.querySelector("[data-probe-cards]");

  const targetFormula = formulas[targetIdx] || formulas[0];
  const samples = [];
  let yMin = Infinity, yMax = -Infinity;
  for (let k = 0; k <= 50; k++) {
    const xv = min + ((max - min) * k) / 50;
    const yv = safeEvalExpr(targetFormula.expr, varName, xv);
    if (Number.isFinite(yv)) {
      samples.push({ x: xv, y: yv });
      yMin = Math.min(yMin, yv);
      yMax = Math.max(yMax, yv);
    }
  }
  if (targetVal !== null) {
    yMin = Math.min(yMin, targetVal);
    yMax = Math.max(yMax, targetVal);
  }
  if (yMax - yMin < 1) { yMin -= 1; yMax += 1; }
  const pad = (yMax - yMin) * 0.12;
  yMin -= pad;
  yMax += pad;

  const toX = x => 44 + ((x - min) / Math.max(1e-6, max - min)) * 472;
  const toY = y => 136 - ((y - yMin) / Math.max(1e-6, yMax - yMin)) * 112;

  function render() {
    current = Number(slider.value);
    curValEl.textContent = `${varName} = ${current}`;

    const curY = safeEvalExpr(targetFormula.expr, varName, current);
    const polyPts = samples.map(pt => `${toX(pt.x).toFixed(1)},${toY(pt.y).toFixed(1)}`).join(" ");
    const hitTarget = targetVal !== null && Math.abs(curY - targetVal) < 1e-4;

    svg.innerHTML = `
      <rect width="540" height="160" fill="#ffffff"/>
      <line x1="44" y1="136" x2="516" y2="136" stroke="#cfe1de" stroke-width="1.3"/>
      <line x1="44" y1="18" x2="44" y2="136" stroke="#cfe1de" stroke-width="1.3"/>
      ${targetVal !== null ? `
        <line x1="44" y1="${toY(targetVal)}" x2="516" y2="${toY(targetVal)}" stroke="#607572" stroke-width="1.4" stroke-dasharray="5 4"/>
        <text x="50" y="${toY(targetVal) - 5}" font-size="11" fill="#607572">目标 ${targetVal}</text>
      ` : ""}
      <polyline points="${polyPts}" fill="none" stroke="#0f766e" stroke-width="2.5"/>
      <line x1="${toX(current)}" y1="20" x2="${toX(current)}" y2="136" stroke="#9fc8c1" stroke-width="1.2" stroke-dasharray="3 3"/>
      <circle cx="${toX(current)}" cy="${toY(curY)}" r="6" fill="${hitTarget ? "#0f766e" : "#173f3b"}" stroke="#ffffff" stroke-width="2"/>
      <text x="44" y="152" font-size="11" fill="#607572">${varName}=${min}</text>
      <text x="516" y="152" text-anchor="end" font-size="11" fill="#607572">${varName}=${max}</text>
    `;

    cardsEl.innerHTML = formulas.map(f => {
      const val = safeEvalExpr(f.expr, varName, current);
      const rounded = Number.isFinite(val) ? Number(val.toFixed(2)) : "--";
      const isOver = Number.isFinite(f.maxAllowed) && val > f.maxAllowed + 1e-6;
      const isHit = Number.isFinite(f.targetValue) && Math.abs(val - f.targetValue) < 1e-4;
      return `
        <div class="sijie-probe-cell ${isOver ? "is-over" : isHit ? "is-hit" : ""}">
          <div class="sijie-probe-label">${escapeHtml(f.label)}</div>
          <div class="sijie-probe-val">${rounded}<span style="font-size:12px;font-weight:600;margin-left:3px;">${escapeHtml(f.unit || "")}</span></div>
          ${isOver ? `<div class="sijie-probe-warn">超出上限 ${f.maxAllowed}</div>` : ""}
          ${isHit ? `<div class="sijie-probe-ok">达到目标值</div>` : ""}
        </div>
      `;
    }).join("");
  }

  slider.addEventListener("input", render);
  render();
}
