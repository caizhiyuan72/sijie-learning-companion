/**
 * Global runtime contracts, enums, and schema validators for「思阶」v2_ai
 * (Single-Entry Apprentice Flow + 4 Cognitive Micro-Routes + Tiered Verification).
 */

export const COGNITIVE_ROUTES = Object.freeze({
  ALGEBRA: "algebra",
  FUNCTION: "function",
  MODELING: "modeling",
  GEOMETRY: "geometry"
});

export const CARD_STAGES = Object.freeze({
  BET_AND_SANDBOX: "BET_AND_SANDBOX",
  BUG_HUNT: "BUG_HUNT",
  TEACH_VERIFY: "TEACH_VERIFY",
  MUTATE_RELAY: "MUTATE_RELAY"
});

export const CARD_STAGE_ORDER = Object.freeze([
  CARD_STAGES.BET_AND_SANDBOX,
  CARD_STAGES.BUG_HUNT,
  CARD_STAGES.TEACH_VERIFY,
  CARD_STAGES.MUTATE_RELAY
]);

export const SANDBOX_TYPES = Object.freeze({
  FUNCTION_AXIS: "function_axis",
  VALUE_PROBE: "value_probe",
  GEOMETRY_TEMPLATE: "geometry_template",
  NONE: "none"
});

export const VERIFICATION_TIERS = Object.freeze({
  A_DETERMINISTIC: "A_DETERMINISTIC",
  B_LOGIC_GATED: "B_LOGIC_GATED"
});

export const MUTATION_STATUSES = Object.freeze({
  VALID_UNIQUE: "VALID_UNIQUE",
  VALID_MULTIPLE: "VALID_MULTIPLE",
  DEGENERATE: "DEGENERATE",
  NO_SOLUTION: "NO_SOLUTION",
  REALITY_FILTERED: "REALITY_FILTERED"
});

export const ROUTE_LABELS = Object.freeze({
  algebra: "代数与方程不等式 · A 级确定性验算",
  function: "函数与数形结合 · A 级确定性验算",
  modeling: "现实建模与概率统计 · A 级参数验算",
  geometry: "平面几何与推理证明 · B 级逻辑审校"
});

const LECTURE_FORBIDDEN = /(你做错了|请认真反思|下面我们来学习|记住这个公式|错得离谱|态度不端正|罚抄)/gu;

export function sanitizeNoLecture(text = "") {
  return String(text ?? "")
    .replace(LECTURE_FORBIDDEN, match => ({
      "你做错了": "这里藏着一个有意思的边界反例",
      "请认真反思": "一起看看临界点发生了什么",
      "下面我们来学习": "我们先做个 15 秒直觉小实验",
      "记住这个公式": "抓住这条核心规律",
      "错得离谱": "一脚踩进了经典坑里",
      "态度不端正": "换个更轻松的切入点"
    })[match] || "换个角度看看")
    .trim();
}

export function verificationTierForRoute(route) {
  return route === COGNITIVE_ROUTES.GEOMETRY
    ? VERIFICATION_TIERS.B_LOGIC_GATED
    : VERIFICATION_TIERS.A_DETERMINISTIC;
}

/**
 * Strictly normalize and validate a SessionPayload so neither LLM drift nor
 * malformed data can break the 4-state single-card UI.
 */
function normalizeGuidedSteps(rawSteps, fullSolutionSteps = []) {
  if (Array.isArray(rawSteps) && rawSteps.length >= 2) {
    return rawSteps.slice(0, 4).map((step, idx) => ({
      stepIndex: idx + 1,
      title: sanitizeNoLecture(step?.title || `第 ${idx + 1} 步`),
      prompt: sanitizeNoLecture(step?.prompt || "思考这一步最关键的数学关系是什么？"),
      options: (Array.isArray(step?.options) ? step.options : []).slice(0, 3).map((opt, oi) => ({
        id: String(opt?.id || `g${idx + 1}-o${oi + 1}`),
        label: sanitizeNoLecture(opt?.label || ""),
        isCorrect: Boolean(opt?.isCorrect),
        explanation: sanitizeNoLecture(opt?.explanation || "")
      })),
      takeaway: sanitizeNoLecture(step?.takeaway || "")
    })).filter(s => s.options.length >= 2);
  }
  const s1 = Array.isArray(fullSolutionSteps) && fullSolutionSteps[0] ? fullSolutionSteps[0] : "先设未知数并列出核心关系式。";
  const s2 = Array.isArray(fullSolutionSteps) && fullSolutionSteps[1] ? fullSolutionSteps[1] : "整理化简并求解关键数值。";
  const s3 = Array.isArray(fullSolutionSteps) && fullSolutionSteps[2] ? fullSolutionSteps[2] : "将结果代回原题前提和现实边界检验。";
  return [
    {
      stepIndex: 1,
      title: "第 1 步 · 设未知数与列关系",
      prompt: "面对这道题，第一步最稳妥的切入动作是什么？",
      options: [
        { id: "g1-ok", label: sanitizeNoLecture(s1).slice(0, 46), isCorrect: true, explanation: "思路清晰！先把已知条件和目标写成清晰的数学表达式。" },
        { id: "g1-w1", label: "先不管条件限制，直接猜一个数字碰运气", isCorrect: false, explanation: "凭感觉猜容易漏解或错解，还是先按题干条件把关系式列出来更稳妥。" }
      ],
      takeaway: sanitizeNoLecture(s1)
    },
    {
      stepIndex: 2,
      title: "第 2 步 · 求解与边界检验",
      prompt: "算出结果后，最后必须补上哪一步才能保证万无一失？",
      options: [
        { id: "g2-ok", label: sanitizeNoLecture(s3).slice(0, 46), isCorrect: true, explanation: "非常关键！算完数值一定要代回原题定义域或现实条件体检。" },
        { id: "g2-w1", label: "只要算出来是正数就肯定全对，直接交卷", isCorrect: false, explanation: "正数也可能违反题干上限、分母不为 0 或退化条件，必须代回检验。" }
      ],
      takeaway: sanitizeNoLecture(`${s2} ${s3}`)
    }
  ];
}

