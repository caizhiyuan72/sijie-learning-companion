import { arithmeticIndexError, verifiedHighSchoolEvidence } from "./high-school-math.mjs";
import { isWhaleHelpTask, WHALE_HELP_STEPS } from "./whale-demo.mjs";
import { adaptiveHelpState, advanceHelpOptions, helpOptionsForSession, rememberAdaptiveHelpOptions, resolveHelpSelection } from "./help-options.mjs";
import { classifyStudentInput, isHelpCompletionSignal, isResultOnly } from "./guardrails.mjs";
import { checkPercentageStep } from "./percentage-steps.mjs";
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
  const input = { task, text: body.text || "", imageData: body.imageData, includeImageExcerpts: Boolean(body.imageData) };
  const hasWork = Boolean(input.text || input.imageData);
  if (isWhaleHelpTask(task)) {
    if (hasWork && typeof model.assessWhaleHelp === "function") {
      const assessment = await model.assessWhaleHelp(input);
      return { progress: assessment.progress || assessment, imageExcerpts: assessment.imageExcerpts };
    }
    return null;
  }
  if (typeof model.generateHelpSteps !== "function" || typeof model.assessHelpSteps !== "function") return null;
  const existingSteps = adaptiveHelpState(session)?.steps;
  const steps = existingSteps?.length ? existingSteps : await model.generateHelpSteps(input);
  const extend = steps.length < 18;
  const assessment = hasWork ? await model.assessHelpSteps({ ...input, steps, extend }) : {};
  return { steps: assessment.steps || steps, progress: assessment.progress || assessment, imageExcerpts: assessment.imageExcerpts };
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
  recordHelpWork(session, normalizeStudentAnswer(body), assessment);
  return { decision: "retry", feedback };
}

function recordHelpWork(session, student, assessment) {
  (session.answers.helpWork ||= []).push({
    student: { ...student, imageExcerpts: assessment?.imageExcerpts },
    at: new Date().toISOString()
  });
}

function selectedStepId(selection) {
  return selection?.id.match(/^(?:r\d+-)?(?:whale|helpstep)-(.+)$/u)?.[1];
}

function focusedStuckStep(task, assessment, selection, previousId) {
  const ids = Object.keys(assessment?.progress || {}).filter(id => assessment.progress[id] === "stuck");
  const preferred = selection ? selectedStepId(selection) : previousId;
  const id = preferred && ids.includes(preferred) ? preferred : !selection && ids.length === 1 ? ids[0] : null;
  if (!id) return null;
  const step = isWhaleHelpTask(task) ? WHALE_HELP_STEPS[id] : assessment.steps?.find(item => item.id === id);
  return step?.label ? { id, label: step.label } : null;
}

function sameDraft(left, right) {
  const normalize = value => (value || "").normalize("NFKC").replace(/[\s，。！？；、]+/gu, "");
  return normalize(left) === normalize(right);
}

