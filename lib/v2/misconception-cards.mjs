import { COGNITIVE_ROUTES } from "./types.mjs";

/**
 * 16 Cross-Chapter High-Frequency Mathematical Literacy Misconception Cards
 * (M-01 ~ M-16), upgraded from the original lib/knowledge-base.mjs seed cards.
 * Every card maps across chapters rather than trapping students in textbook silos.
 */
export const MISCONCEPTION_CARDS = Object.freeze([
  {
    id: "M-01",
    sourceCardId: "modeling",
    name: "现实定义域与舍根失守",
    applicableRoutes: [COGNITIVE_ROUTES.MODELING, COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["篱笆", "靠墙", "菜园", "草坪", "小路", "降价", "涨价", "利润", "库存", "矩形", "面积", "应用题", "实际问题"],
    description: "解完一元二次方程或应用题只看数学正负，忘了代回墙长、库存、边长、价格等现实上下限舍根。",
    typicalTrapPrompt: "解出两个数学根后，直接把不符合墙长/库存/正数限制的伪解也一并保留。",
    patchRuleLabel: "解完必回现实验上下限"
  },
  {
    id: "M-02",
    sourceCardId: "equation",
    name: "除以可能为 0 的式子丢根",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["公因式", "约分", "除以", "因式分解", "一元二次方程", "解方程"],
    description: "方程两边直接同除以含未知数的公因式 (x - k)，把使公因式为 0 的真根偷偷约没。",
    typicalTrapPrompt: "看到方程两边有相同括号式子，直接两边同除约掉，漏掉令括号为 0 的解。",
    patchRuleLabel: "含字母公因式只能移项不能直接除"
  },
  {
    id: "M-03",
    sourceCardId: "equation",
    name: "二次项系数退化为 0 失察",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA, COGNITIVE_ROUTES.FUNCTION],
    keywords: ["含参", "两个实数根", "有实数根", "判别式", "k", "m", "一元二次"],
    description: "题目明确是一元二次方程或二次函数时，只算 Δ ≥ 0 却忘了锁定二次项系数 a ≠ 0。",
    typicalTrapPrompt: "只用判别式 Δ ≥ 0 得出参数范围，漏掉把 a = 0 退化成一次方程的临界点挖去。",
    patchRuleLabel: "见到一元二次先锁死 a ≠ 0"
  },
  {
    id: "M-04",
    sourceCardId: "inequality",
    name: "乘除负数忘了不等号反向",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["不等式", "大于", "小于", "解集", "负", "变号"],
    description: "把解不等式当成解方程，两边同乘或同除负数时忘了把不等号调头。",
    typicalTrapPrompt: "两边同时除以负系数后，依然保持原来的不等号方向不变。",
    patchRuleLabel: "乘除负数，不等号立刻调头"
  },
  {
    id: "M-05",
    sourceCardId: "inequality",
    name: "区间端点空心实心误判",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA, COGNITIVE_ROUTES.FUNCTION],
    keywords: ["整数解", "恰有", "不等式组", "数轴", "取值范围", "端点"],
    description: "含参不等式组求整数解个数时，不敢把参数推到整数端点上验证空心/实心能否取等号。",
    typicalTrapPrompt: "漏掉把参数踩在临界整数点上验证，写丢端点等号或错加端点等号。",
    patchRuleLabel: "参数推到临界点，空心不圈端点"
  },
  {
    id: "M-06",
    sourceCardId: "rational-numbers",
    name: "绝对值与开方符号一刀切",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["绝对值", "相反数", "平方根", "算术平方根", "有理数", "根号"],
    description: "默认 |a| = a 或 √(a²) = a，忽略字母为负数时需要补负号分情况讨论。",
    typicalTrapPrompt: "直接去掉绝对值或根号下的平方，写成原字母，不讨论负数情形。",
    patchRuleLabel: "脱绝对值和 √(a²) 先查正负"
  },
  {
    id: "M-07",
    sourceCardId: "polynomial-distributive",
    name: "完全平方与去括号漏项",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["展开", "完全平方", "去括号", "分配律", "整式", "多项式", "化简"],
    description: "把 (a + b)² 写成 a² + b² 漏掉 2ab，或括号前有负号时只给第一项变号。",
    typicalTrapPrompt: "展开平方时漏写交叉项 2ab，或去括号只变了第一项符号。",
    patchRuleLabel: "平方展开不忘 2ab，负号照顾每一项"
  },
  {
    id: "M-08",
    sourceCardId: "linear-function",
    name: "混淆截距与斜率/开口增减性",
    applicableRoutes: [COGNITIVE_ROUTES.FUNCTION],
    keywords: ["一次函数", "二次函数", "反比例函数", "斜率", "增减", "象限", "抛物线", "顶点", "图象", "图像"],
    description: "看错决定函数增减或开口方向的关键系数，或在反比例函数里跨象限直接比大小。",
    typicalTrapPrompt: "忽略自变量所在象限/对称轴分界，直接套用单调增减结论比大小。",
    patchRuleLabel: "比函数大小先看分支、对称轴与系数符号"
  },
  {
    id: "M-09",
    sourceCardId: "proportion",
    name: "把加权平均速度/变化率当算术平均",
    applicableRoutes: [COGNITIVE_ROUTES.MODELING],
    keywords: ["平均速度", "往返", "上山", "下山", "增长率", "降价率", "折扣", "百分数", "比例"],
    description: "把往返平均速度直接取 (v₁+v₂)/2，或把连续涨跌 20% 当成抵消不变，忽略时间权重与基准量变化。",
    typicalTrapPrompt: "把两个速度直接相加除以 2，或把先涨后降同一百分比当成回到原价。",
    patchRuleLabel: "平均速度按总路程÷总时间，涨跌连乘看基准"
  },
  {
    id: "M-10",
    sourceCardId: "probability",
    name: "非等可能结果直接按个数均分",
    applicableRoutes: [COGNITIVE_ROUTES.MODELING],
    keywords: ["概率", "硬币", "骰子", "抽签", "摸球", "随机", "可能性", "频率"],
    description: "把“两正、两反、一正一反”误当成 3 种等可能结果，或陷入连出多次后的赌徒谬误。",
    typicalTrapPrompt: "没有拆出所有等可能基本事件，直接数中文情形个数当分母。",
    patchRuleLabel: "算概率先确认基本事件真正等可能"
  },
  {
    id: "M-11",
    sourceCardId: "statistics",
    name: "极端值拉偏平均数误判典型水平",
    applicableRoutes: [COGNITIVE_ROUTES.MODELING],
    keywords: ["平均数", "中位数", "众数", "方差", "统计", "数据"],
    description: "存在极大/极小异常值时，盲信平均数而忽视中位数的抗干扰代表性。",
    typicalTrapPrompt: "直接用受极端值严重拉高的平均数代表全员普遍水平。",
    patchRuleLabel: "数据有极端值时对照中位数"
  },
  {
    id: "M-12",
    sourceCardId: "isosceles",
    name: "等腰分类漏检三边不等式",
    applicableRoutes: [COGNITIVE_ROUTES.GEOMETRY],
    keywords: ["等腰", "周长", "两腰", "底边", "三边"],
    description: "等腰三角形分两类算周长后，忘了用“两边之和大于第三边”淘汰围不起来的幽灵三角形。",
    typicalTrapPrompt: "把两种腰长情况的周长全都算出来并保留，忘了检验短边之和是否大于长边。",
    patchRuleLabel: "分类算完三边，必用两边之和＞第三边体检"
  },
  {
    id: "M-13",
    sourceCardId: "pythagorean",
    name: "直角三角形默认已知边全为直角边",
    applicableRoutes: [COGNITIVE_ROUTES.GEOMETRY],
    keywords: ["直角三角形", "勾股", "斜边", "直角边", "第三边"],
    description: "题干未指明哪条是斜边时，只算 √(a²+b²) 而漏掉较长边作斜边的第二解 √(b²-a²)。",
    typicalTrapPrompt: "默认题目给的两条边都是直角边，直接用平方和开方写出唯一答案。",
    patchRuleLabel: "未指明斜边时，较长边也可能是斜边"
  },
  {
    id: "M-14",
    sourceCardId: "congruence",
    name: "误用 SSA / 看图猜平行",
    applicableRoutes: [COGNITIVE_ROUTES.GEOMETRY],
    keywords: ["全等", "平行", "内错角", "同位角", "证明", "辅助线", "三角形"],
    description: "把两边及一非夹角相等 (SSA) 当成全等判定，或凭“画得像平行”直接用角相等。",
    typicalTrapPrompt: "跳过严格判定条件，直接用边边角 (SSA) 或肉眼观察得出全等/平行。",
    patchRuleLabel: "SSA 不保全等，图形结论须有严密依据"
  },
  {
    id: "M-15",
    sourceCardId: "similarity",
    name: "相似图形把面积比当成边长比",
    applicableRoutes: [COGNITIVE_ROUTES.GEOMETRY],
    keywords: ["相似", "相似比", "缩放", "面积比", "动点", "等积"],
    description: "图形边长放大到 k 倍时，误以为面积也放大到 k 倍（实际是 k² 倍），或把周长变化当面积变化。",
    typicalTrapPrompt: "把边长相似比直接当作面积比，忘记平方关系。",
    patchRuleLabel: "相似图形面积比 = 相似比的平方"
  },
  {
    id: "M-16",
    sourceCardId: "fraction-of",
    name: "分式方程忘验分母不为 0（增根）",
    applicableRoutes: [COGNITIVE_ROUTES.ALGEBRA],
    keywords: ["分式", "分母", "增根", "无解"],
    description: "去分母解分式方程得出结果后，直接交卷忘了代回最简公分母检查是否产生增根。",
    typicalTrapPrompt: "去分母算出整式方程的根后，未检验分母是否为 0 直接作答。",
    patchRuleLabel: "分式方程去分母后，必验最简公分母 ≠ 0"
  }
]);

