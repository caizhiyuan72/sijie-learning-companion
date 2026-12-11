import { apiFetch, getPlayerId } from "./api.js";
import { renderHomeEntry } from "./features/home-entry.js";
import { renderApprenticeCardFlow } from "./features/apprentice-card-flow.js";
import { renderBlindSpotCard } from "./features/blind-spot-summary.js";

const root = document.getElementById("appRoot");
const blindSpotTrigger = document.getElementById("blindSpotTrigger");
const blindSpotCount = document.getElementById("blindSpotCount");
const apiStatusPill = document.getElementById("apiStatus");

let dailyIndex = 0;
let latestBlindSpotSummary = null;
let modelStatus = null;
let showingBlindSpot = false;

function updateApiStatusPill(status) {
  modelStatus = status || { configured: false, available: false };
  if (!apiStatusPill) return;
  const configured = Boolean(modelStatus.configured);
  apiStatusPill.className = `status-pill ${configured ? "is-live" : "is-offline"}`;
  const textEl = apiStatusPill.querySelector("span:last-child");
  if (textEl) {
    textEl.textContent = configured ? "AI服务可用" : "AI服务暂不可用 · 请填写密钥";
  }
}

async function checkModelStatus() {
  try {
    const res = await apiFetch("/api/status");
    updateApiStatusPill(res);
  } catch {
    updateApiStatusPill({ configured: false, available: false });
  }
}

function syncBlindSpotBadge(summary) {
  if (!summary) return;
  latestBlindSpotSummary = summary;
  const n = Number(summary.totalSolved || 0);
  if (blindSpotCount) blindSpotCount.textContent = String(n);
  if (blindSpotTrigger) blindSpotTrigger.hidden = n <= 0;
}

function showHome() {
  showingBlindSpot = false;
  window.scrollTo({ top: 0, behavior: "instant" });
  renderHomeEntry(root, {
    dailyIndex,
    modelStatus,
    onStatusChange: updateApiStatusPill,
    onStartPayload: payload => showCardFlow(payload),
    onBlindSpotUpdate: syncBlindSpotBadge,
    onSwitchDaily: nextIdx => {
      dailyIndex = nextIdx;
      showHome();
    }
  });
}

function showCardFlow(payload) {
  showingBlindSpot = false;
  window.scrollTo({ top: 0, behavior: "instant" });
  renderApprenticeCardFlow(root, {
    payload,
    onBackHome: () => showHome(),
    onNextPuzzle: () => {
      dailyIndex = (dailyIndex + 1) % 3;
      showHome();
    },
    onBlindSpotUpdate: syncBlindSpotBadge
  });
}

document.getElementById("brandReset")?.addEventListener("click", e => {
  e.preventDefault();
  showHome();
});

blindSpotTrigger?.addEventListener("click", async () => {
  if (showingBlindSpot) {
    showHome();
    return;
  }
  try {
    const res = await apiFetch(`/api/session/blind-spots?playerId=${encodeURIComponent(getPlayerId())}`);
    syncBlindSpotBadge(res.summary);
  } catch {}
  if (!latestBlindSpotSummary) return;
  showingBlindSpot = true;
  root.innerHTML = `<section class="sijie-workspace"><div id="blindSpotOverlay"></div></section>`;
  renderBlindSpotCard(document.getElementById("blindSpotOverlay"), latestBlindSpotSummary, {
    onClose: () => showHome()
  });
});

(async () => {
  await checkModelStatus();
  showHome();
})();
