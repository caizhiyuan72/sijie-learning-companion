import { apiFetch, escapeHtml, getPlayerId, showToast } from "../api.js";
import { renderBlindSpotCard } from "./blind-spot-summary.js";

async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.84);
}

function aiConfigTemplate(modelStatus) {
  const configured = Boolean(modelStatus?.configured);
  return `<details class="ai-config"${configured ? "" : " open"}>
    <summary><span>AI连接设置</span><small>${configured ? "DeepSeek 服务已可用，需要时可更换密钥" : "填写 DeepSeek API 密钥（不填也可先用确定性引擎体验）"}</small></summary>
    <form id="aiConfigForm" class="field-stack" novalidate>
      <label for="apiKeyInput">DeepSeek API密钥 <small>仅保存在本机服务的当前运行内存中，不写入浏览器、学习记录或日志。</small></label>
      <div class="secret-input-row">
        <input id="apiKeyInput" name="apiKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="粘贴你的 DeepSeek API 密钥" required>
        <button class="ghost small-button" id="toggleApiKey" type="button" aria-controls="apiKeyInput" aria-pressed="false">显示</button>
      </div>
      <div class="form-actions"><span class="helper">通过网页填写的密钥会在服务重启后清除。</span><button class="secondary" type="submit">保存并检查连接</button></div>
    </form>
  </details>`;
}

function bindAiConfigForm(root, onStatusChange) {
  const form = root.querySelector("#aiConfigForm");
  if (!form) return;
  const input = form.querySelector("#apiKeyInput");
  const toggle = form.querySelector("#toggleApiKey");
  toggle?.addEventListener("click", () => {
    const shown = input.type === "text";
    input.type = shown ? "password" : "text";
    toggle.textContent = shown ? "显示" : "隐藏";
    toggle.setAttribute("aria-pressed", String(!shown));
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const apiKey = input.value.trim();
    if (!apiKey) return showToast("请先粘贴 DeepSeek API 密钥。", true);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "正在验证连接…";
    try {
      const res = await apiFetch("/api/ai/config", { method: "POST", body: { apiKey } });
      input.value = "";
      showToast("DeepSeek 连接已就绪。");
      onStatusChange?.(res);
    } catch (err) {
      showToast(err.message || "连接检查失败，请核对密钥。", true);
      btn.disabled = false;
      btn.textContent = "保存并检查连接";
    }
  });
}

/**
 * HomeEntry — Original Sijie two-column calm design + strict single entry
 * Left sidebar: problem overview & single cold-start micro-puzzle card
 * Right stage-card: DeepSeek AI config + single problem input (text + plain monochrome image upload)
 */