export function getMisconceptionById(id) {
  return MISCONCEPTION_CARDS.find(c => c.id === id) || MISCONCEPTION_CARDS[0];
}

export function detectRouteAndMisconception(problemText = "") {
  const text = String(problemText || "");
  let bestCard = null;
  let bestScore = -1;

  for (const card of MISCONCEPTION_CARDS) {
    let score = 0;
    for (const kw of card.keywords) {
      if (text.includes(kw)) score += kw.length >= 3 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  if (!bestCard || bestScore <= 0) {
    // Fallback route classification by domain signals
    if (/(抛物线|函数|斜率|象限|坐标|顶点)/u.test(text)) {
      bestCard = getMisconceptionById("M-08");
    } else if (/(三角形|平行|全等|相似|角|圆|辅助线|垂直|矩形|正方形)/u.test(text)) {
      bestCard = /(矩形|草坪|篱笆|小路|面积)/u.test(text) && /(米|元|块|宽)/u.test(text)
        ? getMisconceptionById("M-01")
        : getMisconceptionById("M-14");
    } else if (/(利润|降价|涨价|速度|概率|硬币|平均|菜园|篱笆)/u.test(text)) {
      bestCard = getMisconceptionById("M-01");
    } else {
      bestCard = getMisconceptionById("M-02");
    }
  }

  let route = bestCard.applicableRoutes[0];
  if (/(抛物线|一次函数|二次函数|反比例函数|函数)/u.test(text)) route = COGNITIVE_ROUTES.FUNCTION;
  else if (/(菜园|篱笆|小路|降价|利润|库存|速度|概率|硬币|平均数|中位数)/u.test(text)) route = COGNITIVE_ROUTES.MODELING;
  else if (/(求证|证明|全等|相似|平行线|内错角|等腰|勾股|直角三角形|圆心|切线)/u.test(text)) route = COGNITIVE_ROUTES.GEOMETRY;

  return { route, card: bestCard };
}
