import { requireInput } from "./orchestrator.mjs";
const day = 86400000;
export function period(params, now = Date.now()) {
  const days = Number(params.get("days") || 7),
    today = Math.floor((now + day / 3) / day) * day - day / 3;
  if (params.has("from") || params.has("to")) {
    const dates = ["from", "to"].map((k) => params.get(k));
    requireInput(
      dates.every((s) => /^\d{4}-\d\d-\d\d$/.test(s)),
      "请选择起止日期。",
      400,
    );
    requireInput(
      dates.every((s) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s),
      "日期无效。",
      400,
    );
    const [start, end] = dates.map((s) => Date.parse(s + "T00:00:00+08:00"));
    requireInput(end >= start, "结束日期不能早于开始日期。", 400);
    return [start, end + day];
  }
  requireInput([1, 7, 30].includes(days), "请选择时间范围。", 400);
  return [today - (days - 1) * day, today + day];
}
// Short classroom prompts are available even when AI is offline.
const questions = {
  growth: [
    "每次增长都从同一个数开始吗？",
    "100 连续增长两次 10% 得到 121，直接加 20% 只得到 120。",
    "80 本连续增长两个月，每月增长 50%，第二个月多卖几本？",
    "售价先上调再下调同一百分比，会回到原价吗？",
  ],
  percent: [
    "第二张价签上写的是什么数？",
    "100 元涨 20% 再降 20% 只剩 96 元。",
    "200 元先降再涨各 10%，最后多少钱？",
    "同一个班连续两次扩招 10%，总共扩招了多少百分比？",
  ],
  garden: [
    "哪几条边要用篱笆，墙长又限制了什么？",
    "篱笆长 20 米，宽 4 米时长为 12 米，10 米的墙放不下。",
    "面积 48 平方米，篱笆长 20 米，墙改为 14 米，有几种围法？",
    "求路宽时，为什么比草坪短边还大的根不能用？",
  ],
  road: [
    "路口算了几遍，移到边上会改变面积吗？",
    "两条宽 2 米的路相交，面积直接相加会多算 4 平方米。",
    "长 12 米宽 8 米的草坪，两条相交的横竖路各宽 1 米，还剩多大？",
    "求两个社团总人数时，兼报的人怎么办？",
  ],
  profit: [
    "单件利润和销量分别怎么变？",
    "每件赚 10 元卖 5 件，比每件赚 4 元卖 10 件赚得多。",
    "每件赚 8 元卖 10 件，每降一元多卖 2 件，降一元合算吗？",
    "周长相同的长方形，长越大面积越大吗？",
  ],
  balance: [
    "把同一操作写在等号两侧，能还原吗？",
    "3(x + 2) 取 x = 0 得 6，写成 3x + 2 却得 2。",
    "解 2(x + 4) = 18，如何代回核对？",
    "把一个长方形分成两块，怎样用面积解释分配律？",
  ],
  axis: [
    "除数的符号和等号分别影响哪一步？",
    "1 < 2，两边乘 −1 后，−1 > −2。",
    "把 −2x ≥ 6 画在数轴上。",
    "比较 y = −2x 上横坐标为 1 和 2 的两个点的高度。",
  ],
  quad: [
    "先看判别式，再看要保留几个分支。",
    "x² = 4 的解还包括 −2。",
    "比较 x² = 0 和 x² = −1 的实根个数。",
    "抛物线与横轴相切时，方程有几个不同的根？",
  ],
  dice: [
    "红骰子和蓝骰子分别掷出了几？",
    "红 1 蓝 2 和红 2 蓝 1 点数和相同，结果不同。",
    "两颗骰子的点数和为 4，有几种排列？",
    "从甲乙丙中选班长和副班长，调换职位算同一种吗？",
  ],
  area: [
    "哪条线段真正垂直于底边？",
    "顶点沿平行线移动时，斜边变长，高却不变。",
    "底 6 高 4 的三角形，顶点水平移 2 个单位，面积怎样变化？",
    "水平直线上的点到横轴的距离为什么相等？",
  ],
  line: [
    "哪个量随横坐标改变？",
    "y = −2x + 3 在 x = 0 时取 3，与斜率不同。",
    "把直线向上平移 2 个单位，斜率变吗？",
    "出租车起步价和里程单价分别对应哪一项？",
  ],
  angles: [
    "一个平角被分成几份？",
    "角度比是 1∶2∶3 时，最大角占一半，不能占整个平角。",
    "三角形内角比是 2∶3∶4，最大角是多少？",
    "把 90 元按同样的比例分配，每份对应多少元？",
  ],
  ratio: [
    "把两个比写成分数，去分母时两边乘了什么？",
    "1/2 = 2/4，但只把左边乘 2 后就不相等了。",
    "求 x/6 = 4/8 中的 x。",
    "相似三角形中，对应边顺序改变会怎样？",
  ],
};
questions.curve = questions.quad;
export function diagnose(rounds, profiles, range) {
  const names = new Map(profiles.map((p) => [p.playerId, p.name]));
  const inside = (t) => Date.parse(t) >= range[0] && Date.parse(t) < range[1];
  const people = new Map(),
    grouped = new Map();
  let unknown = 0,
    reference = 0;
  for (const r of rounds) {
    if (r.mode !== "studio") continue;
    if (!r.events?.length) {
      if (inside(r.updatedAt)) unknown++;
      continue;
    }
    const streams = new Map();
    for (const e of r.events) {
      if (!inside(e.time)) continue;
      if (e.reference) {
        reference++;
        continue;
      }
      if (!streams.has(e.key)) streams.set(e.key, []);
      streams.get(e.key).push(e);
    }
    for (const list of streams.values()) {
      const errors = list.filter((e) => e.result === "wrong");
      const hints = list.filter((e) => e.result === "help");
      if (!errors.length && hints.length < 2) continue;
      const first = errors.find((e) => e.mistake !== "把成立的一行当成错误") || errors[0] || hints[0],
        p = first.stage === 3 ? r.exam.v : r.payload;
      const tag =
        errors.length && errors.every((e) => e.mistake === "把成立的一行当成错误")
          ? "辨别草稿的错误行"
          : first.point;
      if (!grouped.has(tag)) grouped.set(tag, []);
      if (!people.has(r.playerId)) people.set(r.playerId, people.size + 1);
      const student = people.get(r.playerId);
      const resolved = list
        .slice(list.lastIndexOf(errors.at(-1) || hints.at(-1)) + 1)
        .some((e) => e.result === "correct");
      const status = !errors.length
        ? "反复求助"
        : !resolved
          ? "待修正"
          : hints.length || list.some((e) => e.result === "correct" && e.help)
            ? "帮助后修正"
            : "自主修正";
      grouped.get(tag).push({
        student,
        name: names.get(r.playerId) || "匿名同学 " + student,
        problem: p.rawProblem,
        stage: first.stage,
        resolved,
        status,
        kind: p.kind,
        events: list.map(({ time, answer, mistake, result, help, task, used, omitted, related }) => ({
          time,
          answer,
          mistake,
          result,
          help,
          task,
          used,
          omitted,
          related,
        })),
      });
    }
  }
  const groups = Array.from(grouped, ([point, rows]) => {
    const count = (a) => new Set(a.map((x) => x.student)).size;
    const tally = (field) => {
      const map = new Map();
      for (const row of rows)
        for (const e of row.events) {
          const values =
            field === "omitted" ? e.omitted || [] : e.result === "wrong" && e[field] ? [e[field]] : [];
          for (const s of values) {
            if (!map.has(s)) map.set(s, new Set());
            map.get(s).add(row.student);
          }
        }
      return Array.from(map, ([label, set]) => ({ label, count: set.size })).sort(
        (a, b) => b.count - a.count,
      );
    };
    const priority = ["待修正", "帮助后修正", "自主修正", "反复求助"];
    const totals = Object.fromEntries(priority.map((k) => [k, 0]));
    const perStudent = new Map();
    for (const row of rows)
      perStudent.set(row.student, Math.min(perStudent.get(row.student) ?? 4, priority.indexOf(row.status)));
    for (const i of perStudent.values()) totals[priority[i]]++;
    return {
      point,
      totals,
      prompts:
        point === "辨别草稿的错误行"
          ? [
              "把每一行单独拿出来，它用到了哪些条件？",
              "若上一行把 x 算成了 3，下一行说两边同加 1 仍相等，这条规则本身没有错。",
              "请交换两份草稿，指出最早偏离题意的位置。",
              "检查一道几何证明，给每一行写上它的依据。",
            ]
          : questions[rows[0].kind],
      rows: rows.sort((a, b) => Number(a.resolved) - Number(b.resolved)),
      count: count(rows),
      open: totals["待修正"],
      related: tally("related"),
      errors: tally("mistake"),
      conditions: tally("omitted"),
    };
  }).sort((a, b) => b.open - a.open || b.count - a.count);
  return { groups, unknown, reference, students: people.size };
}
const cache = new Map();
export async function teacherReport(store, model, params, advice = false) {
  const range = period(params);
  const report = diagnose(await store.v2Rounds(), await store.v2Profiles(), range);
  if (!advice) return report;
  const group = report.groups.find((g) => g.point === params.get("point"));
  requireInput(group, "卡点记录已变化，请刷新。", 409);
  // All evidence sent to the model is program-authored (unverified work is excluded).
  const summary = {
    point: group.point,
    count: group.count,
    unresolved: group.open,
    errors: group.errors.slice(0, 4),
    related: group.related,
    stages: [...new Set(group.rows.map((r) => r.stage))],
    selfReports: group.rows.flatMap((r) => r.events).filter((e) => e.used?.length).length,
  };
  const key = JSON.stringify([summary, group.rows.map((r) => r.events.at(-1).time)]);
  if (cache.has(key)) return cache.get(key);
  requireInput(
    model?.generateVerified && (await model.status()).configured,
    "尚未启用 DeepSeek，可以先查看作答证据。",
    503,
  );
  const fields = ["cause", "ask", "example", "practice", "explore"];
  const { candidate } = await model.generateVerified({
    purpose: "教师教学建议",
    maxTokens: 800,
    messages: [
      {
        role: "system",
        content:
          '根据匿名数学作答统计，给初中老师五句可用的教学建议。原因只能是假设，不给学生贴标签，不虚构学生作答。输出 JSON {"cause":"可能原因","ask":"当面追问","example":"具体数学反例","practice":"巩固题","explore":"探索活动"}。',
      },
      { role: "user", content: JSON.stringify(summary) },
    ],
    normalize: (v) => {
      requireInput(
        fields.every((k) => typeof v?.[k] === "string" && v[k].trim() && v[k].length <= 220),
        "建议需要重新核对。",
        502,
      );
      return Object.fromEntries(fields.map((k) => [k, v[k]]));
    },
    schema: "反例计算正确，建议与卡点相关且可操作，推测不冒充事实。",
  });
  if (cache.size >= 64) cache.delete(cache.keys().next().value);
  cache.set(key, candidate);
  return candidate;
}
