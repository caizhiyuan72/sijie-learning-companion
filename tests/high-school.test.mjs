import assert from "node:assert/strict";
import test from "node:test";
import { DeepSeekClient } from "../lib/deepseek.mjs";
import { mathScope } from "../lib/grade-scope.mjs";
import { requestPointHint } from "../lib/help-request.mjs";
import { arithmeticIndexError, reusedPolynomialExtremum, verifiedHighSchoolEvidence } from "../lib/high-school-math.mjs";
import { createSession, STAGES } from "../lib/state-machine.mjs";
import { normalizeProblemAnalysis } from "../lib/task-schema.mjs";

const response = value => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) }, finish_reason: "stop" }] }), { headers: { "Content-Type": "application/json" } });
const probability = {
  grade: "高二",
  problemText: "甲袋里有3个红球、2个白球，乙袋里有1个红球、4个白球。等概率选一袋，再从该袋随机抽一个球。已知抽到红球，求选中甲袋的概率。"
};
const counting = "任意一颗具体球被抽到的概率是先选中它所在袋的 1/2，再从该袋5颗球里抽中它的 1/5，相乘得到 1/10。已知红球后，四颗红球等可能，甲占3颗，所以 P(甲｜红)=3/4。";
const cubic = { grade: "高二", problemText: "设函数 f(x)=x³−3x+2，求 f 在闭区间 [0,2] 上的最大值和最小值，并说明在何处取得。" };
const equality = "可以同时取到：x=2 时 (2−1)²=1，2+2=4，所以 f(2)=4。而 x=1 时 f(1)=0。";

test("高二题保留学生所选年级，椭圆计算和空间向量不过度要求配图", async () => {
  const cases = [
    ["椭圆截弦", "已知椭圆 x²/9+y²/4=1，求过右焦点、斜率为1的直线与椭圆所截弦的长度。", "求弦长"],
    ["空间向量", "已知空间向量 a=(1,2,-1)，b=(2,t,3)，若 a⊥b，求 t 和 |b|。", "求 t 和 |b|"]
  ];
  for (const [title, problemText, proofGoal] of cases) {
    const calls = [];
    const client = new DeepSeekClient("", { fetch: async (_url, opts) => {
      const { messages } = JSON.parse(opts.body);
      calls.push(messages);
      return response(calls.length === 1
        ? { title, problemText, proofGoal, isMathProblem: true, isGeometryProof: false, grade: "初中", confidence: .99 }
        : { valid: true });
    } });
    client.setRuntimeKey("test-only-runtime-key");
    const result = await client.analyzeProblem({ grade: "高二", problemText });
    assert.equal(result.analysis.grade, "高二");
    assert.equal(result.analysis.subject, "高中数学");
    assert.equal(result.analysis.needsClarification, false);
    assert.match(calls[0][0].content, /圆锥曲线、空间向量/);
    assert.match(calls[1][1].content, /高中数学/);
  }
  assert.equal(mathScope("高二年级").grade, "高二");
  assert.equal(mathScope("八年级").subject, "初中数学");
  const rejected = normalizeProblemAnalysis({ grade: "高二", problemText: "这是一条课程通知。", proofGoal: "通知", isGeometryProof: false, isMathProblem: false, confidence: .99 });
  assert.equal(rejected.needsClarification, true);
  assert.equal(rejected.isMathProblem, false);
});

test("按等可能单球计数的3/4成立，不误放反向条件、不等袋、错分数和无依据猜测", async () => {
  assert.ok(verifiedHighSchoolEvidence(probability, counting));
  assert.equal(verifiedHighSchoolEvidence(probability, "答案是3/4。"), null);
  assert.equal(verifiedHighSchoolEvidence(probability, counting.replace("=3/4", "=3/5")), null);
  assert.equal(verifiedHighSchoolEvidence(probability, counting.replace("P(甲｜红)", "P(乙｜红)")), null);
  assert.equal(verifiedHighSchoolEvidence(probability, counting + "最终答案是1/3。"), null);
  assert.equal(verifiedHighSchoolEvidence({ ...probability, problemText: probability.problemText.replace("4个白球", "5个白球") }, counting), null);
  const client = new DeepSeekClient("", { fetch: async () => { assert.fail("确定性核对无须请求模型"); } });
  assert.equal((await client.evaluateAnswer({ task: probability, kind: "help", answer: { text: counting } })).decision, "pass");
  assert.match((await client.generateHint({ task: probability, studentText: counting })).message, /按来源计数/);
});

