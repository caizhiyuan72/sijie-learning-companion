import test from "node:test";
import assert from "node:assert/strict";
import { DeepSeekClient } from "../lib/deepseek.mjs";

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

test("识别与核验共享总时限，提取耗尽时限后不再发送核验请求", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  const client = new DeepSeekClient("", { retryDelayMs: 0, fetch: async () => {
    calls++;
    now += 8;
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
  assert.match(requests[1].messages[0].content, /初中数学/);
  assert.match(requests[1].messages[0].content, /待核对的数据/);
});
