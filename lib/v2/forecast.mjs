import { verifyQuadratic, formatNumber as fmt } from "./math-verifier.mjs";
import { requireInput } from "./orchestrator.mjs";

// Outcomes and reasons stay on the server until the student finishes teaching.
// In particular, a prediction is never an answer to a guide or a mastery event.
const unsure = "还不确定";
const plan = (question, choices, index, explanation) => ({ question, choices, index, explanation });
const count = (question, n, explanation) => plan(question, ["没有", "一种", "两种"], n, explanation);
const change = (question, delta, explanation) =>
  plan(question, ["变小", "不变", "变大"], Math.sign(delta) + 1, explanation);
const sign = (question, n, explanation) =>
  plan(question, ["负数", "零", "正数"], Math.sign(n) + 1, explanation);

function widths({ l, w, s }, minX) {
  return verifyQuadratic(2, -l, s, {
    xPositive: true,
    minX,
    wallConstraint: { fenceLength: l, wallLength: w },
  }).validRoots;
}
function garden(v, original) {
  const p = v.params;
  const valid = widths(p, v.minWidth);
  let effect;
  if (v.minWidth) {
    const prior = widths(p);
    const removed = prior.filter((x) => !valid.includes(x)).map(fmt);
    effect = removed.length
      ? `加上“宽至少 ${v.minWidth} 米”后，宽为 ${removed.join("、")} 米的方案被排除了，${prior.length} 种围法剩下 ${valid.length} 种。`
      : `满足面积和墙长要求的围法原有 ${prior.length} 种。宽至少 ${v.minWidth} 米这条限制没有再排除方案。`;
  } else if (
    original?.kind === "garden" &&
    original.params.l === p.l &&
    original.params.s === p.s &&
    original.params.w !== p.w
  ) {
    const before = widths(original.params).length;
    effect =
      `墙从 ${original.params.w} 米改为 ${p.w} 米，` +
      (before === valid.length
        ? `可行围法仍有 ${before} 种。只有靠墙边超过墙长时，方案才会被排除。`
        : `可行围法从 ${before} 种变成 ${valid.length} 种。靠墙边能不能放下，决定了哪些方案能保留。`);
  } else effect = `篱笆、面积和 ${p.w} 米的墙一起限定了可行的边长，共有 ${valid.length} 种围法。`;
  return count("这次有几种可行的围法？", valid.length, effect);
}

