import { MISCONCEPTION_CARDS } from "./misconception-cards.mjs";
import { DAILY_MICRO_PUZZLES, getDailyPuzzle } from "./daily-puzzles.mjs";
import { createCardSessionRecord, evaluateTeachVerify } from "./state-machine.mjs";
import { getBlindSpotSummary, recordBlindSpotEvent } from "./blind-spot-tracker.mjs";
import { generateGuidedTutorHint, runMutationReferee, startApprenticeSession } from "./orchestrator.mjs";

function makeError(message, code = "BAD_REQUEST", status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

const V2_SESSION_PATHS = new Set([
  "/api/session/start",
  "/api/session/guide-hint",
  "/api/session/teach-verify",
  "/api/session/mutate",
  "/api/session/daily-puzzle",
  "/api/session/blind-spots",
  "/api/session/misconceptions"
]);

export function isV2ApiPath(pathname = "") {
  return V2_SESSION_PATHS.has(pathname);
}

/**
 * Runtime-agnostic handler for the v2_ai Spec Section 4 APIs.
 * Mounted in both local Node (server.mjs) and Cloudflare Workers (cloud/worker.mjs).
 */
export async function handleV2Api({
  method,
  pathname,
  searchParams,
  body = {},
  store,
  model
}) {
  if (!isV2ApiPath(pathname)) return null;

  // GET /api/session/daily-puzzle — returns 1 cold-start micro-puzzle card + blindSpotSummary
  if (method === "GET" && pathname === "/api/session/daily-puzzle") {
    const index = Number(searchParams?.get("index") || 0);
    const playerId = searchParams?.get("playerId") || "";
    const puzzle = getDailyPuzzle(index);
    const blindSpotSummary = playerId ? await getBlindSpotSummary(store, playerId) : null;
    return {
      status: 200,
      body: {
        puzzle: {
          id: puzzle.id,
          teaserBadge: puzzle.teaserBadge,
          teaserTitle: puzzle.teaserTitle,
          teaserHook: puzzle.teaserHook,
          route: puzzle.route,
          rawProblem: puzzle.rawProblem
        },
        totalDailyPuzzles: DAILY_MICRO_PUZZLES.length,
        nextIndex: (index + 1) % DAILY_MICRO_PUZZLES.length,
        blindSpotSummary
      }
    };
  }

  // GET /api/session/misconceptions — 16 cross-chapter misconception cards
  if (method === "GET" && pathname === "/api/session/misconceptions") {
    return {
      status: 200,
      body: { cards: MISCONCEPTION_CARDS }
    };
  }

  // GET /api/session/blind-spots?playerId=...
  if (method === "GET" && pathname === "/api/session/blind-spots") {
    const playerId = searchParams?.get("playerId") || "";
    const summary = await getBlindSpotSummary(store, playerId);
    return { status: 200, body: { summary } };
  }

  // POST /api/session/start (Spec Section 4)
  if (method === "POST" && pathname === "/api/session/start") {
    const payload = await startApprenticeSession({
      rawProblem: body.rawProblem || body.problemText || "",
      imageBase64: body.imageBase64 || body.imageData || null,
      puzzleId: body.puzzleId || "",
      model
    });
    const record = createCardSessionRecord(payload, { playerId: body.playerId || "" });
    await store.saveV2Round(record);
    return {
      status: 200,
      body: payload
    };
  }

  // POST /api/session/guide-hint — Interactive "教我做题" stuck-point hint
  if (method === "POST" && pathname === "/api/session/guide-hint") {
    const sessionId = String(body.sessionId || "").trim();
    if (!sessionId) throw makeError("缺少 sessionId。", "MISSING_SESSION_ID", 400);
    const record = await store.v2Round(sessionId);
    if (!record) throw makeError("找不到这局记录，请重新开始一题。", "SESSION_NOT_FOUND", 404);
    const result = await generateGuidedTutorHint({
      session: record,
      stuckPointId: body.stuckPointId || "",
      question: body.question || "",
      stepIndex: Number(body.stepIndex || 1),
      model
    });
    return { status: 200, body: { sessionId: record.id, ...result } };
  }

  // POST /api/session/teach-verify (Spec Section 4)
  if (method === "POST" && pathname === "/api/session/teach-verify") {
    const sessionId = String(body.sessionId || "").trim();
    if (!sessionId) throw makeError("缺少 sessionId。", "MISSING_SESSION_ID", 400);
    const record = await store.v2Round(sessionId);
    if (!record) throw makeError("找不到这局学徒记录，请重新开始一题。", "SESSION_NOT_FOUND", 404);

    const result = evaluateTeachVerify(record, {
      selectedRuleIds: body.selectedRuleIds || [],
      userShortTip: body.userShortTip || "",
      bugCaught: body.bugCaught,
      bugFirstTry: body.bugFirstTry
    });
    await store.saveV2Round(record);

    const playerId = String(body.playerId || record.playerId || "");
    const blindSpotSummary = await recordBlindSpotEvent(store, {
      playerId,
      sessionRecord: record,
      teachResult: result
    });

    return {
      status: 200,
      body: {
        sessionId: record.id,
        stage: record.stage,
        ...result,
        blindSpotSummary
      }
    };
  }

  // POST /api/session/mutate (Spec Section 4)
  if (method === "POST" && pathname === "/api/session/mutate") {
    const sessionId = String(body.sessionId || "").trim();
    if (!sessionId) throw makeError("缺少 sessionId。", "MISSING_SESSION_ID", 400);
    const record = await store.v2Round(sessionId);
    if (!record) throw makeError("找不到这局学徒记录，请重新开始一题。", "SESSION_NOT_FOUND", 404);

    const modifiedCondition = String(body.modifiedCondition || "").trim();
    const modifiedParams = body.modifiedParams && typeof body.modifiedParams === "object" ? body.modifiedParams : {};
    if (!modifiedCondition && !Object.keys(modifiedParams).length) {
      throw makeError("请先改动一个条件或数值再考小阶哦！", "EMPTY_MUTATION", 400);
    }

    const result = await runMutationReferee({
      session: record,
      modifiedCondition,
      modifiedParams,
      model
    });

    record.progress ||= {};
    record.progress.mutations ||= [];
    record.progress.mutations.push({
      modifiedCondition,
      modifiedParams,
      status: result.status,
      at: new Date().toISOString()
    });
    await store.saveV2Round(record);

    // Also persist shareable card if store supports it
    if (typeof store.saveV2Challenge === "function" && result.shareCard?.code) {
      await store.saveV2Challenge({
        ...result.shareCard,
        creatorPlayerId: record.playerId,
        createdAt: new Date().toISOString()
      });
    }

    return {
      status: 200,
      body: {
        sessionId: record.id,
        ...result
      }
    };
  }

  return null;
}
