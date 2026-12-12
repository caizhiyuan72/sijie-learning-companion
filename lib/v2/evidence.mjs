import { clauses } from "./exploration.mjs";
import { requireInput } from "./orchestrator.mjs";

// Each tag describes the mathematical demand, never a claim about the learner's intent.
const concepts = {
  growth: ["区分销量与增量", "连续增长的基数", "增长因子的取值"],
  profit: ["降价与销量的联动", "总利润的两个因素", "清库存的限制"],
  road: ["平移后的边长", "交叉区域重复计数", "路宽的范围"],
  garden: ["靠墙一边不用围", "面积与边长关系", "墙长的限制"],
  angles: ["总份数的计算", "内角和与每份角度", "最大角对应的份数"],
  area: ["底与垂直高度", "三角形与长方形的面积比"],
  dice: ["等可能的有序结果", "相同点数和的不同排列"],
  balance: ["等式两边同步运算", "系数的逆运算"],
  percent: ["涨价后的基数", "降价时的基数"],
  curve: ["二次项不能消失", "有实根的判别条件"],
  quad: ["实根个数的判断", "开平方的分支"],
  line: ["斜率与变化量", "代入时常数项不变"],
  ratio: ["比例中的对应项", "等式两边同时去分母"],
  axis: ["系数符号与不等号方向", "端点是否取到"],
};
// Map an observed wrong method to its prerequisite. It is not evidence that a student never read it.
const prerequisites = {
  growth: ["销量包含上月已有的销量", "月增长率相同，基数逐月更新", "相邻月份销量均为正数"],
  profit: ["每降价一元，销量增加两件", "单件利润随降价而减少", "相同总利润下优先清库存"],
  garden: ["靠墙围三边", "靠墙的边可以短于墙长", "靠墙边不能超过墙长"],
  road: ["两路等宽，横竖各一条", "小路交叉处只算一次", "路宽不能超过短边"],
  curve: ["题设是一元二次方程", "有实根也包含重根"],
  axis: ["除数的正负决定方向", "原不等式是否允许相等"],
  dice: ["两颗骰子独立且公平", "两颗骰子可以区分"],
  balance: ["两侧原本相等", "未知数与系数相乘"],
  area: ["高与对应的底边垂直", "比较对象同底等高"],
  percent: ["涨幅表示增加的部分", "降价以涨后价格为基数"],
  angles: ["三个内角的份数都要计入", "三个内角和为平角", "求最大角而非内角和"],
  line: ["一次项系数表示变化率", "只代入变量"],
  quad: ["在实数范围内求解", "判别式为正时有两个分支"],
  ratio: ["相等的是比值", "两侧需同步变换"],
};
export function capture(r, b) {
  const g = r.progress,
    s = r.sets,
    guide = ["guide", "hint"].includes(b.action),
    exam = b.action === "teach";
  if (!guide && !exam && !["reason", "repair"].includes(b.action)) return;
  const p = exam ? r.exam?.v : r.payload;
  if (!p) return;
  const i = guide ? g.index : exam ? r.exam.focus : g.bug;
  const step = p.steps[i];
  const expanded = p.kind === "balance" && p.params.inside !== undefined;
  const n = expanded ? i - 1 : i;
  if (!step) return;
  const options = guide
    ? (g.confirm ? s.confirm : s.guide)[i]
    : exam
      ? r.exam.rules
      : b.action === "repair"
        ? s.repair
        : s.reasons;
  const picked =
    options?.filter((o) =>
      exam ? Array.isArray(b.selectedRuleIds) && b.selectedRuleIds.includes(o.id) : b.id === o.id,
    ) || [];
  const wrongLine = b.action === "reason" && g.selected !== g.bug;
  const task = wrongLine ? "辨别草稿的错误行" : guide && g.confirm ? "判断理由 · " + step.ask : step.ask;
  return {
    action: b.action,
    stage: guide ? 1 : exam ? 3 : 2,
    index: i,
    help: g.help,
    point: n < 0 ? "分配律漏乘" : concepts[p.kind]?.[n] || step.ask,
    related: wrongLine ? null : n < 0 ? "括号外的系数作用于每一项" : prerequisites[p.kind]?.[n],
    key: guide ? "guide-" + i : exam ? "teach" : "draft-" + b.action,
    task,
    answer:
      (b.action === "reason" ? "第" + (g.selected + 1) + "行 · " : "") +
      picked.map((o) => o.label).join(" / "),
    mistake: wrongLine
      ? "把成立的一行当成错误"
      : picked
          .filter((o) => !o.correct)
          .map((o) => o.label)
          .join(" / "),
    confused: b.action === "hint" && /不懂|不明白|不会|没懂|不理解|没看懂|看不懂/.test(b.question || ""),
    reference: !r.payload.verified || p.verified === false,
  };
}
function save(r, event) {
  (r.events ??= []).push({ ...event, time: new Date().toISOString() });
  if (r.events.length > 240) r.events.splice(0, r.events.length - 240);
}
export function record(r, ev) {
  if (!ev) return;
  const g = r.progress;
  const failed = !!(ev.stage === 1 && g.skipped ? g.guideFeedback : g.feedback);
  ev.result =
    ev.action === "hint"
      ? "help"
      : !failed
        ? "correct"
        : ev.action === "teach" && !ev.mistake
          ? "partial"
          : "wrong";
  ev.help = ev.stage === 1 ? (ev.action === "hint" ? Math.max(g.help, 1) : ev.help) : r.exam?.tip ? 1 : 0;
  save(r, ev);
  if (ev.result === "correct" || ev.result === "partial") {
    r.streak = null;
    r.check = null;
    return;
  }
  if (!["wrong", "help"].includes(ev.result)) return;
  const n = r.streak?.key === ev.key ? r.streak.n + 1 : 1;
  r.streak = { key: ev.key, n };
  if (n !== 2 || r.asked?.includes(ev.key)) return;
  (r.asked ??= []).push(ev.key);
  const facts = clauses(ev.stage === 3 ? r.exam.v : r.payload);
  if (facts.length > 1)
    r.check = { key: ev.key, point: ev.point, stage: ev.stage, facts, reference: ev.reference };
  return ev.stage;
}
export function respond(r, ids) {
  requireInput(
    r.check &&
      Array.isArray(ids) &&
      ids.every((i) => Number.isInteger(i) && i >= 0 && i < r.check.facts.length) &&
      new Set(ids).size === ids.length,
  );
  const { facts, ...rest } = r.check;
  save(r, {
    ...rest,
    action: "conditions",
    result: ids.length ? "report" : "skip",
    used: ids.map((i) => facts[i]),
    omitted: ids.length ? facts.filter((_, i) => !ids.includes(i)) : [],
  });
  r.check = null;
}
