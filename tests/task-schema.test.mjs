import test from "node:test";
import assert from "node:assert/strict";
import { normalizeProblemAnalysis } from "../lib/task-schema.mjs";
test("识别结果会区分普通数学题与非数学题，并标记非数学题或低置信度为需要澄清", () => {
  const generalMath = normalizeProblemAnalysis({
    grade: "八年级",
    subject: "初中数学",
    problemType: "equation",
    problemText: "解方程2x+1=5",
    proofGoal: "求方程的解",
    isMathProblem: true,
    isGeometryProof: false,
    confidence: 0.9
  });
  assert.equal(generalMath.isMathProblem, true);
  assert.equal(generalMath.isGeometryProof, false);
  assert.equal(generalMath.needsClarification, false);
  assert.equal(generalMath.subject, "初中数学");

  const notMath = normalizeProblemAnalysis({
    grade: "八年级",
    problemText: "请写一首诗",
    isMathProblem: false,
    isGeometryProof: false,
    confidence: 0.9
  });
  assert.equal(notMath.isMathProblem, false);
  assert.equal(notMath.needsClarification, true);
  assert.match(notMath.clarification, /不是.*数学题/);

  const fuzzy = normalizeProblemAnalysis({
    problemText: "题目文字看不清",
    diagramDescription: "模糊图形",
    confidence: 0.2,
    isGeometryProof: true
  });
  assert.equal(fuzzy.needsClarification, true);
  assert.equal(fuzzy.confidence, 0.2);
});

test("识别稿允许学生确认时修改文字和证明目标", () => {
  const draft = normalizeProblemAnalysis({problemText:"原题",proofGoal:"求证",isGeometryProof:true,diagramDescription:"原图"});
  const edited = normalizeProblemAnalysis({
    problemText: "补充后的几何题文字",
    proofGoal: "证明新的角关系",
    diagramDescription: "补充后的图形关系",
    isGeometryProof: true
  }, draft);
  assert.equal(edited.problemText, "补充后的几何题文字");
  assert.equal(edited.proofGoal, "证明新的角关系");
  assert.equal(edited.diagramDescription, "补充后的图形关系");
  assert.equal(edited.id, draft.id);
});

test("识题漏填目标时只能转录题面明确要求，不能高置信度误报完成", () => {
  const explicit = normalizeProblemAnalysis({ isMathProblem: true, isGeometryProof: false, problemText: "Solve for x: 3x + 5 = 20", confidence: 0.99, proofGoal: "", needsClarification: false });
  assert.equal(explicit.proofGoal, "求x的值");
  assert.equal(explicit.needsClarification, false);
  const missing = normalizeProblemAnalysis({ isMathProblem: true, isGeometryProof: false, problemText: "3x+5=20", confidence: 0.99, proofGoal: "", needsClarification: false });
  assert.equal(missing.proofGoal, "");
  assert.equal(missing.needsClarification, true);
  assert.match(missing.clarification, /目标/);
});
