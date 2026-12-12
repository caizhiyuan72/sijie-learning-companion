import { teacherReport } from "../lib/v2/diagnosis.mjs";
import { handleV2Api, isV2ApiPath } from "../lib/v2/api-handler.mjs";
import { DeepSeekClient } from "../lib/deepseek.mjs";
import {
  initializeKnowledge,
  listKnowledge,
  saveKnowledgeDraft,
  publishKnowledge,
  disableKnowledge,
  retrieveKnowledge
} from "../lib/knowledge-base.mjs";
import { D1Store } from "./d1-store.mjs";

const MAX_BODY_BYTES = 12 * 1024 * 1024;
const DEFAULT_MODEL = "deepseek-v4-flash-vision-exp";

function errorWith(message, code = "SERVER_ERROR", status = 500) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...headers
    }
  });
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw errorWith(`请求内容超过${Math.round(maxBytes / 1024 / 1024)}MB限制。`, "BODY_TOO_LARGE", 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw errorWith(`请求内容超过${Math.round(maxBytes / 1024 / 1024)}MB限制。`, "BODY_TOO_LARGE", 413);
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw errorWith("请求JSON无效。", "INVALID_JSON", 400);
  }
}

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function equalSecret(expected, provided) {
  if (!expected || expected.length !== provided.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ provided.charCodeAt(index);
  return difference === 0;
}

class WorkerModel extends DeepSeekClient {
  constructor(env) {
    super("", { fetch: globalThis.fetch });
    this.workerEnv = env;
  }

  async config() {
    const baseUrl = String(this.workerEnv.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
    if (!/^https:\/\//i.test(baseUrl)) throw errorWith("模型地址必须使用HTTPS。", "INVALID_MODEL_URL", 400);
    return {
      key: String(this.workerEnv.DEEPSEEK_API_KEY || ""),
      baseUrl,
      model: String(this.workerEnv.DEEPSEEK_MODEL || DEFAULT_MODEL)
    };
  }
}

async function handleApi(request, env, store, model, url) {
  if (!isSameOrigin(request)) return json(403, { error: "请求来源不受支持。", code: "BAD_ORIGIN" });
  if (isV2ApiPath(url.pathname)) {
    const body = request.method === "POST" || request.method === "PUT" ? await readJson(request) : {};
    const handled = await handleV2Api({
      method: request.method,
      pathname: url.pathname,
      searchParams: url.searchParams,
      body,
      store,
      model
    });
    if (handled) return json(handled.status, handled.body);
  }
  if (request.method === "GET" && url.pathname === "/api/status") {
    const status = await model.status();
    return json(200, { configured: status.configured, available: status.available, model: status.model, mode: status.mode });
  }
  if (request.method === "POST" && url.pathname === "/api/ai/config") {
    return json(403, { error: "云端服务不接受网页提交的模型密钥，请由管理员在 Cloudflare Secret 中配置。", code: "REMOTE_CONFIG_DISABLED" });
  }
  const advice = request.method === "POST" && url.pathname === "/api/teacher/advice";
  if (advice || (request.method === "GET" && url.pathname === "/api/teacher/diagnostics")) {
    if (!env.TEACHER_TOKEN || !equalSecret(String(env.TEACHER_TOKEN), request.headers.get("x-teacher-token") || "")) return json(403, { error: "请核对教师口令。" });
    return json(200, await teacherReport(store, model, url.searchParams, advice));
  }
  if (url.pathname.startsWith("/api/teacher/knowledge")) {
    const expected = String(env.TEACHER_TOKEN || "");
    const provided = request.headers.get("x-teacher-token") || "";
    if (!expected || !equalSecret(expected, provided)) return json(403, { error: "教师口令不正确，或云端尚未配置 TEACHER_TOKEN。", code: "TEACHER_AUTH_REQUIRED" });
    if (request.method === "GET" && url.pathname === "/api/teacher/knowledge") return json(200, { items: await listKnowledge(store, { history: url.searchParams.get("history") === "true" }) });
    if (request.method === "POST" && url.pathname === "/api/teacher/knowledge/draft") return json(200, { item: await saveKnowledgeDraft(store, await readJson(request, 256 * 1024)) });
    const matchKnowledge = url.pathname.match(/^\/api\/teacher\/knowledge\/([^/]+)\/(publish|disable)$/);
    if (request.method === "POST" && matchKnowledge) {
      const id = decodeURIComponent(matchKnowledge[1]);
      const body2 = await readJson(request, 32 * 1024);
      const item = matchKnowledge[2] === "publish" ? await publishKnowledge(store, id, body2) : await disableKnowledge(store, id, body2);
      return json(200, { item });
    }
    return json(405, { error: "Method not allowed", code: "METHOD_NOT_ALLOWED" });
  }
  return json(404, { error: "接口不存在。" });
}

async function enforceRateLimit(request, env, url) {
  const limiter = env.RATE_LIMITER;
  if (!limiter || typeof limiter.limit !== "function") return null;
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const category = url.pathname === "/api/ai/config" || url.pathname.startsWith("/api/session") ? "ai" : url.pathname.startsWith("/api/teacher/") ? "teacher" : "api";
  const result = await limiter.limit({ key: `${category}:${ip}` });
  if (result && result.success === false) return json(429, { error: "请求过于频繁，请稍后再试。", code: "RATE_LIMITED" }, { "retry-after": "60" });
  return null;
}

function canonicalAssetPath(pathname) {
  if (pathname === "/teacher.html" || pathname === "/teacher/") return "/teacher";
  return pathname;
}

function isAllowedAsset(pathname) {
  const canonical = canonicalAssetPath(pathname);
  return canonical === "/" || ["/index.html", "/styles.css", "/teacher", "/teacher.js", "/vendor/katex.min.css", "/vendor/katex.min.js", "/vendor/auto-render.min.js"].includes(canonical)
    || /^\/assets\/[A-Za-z0-9_.-]+$/.test(pathname)
    || /^\/web\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:js|mjs|css|svg)$/.test(pathname)
    || /^\/vendor\/fonts\/[A-Za-z0-9_.-]+$/.test(pathname);
}

async function staticResponse(request, env, store) {
  const requestedPathname = new URL(request.url).pathname;
  const pathname = canonicalAssetPath(requestedPathname);
  if (!isAllowedAsset(requestedPathname)) return new Response("Not found", { status: 404 });
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") return new Response("Not found", { status: 404 });
  // Request objects are immutable.  The alias rewrite only affects the
  // internal ASSETS lookup; the public URL may still be /teacher.html or
  // /teacher/ when an old bookmark is used.
  if (pathname !== requestedPathname) {
    const assetUrl = new URL(request.url);
    assetUrl.pathname = pathname;
    request = new Request(assetUrl, request);
  }
  const asset = await env.ASSETS.fetch(request);
  return asset.status === 404 ? new Response("Not found", { status: 404 }) : asset;
}

export function createWorker({ storeFactory = env => new D1Store(env.DB), modelFactory = env => new WorkerModel(env) } = {}) {
  return {
    async fetch(request, env) {
      const startedAt = Date.now();
      const requestId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      let store;
      try {
        store = await storeFactory(env, request);
        const url = new URL(request.url);
        if (url.pathname.startsWith("/api/")) {
          const limited = await enforceRateLimit(request, env, url);
          if (limited) return limited;
          if (url.pathname.startsWith("/api/session") || url.pathname.startsWith("/api/teacher/knowledge") || url.pathname.startsWith("/api/v2/")) await initializeKnowledge(store);
          const model = await modelFactory(env, request);
          model.knowledgeProvider = context => retrieveKnowledge(store, context);
          return await handleApi(request, env, store, model, url);
        }
        if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
        return await staticResponse(request, env, store);
      } catch (error) {
        const status = error.status || 500;
        const retryable = typeof error.retryable === "boolean" ? error.retryable : ["MODEL_REQUEST_FAILED", "MODEL_TIMEOUT", "MODEL_JSON_INVALID", "MODEL_EMPTY_CONTENT", "MODEL_OUTPUT_TRUNCATED", "AI_VERIFICATION_FAILED", "TASK_GENERATION_RETRY"].includes(error.code);
        return json(status, {
          error: error.message || "服务暂时不可用。",
          code: error.code || "SERVER_ERROR",
          step: error.step || (["INVALID_IMAGE_INPUT", "BODY_TOO_LARGE", "INVALID_JSON"].includes(error.code) ? "upload" : "server"),
          requestId: error.requestId || requestId,
          retryable,
          ...(Number.isFinite(error.upstreamStatus) ? { upstreamStatus: error.upstreamStatus } : {}),
          elapsedMs: Number.isFinite(error.elapsedMs) ? error.elapsedMs : Math.max(0, Date.now() - startedAt)
        });
      }
    }
  };
}

export default createWorker();
