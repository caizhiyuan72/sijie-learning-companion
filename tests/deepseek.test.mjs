import test from "node:test";
import assert from "node:assert/strict";
import { DeepSeekClient } from "../lib/deepseek.mjs";
import { sampleTask } from "../lib/sample-task.mjs";
import { normalizeErrorReview } from "../lib/error-review.mjs";
import { checkPercentageStep } from "../lib/percentage-steps.mjs";
import { evaluateTransferAnswer } from "../lib/transfer-answer.mjs";
import { requestPointHint } from "../lib/help-request.mjs";
import { createSession, STAGES } from "../lib/state-machine.mjs";

const previous = {
  key: process.env.DEEPSEEK_API_KEY,
  baseUrl: process.env.DEEPSEEK_BASE_URL,
  model: process.env.DEEPSEEK_MODEL
};

process.env.DEEPSEEK_API_KEY = "test-only-key";
process.env.DEEPSEEK_BASE_URL = "http://127.0.0.1:4189";
process.env.DEEPSEEK_MODEL = "deepseek-v4-flash-vision-exp";

test.after(() => {
  for (const [name, value] of Object.entries({
    DEEPSEEK_API_KEY: previous.key,
    DEEPSEEK_BASE_URL: previous.baseUrl,
    DEEPSEEK_MODEL: previous.model
  })) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function taskWithTransferChoice() {
  const task = structuredClone(sampleTask);
  task.transferTask.focusPrompt = "应选哪组关系证明两个三角形全等？";
  task.transferTask.stepChoice = { options: ["三组对应边相等", "只知道公共边", "只知道一组对应角相等"], correctIndex: 0 };
  return task;
}

function response(content, { reasoning_content, finish_reason = "stop" } = {}) {
  const message = { content };
  if (reasoning_content !== undefined) message.reasoning_content = reasoning_content;
  return {
    ok: true,
    status: 200,
    async json() {
      return { choices: [{ message, finish_reason }] };
    }
  };
}

test("连续无效JSON会明确返回MODEL_JSON_INVALID且只做一次格式重试", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { fetch: async () => {
    calls += 1;
    return response("这不是JSON");
  }});
  await assert.rejects(
    client.callJson([{ role: "user", content: "测试" }]),
    error => error.code === "MODEL_JSON_INVALID" && /JSON/.test(error.message)
  );
  assert.equal(calls, 2);
});

test("reasoning_content不作为JSON候选，空content连续两次返回MODEL_EMPTY_CONTENT", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { fetch: async () => {
    calls += 1;
    return response("", { reasoning_content: JSON.stringify({ value: "推理过程不能当答案" }) });
  }});
  await assert.rejects(
    client.callJson([{ role: "user", content: "测试" }]),
    error => error.code === "MODEL_EMPTY_CONTENT"
  );
  assert.equal(calls, 2);
});

test("finish_reason为length时即使content是合法JSON也会翻倍预算重试", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return requests.length === 1
      ? response(JSON.stringify({ attempt: "截断候选" }), { finish_reason: "length" })
      : response(JSON.stringify({ attempt: "完整候选" }));
  }});
  const result = await client.callJson([{ role: "user", content: "测试" }], { maxTokens: 1800 });
  assert.deepEqual(result.value, { attempt: "完整候选" });
  assert.equal(result.attempt, 2);
  assert.deepEqual(requests.map(item => item.max_tokens), [1800, 3600]);
  for (const request of requests) assert.deepEqual(request.thinking, { type: "disabled" });
});

test("finish_reason连续为length时返回MODEL_OUTPUT_TRUNCATED并遵守8192上限", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return response(JSON.stringify({ value: "仍然截断" }), { finish_reason: "length" });
  }});
  await assert.rejects(
    client.callJson([{ role: "user", content: "测试" }], { maxTokens: 5000 }),
    error => error.code === "MODEL_OUTPUT_TRUNCATED"
  );
  assert.deepEqual(requests.map(item => item.max_tokens), [5000, 8192]);
  for (const request of requests) assert.deepEqual(request.thinking, { type: "disabled" });
});

test("模型超时返回MODEL_TIMEOUT而不是伪装成内容错误", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { fetch: async () => {
    calls += 1;
    const error = new Error("timed out");
    error.name = "TimeoutError";
    throw error;
  }});
  await assert.rejects(
    client.callJson([{ role: "user", content: "测试" }]),
    error => error.code === "MODEL_TIMEOUT" && error.status === 504 && /超时/.test(error.message)
  );
  assert.equal(calls, 2);
});

test("文本请求显式关闭thinking且空content返回MODEL_EMPTY_CONTENT", async () => {
  let request;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    request = JSON.parse(options.body);
    return response("");
  }});
  await assert.rejects(
    client.callText([{ role: "user", content: "测试" }]),
    error => error.code === "MODEL_EMPTY_CONTENT"
  );
  assert.deepEqual(request.thinking, { type: "disabled" });
});

test("连接检查遇到空content返回MODEL_EMPTY_CONTENT而不是伪装连接成功", async () => {
  const client = new DeepSeekClient("", { fetch: async () => response("") });
  await assert.rejects(
    client.checkConnection(),
    error => error.code === "MODEL_EMPTY_CONTENT"
  );
});

test("生成内容连续两次未通过核验会明确返回AI_VERIFICATION_FAILED", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    calls += 1;
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: false, issues: ["题图与题干不一致"] } : { value: "候选内容" }));
  }});
  await assert.rejects(
    client.generateVerified({
      purpose: "测试内容生成",
      messages: [{ role: "user", content: "生成" }],
      normalize: value => value,
      schema: "测试"
    }),
    error => error.code === "AI_VERIFICATION_FAILED" && /核验/.test(error.message) && /题图与题干不一致/.test(error.reviewReason)
  );
  assert.equal(calls, 4);
});

test("二次核验兼容模型把valid返回为字符串的情况", async () => {
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: "true" } : { candidate: true }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateVerified({
    purpose: "字符串布尔值核验",
    messages: [{ role: "user", content: "生成" }],
    normalize: value => value,
    schema: "测试"
  });
  assert.equal(result.verification.valid, true);
});

