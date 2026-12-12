import { diagnostics } from "./web/features/diagnosis.js";
const state = { token: "", knowledge: [], selectedKnowledgeId: "" };
const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>'"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char],
  );
}

function text(value, fallback = "") {
  if (Array.isArray(value))
    return (
      value
        .map((item) => text(item))
        .filter(Boolean)
        .join("；") || fallback
    );
  if (value && typeof value === "object")
    return text(value.text || value.message || value.content || value.label, fallback);
  const result = String(value ?? "").trim();
  return result || fallback;
}

function dateLabel(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "时间未记录"
    : d.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
}
function setStatus(message, kind = "") {
  const status = $("#teacherMessage");
  status.textContent = message;
  status.className = `teacher-status${kind ? ` is-${kind}` : ""}`;
  const topStatus = $("#teacherApiStatus");
  topStatus.className = `status-pill${kind === "error" ? " is-offline" : kind === "success" ? " is-live" : ""}`;
  topStatus.querySelector("span:last-child").textContent = message;
}

let dashboard;
function loadDashboard() {
  dashboard?.dispose();
  setStatus("正在核对作答记录…");
  $("#clearTeacherSession").hidden = false;
  $("#refreshSessions").hidden = false;
  dashboard = diagnostics($("#diagnosis"), state.token, (message, error) => {
    setStatus(error ? message : "点击卡点查看原题、学生的选择和修正过程。", error ? "error" : "success");
    if (!error) $("#teacherApiStatus span:last-child").textContent = message;
  });
}
function clearTeacherSession() {
  dashboard?.dispose();
  dashboard = null;
  state.token = "";
  state.knowledge = [];
  state.selectedKnowledgeId = "";
  $("#teacherToken").value = "";
  $("#refreshSessions").hidden = true;
  $("#clearTeacherSession").hidden = true;
  $("#knowledgeForm").reset();
  $("#knowledgeForm").hidden = true;
  knowledgeStatus("读取教师口令后可维护知识卡。");
  renderKnowledgeList();
  setStatus("已清除口令。");
}
function knowledgeStatus(message, kind = "") {
  const node = $("#knowledgeMessage");
  if (!node) return;
  node.textContent = message;
  node.className = `teacher-status${kind ? ` is-${kind}` : ""}`;
}

function bindTeacherTokenToggle() {
  const input = $("#teacherToken");
  const toggle = $("#teacherTokenToggle");
  if (!input || !toggle) return;
  toggle.addEventListener("click", () => {
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    toggle.textContent = visible ? "隐藏" : "显示";
    toggle.setAttribute("aria-pressed", String(visible));
    toggle.setAttribute("aria-label", visible ? "隐藏教师口令" : "显示教师口令");
    input.focus({ preventScroll: true });
  });
}

async function knowledgeRequest(path, options = {}) {
  const headers = { "X-Teacher-Token": state.token, ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { ...options, credentials: "same-origin", headers });
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  if (!response.ok) throw new Error(text(payload.error || payload.message, `请求失败（${response.status}）`));
  return payload;
}

function knowledgeItemLabel(item) {
  const status = text(item.status || item.teacherStatus, "draft");
  const statusLabel = { published: "已发布", draft: "草稿", disabled: "已停用" }[status] || status;
  return `${text(item.title || item.name, "未命名知识卡")} · ${statusLabel}`;
}

function knowledgeSourceLabel(value) {
  return text(value).replace(/(?:[\s，,。；;]+|^)(?:待|需)(?:教师)?(?:复核|审核)[。\s]*$/u, "");
}

function renderKnowledgeList() {
  const list = $("#knowledgeList");
  if (!list) return;
  if (!state.knowledge.length) {
    list.innerHTML = `<p class="teacher-empty">知识库暂无条目，或尚未读取。</p>`;
    return;
  }
  list.innerHTML = state.knowledge
    .map((item) => {
      const selected = text(item.id) === state.selectedKnowledgeId;
      const source = text(item.source, "来源未填写");
      return `<button type="button" class="teacher-knowledge-item${selected ? " is-selected" : ""}" data-knowledge-id="${escapeHtml(item.id)}"><strong>${escapeHtml(knowledgeItemLabel(item))}</strong><small>${escapeHtml(source)}${item.version ? ` · v${escapeHtml(item.version)}` : ""}</small></button>`;
    })
    .join("");
  list.querySelectorAll("[data-knowledge-id]").forEach((node) =>
    node.addEventListener("click", () => {
      state.selectedKnowledgeId = node.dataset.knowledgeId || "";
      const item = state.knowledge.find((value) => value.id === state.selectedKnowledgeId);
      fillKnowledgeForm(item || {});
      renderKnowledgeList();
    }),
  );
}

