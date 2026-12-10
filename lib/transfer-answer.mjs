import { isHelpCompletionSignal, isResultOnly, studentQuote } from "./guardrails.mjs";
import { resolveStageChoice } from "./stage-choice.mjs";
import { normalizeStudentAnswer, StageError, STAGES } from "./state-machine.mjs";

function verifiedEvidence(candidate, answer) {
  const source = candidate?.source;
  const quote = source === "text" ? studentQuote(answer.text, candidate?.quote)
    : source === "image" && answer.image && typeof candidate.quote === "string" ? candidate.quote.trim() : "";
  return quote && quote.length <= 400 && !isResultOnly(quote) && !isHelpCompletionSignal(quote) ? { source, quote } : null;
}

function retryEvaluation(evaluation = {}, { clearer = false, missingEvidence = false } = {}) {
  return {
    ...evaluation,
    decision: clearer ? "clearer_input" : "retry",
    feedback: clearer ? "请补充清晰的手写步骤或改用文字作答。"
      : missingEvidence ? "请补写支持你判断的关键算式、条件或理由。"
        : "关键步骤还需要核对。请重新写出你的算式、使用的条件或判断理由。",
    nextPrompt: "",
    matchedIdeas: [],
    coreIssue: ""
  };
}

export async function evaluateTransferAnswer({ task, session, body, model }) {
  const written = task.transferTask?.responseMode === "written";
  if (!written && (task.transferTask?.stepChoice || body.stepOptionId !== undefined)) {
    const selected = resolveStageChoice(task.transferTask?.stepChoice, body.stepOptionId);
    return { input: { answer: selected.text }, evaluation: selected.evaluation };
  }
  if (written && body.stepOptionId !== undefined) {
    throw Object.assign(new StageError("请写出关键算式或理由，或上传你的手写步骤。", "WRITTEN_TRANSFER_REQUIRED"), { status: 400 });
  }
  const input = { text: body.answer || body.text, imageData: body.imageData ?? body.image ?? body.imageUrl };
  const answer = normalizeStudentAnswer(input);
  if (written && !answer.image && (isResultOnly(answer.text) || isHelpCompletionSignal(answer.text))) {
    throw Object.assign(new StageError("请补写支持这个结果的算式、条件或理由。", "TRANSFER_EVIDENCE_REQUIRED"), { status: 422 });
  }
  const { writtenEvidence, ...evaluation } = await model.evaluateAnswer({ task, session, stage: STAGES.TRANSFER, kind: "transfer", answer: input });
  if (!written) return { input, evaluation };
  if (evaluation.decision === "pass") {
    const evidence = verifiedEvidence(writtenEvidence, answer);
    if (evidence) return { input, evaluation: { ...evaluation, writtenEvidence: evidence } };
    return { input, evaluation: retryEvaluation(evaluation, { missingEvidence: true }) };
  }
  return { input, evaluation: retryEvaluation(evaluation, { clearer: evaluation.decision === "clearer_input" }) };
}