export async function requestPointHint({ task, session, body, model, evaluation: checkedAnswer = null }) {
  assertStage(session, [STAGES.HINT_1, STAGES.HINT_2, STAGES.HINT_3]);
  const selection = resolveHelpSelection(task, body.selectedStuckPointId, session);
  const student = normalizeStudentAnswer(body, { allowEmpty: Boolean(selection) });
  const evaluation = checkedAnswer || {
    decision: "retry",
    feedback: "先围绕这个卡点想一小步。",
    matchedIdeas: [],
    coreIssue: selection?.label || "学生主动请求提示",
    nextPrompt: "",
    confidence: null
  };
  const hint = availableHint(task, session);
  if (!hint) {
    if (!checkedAnswer && (student.text || student.image)) {
      const assessment = student.image ? await readHelpProgress({ task, session, body, model }).catch(() => null) : null;
      recordHelpWork(session, student, assessment);
    }
    if (checkedAnswer) Object.assign(evaluation, { decision: "retry", nextPrompt: "三级提示已用完。请说明具体卡点并提交给老师，或解释一个关键关系来检查理解。" });
    else evaluation.feedback = "三级提示已用完，可以检查理解或把卡点提交给老师。";
    return { evaluation, reply: null, hintLevel: null };
  }
  const flags = classifyStudentInput(student.text || "", { task });
  // Progress from a fresh text draft is anchored to quotes by the model client.
  // A picker selection, a self-assessment, or an image alone still gets a hint.
  const hasDraft = Boolean(student.text && !student.image && !flags.directAnswerRequest && !flags.offTopic
    && !isHelpCompletionSignal(student.text) && !isResultOnly(student.text));
  const assessmentPromise = student.text || student.image ? readHelpProgress({ task, session, body, model }).catch(() => null) : Promise.resolve(null);
  const adaptive = adaptiveHelpState(session);
  const initial = session.answers.initial;
  // The first picker hint can already target an assessed written draft from 先思.
  const fromInitial = hint.level === 1 && selection && !student.text && !student.image && initial?.text && !initial.image
    && !isResultOnly(initial.text) && sameDraft(adaptive?.latestResponse, initial.text);
  const previous = session.answers[`hint${hint.level - 1}`];
  const previousId = previous?.stuckStepId;
  const previousText = previous?.student?.text || (previousId ? initial?.text : "");
  const mayEscalate = hasDraft && previousText && previous?.reply && !previous.reply.blocked
    && !sameDraft(student.text, previousText) && (!selection || previousId && selectedStepId(selection) === previousId);
  const previousCheck = mayEscalate ? checkPercentageStep(task, previousText) : null;
  const currentCheck = previousCheck ? checkPercentageStep(task, student.text) : null;
  const previousIndexError = mayEscalate ? arithmeticIndexError(task, previousText) : null;
  const currentIndexError = previousIndexError ? arithmeticIndexError(task, student.text) : null;
  const mathEvidence = hasDraft ? verifiedHighSchoolEvidence(task, student.text) : null;
  const hasCheckedDrafts = Boolean(previousCheck && currentCheck || previousIndexError && currentIndexError || mathEvidence);
  const compareDrafts = mayEscalate && !hasCheckedDrafts && typeof model.compareHelpDrafts === "function"
    ? () => model.compareHelpDrafts({ task, previousText, text: student.text }).catch(() => null)
    : null;
  const comparison = compareDrafts && !previousId ? compareDrafts() : null;
  const currentAssessment = mayEscalate ? await assessmentPromise : null;
  const currentStep = mayEscalate ? focusedStuckStep(task, currentAssessment, selection, previousId) : null;
  const progressed = previousId && [adaptive?.progress?.[previousId], currentAssessment?.progress?.[previousId]].includes("known");
  let repeatedStep = null;
  if (previousIndexError && currentIndexError) {
    repeatedStep = currentIndexError;
  } else if (previousCheck && currentCheck) {
    if (currentCheck.cause !== "no_error" && currentCheck.cause === previousCheck.cause && currentCheck.step === previousCheck.step) {
      const label = currentCheck.step === "percentage_base" ? "确定第二次变化的基数" : "核对第二次变化的乘法";
      repeatedStep = { step: currentCheck.step, label };
    }
  } else if (!mathEvidence && !progressed && currentStep?.id && currentStep.id === previousId) {
    repeatedStep = currentStep;
  }
  // An assessment can omit a step or leave several possible steps. Compare
  // drafts with quoted evidence when the state is inconclusive, especially
  // when a new mastery tag disagrees with the drafts after direct feedback.
  const reconcile = previous?.reply?.approach === "error_feedback" && progressed;
  if (!repeatedStep && compareDrafts && (reconcile || !progressed && (!previousId || !currentStep?.id))) {
    repeatedStep = await (comparison || compareDrafts());
  }
  const approach = repeatedStep
    ? previous.reply?.approach === "error_feedback" ? "worked_example" : "error_feedback"
    : null;
  const [reply, assessment] = await Promise.all([
    model.generateHint({ task, session, studentText: student.text || "", studentImageData: body.imageData, selectedStuckPoint: selection, hint, approach, stuckStep: repeatedStep }),
    assessmentPromise
  ]);
  const observedStep = hasDraft ? currentStep || focusedStuckStep(task, assessment, selection)
    : fromInitial ? focusedStuckStep(task, adaptive, selection) : null;
  const publicReply = {
    action: reply.action,
    message: reply.message,
    blocked: Boolean(reply.blocked),
    ...(approach && reply.action === "hint" && !reply.blocked ? { approach } : {})
  };
  const currentPicker = helpOptionsForSession(task, session);
  rememberAdaptiveHelpOptions(session, currentPicker);
  unlockHint(session, hint);
  if (hint.level === 3 && checkedAnswer) Object.assign(evaluation, { decision: "retry", feedback: "三级提示已给出，请解释一个关键关系来检查理解。", nextPrompt: "如果仍然卡住，请说明具体问题并提交给老师。" });
  else if (hint.level === 3) evaluation.nextPrompt = "三级提示已给出；可以检查理解，或提交给老师。";
  recordHintEvaluation(session, hint.level, evaluation);
  recordHelpSelection(session, selection, hint.level);
  session.answers[`hint${hint.level}`] = {
    ...session.answers[`hint${hint.level}`],
    at: new Date().toISOString(),
    student: { ...student, imageExcerpts: assessment?.imageExcerpts, ...selection ? { selectedStuckPoint: selection } : {} },
    ...(observedStep ? { stuckStepId: observedStep.id } : {}),
    reply: publicReply
  };
  applyHelpProgress({ task, session, assessment, text: student.text });
  advanceHelpOptions(task, session);
  session.riskCounts ||= {};
  for (const [flag, key] of [[flags.directAnswerRequest, "directAnswerRequests"], [flags.irrelevant, "irrelevantInputs"], [reply.blocked, "blockedLeaks"]]) {
    if (flag) session.riskCounts[key] = Number(session.riskCounts[key] || 0) + 1;
  }
  return { evaluation, reply, publicReply, hintLevel: hint.level };
}
