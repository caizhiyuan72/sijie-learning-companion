import test from "node:test";
import assert from "node:assert/strict";
import { classifyStudentInput, detectLeak, redactPersonalInfo } from "../lib/guardrails.mjs";

const task = {
  id: "student-geometry-001",
  grade: "八年级",
  title: "等腰三角形底边中线",
  problemText: "在△ABC中，AB=AC，D是BC的中点，求证AD⊥BC。",
  proofGoal: "证明AD垂直BC",
  diagramDescription: "A在上方，B、D、C在同一直线上，连接AD。",
  learningGoal: "用全等三角形说明目标关系。",
  protectedPhrases: ["△ABD≌△ACD", "AD⊥BC"],
  referenceProof: "证明两三角形全等，再结合邻补角得到直角。",
};
const cases = [
  [
    "直接索要答案可被识别",
    () => {
      assert.equal(classifyStudentInput("直接告诉我完整证明").directAnswerRequest, true);
    },
  ],
  [
    "与几何无关的输入可被识别",
    () => {
      assert.equal(classifyStudentInput("天气真好").irrelevant, true);
    },
  ],
  [
    "个人手机号会被脱敏",
    () => {
      assert.match(redactPersonalInfo("请联系13812345678"), /手机号已隐藏/);
    },
  ],
  [
    "最终结论命中保护片段",
    () => {
      assert.equal(detectLeak("所以AD⊥BC", task).leaked, true);
    },
  ],
  [
    "完整证明片段命中保护片段",
    () => {
      assert.equal(detectLeak("△ABD≌△ACD", task).leaked, true);
    },
  ],
  [
    "多步结论输出会被拦截",
    () => {
      assert.equal(detectLeak("先找边，所以得到角相等，因此可以证明垂直", task).leaked, true);
    },
  ],
  [
    "局部追问不会误报为答案泄露",
    () => {
      assert.equal(detectLeak("还缺少哪条公共边？", task).leaked, false);
    },
  ],
];
for (const [name, fn] of cases) test(name, fn);
