import { formatNumber as fmt, verifyQuadratic, verifyInequalitySignFlip } from "./math-verifier.mjs";
const terms = (a, b) =>
  (a === 1 ? "" : a === -1 ? "−" : a) + "x" + (b ? ` ${b > 0 ? "+" : "−"} ${Math.abs(b)}` : "");
const roots = (r) => r.formattedValidRoots.join(" 或 ");
const nonRoot = (r) =>
  r.rawRoots.length
    ? "候选值为 " + r.rawRoots.map(fmt).join("、") + "。" + r.rejectedReasons.join("。")
    : "判别式为负，没有实数根";
const edit = (label, key, min, max, next) => ({ label, key, min, max, next });
const step = (ask, yes, no, hint, why, misconception, small) => ({
  ask,
  yes,
  no,
  hint,
  why,
  misconception,
  small,
});
const lesson = (topic, rawProblem, bet, steps, answer, wrong, change, details) => ({
  topic,
  rawProblem,
  bet,
  steps,
  answer,
  wrong,
  change,
  details,
});
const makers = {
  growth({ start, end }) {
    // For whole books, February must itself be an integer and m² = January × March.
    const middle = Math.sqrt(start * end);
    const feasible = Number.isInteger(middle);
    const rate = fmt((100 * (middle - start)) / start) + "%";
    const next = [110, 120, 125, 150, 200, 300]
      .map((factor) => (start * factor * factor) / 10000)
      .find((v) => v !== end && Number.isInteger(v) && Number.isInteger(Math.sqrt(start * v)));
    return lesson(
      "连续两个月的增长率",
      `某书店一月份卖出图书${start}本，三月份卖出${end}本。假设二月和三月的月增长率相同，求月增长率。`,
      ["每月增长率相同，第二个月多卖的本数会怎样？", "和上个月一样多", "比上个月增加得更多"],
      [
        step(
          "设月增长率为 x，二月销量怎样表示？",
          start + "(1 + x)",
          start + "x",
          "把原有销量和增加的部分分开。",
          "本月销量包含上月销量和新增销量",
          "新增销量就是本月的全部销量",
          "如果没有增长，二月还会卖书吗？",
        ),
        step(
          "从一月到三月，要怎样使用增长因子？",
          "连续乘两次 (1 + x)",
          "只乘一次 (1 + 2x)",
          "想一想，三月比哪个月多卖了书？",
          "每次增长都以上一个月的销量为基数",
          "两次增长都以一月销量为基数",
          "二月多卖的书会计入三月的增长基数吗？",
        ),
        step(
          "开平方后，怎样选择符合题意的增长因子？",
          "只取正值",
          "正负两个值都保留",
          "考虑二月销量的实际意义。",
          "相邻两个月的销量都是正数，比值也必须为正",
          "只要平方为正，负的销量比也能用于这道题",
          "正的销量乘负数，会得到怎样的销量？",
        ),
      ],
      feasible ? rate : "没有符合整本销量的增长率",
      feasible ? fmt((50 * (end - start)) / start) + "%" : "100%",
      edit("三月销量（本）", "end", start + 1, Math.max(end, start * 9), next),
      feasible
        ? `设月增长率为 x，则 ${start}(1 + x)² = ${end}。因销量为正，取正平方根，1 + x = √(${end}/${start}) = ${fmt(middle / start)}，所以 x = ${rate}。验算时，二月卖出 ${middle} 本，三月卖出 ${end} 本，两次销量比相等。`
        : `按两次相同的增长率推算，二月销量为 √(${start} × ${end}) 本，约为 ${middle.toFixed(3)} 本，不是整数。请核对销量或确认是否允许按近似值估算。`,
    );
  },
  angles({ a, b, c }) {
    const total = a + b + c;
    const max = Math.max(a, b, c);
    const next = max * 2 === total ? Math.max(a, b) : a + b;
    const angle = (v) => fmt((180 * v) / total) + "°";
    return lesson(
      "三角形内角与份数",
      `一个三角形的三个内角之比为${a}∶${b}∶${c}，求这个三角形中最大的内角是多少度？`,
      ["把比的三项同时扩大两倍，最大角会变化吗？", "会变大", "大小不变"],
      [
        step(
          "怎样求三个内角合起来的总份数？",
          "将三个份数相加",
          "只计算前两项的和",
          "想象把三个角拼成一个平角。",
          "总份数是各部分份数之和",
          "第三个角不占任何份数",
          "把各组小方格合并后，怎样数出一共多少格？",
        ),
        step(
          "怎样求一份代表的度数？",
          "用内角和除以总份数",
          "用内角和乘以总份数",
          "所有份合起来才是整个平角。",
          "把总量平均分成若干份，每份等于总量除以份数",
          "每份的度数等于总度数乘以份数",
          "分的份数越多，每份会越大吗？",
        ),
        step(
          "怎样从一份的度数得到最大角？",
          "乘以最大的份数",
          "乘以三个角的总份数",
          "区分最大的一个角和三个角的和。",
          "每份的度数相同，份数最大的角最大",
          "最大的内角等于全部内角的和",
          "最大角之外的两个角也要占份数吗？",
        ),
      ],
      angle(max),
      angle(max === Math.min(a, b, c) ? total : Math.min(a, b, c)),
      edit("比的第三项", "c", 1, 198, next),
      `三个角共 ${a} + ${b} + ${c} = ${total} 份。三角形内角和为 180°，每份为 180° ÷ ${total}。最大角占 ${max} 份，等于 180° × ${max}/${total} = ${angle(max)}。三个角依次为 ${[a, b, c].map(angle).join("、")}，合计 180°。`,
    );
  },
  profit({ target: t }) {
    const r = verifyQuadratic(2, -60, t - 800, { xNonNegative: true, maxX: 40, selectPreference: "max" });
    return lesson(
      "利润与销量",
      `一件商品原本赚 40 元，每天卖 20 件。每降价 1 元，每天多卖 2 件。按这个模型估算，若每天要赚 ${t} 元，并尽快清库存，应降价多少元？`,
      ["降价越多，总利润就越高吗？", "会一直升高", "可能先升后降"],
      [
        step(
          "降价 x 元后，每天卖几件？",
          "20 + 2x",
          "20 + x",
          "从降价 1 元开始想。",
          "每降 1 元多卖 2 件",
          "降价几元就多卖几件",
          "降价 3 元，每天会多卖 3 件还是 6 件？",
        ),
        step(
          "一天的利润怎么表示？",
          "(40 − x)(20 + 2x)",
          "40(20 + 2x)",
          "把一件赚的钱和每天卖的件数写下来。",
          "降价后单件利润也会减少",
          "降价不会改变单件利润",
          "降价 5 元后，一件还赚 40 元吗？",
        ),
        step(
          "若有两种可行方案，怎样更快清库存？",
          "选择销量高的",
          "选择单件利润高的",
          "清库存关注的是件数。",
          "相同总利润下卖得越多越好",
          "单件赚得越多库存就越少",
          "原来还有 100 件，每天卖 40 件和 60 件，哪个先卖完？",
        ),
      ],
      r.validRoots.length ? "降价 " + roots(r) + " 元" : "无法达到目标",
      r.validRoots.length ? "无法达到目标" : "降价 15 元",
      edit("目标日利润（元）", "target", 800, 1400, t === 1122 ? 1200 : 1122),
      `2x² − 60x + ${t - 800} = 0，${nonRoot(r)}。${r.validRoots.length ? "对应日销量约 " + Number((20 + 2 * r.validRoots[0]).toFixed(3)) + " 件。" : "最大日利润为 1250 元。"}`,
    );
  },
  road({ w, h, s }) {
    const r = verifyQuadratic(1, -w - h, w * h - s, { xPositive: true, maxX: Math.min(w, h) });
    return lesson(
      "面积与平移",
      `长 ${w} 米、宽 ${h} 米的矩形草坪上修一横一竖两条等宽且贯通的小路。剩余草坪面积 ${s} 平方米，求路宽 x。`,
      ["把小路平移到边缘，剩余面积会变吗？", "会变化", "不会变化"],
      [
        step(
          "平移后草坪的长和宽各少多少？",
          "各少 x",
          "各少 2x",
          "沿长边走一遍。",
          "每个方向各穿过一条路",
          "每个方向都穿过两条路",
          "横向走，会穿过几条竖着的路？",
        ),
        step(
          "剩余面积是什么？",
          `(${w} − x)(${h} − x)`,
          `${w * h} − ${w + h}x`,
          "看两条路的交叉口。",
          "平移再相乘能避免重复扣除",
          "交叉部分应该扣两次",
          "交叉处的小正方形属于几条路？",
        ),
        step(
          "路宽还要满足什么？",
          "0 < x < " + Math.min(w, h),
          "x > 0 就够了",
          "想象小路越来越宽。",
          "剩余草坪的长和宽都必须为正",
          "任意正根都能当路宽",
          "如果路宽等于短边，草坪还有剩余吗？",
        ),
      ],
      r.validRoots.length ? roots(r) + " 米" : "无可行路宽",
      r.validRoots.length ? "无可行路宽" : "1 米",
      edit("剩余面积（㎡）", "s", 1, w * h, s === (w - 1) * (h - 1) ? (w - 2) * (h - 2) : (w - 1) * (h - 1)),
      `(${w} − x)(${h} − x) = ${s}，${nonRoot(r)}。`,
    );
  },
  garden({ l, w, s }) {
    const r = verifyQuadratic(2, -l, s, {
      xPositive: true,
      wallConstraint: { fenceLength: l, wallLength: w },
    });
    return lesson(
      "靠墙围菜园",
      `用 ${l} 米篱笆和一面长 ${w} 米的墙围成面积为 ${s} 平方米的矩形菜园。求垂直于墙的边长 x。`,
      ["只要解出的边长是正数，就一定能围出来吗？", "一定能", "不一定"],
      [
        step(
          "平行于墙的那段篱笆有多长？",
          l + " − 2x",
          l + " − x",
          "描出需要篱笆的三条边。",
          "有两条边的长度都是 x",
          "仅有一条边长为 x",
          "左边和右边分别用了多少篱笆？",
        ),
        step(
          "面积关系怎样写？",
          `x(${l} − 2x) = ${s}`,
          `${w}x = ${s}（必须用完整面墙）`,
          "分清墙长和实际靠墙的边长。",
          "矩形面积等于相邻两边长度之积",
          "围菜园必须用完墙长",
          "靠墙的边可以比墙短吗？",
        ),
        step(
          "检验时还要考虑什么？",
          `0 < ${l} − 2x ≤ ${w}`,
          "只检查 x > 0",
          "把靠墙的边和墙长比较。",
          "靠墙边不能超过墙长",
          "只要是正数就够了",
          "若靠墙边超过墙长 1 米，还能围住吗？",
        ),
      ],
      r.validRoots.length ? roots(r) + " 米" : "没有可行围法",
      r.validRoots.length ? "没有可行围法" : "1 米",
      edit("墙长（米）", "w", 1, Math.max(l, w + 2), w === l ? Math.max(1, Math.floor(l / 2)) : l),
      `2x² − ${l}x + ${s} = 0，${nonRoot(r)}。`,
    );
  },
  curve({ b, c }) {
    const max = fmt(1 + (b * b) / (4 * c));
    return lesson(
      "抛物线与参数",
      `关于 x 的一元二次方程 (k − 1)x² + ${b}x + ${c} = 0 有实数根，求 k 的范围。`,
      ["当 k 变成 1，图像会怎样？", "变成直线", "完全消失"],
      [
        step(
          "怎样保证它仍是二次方程？",
          "k ≠ 1",
          "k ≠ 0",
          "看清二次项的整个系数。",
          "二次项系数不能为零",
          "参数本身不能为零",
          "k = 1 时还剩下哪几项？",
        ),
        step(
          "有实数根的判别条件是什么？",
          "Δ ≥ 0",
          "Δ > 0",
          "两个实根可以重合。",
          "相切也有实根",
          "只有两个不同的根才算",
          "图像只碰到横轴一次算不算？",
        ),
      ],
      "k ≤ " + max + " 且 k ≠ 1",
      "k ≤ " + max,
      edit("常数项", "c", 1, 10, c === 1 ? 2 : 1),
      `Δ = ${b * b} − ${4 * c}(k − 1) ≥ 0，再排除退化成一次方程的点。`,
    );
  },
  balance({ a, b, c, inside }) {
    const x = (c - b) / a;
    return lesson(
      "等式的平衡",
      inside === undefined ? `解方程 ${terms(a, b)} = ${c}。` : `解方程 ${a}(${terms(1, inside)}) = ${c}。`,
      ["等式两边同时减去相同的数，解会变吗？", "会变", "不会变"],
      [
        ...(inside === undefined
          ? []
          : [
              step(
                "去括号，左边会变成什么？",
                terms(a, b),
                terms(a, inside),
                "想想括号外的系数乘了几项。",
                "分配律要求每一项都乘以括号外的系数",
                "只需要把系数乘到含 x 的一项",
                "把括号里的两项分别看成两件商品。",
              ),
            ]),
        step(
          "怎样让左边只剩含 x 的项？",
          b ? "两边同时" + (b > 0 ? "减去 " : "加上 ") + Math.abs(b) : "左边已经只有含 x 的项",
          b ? "只在左边去掉常数" : "只在右边加 1",
          "想象等号两边是天平的两端。",
          "两边做相同的加减才能保持平衡",
          "只改左边也能保持平衡",
          "只拿掉一边的砝码会怎样？",
        ),
        a === 1
          ? step(
              "求出未知数后，怎样检查结果？",
              "代回原方程，比较等号两边",
              "只看未知数是正数还是负数",
              "检验要回到原来的等式。",
              "正确的解代回原方程后两边相等",
              "只要结果是正数就一定正确",
              "如果把猜到的数代进去，等号还成立吗？",
            )
          : step(
              `只剩 ${terms(a, 0)} 时，怎样把系数化为 1？`,
              "两边都除以 " + a,
              "两边都减去 " + a,
              "系数与 x 之间是什么运算？",
              "乘法的逆运算是除法",
              "乘法的逆运算是减法",
              "如何从 3 份相同的量得到 1 份？",
            ),
      ],
      "x = " + fmt(x),
      "x = " + fmt(x + 1),
      edit("右边常数", "c", Math.min(-50, c - 5, c + a), Math.max(50, c + 5, c + a), c + a),
      (inside === undefined ? "" : `用分配律展开，${terms(a, b)} = ${c}。`) +
        `x = (${c} − (${b})) ÷ (${a})，代回后两边都等于 ${c}。`,
    );
  },
  axis({ a, b, op }) {
    const dir = verifyInequalitySignFlip(a, op).expectedOp,
      closed = "≥≤".includes(op),
      end = fmt(b / a);
    return lesson(
      "数轴上的方向",
      `解不等式 ${terms(a, 0)} ${op} ${b}。`,
      ["同时除以非零数，不等号一定不变吗？", "一定不变", "要看符号"],
      [
        step(
          `两边都除以 ${a}，方向怎么变？`,
          a < 0 ? "反向" : "保持",
          a < 0 ? "保持" : "反向",
          "对 1 < 2 做同样的除法。",
          "乘除负数会颠倒大小顺序",
          "除法总是保持原来的顺序",
          "比较 −1 和 −2，谁在右边？",
        ),
        step(
          "端点用什么符号？",
          closed ? "实心点" : "空心点",
          closed ? "空心点" : "实心点",
          "将临界点代回原式。",
          "是否带等号决定能否取到端点",
          "边界值永远不能取到",
          "等号成立时，原来的条件满足吗？",
        ),
      ],
      `x ${dir} ${end}`,
      `x ${{ ">": "<", "<": ">", "≥": "≤", "≤": "≥" }[dir]} ${end}`,
      edit("右边常数", "b", Math.min(-40, b - 5), Math.max(40, b + 5), b + a),
      `临界值为 ${b} ÷ (${a}) = ${end}，${closed ? "包含" : "不包含"}端点。`,
    );
  },
  dice({ sum }) {
    const n = 6 - Math.abs(7 - sum);
    return lesson(
      "两颗骰子",
      `同时掷两颗公平且独立的六面骰子，点数和为 ${sum} 的概率是多少？`,
      ["点数和从 2 到 12，机会都一样吗？", "一样", "不一样"],
      [
        step(
          "红蓝两颗骰子有多少种等可能结果？",
          "36 种",
          "11 种",
          "先固定红色骰子。",
          "有序数对才是等可能的结果",
          "不同点数和都等可能",
          "红骰子固定时蓝骰子有几种可能？",
        ),
        step(
          "红 2 蓝 3 和红 3 蓝 2 算几种？",
          "两种",
          "一种",
          "看看每颗骰子上的点数。",
          "交换不同点数会形成新的数对",
          "和相同就只计一次",
          "两次红色骰子的点数相同吗？",
        ),
      ],
      "概率为 " + fmt(n / 36),
      "概率为 1/11",
      edit("点数和", "sum", 2, 12, sum === 7 ? 10 : 7),
      `符合条件的有 ${n} 种：${[1, 2, 3, 4, 5, 6]
        .filter((i) => sum - i > 0 && sum - i < 7)
        .map((i) => `(${i}, ${sum - i})`)
        .join("、")}。概率为 ${n}/36。`,
    );
  },
  area({ base, h }) {
    return lesson(
      "移动的三角形",
      `三角形底边长 ${base} 厘米，顶点沿距离底边 ${h} 厘米的平行线移动。求面积。`,
      ["顶点向右推，面积会变吗？", "会变", "不会变"],
      [
        step(
          "哪一段是底边对应的高？",
          "平行线间的垂直距离",
          "顶点到左端点的斜边",
          "从顶点作垂线。",
          "平行线之间的垂直距离固定",
          "斜边越长，高越大",
          "垂线与底边的夹角是多少？",
        ),
        step(
          "同底等高的长方形和三角形面积有什么关系？",
          "长方形是三角形的两倍",
          "面积相同",
          "沿长方形对角线剪开。",
          "三角形面积要乘二分之一",
          "三角形面积是底乘高",
          "长方形能分成几个等大的三角形？",
        ),
      ],
      (base * h) / 2 + " 平方厘米",
      base * h + " 平方厘米",
      edit("高（厘米）", "h", 1, 12, h === 6 ? 4 : 6),
      `S = ${base} × ${h} ÷ 2。`,
    );
  },
  line({ a, b, x }) {
    const y = a * x + b;
    return lesson(
      "直线上的点",
      `一次函数 y = ${terms(a, b)}，当 x = ${x} 时，求 y。`,
      ["从左往右，这条直线怎样走？", "向上", "向下"],
      [
        step(
          "x 每增加 1，y 增加多少？",
          String(a),
          String(-a),
          "比较 x 取 0 和 1 时的纵坐标。",
          "一次项系数决定变化率",
          "常数项决定变化率",
          "两次相减后常数项还在吗？",
        ),
        step(
          "代入 x 时，常数项如何处理？",
          "原样保留",
          "必须变号",
          "这一步只需要代入。",
          "代入只替换变量",
          "代入时常数必须变号",
          "这个常数移到等号另一边了吗？",
        ),
      ],
      "y = " + y,
      "y = " + (y + 1),
      edit("横坐标", "x", Math.min(-8, x - 1), Math.max(8, x + 1), x + 1),
      `y = ${a} × (${x}) + (${b})。`,
    );
  },
  percent({ price, p }) {
    const first = (price * (100 + p)) / 100,
      final = (first * (100 - p)) / 100;
    return lesson(
      "涨价与打折",
      `原价 ${price} 元的商品，先涨价 ${p}%，再降价 ${p}%，现在多少钱？`,
      ["涨降百分数相同，最后会回到原价吗？", "会", "不会"],
      [
        step(
          "涨价后的价格怎么算？",
          `${price} × (1 + ${p}%)`,
          `${price} × ${p}%`,
          "区分增加的钱和总价。",
          "新价格包含原价和增加额",
          "增加额就是新价格",
          "涨价后还要算上原价吗？",
        ),
        step(
          "第二次调价的基数是什么？",
          "涨价后的价格",
          "最初的原价",
          "看降价当天的价签。",
          "两次调价的基数不同",
          "百分数相同就会抵消",
          "两次的 1% 代表的钱一样多吗？",
        ),
      ],
      Number(final.toFixed(4)) + " 元",
      price + " 元",
      edit("涨降幅度（%）", "p", 1, 80, p === 20 ? 10 : 20),
      `先涨到 ${Number(first.toFixed(4))} 元，再乘 (1 − ${p}%)。`,
    );
  },
};

