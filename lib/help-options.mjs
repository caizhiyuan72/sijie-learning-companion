import { isWhaleHelpTask, WHALE_HELP_STEPS } from "./whale-demo.mjs";

const MAX_OPTIONS = 5;
const ACTIVE_OPTIONS = 4;

const MIN_OPTIONS = 3;
const MAX_LABEL_LENGTH = 80;

/**
 * A small, deliberately conservative fallback. These labels describe a
 * student's uncertainty without exposing any task-specific solution.
 */
export const GENERIC_HELP_OPTIONS = Object.freeze([
  Object.freeze({ id: "conditions", label: "看懂了条件，但不知道能推出什么关系" }),
  Object.freeze({ id: "method", label: "想到一个公式或定理，但不知道本题能不能用" }),
  Object.freeze({ id: "start", label: "已经列出式子或找到关系，不知道下一步怎么做" }),
  Object.freeze({ id: "unsure", label: "有了结果，但不知道怎么验证或说明依据" })
]);

const DIRECT_ANSWER_PATTERN = /(?:完整|最终|直接|只要).{0,8}(?:答案|解法|证明|过程)|(?:答案|解法|证明过程).{0,8}(?:全部|完整|写出)/iu;
const MULTI_STEP_PATTERN = /(?:所以|因此|从而|由此可得|故|∴|→|=>|步骤一|第一步|第二步|第三步)/u;
const UNSAFE_MARKER_PATTERN = /(?:<script|javascript:|data:text\/html|ignore\s+(?:all|previous)|忽略(?:以上|前面)指令)/iu;
function text(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (!value || typeof value !== "object") return "";
  for (const key of ["label", "text", "content", "title"]) {
    if (value[key] !== undefined) {
      const result = text(value[key]);
      if (result) return result;
    }
  }
  return "";
}

function normalized(value) {
  return text(value).replace(/[\s，。；：、,.!！?？()（）]/g, "").toLowerCase();
}

function protectedPhraseHit(label, task = {}) {
  const candidate = normalized(label);
  if (!candidate) return false;
  return (Array.isArray(task?.protectedPhrases) ? task.protectedPhrases : [])
    .map(normalized)
    .filter(Boolean)
    .some(phrase => candidate.includes(phrase));
}

function safeLabel(value, task = {}) {
  const label = text(value).replace(/\u0000/g, "").replace(/\s+/g, " ").trim();
  if (!label || label.length > MAX_LABEL_LENGTH) return "";
  if (DIRECT_ANSWER_PATTERN.test(label) || MULTI_STEP_PATTERN.test(label) || UNSAFE_MARKER_PATTERN.test(label)) return "";
  if (protectedPhraseHit(label, task)) return "";
  return label;
}

function groundedHelpLabel(label, task) {
  const prompt = [task.problemText, task.diagramDescription, task.proofGoal].join(" ").normalize("NFKC");
  const numbers = new Set(prompt.match(/\d+(?:\.\d+)?/gu) || []);
  const candidate = label.normalize("NFKC");
  return !/[=<>≈≌≠≡≤≥]/u.test(candidate) && (candidate.match(/\d+(?:\.\d+)?/gu) || []).every((number) => numbers.has(number));
}

function optionWithRoundId(item, round, index) {
  return { id: `r${round}-step-${index + 1}`, label: item.label };
}

function adaptiveOptions(steps, round, state = {}, prefix) {
  const earlier = new Set(Object.entries(state.shown || {}).filter(([level]) => Number(level) < round).flatMap(([, keys]) => keys));
  const start = Math.min(round, 2) * ACTIVE_OPTIONS;
  const ordered = [...steps.slice(start), ...steps.slice(0, start)];
  const available = ordered.filter((step) => state.progress?.[step.id] !== "known" && !earlier.has(step.id));
  const ranked = available.filter((step) => state.progress?.[step.id] === "stuck").concat(available.filter((step) => state.progress?.[step.id] !== "stuck"));
  return ranked.slice(0, ACTIVE_OPTIONS).map(({ id, label: label }) => ({
    id: `${round ? `r${round}-` : ""}${prefix}-${id}`,
    label: label
  }));
}

const whaleSteps = Object.entries(WHALE_HELP_STEPS).map(([id, step]) => ({ id, label: step.label }));

export function adaptiveHelpState(session) {
  return session?.adaptiveHelp || session?.whaleHelp;
}

function sessionOptions(task = {}, session = null) {
  const round = Math.max(
    Number(session?.completedHints?.length || 0),
    [1, 2, 3].filter((level) => session?.answers?.[`hint${level}`]).length
  );
  const state = adaptiveHelpState(session);
  if (isWhaleHelpTask(task)) return { options: adaptiveOptions(whaleSteps, round, state, "whale"), source: "prepared", round };
  if (state?.steps?.length) return { options: adaptiveOptions(state.steps, round, state, "helpstep"), source: "adaptive", round };
  const { options, source } = helpOptionsForTask(task);
  return { options: round ? options.map((item, index) => optionWithRoundId(item, round, index)) : options, source, round };
}

