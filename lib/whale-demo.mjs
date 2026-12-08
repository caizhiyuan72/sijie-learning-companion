function normalizeStem(value) {
  return String(value || "").normalize("NFKC").replace(/[\s“”"'「」《》,，、。;；!！?？:：·]/gu, "").replace(/^(?:思阶智能体展示九年级数学|小鲸鱼的灯光秀|二次函数应用题)+/u, "").replace(/在?第1秒时(?:它的)?高度为5米/u, "第1秒时高度为5米").replace("低于5米时两侧灯带都熄灭", "低于5米时灯带熄灭").replace("灯带何时亮起何时熄灭在这次表演中持续亮了多少秒", "灯带在哪段时间亮着持续亮了多少秒");
}

const whaleDemoStem = normalizeStem([
  "校园科技节上，投影“小鲸鱼”从水幕底部跃起。跃起后第 t 秒，它离水幕底部的高度为 h 米。在 0 ≤ t ≤ 6 这段时间里，h 是 t 的二次函数。",
  "小鲸鱼在第 3 秒达到最高点，高度为 9 米。第 1 秒时，它的高度为 5 米。高度不低于 5 米时，水幕两侧的灯带同时亮起。低于 5 米时，灯带熄灭。",
  "（1）求 h 关于 t 的函数解析式。",
  "（2）灯带在哪段时间亮着？持续亮了多少秒？"
].join("\n"));

export function isWhaleDemoProblem(problemText) {
  return normalizeStem(problemText) === whaleDemoStem;
}

export function isWhaleHelpTask(task) {
  return task?.isGeometryProof !== true && isWhaleDemoProblem(task?.problemText);
}

export const WHALE_HELP_STEPS = {
  vertex: { label: "顶点式的括号里该写 t−3 还是 t+3？", evidence: "正确写出顶点式 h=a(t−3)²+9 或等价形式" },
  sign: { label: "知道第 3 秒是最高点，但不确定 a 应该取正还是取负", evidence: "知道最高点说明开口向下并判断 a<0，或已经正确求得 a=−1 或完整解析式" },
  substitution: { label: "顶点式已经写好，第 1 秒高 5 米该代到式子的哪里？", evidence: "正确把 t=1 与 h=5 代入顶点式，或已经正确求得 a=−1 或完整解析式" },
  square: { label: "代入第 1 秒后，括号里算出负数，平方后还带负号吗？", evidence: "正确算出(1−3)²为4，或已经正确求得 a=−1 或完整解析式" },
  crossing: { label: "第 1 秒已经是 5 米，回落时再到 5 米该怎么找？", evidence: "正确求出另一个 5 米的时刻是第 5 秒，或说明把第1秒关于第3秒对称过去" },
  interval: { label: "两个时刻都是 5 米，中间亮还是两边亮？", evidence: "正确说明亮灯取两时刻之间而非两侧，或给出正确的亮灯时段" },
  boundary: { label: "正好 5 米时没有超过 5 米，这一刻算亮吗？", evidence: "正确说明高度等于5米时亮，或明确把两个端点都包含在亮灯区间" },
  duration: { label: "知道亮起和熄灭的时刻，怎么从这两个时刻求时长？", evidence: "用结束时刻减去开始时刻，或得到本题亮灯时长为4秒" },
  check: { label: "找到了回落的时刻，怎么代回解析式确认高度是 5 米？", evidence: "将第5秒代回已求得的函数以检验高度5米，或表达了这项检验" }
};
