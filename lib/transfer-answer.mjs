import { resolveStageChoice } from "./stage-choice.mjs";
import { normalizeStudentAnswer, StageError, STAGES } from "./state-machine.mjs";

export async function evaluateTransferAnswer({ task, session, body, model }) {
  const written = task.transferTask?.responseMode === "written";
  if (!written && (task.transferTask?.stepChoice || body.stepOptionId !== undefined)) {
    const selected = resolveStageChoice(task.transferTask?.stepChoice, body.stepOptionId);
    return { input: { answer: selected.text }, evaluation: selected.evaluation };
  }
  if (written && body.stepOptionId !== undefined) {
    throw Object.assign(new StageError("请写出关键算式或理由，或上传你的手写步骤。", "WRITTEN_TRANSFER_REQUIRED"), { status: 400 });
  }
  normalizeStudentAnswer(body);
  const evaluation = await model.evaluateAnswer({ task, session, stage: STAGES.TRANSFER, kind: "transfer", answer: body });
  if (!written || evaluation.decision === "pass") return { input: body, evaluation };
  const clearer = evaluation.decision === "clearer_input";
  return {
    input: body,
    evaluation: {
      ...evaluation,
      decision: clearer ? "clearer_input" : "retry",
      feedback: clearer ? "请补充清晰的手写步骤或改用文字作答。" : "关键步骤还需要核对。请重新写出你的算式、使用的条件或判断理由。",
      nextPrompt: "",
      matchedIdeas: [],
      coreIssue: ""
    }
  };
}