test("几何任务会丢弃模型生成的非法可选图形标注", async () => {
  const candidate = structuredClone(sampleTask);
  candidate.transferTask.diagramSpec.labels = [{ text: "未知点", point: "Z" }];
  candidate.transferTask.diagramSpec.annotations = [{ kind: "equal_mark", points: ["P"] }];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: true } : candidate));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTask({
    analysis: {
      grade: "八年级",
      subject: "初中数学·几何证明",
      problemType: "geometry_proof",
      title: candidate.title,
      problemText: candidate.problemText,
      proofGoal: "AD⊥BC",
      diagramDescription: candidate.diagramDescription,
      isMathProblem: true,
      isGeometryProof: true,
      needsClarification: false
    }
  });
  assert.deepEqual(result.task.transferTask.diagramSpec.labels, []);
  assert.deepEqual(result.task.transferTask.diagramSpec.annotations, []);
  assert.equal(result.task.transferTask.diagramSpec.points.length, 4);
});

test("任务语义核验连续拒绝时会尝试一次结构化恢复", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    calls += 1;
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: false, issues: ["候选内容过于复杂"] } : taskWithTransferChoice()));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTask({
    analysis: {
      grade: sampleTask.grade,
      subject: sampleTask.subject,
      problemType: "geometry_proof",
      title: sampleTask.title,
      problemText: sampleTask.problemText,
      proofGoal: "AD⊥BC",
      diagramDescription: sampleTask.diagramDescription,
      isMathProblem: true,
      isGeometryProof: true,
      needsClarification: false
    }
  });
  assert.equal(result.mode, "live-recovery");
  assert.equal(result.verified, false);
  assert.equal(result.needsTeacherReview, true);
  assert.match(result.reviewReason, /候选内容过于复杂/);
  assert.equal(result.task.transferTask.diagramSpec.labels.length, 0);
  assert.equal(calls, 5);
});

test("任务生成会保留经过规范化的AI卡点选项", async () => {
  const candidate = taskWithTransferChoice();
  candidate.helpOptions = [
    { id: "conditions", label: "我不知道题目给了哪些条件" },
    { id: "method", label: "我不知道该用哪个公式或定理" },
    { id: "start", label: "我不知道从哪里开始" }
  ];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: true } : candidate));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTask({
    analysis: {
      grade: candidate.grade,
      subject: candidate.subject,
      problemType: "geometry_proof",
      title: candidate.title,
      problemText: candidate.problemText,
      proofGoal: "AD⊥BC",
      diagramDescription: candidate.diagramDescription,
      isMathProblem: true,
      isGeometryProof: true,
      needsClarification: false
    }
  });
  assert.deepEqual(result.task.helpOptions.map(item => item.id), ["point-1", "point-2", "point-3"]);
  assert.equal(result.task.helpOptions[1].label, "我不知道该用哪个公式或定理");
});

test("结构化恢复未完成语义核验时清空AI卡点并让公开层使用通用选项", async () => {
  let calls = 0;
  const candidate = taskWithTransferChoice();
  candidate.helpOptions = [
    { label: "我不知道题目给了哪些条件" },
    { label: "我不知道该用哪个公式或定理" },
    { label: "我不知道从哪里开始" }
  ];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    calls += 1;
    const body = JSON.parse(options.body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: false, issues: ["候选内容过于复杂"] } : candidate));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTask({
    analysis: {
      grade: candidate.grade,
      subject: candidate.subject,
      problemType: "geometry_proof",
      title: candidate.title,
      problemText: candidate.problemText,
      proofGoal: "AD⊥BC",
      diagramDescription: candidate.diagramDescription,
      isMathProblem: true,
      isGeometryProof: true,
      needsClarification: false
    }
  });
  assert.equal(result.mode, "live-recovery");
  assert.equal(result.task.helpOptions, undefined);
  assert.equal(calls, 5);
});

test("提示生成携带最近提示历史，卡点由独立的进度评估更新", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying
      ? { valid: true }
      : {
          action: "hint",
          message: "先指出题目中两组对应的数量关系。",
          nextHelpOptions: [
            { id: "model-1", label: "我不明白刚才提示里的数量关系" },
            { id: "model-2", label: "我不会把这个提示用回原题" },
            { id: "model-3", label: "我不知道下一步怎么检查" }
          ]
        }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateHint({
    task: {
      problemText: "甲数是乙数的2倍，求两数关系。",
      proofGoal: "说明两数关系",
      problemType: "word_problem",
      hints: [{ level: 1, content: "先找题目中的对应量" }]
    },
    session: {
      stage: "hint_level_1",
      completedHints: [],
      answers: {
        hint1: { reply: { message: "上一轮提示：先找对应量。" }, student: { selectedStuckPoint: { label: "我不知道题目给了哪些条件" } } },
        helpSelections: [{ id: "point-1", label: "我不知道题目给了哪些条件", hintLevel: 1 }]
      }
    },
    hint: { level: 1, content: "先找题目中的对应量" },
    selectedStuckPoint: { id: "point-1", label: "我不知道题目给了哪些条件" }
  });
  assert.equal(result.nextHelpOptions, undefined);
  assert.equal(result.message, "先指出题目中两组对应的数量关系。");
  assert.equal(requests[0].max_tokens, 900);
  assert.match(requests[0].messages[0].content, /最近已给提示与点选历史/);
  assert.match(requests[0].messages[0].content, /上一轮提示/);
  assert.match(requests[0].messages[0].content, /我不知道题目给了哪些条件/);
});

test("状态只报告服务能力，不返回API密钥", async () => {
  const client = new DeepSeekClient("");
  const status = await client.status();
  assert.equal(status.configured, true);
  assert.equal(status.model, "deepseek-v4-flash-vision-exp");
  assert.equal(Object.hasOwn(status, "key"), false);
  assert.equal(JSON.stringify(status).includes("test-only-key"), false);
});

