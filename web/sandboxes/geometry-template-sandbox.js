/**
 * GeometryTemplateSandbox — Calm original Sijie palette (#0f766e / #dff4ef / #173f3b)
 * Strictly 3 reusable templates: road_shift, moving_point_area, angle_parallel.
 */
export function mountGeometryTemplateSandbox(container, params = {}) {
  const tpl = params.template;
  if (tpl === "road_shift") { mountRoadShift(container, params); return true; }
  if (tpl === "moving_point_area") { mountMovingPointArea(container, params); return true; }
  if (tpl === "angle_parallel") { mountAngleParallel(container, params); return true; }
  return false;
}

function mountRoadShift(container, params) {
  const W = Number(params.width || 32);
  const H = Number(params.height || 20);
  const targetArea = Number(params.targetArea || 540);
  let shift = 0;
  let roadW = Number(params.roadWidth || 2);

  container.innerHTML = `
    <div class="sijie-sandbox">
      <div class="sijie-sandbox-head">
        <span>几何平移图示（把十字小路推到边缘）</span>
        <button type="button" class="ghost small-button" data-auto-shift>一键平移到边缘</button>
      </div>
      <div class="sijie-svg-frame">
        <svg viewBox="0 0 540 220" data-road-svg></svg>
      </div>
      <div class="sijie-sliders">
        <div class="sijie-slider-item">
          <label><span>小路平移进度</span><strong data-shift-val>0%</strong></label>
          <input type="range" min="0" max="100" step="2" value="0" data-shift-sl>
        </div>
        <div class="sijie-slider-item">
          <label><span>试探路宽 x（米）</span><strong data-rw-val>${roadW} 米</strong></label>
          <input type="range" min="0.5" max="${Math.min(W, H) - 1}" step="0.5" value="${roadW}" data-rw-sl>
        </div>
      </div>
      <div style="margin-top:8px;font-size:13px;color:var(--primary-dark);font-weight:600;" data-road-note></div>
    </div>
  `;

  const svg = container.querySelector("[data-road-svg]");
  const shiftSl = container.querySelector("[data-shift-sl]");
  const rwSl = container.querySelector("[data-rw-sl]");
  const noteEl = container.querySelector("[data-road-note]");

  function render() {
    shift = Number(shiftSl.value) / 100;
    roadW = Number(rwSl.value);
    container.querySelector("[data-shift-val]").textContent = shift >= 0.98 ? "100%（已拼成整矩形）" : `${Math.round(shift * 100)}%`;
    container.querySelector("[data-rw-val]").textContent = `${roadW} 米`;

    const boxX = 64, boxY = 24, boxW = 356, boxH = 166;
    const rwPx = (roadW / W) * boxW;
    const rhPx = (roadW / H) * boxH;
    const vx = (boxX + (boxW - rwPx) / 2) + ((boxX + boxW - rwPx) - (boxX + (boxW - rwPx) / 2)) * shift;
    const hy = (boxY + (boxH - rhPx) / 2) + (boxY - (boxY + (boxH - rhPx) / 2)) * shift;
    const remArea = (W - roadW) * (H - roadW);

    svg.innerHTML = `
      <rect width="540" height="220" fill="#ffffff"/>
      <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="4" fill="#dff4ef" stroke="#0f766e" stroke-width="1.8"/>
      <rect x="${vx}" y="${boxY}" width="${rwPx}" height="${boxH}" fill="#eef2f1" stroke="#9fc8c1" stroke-width="1"/>
      <rect x="${boxX}" y="${hy}" width="${boxW}" height="${rhPx}" fill="#eef2f1" stroke="#9fc8c1" stroke-width="1"/>
      <text x="${boxX + boxW / 2}" y="210" text-anchor="middle" font-size="12" fill="#294744">原长 ${W}m · 剩余长 (${W} - x) = ${(W - roadW).toFixed(1)}m</text>
      <text x="438" y="${boxY + boxH / 2 - 4}" font-size="12" fill="#607572">剩余绿地</text>
      <text x="438" y="${boxY + boxH / 2 + 18}" font-size="17" font-weight="800" fill="#115e59">${remArea.toFixed(1)}㎡</text>
    `;

    noteEl.textContent = shift >= 0.95
      ? `平移后剩余绿地拼成完整矩形：(${W} - ${roadW}) × (${H} - ${roadW}) = ${remArea.toFixed(1)} ㎡（目标 ${targetArea} ㎡）。`
      : `平移前后剩余面积不变，恒等于 (${W} - x)(${H} - x) = ${remArea.toFixed(1)} ㎡。`;
  }

  shiftSl.addEventListener("input", render);
  rwSl.addEventListener("input", render);
  container.querySelector("[data-auto-shift]").addEventListener("click", () => {
    shiftSl.value = "100";
    render();
  });
  render();
}

