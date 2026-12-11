import { evaluate } from "mathjs";
import { MUTATION_STATUSES } from "./types.mjs";

const EPS = 1e-6;

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function formatNumber(n) {
  if (!Number.isFinite(n)) return "无定义";
  if (Math.abs(n) < 1e-9) return "0";
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) < 1e-6) return String(rounded);
  for (let q = 2; q <= 24; q++) {
    const p = Math.round(n * q);
    if (Math.abs(n - p / q) < 1e-6) {
      const g = gcd(p, q);
      return `${p / g}/${q / g}`;
    }
  }
  return Number(n.toFixed(3)).toString();
}

/**
 * 1. Spec Section 5.1: verifyQuadratic(a, b, c, constraints)
 * Explicitly checks a = 0 degeneration, Delta = b^2 - 4ac, and applies real-world
 * constraints (x > 0, L - 2x <= wallLength, x < maxX, integerOnly, goal preference).
 */
export function verifyQuadratic(a, b, c, constraints = {}) {
  const A = Number(a);
  const B = Number(b);
  const C = Number(c);
  if (![A, B, C].every(Number.isFinite)) {
    return {
      status: MUTATION_STATUSES.NO_SOLUTION,
      discriminant: null,
      rawRoots: [],
      validRoots: [],
      formattedValidRoots: [],
      rejectedReasons: ["方程系数必须是有效实数。"]
    };
  }

  // Explicit a = 0 degeneration check
  if (Math.abs(A) < 1e-9) {
    if (Math.abs(B) < 1e-9) {
      return {
        status: Math.abs(C) < 1e-9 ? MUTATION_STATUSES.DEGENERATE : MUTATION_STATUSES.NO_SOLUTION,
        discriminant: null,
        rawRoots: [],
        validRoots: [],
        formattedValidRoots: [],
        rejectedReasons: [
          Math.abs(C) < 1e-9
            ? "a = 0, b = 0, c = 0 退化为恒等式 0 = 0（无穷多解）。"
            : `a = 0, b = 0 而 c = ${formatNumber(C)} ≠ 0，方程矛盾无解。`
        ]
      };
    }
    const linearRoot = -C / B;
    return {
      status: MUTATION_STATUSES.DEGENERATE,
      discriminant: null,
      rawRoots: [linearRoot],
      validRoots: [linearRoot],
      formattedValidRoots: [formatNumber(linearRoot)],
      rejectedReasons: [`二次项系数 a = 0，方程退化为一次方程，仅有唯一根 x = ${formatNumber(linearRoot)}。`]
    };
  }

  const discriminant = B * B - 4 * A * C;
  if (discriminant < -1e-9) {
    return {
      status: MUTATION_STATUSES.NO_SOLUTION,
      discriminant: Number(discriminant.toFixed(4)),
      rawRoots: [],
      validRoots: [],
      formattedValidRoots: [],
      rejectedReasons: [`判别式 Δ = b² - 4ac = ${formatNumber(discriminant)} < 0，无实数根。`]
    };
  }

  const rawRoots = Math.abs(discriminant) <= 1e-9
    ? [-B / (2 * A)]
    : [(-B - Math.sqrt(discriminant)) / (2 * A), (-B + Math.sqrt(discriminant)) / (2 * A)].sort((u, v) => u - v);

  const validRoots = [];
  const rejectedReasons = [];

  for (const x of rawRoots) {
    let reason = "";
    if (constraints.xPositive && x <= 1e-9) {
      reason = `x = ${formatNumber(x)} ≤ 0（不满足正数条件）`;
    } else if (constraints.xNonNegative && x < -1e-9) {
      reason = `x = ${formatNumber(x)} < 0（不能为负）`;
    } else if (Number.isFinite(constraints.minX) && x < constraints.minX - 1e-9) {
      reason = `x = ${formatNumber(x)} < 下限 ${formatNumber(constraints.minX)}`;
    } else if (Number.isFinite(constraints.maxX) && x >= constraints.maxX - 1e-9) {
      reason = `x = ${formatNumber(x)} 超出边界上限 ${formatNumber(constraints.maxX)}`;
    } else if (constraints.wallConstraint) {
      const { fenceLength: L, wallLength: W } = constraints.wallConstraint;
      const parallel = L - 2 * x;
      if (parallel <= 1e-9) {
        reason = `x = ${formatNumber(x)} 时靠墙边 = ${formatNumber(parallel)} ≤ 0`;
      } else if (parallel > W + 1e-9) {
        reason = `x = ${formatNumber(x)} 时靠墙边长 = ${formatNumber(L)} - 2×${formatNumber(x)} = ${formatNumber(parallel)} 米 > 墙长 ${formatNumber(W)} 米`;
      }
    } else if (constraints.minUnitProfit) {
      const { baseProfit, minProfit } = constraints.minUnitProfit;
      const unitP = baseProfit - x;
      if (unitP < minProfit - 1e-9) {
        reason = `x = ${formatNumber(x)} 时单件盈利仅 ${formatNumber(unitP)} 元 < 要求 ${formatNumber(minProfit)} 元`;
      }
    } else if (constraints.integerOnly && Math.abs(x - Math.round(x)) > 1e-5) {
      reason = `x = ${formatNumber(x)} 不是整数`;
    }

    if (reason) rejectedReasons.push(reason);
    else validRoots.push(x);
  }

  // Optional goal selector (e.g. "尽快减少库存" prefers larger discount x)
  if (validRoots.length > 1 && constraints.selectPreference === "max") {
    const kept = validRoots[validRoots.length - 1];
    const dropped = validRoots.slice(0, -1);
    rejectedReasons.push(`按现实目标优先选更大值：舍去 ${dropped.map(formatNumber).join("、")}，保留 x = ${formatNumber(kept)}`);
    validRoots.splice(0, validRoots.length, kept);
  } else if (validRoots.length > 1 && constraints.selectPreference === "min") {
    const kept = validRoots[0];
    const dropped = validRoots.slice(1);
    rejectedReasons.push(`按现实目标优先选更小值：舍去 ${dropped.map(formatNumber).join("、")}，保留 x = ${formatNumber(kept)}`);
    validRoots.splice(0, validRoots.length, kept);
  }

  let status;
  if (!validRoots.length) {
    status = MUTATION_STATUSES.NO_SOLUTION;
  } else if (rejectedReasons.length > 0) {
    status = MUTATION_STATUSES.REALITY_FILTERED;
  } else if (validRoots.length === 1) {
    status = MUTATION_STATUSES.VALID_UNIQUE;
  } else {
    status = MUTATION_STATUSES.VALID_MULTIPLE;
  }

  return {
    status,
    discriminant: Number(discriminant.toFixed(4)),
    rawRoots,
    validRoots,
    formattedValidRoots: validRoots.map(formatNumber),
    rejectedReasons
  };
}