test("网页密钥只保存在服务进程内存且可清除", async () => {
  process.env.DEEPSEEK_API_KEY = "";
  const client = new DeepSeekClient("");
  client.setRuntimeKey("runtime-test-key-123456");
  const configured = await client.status();
  assert.equal(configured.configured, true);
  assert.equal(configured.keyStoredIn, "server-memory");
  assert.equal(JSON.stringify(configured).includes("runtime-test-key-123456"), false);
  client.clearRuntimeKey();
  assert.equal((await client.status()).configured, false);
});

test("作答判定提示允许关键证据通过，不把不完整当成错误", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const verifying = body.messages.some(message => String(message.content).includes("二次核验器"));
    return response(JSON.stringify(verifying
      ? { valid: true }
      : { decision: "pass", feedback: "关键关系正确，继续下一步。", confidence: 0.86 }));
  }});
  client.setRuntimeKey("test-only-evaluation-key");
  const result = await client.evaluateAnswer({
    task: { proofGoal: "证明AD⊥BC", learningContract: { acceptableEvidence: ["指出公共边"] } },
    session: { completedHints: [] },
    stage: "hint_level_1",
    kind: "help",
    answer: { text: "AD是公共边" }
  });
  assert.equal(result.decision, "pass");
  const systemPrompt = requests[0].messages.find(message => message.role === "system")?.content || "";
  assert.match(systemPrompt, /命中任一条正确的可接受证据/);
  assert.match(systemPrompt, /只写部分条件/);
  assert.match(systemPrompt, /只有明确数学错误/);
  assert.match(systemPrompt, /求助只要说出一个正确的关键关系即可通过/);
});

