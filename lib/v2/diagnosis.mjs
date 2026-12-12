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
      if (!errors.length) continue;
      const first = errors[0],
        p = first.stage === 3 ? r.exam.v : r.payload;
      const tag = errors.every((e) => e.mistake === "把成立的一行当成错误")
        ? "辨别草稿的错误行"
        : first.point;
      if (!grouped.has(tag)) grouped.set(tag, []);
      if (!people.has(r.playerId)) people.set(r.playerId, people.size + 1);
      const student = people.get(r.playerId);
      grouped
        .get(tag)
        .push({
          student,
          name: names.get(r.playerId) || "匿名同学 " + student,
          problem: p.rawProblem,
          stage: first.stage,
          resolved: list.slice(list.lastIndexOf(errors.at(-1)) + 1).some((e) => e.result === "correct"),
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
    return {
      point,
      rows: rows.sort((a, b) => Number(a.resolved) - Number(b.resolved)),
      count: count(rows),
      open: count(rows.filter((x) => !x.resolved)),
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
