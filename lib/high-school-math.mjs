// Conservative, deterministic checks for recognizable high-school exercises.
// Unknown notation/wording returns null and is evaluated by the normal tutor.
function mathText(value) {
  const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  return String(value || "").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu, digits => "^" + [...digits].map(d => superscripts.indexOf(d)).join(""))
    .normalize("NFKC").replace(/[−–]/gu, "-").replace(/\s+/gu, "");
}

function polynomial(expression, variable) {
  const x = variable.toLowerCase();
  const terms = expression.toLowerCase().match(/[+-]?[^+-]+/gu) || [];
  if (!terms.length || terms.join("") !== expression.toLowerCase() || terms.length > 8) return null;
  const result = [0, 0, 0, 0, 0, 0];
  const termPattern = new RegExp(`^([+-]?)([0-9]{0,5})\\*?${x}(?:\\^([0-5]))?$`, "u");
  for (const term of terms) {
    const match = term.match(termPattern);
    if (match) result[match[3] ?? 1] += (match[1] === "-" ? -1 : 1) * Number(match[2] || 1);
    else if (/^[+-]?\d{1,5}$/u.test(term)) result[0] += Number(term);
    else return null;
  }
  return result;
}

function closedIntervalPolynomial(problem) {
  const text = mathText(problem);
  if (!/(?:最值|最大值|最小值)/u.test(text)) return null;
  const definitions = [...text.matchAll(/\b([a-z])\(([a-z])\)=([a-z0-9*+^\-]+)(?![a-z0-9*+^\-./(])/giu)];
  const intervals = [...text.matchAll(/\[(-?\d{1,4}),(-?\d{1,4})\]/gu)];
  if (definitions.length !== 1 || intervals.length !== 1) return null;
  const [, name, variable, expression] = definitions[0];
  const coefficients = polynomial(expression, variable);
  const left = Number(intervals[0][1]), right = Number(intervals[0][2]);
  return coefficients && coefficients.slice(2).some(Boolean) && left < right
    ? { coefficients, left, right, name, variable } : null;
}

export function reusedPolynomialExtremum(original, candidate) {
  const a = closedIntervalPolynomial(original), b = closedIntervalPolynomial(candidate);
  return Boolean(a && b && a.left === b.left && a.right === b.right
    && a.coefficients.every((coefficient, i) => coefficient === b.coefficients[i]));
}

function equalBagEvidence(problem, answer) {
  const text = mathText(problem);
  const work = mathText(answer);
  const match = text.match(/甲袋(?:里|中|内)?有(\d{1,3})个红球[、,和及](\d{1,3})个白球[,;。]乙袋(?:里|中|内)?有(\d{1,3})个红球[、,和及](\d{1,3})个白球[。;]/u);
  if (!match || !/(?:等概率|等可能)选(?:择)?(?:一|一个)袋/u.test(text)
    || !/再从(?:该袋|选中的袋(?:中)?|选中袋中)随机抽(?:取)?一个球/u.test(text)
    || !/已知抽到(?:的是)?红球[,，]求(?:选中|选到)(甲|乙)袋的概率/u.test(text)
    || /放回|加权|多抽|再抽/u.test(text)) return null;
  const [, aR, aW, bR, bW] = match.map(Number);
  const target = text.match(/求(?:选中|选到)(甲|乙)袋的概率/u)?.[1];
  const bagSize = aR + aW, red = aR + bR, wanted = target === "甲" ? aR : bR;
  if (!(aR > 0 && bR > 0 && bagSize === bR + bW)) return null;
  // Require the actual equiprobability argument, conditioning on red, and
  // the correct fraction. No credit from seeing an expected number alone.
  const uniformBall = work.match(/1\/2[×*·]1\/(\d{1,3})(?:=(?:1\/(\d{1,4})))?(?![\d/])/u)
    || work.match(/1\/2(?!\d)[^。;]{0,48}再[^。;]{0,36}1\/(\d{1,3})(?!\d)[^。;]{0,24}相乘(?:得到|等于|为|是)?1\/(\d{1,4})(?![\d/])/u);
  if (!uniformBall || Number(uniformBall[1]) !== bagSize
      || uniformBall[2] && Number(uniformBall[2]) !== 2 * bagSize
      || !/(?:每(?:一)?颗|每(?:一)?个|任意一(?:颗|个)|具体球)/u.test(work)
      || !/(?:已知|只看|只在|条件下).{0,24}红球|红球.{0,8}等可能/u.test(work)) return null;
  const claims = [...work.matchAll(/(?:所以|故|因此|最终(?:答案)?(?:为|是|=)?|答案(?:为|是|=)|P\([甲乙][|｜]红\)=)[^。;；\n]{0,28}?(\d{1,3})\/(\d{1,3})(?![\d/])/giu)];
  const notTarget = target === "甲" ? "乙" : "甲";
  if (!claims.length || new RegExp(`P\\(${notTarget}[|｜]红\\)=`, "iu").test(work)
    || claims.some(([, n, d]) => !Number(d) || Number(n) * red !== wanted * Number(d))) return null;
  return { idea: "按等可能的单球结果，在红球里计算比例", feedback: "逐个球作为样本点可以。你先核对了两袋每颗球的原始抽中概率相同，再在红球中按来源计数；这和把各条路径的概率相加等价。" };
}

function cubicEqualityEvidence(problem, answer) {
  const data = closedIntervalPolynomial(problem);
  if (!data) return null;
  const work = mathText(answer).toLowerCase();
  const { coefficients: a, left, right, name, variable } = data;
  if (a[3] !== 1 || a[4] || a[5]) return null;
  const f = name.toLowerCase(), x = variable.toLowerCase();
  // For a factored cubic (x-r)^2(x+c), confirm that the algebraic factor
  // matches the original and the claimed equality checks are correct.
  for (const r of [left, right, ...[...work.matchAll(/(?:x=|f\()(-?\d{1,4})/gu)].map(m => Number(m[1]))]) {
    const c = a[2] + 2 * r;
    if (r < left || r > right || left + c < 0 || a[1] !== r * r - 2 * r * c || a[0] !== r * r * c) continue;
    const rightSq = (right - r) ** 2;
    if (rightSq < (left - r) ** 2 || rightSq === 0) continue;
    const max = rightSq * (right + c);
    const signed = (n) => n < 0 ? String(n) : "+" + n;
    const factor = `(${x}${signed(-r)})^2(${x}${signed(c)})`;
    const explicitFactorBounds = work.includes(factor)
      && work.includes(`0≤(${x}${signed(-r)})^2≤${rightSq}`)
      && work.includes(`${left + c}≤${x}${signed(c)}≤${right + c}`);
    const explicitEquality = work.includes(`(${right}${signed(-r)})^2=${rightSq}`)
      && work.includes(`${right}${signed(c)}=${right + c}`);
    const value = (at, v) => {
      const values = [...work.matchAll(new RegExp(`(?:^|[^a-z])${f}\\(${at}\\)=(-?\\d+)(?![0-9./+-])`, "gu"))];
      return values.length && values.every(([, stated]) => Number(stated) === v);
    };
    if ([...work.matchAll(/最([大小])值(?:为|是|=)(-?\d+)(?![0-9./+-])/gu)]
      .some(([, type, v]) => Number(v) !== (type === "大" ? max : 0))) continue;
    if ((explicitFactorBounds || explicitEquality) && value(r, 0) && value(right, max)) {
      return { idea: "验证因式分解给出的界可以取到", feedback: "你写出的等号检查成立：内部点和对应端点确实能取到相应的界。不必改用导数，只要解释整个区间内为什么满足这些界。" };
    }
  }
  return null;
}

export function verifiedHighSchoolEvidence(task, answer) {
  const work = mathText(answer);
  // Conservative exclusions: do not upgrade negated, contradictory, or
  // purely interrogative work via a formula that it happens to quote.
  if (!work || /不等于|不成立|不正确|不能(?:算|直接|这样)|不同意|不是|[?？]$/u.test(work)) return null;
  return equalBagEvidence(task?.problemText, work) || cubicEqualityEvidence(task?.problemText, work);
}

export function arithmeticIndexError(task, answer) {
  const problem = mathText(task?.problemText);
  if (!problem.includes("等差数列")) return null;
  const terms = [...problem.matchAll(/a_?([1-9]\d{0,2})=(-?\d{1,5})(?![\d./])/gu)];
  if (terms.length !== 2) return null;
  const [[, i, v], [, j, w]] = terms.map(m => m.map(Number));
  const d = (w - v) / (j - i), first = v - (i - 1) * d;
  if (!d || !Number.isInteger(d)) return null;
  const work = mathText(answer);
  if (/[（(]n-1[）)]|改成|不应该|原来错|(?:加|跨)(?:过)?n-1次/u.test(work)) return null;
  const draft = work.match(/a_?n=(-?\d{1,5})([+-]\d{1,5})n(?![a-z\d^/])/u);
  return draft && Number(draft[1]) === first && Number(draft[2]) === d
    ? { step: "arithmetic_index", label: "区分项号与从首项起加公差的次数", first, d } : null;
}

export function arithmeticIndexExample(step) {
  if (step?.step !== "arithmetic_index") return "";
  const [first, d] = step.first === 5 || step.d === 2 ? [8, 4] : [5, 2];
  return `换一道题：另一列数的首项是 ${first}，公差是 ${d}。从第1项到第4项，经过 1→2、2→3、3→4 三个间隔，只加三次，所以第4项是 ${first}＋3×${d}＝${first + 3 * d}。回到原题，你先从第1项数到第 n 项，自己写出跨了几步。`;
}