function normalizeStuckPointHints(rawHints) {
  if (Array.isArray(rawHints) && rawHints.length >= 2) {
    return rawHints.slice(0, 4).map((h, idx) => ({
      id: String(h?.id || `hint-${idx + 1}`),
      label: sanitizeNoLecture(h?.label || "不知道从哪一步开始"),
      hint: sanitizeNoLecture(h?.hint || "先圈出题目中的已知量和目标量，再找连接它们的等量关系。")
    }));
  }
  return [
    { id: "sp-1", label: "不知道怎么设未知数或找等量关系", hint: "先看题目最后问什么，通常设它为 x；再找题干里给出总和、面积、利润或相等关系的那句话来列式。" },
    { id: "sp-2", label: "列出了式子，但化简求解时卡住了", hint: "把括号展开移到等号同一边，先整理成标准形式（如 ax²+bx+c=0），再优先尝试十字相乘因式分解或求根公式。" },
    { id: "sp-3", label: "算出了结果，不确定要不要舍根", hint: "把每个解代回原题检查三件事：分母/二次项系数是否为 0、是否满足正数/整数、是否超过墙长/短边/库存等现实上限。" }
  ];
}

export function normalizeSessionPayload(raw = {}) {
  const route = Object.values(COGNITIVE_ROUTES).includes(raw.route)
    ? raw.route
    : COGNITIVE_ROUTES.ALGEBRA;

  const verificationTier = verificationTierForRoute(route);

  const strippedElements = (Array.isArray(raw.strippedElements) ? raw.strippedElements : [])
    .slice(0, 4)
    .map(item => ({
      label: sanitizeNoLecture(String(item?.label || "关键要素")).slice(0, 14),
      value: sanitizeNoLecture(String(item?.value || "")).slice(0, 80)
    }))
    .filter(item => item.value);

  const rawOptions = Array.isArray(raw.intuitionBet?.options) ? raw.intuitionBet.options : [];
  const options = [
    sanitizeNoLecture(rawOptions[0] || "结果会直接成立，没有隐藏边界").slice(0, 36),
    sanitizeNoLecture(rawOptions[1] || "藏着临界或舍根陷阱，不能直接照搬").slice(0, 36)
  ];

  const sandboxType = Object.values(SANDBOX_TYPES).includes(raw.sandbox?.type)
    ? raw.sandbox.type
    : SANDBOX_TYPES.NONE;

  // Enforce graceful degradation for complex unfamiliar geometry problems
  const safeSandboxType = (
    sandboxType === SANDBOX_TYPES.GEOMETRY_TEMPLATE
    && !["road_shift", "moving_point_area", "angle_parallel"].includes(raw.sandbox?.params?.template)
  ) ? SANDBOX_TYPES.NONE : sandboxType;

  const rawDraft = Array.isArray(raw.buggyDraft) && raw.buggyDraft.length >= 3
    ? raw.buggyDraft.slice(0, 3)
    : [
        { stepIndex: 1, content: "先列出题目给出的核心关系式。", isBuggyStep: false },
        { stepIndex: 2, content: "直接跳过边界检验，一步化简出结果。", isBuggyStep: true },
        { stepIndex: 3, content: "不代回原题核验，直接写下最终答案。", isBuggyStep: false }
      ];

  // Guarantee exactly one buggy step
  let buggyCount = rawDraft.filter(s => s.isBuggyStep).length;
  const buggyDraft = rawDraft.map((s, i) => ({
    stepIndex: i + 1,
    content: sanitizeNoLecture(s.content || ""),
    isBuggyStep: buggyCount === 1 ? Boolean(s.isBuggyStep) : i === 1
  }));

  const rawReasons = Array.isArray(raw.bugReasonOptions) && raw.bugReasonOptions.length >= 3
    ? raw.bugReasonOptions.slice(0, 4)
    : [];

  const bugReasonOptions = rawReasons.map((opt, idx) => ({
    id: String(opt.id || `opt-${idx + 1}`),
    label: sanitizeNoLecture(opt.label || "").slice(0, 28),
    isCorrectReason: Boolean(opt.isCorrectReason),
    feedback: sanitizeNoLecture(opt.feedback || "")
  }));

  const expectedRuleIds = Array.isArray(raw.apprenticeMiniTest?.expectedRuleIds) && raw.apprenticeMiniTest.expectedRuleIds.length
    ? raw.apprenticeMiniTest.expectedRuleIds.map(String)
    : ["rule-boundary"];

  const ruleChips = Array.isArray(raw.apprenticeMiniTest?.ruleChips) && raw.apprenticeMiniTest.ruleChips.length
    ? raw.apprenticeMiniTest.ruleChips.map((chip, idx) => ({
        id: String(chip.id || `rule-${idx + 1}`),
        label: sanitizeNoLecture(chip.label || "").slice(0, 26)
      }))
    : expectedRuleIds.map((id, idx) => ({ id, label: idx === 0 ? "先查隐含边界再下结论" : "把解代回现实条件体检" }));

  return {
    sessionId: String(raw.sessionId || crypto.randomUUID()),
    rawProblem: String(raw.rawProblem || "").trim(),
    title: sanitizeNoLecture(raw.title || "小阶求助现场").slice(0, 44),
    route,
    routeLabel: ROUTE_LABELS[route],
    verificationTier,
    matchedMisconceptionId: String(raw.matchedMisconceptionId || "M-01"),
    matchedMisconceptionName: sanitizeNoLecture(raw.matchedMisconceptionName || "隐含定义域与边界失守"),
    patchRuleLabel: sanitizeNoLecture(raw.patchRuleLabel || "先查隐含边界，再写最终结论"),
    prefaceContract: sanitizeNoLecture(
      raw.prefaceContract || "小阶在这类题上老犯迷糊，待会儿它还要自己做一道同源小变式。现在先靠你帮它把这道题的坑排干净！"
    ),
    strippedElements,
    intuitionBet: {
      question: sanitizeNoLecture(raw.intuitionBet?.question || "不用动笔算，凭直觉押一注：这题最大的坑藏在哪儿？"),
      options,
      reassuranceNote: sanitizeNoLecture(raw.intuitionBet?.reassuranceNote || "不用算，猜错不扣分，押完立刻验证")
    },
    sandbox: {
      type: safeSandboxType,
      params: safeSandboxType === SANDBOX_TYPES.NONE ? {} : (raw.sandbox?.params || {})
    },
    buggyDraft,
    bugReasonOptions,
    finalAnswer: sanitizeNoLecture(raw.finalAnswer || ""),
    aiPowered: Boolean(raw.aiPowered),
    guidedTeachSteps: normalizeGuidedSteps(raw.guidedTeachSteps, raw.fullSolutionSteps),
    stuckPointHints: normalizeStuckPointHints(raw.stuckPointHints),
    fullSolutionSteps: (Array.isArray(raw.fullSolutionSteps) ? raw.fullSolutionSteps : []).map(sanitizeNoLecture),
    ...(raw.confidenceWarning ? { confidenceWarning: sanitizeNoLecture(raw.confidenceWarning) } : {}),
    verifierMeta: raw.verifierMeta || null,
    apprenticeMiniTest: {
      variantProblem: sanitizeNoLecture(raw.apprenticeMiniTest?.variantProblem || "【同源微变式】把题里的关键数微调一下，看看小阶会不会再踩同样的坑！"),
      expectedRuleIds,
      ruleChips,
      passDemo: sanitizeNoLecture(raw.apprenticeMiniTest?.passDemo || "小阶稳稳套用了你教的避坑锦囊，先检边界再求解，一次做对！"),
      failDemo: sanitizeNoLecture(raw.apprenticeMiniTest?.failDemo || "呜呜翻车了！你刚才漏叮嘱这条边界，我一头撞进坑里了，快点“打补丁”补教我一下！")
    },
    mutationSuggestion: {
      prompt: sanitizeNoLecture(raw.mutationSuggestion?.prompt || "试试改动题里的一个关键条件，看看答案会不会突然变成唯一解或无解！"),
      editableParamKey: String(raw.mutationSuggestion?.editableParamKey || "custom"),
      editableParamLabel: sanitizeNoLecture(raw.mutationSuggestion?.editableParamLabel || "改动条件 / 关键参数"),
      defaultValue: raw.mutationSuggestion?.defaultValue ?? "",
      mutationKind: raw.mutationSuggestion?.mutationKind || "generic",
      baseParams: raw.mutationSuggestion?.baseParams || {}
    },
    createdAt: raw.createdAt || new Date().toISOString()
  };
}