/**
 * 2. Spec Section 5.2: verifyEquationSubstitution(lhsExpr, rhsExpr, candidateRoot)
 * Uses mathjs to check |LHS - RHS| < 1e-6 and validates denominators & radicals.
 */
export function verifyEquationSubstitution(
  lhsExpr,
  rhsExpr,
  candidateRoot,
  { variable = "x", denominatorExprs = [], sqrtExprs = [] } = {}
) {
  const x = Number(candidateRoot);
  if (!Number.isFinite(x)) {
    return { valid: false, reason: "候选根不是有效实数。" };
  }
  const scope = { [variable]: x };

  try {
    for (const den of denominatorExprs) {
      const val = Number(evaluate(String(den), scope));
      if (!Number.isFinite(val) || Math.abs(val) < EPS) {
        return { valid: false, extraneous: true, reason: `代入 ${variable} = ${formatNumber(x)} 时分母 (${den}) = 0，产生增根！` };
      }
    }
    for (const rad of sqrtExprs) {
      const val = Number(evaluate(String(rad), scope));
      if (!Number.isFinite(val) || val < -EPS) {
        return { valid: false, extraneous: true, reason: `代入 ${variable} = ${formatNumber(x)} 时根号内 (${rad}) = ${formatNumber(val)} < 0，无实数意义！` };
      }
    }
    const lhs = Number(evaluate(String(lhsExpr), scope));
    const rhs = Number(evaluate(String(rhsExpr), scope));
    if (!Number.isFinite(lhs) || !Number.isFinite(rhs)) {
      return { valid: false, extraneous: true, reason: `代入 ${variable} = ${formatNumber(x)} 时表达式无定义（可能分母为 0）。` };
    }
    const diff = Math.abs(lhs - rhs);
    return {
      valid: diff < EPS,
      lhs: Number(lhs.toFixed(6)),
      rhs: Number(rhs.toFixed(6)),
      diff,
      reason: diff < EPS
        ? `验证通过：左边 = ${formatNumber(lhs)}，右边 = ${formatNumber(rhs)}。`
        : `不成立：左边 = ${formatNumber(lhs)} ≠ 右边 = ${formatNumber(rhs)}。`
    };
  } catch (err) {
    return { valid: false, reason: `表达式求值失败：${err.message}` };
  }
}