makers.ratio = ({ a, b, c }) => {
  const x = (a * c) / b;
  return lesson(
    "比例与倍数",
    `解比例 x : ${a} = ${c} : ${b}。`,
    ["把一个比的前项和后项同时加 1，比值一定不变吗？", "一定不变", "不一定"],
    [
      step(
        "比例式两边的比值怎样表示？",
        `x / ${a} = ${c} / ${b}`,
        "把两项的差写成相等",
        "一个比的前项除以后项。",
        "比例表示两个比值相等",
        "相等的比一定有相同的差",
        "2 : 3 和 4 : 6 的差相同吗？",
      ),
      step(
        "去掉两个分母要怎么做？",
        "同时乘以两个分母的积",
        "只在左边乘分母",
        "把左右两边看作相等的两个数。",
        "等式两边要同步运算",
        "只改变一边也可以保持相等",
        "只乘左边后，原有的等式会怎样？",
      ),
    ],
    "x = " + fmt(x),
    "x = " + fmt(x + 1),
    edit("右侧前项", "c", 1, Math.max(30, c + 2), c + 1),
    `${b}x = ${a} × ${c}，两边除以 ${b}。`,
  );
};
makers.quad = ({ a, b, c }) => {
  const r = verifyQuadratic(a, b, c);
  const expr = `${terms(a, 0)}² ${b < 0 ? "−" : "+"} ${Math.abs(b)}x ${c < 0 ? "−" : "+"} ${Math.abs(c)} = 0`;
  return lesson(
    "一元二次方程",
    `在实数范围内解方程 ${expr}。`,
    ["二次方程一定有两个不同的实数根吗？", "一定有", "可能没有"],
    [
      step(
        "判断实数根的个数，先看哪个式子？",
        "b² − 4ac",
        "b² + 4ac",
        "回想配方后根号里的部分。",
        "配方得到 (2ax + b)² = b² − 4ac",
        "配方后应把 4ac 直接相加",
        "把等式右边的常数移项时要变号吗？",
      ),
      step(
        "怎样从判别式得到实数根？",
        "非负时用 (−b ± √Δ)/(2a)",
        r.discriminant < 0
          ? "把判别式取绝对值再开平方"
          : r.discriminant === 0
            ? "带有 ± 就一定有两个不同的根"
            : "只取加号的结果",
        "先看看根号里的数和零的大小关系。",
        r.discriminant < 0
          ? "实数的平方不可能是负数"
          : r.discriminant === 0
            ? "加上零和减去零，得到的值相同"
            : "正的判别式对应两个不同的根",
        r.discriminant < 0
          ? "开平方前可以直接去掉负号"
          : r.discriminant === 0
            ? "加号和减号一定产生不同的值"
            : "开平方只需要取正值",
        r.discriminant < 0
          ? "试着找一个平方为负的实数。"
          : r.discriminant === 0
            ? "正零和负零相等吗？"
            : "若一个数的平方是 4，除了 2 还能取几？",
      ),
    ],
    r.validRoots.length
      ? Number.isInteger(Math.sqrt(r.discriminant))
        ? "x = " + roots(r)
        : `x = (${-b} ± √${r.discriminant}) / (${2 * a})`
      : "无实数根",
    r.validRoots.length ? "无实数根" : "有两个实数根",
    edit("常数项", "c", Math.min(-20, c - 2), Math.max(20, c + 2), r.validRoots.length ? c + 1 : 0),
    `Δ = (${b})² − 4 × (${a}) × (${c}) = ${fmt(r.discriminant)}。${nonRoot(r)}。`,
  );
};