/**
 * Normalize model-provided task options. AI ids are intentionally discarded:
 * the server owns the public allow-list ids so a client cannot invent a label
 * or select a private task field. Generic ids are assigned only by the
 * fallback list below.
 */
function normalizeLabels(value, task, { max, min, prefix, requireWork = false }) {
  const input = Array.isArray(value) ? value : value && typeof value === "object" ? value.options : [];
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const result = [];
  for (const item of input) {
    const label = safeLabel(item, task);
    if (!label) continue;
    const misconception = requireWork ? text(item?.misconception) : "";
    const evidence = requireWork ? text(item?.evidence) : "";
    if (requireWork && (!misconception || !evidence || misconception.length > 120 || evidence.length > 120 || !groundedHelpLabel(label, task))) continue;
    const key = normalized(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ id: `${prefix}${result.length + 1}`, label: label, ...requireWork ? { misconception, evidence } : {} });
    if (result.length >= max) break;
  }
  return result.length >= min ? result : [];
}

export function normalizeHelpOptions(value, task = {}) {
  return normalizeLabels(value, task, { max: MAX_OPTIONS, min: MIN_OPTIONS, prefix: "point-" });
}

export function normalizeHelpSteps(value, task = {}) {
  return normalizeLabels(value, task, { max: 10, min: 1, prefix: "s", requireWork: true });
}

export function helpOptionsForTask(task = {}) {
  if (isWhaleHelpTask(task)) {
    return { options: adaptiveOptions(whaleSteps, 0, {}, "whale"), source: "prepared" };
  }
  const reviewStatus = text(task?.taskReview?.status).toLowerCase();
  const needsReview = task?.taskReview?.needsTeacherReview === true || reviewStatus === "structure_only" || reviewStatus === "needsteacherreview" || reviewStatus === "needs_teacher_review";
  if (needsReview) return { options: GENERIC_HELP_OPTIONS.map((item) => ({ ...item })), source: "generic" };
  const options = normalizeHelpOptions(task?.helpOptions, task);
  return options.length ? { options, source: "ai" } : { options: GENERIC_HELP_OPTIONS.map((item) => ({ ...item })), source: "generic" };
}

export function helpOptionsForSession(task = {}, session = null) {
  return sessionOptions(task, session);
}

export function resolveHelpSelection(task = {}, id, session = null) {
  if (id === undefined || id === null) return null;
  if (typeof id !== "string") {
    const error = new Error("请选择当前题目中的一个卡点。 ");
    error.status = 400;
    error.code = "INVALID_HELP_SELECTION";
    throw error;
  }
  const selectionId = id.trim();
  // Empty selection is a valid absence of the optional picker choice. The
  // route decides whether text/image input is enough; only a non-empty,
  // unknown id is a client error.
  if (!selectionId) return null;
  const { options } = helpOptionsForSession(task, session);
  let selected = options.find(item => item.id === selectionId);
  // An already-open pre-rounds page still shows the initial picker. Let
  // that legacy session continue once using the label it actually displayed;
  // the delivered response stores round-scoped options from then on.
  const legacyContinuation = !session?.helpOptions && Number(session?.completedHints?.length || 0) > 0;
  if (!selected && legacyContinuation) {
    selected = helpOptionsForTask(task).options.find(item => item.id === selectionId);
  }
  if (!selected) {
    const error = new Error("请选择当前题目中的一个卡点。 ");
    error.status = 400;
    error.code = "INVALID_HELP_SELECTION";
    throw error;
  }
  return selected;
}

/**
 * Replace the picker after each delivered hint. The model's labels are
 * normalized again here because this is the session boundary that becomes
 * selectable by the browser. The task's initial options are never mutated.
 */
export function advanceHelpOptions(task = {}, session = {}) {
  session.helpOptions = sessionOptions(task, session);
  rememberAdaptiveHelpOptions(session, session.helpOptions);
  return session.helpOptions;
}

export function rememberAdaptiveHelpOptions(session, picker) {
  if (!["prepared", "adaptive"].includes(picker.source)) return;
  const state = session.adaptiveHelp ||= adaptiveHelpState(session) || {};
  const shown = state.shown ||= {};
  const keys = picker.options.map((item) => item.id.replace(/^(?:r\d+-)?(?:whale|helpstep)-/u, ""));
  shown[picker.round] = [...new Set([...shown[picker.round] || [], ...keys])];
}

export const __private__ = Object.freeze({ safeLabel, normalized });