function mountMovingPointArea(container, params) {
  const base = Number(params.base || 6);
  const height = Number(params.height || 4);
  let pX = 240;

  container.innerHTML = `
    <div class="sijie-sandbox">
      <div class="sijie-sandbox-head"><span>动点等积变形图示（拖动 P 观察面积）</span></div>
      <div class="sijie-svg-frame">
        <svg viewBox="0 0 540 200" data-mp-svg></svg>
      </div>
      <div class="sijie-slider-item" style="margin-top:10px;">
        <label><span>移动顶点 P</span><strong>面积恒为 ${(0.5 * base * height).toFixed(1)}</strong></label>
        <input type="range" min="40" max="420" value="240" data-mp-sl>
      </div>
    </div>
  `;

  const svg = container.querySelector("[data-mp-svg]");
  const sl = container.querySelector("[data-mp-sl]");

  function render() {
    pX = Number(sl.value);
    svg.innerHTML = `
      <rect width="540" height="200" fill="#ffffff"/>
      <line x1="24" y1="42" x2="436" y2="42" stroke="#607572" stroke-width="1.6" stroke-dasharray="6 4"/>
      <polygon points="140,168 320,168 ${pX},42" fill="#dff4ef" stroke="#0f766e" stroke-width="2.2"/>
      <line x1="${pX}" y1="42" x2="${pX}" y2="168" stroke="#607572" stroke-width="1.4" stroke-dasharray="4 3"/>
      <line x1="140" y1="168" x2="320" y2="168" stroke="#173f3b" stroke-width="3"/>
      <circle cx="${pX}" cy="42" r="7" fill="#0f766e" stroke="#ffffff" stroke-width="2"/>
      <text x="${pX - 5}" y="26" font-size="12.5" font-weight="700" fill="#173f3b">P</text>
      <rect x="452" y="26" width="72" height="146" rx="8" fill="#f8fbfa" stroke="#cfe1de"/>
      <text x="488" y="48" text-anchor="middle" font-size="11.5" fill="#607572">面积</text>
      <rect x="472" y="72" width="32" height="70" rx="5" fill="#0f766e"/>
      <text x="488" y="160" text-anchor="middle" font-size="13.5" font-weight="700" fill="#115e59">${(0.5 * base * height).toFixed(1)}</text>
    `;
  }
  sl.addEventListener("input", render);
  render();
}

function mountAngleParallel(container, params) {
  let deg = Number(params.angle || 55);
  container.innerHTML = `
    <div class="sijie-sandbox">
      <div class="sijie-sandbox-head"><span>平行线截角图示</span></div>
      <div class="sijie-svg-frame">
        <svg viewBox="0 0 540 190" data-ang-svg></svg>
      </div>
      <div class="sijie-slider-item" style="margin-top:10px;">
        <label><span>调整截线倾角</span><strong data-ang-val>∠1 = ∠2 = ${deg}°</strong></label>
        <input type="range" min="30" max="150" value="${deg}" data-ang-sl>
      </div>
    </div>
  `;

  const svg = container.querySelector("[data-ang-svg]");
  const sl = container.querySelector("[data-ang-sl]");
  const valEl = container.querySelector("[data-ang-val]");

  function render() {
    deg = Number(sl.value);
    const rad = (deg * Math.PI) / 180;
    const dx = Math.cos(rad) * 116;
    const dy = Math.sin(rad) * 116;
    valEl.textContent = `∠1 = ∠2 = ${deg}°（同旁内角 = ${180 - deg}°）`;
    svg.innerHTML = `
      <rect width="540" height="190" fill="#ffffff"/>
      <line x1="60" y1="60" x2="480" y2="60" stroke="#0f766e" stroke-width="2.5"/>
      <line x1="60" y1="134" x2="480" y2="134" stroke="#0f766e" stroke-width="2.5"/>
      <line x1="${270 - dx}" y1="${97 + dy}" x2="${270 + dx}" y2="${97 - dy}" stroke="#173f3b" stroke-width="2.5"/>
      <text x="72" y="50" font-size="12" fill="#607572">l₁ ∥ l₂</text>
      <text x="310" y="50" font-size="12.5" font-weight="700" fill="#115e59">∠1 = ${deg}°</text>
      <text x="195" y="124" font-size="12.5" font-weight="700" fill="#115e59">∠2 = ${deg}°（内错角相等）</text>
    `;
  }
  sl.addEventListener("input", render);
  render();
}
