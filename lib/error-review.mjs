import { redactPersonalInfo } from "./guardrails.mjs";

export const ERROR_REVIEW_CAUSES = Object.freeze([
  { id: "condition", label: "读漏或用错了条件" },
  { id: "concept", label: "把概念或公式用混了" },
  { id: "reasoning", label: "推理漏了一步" },
  { id: "calculation", label: "方法对，算错了" },
  { id: "unsure", label: "暂时说不准" },
  { id: "no_error", label: "这一步没有发现错误" }
]);

function invalid(message) {
  return Object.assign(new Error(message), { status: 400, code: "INVALID_ERROR_REVIEW" });
}

export function readReviewStep(value) {
  const text = redactPersonalInfo(typeof value === "string" ? value.trim() : "");
  if (text.length > 600) throw invalid("请用 600 字以内记录这一步。");
  return text;
}

export function hasConfirmedCause(review) {
  return ERROR_REVIEW_CAUSES.some(item => item.id === review?.cause && !["unsure", "no_error"].includes(item.id));
}

export function normalizeErrorReview(input = {}) {
  const category = ERROR_REVIEW_CAUSES.find(item => item.id === input.cause);
  if (!category) throw invalid("请选择一个错因，或选择暂时说不准。");
  const originalStep = readReviewStep(input.originalStep);
  const correction = readReviewStep(input.correction);
  if (hasConfirmedCause({ cause: category.id }) && (!originalStep || !correction)) {
    throw invalid("请写出原来的一步和改正后的一步，方便生成针对练习。");
  }
  return { cause: category.id, causeLabel: category.label, originalStep, correction };
}

export function normalizeErrorSuggestion(value, originalStep) {
  const category = ERROR_REVIEW_CAUSES.find(item => item.id === value?.cause);
  const evidence = typeof value?.evidence === "string" ? value.evidence.trim() : "";
  if (!category || category.id === "unsure" || !evidence || !originalStep.includes(evidence)) {
    return { cause: "unsure", causeLabel: "暂时说不准", evidence: "" };
  }
  return { cause: category.id, causeLabel: category.label, evidence };
}