export async function renderHomeEntry(root, { dailyIndex = 0, modelStatus = null, onStatusChange, onStartPayload, onBlindSpotUpdate, onSwitchDaily }) {
  let dailyData = null;
  let imageBase64 = null;
  let imageName = "";

  try {
    dailyData = await apiFetch(
      `/api/session/daily-puzzle?index=${dailyIndex}&playerId=${encodeURIComponent(getPlayerId())}`
    );
    if (dailyData.blindSpotSummary) onBlindSpotUpdate?.(dailyData.blindSpotSummary);
  } catch (err) {
    root.innerHTML = `<section class="sijie-workspace"><div class="stage-card"><p>加载失败：${escapeHtml(err.message)}</p></div></section>`;
    return;
  }

  const puzzle = dailyData.puzzle;
  const summary = dailyData.blindSpotSummary;

  function draw() {
    root.innerHTML = `
      <section class="sijie-shell" aria-label="学生学习端">
        <aside class="sijie-sidebar" aria-label="今日微谜题与说明">
          <div class="eyebrow">当前题目</div>
          <div class="problem-empty">
            <div class="empty-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32">
                <path d="M7 7h18v18H7z" fill="none" stroke="currentColor" stroke-width="2"/>
                <path d="m10 20 4-4 3 3 3-5 3 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <strong>等待输入题目</strong>
            <span>在右侧粘贴或选择一道卡壳的初中数学题，或直接点击下方今日微谜题开始。</span>
          </div>

          <div class="daily-sample-box" id="dailyPuzzleCard">
            <div class="daily-sample-head">
              <span class="eyebrow">今日 3 分钟微谜题</span>
              <button class="ghost small-button" type="button" id="swapDailyBtn">换一题</button>
            </div>
            <h4>${escapeHtml(puzzle.teaserTitle)}</h4>
            <p>${escapeHtml(puzzle.teaserHook)}</p>
            <button class="secondary small-button" type="button" id="startDailyBtn">直接从这道题开始</button>
          </div>
        </aside>

        <section class="sijie-workspace">
          <div class="stage-card">
            <div class="stage-number">开始思考</div>
            <h3>导入题目</h3>
            <p class="stage-intro">贴入一道卡壳的数学题，先押 15 秒直觉，再帮同桌学徒小阶排查草稿中的漏洞。</p>

            ${aiConfigTemplate(modelStatus)}

            <form id="singleEntryForm" class="field-stack" novalidate>
              <label for="mainProblemInput">题目文字
                <textarea id="mainProblemInput" name="rawProblem" placeholder="例如：用 20 米长的篱笆，一面靠着长 10 米的墙，围成一个面积为 48 平方米的矩形菜园，求垂直于墙的边长 x。"></textarea>
              </label>

              <div class="image-picker">
                <label class="drop-zone" for="mainImageInput">
                  <span class="drop-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M12 16V4m0 0L8 8m4-4 4 4M5 14v5h14v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </span>
                  <span>
                    <strong>选择题图（可选）</strong>
                    <small>先用系统相机拍好，再从相册选择 PNG、JPG 或 WebP 图片；配置 DeepSeek 后自动识题。</small>
                  </span>
                  <input id="mainImageInput" type="file" accept="image/png,image/jpeg,image/webp">
                </label>

                <div class="upload-preview" id="problemUploadPreview" ${imageBase64 ? "" : "hidden"}>
                  <img id="problemImagePreview" src="${imageBase64 || ""}" alt="题目图片预览">
                  <span class="upload-status">${escapeHtml(imageName || "已选择题目图片")}</span>
                  <button class="ghost small-button" id="clearImageBtn" type="button">移除图片</button>
                </div>
              </div>

              <div class="form-actions">
                <a class="ghost small-button" href="/classic" style="text-decoration:none;display:inline-flex;align-items:center;">原版五步模式</a>
                <button class="primary" type="submit" id="startSessionBtn">交给小阶开始</button>
              </div>
            </form>
          </div>

          <div id="homeBlindSpotSlot"></div>
        </section>
      </section>
    `;

    bindAiConfigForm(root, nextStatus => {
      modelStatus = nextStatus;
      onStatusChange?.(nextStatus);
      draw();
    });

    if (summary?.readyForReview) {
      renderBlindSpotCard(root.querySelector("#homeBlindSpotSlot"), summary);
    }

    root.querySelector("#mainImageInput")?.addEventListener("change", async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const savedText = root.querySelector("#mainProblemInput")?.value || "";
        imageBase64 = await compressImage(file);
        imageName = file.name || "已选择题目图片";
        showToast("题目图片已载入。");
        draw();
        const ta = root.querySelector("#mainProblemInput");
        if (ta) ta.value = savedText;
      } catch {
        showToast("图片解析失败，请改选 PNG/JPG/WebP 或直接输入文字。", true);
      }
    });

    root.querySelector("#clearImageBtn")?.addEventListener("click", () => {
      const savedText = root.querySelector("#mainProblemInput")?.value || "";
      imageBase64 = null;
      imageName = "";
      draw();
      const ta = root.querySelector("#mainProblemInput");
      if (ta) ta.value = savedText;
    });

    async function launch({ rawProblem = "", puzzleId = "" }) {
      const btn = root.querySelector("#startSessionBtn");
      const dailyBtn = root.querySelector("#startDailyBtn");
      if (btn) { btn.disabled = true; btn.textContent = "正在整理题目…"; }
      if (dailyBtn) dailyBtn.disabled = true;
      try {
        const payload = await apiFetch("/api/session/start", {
          method: "POST",
          body: {
            rawProblem,
            imageBase64: puzzleId ? null : imageBase64,
            puzzleId,
            playerId: getPlayerId()
          }
        });
        onStartPayload(payload);
      } catch (err) {
        showToast(err.message, true);
        if (btn) { btn.disabled = false; btn.textContent = "交给小阶开始"; }
        if (dailyBtn) dailyBtn.disabled = false;
      }
    }

    root.querySelector("#singleEntryForm")?.addEventListener("submit", e => {
      e.preventDefault();
      const text = root.querySelector("#mainProblemInput")?.value.trim() || "";
      if (!text && !imageBase64) {
        showToast("请先输入题目文字、选择题目图片，或点击左侧今日微谜题。", true);
        return;
      }
      launch({ rawProblem: text });
    });

    root.querySelector("#swapDailyBtn")?.addEventListener("click", () => {
      onSwitchDaily(dailyData.nextIndex);
    });

    root.querySelector("#startDailyBtn")?.addEventListener("click", () => {
      launch({ puzzleId: puzzle.id });
    });
  }

  draw();
}
