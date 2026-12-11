import { detectRouteAndMisconception, getMisconceptionById } from "./misconception-cards.mjs";
import { getDailyPuzzleById } from "./daily-puzzles.mjs";
import { formatNumber, verifyEquationSubstitution, verifyInequalitySignFlip, verifyQuadratic, verifySessionMutation } from "./math-verifier.mjs";
import {
  COGNITIVE_ROUTES,
  SANDBOX_TYPES,
  VERIFICATION_TIERS,
  normalizeSessionPayload,
  sanitizeNoLecture
} from "./types.mjs";

async function tryStructuredJson(model, messages, { purpose, maxTokens = 1600, temperature = 0.25 } = {}) {
  if (!model || typeof model.callJson !== "function") return null;
  try {
    const status = typeof model.status === "function" ? await model.status() : { configured: true };
    if (status && status.configured === false) return null;
    const res = await model.callJson(messages, { purpose, maxTokens, temperature });
    // DeepSeekClient.callJson returns { value: parsedJson, attempt, requestId, elapsedMs }
    return res?.value ?? res?.data ?? null;
  } catch (err) {
    console.error(`[v2 orchestrator] ${purpose} failed:`, err?.code || err?.message || err);
    return null;
  }
}

/**
 * Deterministic problem-pattern extractors for A-tier verification
 * so common junior-high algebra, function & modeling problems are ALWAYS
 * mathematically exact even without an external LLM!
 */