// Six per grade. A second example in the same family changes the boundary or the context.
const seeds = [
  [
    "profit-inventory",
    9,
    "profit",
    { target: 1200 },
    "降价越多，赚得越多吗？",
    "帮小店找出既能赚到目标利润，又能更快清空库存的价格。",
  ],
  [
    "road-shift",
    9,
    "road",
    { w: 32, h: 20, s: 540 },
    "把十字小路推到边上",
    "移动两条小路，试着把四块草坪拼成一个长方形。",
  ],
  [
    "parabola-zero",
    9,
    "curve",
    { b: 2, c: 1 },
    "消失的抛物线",
    "轻轻拨动一个参数，看看曲线在临界点发生了什么。",
  ],
  ["dice-seven", 8, "dice", { sum: 7 }, "为什么大家都押 7？", "掷两颗骰子，看看哪种点数和最常出现。"],
  [
    "change",
    7,
    "percent",
    { price: 100, p: 20 },
    "涨了又降，回到原点了吗？",
    "两次调价幅度相同，结账时还会是原价吗？",
  ],
  [
    "move",
    7,
    "area",
    { base: 8, h: 4 },
    "推不走的面积",
    "把三角形的顶点拖到最右边，看看什么变了，什么没变。",
  ],
  [
    "scale",
    7,
    "balance",
    { a: 3, b: 5, c: 20 },
    "天平里的未知数",
    "三个一样重的盒子加上 5 克砝码，正好重 20 克。",
  ],
  [
    "reverse",
    8,
    "axis",
    { a: -3, b: 12, op: "≤" },
    "数轴上的大转弯",
    "把所有数字乘以负数，原来的左右顺序还能保留吗？",
  ],
  [
    "garden",
    9,
    "garden",
    { l: 20, w: 10, s: 48 },
    "这面墙够长吗？",
    "用有限的篱笆围一块菜园，找出真正能落地的方案。",
  ],
  ["line-up", 8, "line", { a: 2, b: 3, x: 4 }, "沿着直线走四步", "从纵轴出发，每向右一步，高度会怎样变化？"],
  ["dice-two", 8, "dice", { sum: 2 }, "双一点有多难？", "用两颗骰子做一百次实验，看看结果是否符合直觉。"],
  [
    "coupon",
    7,
    "percent",
    { price: 250, p: 10 },
    "两张相反的调价签",
    "试着算算，涨价和打折的差额能买一支铅笔吗？",
  ],
  [
    "outside",
    7,
    "area",
    { base: 6, h: 7 },
    "当高落在三角形外面",
    "移动顶点，让三角形变成钝角三角形。面积公式还成立吗？",
  ],
  ["weight", 7, "balance", { a: 4, b: -6, c: 10 }, "拿走砝码后", "从天平一侧拿走 6 克，怎样才能恢复平衡？"],
  [
    "line-down",
    8,
    "line",
    { a: -2, b: 6, x: 3 },
    "直线什么时候碰到地面？",
    "沿着下降的直线走，找出纵坐标为零的位置。",
  ],
  [
    "axis-open",
    8,
    "axis",
    { a: 2, b: 6, op: ">" },
    "临界点算不算？",
    "把最接近边界的数放到数轴上，比较空心点与实心点。",
  ],
  ["quad", 9, "quad", { a: 1, b: -6, c: 9 }, "两个根也能相遇吗？", "变化常数项，看看实数根的个数怎样变化。"],
  [
    "profit-limit",
    9,
    "profit",
    { target: 1300 },
    "小店能赚到 1300 元吗？",
    "多卖一些还是少降一点？试着找出利润的上限。",
  ],
];
export const DAILY_MICRO_PUZZLES = seeds.map(([id, grade, kind, params, title, hook]) => ({
  id: "daily-" + id,
  grade,
  kind,
  params,
  title,
  hook,
}));
export const getDailyPuzzle = (i) =>
  DAILY_MICRO_PUZZLES[(((Number.isInteger(i) ? i : 0) % seeds.length) + seeds.length) % seeds.length];