test("任务重新生成会携带具体校验原因，而不是重复同一错误请求", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return response(JSON.stringify(requests.length === 3 ? { valid: true } : { candidate: true }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  let normalizations = 0;
  await client.generateVerified({
    purpose: "任务生成", messages: [{ role: "user", content: "生成JSON任务" }],
    normalize(value) {
      if (++normalizations === 1) throw Object.assign(new Error("自由图形标注需要合法坐标。"), { code: "INVALID_DIAGRAM_SPEC" });
      return value;
    }
  });
  assert.equal(requests.length, 3);
  assert.match(requests[1].messages.at(-1).content, /自由图形标注需要合法坐标/);
});


test("模型认证、图片协议和模型配置错误不会被盲目重试，诊断不包含上游秘密", async () => {
  for (const [status, message, code] of [[401, "Bearer sk-private-user-secret", "MODEL_AUTH_FAILED"], [400, "image_url is unsupported", "MODEL_IMAGE_REJECTED"], [404, "unknown model", "MODEL_UNAVAILABLE"]]) {
    let calls = 0;
    const client = new DeepSeekClient("", { retryDelayMs: 0, fetch: async () => {
      calls++;
      return { ok: false, status, async json() { return { error: { message } }; } };
    }});
    client.setRuntimeKey("private-test-key-never-expose");
    await assert.rejects(client.generateVerified({ purpose: "题目识别", messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,aGVsbG8=" } }] }], normalize: value => value }), error => {
      assert.equal(error.code, code);
      assert.equal(error.step, "recognition");
      assert.equal(error.upstreamStatus, status);
      assert.equal(error.retryable, false);
      assert.ok(error.requestId);
      assert.ok(error.elapsedMs >= 0);
      assert.doesNotMatch(JSON.stringify(error), /private-user-secret|private-test-key|data:image/);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("AI临时服务错误只重试一次且不附加JSON纠错指令", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { retryDelayMs: 0, fetch: async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) return { ok: false, status: 503, async json() { return {}; } };
    return response('{"ok":true}');
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.callJson([{ role: "user", content: "题目" }], { purpose: "题目识别" });
  assert.equal(result.attempt, 2);
  assert.deepEqual(requests[0].messages, requests[1].messages);
  assert.equal(client.usage.retries, 1);
});

test("识别后核验失败的诊断步骤是verification而非图片识别", async () => {
  let calls = 0;
  const client = new DeepSeekClient("", { retryDelayMs: 0, fetch: async () => {
    calls++;
    return calls === 1 ? response('{"candidate":true}') : { ok: false, status: 403, async json() { return {}; } };
  }});
  client.setRuntimeKey("test-only-runtime-key");
  await assert.rejects(client.generateVerified({ purpose: "题目识别", messages: [], normalize: value => value }), error => error.step === "verification" && error.code === "MODEL_AUTH_FAILED");
  assert.equal(calls, 2);
});

test("持久化知识检索结果按请求注入与返回，停用后无静态知识回流", async () => {
  const requests = [];
  const ref = { id: "teacher-ratio", version: 3, title: "审核比例卡", reason: "题目知识点匹配" };
  let enabled = true;
  const client = new DeepSeekClient("", { knowledgeProvider: async () => enabled ? {
    cards: [{ title: "审核比例卡", principle: "先检查对应量及比例的适用条件" }],
    strategies: [{ title: "求助策略", principle: "只问一个条件" }], references: [ref]
  } : { cards: [], strategies: [], references: [] }, fetch: async (_url, options) => {
    const request = JSON.parse(options.body); requests.push(request);
    const verifying = request.messages.some(item => String(item.content).includes("二次核验器"));
    return response(JSON.stringify(verifying ? { valid: true } : { action: "question", message: "你能指出一组对应的量吗？" }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const task = { problemText: "数量的比例关系", hints: [{ level: 1, content: "先找已知量" }] };
  const first = await client.generateHint({ task, session: { stage: "hint_level_1" }, studentText: "卡在比例关系" });
  assert.deepEqual(first.knowledgeReferences, [ref]);
  assert.match(requests[0].messages[0].content, /审核比例卡/);
  enabled = false;
  const second = await client.generateHint({ task, session: { stage: "hint_level_1" }, studentText: "卡在比例关系" });
  assert.deepEqual(second.knowledgeReferences, []);
  assert.doesNotMatch(requests[2].messages[0].content, /参考知识卡|审核比例卡/);
});

test("识别与核验共享总时限，提取耗尽时限后不再发送核验请求", async t => {
  let calls = 0;
  let clock = 1000;
  t.mock.method(Date, "now", () => clock);
  const client = new DeepSeekClient("", { retryDelayMs: 0, fetch: async () => {
    calls++;
    clock += 8;
    return response('{"candidate":true}');
  }});
  client.setRuntimeKey("test-only-runtime-key");
  await assert.rejects(client.generateVerified({ purpose: "题目识别", messages: [], normalize: value => value, deadlineMs: 1 }), error => error.code === "MODEL_TIMEOUT" && error.step === "verification");
  assert.equal(calls, 1);
});


test("二次核验收到原图和原任务，不只检查候选JSON自洽", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body); requests.push(body);
    return response(JSON.stringify(body.messages[0].content.includes("二次核验器") ? { valid: true } : { candidate: true }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const source = [{ role: "system", content: "原题规则：只转录数字和单位" }, { role: "user", content: [{ type: "text", text: "读清楚数字" }, { type: "image_url", image_url: { url: "data:image/png;base64,aGVsbG8=" } }] }];
  await client.generateVerified({ purpose: "题目识别", messages: source, normalize: value => value });
  assert.ok(requests[1].messages.some(item => Array.isArray(item.content) && item.content.some(part => part.type === "image_url")));
  assert.ok(requests[1].messages.some(item => typeof item.content === "string" && item.content.includes("原题规则")));
  assert.match(requests[1].messages[0].content, /所选学段的数学/);
  assert.match(requests[1].messages[0].content, /待核对的数据/);
});


test("判别建议出现连续多步计算时重新生成一个局部建议", async () => {
  let generated = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.messages[0].content.includes("二次核验器")) return response('{"valid":true}');
    generated++;
    return response(JSON.stringify({ statement: generated === 1 ? "先在两边减5得到3x=15，再除3得到x=5。" : "可以在等式两边同时减去5。", correctVerdict: "合理", reason: "两边同时减去同一个数符合等式性质。" }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateJudgmentCard({ task: { problemText: "解方程3x+5=20" } });
  assert.equal(generated, 2);
  assert.equal(result.judgmentCard.statement, "可以在等式两边同时减去5。");
});

test("模型生成的题型保留小问与选项，作答核验收到迁移小问", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const prompt = messages[0].content;
    requests.push(prompt);
    if (prompt.includes("二次核验器")) return response('{"valid":true}');
    if (prompt.includes("判别题生成器")) {
      return response(JSON.stringify({ statement: "减 3 后得到 x＝8。", correctVerdict: "不合理", reason: "左边仍是 2x。", reasonChoice: { options: ["条件不足", "左边仍是 2x", "应当两边乘 2"], correctIndex: 1 } }));
    }
    if (prompt.includes("迁移题生成器")) {
      return response(JSON.stringify({ text: "3x＋2＝14。", focusPrompt: "两边减 2 后得到什么等式？", knowledgePoint: "等式的性质", referenceProof: "3x＝12", answerOutline: "3x＝12", stepChoice: { options: ["3x＝12", "3x＝14", "x＝12"], correctIndex: 0 } }));
    }
    return response('{"decision":"pass","feedback":"已写出关键一步。"}');
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const task = { grade: "七年级", problemText: "解方程 2x＋3＝11。", proofGoal: "求 x", isMathProblem: true };
  const { judgmentCard } = await client.generateJudgmentCard({ task });
  assert.equal(judgmentCard.reasonChoice.correctOptionId, "option-2");
  const { transferTask } = await client.generateTransferTask({ task });
  assert.equal(transferTask.focusPrompt, "两边减 2 后得到什么等式？");
  assert.equal(transferTask.stepChoice.correctOptionId, "option-1");
  const result = await client.evaluateAnswer({ task: { ...task, transferTask }, stage: "transfer", kind: "transfer", answer: { text: "3x＝12" } });
  assert.equal(result.decision, "pass");
  assert.match(requests[4], /"focusPrompt":"两边减 2 后得到什么等式？"/u);
});

test("优先使用已核验的单选题，旧题缺少选项时重新生成", async () => {
  const recoveryPrompts = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    recoveryPrompts.push(messages.at(-1).content);
    return response(JSON.stringify(messages[0].content.includes("二次核验器")
      ? { valid: false, issues: ["新题缺少等式右边的数值"] }
      : { text: "不完整的变式", focusPrompt: "写出下一步。" }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const saved = { text: "3x＋2＝14。", referenceProof: "3x＝12", knowledgePoint: "等式的性质", focusPrompt: "两边减 2 后得到什么等式？", stepChoice: { options: ["3x＝12", "3x＝14", "x＝12"], correctIndex: 0 } };
  const task = { isGeometryProof: false, taskReview: { status: "model_checked" }, transferTask: saved };
  assert.deepEqual((await client.generateTransferTask({ task })).transferTask, saved);
  assert.equal(recoveryPrompts.length, 0);
  const legacy = { text: saved.text, referenceProof: saved.referenceProof };
  await assert.rejects(() => client.generateTransferTask({ task: { ...task, transferTask: legacy } }), { code: "AI_VERIFICATION_FAILED" });
  assert.ok(recoveryPrompts.length > 0);
});


test("反思三个独立文字字段进入模型，不再被误当成空作答", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body); requests.push(body);
    return response(JSON.stringify(body.messages[0].content.includes("二次核验器") ? { valid: true } : { decision: "pass", feedback: "已记录这次反思。" }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.evaluateAnswer({ task: {}, session: {}, stage: "reflection", kind: "reflection", answer: { selfWork: "我先整理条件", aiHelp: "AI给了一个提示", nextTime: "下次先检查适用条件" } });
  assert.equal(result.decision, "pass");
  const text = requests[0].messages[1].content;
  assert.match(text, /我先整理条件/);assert.match(text, /AI给了一个提示/);assert.match(text, /下次先检查适用条件/);
  assert.match(requests[0].messages[0].content, /不能编造学生未写过/);
});

const priceProblem = {
  grade: "七年级", title: "连续百分比变价", isMathProblem: true, isGeometryProof: false,
  problemText: "商品原价100元，先涨20%，再降20%，最后的价格是多少？",
  proofGoal: "求最终价格", referenceProof: "100×1.2×0.8＝96元。"
};

test("先思做对一步、判别算错后改正，复盘仍能定位原来的计算失误", async () => {
  const expression = "100×1.2×0.8＝100";
  const calls = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const body = JSON.parse(options.body);
    const { history } = JSON.parse(body.messages[1].content);
    assert.equal(history[0].studentText[0], "100×1.2＝120元。");
    assert.equal(history[1].studentText[0], "降价以涨价后的价格为基数。");
    assert.equal(history[2].stage, "判别");
    assert.match(history[3].studentText[0], /96元/u);
    assert.equal(history[2].checked[0].cause, "calculation");
    const suggestions = [
      { cause: "concept", sourceId: history[2].id, evidence: expression },
      { cause: "no_error", sourceId: history[0].id, evidence: history[0].studentText[0] },
      { cause: "condition", sourceId: history[0].id, evidence: "复述了AI的话" }
    ];
    const result = suggestions[calls.length];
    calls.push(body);
    return response(JSON.stringify(result));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const session = { answers: {
    initial: { firstIdea: "100×1.2＝120元。" },
    hint1: { student: { text: "降价以涨价后的价格为基数。" }, reply: { message: "复述了AI的话" } },
    judgment: { attempts: [
      { verdict: "合理", text: expression + "元。" },
      { verdict: "不合理", text: "我之后重算是96元。" }
    ] }
  } };
  const expected = { cause: "calculation", causeLabel: "方法对，算错了", evidence: expression, sourceId: "r3", sourceLabel: "判别" };
  assert.deepEqual(await client.suggestErrorCause({ task: priceProblem, session }), expected);
  assert.deepEqual(await client.suggestErrorCause({ task: priceProblem, session }), expected);
  assert.deepEqual(await client.suggestErrorCause({ task: priceProblem, session }), { cause: "unsure", causeLabel: "暂时说不准", evidence: "" });
});

test("复盘可引用已留存的手写转录，不把看不见的旧图片当证据", async () => {
  const excerpt = "2x＋3＝11，所以x＋3＝11";
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { history } = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.equal(history[0].submittedImage, true);
    assert.equal(history[0].imageExcerpt, undefined);
    assert.equal(history[1].imageExcerpt, excerpt);
    return response(JSON.stringify({ cause: "reasoning", sourceId: history[1].id, evidence: excerpt }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const session = { answers: {
    initial: { image: { provided: true } },
    judgment: { attempts: [{ image: { provided: true }, evaluation: { imageExcerpt: excerpt } }] }
  } };
  const suggestion = await client.suggestErrorCause({ task: { problemText: "解方程2x＋3＝11" }, session });
  assert.equal(suggestion.sourceLabel, "判别");
  assert.equal(suggestion.evidence, excerpt);
});

test("只核对可确认的连续变价算式，正确修订和未识别写法留在正常流程", () => {
  for (const draft of [
    "我列１００×１２０％×８０％＝１００元。",
    "乘法写成100×(1+20%)×(1－20%)＝100元。",
    "第二步用120×8÷10＝100元。"
  ]) assert.equal(checkPercentageStep(priceProblem, draft)?.cause, "calculation", draft);
  assert.equal(checkPercentageStep(priceProblem, "我不能把降价额写成100×20%。"), null);
  assert.equal(checkPercentageStep(priceProblem, "降价额是100×20%＋20×20%。"), null);
  assert.equal(checkPercentageStep(priceProblem, "我把降价额写成120×20%。")?.cause, "no_error");
  assert.equal(checkPercentageStep(priceProblem, "原来写错了，现在列100×1.2×0.8＝96元。")?.cause, "no_error");
  assert.equal(checkPercentageStep(priceProblem, "100×1.2×0.8＝100－4元。"), null);
  assert.equal(checkPercentageStep({ problemText: "原价100元，先涨20%，再按原价降20%。" }, "我写100×1.2×0.8＝100元。"), null);
});

test("新会话只核验原题提示，判别和迁移等到对应阶段再出", async () => {
  const requests = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    requests.push(messages);
    if (messages[0].content.includes("二次核验器")) {
      const { candidate } = JSON.parse(messages.at(-1).content);
      assert.equal(candidate.transferTask, undefined);
      assert.equal(candidate.judgmentCard, undefined);
      assert.match(messages[0].content, /仅核对本题的先思和三级提示/u);
      return response('{"valid":true}');
    }
    return response(JSON.stringify({
      hints: ["变化前的价格是多少？", "写出涨价和降价分别用了什么基数。", "试着为两次变化各写一个倍率。"],
      referenceProof: priceProblem.referenceProof,
      transferTask: { text: "一个与原题不相关的拱门题。" },
      judgmentCard: { statement: "一条未核验的判断。" }
    }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTask({ analysis: priceProblem, deferActivities: true });
  assert.equal(result.verified, true);
  assert.equal(result.task.hints.length, 3);
  assert.equal(result.task.transferTask, undefined);
  assert.equal(result.task.judgmentCard, undefined);
  assert.equal(requests.length, 2);
  assert.doesNotMatch(requests[0][0].content, /拱门|抛物线|transferTask|judgmentCard/u);
});

test("百分比迁移拒绝线上错发的拱门题，再用原题和错因核验新候选", async () => {
  const review = normalizeErrorReview({
    cause: "concept",
    originalStep: "两次都按原价100元算，我列100＋20－20＝100元。",
    correction: "降价以涨价后的120元为基数，120×0.8＝96元。"
  });
  const percentage = {
    text: "一组社团成员先增至原人数的1.25倍，再降回原人数。",
    focusPrompt: "写出第二次人数相对减少的比例，并说明采用哪次人数作基数。",
    conditionChange: "从求终量改成按第二次的基数反求变化率。",
    referenceProof: "以增至的1.25为基数，减少比例为(1.25－1)÷1.25＝20%。",
    knowledgePoint: "连续百分比变化"
  };
  const wrongTopic = {
    ...percentage,
    text: "某商场一层大厅的顶部是一个抛物线形的装饰拱。拱的最高点离地面6米，两端的水平距离为8米。",
    focusPrompt: "请写出判断拱在离地面3米处的水平宽度是否超过2米的算式或条件关系。"
  };
  const checked = [];
  const generated = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const system = messages[0].content;
    if (system.includes("核对学生对原题中一处错误的修正")) return response(JSON.stringify({ valid: true, evidence: review.correction }));
    if (system.includes("二次核验器")) {
      checked.push(messages);
      return response('{"valid":true}');
    }
    generated.push(messages);
    return response(JSON.stringify(generated.length === 1 ? wrongTopic : percentage));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const result = await client.generateTransferTask({ task: priceProblem, session: { answers: { errorReview: review } } });
  assert.equal(generated.length, 2);
  assert.equal(checked.length, 1);
  assert.equal(result.transferTask.text, percentage.text);
  assert.doesNotMatch(generated[0][0].content, /拱门|抛物线/u);
  assert.match(generated[1].at(-1).content, /公开题面和小问没有考察相对变化/u);
  assert.match(checked[0][0].content, /分别从原题题干和变式公开的题干、小问/u);
  assert.deepEqual(JSON.parse(checked[0][1].content).confirmedErrorReview, review);
  assert.equal(JSON.parse(checked[0][1].content).problemText, priceProblem.problemText);
});

test("求助卡点标签缺失时，以两份草稿的原文先指出错步再给局部例子", async () => {
  const drafts = [
    "涨价后是120元，但计算降价额我还是想从最早的金额算。",
    "我还是用原价作降价的基数，没有改成变化后的价。",
    "虽然涨价后是120元，第二次我仍选最早的标价作为降价基数。"
  ];
  let comparisons = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const system = messages[0].content;
    let payload;
    if (system.includes("二次核验器")) payload = { valid: true };
    else if (system.includes("根据学生实际写出的内容定位卡点")) {
      const evidence = messages[1].content.split("本次学生作答：").at(-1);
      const round = drafts.indexOf(evidence);
      payload = { steps: round > 0 ? [{ id: "s1", status: round === 1 ? "stuck" : "known", evidence }] : [] };
    }
    else if (system.includes("比较学生的两次实际作答")) {
      comparisons++;
      const { previousText, text } = JSON.parse(messages[1].content);
      assert.equal(previousText, drafts[comparisons - 1]);
      assert.equal(text, drafts[comparisons]);
      payload = { sameImpasse: true, previousEvidence: previousText, currentEvidence: text, focus: "为第二次降价选择基数" };
    } else if (system.includes("换一个短情境")) {
      payload = { action: "hint", message: "一件外套原价50元，涨到60元后再打折，折扣以60元计算。回到原题，降价以哪个金额为基数？" };
    } else if (system.includes("学生在同一步再次遇到困难")) {
      payload = { action: "hint", message: "你把原价放进了第二次计算。先从题面找降价发生前的金额，再改写降价额的算式。" };
    } else payload = { action: "question", message: "第二次是以哪个价格为基数？" };
    return response(JSON.stringify(payload));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const task = { ...priceProblem, protectedPhrases: ["96元"], hints: [1, 2, 3].map(level => ({ id: `h${level}`, level })) };
  const session = createSession("price", "synthetic");
  session.stage = STAGES.HINT_1;
  session.adaptiveHelp = { steps: [{ id: "s1", label: "第二次以什么为基数？" }] };
  const replies = [];
  for (const text of drafts) replies.push((await requestPointHint({ task, session, body: { text }, model: client })).publicReply);
  assert.equal(comparisons, 2);
  assert.equal(session.answers.hint1.stuckStepId, undefined);
  assert.equal(session.answers.hint2.stuckStepId, "s1");
  assert.deepEqual(replies.map(reply => reply.approach), [undefined, "error_feedback", "worked_example"]);
});

test("第三轮进度误判时继续按百分比错步给异题示范，修正后不再升档", async () => {
  const originalDrafts = [
    "涨价后是120元，我还是从100元算降价的20%，所以把降价额写成100×20%。",
    "我还是把降价额写成100×20%，用原价100元作降价的基数。"
  ];
  const stillWrong = "虽然涨价后是120元，第二次我仍用原价100元算这20%，列成100×(20÷100)。";
  const corrected = "原来把降价额写成100×20%，现在把降价额写成120×20%。";
  const task = { ...priceProblem, protectedPhrases: ["96元"], hints: [1, 2, 3].map(level => ({ id: `h${level}`, level })) };
  const step = { id: "s1", label: "第二次降价以哪个量为基数？" };
  async function run(finalDraft) {
    let generated = 0;
    const client = new DeepSeekClient("", { fetch: async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      const system = messages[0].content;
      if (system.includes("二次核验器")) return response('{"valid":true}');
      if (system.includes("根据学生实际写出的内容定位卡点")) {
        const evidence = messages[1].content.split("本次学生作答：").at(-1);
        // Both deliberately contradict the third draft's actual equation.
        const status = evidence === stillWrong ? "known" : "stuck";
        return response(JSON.stringify({ steps: [{ id: step.id, status, evidence }] }));
      }
      assert.doesNotMatch(system, /比较学生的两次实际作答/u, "已有可核对的算式，无需让模型猜测是否同一处卡点");
      generated++;
      if (system.includes("学生在同一步再次遇到困难")) return response(JSON.stringify({ action: "hint", message: "你把原价放进了第二次计算。请在题干里找降价发生前的金额。" }));
      return response(JSON.stringify({ action: "question", message: generated === 1 ? "第二次是以哪个金额为基数？" : "你怎样验证自己的列式对应题目条件？" }));
    }});
    client.setRuntimeKey("test-only-runtime-key");
    const session = createSession("price", "synthetic");
    session.stage = STAGES.HINT_1;
    session.adaptiveHelp = { steps: [step] };
    const hints = [];
    for (const text of [...originalDrafts, finalDraft]) hints.push((await requestPointHint({ task, session, body: { text }, model: client })).publicReply);
    return { hints, generated };
  }
  const repeated = await run(stillWrong);
  assert.deepEqual(repeated.hints.map(reply => reply.approach), [undefined, "error_feedback", "worked_example"]);
  assert.equal(repeated.generated, 2);
  assert.match(repeated.hints[2].message, /80×15%/u);
  assert.doesNotMatch(repeated.hints[2].message, /96元|120×20%/u);
  const resolved = await run(corrected);
  assert.equal(resolved.hints[2].approach, undefined);
  assert.equal(resolved.generated, 3);
});

test("没有作答原文证据不能确认反复卡壳，逐字重复提示重试后改用安全提示", async () => {
  const repeated = "题面说按涨价后的价格降价，那么这20%的基准量应是涨价后的120元还是原价100元？";
  let generations = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const system = messages[0].content;
    if (system.includes("比较学生的两次实际作答")) {
      return response(JSON.stringify({ sameImpasse: true, previousEvidence: "两次都按原价算", currentEvidence: "仍按原价算", focus: "选基数" }));
    }
    generations++;
    return response(JSON.stringify({ action: "question", message: repeated }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  assert.equal(await client.compareHelpDrafts({ task: priceProblem, previousText: "我列式正确，乘错了。", text: "仍按原价算。" }), null);
  const result = await client.generateHint({ task: priceProblem, session: { answers: { hint2: { reply: { message: repeated } } } }, hint: { level: 3 } });
  assert.equal(generations, 2);
  assert.equal(result.action, "clarify");
  assert.ok(result.message);
  assert.notEqual(result.message, repeated);
});

test("同题同错答案的两类卡点各自升级提示，原稿重发或换卡点不使用异题例子", async () => {
  const concept = ["两次都按100元算，涨降可以抵消。", "涨完是120元，但还是用100元算降价额。", "我还是写成100×20%作为降价额。"];
  const arithmetic = ["100×1.2×0.8=100元。", "第二次按120元算，120×0.8=100元。", "还是列120×0.8，结果我写了100元。"];
  const steps = [
    { id: "s1", label: "降价时该用哪个基数？", misconception: "第二次仍按原价计算", evidence: "降价以涨价后的金额为基数" },
    { id: "s2", label: "怎样核对乘法的结果？", misconception: "价格作对但乘法算错", evidence: "计算涨价后金额与系数的乘积" }
  ];
  const task = { ...priceProblem, protectedPhrases: ["96元"], hints: [1, 2, 3].map(level => ({ id: `h${level}`, level })) };
  const verifiedSchemas = [];
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const system = messages[0].content;
    let payload;
    if (system.includes("二次核验器")) {
      verifiedSchemas.push(system);
      payload = { valid: true };
    } else if (system.includes("根据学生实际写出的内容定位卡点")) {
      const draft = messages[1].content.split("本次学生作答：").at(-1);
      const id = concept.includes(draft) ? "s1" : arithmetic.includes(draft) ? "s2" : "";
      payload = { steps: id ? [{ id, status: "stuck", evidence: draft }] : [] };
    } else {
      const basis = system.includes(steps[0].label);
      if (system.includes("换一个短情境")) {
        payload = { action: "hint", message: basis ? "一件外套原价50元，先加价10元，接下来的折扣按60元算。回到本题，第二次以哪个量为基数？" : "算80×0.9时，可以把0.9写成9/10，得到72。把同样的算法用在你刚写的式子上。" };
      } else if (system.includes("学生在同一步再次遇到困难")) {
        payload = { action: "hint", message: basis ? "错在把原价当成降价时的基数。先找降价发生前的金额，自己重写这一步。" : "降价基数用对了，错在乘法。把小数系数换成分数，重新验算。" };
      } else {
        payload = { action: "question", message: "请指出你最不确定的一步。" };
      }
    }
    return response(JSON.stringify(payload));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  async function hints(drafts) {
    const session = createSession("price", "synthetic");
    session.stage = STAGES.HINT_1;
    session.adaptiveHelp = { steps };
    const replies = [];
    for (const text of drafts) replies.push((await requestPointHint({ task, session, body: { text }, model: client })).publicReply);
    return { session, replies };
  }
  for (const [index, drafts] of [concept, arithmetic].entries()) {
    const { session, replies } = await hints(drafts);
    assert.deepEqual(replies.map(reply => reply.approach), [undefined, "error_feedback", "worked_example"]);
    assert.equal(session.answers.hint3.stuckStepId, steps[index].id);
    assert.match(replies[1].message, index === 0 ? /原价当成降价时的基数/u : /错在乘法/u);
    assert.doesNotMatch(replies[2].message, /96元/u);
    const exhausted = await requestPointHint({ task, session, body: { text: drafts[2] }, model: client });
    assert.equal(exhausted.hintLevel, null);
  }
  const repeated = await hints([concept[0], concept[0], concept[2]]);
  assert.deepEqual(repeated.replies.map(reply => reply.approach), [undefined, undefined, "error_feedback"]);
  const changed = await hints([concept[0], arithmetic[1], "100元"]);
  assert.deepEqual(changed.replies.map(reply => reply.approach), [undefined, undefined, undefined]);

  const picked = createSession("price", "synthetic");
  picked.stage = STAGES.HINT_1;
  picked.answers.initial = { text: concept[0] };
  picked.adaptiveHelp = { steps, progress: { s1: "stuck" }, latestResponse: concept[0] };
  const first = await requestPointHint({ task, session: picked, body: { selectedStuckPointId: "helpstep-s1" }, model: client });
  assert.equal(first.publicReply.approach, undefined);
  assert.equal(picked.answers.hint1.student.text, undefined);
  const second = await requestPointHint({ task, session: picked, body: { text: concept[1] }, model: client });
  assert.equal(second.publicReply.approach, "error_feedback");

  assert.ok(verifiedSchemas.some(schema => schema.includes("异题局部示例")));
  assert.ok(verifiedSchemas.some(schema => schema.includes("无依据归错")));
});

test("异题示范拒绝只反问的候选，并沿用原题结果拦截", async () => {
  let generations = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    if (messages[0].content.includes("二次核验器")) return response(JSON.stringify({ valid: true }));
    generations += 1;
    return response(JSON.stringify(generations === 1 ? { action: "question", message: "你是怎么想的？" } : { action: "hint", message: "原题最终价格是96元。" }));
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const reply = await client.generateHint({ task: { ...priceProblem, protectedPhrases: ["96元"] }, hint: { level: 3 }, approach: "worked_example" });
  assert.equal(generations, 2);
  assert.equal(reply.blocked, true);
  assert.doesNotMatch(reply.message, /96元/u);
});

test("异题示范两次核验失败时返回一条可用的安全提示", async () => {
  let checks = 0;
  const client = new DeepSeekClient("", { fetch: async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    if (messages[0].content.includes("二次核验器")) {
      checks++;
      return response('{"valid":false,"issues":["例题仍复用了原题的待求值"]}');
    }
    return response('{"action":"hint","message":"仍然使用原题的待求值做例子。"}');
  }});
  client.setRuntimeKey("test-only-runtime-key");
  const reply = await client.generateHint({ task: { problemText: "解方程2x+1=7。" }, hint: { level: 3 }, approach: "worked_example" });
  assert.equal(checks, 2);
  assert.equal(reply.action, "clarify");
  assert.match(reply.message, /请写出你准备使用/u);
});

test("自编同题两种错因经过核对进入动态出题，未知错因走通用变式", async () => {
  const examples = [
    {
      review: { cause: "concept", originalStep: "涨20%与降20%抵消，所以还是100元。", correction: "降价以涨后的120元为基数，所以120×0.8＝96元。" },
      text: "一种商品先降价20%，再涨价恢复原价。",
      focusPrompt: "写出恢复原价时涨价率的关系式，并说明以什么为基数。",
      proof: "现价是原价的0.8倍，以现价为基数，所需涨幅为(1－0.8)÷0.8＝25%。"
    },
    {
      review: { cause: "calculation", originalStep: "100×1.2×0.8＝100元。", correction: "100×1.2＝120，再算120×0.8＝96元，原来是乘法算错。" },
      text: "某商品现价是原价的1.1倍，结算时按现价的一半支付。",
      focusPrompt: "分两步说明实付是原价的多少倍。",
      proof: "把原价看成1，现价是1.1，实付系数为1.1×0.5＝0.55。"
    },
    {
      review: { cause: "unsure" },
      text: "某商品降价后的价格为原价的75%。",
      focusPrompt: "写出说明降价率的算式。",
      proof: "少付的部分占原价的1－0.75＝25%。"
    }
  ];
  const questions = [];
  for (const example of examples) {
    const review = normalizeErrorReview(example.review);
    const stages = [];
    const client = new DeepSeekClient("", { fetch: async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      const system = messages[0].content;
      if (system.includes("核对学生对原题中一处错误的修正")) {
        stages.push("check");
        assert.equal(JSON.parse(messages.at(-1).content).correction, review.correction);
        return response(JSON.stringify({ valid: true, evidence: review.correction }));
      }
      if (system.includes("二次核验器")) return response(JSON.stringify({ valid: true }));
      stages.push("generate");
      const prompt = messages.at(-1).content;
      if (review.cause === "unsure") assert.doesNotMatch(prompt, /学生确认的错因与改正记录/u);
      else {
        assert.ok(prompt.includes(review.originalStep));
        assert.ok(prompt.includes(review.correction));
        assert.ok(prompt.includes(review.causeLabel));
      }
      return response(JSON.stringify({ text: example.text, focusPrompt: example.focusPrompt, conditionChange: "改变要求的判断任务", knowledgePoint: "百分比与基数", referenceProof: example.proof }));
    } });
    client.setRuntimeKey("test-only-runtime-key");
    const result = await client.generateTransferTask({ task: priceProblem, session: { answers: { errorReview: review } } });
    assert.equal(result.transferTask.responseMode, "written");
    assert.deepEqual(stages, review.cause === "unsure" ? ["generate"] : ["check", "generate"]);
    questions.push(result.transferTask.text);
  }
  assert.equal(new Set(questions).size, 3);
});

test("恢复价格的书面迁移须有依据，后续算错时可记录关键式正确", async () => {
  const focusPrompt = "写出恢复原价时的涨幅算式，并说明基数。";
  const task = { ...priceProblem, transferTask: { responseMode: "written", text: "先降价20%，再涨多少才能恢复原价？", focusPrompt } };
  const quote = "以现价为基数，涨幅为(1－0.8)÷0.8";
  const cases = [
    { answer: "按原价算100×25%，所以是25%。", modelResult: { decision: "retry" }, expected: "retry" },
    { answer: "答案是25%。", expectedError: "TRANSFER_EVIDENCE_REQUIRED" },
    { answer: `${quote}＝20%。`, modelResult: { decision: "pass", writtenEvidence: { source: "text", quote } }, expected: "pass" },
    { answer: "因为涨回去需要增加，所以25%。", modelResult: { decision: "pass" }, expected: "retry" },
    { answer: "因为涨回去需要增加，所以25%。", modelResult: { decision: "pass", writtenEvidence: { source: "text", quote } }, expected: "retry" },
    { answer: quote, modelResult: { decision: "pass", writtenEvidence: { source: "image", quote } }, expected: "retry" }
  ];
  for (const item of cases) {
    let calls = 0;
    const model = { evaluateAnswer: async () => { calls += 1; return item.modelResult; } };
    const evaluate = () => evaluateTransferAnswer({ task, session: {}, body: { answer: item.answer }, model });
    if (item.expectedError) {
      await assert.rejects(evaluate, { code: item.expectedError });
      assert.equal(calls, 0);
      continue;
    }
    const result = await evaluate();
    assert.equal(result.evaluation.decision, item.expected);
    assert.equal(result.evaluation.writtenEvidence?.quote, item.expected === "pass" ? quote : undefined);
  }
  const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const photoResult = await evaluateTransferAnswer({
    task, session: {}, body: { imageData: photo },
    model: { evaluateAnswer: async () => ({ decision: "pass", writtenEvidence: { source: "image", quote } }) }
  });
  assert.deepEqual(photoResult.evaluation.writtenEvidence, { source: "image", quote });
});