function fillKnowledgeForm(item = {}) {
  const form = $("#knowledgeForm");
  if (!form) return;
  form.hidden = false;
  if ($("#knowledgeHistory")) $("#knowledgeHistory").innerHTML = "";
  const strategies = Array.isArray(item.strategies) ? item.strategies : [];
  const strategyText = (stage) => strategies.find((strategy) => strategy?.stage === stage)?.instruction || "";
  const values = {
    id: item.id || "",
    expectedVersion: item.version || 0,
    title: item.title || item.name || "",
    kind: item.kind || "math",
    gradeRange: Array.isArray(item.gradeRange) ? item.gradeRange.join(", ") : "",
    aliases: Array.isArray(item.aliases) ? item.aliases.join(", ") : "",
    sourceUrl:
      (item.references || []).find((reference) => reference.url && !reference.url.includes("moe.gov.cn"))
        ?.url ||
      item.references?.[0]?.url ||
      "",
    keywords: Array.isArray(item.keywords || item.topicAliases)
      ? (item.keywords || item.topicAliases).join(", ")
      : item.keywords || "",
    principle: item.principle || "",
    requiredConditions: Array.isArray(item.applicableWhen || item.requiredConditions)
      ? (item.applicableWhen || item.requiredConditions).join("\n")
      : item.applicableWhen || item.requiredConditions || "",
    avoidWhen: Array.isArray(item.avoidWhen) ? item.avoidWhen.join("\n") : item.avoidWhen || "",
    question: item.question || "",
    source: knowledgeSourceLabel(item.source) || "教师整理",
    strategyHelp: strategyText("help"),
    strategyHint1: strategyText("hint_level_1"),
    strategyHint2: strategyText("hint_level_2"),
    strategyHint3: strategyText("hint_level_3"),
    strategyJudgment: strategyText("judgment"),
    strategyTransfer: strategyText("transfer"),
    strategyReflection: strategyText("reflection"),
  };
  Object.entries(values).forEach(([key, value]) => {
    if (form.elements[key]) form.elements[key].value = value;
  });
  $("#publishKnowledge").disabled = !item.id || item.status !== "draft";
  $("#disableKnowledge").disabled = !item.id || item.status === "disabled";
}

function knowledgeFormPayload() {
  const form = $("#knowledgeForm");
  const values = Object.fromEntries(new FormData(form));
  const strategyStages = [
    ["help", values.strategyHelp],
    ["hint_level_1", values.strategyHint1],
    ["hint_level_2", values.strategyHint2],
    ["hint_level_3", values.strategyHint3],
    ["judgment", values.strategyJudgment],
    ["transfer", values.strategyTransfer],
    ["reflection", values.strategyReflection],
  ];
  const strategies = strategyStages
    .filter(([, instruction]) => String(instruction || "").trim())
    .map(([stage, instruction]) => ({
      stage,
      action:
        stage === "judgment"
          ? "verify"
          : stage === "transfer"
            ? "transfer"
            : stage === "reflection"
              ? "reflect"
              : "question",
      instruction: String(instruction).trim(),
    }));
  const current = state.knowledge.find((item) => item.id === values.id);
  const currentUrl =
    (current?.references || []).find((reference) => reference.url && !reference.url.includes("moe.gov.cn"))
      ?.url ||
    current?.references?.[0]?.url ||
    "";
  const sourceUrl = String(values.sourceUrl || "").trim();
  const references =
    sourceUrl === currentUrl
      ? current?.references || []
      : sourceUrl
        ? [
            {
              id: `source-${values.id || "teacher"}`,
              version: 1,
              title: String(values.source || "教师提供来源").trim(),
              url: sourceUrl,
              publisher: "教师提供，按所列链接核对",
            },
          ]
        : [];
  const principle =
    String(values.principle || "").trim() ||
    strategies[0]?.instruction ||
    "按当前学习阶段推进一个认知动作，不直接提供完整解答。";
  return {
    ...(values.id ? { id: values.id } : {}),
    expectedVersion: Number(values.expectedVersion || 0),
    title: String(values.title || "").trim(),
    kind: values.kind === "strategy" ? "strategy" : "math",
    gradeRange: String(values.gradeRange || "")
      .split(/[,，;；\n]/u)
      .map((value) => value.trim())
      .filter(Boolean),
    aliases: String(values.aliases || "")
      .split(/[,，;；\n]/u)
      .map((value) => value.trim())
      .filter(Boolean),
    references,
    ...(current?.reviewStatus ? { reviewStatus: current.reviewStatus } : {}),
    keywords: String(values.keywords || "")
      .split(/[,，]/u)
      .map((value) => value.trim())
      .filter(Boolean),
    principle,
    applicableWhen: String(values.requiredConditions || "")
      .split(/\r?\n/u)
      .map((value) => value.trim())
      .filter(Boolean),
    avoidWhen: String(values.avoidWhen || "")
      .split(/\r?\n/u)
      .map((value) => value.trim())
      .filter(Boolean),
    question: String(values.question || "").trim() || "请先说明这条关系在当前题目中的适用条件。",
    strategies,
    source: String(values.source || "教师整理").trim(),
  };
}