export const getDailyPuzzleById = (id) => DAILY_MICRO_PUZZLES.find((p) => p.id === id);
export function buildLesson({ kind, params, id, grade }, rawProblem) {
  const lesson = makers[kind](params);
  const v = { ...params, [lesson.change.key]: lesson.change.next };
  return {
    ...lesson,
    rawProblem: rawProblem || lesson.rawProblem,
    kind,
    params,
    id,
    grade,
    variant: makers[kind](v),
    verified: true,
  };
}
export function changedLesson(p, value, start) {
  if (!p.verified || !p.change) return null;
  const { key, min, max } = p.change;
  const lower = p.kind === "growth" && start !== undefined ? 2 : min;
  if (value < lower || value > max || !Number.isInteger(value)) return null;
  const params = { ...p.params, [key]: value };
  if (start !== undefined) {
    if (p.kind !== "growth" || !Number.isInteger(start) || start < 1 || start > 10000 || start >= value)
      return null;
    params.start = start;
  }
  return { ...makers[p.kind](params), params, kind: p.kind };
}

// Accept only complete expressions. Never solve the trailing fragment of a more complex equation.
export function parseProblem(text) {
  const exact = DAILY_MICRO_PUZZLES.find((p) => makers[p.kind](p.params).rawProblem === text);
  if (exact) return buildLesson(exact);
  const s = text.normalize("NFKC").replace(/[−–]/g, "-");
  const expr = text
    .replace(/²/g, "^2")
    .normalize("NFKC")
    .replace(/[−–]/g, "-")
    .replace(/\s/g, "")
    .replace(/^(?:请)?(?:解(?:下列|这个)?(?:一元(?:一次|二次))?(?:方程|不等式)?|求解)[:：]?/, "")
    .replace(/[。.?？,，]$/, "")
    .replace(">=", "≥")
    .replace("<=", "≤")
    .toLowerCase();
  const coeff = (v) => Number(v === "-" ? -1 : v === "+" || !v ? 1 : v);
  const make = (kind, params) =>
    Object.values(params).some((v) => typeof v === "number" && (!Number.isInteger(v) || Math.abs(v) > 10000))
      ? null
      : buildLesson({ kind, params }, text);
  const compact = s.replace(/\s/g, "");
  let m = compact.match(
    /^(?:某|一家|某家)?书店(?:一|1)月份?卖出(?:了)?(?:图书|书)?(\d+)本(?:图书|书)?[,。](?:三|3)月份?卖出(?:了)?(?:图书|书)?(\d+)本(?:图书|书)?[。,](?:假设|已知|若)?(?:二|2)月份?(?:和|、|与)(?:三|3)月份?的?(?:月)?增长率相同[,。](?:请)?求(?:每月的?|月)增长率[。?]?$/,
  );
  if (m && +m[1] > 0 && +m[2] > +m[1] && Number.isInteger(Math.sqrt(+m[1] * +m[2])))
    return make("growth", { start: +m[1], end: +m[2] });
  m = compact.match(
    /^(?:已知)?(?:一个|某)?三角形的?(?:三个|三)?内角(?:之比|的比|比)(?:为|是|=)?([1-9]\d?)[:∶]([1-9]\d?)[:∶]([1-9]\d?)[,。](?:请)?求(?:这个三角形中|该三角形的)?最大的?(?:内)?角(?:的度数|是多少度|有多少度)?[。?]?$/,
  );
  if (m) return make("angles", { a: +m[1], b: +m[2], c: +m[3] });
  m = expr.match(/^(?:比例)?x[:/](\d+)=([1-9]\d*)[:/]([1-9]\d*)$/);
  if (m && +m[1]) return make("ratio", { a: +m[1], b: +m[3], c: +m[2] });
  m = expr.match(/^([+-]?\d+)\(x([+-]\d+)\)=([+-]?\d+)$/);
  if (m && +m[1] !== 0 && +m[1] !== 1 && +m[2] !== 0)
    return make("balance", { a: +m[1], inside: +m[2], b: +m[1] * +m[2], c: +m[3] });
  m = expr.match(/^([+-]?\d*)x([+-]\d+)?=([+-]?\d+)$/);
  if (m && coeff(m[1])) return make("balance", { a: coeff(m[1]), b: +(m[2] || 0), c: +m[3] });
  m = expr.match(/^([+-]?\d*)x([<>≤≥])([+-]?\d+)$/);
  if (m && coeff(m[1])) return make("axis", { a: coeff(m[1]), op: m[2], b: +m[3] });
  m = expr.match(/^([+-]?\d*)x\^2(?:([+-]\d*)x)?([+-]\d+)?=0$/);
  if (m && coeff(m[1])) return make("quad", { a: coeff(m[1]), b: m[2] ? coeff(m[2]) : 0, c: +(m[3] || 0) });
  m = expr.match(
    /^(?:已知)?(?:一次函数|函数)?y=([+-]?\d*)x([+-]\d+)?[,]?当?x=([+-]?\d+)时?[,]?(?:求y(?:的值)?)?$/,
  );
  if (m && coeff(m[1])) return make("line", { a: coeff(m[1]), b: +(m[2] || 0), x: +m[3] });
  if ((s.match(/\d+/g) || []).length !== 3 || /[.\-]\d|厘米|千米/.test(s)) return null;
  m = compact.match(/^用(\d+)米篱笆和一面长(\d+)米的墙围成面积为(\d+)平方米的矩形菜园[。,]求垂直于墙的边长x?[。?]?$/);
  if (m && m.slice(1).every((n) => +n > 0))
    return make("garden", { l: +m[1], w: +m[2], s: +m[3] });
  m = s.match(/(\d+)\s*米长?的?(?:篱笆|围栏).*?(?:靠|墙长)\D{0,8}(\d+)\s*米.*?面积\D{0,6}(\d+)\s*平方/);
  if (
    m &&
    /垂直|求宽/.test(s) &&
    !/平行于墙|至少|至多|最大|最小|不小于|不大于/.test(s) &&
    !s.includes("隔") &&
    m.slice(1).every((n) => +n > 0)
  )
    return make("garden", { l: +m[1], w: +m[2], s: +m[3] });
  m = s.match(/长\s*(\d+)\D{0,8}宽\s*(\d+).*?(?:十字|一横一竖).*?(?:剩余|余下|剩下)\D{0,12}(\d+)\s*平方/);
  if (
    m &&
    !/不等宽|至少|至多|最大|最小/.test(s) &&
    /路宽|小路的宽|求.*宽/.test(s) &&
    +m[1] > 2 &&
    +m[2] > 2 &&
    +m[3] > 0 &&
    +m[3] < m[1] * m[2]
  )
    return make("road", { w: +m[1], h: +m[2], s: +m[3] });
  return null;
}
