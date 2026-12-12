import { teacherReport } from "./lib/v2/diagnosis.mjs";
import { handleV2Api, isV2ApiPath } from "./lib/v2/api-handler.mjs";
import { timingSafeEqual } from "node:crypto";
import {
  initializeKnowledge,
  listKnowledge,
  saveKnowledgeDraft,
  publishKnowledge,
  disableKnowledge,
  retrieveKnowledge
} from "./lib/knowledge-base.mjs";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { FileStore } from "./lib/store.mjs";
import { DeepSeekClient } from "./lib/deepseek.mjs";
const root = fileURLToPath(new URL(".", import.meta.url));
const env = await readSimpleEnv();
const store = new FileStore(root, process.env.DATA_DIR || env.DATA_DIR || "");
const model = new DeepSeekClient(root);
await store.init();
await initializeKnowledge?.(store);
model.knowledgeProvider = context => retrieveKnowledge(store, context);

const port = Number(process.env.PORT || env.PORT || 4180);
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2"
};

async function readSimpleEnv() {
  const values = {};
  const path = join(root, ".env");
  if (!existsSync(path)) return values;
  for (const line of (await readFile(path, "utf8")).split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !line.trim().startsWith("#")) values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  res.end(Buffer.isBuffer(body) ? body : typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let exceeded = false;
    req.on("data", chunk => {
      if (exceeded) return;
      raw += chunk;
      if (Buffer.byteLength(raw) > maxBytes) {
        exceeded = true;
        const error = new Error(`请求内容超过${Math.round(maxBytes / 1024 / 1024)}MB限制。`);
        error.status = 413;
        reject(error);
      }
    });
    req.on("end", () => {
      if (exceeded) return;
      try { resolve(JSON.parse(raw || "{}")); }
      catch {
        const error = new Error("请求JSON无效。");
        error.status = 400;
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function isLocalRequest(req) {
  const address = String(req.socket?.remoteAddress || "");
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function canConfigureAI(req) {
  return isLocalRequest(req) && isSameOrigin(req)
    && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host || "");
}

async function publicAIStatus(req) {
  const { configured, available, model: name, mode, keyStoredIn } = await model.status();
  return { configured, available, model: name, mode,
    ...(canConfigureAI(req) ? { localConfig: true, temporaryKey: keyStoredIn === "server-memory" } : {})
  };
}

function isSameOrigin(req) {
  const origin = String(req.headers.origin || "");
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host || "");
  } catch {
    return false;
  }
}

function teacherAuthorized(req) {
  const expected = process.env.TEACHER_TOKEN || env.TEACHER_TOKEN || "";
  const provided = String(req.headers["x-teacher-token"] || "");
  const authenticated = expected
    ? Buffer.byteLength(expected) === Buffer.byteLength(provided) && timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
    : isLocalRequest(req) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(String(req.headers.host || ""));
  return isSameOrigin(req) && authenticated;
}

function requestFailure(error, req, fallbackStep = "server") {
  const code = error?.code || "SERVER_ERROR";
  const retryable = typeof error?.retryable === "boolean" ? error.retryable : ["MODEL_REQUEST_FAILED", "MODEL_TIMEOUT", "MODEL_JSON_INVALID", "MODEL_EMPTY_CONTENT", "MODEL_OUTPUT_TRUNCATED", "AI_VERIFICATION_FAILED", "TASK_GENERATION_RETRY"].includes(code);
  return {
    error: error?.message || "服务暂时不可用。",
    code,
    step: error?.step || (["INVALID_IMAGE_INPUT", "BODY_TOO_LARGE", "INVALID_JSON"].includes(code) || error?.status === 413 ? "upload" : fallbackStep),
    requestId: error?.requestId || req?.requestId || crypto.randomUUID(),
    retryable,
    ...(Number.isFinite(error?.upstreamStatus) ? { upstreamStatus: error.upstreamStatus } : {}),
    elapsedMs: Number.isFinite(error?.elapsedMs) ? error.elapsedMs : Math.max(0, Date.now() - (req?.startedAt || Date.now()))
  };
}

async function handleApi(req, res, url) {
  if (isV2ApiPath(url.pathname)) {
    const body = req.method === "POST" || req.method === "PUT" ? await readBody(req) : {};
    const handled = await handleV2Api({
      method: req.method,
      pathname: url.pathname,
      searchParams: url.searchParams,
      body,
      store,
      model
    });
    if (handled) return send(res, handled.status, handled.body);
  }
  const advice = req.method === "POST" && url.pathname === "/api/teacher/advice";
  if (advice || (req.method === "GET" && url.pathname === "/api/teacher/diagnostics")) {
    if (!teacherAuthorized(req)) return send(res, 403, { error: "请核对教师口令。" });
    return send(res, 200, await teacherReport(store, model, url.searchParams, advice));
  }
  if (url.pathname.startsWith("/api/teacher/knowledge")) {
    if (!teacherAuthorized(req)) return send(res, 403, { error: "教师口令不正确，或远程访问尚未配置 TEACHER_TOKEN。", code: "TEACHER_AUTH_REQUIRED", requestId: req.requestId });
    if (req.method === "GET" && url.pathname === "/api/teacher/knowledge") {
      return send(res, 200, { items: await listKnowledge(store, { history: url.searchParams.get("history") === "true" }) });
    }
    if (req.method === "POST" && url.pathname === "/api/teacher/knowledge/draft") {
      const item = await saveKnowledgeDraft(store, await readBody(req, 256 * 1024));
      return send(res, 200, { item });
    }
    const matchKnowledge = url.pathname.match(/^\/api\/teacher\/knowledge\/([^/]+)\/(publish|disable)$/);
    if (req.method === "POST" && matchKnowledge) {
      const id = decodeURIComponent(matchKnowledge[1]);
      const body = await readBody(req, 32 * 1024);
      const item = matchKnowledge[2] === "publish"
        ? await publishKnowledge(store, id, body)
        : await disableKnowledge(store, id, body);
      return send(res, 200, { item });
    }
    return send(res, 405, { error: "Method not allowed", code: "METHOD_NOT_ALLOWED", requestId: req.requestId });
  }

  if (req.method === "GET" && url.pathname === "/api/status") {
    return send(res, 200, await publicAIStatus(req));
  }

  if (["POST", "DELETE"].includes(req.method) && url.pathname === "/api/ai/config") {
    if (!canConfigureAI(req)) {
      return send(res, 403, { error: "网页密钥设置只允许从本机页面操作。", code: "LOCAL_CONFIG_ONLY" });
    }
    if (req.method === "DELETE") {
      model.clearRuntimeKey();
      return send(res, 200, await publicAIStatus(req));
    }
    const body = await readBody(req, 4096);
    // Keep the active connection untouched until the candidate has passed a real test.
    const candidate = new DeepSeekClient(root);
    candidate.setRuntimeKey(body.apiKey);
    await candidate.checkConnection();
    model.setRuntimeKey(candidate.runtimeKey);
    return send(res, 200, await publicAIStatus(req));
  }

  return false;
}

createServer(async (req, res) => {
  req.requestId = crypto.randomUUID();
  req.startedAt = Date.now();
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const handled = await handleApi(req, res, url);
      if (handled !== false) return;
      return send(res, 404, { error: "接口不存在。" });
    }
    if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    const vendor = {
      "/vendor/katex.min.css": join(root, "node_modules/katex/dist/katex.min.css"),
      "/vendor/katex.min.js": join(root, "node_modules/katex/dist/katex.min.js"),
      "/vendor/auto-render.min.js": join(root, "node_modules/katex/dist/contrib/auto-render.min.js")
    };
    const relative = url.pathname === "/" ? "index.html"
      : ["/teacher", "/teacher/"].includes(url.pathname) ? "teacher.html" : url.pathname.slice(1);
    if (/^vendor\/fonts\/KaTeX_[a-zA-Z0-9_-]+\.(?:woff2?|ttf)$/.test(relative)) {
      vendor[url.pathname] = join(root, "node_modules/katex/dist/fonts", basename(relative));
    }
    const publicFile = ["index.html", "styles.css", "teacher.html", "teacher.js"].includes(relative)
      || /^assets\/[A-Za-z0-9_.-]+$/.test(relative)
      || /^web\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:js|mjs|css|svg)$/.test(relative);
    if (!publicFile && !vendor[url.pathname]) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    const filePath = vendor[url.pathname] || normalize(join(root, relative));
    if ((!vendor[url.pathname] && !filePath.startsWith(root)) || !existsSync(filePath) || !(await stat(filePath)).isFile()) {
      return send(res, 404, "Not found", "text/plain; charset=utf-8");
    }
    return send(res, 200, await readFile(filePath), contentTypes[extname(filePath)] || "application/octet-stream");
  } catch (error) {
    const status = error.status || 500;
    return send(res, status, requestFailure(error, req));
  }
}).listen(port, () => console.log(`思阶学生版已启动：http://localhost:${port}`));