/**
 * 3. Spec Section 5.3: verifyInequalitySignFlip(multiplier, originalOp)
 */
export function verifyInequalitySignFlip(multiplier, originalOp = ">") {
  const m = Number(multiplier);
  if (!Number.isFinite(m)) return { valid: false, flipped: false, reason: "乘数无效。" };
  if (Math.abs(m) < 1e-9) {
    return { valid: false, degenerate: true, flipped: false, expectedOp: "=", reason: "不等式两边同乘 0 会使不等式退化，失去等价性！" };
  }
  const flipMap = { ">": "<", "<": ">", ">=": "<=", "<=": ">=", "≥": "≤", "≤": "≥" };
  const flipped = m < 0;
  return {
    valid: true,
    flipped,
    expectedOp: flipped ? (flipMap[originalOp] || originalOp) : originalOp,
    reason: flipped
      ? `乘除负数 (${formatNumber(m)}) 时，不等号必须从「${originalOp}」反向为「${flipMap[originalOp] || originalOp}」！`
      : `乘除正数 (${formatNumber(m)}) 时，不等号方向保持「${originalOp}」不变。`
  };
}

/**
 * Helper: Safe mathjs formula evaluation for ValueProbeSandbox verification.
 */
export function evaluateFormula(expr, scope = {}) {
  const val = Number(evaluate(String(expr), scope));
  return Number.isFinite(val) ? val : null;
}

/**
 * Unified A-tier deterministic mutation verifier for POST /api/session/mutate
 */
