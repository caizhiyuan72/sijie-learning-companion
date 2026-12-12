import { prepare, requireInput, tutorCue } from "./orchestrator.mjs";
import { advance, createRound, publicRound, outcome } from "./state-machine.mjs";
import { buildLesson, getDailyPuzzle, DAILY_MICRO_PUZZLES } from "./daily-puzzles.mjs";
import { MISCONCEPTION_CARDS } from "./misconception-cards.mjs";
import { getBlindSpotSummary } from "./blind-spot-tracker.mjs";
import { preview } from "./teaching.mjs";

const endpoints = [
  "start",
  "step",
  "guide-hint",
  "teach-verify",
  "resume",
  "mutate",
  "daily-puzzle",
  "history",
  "blind-spots",
  "misconceptions",
];
export const isV2ApiPath = (pathname) => endpoints.some((k) => pathname === "/api/session/" + k);
const ok = (body) => ({ status: 200, body });
function historyRow(r) {
  const { payload: p, progress: g } = r;
  return {
    id: r.id,
    topic: p.topic,
    problem: (r.exam?.v.rawProblem || p.rawProblem).slice(0, 100),
    updatedAt: r.updatedAt,
    stage: r.stage,
    finished: Boolean(g.finished),
    outcome: outcome(r),
    verified: p.verified,
    rule:
      p.verified && g.finished ? r.exam?.rules.find((s) => s.part === 1)?.label || p.steps.at(-1).why : null,
    review: p.verified && g.finished ? g.missed : [],
    kind: p.kind,
    puzzleId: p.id,
  };
}

export async function handleV2Api({ method, pathname, searchParams, body = {}, store, model }) {
  if (!isV2ApiPath(pathname)) return null;
  const key = pathname.split("/").at(-1);
  if (key === "daily-puzzle" && method === "GET") {
    const i = Number(searchParams?.get("index") || 0);
    const { id, grade, kind, title, hook } = getDailyPuzzle(i);
    const total = DAILY_MICRO_PUZZLES.length;
    return ok({
      puzzle: { id, grade, kind, title, hook },
      totalDailyPuzzles: total,
      nextIndex: (((i + 1) % total) + total) % total,
    });
  }
  if (key === "misconceptions" && method === "GET") return ok({ cards: MISCONCEPTION_CARDS });
  if (key === "blind-spots" && method === "GET")
    return ok({ summary: await getBlindSpotSummary(store, searchParams?.get("playerId")) });
  requireInput(method === "POST", "请求方式不支持。", 405);
  const playerId = body.playerId;
  requireInput(
    typeof playerId === "string" && /^[a-zA-Z0-9_-]{8,90}$/.test(playerId),
    "请重新加载学习页。",
    400,
  );
  if (key === "history") {
    return ok({
      records: (await store.v2Rounds(playerId))
        .filter((r) => r.mode === "studio" && r.playerId === playerId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 60)
        .map(historyRow),
    });
  }
  let r;
  if (key === "start" && body.challengeId) {
    const prior = await store.v2Round(String(body.challengeId));
    requireInput(
      prior?.mode === "studio" && prior.playerId === playerId && prior.stage === 3 && prior.progress.finished,
    );
    const { payload: p, progress: g } = prior;
    const payload = { ...p };
    if (!p.verified) {
      const fresh = await prepare({ rawProblem: p.variant.rawProblem }, model);
      requireInput(fresh.variant && !fresh.clarification, "这次没有生成合适的新题，请重试。", 502);
      payload.variant = fresh.variant;
    }
    r = createRound(payload, playerId);
    r.stage = 3;
    r.progress = {
      ...g,
      finished: false,
      picked: undefined,
      mutation: undefined,
      feedback: "",
      missed: [],
      maxHelp: 0,
    };
    r.sets = { ...prior.sets, variant: r.sets.variant, rules: r.sets.rules };
    if (p.verified && prior.exam) {
      const { key, min, max, next } = p.change;
      const last = prior.exam.v.params[key];
      r.suggestion = [next, last + 1, last - 1, min, max].find(
        (n) => n >= min && n <= max && n !== last && n !== p.params[key],
      );
    }
  } else if (key === "start") {
    let p;
    if (body.practiceId) {
      const prev = await store.v2Round(String(body.practiceId));
      requireInput(
        prev?.mode === "studio" &&
          prev.playerId === playerId &&
          prev.progress.finished &&
          prev.payload.verified,
      );
      const { kind, params, change } = prev.payload;
      p = buildLesson({ kind, params: { ...params, [change.key]: change.next } });
    } else p = await prepare(body, model);
    if (p.clarification) return ok({ status: "clarify", ...p });
    r = createRound(p, playerId);
  } else {
    r = await store.v2Round(String(body.sessionId || ""));
    requireInput(r?.mode === "studio" && r.playerId === playerId, "找不到这次练习，请回到学习足迹。", 404);
    if (key === "resume") return ok(publicRound(r));
    requireInput(body.version === r.version, "进度已有更新，请刷新后继续。");
    const action =
      key === "step"
        ? body.action
        : { "guide-hint": "hint", "teach-verify": "verify", mutate: "mutate" }[key];
    if (action === "preview") return ok(preview(r, body));
    const cue = action === "hint" ? await tutorCue(model, r, body.question) : null;
    advance(r, { ...body, action, cue });
  }
  r.updatedAt = new Date().toISOString();
  await store.saveV2Round(r);
  return ok(publicRound(r));
}
