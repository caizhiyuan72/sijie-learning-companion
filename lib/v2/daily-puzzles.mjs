import { COGNITIVE_ROUTES, SANDBOX_TYPES, VERIFICATION_TIERS } from "./types.mjs";

/**
 * Curated seed bank of "3-Minute Counter-Intuitive Life Micro-Puzzles"
 * Shown as the SINGLE cold-start card under the main input on HomeEntry,
 * and seamlessly fed through the exact same 4-state apprentice flow!
 */
export const DAILY_MICRO_PUZZLES = Object.freeze([
  {
    id: "daily-profit-inventory",
    teaserBadge: "今日 3 分钟反直觉微谜题 · 真实建模",
    teaserTitle: "每降价 1 元多卖 2 件，为了“尽快清库存”该降多少？",
    teaserHook: "商场一件 T 恤原本每件赚 40 元、每天卖 20 件。每降价 1 元每天多卖 2 件，要让日利润达到 1200 元且尽快减少库存，小阶算出两个答案，却卡在“选大还是选小”……",
    rawProblem: "某商场销售一款进价固定的商品，原售价每件可盈利 40 元，平均每天售出 20 件。若每降价 1 元，平均每天可多售出 2 件。要使每天盈利达到 1200 元，且为了尽快减少库存，每件应降价多少元？",
    title: "降价清库存的“双解选谁”陷阱",
    route: COGNITIVE_ROUTES.MODELING,
    verificationTier: VERIFICATION_TIERS.A_DETERMINISTIC,
    matchedMisconceptionId: "M-01",
    matchedMisconceptionName: "现实定义域与舍根失守",
    patchRuleLabel: "解完必回现实目标（如清库存/墙长）筛根",
    prefaceContract: "小阶总在这类降价利润题上搞反“舍哪一个根”。待会儿它还要自己做一道同款变式，先靠你帮它把这道题的坑排明白！",
    strippedElements: [
      { label: "单件原利", value: "40 元，设每件降价 x 元 ⇒ 现单利 (40 - x) 元" },
      { label: "销量变化", value: "原卖 20 件，每降 1 元多卖 2 件 ⇒ 现卖 (20 + 2x) 件" },
      { label: "利润目标", value: "(40 - x)(20 + 2x) = 1200" },
      { label: "隐藏开关", value: "“尽快减少库存” ⇒ 同利润下销量越大（降价越多）越好！" }
    ],
    intuitionBet: {
      question: "不用动笔算，凭直觉押一注：要“尽快减少库存”，应该选降价少一点的方案，还是降价多一点的方案？",
      options: ["降价多一点（卖得更快、清库存更狠）", "降价少一点（单件赚得高、更划算）"],
      reassuranceNote: "不用算，猜错不扣分，押完直接拖滑块看利润和销量！"
    },
    sandbox: {
      type: SANDBOX_TYPES.VALUE_PROBE,
      params: {
        variableName: "x",
        variableLabel: "每件降价 x（元）",
        min: 0,
        max: 35,
        step: 1,
        default: 5,
        targetFormulaIndex: 2,
        targetValue: 1200,
        formulas: [
          { label: "单件盈利", expr: "40 - x", unit: "元" },
          { label: "每日销量", expr: "20 + 2 * x", unit: "件" },
          { label: "每日总利润", expr: "(40 - x) * (20 + 2 * x)", unit: "元", targetValue: 1200 }
        ]
      }
    },
    buggyDraft: [
      { stepIndex: 1, content: "设每件降价 x 元，则每件盈利 (40 - x) 元，每天售出 (20 + 2x) 件。", isBuggyStep: false },
      { stepIndex: 2, content: "列方程 (40 - x)(20 + 2x) = 1200，化简得 x² - 30x + 200 = 0，解得 x₁ = 10，x₂ = 20。", isBuggyStep: false },
      { stepIndex: 3, content: "因为降价少一点单件利润更高，所以舍去 x = 20，最终决定降价 10 元！", isBuggyStep: true }
    ],
    bugReasonOptions: [
      { id: "opt-inventory", label: "搞反了“尽快减库存”：x=20 销量更大", isCorrectReason: true, feedback: "一针见血！x=10 每天卖 40 件，x=20 每天狂卖 60 件，利润都是 1200 元，清库存当然选 x = 20！" },
      { id: "opt-roots", label: "方程解错了，根本没有 x=20 这个根", isCorrectReason: false, feedback: "把 x=20 代进去算算：(40-20)×(20+40) = 20×60 = 1200，数学根其实完全没错哦！" },
      { id: "opt-both", label: "两个都是正数，所以 10 和 20 都要保留", isCorrectReason: false, feedback: "题干特意加了“尽快减少库存”这条现实开关，就是用来二选一筛根的！" }
    ],
    finalAnswer: "每件应降价 20 元",
    guidedTeachSteps: [
      {
        stepIndex: 1,
        title: "第 1 步 · 用 x 表示现单利和现销量",
        prompt: "设每件降价 x 元。原本每件赚 40 元、每天卖 20 件，每降 1 元多卖 2 件，降价后怎么表示？",
        options: [
          { id: "p1-ok", label: "现单利 (40 - x) 元，现销量 (20 + 2x) 件", isCorrect: true, explanation: "完全准确！降价 x 元单件少赚 x 元，销量则增加 2x 件。" },
          { id: "p1-w1", label: "现单利 (40 - x) 元，现销量 (20 + x) 件", isCorrect: false, explanation: "再看题干：“每降价 1 元，平均每天多售出 2 件”，所以降 x 元会多卖 2x 件。" },
          { id: "p1-w2", label: "现单利 (40 + x) 元，现销量 (20 + 2x) 件", isCorrect: false, explanation: "降价后单件盈利会减少，应该是 40 - x。" }
        ],
        takeaway: "降价 x 元 ⇒ 现单利 (40 - x) 元，现销量 (20 + 2x) 件。"
      },
      {
        stepIndex: 2,
        title: "第 2 步 · 列方程并化简求解",
        prompt: "日总利润 = 单件盈利 × 日销量 = 1200，列式 (40 - x)(20 + 2x) = 1200 化简后的两个解是？",
        options: [
          { id: "p2-ok", label: "x² - 30x + 200 = 0 ⇒ x₁ = 10，x₂ = 20", isCorrect: true, explanation: "漂亮！展开得 -2x² + 60x + 800 = 1200，同除 -2 得 x² - 30x + 200 = 0，拆成 (x-10)(x-20)=0。" },
          { id: "p2-w1", label: "x² - 30x + 200 = 0 ⇒ 只有唯一解 x = 10", isCorrect: false, explanation: "检查一下 x = 20：(40-20)×(20+40) = 20×60 = 1200，也是方程的根。" },
          { id: "p2-w2", label: "x² + 30x + 200 = 0 ⇒ x = -10 或 -20", isCorrect: false, explanation: "移项整理时符号反了，40×2x - 20x = +60x，移到右边变 -60x。" }
        ],
        takeaway: "解方程 (40 - x)(20 + 2x) = 1200 得两根 x₁ = 10，x₂ = 20。"
      },
      {
        stepIndex: 3,
        title: "第 3 步 · 按“尽快减少库存”筛根",
        prompt: "x = 10 和 x = 20 利润都是 1200 元，结合“尽快减少库存”应该保留哪一个？",
        options: [
          { id: "p3-ok", label: "保留 x = 20（每天卖 60 件，比 x=10 的 40 件清库存更快）", isCorrect: true, explanation: "通透！相同利润下，降价越多销量越大，库存清空越快，所以最终答降价 20 元。" },
          { id: "p3-w1", label: "保留 x = 10（单件赚得更多）", isCorrect: false, explanation: "题干要求的是“尽快减少库存”而不是“单件利润最高”，需要比较销量大小。" }
        ],
        takeaway: "经现实目标筛选：x = 20 销量更大，故每件应降价 20 元。"
      }
    ],
    stuckPointHints: [
      { id: "sp-p1", label: "不知道“每降 1 元多卖 2 件”怎么写进式子", hint: "可以先试具体数：降 1 元多卖 2 件，降 5 元多卖 2×5 = 10 件，所以降 x 元就多卖 2x 件，现销量就是 20 + 2x。" },
      { id: "sp-p2", label: "(40 - x)(20 + 2x) = 1200 展开后不会因式分解", hint: "展开得 800 + 80x - 20x - 2x² = 1200，整理为 2x² - 60x + 400 = 0，两边同除以 2 得 x² - 30x + 200 = 0，找两个和为 30、积为 200 的数：10 和 20。" },
      { id: "sp-p3", label: "不知道“尽快减少库存”到底该选 10 还是 20", hint: "把 x = 10 和 x = 20 分别代回销量 (20 + 2x)：一个是 40 件，一个是 60 件，卖得多库存才能降得快！" }
    ],
    fullSolutionSteps: [
      "设每件商品应降价 x 元，则每件盈利为 (40 - x) 元，每天销量为 (20 + 2x) 件。",
      "依题意列方程：(40 - x)(20 + 2x) = 1200，展开整理得 x² - 30x + 200 = 0。",
      "因式分解 (x - 10)(x - 20) = 0，解得 x₁ = 10，x₂ = 20。",
      "回看现实条件：x = 10 时每天卖 40 件，x = 20 时每天卖 60 件；为了“尽快减少库存”，应取销量更大的方案，故每件应降价 20 元。"
    ],
    apprenticeMiniTest: {
      variantProblem: "【小阶实战变式】若把目标日利润改成 1150 元（方程 (40-x)(20+2x)=1150 ⇒ x≈7.9 或 22.1），且要求“尽量少降价保住品牌定位”，小阶应该怎么筛根？",
      expectedRuleIds: ["rule-eq", "rule-goal"],
      ruleChips: [
        { id: "rule-eq", label: "先列 (单件利)×(现销量)=目标总利" },
        { id: "rule-goal", label: "按“保定位/清库存”等现实目标筛根" },
        { id: "rule-always-big", label: "永远无脑选更大的那个正根" }
      ],
      passDemo: "小阶稳稳落笔：先按 (40-x)(20+2x)=1150 算出两根，再紧盯新目标“尽量少降价”，精准锁定较小的降价方案，实战一次过关！",
      failDemo: "呜呜翻车了！你没叮嘱我看题干里的现实目标开关，我惯性又把两个根全写上去（或选反了），快点“打补丁”补提醒我一下！"
    },
    mutationSuggestion: {
      prompt: "试试把题里的目标利润从 1200 元改成 1300 元（或把“尽快减库存”改成“单件至少赚 25 元”），看看方程会发生什么突变！",
      editableParamKey: "targetProfit",
      editableParamLabel: "修改目标日利润（元）",
      defaultValue: 1300,
      mutationKind: "profit_model",
      baseParams: { baseProfit: 40, baseSales: 20, salesStep: 2, targetProfit: 1200 }
    }
  },
  {
    id: "daily-road-shift",
    teaserBadge: "今日 3 分钟反直觉微谜题 · 几何平移",
    teaserTitle: "草坪中间修十字小路，怎么算面积居然不用减重叠块？",
    teaserHook: "长 32 米、宽 20 米的矩形草坪里要修一横一竖两条同样宽的小路，让剩余绿地正好 540 平方米。把小路往边上“推一推”，奇迹就发生了！",
    rawProblem: "在一块长 32 米、宽 20 米的矩形草坪中，修建一横一竖两条宽均为 x 米的小路，使剩余草坪面积为 540 平方米，求小路的宽 x。",
    title: "草坪十字小路的“平移变魔术”与舍根坑",
    route: COGNITIVE_ROUTES.GEOMETRY,
    verificationTier: VERIFICATION_TIERS.B_LOGIC_GATED,
    matchedMisconceptionId: "M-01",
    matchedMisconceptionName: "现实定义域与舍根失守",
    patchRuleLabel: "小路宽度必须小于草坪短边（x < 20）",
    prefaceContract: "小阶一看到十字交叉小路就晕头转向，还老忘了检查小路宽能不能比草坪本身还宽！快拉一拉沙盒带它看穿这招平移大法！",
    strippedElements: [
      { label: "原草坪", value: "长 32 米，宽 20 米（原总面积 640 ㎡）" },
      { label: "平移绝招", value: "把横路推到最顶、竖路推到最右，剩余草坪拼成完整新矩形！" },
      { label: "新矩形尺寸", value: "长 (32 - x) 米，宽 (20 - x) 米" },
      { label: "隐藏红线", value: "剩余面积 (32 - x)(20 - x) = 540，且必须 0 < x < 20" }
    ],
    intuitionBet: {
      question: "凭直觉押一注：把十字小路从正中间平移到草坪边缘，剩余绿色草坪的总面积会变大、变小还是纹丝不动？",
      options: ["纹丝不动，直接拼成一个整矩形更好算！", "面积会变大，因为路口不再十字重叠了"],
      reassuranceNote: "不用算，猜错不扣分，押完亲手把小路推到边上验证！"
    },
    sandbox: {
      type: SANDBOX_TYPES.GEOMETRY_TEMPLATE,
      params: {
        template: "road_shift",
        width: 32,
        height: 20,
        roadWidth: 2,
        targetArea: 540
      }
    },
    buggyDraft: [
      { stepIndex: 1, content: "将十字小路平移到矩形边缘，剩余草坪长 (32 - x) 米、宽 (20 - x) 米。", isBuggyStep: false },
      { stepIndex: 2, content: "列方程 (32 - x)(20 - x) = 540，展开得 x² - 52x + 100 = 0，解得 x₁ = 2，x₂ = 50。", isBuggyStep: false },
      { stepIndex: 3, content: "因为 2 和 50 都是正数，所以小路宽可以是 2 米或 50 米！", isBuggyStep: true }
    ],
    bugReasonOptions: [
      { id: "opt-wider", label: "x=50 比整个草坪(20米)还宽，必须舍去", isCorrectReason: true, feedback: "哈哈抓个正着！20 米宽的草坪里哪修得出 50 米宽的小路，32-50 还是负数呢！" },
      { id: "opt-overlap", label: "平移后漏减了中间 x² 那块重叠面积", isCorrectReason: false, feedback: "平移拼成 (32-x)(20-x) 已经自动把十字重叠块处理干净啦，方程是对的！" },
      { id: "opt-factor", label: "x² - 52x + 100 拆不出 (x-2)(x-50)", isCorrectReason: false, feedback: "检验一下：2+50=52，2×50=100，因式分解完全正确哦！" }
    ],
    fullSolutionSteps: [
      "利用平移思想，将横竖两条小路分别移到矩形草坪边缘，剩余草坪拼成一个长为 (32 - x) 米、宽为 (20 - x) 米的矩形。",
      "列方程：(32 - x)(20 - x) = 540，整理得 x² - 52x + 100 = 0。",
      "因式分解 (x - 2)(x - 50) = 0，解得 x₁ = 2，x₂ = 50。",
      "检验现实范围：0 < x < 20，故 x = 50 不合题意舍去，小路的宽为 2 米。"
    ],
    apprenticeMiniTest: {
      variantProblem: "【小阶实战变式】若草坪长 30 米、宽 20 米，修同样宽的十字小路使剩余面积为 504 平方米（x² - 50x + 96 = 0 ⇒ x = 2 或 48），小阶该怎么答？",
      expectedRuleIds: ["rule-shift", "rule-bound"],
      ruleChips: [
        { id: "rule-shift", label: "先平移拼整矩形：(a-x)(b-x)=剩余面积" },
        { id: "rule-bound", label: "必查 0 < x < 短边，把超宽大根舍去" },
        { id: "rule-keep-pos", label: "只要是正数根全都保留" }
      ],
      passDemo: "小阶自信秒杀：平移列式 (30-x)(20-x)=504 得 x=2 或 48，立刻用 0 < x < 20 一刀砍掉 48，稳稳答出 2 米！",
      failDemo: "哎呀我又把 48 米宽的“巨无霸小路”写进答案里了！快点“打补丁”叮嘱我检查 0 < x < 短边！"
    },
    mutationSuggestion: {
      prompt: "试试把草坪目标剩余面积改成 640 平方米（或 100 平方米），看看小路宽度会怎么变！",
      editableParamKey: "targetArea",
      editableParamLabel: "修改目标剩余面积（㎡）",
      defaultValue: 400,
      mutationKind: "road_shift",
      baseParams: { width: 32, height: 20, targetArea: 540 }
    }
  },
  {
    id: "daily-parabola-zero",
    teaserBadge: "今日 3 分钟反直觉微谜题 · 函数退化",
    teaserTitle: "含参方程 (k - 1)x² + 2x + 1 = 0 有实根，k = 1 能要吗？",
    teaserHook: "同样是一道含参方程，题目写“关于 x 的一元二次方程”和只写“关于 x 的方程”，答案竟然差了一个致命临界点！",
    rawProblem: "若关于 x 的一元二次方程 (k - 1)x² + 2x + 1 = 0 有实数根，求实数 k 的取值范围。",
    title: "“k = 1”那一毫秒，抛物线突然拉直了！",
    route: COGNITIVE_ROUTES.FUNCTION,
    verificationTier: VERIFICATION_TIERS.A_DETERMINISTIC,
    matchedMisconceptionId: "M-03",
    matchedMisconceptionName: "二次项系数退化为 0 失察",
    patchRuleLabel: "见到一元二次，第一秒锁死 a ≠ 0",
    prefaceContract: "小阶每次看到“有实数根”就冲上去猛算 Δ ≥ 0，从来不看二次项前面藏着参数！先帮它看清 k = 1 那一瞬间图像发生了什么！",
    strippedElements: [
      { label: "方程身份", value: "明确指明是“一元二次方程” ⇒ 二次项系数 k - 1 ≠ 0" },
      { label: "各系数", value: "a = k - 1，b = 2，c = 1" },
      { label: "实根条件", value: "判别式 Δ = 2² - 4(k - 1)×1 = 8 - 4k ≥ 0" },
      { label: "双重红线", value: "同时满足 k ≤ 2 与 k ≠ 1" }
    ],
    intuitionBet: {
      question: "凭直觉押一注：把图像 y = (k - 1)x² + 2x + 1 的 k 慢慢滑到 1，抛物线会直接消失，还是瞬间拉直成一条直线？",
      options: ["瞬间拉直变成一条斜直线（退化成一次方程）", "整个图像直接从坐标系里消失"],
      reassuranceNote: "不用算，猜错不扣分，押完拖动滑块 k 亲眼看！"
    },
    sandbox: {
      type: SANDBOX_TYPES.FUNCTION_AXIS,
      params: {
        fnType: "quadratic",
        note: "拖滑块把二次项系数 a = k - 1 推到 0 看看！",
        sliders: [
          { name: "a", label: "系数 a (即 k-1)", min: -2, max: 2, step: 0.2, default: 1 },
          { name: "b", label: "系数 b", min: -4, max: 4, step: 0.5, default: 2 },
          { name: "c", label: "系数 c", min: -4, max: 4, step: 0.5, default: 1 }
        ]
      }
    },
    buggyDraft: [
      { stepIndex: 1, content: "由方程 (k - 1)x² + 2x + 1 = 0 读出 a = k - 1，b = 2，c = 1。", isBuggyStep: false },
      { stepIndex: 2, content: "因为方程有实数根，所以 Δ = 2² - 4(k - 1)×1 = 8 - 4k ≥ 0。", isBuggyStep: false },
      { stepIndex: 3, content: "解得 k ≤ 2，因此 k 的取值范围就是 k ≤ 2！", isBuggyStep: true }
    ],
    bugReasonOptions: [
      { id: "opt-a-zero", label: "漏挖退化点 k=1：此时二次项消失", isCorrectReason: true, feedback: "太准了！k = 1 时方程变成 2x + 1 = 0，已经不是一元二次方程了，必须写 k ≤ 2 且 k ≠ 1！" },
      { id: "opt-delta-gt", label: "有实数根必须 Δ > 0，不能取等于 0", isCorrectReason: false, feedback: "注意题干说“有实数根”而不是“有两个不相等的实数根”，Δ = 0 的重根也是合法的哦！" },
      { id: "opt-delta-calc", label: "判别式算错了，8 - 4k 应该是 4 - 4k", isCorrectReason: false, feedback: "4 - 4(k-1) = 4 - 4k + 4 = 8 - 4k，展开负负得正没算错！" }
    ],
    fullSolutionSteps: [
      "因为题目明确是关于 x 的一元二次方程，所以二次项系数 k - 1 ≠ 0，即 k ≠ 1。",
      "方程有实数根，要求判别式 Δ = 2² - 4(k - 1)×1 = 8 - 4k ≥ 0，解得 k ≤ 2。",
      "综合两个条件，实数 k 的取值范围是 k ≤ 2 且 k ≠ 1。"
    ],
    apprenticeMiniTest: {
      variantProblem: "【小阶实战变式】若关于 x 的一元二次方程 (m - 2)x² - 4x + 2 = 0 有实数根，求 m 的取值范围。",
      expectedRuleIds: ["rule-nonzero", "rule-delta"],
      ruleChips: [
        { id: "rule-nonzero", label: "第一秒锁死二次项系数 m - 2 ≠ 0" },
        { id: "rule-delta", label: "再算判别式 Δ = b² - 4ac ≥ 0" },
        { id: "rule-pos-m", label: "参数 m 必须大于 0" }
      ],
      passDemo: "小阶稳如老狗：先写 m - 2 ≠ 0 得 m ≠ 2，再算 Δ = 16 - 8(m - 2) ≥ 0 得 m ≤ 4，合并写下 m ≤ 4 且 m ≠ 2，满分通关！",
      failDemo: "呜呜翻车了！你忘了提醒我先锁二次项系数 m - 2 ≠ 0，我直接交了 m ≤ 4，把 m = 2 的退化点漏进去了！快点“打补丁”！"
    },
    mutationSuggestion: {
      prompt: "试试把常数项 c 从 1 改成 2（或直接令 k = 1），让确定性引擎验证一下解的状态怎么突变！",
      editableParamKey: "k",
      editableParamLabel: "代入具体参数 k 试探方程",
      defaultValue: 1,
      mutationKind: "quadratic_param",
      baseParams: { k: 1, b: 2, c: 1 }
    }
  }
]);

export function getDailyPuzzle(index = 0) {
  const safeIdx = ((Number(index) || 0) % DAILY_MICRO_PUZZLES.length + DAILY_MICRO_PUZZLES.length) % DAILY_MICRO_PUZZLES.length;
  return DAILY_MICRO_PUZZLES[safeIdx];
}

export function getDailyPuzzleById(id) {
  return DAILY_MICRO_PUZZLES.find(p => p.id === id) || null;
}
