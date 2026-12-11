import { escapeHtml } from "../api.js";

/**
 * BlindSpotSummary — Calm original Sijie aesthetic (zero rainbow badges/emojis)
 */
export function renderBlindSpotCard(container, summary, { onClose = null } = {}) {
  if (!container || !summary) return;
  const spots = summary.blindSpots || [];

  container.innerHTML = `
    <section class="sijie-blindspot" aria-label="跨章节思维盲区复盘">
      <div class="sijie-section-head">
        <h4 class="sijie-section-title">个人跨章节思维盲区</h4>
        ${onClose
          ? `<button type="button" class="ghost small-button" data-close-bs>返回</button>`
          : `<span class="stage-number" style="margin:0;">已排雷 ${summary.totalSolved || 0} 题</span>`}
      </div>
      <p style="margin:0 0 10px;font-size:14px;color:var(--text);">${escapeHtml(summary.insightLine)}</p>

      ${spots.length ? spots.slice(0, 4).map(spot => `
        <div class="sijie-blindspot-item">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:var(--ink);">${escapeHtml(spot.id)} · ${escapeHtml(spot.name)}</strong>
            <span style="font-size:12.5px;color:var(--muted);">遇到 ${spot.hits} 次</span>
          </div>
          <div style="margin-top:4px;font-size:13.5px;color:var(--primary-dark);">
            避坑要点：${escapeHtml(spot.patchRuleLabel)}
          </div>
        </div>
      `).join("") : `
        <p style="margin:6px 0 0;font-size:13.5px;color:var(--muted);">完成 3 道题后，这里会自动归拢跨章节的常见思维盲区。</p>
      `}
    </section>
  `;

  if (onClose) {
    container.querySelector("[data-close-bs]")?.addEventListener("click", onClose);
  }
}
