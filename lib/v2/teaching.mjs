import { changedLesson } from "./daily-puzzles.mjs";
import { requireInput } from "./orchestrator.mjs";

import { safeExperiment } from "./exploration.mjs";
import { authoring, reflection, visibleForecast } from "./forecast.mjs";
import { ideas, modes, goals, currentLesson, invitation } from "./rewrite.mjs";
// The question and the grading rubric always come from the server, never from the editor.
function lesson(p, body) {
  if (!p.verified) {
    requireInput(body.value === undefined && body.start === undefined, "这道参考题暂时不能改条件。", 422);
    return p.variant;
  }
  const v = changedLesson(p, body.value, body.start);
  requireInput(v, "请检查参数范围，销量必须逐月增加。", 422);
  return v;
}
function statement(v, done = false) {
  return {
    text: v.rawProblem,
    experiment: done && v.params && !v.minWidth ? { kind: v.kind, params: v.params } : safeExperiment(v),
  };
}
export function preview(r, body) {
  requireInput(r.stage === 3 && !r.exam && !r.progress.picked && !r.progress.finished);
  return statement(lesson(r.payload, body));
}
const num = (x) => Number(x.toFixed(5));

// A counterexample is attached to the actual false rule, not to its shuffled position.
function stumblingBlock(v) {
  const p = v.params || {};
  const last = v.steps.length - 1;
  const s = v.steps[last];
  if (v.trap)
    return ["我先试了题目里这一步。", `${v.steps[0].ask}我写的「${v.steps[0].no}」能用吗？`, v.conflict, 0];
  const defaults = [
    `我在想，${s.ask}`,
    `我想用「${s.no}」，这样行吗？`,
    `如果按「${s.no}」走，和这条线索对得上吗？${s.small || s.hint}`,
  ];
  switch (v.kind) {
    case "growth": {
      const total = (p.end - p.start) / p.start;
      const trial = p.start * (1 + total / 2) ** 2;
      return [
        `从 ${p.start} 本到 ${p.end} 本，两个月一共增长了约 ${num(total * 100)}%。`,
        `平均分成两个月，每个月增长 ${num(total * 50)}%，这样算行吗？`,
        `按这个增长率连续乘两次，三月会卖出约 ${num(trial)} 本，超过了题目的 ${p.end} 本。第二个月该以哪个月为基数？`,
        1,
      ];
    }
    case "angles":
      return [
        "我把这三个角拼成了一个平角。",
        "最大角也要把全部份数都算进去吗？",
        "这样最大角就占满了 180°，另外两个角还有位置吗？",
      ];
    case "profit":
      if (p.target >= 1250)
        return [
          `我想把日利润提高到 ${p.target} 元，打算一直降价。`,
          "卖得越多，利润就一定越高吗？",
          "降价 10 元时，卖 40 件能赚 1200 元。降价 30 元时，卖 80 件却只赚 800 元。我漏看了哪个量？",
          1,
        ];
      return [
        `我在比较每天赚 ${p.target} 元的调价方案。`,
        "要是单件赚得更多，清库存就一定更快吗？",
        "比如一天卖 20 件和 30 件，剩下 60 件库存时，单件赚得多就一定先卖完吗？",
      ];
    case "road":
      return [
        "我把两条小路移到了边上。",
        "只要路宽大于零，就一定能放下吗？",
        `若路宽超过 ${Math.min(p.w, p.h)} 米，草坪短边减去路宽反而为负了，这样还能画出来吗？`,
      ];
    case "garden":
      if (v.minWidth)
        return [
          `题里写了“宽至少 ${v.minWidth} 米”。我核对了面积，还把靠墙边和 ${p.w} 米的墙比了比。`,
          "以后遇到这种题，我都只查这两项就行吗？",
          `就算能靠上 ${p.w} 米的墙，宽比 ${v.minWidth} 米短一点，你加的那条要求还满足吗？`,
        ];
      return [
        `篱笆只围三条边，我列了面积关系，还没用到 ${p.w} 米的墙长。`,
        "算出的宽只要是正数就能用吗？",
        `比如宽取 ${p.l} 米，两条宽就用了 ${2 * p.l} 米，已经超过篱笆总长。还要检查哪段边？`,
      ];
    case "curve":
      return [
        "我想用判别式看看图像和横轴的交点。",
        "如果只碰到横轴一次，也算有实数根吗？",
        "比如 x² = 0，判别式等于 0，代入 x = 0 却能成立。为什么会漏掉它？",
      ];
    case "balance":
      if (p.a === 1)
        return [
          "我把常数移开了。",
          "只看结果的正负，就能确定算对了吗？",
          "试试 x + 1 = 3，代入两个不同的正数，它们都能成立吗？",
        ];
      return [
        `右边是 ${p.c}，我想把左边的 x 单独留下来。`,
        "要消掉乘在 x 前面的系数，我把它减掉好吗？",
        "试试 3x = 12。两边减 3 后，左边还是 3x − 3，怎么才能只剩一个 x？",
      ];
    case "axis":
      return [
        "我准备在数轴上标出端点。",
        "端点是不是一律画成空心的？",
        "比如 x ≤ 2，代入 2 是成立的。始终画空心点会漏掉什么？",
      ];
    case "dice":
      return [
        `我把骰子分成红蓝两颗，圈出点数和为 ${p.sum} 的结果。`,
        "只要点数和相同，就都算同一种结果吗？",
        "红 2 蓝 3 和红 3 蓝 2 的和一样，可红骰子明明变了。该怎么计数？",
      ];
    case "area":
      return [
        `我画出了同底等高的长方形，高也是 ${p.h} 厘米。`,
        "直接用长方形的面积可以吗？",
        "沿着长方形的对角线剪开，能得到两个一样大的三角形。如果每个都占整张纸，怎么拼回去？",
      ];
    case "line":
      return [
        `我把横坐标 ${p.x} 放进了函数式。`,
        "代入的时候，常数项也要变号吗？",
        "试试 y = x + 2，代入 x = 0，原式是 2，变号却得到 −2。到底替换了谁？",
      ];
    case "percent":
      return [
        "涨价和降价写的是同一个百分数。",
        "我想把两次变化抵消，行不行？",
        "100 元涨 10% 后是 110 元，再降 10% 要减 11 元。两次变动的钱数一样吗？",
      ];
    case "ratio":
      return [
        "我想去掉分母，把比例变成等式。",
        "只乘左边是不是也可以？",
        "试试 2 = 2，只在左边乘 3 就变成 6 = 2，等号还成立吗？",
      ];
    case "quad": {
      const delta = p.b * p.b - 4 * p.a * p.c;
      if (delta < 0)
        return [
          "我准备开平方。",
          "遇到负数，把负号擦掉再开平方可以吗？",
          "比如 x² = −4，去掉负号后算出的 2，平方会等于 −4 吗？",
        ];
      if (delta === 0)
        return [
          "我看见求根公式里有一个 ±。",
          "写了两个符号，就一定会得到两个不同的值吗？",
          "比如 5 + 0 和 5 − 0，能在数轴上标出两个不同的点吗？",
        ];
      return [
        "我准备先看判别式，再决定怎样开平方。",
        "开平方的时候，只取正的那个值就行吗？",
        "比如 x² = 4，代入 −2 也能成立。只取正值会漏掉什么？",
      ];
    }
    default:
      return defaults;
  }
}
export function setExam(r, body, options) {
  const p = r.payload,
    v = body.action === "confirm-challenge" ? r.proposal?.v : lesson(p, body);
  requireInput(v);
  requireInput(
    body.action === "confirm-challenge" ||
      !p.verified ||
      body.value !== p.params[p.change.key] ||
      (body.start !== undefined && body.start !== p.params.start),
    "换一个和原题不同的条件吧。",
    422,
  );
  const [thought, doubt, conflict, focus = v.steps.length - 1] = stumblingBlock(v);
  const steps = [v.trap ? v.steps.at(-1) : v.steps[0], v.steps[focus]];
  const good = steps.map((s) => s.why);
  let bad = steps[1].misconception;
  if (v.kind === "growth") {
    good[0] = "先把本月销量写成上月销量乘以增长因子";
    good[1] = "第二次增长要以二月的销量为基数";
    bad = "两个月的增长率直接相加就是总增长率";
  }
  if (v.kind === "profit" && v.params.target >= 1250) {
    good[1] = "单件利润和销量同时变化，要检查总利润的上限";
    bad = "销量增加，总利润就一定上升";
  }
  const rules = options(...good, bad);
  for (const rule of rules) {
    rule.part = good.indexOf(rule.label);
    rule.correct = rule.part >= 0;
  }
  const creation = authoring(r, v, body);
  const goal = body.action === "confirm-challenge" ? r.proposal?.goal : undefined;
  delete r.proposal;
  r.exam = {
    creation,
    v,
    goal,
    thought,
    doubt,
    conflict: v.conflict || conflict,
    focus,
    rules,
    learned: [],
    attempts: 0,
    stalled: 0,
  };
}
export function teach(r, ids, retry) {
  const x = r.exam;
  requireInput(
    Array.isArray(ids) &&
      ids.length > 0 &&
      new Set(ids).size === ids.length &&
      ids.every((id) => x.rules.some((s) => s.id === id)),
  );
  const chosen = x.rules.filter((s) => ids.includes(s.id) && !x.learned.includes(s.id));
  requireInput(chosen.length, "请再给小阶一条提醒。");
  const mistake = chosen.some((s) => s.part < 0);
  const before = x.learned.length;
  // Never learn both rules from an indiscriminate select-all.
  if (!mistake || (before === 0 && chosen.length < 3))
    x.learned.push(...chosen.filter((s) => s.part >= 0).map((s) => s.id));
  x.attempts++;
  x.stalled = before === x.learned.length ? x.stalled + 1 : 0;
  const missing = x.rules.find((s) => s.part >= 0 && !x.learned.includes(s.id));
  if (!mistake && !missing) {
    r.progress.finished = true;
    return;
  }
  const pending =
    x.v.steps[!mistake && missing?.part === 0 ? (x.v.trap ? x.v.steps.length - 1 : 0) : x.focus];
  let message = mistake ? x.conflict : `这一条我记住了。还有个地方不明白，${pending.ask}`;
  if (!mistake && x.v.kind === "growth")
    message =
      missing.part === 1
        ? "我写出了二月销量。三月再增长时，应该拿哪个月作起点？"
        : "我知道要逐月更新了。那第一次变化，要不要保留原来的销量？";
  if (!mistake && x.v.kind === "garden")
    message =
      missing.part === 1
        ? x.v.minWidth
          ? "新加的下限和原来的墙长各限制哪条边？"
          : "列好面积关系后，只要算出了正数，我就能照着围吗？"
        : "我知道要检查墙长了。可篱笆要分给几条边？";
  if (mistake) retry(message, x.v.steps[x.focus].why);
  else r.progress.feedback = message;
  x.tip = x.stalled >= 2 ? pending.small || pending.hint : null;
}
function applied(x) {
  const v = x.v,
    p = v.params || {};
  const actions = {
    growth: [`我先写二月销量，${p.start} × (1 + x)。`, `我改用二月销量 × (1 + x) 对照三月的 ${p.end} 本。`],
    garden: [
      `两段宽一共用 2x 米，我把剩下的 ${p.l} − 2x 米当成长。`,
      v.minWidth
        ? `我会同时检查宽至少为 ${v.minWidth} 米，长不超过 ${p.w} 米。`
        : `我会把每个候选方案的长和 ${p.w} 米的墙比较。`,
    ],
    profit: [
      "每少赚 x 元，我把销量改成 20 + 2x 件。",
      p.target >= 1250
        ? "我把单件利润和销量相乘，再检查这个乘积的上限。"
        : "我会比较符合目标的各个方案一天能卖几件。",
    ],
    road: [
      "我把两条路都平移到边缘，再看剩下的长和宽。",
      `我会检查路宽有没有超过短边 ${Math.min(p.w, p.h)} 米。`,
    ],
    quad: ["我先把三个系数带进 b² − 4ac。", "我会先看判别式的符号，再检查开平方有没有漏掉分支。"],
  };
  return x.rules
    .filter((q) => x.learned.includes(q.id))
    .sort((a, b) => a.part - b.part)
    .map(
      (q) =>
        actions[v.kind]?.[q.part] ||
        "按你的提醒，我这一步改成「" +
          v.steps[q.part ? x.focus : v.trap ? v.steps.length - 1 : 0].yes +
          "」。",
    );
}
export function publicExam(r, safe) {
  const p = r.payload,
    x = r.exam;
  if (!x) {
    const editor = { phase: "edit", goals: goals(p), modes, invitation: invitation(r) };
    const draft = (v) => ({
      ...editor,
      ideas: ideas(v, r),
      forecast: visibleForecast(v, p),
      ...statement(v),
    });
    if (r.proposal) {
      const { v, mode, request } = r.proposal;
      return {
        ...draft(v),
        proposal: { mode, request },
        verified: !!p.verified && v.verified,
      };
    }
    if (!p.verified) return { ...draft(currentLesson(r, {})), verified: false };
    const value = r.suggestion ?? p.change.next;
    const v = currentLesson(r, { value });
    return {
      ...draft(v),
      verified: true,
      change: { ...p.change, next: value },
    };
  }
  const { v, thought, doubt, learned, tip, attempts } = x;
  const question = {
    applied: applied(x),
    goal: x.goal,
    ...statement(v, r.progress.finished),
    verified: !!p.verified && v.verified !== false,
  };
  if (!r.progress.finished)
    return { phase: "teach", ...question, thought, doubt, learned, tip, attempts, rules: safe(x.rules) };
  let lines = v.steps.map((s) => s.yes);

  if (v.kind === "growth") {
    const { start, end } = v.params,
      mid = Math.sqrt(start * end);
    lines = [`${start}(1 + x)² = ${end}`];
    if (Number.isInteger(mid))
      lines.push(
        `1 + x = ${num(mid / start) * start === mid ? num(mid / start) : mid + "/" + start}`,
        `验算　${start} → ${mid} → ${end} 本`,
      );
    else lines.push("按相同比例增长时，二月销量不是整数。");
  }
  if (v.kind === "profit") {
    const t = v.params.target;
    lines = [
      `(40 − x)(20 + 2x) = ${t}`,
      "每天的利润是 1250 − 2(x − 15)² 元",
      t > 1250
        ? `最高只能赚 1250 元，比目标少 ${t - 1250} 元。`
        : t === 1250
          ? "只有平方项等于零时才达到目标。"
          : "利润相同时，选择销量更高的可行方案。",
    ];
  }
  if (v.kind === "quad") {
    const { a, b, c } = v.params,
      d = b * b - 4 * a * c;
    lines = [
      `Δ = (${b})² − 4 × (${a}) × (${c}) = ${d}`,
      d < 0
        ? "判别式小于零，实数范围内无法开平方。"
        : d === 0
          ? "判别式为零，两个根重合。"
          : "判别式大于零，保留正负两个分支。",
    ];
  }
  return {
    phase: "done",
    reflection: reflection(r),
    ...question,
    lines,
    details: v.details,
    answer: v.answer,
    insight: x.rules.find((s) => s.part === 1).label,
  };
}
