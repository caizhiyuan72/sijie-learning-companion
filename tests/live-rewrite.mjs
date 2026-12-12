// Explicit opt-in. Uses server-side environment configuration, no saved classroom sessions.
import { DeepSeekClient } from "../lib/deepseek.mjs";
import { parseProblem } from "../lib/v2/daily-puzzles.mjs";
import { rewrite, modes } from "../lib/v2/rewrite.mjs";
import { createRound, advance, publicRound } from "../lib/v2/state-machine.mjs";
import assert from "node:assert/strict";
const model = new DeepSeekClient(process.cwd());
if (!(await model.status()).configured) {
  console.log("未配置服务端 DeepSeek，未运行真实模型用例。");
  process.exitCode = 2;
} else {
  const source = parseProblem(
    "某书店一月份卖出图书200本，三月份卖出288本。假设二月和三月的月增长率相同，求月增长率。",
  );
  const cases = [
    [0, "求三个月的总销量"],
    [0, "求三月比二月多卖的本数"],
    [0, "求一月销量占三个月总销量的比例"],
    [1, "增加一个条件，二月份只卖出了230本，问这些数据能否成立"],
    [1, "加上二月销量必须是十的倍数，问是否满足"],
    [1, "每本书售价五元，求三个月总销售额"],
    [2, "去掉两个月的增长率相等，问二月销量是否唯一"],
    [2, "删掉一月的销量，还能得到增长率吗"],
    [2, "只保留两次增长率相等和一月销量，问三月销量能否确定"],
    [3, "已知二月销量和月增长率，请反求三月份销量"],
    [3, "给定一月销量和增长率反求二月份"],
    [3, "给定三月销量和相同的月增长率，反求一月销量"],
    [4, "把卖书改成科技馆连续三天的参观人数"],
    [4, "改成连续两次涨价的水杯标价"],
    [4, "把它改成校园义卖的三天收入"],
    [4, "换成树苗高度，保持原题中的比例关系"],
    [5, "小阶用首尾算术平均数估计二月，问他是否算对"],
    [5, "加入一条无关的进货记录让小阶排除"],
    [5, "让小阶检查两个月都用一月作基数的做法"],
    [5, "让三月份的本数使得二月份不可能是整数，问能否成立"],
  ];
  let ok = 0;
  for (const [i, request] of cases) {
    const r = createRound(source, "live-synthetic");
    r.stage = 3;
    try {
      await rewrite(r, { mode: modes[i], request }, model);
      assert.equal(publicRound(r).exam.answer, undefined);
      advance(r, { action: "confirm-challenge" });
      assert.equal(publicRound(r).exam.answer, undefined);
      advance(r, {
        action: "teach",
        selectedRuleIds: r.exam.rules.filter((o) => o.correct).map((o) => o.id),
      });
      assert.ok(publicRound(r).exam.answer);
      ok++;
      console.log(modes[i], request, "通过", r.exam.v.verified ? "程序验算" : "AI 参考");
    } catch (err) {
      console.log(modes[i], request, err.code || "失败");
    }
  }
  console.log(ok, "/", cases.length);
  if (ok !== cases.length) process.exitCode = 1;
}