async function loadKnowledge() {
  state.token = String($("#teacherToken")?.value || state.token || "").trim();
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (!state.token && !localHost) return knowledgeStatus("请先填写教师口令。", "error");
  const button = $("#loadKnowledge");
  if (button) button.disabled = true;
  knowledgeStatus("正在读取知识库…");
  try {
    const payload = await knowledgeRequest("/api/teacher/knowledge");
    state.knowledge = Array.isArray(payload.items || payload.knowledge)
      ? payload.items || payload.knowledge
      : [];
    renderKnowledgeList();
    knowledgeStatus(`已读取${state.knowledge.length}条知识库记录。`, "success");
  } catch (error) {
    knowledgeStatus(error.message || "知识库读取失败。", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

async function saveKnowledgeDraft(event) {
  event.preventDefault();
  const payload = knowledgeFormPayload();
  if (!payload.title || !payload.principle) return knowledgeStatus("标题和原理不能为空。", "error");
  const form = $("#knowledgeForm");
  form.querySelector("button[type=submit]").disabled = true;
  try {
    const result = await knowledgeRequest("/api/teacher/knowledge/draft", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const saved = result.item || result.knowledge || result;
    state.knowledge = [...state.knowledge.filter((item) => item.id !== saved.id), saved];
    state.selectedKnowledgeId = saved.id || "";
    fillKnowledgeForm(saved);
    renderKnowledgeList();
    knowledgeStatus("草稿已保存，发布前不会提供给AI。", "success");
  } catch (error) {
    knowledgeStatus(error.message || "草稿保存失败。", "error");
  } finally {
    form.querySelector("button[type=submit]").disabled = false;
  }
}

async function publishKnowledge() {
  const id = String($("#knowledgeId")?.value || state.selectedKnowledgeId || "");
  if (!id) return knowledgeStatus("请先选择一条知识卡。", "error");
  try {
    const result = await knowledgeRequest(`/api/teacher/knowledge/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: Number($("#knowledgeVersion")?.value || 0) }),
    });
    const saved = result.item || result.knowledge || result;
    state.knowledge = [...state.knowledge.filter((item) => item.id !== id), saved];
    fillKnowledgeForm(saved);
    renderKnowledgeList();
    knowledgeStatus("知识卡已发布，新的求助会使用当前版本。", "success");
  } catch (error) {
    knowledgeStatus(error.message || "发布失败。", "error");
  }
}

async function disableKnowledge() {
  const id = String($("#knowledgeId")?.value || state.selectedKnowledgeId || "");
  if (!id) return knowledgeStatus("请先选择一条知识卡。", "error");
  try {
    const result = await knowledgeRequest(`/api/teacher/knowledge/${encodeURIComponent(id)}/disable`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: Number($("#knowledgeVersion")?.value || 0) }),
    });
    const saved = result.item || result.knowledge || result;
    state.knowledge = [...state.knowledge.filter((item) => item.id !== id), saved];
    fillKnowledgeForm(saved);
    renderKnowledgeList();
    knowledgeStatus("知识卡已停用，不会再被检索。", "success");
  } catch (error) {
    knowledgeStatus(error.message || "停用失败。", "error");
  }
}

async function loadKnowledgeHistory() {
  const id = String($("#knowledgeId")?.value || "");
  if (!id) return knowledgeStatus("请先选择已保存的条目。", "error");
  try {
    const payload = await knowledgeRequest("/api/teacher/knowledge?history=true");
    const items = (payload.items || [])
      .filter((item) => item.id === id)
      .sort((a, b) => Number(b.version) - Number(a.version));
    $("#knowledgeHistory").innerHTML =
      `<h4>版本历史（只读）</h4>${items.map((item) => `<details class="teacher-evidence"><summary>v${escapeHtml(item.version)} · ${escapeHtml(knowledgeItemLabel(item))}</summary><p>${escapeHtml(item.principle)}</p><small>${escapeHtml(knowledgeSourceLabel(item.source) || "来源未填写")} · ${escapeHtml(dateLabel(item.updatedAt || item.createdAt))}</small></details>`).join("")}`;
  } catch (error) {
    knowledgeStatus(error.message || "版本历史读取失败。", "error");
  }
}

function bindKnowledge() {
  $("#loadKnowledge")?.addEventListener("click", loadKnowledge);
  $("#knowledgeHistoryButton")?.addEventListener("click", loadKnowledgeHistory);
  $("#newKnowledge")?.addEventListener("click", () => {
    state.selectedKnowledgeId = "";
    fillKnowledgeForm({});
    renderKnowledgeList();
    $("#knowledgeTitleInput")?.focus();
  });
  $("#knowledgeForm")?.addEventListener("submit", saveKnowledgeDraft);
  $("#knowledgeForm")?.addEventListener("input", () => {
    $("#publishKnowledge").disabled = true;
    knowledgeStatus("内容有未保存的修改，请先保存草稿，再发布。");
  });
  $("#publishKnowledge")?.addEventListener("click", publishKnowledge);
  $("#disableKnowledge")?.addEventListener("click", disableKnowledge);
}

function init() {
  bindTeacherTokenToggle();
  bindKnowledge();
  $("#teacherAuthForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    state.token = String($("#teacherToken")?.value || "").trim();
    loadDashboard();
  });
  $("#refreshSessions")?.addEventListener("click", () => loadDashboard());
  $("#clearTeacherSession")?.addEventListener("click", clearTeacherSession);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
}
