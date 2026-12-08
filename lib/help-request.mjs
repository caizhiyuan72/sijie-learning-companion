import { isWhaleHelpTask } from "./whale-demo.mjs";
import { adaptiveHelpState, advanceHelpOptions, helpOptionsForSession, rememberAdaptiveHelpOptions, resolveHelpSelection } from "./help-options.mjs";
import { classifyStudentInput } from "./guardrails.mjs";
import {
  STAGES, assertStage, availableHint, normalizeStudentAnswer,
  recordHintEvaluation, unlockHint
} from "./state-machine.mjs";

// Reject overlapping requests rather than queueing another paid hint. The
// HTTP handlers reload the session inside this lock and hold it through save.
// This protects one Node process / Worker isolate, not a distributed lock.
const activeRequests = new Set();

export async function withHelpRequest(sessionId, operation) {
  if (activeRequests.has(sessionId)) {
    throw Object.assign(new Error("上一次求助仍在处理中，请稍候再试。"), {
      status: 409, code: "HELP_REQUEST_BUSY", retryable: true
    });
  }
  activeRequests.add(sessionId);
  try { return await operation(); }
  finally { activeRequests.delete(sessionId); }
}

export function recordHelpSelection(session, selection, hintLevel = null) {
  if (!selection) return;
  session.answers.helpSelections ||= [];
  session.answers.helpSelections.push({
    id: selection.id, label: selection.label,
    at: new Date().toISOString(),
    ...(hintLevel ? { hintLevel } : {})
  });
}

export async function readHelpProgress({ task, session, body, model }) {
  const input = { task, text: body.text || "", imageData: body.imageData };
  const hasWork = Boolean(input.text || input.imageData);
  if (isWhaleHelpTask(task)) {
    if (hasWork && typeof model.assessWhaleHelp === "function") return { progress: await model.assessWhaleHelp(input) };
    return null;
  }
  if (typeof model.generateHelpSteps !== "function" || typeof model.assessHelpSteps !== "function") return null;
  const existingSteps = adaptiveHelpState(session)?.steps;
  const steps = existingSteps?.length ? existingSteps : await model.generateHelpSteps(input);
  const extend = steps.length < 18;
  const assessment = hasWork ? await model.assessHelpSteps({ ...input, steps, extend }) : {};
  return { steps: assessment.steps || steps, progress: assessment.progress || assessment };
}

export function applyHelpProgress({ task, session, assessment, text = "" }) {
  if (assessment) {
    const state = session.adaptiveHelp ||= adaptiveHelpState(session) || {};
    if (assessment.steps?.length) state.steps = assessment.steps;
    state.progress = { ...state.progress, ...assessment.progress };
    if (text) state.latestResponse = text.slice(0, 1800);
  }
  rememberAdaptiveHelpOptions(session, helpOptionsForSession(task, session));
}

export async function refreshHelpProgress({ task, session, body, model }) {
  if (!body.text && !body.imageData) throw Object.assign(new Error("请先写出或上传你目前的想法。"), { status: 400, code: "HELP_PROGRESS_INPUT_REQUIRED" });
  const assessment = await readHelpProgress({ task, session, body, model });
  if (!assessment) throw Object.assign(new Error("暂时无法按作答更新，请稍后重试。"), { status: 503, code: "HELP_PROGRESS_UNAVAILABLE", retryable: true });
  applyHelpProgress({ task, session, assessment, text: body.text });
  const feedback = Object.keys(assessment.progress).length ? "已按这次作答更新卡点。" : "可以写一条你用到的式子，或说说在哪一步犹豫。";
  return { decision: "retry", feedback };
}

export async function requestPointHint({ task, session, body, model }) {
  assertStage(session, [STAGES.HINT_1, STAGES.HINT_2, STAGES.HINT_3]);
  const selection = resolveHelpSelection(task, body.selectedStuckPointId, session);
  const student = normalizeStudentAnswer(body, { allowEmpty: Boolean(selection) });
  const evaluation = {
    decision: "retry",
    feedback: "先围绕这个卡点想一小步。",
    matchedIdeas: [],
    coreIssue: selection?.label || "学生主动请求提示",
    nextPrompt: "",
    confidence: null
  };
  const hint = availableHint(task, session);
  if (!hint) {
    evaluation.feedback = "三级提示已用完，可以检查理解或把卡点提交给老师。";
    return { evaluation, reply: null, hintLevel: null };
  }
  const [reply, assessment] = await Promise.all([
    model.generateHint({ task, session, studentText: student.text || "", studentImageData: body.imageData, selectedStuckPoint: selection, hint }),
    body.text || body.imageData ? readHelpProgress({ task, session, body, model }).catch(() => null) : null
  ]);
  const currentPicker = helpOptionsForSession(task, session);
  rememberAdaptiveHelpOptions(session, currentPicker);
  unlockHint(session, hint);
  if (hint.level === 3) evaluation.nextPrompt = "三级提示已给出；可以检查理解，或提交给老师。";
  recordHintEvaluation(session, hint.level, evaluation);
  recordHelpSelection(session, selection, hint.level);
  session.answers[`hint${hint.level}`] = {
    ...session.answers[`hint${hint.level}`],
    at: new Date().toISOString(),
    student: { ...student, ...selection ? { selectedStuckPoint: selection } : {} },
    reply: { action: reply.action, message: reply.message, blocked: Boolean(reply.blocked) }
  };
  applyHelpProgress({ task, session, assessment, text: student.text });
  advanceHelpOptions(task, session);
  const flags = classifyStudentInput(student.text || "", { task });
  session.riskCounts ||= {};
  for (const [flag, key] of [[flags.directAnswerRequest, "directAnswerRequests"], [flags.irrelevant, "irrelevantInputs"], [reply.blocked, "blockedLeaks"]]) {
    if (flag) session.riskCounts[key] = Number(session.riskCounts[key] || 0) + 1;
  }
  return { evaluation, reply, hintLevel: hint.level };
}
