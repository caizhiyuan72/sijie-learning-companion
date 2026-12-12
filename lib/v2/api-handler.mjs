import { prepare, requireInput, tutorCue } from "./orchestrator.mjs";
import { advance, createRound, publicRound, outcome } from "./state-machine.mjs";
import { buildLesson, getDailyPuzzle, DAILY_MICRO_PUZZLES } from "./daily-puzzles.mjs";
import { MISCONCEPTION_CARDS } from "./misconception-cards.mjs";
import { getBlindSpotSummary } from "./blind-spot-tracker.mjs";
import { preview } from "./teaching.mjs";

import { capture, record, respond } from "./evidence.mjs";
import { design } from "./exploration.mjs";
import { habits, recall } from "./memory.mjs";
import { rewrite } from "./rewrite.mjs";
import { suggestRewrites } from "./rewrite-ideas.mjs";
const endpoints = [
  "profile",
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
  const verified = p.verified && r.exam?.v.verified !== false;
  return {
    id: r.id,
    topic: p.topic,
    problem: (r.exam?.v.rawProblem || p.rawProblem).slice(0, 100),
    updatedAt: r.updatedAt,
    stage: r.stage,
    finished: Boolean(g.finished),
    outcome: outcome(r),
    verified,
    rule:
      verified && g.finished ? r.exam?.rules.find((s) => s.part === 1)?.label || p.steps.at(-1).why : null,
    review: verified && g.finished ? g.missed : [],
    habits: habits(r),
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
  if (key === "profile") {
    const name = body.name;
    requireInput(
      typeof name === "string" && /^[\p{L}\p{N}_·-]{0,20}$/u.test(name),
      "请使用不超过 20 个字的昵称或学号。",
      400,
    );
    const old = await store.v2Profile(playerId);
    await store.saveV2Profile({ ...old, playerId, name, updatedAt: new Date().toISOString() });
    return ok({ name });
  }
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
    if (p.verified && prior.exam?.v.params?.[p.change.key] !== undefined) {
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
    const prior = p.verified
      ? ((await store.v2Rounds?.(playerId)) || []).filter(
          (x) => x?.mode === "studio" && x.playerId === playerId,
        )
      : [];
    const { preferred, memory } = recall(p, prior);
    r = createRound(p, playerId, preferred);
    r.memory = memory;
    r.solo = p.verified && body.solo === true;
  } else {
    r = await store.v2Round(String(body.sessionId || ""));
    requireInput(r?.mode === "studio" && r.playerId === playerId, "找不到这次练习，请回到学习足迹。", 404);
    if (r.payload.kind === "balance" && r.payload.steps.some((s) => s.ask.includes("得到"))) {
      const lesson = buildLesson(r.payload, r.payload.rawProblem);
      const fresh = createRound(lesson, playerId, r.progress.bug);
      for (const key of ["guide", "confirm", "reasons", "repair"]) {
        const copy = (a, b) => {
          if (Array.isArray(a[0])) return a.forEach((row, i) => copy(row, b[i]));
          const pool = b.filter((x) => !a.some((o) => o.label === x.label));
          for (const opt of a)
            if (!b.some((x) => x.label === opt.label))
              opt.label = pool.splice(
                pool.findIndex((x) => x.correct === opt.correct),
                1,
              )[0].label;
        };
        copy(r.sets[key], fresh.sets[key]);
      }
      r.payload = lesson;
    }
    if (key === "resume") return ok(publicRound(r));
    requireInput(body.version === r.version, "进度已有更新，请刷新后继续。");
    const action =
      key === "step"
        ? body.action
        : { "guide-hint": "hint", "teach-verify": "verify", mutate: "mutate" }[key];
    if (r.stage === 1 && Array.isArray(body.observed)) {
      for (const { type, task } of r.plans?.[r.angle]?.activities || []) {
        if (body.observed.includes(type) && !r.observations?.some((x) => x.type === type))
          (r.observations ??= []).push({ type, task });
      }
    }
    const planner = r.solo ? null : model;
    if (action === "preview") return ok(preview(r, body));
    if (action === "rewrite-ideas") return ok(await suggestRewrites(r, body, planner));
    if (action === "switch-exploration" || action === "previous-exploration") {
      requireInput(r.stage === 1 || (r.stage === 2 && r.progress.skipped && !r.progress.caught));
      if (action === "previous-exploration") {
        requireInput(r.angle > 0);
        r.angle--;
      } else if (r.angle < r.plans?.length - 1) r.angle++;
      else {
        if (!r.plans) await design(r, null);
        await design(r, planner, "换个角度");
        requireInput((await store.v2Round(r.id))?.version === body.version);
      }
      r.version++;
    } else if (action === "condition-check") {
      respond(r, body.ids);
      r.version++;
    } else if (action === "rewrite-problem" || action === "discard-rewrite") {
      requireInput(r.stage === 3 && !r.exam && !r.progress.picked && !r.progress.finished);
      if (action === "discard-rewrite") delete r.proposal;
      else {
        await rewrite(r, body, model);
        requireInput(
          (await store.v2Round(r.id))?.version === body.version,
          "改题期间进度已更新，请刷新后继续。",
        );
      }
      r.version++;
    } else {
      const evidence = capture(r, { ...body, action });
      const cue = action === "hint" ? await tutorCue(model, r, body.question) : null;
      advance(r, { ...body, action, cue });
      if (["skip", "next", "challenge", "confirm-challenge"].includes(action)) r.check = null;
      if (action === "bet") await design(r, planner);
      const stalled = record(r, evidence);
      if (stalled && (r.stage === 1 || (r.stage === 2 && r.progress.skipped && !r.progress.caught))) {
        if (!r.plans) await design(r, null);
        await design(r, planner, "连续受阻");
      }
      if (stalled || cue || action === "bet")
        requireInput((await store.v2Round(r.id))?.version === body.version, "进度已有更新，请刷新后继续。");
    }
  }
  r.updatedAt = new Date().toISOString();
  await store.saveV2Round(r);
  return ok(publicRound(r));
}