export function forecast(v, original) {
  if (v.forecast) return v.forecast;
  const p = v.params;
  const old = original?.kind === v.kind ? original?.params : null;
  switch (v.kind) {
    case "garden":
      return garden(v, original);
    case "profit": {
      const n = verifyQuadratic(2, -60, p.target - 800, { xNonNegative: true, maxX: 40 }).validRoots.length;
      return count(
        "先不比清库存速度，有几种调价方案能达到目标？",
        n,
        `目标是每天赚 ${p.target} 元，最高日利润是 1250 元。` +
          [
            "这个目标超过了上限。",
            "只有一种方案达到这个上限。",
            "两种方案都能达标，清库存的要求才决定选哪种。",
          ][n],
      );
    }
    case "quad": {
      const d = p.b ** 2 - 4 * p.a * p.c;
      return plan(
        "这次有几个不同的实数根？",
        ["没有", "一个", "两个"],
        Math.sign(d) + 1,
        `这道方程的判别式为 ${d}。` +
          (d < 0
            ? "实数的平方不能是负数。"
            : d === 0
              ? "加零和减零得到同一个根。"
              : "开平方的两个分支给出了不同的根。"),
      );
    }
    case "growth": {
      const b = Math.sqrt(p.start * p.end);
      return plan(
        "按题中的增长要求，二月能卖出整本数吗？",
        ["能", "不能"],
        Number(!Number.isInteger(b)),
        `一月 ${p.start} 本、三月 ${p.end} 本，二月的本数平方要等于 ${p.start * p.end}。` +
          (Number.isInteger(b) ? `刚好是 ${b} 的平方。` : "它不是完全平方数，四舍五入会改变增长率。"),
      );
    }
    case "dice": {
      const ways = (s) => 6 - Math.abs(7 - s);
      if (old)
        return change(
          "和原题比，掷出目标点数和的概率会怎样变？",
          ways(p.sum) - ways(old.sum),
          `点数和从 ${old.sum} 改成 ${p.sum}，对应的有序数对从 ${ways(old.sum)} 组变为 ${ways(p.sum)} 组，总数仍是 36 组。`,
        );
      return plan(
        "目标点数和能由两颗相同点数的骰子凑出吗？",
        ["能", "不能"],
        p.sum % 2,
        "两颗骰子的点数相同时，和一定是偶数。",
      );
    }
    case "line":
      return sign(
        "这次的函数值是正数、负数还是零？",
        p.a * p.x + p.b,
        `横坐标是 ${p.x}，一次项变成 ${p.a * p.x}，还要算上常数项 ${p.b}。`,
      );
    case "balance":
      return sign(
        "这次方程的解是正数、负数还是零？",
        (p.c - p.b) / p.a,
        `等式化简后，${p.a}x 等于 ${p.c - p.b}，系数的正负也影响解的符号。`,
      );
    case "area":
      if (old && old.base === p.base)
        return change(
          "和原题比，三角形的面积会怎样变？",
          p.h - old.h,
          `底边仍是 ${p.base} 厘米，高从 ${old.h} 厘米改为 ${p.h} 厘米。顶点沿平行线移动不会改变这个高。`,
        );
      return plan(
        "顶点沿平行线移动，面积会变吗？",
        ["会", "不会"],
        1,
        `移动时底边和 ${p.h} 厘米的高都不变。`,
      );
    case "angles": {
      const sum = p.a + p.b + p.c,
        max = Math.max(p.a, p.b, p.c);
      return plan(
        "最大角会是哪一种角？",
        ["锐角", "直角", "钝角"],
        Math.sign(2 * max - sum) + 1,
        `最大角占 ${sum} 份中的 ${max} 份，和总份数的一半比较就能判断角的类型。`,
      );
    }
    case "axis":
      return plan(
        "数轴上的端点能取到吗？",
        ["能", "不能"],
        Number(!"≥≤".includes(p.op)),
        `题中的符号是“${p.op}”。同除以非零数后，是否允许相等并不会改变。`,
      );
    case "ratio":
      return plan(
        "这次比例中的未知数是整数吗？",
        ["是", "不是"],
        Number((p.a * p.c) % p.b !== 0),
        `比较 ${p.a * p.c} 能不能被 ${p.b} 整除，就能检验算出的比值。`,
      );
    case "road":
      return plan(
        "留出题中面积后，两条路能有正的宽度吗？",
        ["能", "不能"],
        Number(p.s >= p.w * p.h),
        `原草坪有 ${p.w * p.h} 平方米。修有宽度的小路后，剩余面积必须比它小。`,
      );
    case "percent":
      return plan(
        "两次调价后，和原价相比呢？",
        ["更便宜", "一样", "更贵"],
        0,
        `两次都是 ${p.p}%，但降价用的是涨后的价格，减掉的钱更多。`,
      );
    case "curve":
      return plan(
        "去掉“一元二次”的要求，允许的参数范围会变吗？",
        ["会", "不会"],
        0,
        "当 k 为 1 时，二次项消失，剩余的一次方程仍然有实根。",
      );
    default:
      // Older AI lessons have no reviewed prediction. Do not manufacture a verdict.
      return plan(
        "你猜小阶最容易卡在哪里？",
        ["看懂条件", "列出关系", "检验结果"],
        null,
        `小阶刚才卡在了这一步：“${v.steps.at(-1).ask}”`,
      );
  }
}

export function visibleForecast(v, original) {
  const { question, choices } = forecast(v, original);
  return { question, choices: [...choices, unsure] };
}

export function authoring(r, v, body) {
  const proposal = body.action === "confirm-challenge" && r.proposal;
  const prediction = body.prediction;
  requireInput(
    prediction === undefined || visibleForecast(v, r.payload).choices.includes(prediction),
    "题目已经改变，请重新选择预测。",
    422,
  );
  return {
    mode: proposal ? proposal.mode : r.payload.verified ? "改数字" : "建议题",
    source: proposal ? proposal.source : r.payload.verified ? "numbers" : "variant",
    prediction,
  };
}

export function reflection(r) {
  const { v, creation } = r.exam;
  if (!creation) return;
  const { choices, index, explanation } = forecast(v, r.payload);
  const picked = creation.prediction;
  const expected = choices[index];
  const reference = !r.payload.verified || v.verified === false;
  let comparison;
  if (picked === unsure) comparison = "刚才还不确定，现在来看看依据。";
  else if (picked && expected)
    comparison =
      picked === expected
        ? `你预测“${picked}”，和${reference ? "参考推演" : "验算结果"}一致。`
        : `你预测“${picked}”，${reference ? "参考推演" : "验算结果"}是“${expected}”。`;
  else if (picked) comparison = `你猜我会卡在“${picked}”。`;
  return { mode: creation.mode, comparison, explanation, reference };
}