function tryParseWallGarden(text) {
  if (!/(篱笆|围栏|铁丝网)/.test(text) || !/墙/.test(text) || !/面积/.test(text)) return null;
  const f = text.match(/(\d+(?:\.\d+)?)\s*(?:米|m)?(?:长)?的?(?:篱笆|围栏|铁丝网)/i) || text.match(/(?:篱笆|围栏)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  const w = text.match(/(?:靠着?|墙长|墙)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  const s = text.match(/面积[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (!f || !w || !s) return null;
  const L = Number(f[1]), W = Number(w[1]), S = Number(s[1]);
  if (![L, W, S].every(n => Number.isFinite(n) && n > 0)) return null;
  const ver = verifyQuadratic(2, -L, S, { xPositive: true, wallConstraint: { fenceLength: L, wallLength: W } });
  if (!ver.rawRoots.length) return null;

  const r1 = ver.rawRoots[0];
  const r2 = ver.rawRoots[1] ?? r1;
  const kept = ver.validRoots;
  const dropped = ver.rawRoots.filter(r => !kept.some(k => Math.abs(k - r) < 1e-6));
  const droppedX = dropped[0];
  const droppedParallel = droppedX !== undefined ? L - 2 * droppedX : null;

  return normalizeSessionPayload({
    rawProblem: text,
    title: `靠墙围菜园：${formatNumber(W)} 米的墙够不够长？`,
    route: COGNITIVE_ROUTES.MODELING,
    matchedMisconceptionId: "M-01",
    matchedMisconceptionName: "现实定义域与舍根失守",
    patchRuleLabel: `靠墙边长 (${formatNumber(L)} - 2x) 必须 ≤ 墙长 ${formatNumber(W)} 米`,
    prefaceContract: "小阶每次做靠墙围菜园题都只看 x > 0，从来不看墙够不够长！待会儿它还要做一道变式，先靠你帮它排雷！",
    strippedElements: [
      { label: "篱笆总长", value: `${formatNumber(L)} 米，设垂直于墙一边为 x ⇒ 靠墙边 = ${formatNumber(L)} - 2x` },
      { label: "面积方程", value: `x(${formatNumber(L)} - 2x) = ${formatNumber(S)} ⇒ 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0` },
      { label: "现实上限", value: `靠墙边不能超出墙长：0 < ${formatNumber(L)} - 2x ≤ ${formatNumber(W)}` },
      { label: "A 级验算", value: `方程数学根：${ver.rawRoots.map(formatNumber).join("、")}；合法解：${ver.formattedValidRoots.join("、") || "无解"}` }
    ],
    intuitionBet: {
      question: `凭直觉押一注：解出两个正数根后，是不是只要大于 0 就都能围出 ${formatNumber(S)}㎡ 的菜园？`,
      options: ["不行，靠墙那面可能超出墙长而被迫舍根！", "只要边长是正数就肯定都能围出来"],
      reassuranceNote: "不用算，猜错不扣分，押完拖滑块亲眼试探每一种 x！"
    },
    sandbox: {
      type: SANDBOX_TYPES.VALUE_PROBE,
      params: {
        variableName: "x",
        variableLabel: "垂直于墙的边长 x（米）",
        min: 1,
        max: Math.max(8, Math.floor(L / 2) - 1),
        step: 0.5,
        default: Math.min(Math.max(1, Math.round(r1)), Math.floor(L / 2) - 1),
        targetFormulaIndex: 1,
        targetValue: S,
        formulas: [
          { label: `靠墙边长 (上限 ${formatNumber(W)}m)`, expr: `${L} - 2 * x`, unit: "米", maxAllowed: W },
          { label: "围出菜园面积", expr: `x * (${L} - 2 * x)`, unit: "㎡", targetValue: S }
        ]
      }
    },
    buggyDraft: [
      { stepIndex: 1, content: `设垂直于墙的一边为 x 米，则平行于墙的一边为 (${formatNumber(L)} - 2x) 米。`, isBuggyStep: false },
      { stepIndex: 2, content: `列方程 x(${formatNumber(L)} - 2x) = ${formatNumber(S)}，整理得 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0，解得 x₁ = ${formatNumber(r1)}，x₂ = ${formatNumber(r2)}。`, isBuggyStep: false },
      { stepIndex: 3, content: `因为 ${formatNumber(r1)} 和 ${formatNumber(r2)} 都是正数，所以两个答案全都成立！`, isBuggyStep: true }
    ],
    bugReasonOptions: [
      {
        id: "opt-wall",
        label: droppedX !== undefined
          ? `x=${formatNumber(droppedX)} 时靠墙边 ${formatNumber(droppedParallel)}m > ${formatNumber(W)}m`
          : `没有把解代回墙长上限 ${formatNumber(W)}m 检验`,
        isCorrectReason: true,
        feedback: droppedX !== undefined
          ? `精准排雷！当 x = ${formatNumber(droppedX)} 时靠墙边要 ${formatNumber(droppedParallel)} 米，直接戳出 ${formatNumber(W)} 米的墙外了，只能留 x = ${ver.formattedValidRoots.join("、")}！`
          : `精准排雷！哪怕两个都是正数，也必须先检验靠墙边长 ≤ ${formatNumber(W)} 米才能下结论！`
      },
      { id: "opt-side", label: `靠墙边应该写成 (${formatNumber(L)} - x) 而不是 (${formatNumber(L)} - 2x)`, isCorrectReason: false, feedback: "垂直于墙的有两条篱笆，所以平行于墙的那一面确实是总长减去 2x 哦！" },
      { id: "opt-small", label: "应用题永远只能取较小的那个根", isCorrectReason: false, feedback: "这题恰好是较小的 x 导致靠墙边太长被淘汰，不能靠“选大选小”死背，要代回验墙长！" }
    ],
    fullSolutionSteps: [
      `设垂直于墙的菜园边长为 x 米，则平行于墙的边长为 (${formatNumber(L)} - 2x) 米。`,
      `由面积列方程：x(${formatNumber(L)} - 2x) = ${formatNumber(S)}，化简为 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0。`,
      `求解得数学根：x₁ = ${formatNumber(r1)}，x₂ = ${formatNumber(r2)}。`,
      ver.rejectedReasons.length
        ? `代回现实墙长限制检验：${ver.rejectedReasons.join("；")}。因此最终合法解为 x = ${ver.formattedValidRoots.join("、") || "无解"}。`
        : `检验：两根对应的靠墙边长均不超过 ${formatNumber(W)} 米，故两解均合法（x = ${ver.formattedValidRoots.join(" 或 ")}）。`
    ],
    finalAnswer: ver.formattedValidRoots.length ? `垂直于墙的边长 x = ${ver.formattedValidRoots.join(" 或 ")} 米` : "本题无合法解",
    guidedTeachSteps: [
      {
        stepIndex: 1,
        title: "第 1 步 · 用 x 表示平行于墙的边长",
        prompt: `篱笆总长 ${formatNumber(L)} 米，其中一面靠墙，设垂直于墙的一边长为 x 米，那么平行于墙的那边长是多少？`,
        options: [
          { id: "wg1-ok", label: `(${formatNumber(L)} - 2x) 米（因为垂直于墙有两条边）`, isCorrect: true, explanation: `准确！矩形靠墙围三面，垂直于墙的有两条 x，剩下平行于墙的一面是 ${formatNumber(L)} - 2x。` },
          { id: "wg1-w1", label: `(${formatNumber(L)} - x) 米`, isCorrect: false, explanation: "注意画图数一数：垂直于墙的有左右两条边，所以要减去 2x。" },
          { id: "wg1-w2", label: `(${formatNumber(L)} ÷ 2 - x) 米`, isCorrect: false, explanation: "靠墙的一面不用篱笆，不是围四条边，总长 L 只需分配给三条边。" }
        ],
        takeaway: `垂直于墙边长为 x 米，平行于墙边长为 (${formatNumber(L)} - 2x) 米。`
      },
      {
        stepIndex: 2,
        title: "第 2 步 · 列一元二次方程并求根",
        prompt: `由矩形面积 = ${formatNumber(S)} 平方米，列方程 x(${formatNumber(L)} - 2x) = ${formatNumber(S)}，化简求解得到的两个数学根是？`,
        options: [
          { id: "wg2-ok", label: `2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0 ⇒ x₁ = ${formatNumber(r1)}，x₂ = ${formatNumber(r2)}`, isCorrect: true, explanation: `完全正确！展开移项得 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0，解出两个数学根 ${formatNumber(r1)} 和 ${formatNumber(r2)}。` },
          { id: "wg2-w1", label: `x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0`, isCorrect: false, explanation: "展开 x(L - 2x) 时二次项系数是 -2，移项后是 2x² 而不是 x²。" }
        ],
        takeaway: `方程 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0 的两根为 ${formatNumber(r1)} 和 ${formatNumber(r2)}。`
      },
      {
        stepIndex: 3,
        title: "第 3 步 · 代回墙长上限检验舍根",
        prompt: `墙只有 ${formatNumber(W)} 米长，把两根分别代回靠墙边 (${formatNumber(L)} - 2x) 检验，最终保留哪一个？`,
        options: [
          {
            id: "wg3-ok",
            label: ver.formattedValidRoots.length
              ? `检验靠墙边 ≤ ${formatNumber(W)}m，最终解为 x = ${ver.formattedValidRoots.join(" 或 ")} 米`
              : `两根对应的靠墙边都超过 ${formatNumber(W)}m，故无解`,
            isCorrect: true,
            explanation: ver.rejectedReasons.length ? `精准排雷！${ver.rejectedReasons.join("；")}。` : `两根对应的靠墙边都未超过 ${formatNumber(W)} 米，全部合法。`
          },
          { id: "wg3-w1", label: `只要 x > 0 就全部保留，不用管墙长 ${formatNumber(W)} 米`, isCorrect: false, explanation: `如果靠墙那面菜园超过 ${formatNumber(W)} 米，墙根本不够靠，必须用 0 < ${formatNumber(L)} - 2x ≤ ${formatNumber(W)} 筛选！` }
        ],
        takeaway: ver.formattedValidRoots.length ? `经墙长上限检验，最终答案：x = ${ver.formattedValidRoots.join(" 或 ")} 米。` : "经墙长上限检验，本题无合法解。"
      }
    ],
    stuckPointHints: [
      { id: "wg-h1", label: "不知道为什么靠墙边是 L - 2x 而不是 L - x", hint: `拿纸画一个靠着墙的矩形：贴墙那条边不用篱笆，所以 ${formatNumber(L)} 米篱笆要围“左宽 x + 右宽 x + 对面长”，因此对面长 = ${formatNumber(L)} - 2x。` },
      { id: "wg-h2", label: `列出了 x(${formatNumber(L)} - 2x) = ${formatNumber(S)}，化简求解卡住了`, hint: `先把括号展开成 ${formatNumber(L)}x - 2x² = ${formatNumber(S)}，全部移到右边得 2x² - ${formatNumber(L)}x + ${formatNumber(S)} = 0，两边同除以 2 再因式分解就轻松了！` },
      { id: "wg-h3", label: "算出两个正根后，不确定为什么还要舍去一个", hint: `把 x = ${formatNumber(r1)} 和 x = ${formatNumber(r2)} 分别代进靠墙边长 (${formatNumber(L)} - 2x)，凡是大于墙长 ${formatNumber(W)} 米的方案都围不出来，必须舍去。` }
    ],
    verifierMeta: ver,
    apprenticeMiniTest: {
      variantProblem: `【小阶实战变式】把墙长微调成 ${formatNumber(Math.max(4, W - 2))} 米（篱笆仍是 ${formatNumber(L)} 米，面积 ${formatNumber(S)} ㎡），小阶算完方程两个根后该怎么筛？`,
      expectedRuleIds: ["rule-eq", "rule-wall"],
      ruleChips: [
        { id: "rule-eq", label: "先用 x(L - 2x) = S 列一元二次方程" },
        { id: "rule-wall", label: "算完必验 0 < L - 2x ≤ 墙长上限" },
        { id: "rule-pos-only", label: "只要算出 x > 0 就全部保留" }
      ],
      passDemo: `小阶稳稳过关：先列出方程求出两根，再逐个代回 (${formatNumber(L)} - 2x) 比对新墙长上限，超墙立刻舍去！`,
      failDemo: `呜呜又戳出墙外了！你刚才忘了叮嘱我检验「0 < L - 2x ≤ 墙长」，我只看了 x > 0 就交卷翻车了！点下面给我打补丁！`
    },
    mutationSuggestion: {
      prompt: `试试把可用墙长从 ${formatNumber(W)} 米改成 ${formatNumber(W + 5)} 米（或把面积改成 ${formatNumber(S + 10)} ㎡），看看合法解个数怎么突变！`,
      editableParamKey: "wallLength",
      editableParamLabel: "修改可用墙长 W（米）",
      defaultValue: W + 5,
      mutationKind: "wall_garden",
      baseParams: { fenceLength: L, wallLength: W, area: S }
    }
  });
}

function tryParseRoadShift(text) {
  if (!/(小路|通道|甬道)/.test(text) || !/(草坪|花坛|矩形|长方形|空地)/.test(text)) return null;
  const dims = text.match(/长[^\d]{0,5}(\d+(?:\.\d+)?)[^\d]{0,8}宽[^\d]{0,5}(\d+(?:\.\d+)?)/);
  const area = text.match(/(?:剩余|余下|剩下|绿地|种植)[^\d]{0,10}(\d+(?:\.\d+)?)/) || text.match(/面积[^\d]{0,6}(\d+(?:\.\d+)?)/);
  if (!dims || !area) return null;
  const W = Number(dims[1]), H = Number(dims[2]), S = Number(area[1]);
  const ver = verifyQuadratic(1, -(W + H), W * H - S, { xPositive: true, maxX: Math.min(W, H) });
  if (!ver.rawRoots.length) return null;
  const r1 = ver.rawRoots[0], r2 = ver.rawRoots[1] ?? r1;

  return normalizeSessionPayload({
    rawProblem: text,
    title: `矩形草坪修小路：平移拼整与超宽舍根`,
    route: COGNITIVE_ROUTES.GEOMETRY,
    matchedMisconceptionId: "M-01",
    matchedMisconceptionName: "现实定义域与舍根失守",
    patchRuleLabel: `小路宽必须满足 0 < x < ${formatNumber(Math.min(W, H))}`,
    prefaceContract: "小阶遇到十字小路题老把大得离谱的根也保留下来！先拉一拉平移沙盒帮它看清面积和边界！",
    strippedElements: [
      { label: "原草坪", value: `长 ${formatNumber(W)} 米，宽 ${formatNumber(H)} 米` },
      { label: "平移拼整", value: `剩余绿地拼成 (${formatNumber(W)} - x)(${formatNumber(H)} - x) = ${formatNumber(S)}` },
      { label: "A 级验算", value: `方程根：${ver.rawRoots.map(formatNumber).join("、")}；合法路宽：${ver.formattedValidRoots.join("、") || "无解"}` }
    ],
    intuitionBet: {
      question: "凭直觉押一注：把十字小路平移到草坪边缘，剩余绿地总面积会变吗？",
      options: ["面积纹丝不动，刚好拼成一个整矩形！", "面积会变大，因为两条路不再交叉了"],
      reassuranceNote: "不用算，猜错不扣分，押完立刻拖动小路平移验证！"
    },
    sandbox: {
      type: SANDBOX_TYPES.GEOMETRY_TEMPLATE,
      params: { template: "road_shift", width: W, height: H, roadWidth: Math.min(2, ver.validRoots[0] || 2), targetArea: S }
    },
    buggyDraft: [
      { stepIndex: 1, content: `将横竖小路平移至草坪边缘，剩余矩形长 (${formatNumber(W)} - x)、宽 (${formatNumber(H)} - x)。`, isBuggyStep: false },
      { stepIndex: 2, content: `列方程 (${formatNumber(W)} - x)(${formatNumber(H)} - x) = ${formatNumber(S)}，解得 x₁ = ${formatNumber(r1)}，x₂ = ${formatNumber(r2)}。`, isBuggyStep: false },
      { stepIndex: 3, content: `两个根都是正数，所以小路宽可以是 ${formatNumber(r1)} 米或 ${formatNumber(r2)} 米！`, isBuggyStep: true }
    ],
    bugReasonOptions: [
      { id: "opt-big", label: `x=${formatNumber(r2)} 超出草坪短边 ${formatNumber(Math.min(W, H))}m，须舍去`, isCorrectReason: true, feedback: `抓得漂亮！小路比整个草坪还宽根本不现实，必须用 0 < x < ${formatNumber(Math.min(W, H))} 舍去！` },
      { id: "opt-overlap", label: "平移后忘了减掉交叉口面积 x²", isCorrectReason: false, feedback: "平移拼成 (长-x)(宽-x) 已经天然把交叉口扣除掉了！" },
      { id: "opt-both", label: "只要都是正数就必须写两个解", isCorrectReason: false, feedback: "正数不等于合理！把大根代入 宽 - x 立刻变成负数了！" }
    ],
    fullSolutionSteps: [
      `把两条小路平移到草坪边沿，剩余草坪面积 = (${formatNumber(W)} - x)(${formatNumber(H)} - x) = ${formatNumber(S)}。`,
      `整理为 x² - ${formatNumber(W + H)}x + ${formatNumber(W * H - S)} = 0，解得 x₁ = ${formatNumber(r1)}，x₂ = ${formatNumber(r2)}。`,
      `因 0 < x < ${formatNumber(Math.min(W, H))}，舍去超宽根，最终小路宽为 ${ver.formattedValidRoots.join("、") || "无解"} 米。`
    ],
    verifierMeta: ver,
    apprenticeMiniTest: {
      variantProblem: `【小阶实战变式】同样在 ${formatNumber(W)}×${formatNumber(H)} 草坪上修十字小路，若目标剩余面积微调一下，小阶需要守住哪两条规则？`,
      expectedRuleIds: ["rule-shift", "rule-bound"],
      ruleChips: [
        { id: "rule-shift", label: "先平移列式 (长-x)(宽-x)=剩余面积" },
        { id: "rule-bound", label: "必查 0 < x < 短边，舍去超宽根" },
        { id: "rule-ignore", label: "正根全部保留即可" }
      ],
      passDemo: "小阶平移列式一气呵成，算完立刻用 0 < x < 短边筛掉了超大伪根，实战通关！",
      failDemo: "哎呀我又把比草坪还宽的大根写进答案了！快点“打补丁”提醒我检查短边上限！"
    },
    mutationSuggestion: {
      prompt: `试试把目标剩余面积改成 ${formatNumber(Math.max(20, S - 100))} ㎡ 或 ${formatNumber(W * H + 10)} ㎡，看验算核怎么裁判！`,
      editableParamKey: "targetArea",
      editableParamLabel: "修改目标剩余面积（㎡）",
      defaultValue: Math.max(20, S - 100),
      mutationKind: "road_shift",
      baseParams: { width: W, height: H, targetArea: S }
    }
  });
}

function tryParseInequality(text) {
  const m = text.match(/(-?\d+)\s*x\s*([><≥≤])\s*(-?\d+)/);
  if (!m) return null;
  const a = Number(m[1]), op = m[2], b = Number(m[3]);
  if (a === 0) return null;
  const flip = verifyInequalitySignFlip(a, op);
  const root = b / a;
  const wrongOp = op;
  const rightOp = flip.expectedOp;
  return normalizeSessionPayload({
    rawProblem: text,
    title: `不等式符号警报：除以 ${a} 后方向变不变？`,
    route: COGNITIVE_ROUTES.ALGEBRA,
    matchedMisconceptionId: "M-04",
    matchedMisconceptionName: "乘除负数忘了不等号反向",
    patchRuleLabel: "乘除负数，不等号立刻调头",
    prefaceContract: "小阶总把不等式当方程来解，每次除以负数都忘了让不等号调头！快帮它把这一步盯住！",
    strippedElements: [
      { label: "核心不等式", value: `${a}x ${op} ${b}` },
      { label: "关键系数", value: `未知数系数为 ${a}（${a < 0 ? "负数！" : "正数"}）` },
      { label: "确定性核验", value: flip.reason }
    ],
    intuitionBet: {
      question: `凭直觉押一注：两边同时除以 ${a} 后，不等号「${op}」应该反向还是保持不变？`,
      options: [a < 0 ? `必须调头变成「${rightOp}」` : `方向保持「${op}」不变`, a < 0 ? `保持「${op}」不变` : `调头变成相反方向`],
      reassuranceNote: "不用算，猜错不扣分，押完在数轴沙盒上代一个点秒验！"
    },
    sandbox: {
      type: SANDBOX_TYPES.FUNCTION_AXIS,
      params: {
        fnType: "number_line",
        op: rightOp,
        sliders: [{ name: "bound", label: "临界点位置", min: Math.floor(root) - 4, max: Math.ceil(root) + 4, step: 0.5, default: Number(root.toFixed(1)) }]
      }
    },
    buggyDraft: [
      { stepIndex: 1, content: `化简得到不等式 ${a}x ${op} ${b}。`, isBuggyStep: false },
      { stepIndex: 2, content: `两边同时除以 ${a}，直接写出 x ${a < 0 ? wrongOp : (op === ">" ? "<" : ">")} ${formatNumber(root)}。`, isBuggyStep: true },
      { stepIndex: 3, content: `因此不等式的解集就是 x ${a < 0 ? wrongOp : (op === ">" ? "<" : ">")} ${formatNumber(root)}。`, isBuggyStep: false }
    ],
    bugReasonOptions: [
      { id: "opt-flip", label: a < 0 ? `除以负数 ${a} 忘了把「${op}」反向成「${rightOp}」` : `除以正数 ${a} 不应该把符号反向`, isCorrectReason: true, feedback: `一针见血！随手代一个测试点进原式就能当场验证方向！` },
      { id: "opt-div", label: `${b} 除以 ${a} 算错了`, isCorrectReason: false, feedback: `${b} ÷ (${a}) = ${formatNumber(root)}，数值本身没算错，毛病出在不等号方向上！` },
      { id: "opt-no-div", label: "不等式两边绝对不能做除法", isCorrectReason: false, feedback: "只要除数不为 0 就能做除法，关键是除负数时要记得调头！" }
    ],
    fullSolutionSteps: [
      `从 ${a}x ${op} ${b} 出发，需要两边同时除以 ${a}。`,
      flip.reason,
      `解得正确解集为：x ${rightOp} ${formatNumber(root)}。`
    ],
    verifierMeta: { flip, root },
    apprenticeMiniTest: {
      variantProblem: `【小阶实战变式】解不等式 -3x ≤ 12，小阶该怎么处理负系数？`,
      expectedRuleIds: ["rule-sign-flip", "rule-test-point"],
      ruleChips: [
        { id: "rule-sign-flip", label: "乘除负数时不等号立刻反向" },
        { id: "rule-test-point", label: "随手代一个数（如 x=0）验真伪" },
        { id: "rule-same-eq", label: "照抄解方程步骤不用管方向" }
      ],
      passDemo: "小阶除以 -3 立刻把 ≤ 调头成 ≥，写出 x ≥ -4，还代了 x=0（0 ≤ 12 成立）复核，满分过关！",
      failDemo: "哎呀我又忘了调头写成 x ≤ -4！快点“打补丁”提醒我乘除负数要反向！"
    },
    mutationSuggestion: {
      prompt: `试试把未知数系数从 ${a} 改成 ${-a}（变号），看看不等号方向会发生什么反转！`,
      editableParamKey: "multiplier",
      editableParamLabel: "修改未知数系数",
      defaultValue: -a,
      mutationKind: "generic",
      baseParams: { a, b }
    }
  });
}

function buildFallbackPayload(rawProblem, route, card) {
  const isComplexGeometry = route === COGNITIVE_ROUTES.GEOMETRY;
  const useMovingArea = isComplexGeometry && /(动点|平行|等积|面积)/.test(rawProblem);
  const useAngleParallel = isComplexGeometry && /(平行线|内错角|同位角|同旁内角)/.test(rawProblem);

  let sandbox = { type: SANDBOX_TYPES.NONE, params: {} };
  if (useMovingArea) {
    sandbox = { type: SANDBOX_TYPES.GEOMETRY_TEMPLATE, params: { template: "moving_point_area", base: 6, height: 4 } };
  } else if (useAngleParallel) {
    sandbox = { type: SANDBOX_TYPES.GEOMETRY_TEMPLATE, params: { template: "angle_parallel", angle: 55 } };
  } else if (route === COGNITIVE_ROUTES.FUNCTION) {
    sandbox = {
      type: SANDBOX_TYPES.FUNCTION_AXIS,
      params: {
        fnType: /反比例/.test(rawProblem) ? "inverse" : /二次|抛物线|x²/.test(rawProblem) ? "quadratic" : "linear",
        sliders: [
          { name: "a", label: "关键系数 a", min: -2, max: 2, step: 0.2, default: 1 },
          { name: "b", label: "参数 b", min: -4, max: 4, step: 0.5, default: 0 }
        ]
      }
    };
  } else if (route === COGNITIVE_ROUTES.MODELING || route === COGNITIVE_ROUTES.ALGEBRA) {
    sandbox = {
      type: SANDBOX_TYPES.VALUE_PROBE,
      params: {
        variableName: "x",
        variableLabel: "试探未知量 x",
        min: -4,
        max: 10,
        step: 1,
        default: 2,
        formulas: [
          { label: "一次项试探 2x + 1", expr: "2 * x + 1", unit: "" },
          { label: "二次项试探 x^2 - 3x", expr: "x * x - 3 * x", unit: "" }
        ]
      }
    };
  }

  return normalizeSessionPayload({
    rawProblem,
    title: `帮小阶排雷：${card.name}`,
    route,
    matchedMisconceptionId: card.id,
    matchedMisconceptionName: card.name,
    patchRuleLabel: card.patchRuleLabel,
    prefaceContract: `小阶在「${card.name}」这类题上老是栽跟头，待会儿它还要现做一道同源小变式，先靠你帮它把这道题的坑排干净！`,
    strippedElements: [
      { label: "题干核心", value: rawProblem.slice(0, 72) + (rawProblem.length > 72 ? "…" : "") },
      { label: "认知路由", value: route === "geometry" ? "平面几何推理（B 级逻辑审校）" : "数与式/模型（A 级确定性护栏）" },
      { label: "高危误区", value: `${card.id} · ${card.name}` },
      { label: "避坑红线", value: card.patchRuleLabel }
    ],
    intuitionBet: {
      question: `不用算，15 秒直觉押一注：做这道题时，最容易让人翻车的是哪一关？`,
      options: [`忽略「${card.name}」的隐含前提`, "只是纯计算粗心，没有任何边界陷阱"],
      reassuranceNote: "不用算，猜错不扣分，押完立刻看小阶的草稿！"
    },
    sandbox,
    buggyDraft: [
      { stepIndex: 1, content: `读取题干条件，锁定核心思路与「${card.name}」相关的数学关系。`, isBuggyStep: false },
      { stepIndex: 2, content: `直接抄近道：${card.typicalTrapPrompt}`, isBuggyStep: true },
      { stepIndex: 3, content: "不做任何边界反例复核，直接宣布大功告成！", isBuggyStep: false }
    ],
    bugReasonOptions: [
      { id: "opt-hit", label: card.patchRuleLabel, isCorrectReason: true, feedback: `抓得太准了！${card.description}` },
      { id: "opt-d1", label: "题目本身少了条件，肯定无解", isCorrectReason: false, feedback: "条件其实是够的，真正出事的是第 2 步跳过了边界体检！" },
      { id: "opt-d2", label: "第一步把题干数字抄反了", isCorrectReason: false, feedback: "第 1 步抄题没问题，再盯一盯第 2 步是怎么偷偷跳步踩坑的！" }
    ],
    fullSolutionSteps: [
      `审清题意并剥离核心数量/图形关系，确认是否落入「${card.name}」高频误区。`,
      `严格执行避坑原则：${card.patchRuleLabel}。`,
      `完整推演后，将最终结论代回原题前提与现实定义域复核无误。`
    ],
    ...(isComplexGeometry && sandbox.type === SANDBOX_TYPES.NONE
      ? { confidenceWarning: "本题属于复杂几何推理路由（B 级逻辑审校），已优雅降级为纯条件关系卡，请结合草稿纸作图核对辅助线与严密推导。" }
      : {}),
    apprenticeMiniTest: {
      variantProblem: `【小阶实战变式】把原题的关键数字或位置稍微改动一点，小阶上场做同款变式，你最该叮嘱它哪两条？`,
      expectedRuleIds: ["rule-core", "rule-check"],
      ruleChips: [
        { id: "rule-core", label: card.patchRuleLabel },
        { id: "rule-check", label: "得出结论后代回原条件做边界体检" },
        { id: "rule-rush", label: "跳过检验，算出来直接交卷" }
      ],
      passDemo: `小阶照着你的锦囊先锁死「${card.patchRuleLabel}」，再代回体检，变式题稳稳过关！`,
      failDemo: `呜呜翻车了！你没把「${card.patchRuleLabel}」和边界体检都叮嘱全，我又踩进坑里了！快点“打补丁”！`
    },
    mutationSuggestion: {
      prompt: "试试把题里的某个条件往极端方向改一改（比如改成 0、负数或更紧的上限），看看结论怎么变！",
      editableParamKey: "condition",
      editableParamLabel: "改一个条件再考小阶",
      defaultValue: "把关键参数改成临界值 0",
      mutationKind: "generic",
      baseParams: {}
    }
  });
}

/**
 * POST /api/session/start orchestrator (Spec Section 4)
 * 1. Optional OCR if imageBase64 provided
 * 2. Check daily puzzle exact match OR deterministic A-tier parser OR LLM Structured Output
 * 3. Enforce strict SessionPayload schema + graceful geometry degradation
 */
export async function startApprenticeSession({ rawProblem = "", imageBase64 = null, puzzleId = "", model = null } = {}) {
  if (puzzleId) {
    const preset = getDailyPuzzleById(puzzleId);
    if (preset) {
      return normalizeSessionPayload({ ...preset, sessionId: crypto.randomUUID() });
    }
  }

  let cleanProblem = String(rawProblem || "").trim();

  // Step 1: OCR if image provided
  if (imageBase64 && !cleanProblem && model && typeof model.analyzeProblem === "function") {
    try {
      const analyzed = await model.analyzeProblem({ imageData: imageBase64, problemText: "" });
      cleanProblem = String(analyzed?.analysis?.problemText || "").trim();
    } catch {
      // handled below if still empty
    }
  }

  if (!cleanProblem) {
    const err = new Error("请先粘贴一道卡壳的初中数学题，或上传清晰题目图片（也可以直接点下方今日微谜题体验）。");
    err.status = 400;
    err.code = "EMPTY_PROBLEM";
    throw err;
  }

  // Step 2: Check exact deterministic A-tier parsers first (zero hallucination!)
  const wallGarden = tryParseWallGarden(cleanProblem);
  if (wallGarden) return wallGarden;

  const roadShift = tryParseRoadShift(cleanProblem);
  if (roadShift) return roadShift;

  const ineq = tryParseInequality(cleanProblem);
  if (ineq) return ineq;

  // Step 3: Route + Misconception Card match
  const { route, card } = detectRouteAndMisconception(cleanProblem);

  // Step 4: Try LLM Structured Outputs (`routeAndStrip` + `buggyApprentice` in one low-latency JSON call)
  const aiPayload = await tryStructuredJson(model, [
    {
      role: "system",
      content: `你是「思阶」v2 的初中数学同桌学徒编排引擎。人设是偶尔自信犯错的同桌学徒“小阶”。严禁说教（严禁出现“你做错了/请认真反思/记住这个公式/下面我们来学习”）。
【核心硬要求】：
1. 必须基于学生发来的【原题具体数字与方程】进行真实数学求解，严禁写空洞套话！
2. buggyDraft 的 3 步必须是针对本题具体数字的真实推导草稿，其中精确只有 1 步埋入本题最典型的具体数学错误（如把连续两月增长率写成 20(1+2x)=28.8 而不是 20(1+x)^2=28.8，或忘了舍去负根 x=-2.2，或反比例函数跨象限直接比大小）。
3. fullSolutionSteps 必须给出本题完整、严密、带具体数值计算与验根的规范解答；finalAnswer 必须明确写出本题最终结论。
4. 若 sandbox.type 为 "value_probe"，formulas 中的 expr 必须是用纯英文算术表达式写的本题真实公式（只用变量名如 x 和 + - * / ^ 括号，如 "20 * (1 + x / 100) ^ 2"）；若为 "function_axis"，提供 fnType ("linear"|"quadratic"|"inverse"|"number_line") 和 sliders；复杂陌生几何题必须令 sandbox.type = "none"。

请严格输出合法 JSON（不要 markdown 代码块）：
{
  "title": "不超过22字的本题标题",
  "prefaceContract": "一句温和激活门徒效应的前置契约",
  "strippedElements": [{"label":"最多4字","value":"从本题提取的具体已知/方程/目标，最多4行"}],
  "intuitionBet": {"question":"针对本题的15秒直觉二选一问题","options":["具体选项A","具体选项B"],"reassuranceNote":"不用算，猜错不扣分"},
  "sandbox": {"type":"function_axis|value_probe|geometry_template|none","params":{}},
  "buggyDraft": [
    {"stepIndex":1,"content":"本题具体推导第1步","isBuggyStep":false},
    {"stepIndex":2,"content":"本题具体推导第2步（此处或第3步埋唯一具体错）","isBuggyStep":true},
    {"stepIndex":3,"content":"本题具体推导第3步","isBuggyStep":false}
  ],
  "bugReasonOptions": [
    {"id":"o1","label":"<=22字指出本题具体错因","isCorrectReason":true,"feedback":"1句话具体点评与反例"},
    {"id":"o2","label":"<=22字干扰项1","isCorrectReason":false,"feedback":"1句话解释为何不是这里错"},
    {"id":"o3","label":"<=22字干扰项2","isCorrectReason":false,"feedback":"1句话解释为何不是这里错"}
  ],
  "finalAnswer": "本题明确最终答案（如：月平均增长率为 20%）",
  "guidedTeachSteps": [
    {
      "stepIndex": 1,
      "title": "第 1 步 · 审题与设未知数/找关系",
      "prompt": "针对本题的一句具体引导提问，教会学生第一步怎么做",
      "options": [
        {"id":"g1-1","label":"正确思路选项（具体到本题式子）","isCorrect":true,"explanation":"1句话肯定并说明为什么对"},
        {"id":"g1-2","label":"常见易错思路选项","isCorrect":false,"explanation":"1句话温和点破哪里不对"}
      ],
      "takeaway": "这一步推导出的核心式子"
    },
    {
      "stepIndex": 2,
      "title": "第 2 步 · 求解与化简",
      "prompt": "引导完成核心计算或推理的提问",
      "options": [
        {"id":"g2-1","label":"正确求解结果选项","isCorrect":true,"explanation":"展示具体求解过程"},
        {"id":"g2-2","label":"易错计算选项","isCorrect":false,"explanation":"温和指出算错/漏解点"}
      ],
      "takeaway": "这一步算出的结果"
    },
    {
      "stepIndex": 3,
      "title": "第 3 步 · 边界检验与下结论",
      "prompt": "引导检验定义域/现实意义/舍根的提问",
      "options": [
        {"id":"g3-1","label":"正确检验与最终结论","isCorrect":true,"explanation":"说明为何舍去伪解或成立"},
        {"id":"g3-2","label":"忽略边界的错误结论","isCorrect":false,"explanation":"温和给出反例"}
      ],
      "takeaway": "最终确认的结论"
    }
  ],
  "stuckPointHints": [
    {"id":"h1","label":"针对本题第1个常见卡点（<=18字）","hint":"2句话针对性启发，教会怎么突破这一步"},
    {"id":"h2","label":"针对本题第2个常见卡点（<=18字）","hint":"2句话针对性启发"},
    {"id":"h3","label":"针对本题第3个常见卡点（<=18字）","hint":"2句话针对性启发"}
  ],
  "fullSolutionSteps": ["第1步设未知数与列式","第2步化简求解具体数值","第3步检验现实意义/定义域并下结论"],
  "apprenticeMiniTest": {
    "variantProblem": "把原题数字微调后的同源小变式题干",
    "expectedRuleIds": ["r1","r2"],
    "ruleChips": [
      {"id":"r1","label":"<=22字本题关键规则1"},
      {"id":"r2","label":"<=22字本题关键边界规则2"},
      {"id":"r3","label":"<=22字干扰错误规则"}
    ],
    "passDemo": "小阶按你教的规则做出该变式题的具体数值演示",
    "failDemo": "小阶漏了边界条件在这道变式题上翻车的具体演示"
  },
  "mutationSuggestion": {
    "prompt": "一句针对本题改条件再考小阶的建议",
    "editableParamKey": "param",
    "editableParamLabel": "改一个条件",
    "defaultValue": ""
  }
}`
    },
    {
      role: "user",
      content: JSON.stringify({
        rawProblem: cleanProblem,
        route,
        misconceptionCard: { id: card.id, name: card.name, trap: card.typicalTrapPrompt, patchRule: card.patchRuleLabel }
      })
    }
  ], { purpose: "v2_ai_session_start", maxTokens: 2400, temperature: 0.2 });

  if (aiPayload && Array.isArray(aiPayload.buggyDraft) && aiPayload.buggyDraft.length >= 3 && Array.isArray(aiPayload.bugReasonOptions) && aiPayload.bugReasonOptions.length >= 3) {
    return normalizeSessionPayload({
      ...aiPayload,
      aiPowered: true,
      rawProblem: cleanProblem,
      route,
      matchedMisconceptionId: card.id,
      matchedMisconceptionName: card.name,
      patchRuleLabel: card.patchRuleLabel,
      ...(route === COGNITIVE_ROUTES.GEOMETRY && aiPayload.sandbox?.type === "none"
        ? { confidenceWarning: "本题属于 B 级几何逻辑审校路由，已优雅降级为纯条件关系卡，请结合草稿纸核对严密证明链。" }
        : {})
    });
  }

  return buildFallbackPayload(cleanProblem, route, card);
}

/**
 * POST /api/session/mutate referee orchestrator (Spec Section 4)
 * Always runs deterministic A-tier mathVerifier FIRST, then optionally polishes
 * into <= 2 sentences with mutationReferee LLM prompt!
 */
export async function runMutationReferee({ session, modifiedCondition = "", modifiedParams = {}, model = null } = {}) {
  const payload = session?.payload || {};
  const isATier = payload.verificationTier === VERIFICATION_TIERS.A_DETERMINISTIC;

  const { verifierResult, summary } = isATier
    ? verifySessionMutation({ session: payload, modifiedCondition, modifiedParams })
    : {
        verifierResult: { status: "VALID_UNIQUE", rawRoots: [], validRoots: [], formattedValidRoots: [], rejectedReasons: [] },
        summary: `几何魔改思路很棒！把条件改成「${sanitizeNoLecture(modifiedCondition).slice(0, 36)}」后，记得重点检查图形是否退化或三边/角度关系是否仍成立！`
      };

  let refereeComment = summary;
  const aiRef = await tryStructuredJson(model, [
    {
      role: "system",
      content: "你是「思阶」同桌学徒小阶的魔改裁判，严格忠实于给定确定性验算结论，不得自行篡改答案。输出不超过 2 句话、零说教的鼓励点评 JSON：{\"comment\":\"...\"}"
    },
    {
      role: "user",
      content: JSON.stringify({
        originalTitle: payload.title,
        modifiedCondition,
        status: verifierResult.status,
        validRoots: verifierResult.formattedValidRoots,
        rejectedReasons: verifierResult.rejectedReasons
      })
    }
  ], { purpose: "v2_ai_mutation_referee", maxTokens: 180, temperature: 0.35 });

  if (typeof aiRef?.comment === "string" && aiRef.comment.trim().length >= 6) {
    refereeComment = sanitizeNoLecture(aiRef.comment.slice(0, 140));
  }

  const shareCard = {
    code: `SJ${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    title: `同桌魔改挑战：${payload.title}`,
    modifiedCondition: sanitizeNoLecture(modifiedCondition || String(Object.values(modifiedParams)[0] || "新边界")),
    status: verifierResult.status,
    validRoots: verifierResult.formattedValidRoots,
    refereeComment
  };

  return {
    status: verifierResult.status,
    verifierResult,
    refereeComment,
    shareCard
  };
}

/**
 * POST /api/session/guide-hint — Interactive "教我做题" stuck-point tutor.
 * Uses DeepSeek when configured to give a concise, concrete step-by-step hint
 * tailored to the student's exact stuck point or custom question.
 */
export async function generateGuidedTutorHint({ session, stuckPointId = "", question = "", stepIndex = 1, model = null } = {}) {
  const payload = session?.payload || {};
  const preset = (payload.stuckPointHints || []).find(h => h.id === stuckPointId);
  const queryText = String(question || preset?.label || "这一步卡住了，不知道怎么往下推").trim();

  const aiHint = await tryStructuredJson(model, [
    {
      role: "system",
      content: "你是「思阶」初中数学学伴，现在处于【教我做题】阶段。学生针对当前题目的某一步向你求助，请用温和、清晰、零说教的口吻，结合本题具体数字给出 2-3 句话的分步启发讲解，帮学生真正看懂这一步怎么推、为什么这样列式。输出合法 JSON：{\"hint\":\"讲解正文\",\"nextCheck\":\"一句极短的跟进确认问题\"}"
    },
    {
      role: "user",
      content: JSON.stringify({
        rawProblem: payload.rawProblem,
        currentStepIndex: stepIndex,
        studentStuckPoint: queryText,
        referenceSteps: payload.fullSolutionSteps
      })
    }
  ], { purpose: "v2_ai_guided_hint", maxTokens: 320, temperature: 0.3 });

  if (typeof aiHint?.hint === "string" && aiHint.hint.trim().length >= 8) {
    return {
      source: "deepseek",
      hint: sanitizeNoLecture(aiHint.hint),
      nextCheck: sanitizeNoLecture(aiHint.nextCheck || "")
    };
  }

  return {
    source: "builtin",
    hint: preset?.hint || payload.fullSolutionSteps?.[Math.max(0, Number(stepIndex) - 1)] || "先把题目里的已知量和求解目标逐个写出来，再找连接它们的等量关系。",
    nextCheck: "看懂这一步后，试着在上方点选你认同的思路吧！"
  };
}
