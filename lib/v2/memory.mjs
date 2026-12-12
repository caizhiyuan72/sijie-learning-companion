// Only program-checked work supplies evidence. A guess or an incomplete list of rules is neutral.
const cards = {
  constraint: "M-01",
  "curve-0": "M-03",
  order: "M-04",
  boundary: "M-05",
  branches: "M-06",
  distribute: "M-07",
  slope: "M-08",
  base: "M-09",
  count: "M-10",
};
const methods = {
  "curve-0": ["先检查二次项系数", "daily-quad"],
  constraint: ["把结果放回题目，逐条检查限制", "daily-garden", "daily-road-shift", "daily-profit-inventory"],
  base: ["每变化一次，重新找一次基准量", "daily-change", "daily-coupon"],
  realRoots: ["开平方前，先检查判别式的符号", "daily-parabola-zero", "daily-quad"],
  branches: ["检查开平方的两个分支", "daily-quad", "daily-garden"],
  boundary: ["检查边界能不能取到", "daily-axis-open", "daily-reverse", "daily-parabola-zero"],
  balance: ["保持等式两边相等", "daily-weight", "daily-scale"],
  distribute: ["括号里的每一项都要乘", "daily-scale", "daily-weight"],
  count: ["不重不漏地计数", "daily-dice-two", "daily-dice-seven"],
  slope: ["区分变化率与起点", "daily-line-down", "daily-line-up"],
  height: ["找对应的底和高", "daily-outside", "daily-move"],
  order: ["比较变换前后的大小顺序", "daily-reverse", "daily-axis-open"],
};
export function method(p, i) {
  const k = p.kind;
  if (k === "balance" && p.params.inside !== undefined && i === 0) return "distribute";
  if (["growth", "percent"].includes(k) && i < 2) return "base";
  if (["garden", "profit", "road", "growth"].includes(k) && i === 2) return "constraint";
  if (k === "axis") return i ? "boundary" : "order";
  if (k === "curve" && i === 1) return "boundary";
  if (k === "quad" && i === 1) {
    const { a, b, c } = p.params;
    return b * b - 4 * a * c > 0 ? "branches" : "realRoots";
  }
  return (
    { dice: "count", balance: "balance", ratio: "balance", line: "slope", area: "height" }[k] || k + "-" + i
  );
}
export function habits(r) {
  if (!r.payload.verified || r.exam?.v.verified === false) return [];
  const map = new Map();
  for (const e of r.events || []) {
    if (e.reference || !["wrong", "help", "correct"].includes(e.result)) continue;
    const p = e.stage === 3 ? r.exam?.v : r.payload;
    if (!p || p.kind === "custom" || e.mistake === "把成立的一行当成错误") continue;
    const i =
      e.index ??
      (e.stage === 1 ? Number(e.key.split("-")[1]) : e.stage === 2 ? r.progress.bug : r.exam.focus);
    if (!p.steps[i]) continue;
    if (e.stage === 1 && e.result === "correct" && i >= r.progress.index) continue;
    const id = method(p, i),
      [label, ...tasks] = methods[id] || [e.point];
    let row = map.get(e.key) || {
      id,
      card: cards[id],
      label,
      point: e.point,
      kind: p.kind,
      index: i,
      transfer: tasks.find((x) => x !== r.payload.id),
      help: false,
      wrong: false,
    };
    row.help ||= e.result === "help" || !!e.help;
    row.wrong ||= e.result === "wrong";
    row.status =
      e.result !== "correct" ? "再想想" : row.help ? "借助提示完成" : row.wrong ? "自己修正" : "独立答对";
    map.delete(e.key);
    map.set(e.key, row);
  }
  return [...map.values()].reverse();
}
export function recall(p, rounds) {
  if (!p.verified) return {};
  const past = rounds
    .filter((x) => x.payload.verified && x.exam?.v.verified !== false)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 20);
  const ids = p.steps.map((_, i) => method(p, i));
  const seen = new Set();
  let preferred;
  for (const old of past) {
    for (const h of habits(old)) {
      const key = h.kind + "-" + h.id + "-" + h.index;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!(h.wrong || h.help)) continue;
      const i = h.kind === p.kind && ids[h.index] === h.id ? h.index : ids.indexOf(h.id);
      if (i >= 0) {
        preferred = i;
        break;
      }
    }
    if (preferred !== undefined) break;
  }
  const taught = past.find(
    (x) => x.progress.finished && x.exam?.v.kind === p.kind && x.exam.learned?.length === 2,
  );
  // Never replay text or numbers from an old solution.
  const memory = taught && methods[method(taught.exam.v, taught.exam.focus)]?.[0];
  return { preferred, memory };
}