export function verifySessionMutation({ session, modifiedCondition = "", modifiedParams = {} } = {}) {
  const suggestion = session?.mutationSuggestion || {};
  const kind = suggestion.mutationKind || "generic";
  const base = suggestion.baseParams || {};
  const numFromText = (() => {
    const m = String(modifiedCondition || "").match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  })();

  if (kind === "profit_model") {
    const baseProfit = Number(modifiedParams.baseProfit ?? base.baseProfit ?? 40);
    const baseSales = Number(modifiedParams.baseSales ?? base.baseSales ?? 20);
    const salesStep = Number(modifiedParams.salesStep ?? base.salesStep ?? 2);
    // Check if student asked for "单件至少赚 N 元"
    const minUnitMatch = String(modifiedCondition || "").match(/(?:单件|每件).{0,8}(?:至少|不少于|大于等于|≥)[^\d]{0,4}(\d+(?:\.\d+)?)/u);
    const targetProfit = minUnitMatch
      ? Number(modifiedParams.targetProfit ?? base.targetProfit ?? 1200)
      : Number(modifiedParams.targetProfit ?? numFromText ?? base.targetProfit ?? 1200);
    // (baseProfit - x)(baseSales + salesStep * x) = targetProfit
    // => salesStep*x^2 + (baseSales - baseProfit*salesStep)*x + (targetProfit - baseProfit*baseSales) = 0
    const a = salesStep;
    const b = baseSales - baseProfit * salesStep;
    const c = targetProfit - baseProfit * baseSales;
    const constraints = { xNonNegative: true, maxX: baseProfit };
    if (minUnitMatch) {
      constraints.minUnitProfit = { baseProfit, minProfit: Number(minUnitMatch[1]) };
    }
    const res = verifyQuadratic(a, b, c, constraints);
    return {
      verifierResult: res,
      summary: buildMutationSummary(res, `目标日利润 ${formatNumber(targetProfit)} 元`)
    };
  }

  if (kind === "wall_garden") {
    const L = Number(modifiedParams.fenceLength ?? base.fenceLength ?? 20);
    const W = Number(modifiedParams.wallLength ?? (String(modifiedCondition).includes("墙") ? numFromText : null) ?? base.wallLength ?? 10);
    const S = Number(modifiedParams.area ?? (String(modifiedCondition).includes("面积") ? numFromText : null) ?? base.area ?? 48);
    // 2x^2 - Lx + S = 0
    const res = verifyQuadratic(2, -L, S, { xPositive: true, wallConstraint: { fenceLength: L, wallLength: W } });
    return {
      verifierResult: res,
      summary: buildMutationSummary(res, `篱笆 ${formatNumber(L)}m · 墙长 ${formatNumber(W)}m · 面积 ${formatNumber(S)}㎡`)
    };
  }

  if (kind === "road_shift") {
    const width = Number(modifiedParams.width ?? base.width ?? 32);
    const height = Number(modifiedParams.height ?? base.height ?? 20);
    const targetArea = Number(modifiedParams.targetArea ?? numFromText ?? base.targetArea ?? 540);
    // (width - x)(height - x) = targetArea => x^2 - (width+height)x + (width*height - targetArea) = 0
    const res = verifyQuadratic(1, -(width + height), width * height - targetArea, {
      xPositive: true,
      maxX: Math.min(width, height)
    });
    return {
      verifierResult: res,
      summary: buildMutationSummary(res, `剩余绿地面积 ${formatNumber(targetArea)}㎡`)
    };
  }

  if (kind === "quadratic_param") {
    const k = Number(modifiedParams.k ?? numFromText ?? base.k ?? 1);
    const b = Number(modifiedParams.b ?? base.b ?? 2);
    const c = Number(modifiedParams.c ?? base.c ?? 1);
    const a = k - 1;
    const res = verifyQuadratic(a, b, c, {});
    return {
      verifierResult: res,
      summary: buildMutationSummary(res, `令 k = ${formatNumber(k)}（即二次项系数 a = ${formatNumber(a)}）`)
    };
  }

  // Generic quadratic parameter extraction if user supplies a/b/c
  if (Number.isFinite(Number(modifiedParams.a)) && Number.isFinite(Number(modifiedParams.b)) && Number.isFinite(Number(modifiedParams.c))) {
    const res = verifyQuadratic(modifiedParams.a, modifiedParams.b, modifiedParams.c, { xPositive: Boolean(modifiedParams.xPositive) });
    return {
      verifierResult: res,
      summary: buildMutationSummary(res, modifiedCondition || "自定义方程参数")
    };
  }

  return {
    verifierResult: {
      status: MUTATION_STATUSES.VALID_UNIQUE,
      rawRoots: [],
      validRoots: [],
      formattedValidRoots: [],
      rejectedReasons: []
    },
    summary: `好点子！把条件改成「${String(modifiedCondition || "新边界").slice(0, 40)}」后，记得优先检验定义域、正负号或现实上下限是否跟着突变！`
  };
}

function buildMutationSummary(res, label) {
  const note = res.rejectedReasons?.[0] || "";
  switch (res.status) {
    case MUTATION_STATUSES.NO_SOLUTION:
      return `【${label}】触发无解红线！${note} 你刚好摸到了这道题的可解边界，再微调一点就能跨回有解区！`;
    case MUTATION_STATUSES.DEGENERATE:
      return `【${label}】触发退化临界点！${note} 这种刚好让高次项消失的改法最容易坑到粗心的同桌！`;
    case MUTATION_STATUSES.REALITY_FILTERED:
      return `【${label}】造出经典舍根陷阱！数学根原本有 ${res.rawRoots.map(formatNumber).join("、")}，经现实条件筛完仅剩 x = ${res.formattedValidRoots.join("、")}（${note}）！`;
    case MUTATION_STATUSES.VALID_MULTIPLE:
      return `【${label}】变成双解巧题！x = ${res.formattedValidRoots.join(" 或 ")} 都合法，考同桌时大概率有人漏写一个解！`;
    case MUTATION_STATUSES.VALID_UNIQUE:
    default:
      return `【${label}】验算通过，精准锁定唯一解 x = ${res.formattedValidRoots.join("、")}！`;
  }
}
