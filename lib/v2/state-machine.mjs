import { requireInput } from "./orchestrator.mjs";
import { changedLesson } from "./daily-puzzles.mjs";
import { publicExam, setExam, teach } from "./teaching.mjs";

import { safeExperiment } from "./exploration.mjs";
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const options = (...labels) =>
  shuffle(labels.map((label, i) => ({ label, id: crypto.randomUUID(), correct: i === 0 })));
export function createRound(payload, playerId, preferred) {
  const last = payload.steps.length - 1;
  const index = preferred ?? Math.floor(Math.random() * payload.steps.length);
  const v = payload.variant,
    mistake = payload.steps[index];
  const rules = options(v.steps[0].why, v.steps.at(-1).why, v.steps.at(-1).misconception);
  for (const rule of rules) rule.correct = rule.label !== v.steps.at(-1).misconception;
  return {
    id: crypto.randomUUID(),
    playerId,
    mode: "studio",
    stage: 0,
    version: 0,
    payload,
    progress: { index: 0, help: 0, missed: [], maxHelp: 0, confirm: false, bug: index, bugAttempts: 0 },
    sets: {
      guide: payload.steps.map((s) => options(s.yes, s.no)),
      confirm: payload.steps.map((s) => options(s.why, s.misconception)),
      reasons: options(
        mistake.why,
        mistake.misconception,
        last === index ? "题目的已知数值抄错了" : "题目缺少必要条件",
      ),
      repair: options(mistake.yes, mistake.no),
      variant: options(v.answer, v.wrong),
      rules,
    },
  };
}
const safe = (list) => list.map(({ id, label }) => ({ id, label }));
export function publicRound(r) {
  const { payload: p, progress: g, sets, stage } = r;
  const view = {
    studioVersion: 24,
    solo: !!r.solo,
    sessionId: r.id,
    stage,
    version: r.version,
    verified: p.verified,
    topic: p.topic,
    rawProblem: p.rawProblem,
    bet: p.bet,
    choice: g.choice,
    puzzleId: p.id,
    feedback: g.feedback,
    finished: g.finished,
  };
  if (stage < 1) return view;
  view.observations = r.observations || [];
  if (!r.solo && r.memory && stage === 3 && g.finished) view.memory = r.memory;
  view.experiment = safeExperiment(p, r.plans?.[r.angle]);
  if (stage === 1 || (stage === 2 && g.skipped && !g.caught)) view.experiment.params.canReturn = !!r.angle;
  if (r.check) view.conditionCheck = { facts: r.check.facts, stage: r.check.stage };

  view.notes = p.steps.slice(0, g.index).map((s) => ({ ask: s.ask, result: s.yes, why: s.why }));
  if (g.skipped) view.skipped = true;
  if (stage === 1 || (g.skipped && g.index < p.steps.length)) {
    const s = p.steps[g.index];
    view.guide = {
      number: g.index + 1,
      count: p.steps.length,
      original: s.ask,
      ask: g.confirm ? "为什么可以这样做？" : s.ask,
      decision: g.confirm ? s.yes : null,
      choices: safe((g.confirm ? sets.confirm : sets.guide)[g.index]),
      help: g.help,
      hint: g.cue || (g.help >= 1 ? s.hint : null),
      small: g.help >= 2 ? s.small || s.hint : null,
      demo: g.help >= 3 ? s.yes : null,
      feedback: g.guideFeedback,
    };
    if (stage === 1) return view;
  }
  if (!g.skipped || g.caught) view.solution = { answer: p.answer, details: p.details };
  if (view.solution && p.verified) view.experiment = { kind: p.kind, params: p.params };
  view.draft = draftRows(p, g.bug);
  if (g.caught) view.correction = p.steps[g.bug].why;
  view.selected = g.selected;
  if (g.selected !== undefined) view.reasons = safe(sets.reasons);
  if (g.located) view.repairs = safe(sets.repair);
  if (g.caught) {
    view.repair = p.steps[g.bug].yes;
    if (p.kind === "garden" && g.bug === 0) view.repair = "y = " + view.repair;
    if (p.kind === "profit" && g.bug === 0) view.repair = "n = " + view.repair;
    if (p.kind === "balance" && p.params.inside !== undefined && g.bug === 0)
      view.repair += " = " + p.params.c;
    view.replay = p.steps.slice(g.bug + 1).map((s) => s.yes);
  }
  if (stage < 3) return view;
  if (!g.picked) {
    view.exam = publicExam(r, safe);
    if (g.finished) view.outcome = outcome(r);
    return view;
  }
  view.variant = { text: p.variant.rawProblem, choices: safe(sets.variant), picked: g.picked };
  if (g.picked) view.rules = safe(sets.rules);
  if (g.finished) {
    view.outcome = outcome(r);
    view.demo =
      p.variant.steps.map((s) => s.yes).join(" → ") + "。" + p.variant.details + " 答案：" + p.variant.answer;
    view.rule = p.steps.at(-1).why;
    view.change = p.change;
    view.mutation = g.mutation;
  }
  return view;
}
function draftRows(p, bug) {
  // Use symbols for intermediate results, so a wrong first line doesn't create a second error.
  return p.steps.map((s, i) => {
    let ask = s.ask,
      text = i === bug ? s.no : s.yes;
    const q = p.params || {};
    if (p.kind === "balance" && q.inside !== undefined && i === 0) {
      ask = "展开左边";
      text += " = " + q.c;
    }
    if (p.kind === "profit") {
      if (i === 0) {
        ask = "降价 x 元后的销量 n";
        text = "n = " + text;
      }
      if (i === 1) {
        ask = "用销量 n 表示总利润";
        text = i === bug ? "40(20 + 2x) = 40n" : "(40 − x)n";
      }
    }
    if (p.kind === "garden") {
      if (i === 0) {
        ask = "把靠墙边记为 y";
        text = "y = " + text;
      }
      if (i === 1 && bug !== 1) text = "xy = " + q.s;
      if (i === 2 && bug !== 2) text = "0 < y ≤ " + q.w;
    }
    if (p.kind === "road" && i === 1 && bug !== 1) text = "平移后的长 × 平移后的宽";
    if (p.kind === "growth" && i === 1 && bug !== 1) text = "三月销量 = 二月销量 × (1 + x)";
    return { ask, text };
  });
}
export function outcome(r) {
  const g = r.progress;
  if (!r.payload.verified || r.exam?.v.verified === false) return "AI 参考";
  if (!g.finished) return "尚未掌握";
  return g.maxHelp >= 3 ? "示范后完成" : g.maxHelp || g.missed.length ? "提示后完成" : "独立完成";
}
export function advance(r, body) {
  const { progress: g, payload: p, stage, sets } = r;
  const { action, id } = body;
  const current = p.steps[g.index];
  const pick = (list) => {
    const opt = list.find((o) => o.id === id);
    requireInput(opt);
    return opt.correct;
  };
  const retry = (message, point) => {
    g.feedback = message;
    if (!g.missed.includes(point)) g.missed.push(point);
  };
  const assist = () => {
    g.cue = null;
    g.help = Math.min(3, g.help + 1);
    g.maxHelp = Math.max(g.maxHelp, g.help);
    if (g.help === 3) g.confirm = true;
  };
  const guiding = stage === 1 || (g.skipped && current);
  const reviewing = g.skipped && (action === "guide" || action === "hint");
  const previous = reviewing ? { feedback: g.feedback, missed: g.missed.slice(), maxHelp: g.maxHelp } : null;
  g.feedback = "";
  if (stage === 0 && action === "bet") {
    requireInput([0, 1, 2].includes(body.index));
    g.choice = body.index;
    r.stage = 1;
  } else if (stage === 1 && action === "skip") {
    g.skipped = true;
    r.stage = 2;
  } else if (guiding && action === "hint") {
    if (body.question) g.cue = body.cue;
    else assist();
    g.maxHelp = Math.max(g.maxHelp, 1);
  } else if (guiding && action === "guide") {
    if (!pick((g.confirm ? sets.confirm : sets.guide)[g.index])) {
      retry("再换个角度看看。", current.why);
      assist();
    } else if (!g.confirm) {
      g.confirm = true;
    } else {
      g.index++;
      g.cue = null;
      g.confirm = false;
      g.help = 0;
      if (g.index === p.steps.length && stage === 1) r.stage = 2;
    }
  } else if (stage === 2 && action === "line" && !g.located) {
    requireInput(Number.isInteger(body.index) && body.index >= 0 && body.index < p.steps.length);
    g.selected = body.index;
  } else if (stage === 2 && action === "reason" && g.selected !== undefined && !g.located) {
    const yes = pick(sets.reasons);
    g.bugAttempts++;
    if (g.selected !== g.bug) retry("这一行成立，再看看其他行。", p.steps[g.bug].why);
    else if (!yes) retry("位置找到了，再想想该用哪条理由来纠正我。", p.steps[g.bug].why);
    else g.located = true;
  } else if (stage === 2 && action === "repair" && g.located && !g.caught) {
    if (pick(sets.repair)) g.caught = true;
    else retry("这个改法还没有解决刚才的问题。", p.steps[g.bug].why);
  } else if (stage === 2 && action === "next") {
    requireInput(!g.skipped || g.caught, "先帮小阶修正草稿，再出题吧。");
    r.stage = 3;
  } else if (
    stage === 3 &&
    ["challenge", "confirm-challenge"].includes(action) &&
    !r.exam &&
    !g.picked &&
    !g.finished
  ) {
    setExam(r, body, options);
  } else if (stage === 3 && action === "teach" && r.exam && !g.finished) {
    teach(r, body.selectedRuleIds, retry);
  } else if (stage === 3 && action === "predict" && !g.picked && !r.exam) {
    if (pick(sets.variant)) g.picked = id;
    else retry(p.variant.steps.at(-1).hint, p.variant.steps.at(-1).why);
  } else if (stage === 3 && action === "verify" && g.picked && !g.finished) {
    const ids = body.selectedRuleIds;
    requireInput(Array.isArray(ids) && ids.length && ids.every((id) => sets.rules.some((o) => o.id === id)));
    if (sets.rules.every((o) => ids.includes(o.id) === o.correct)) g.finished = true;
    else
      retry(
        sets.rules.some((o) => ids.includes(o.id) && !o.correct)
          ? "有一条提醒会让我想错，再检查一下。"
          : "还有一条重要依据，帮我补上吧。",
        p.variant.steps.at(-1).why,
      );
  } else if (stage === 3 && action === "mutate" && g.finished && !r.exam) {
    const res = changedLesson(p, body.value);
    requireInput(res, "这个改动目前无法独立验算。请在指定范围内输入整数。", 422);
    g.mutation = { ...res, value: body.value };
  } else requireInput(false);
  if (reviewing) {
    g.guideFeedback = g.feedback;
    g.feedback = previous.feedback;
    if (g.finished) Object.assign(g, previous);
  }
  r.version++;
}