test("三次函数替代解可核对取等，错误取等不会被放过", async () => {
  assert.ok(verifiedHighSchoolEvidence(cubic, equality));
  assert.equal(verifiedHighSchoolEvidence(cubic, equality.replace("f(2)=4", "f(2)=5")), null);
  assert.equal(verifiedHighSchoolEvidence(cubic, equality + "最大值是5。"), null);
  assert.equal(verifiedHighSchoolEvidence({ ...cubic, problemText: cubic.problemText.replace("[0,2]", "[0,3]") }, equality), null);
  const client = new DeepSeekClient("", { fetch: async () => { assert.fail("确定性核对无须请求模型"); } });
  assert.equal((await client.evaluateAnswer({ task: cubic, kind: "help", answer: { text: equality } })).decision, "pass");
});

test("等差数列连续重复项号错误，第2次定位、第3次给异题", async () => {
  const task = {
    id: "arithmetic-class",
    problemText: "已知等差数列 {a_n} 满足 a_3=7，a_7=19。求通项 a_n 和前10项和。",
    hints: [1, 2, 3].map(level => ({ id: `h${level}`, level, content: "检查这一小步" }))
  };
  assert.equal(arithmeticIndexError(task, "我已改成 a_n=1+3(n-1)。"), null);
  const session = createSession(task.id);
  session.stage = STAGES.HINT_1;
  session.answers.initial = { text: "已知两个项" };
  const client = new DeepSeekClient("", { fetch: async () => { assert.fail("已知错步禁止依赖模型乱猜"); } });
  const model = { generateHint: async args => args.hint.level === 1
    ? { action: "hint", message: "把第一项代回检查。" } : client.generateHint(args) };
  const replies = [];
  for (const text of ["我写 a_n=1+3n，认为到第 n 项要加 n 次公差。", "我还是写 a_n=1+3n，不知道哪里错。", "我把第 n 项当成已经加了 n 次，还是 a_n=1+3n。"]) {
    replies.push((await requestPointHint({ task, session, model, body: { text } })).publicReply);
  }
  assert.equal(replies[1].approach, "error_feedback");
  assert.equal(replies[2].approach, "worked_example");
  assert.match(replies[2].message, /另一列数/);
  assert.doesNotMatch(replies[2].message, /3n-2|145/);
});

test("拒绝只换背景、换符号、换多项式书写顺序的原最值题，允许改变区间", async () => {
  const same = "在工厂，总利润 P(t)=2+t^3-3t，t 的取值范围是闭区间 [0,2]。求最大值和最小值。";
  const alternate = "函数 g(t)=t³−3t+2。若 t∈[-2,0]，求函数的最大值和最小值。";
  assert.equal(reusedPolynomialExtremum(cubic.problemText, same), true);
  assert.equal(reusedPolynomialExtremum(cubic.problemText, alternate), false);
  const generated = [];
  const client = new DeepSeekClient("", { fetch: async (_url, opts) => {
    const { messages } = JSON.parse(opts.body);
    if (/二次核验器/u.test(messages[0].content)) return response({ valid: true });
    generated.push(messages);
    return response({
      text: generated.length === 1 ? same : alternate,
      conditionChange: generated.length === 1 ? "改用工厂背景" : "区间改为负半轴，驻点改成-1",
      focusPrompt: "写出候选点并说明为何包含端点。",
      referenceProof: "端点-2、0与区间内驻点-1一同比较。",
      knowledgePoint: "闭区间最值"
    });
  } });
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTransferTask({ task: cubic, session: { answers: { errorReview: { cause: "no_error" } } } });
  assert.equal(generated.length, 2);
  assert.match(generated[1].at(-1).content, /重复使用了原函数和原闭区间/u);
  assert.equal(result.transferTask.text, alternate);
});

test("先思只核对必填骨架，可选错式仍由单独的求助分析处理", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, opts) => {
    const { messages } = JSON.parse(opts.body); requests.push(messages);
    return response(requests.length === 1 ? { decision: "pass", feedback: "已提取已知和目标。" } : { valid: true });
  } });
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.evaluateAnswer({ task: cubic, kind: "initial", answer: {
    known: "f(x)=x³−3x+2, x∈[0,2]。", goal: "求最值", text: "错误草稿：只比较端点。"
  } });
  assert.equal(result.decision, "pass");
  assert.match(requests[0].at(-1).content, /求最值/);
  assert.doesNotMatch(requests[0].at(-1).content, /错误草稿/);
});
