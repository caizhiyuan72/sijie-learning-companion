import { isHelpCompletionSignal, isResultOnly, redactPersonalInfo, studentQuote } from "./guardrails.mjs";

export const ERROR_REVIEW_CAUSES = Object.freeze([
  { id: "condition", label: "读漏或用错了条件" },
  { id: "concept", label: "把概念或公式用混了" },
  { id: "reasoning", label: "推理漏了一步" },
  { id: "calculation", label: "方法对，算错了" },
  { id: "other", label: "其他原因（自己填写）" },
  { id: "unsure", label: "暂时说不准" },
  { id: "no_error", label: "已有作答中没有发现错误" }
]);

function invalid(message) {
  return Object.assign(new Error(message), { status: 400, code: "INVALID_ERROR_REVIEW", step: "error_review" });
}

function readReviewStep(value) {
  const text = redactPersonalInfo(typeof value === "string" ? value.trim() : "");
  if (text.length > 600) throw invalid("请用 600 字以内记录这一步。");
  return text;
}

export function hasConfirmedCause(review) {
  return ERROR_REVIEW_CAUSES.some(item => item.id === review?.cause && !["unsure", "no_error"].includes(item.id));
}

function comparableStep(text) {
  return text.normalize("NFKC").replace(/\s+/gu, "").replace(/[，。；、,;.!?]+$/gu, "");
}

export function normalizeErrorReview(input = {}) {
  const category = ERROR_REVIEW_CAUSES.find(item => item.id === input.cause);
  if (!category) throw invalid("请选择一个原因，或选择暂时说不准。");
  let causeLabel = category.label;
  if (category.id === "other") {
    const customCause = typeof input.customCause === "string" ? input.customCause.trim() : "";
    if (!customCause) throw invalid("请写出你找到的原因。");
    if (customCause.length > 200) throw invalid("请用 200 字以内说明原因。");
    causeLabel = redactPersonalInfo(customCause);
  }
  const originalStep = readReviewStep(input.originalStep);
  const correction = readReviewStep(input.correction);
  if (hasConfirmedCause({ cause: category.id })) {
    const amended = comparableStep(correction);
    if (!amended) throw invalid("请写出你改了什么、为什么改。");
    if (amended === comparableStep(originalStep)) throw invalid("这一步还和原来一样。请写出你改了什么、为什么改。");
    if (isResultOnly(correction) || isHelpCompletionSignal(correction) || /^(?:已经|我)?(?:改好|改对|改正|修正|知道)(?:了)?$/u.test(amended)) {
      throw invalid("请写出具体改动和理由，可以用一行算式说明。");
    }
  }
  return { cause: category.id, causeLabel, originalStep, correction };
}

export function errorReviewHistory(session) {
  const answers = session?.answers || {};
  const entries = [];
  const append = (stage, records) => {
    for (const record of records.filter(Boolean)) {
      const student = record.student || record;
      const studentText = [...new Set([student.text, student.known, student.goal, student.firstIdea, student.verdict]
        .filter(value => typeof value === "string" && value.trim())
        .map(value => redactPersonalInfo(value.trim()).slice(0, 2400)))];
      const evaluation = record.evaluation;
      const feedback = [evaluation?.feedback, evaluation?.coreIssue].filter(Boolean).join("\n").slice(0, 600);
      const point = student.selectedStuckPoint?.label || student.stuckPoint || record.label;
      entries.push({
        id: "r" + (entries.length + 1),
        stage,
        studentText,
        ...(student.verdict ? { studentVerdict: student.verdict } : {}),
        ...(evaluation?.evidence === "choice" ? { selectedReason: true } : {}),
        ...(student.image?.provided ? { submittedImage: true } : {}),
        ...(evaluation?.imageExcerpt ? { imageExcerpt: evaluation.imageExcerpt } : {}),
        ...(student.imageExcerpts?.length ? { imageExcerpts: student.imageExcerpts } : {}),
        ...(point ? { selectedPoint: point } : {}),
        ...(record.reply?.message ? { aiHint: record.reply.message.slice(0, 600) } : {}),
        ...(evaluation?.decision ? { decision: evaluation.decision } : {}),
        ...(feedback ? { feedback } : {}),
        ...(record.at || evaluation?.at ? { at: record.at || evaluation.at } : {})
      });
    }
  };
  append("先思", [...(answers.initialHistory || []), answers.initial]);
  const help = [
    ...[answers.hint1, answers.hint2, answers.hint3],
    ...(answers.helpWork || []), ...(answers.helpCheck?.attempts || []),
    ...(answers.helpRequests || []), ...(answers.helpSelections || [])
  ].filter(Boolean).sort((left, right) => (left.at || "").localeCompare(right.at || ""));
  append("求助", help);
  // Older sessions may only retain the last draft used to update the picker.
  const latestHelpDraft = session?.adaptiveHelp?.latestResponse;
  if (latestHelpDraft && !entries.some(entry => entry.studentText.some(text => text.includes(latestHelpDraft)))) {
    append("求助", [{ text: latestHelpDraft }]);
  }
  append("求助", [answers.helpExit]);
  const judgment = answers.judgment;
  const judgments = judgment?.attempts?.length ? judgment.attempts : [judgment?.latest || judgment].filter(Boolean);
  append("判别", judgments.map((attempt, index) => index === judgments.length - 1
    ? { ...attempt, evaluation: judgment.evaluation || attempt.evaluation } : attempt));
  return entries;
}

export function normalizeErrorSuggestion(value, history) {
  const category = ERROR_REVIEW_CAUSES.find(item => item.id === value?.cause);
  const entry = history.find(item => item.id === value?.sourceId);
  const evidence = entry && [...entry.studentText, entry.imageExcerpt, ...(entry.imageExcerpts || [])]
    .map(text => studentQuote(text, value?.evidence)).find(quote => quote && quote.length <= 240);
  if (!category || ["unsure", "other"].includes(category.id) || !evidence) {
    return { cause: "unsure", causeLabel: "暂时说不准", evidence: "" };
  }
  return { cause: category.id, causeLabel: category.label, evidence, sourceId: entry.id, sourceLabel: entry.stage };
}
