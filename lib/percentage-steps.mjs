import { detectLeak } from "./guardrails.mjs";

const NUMBER = String.raw`[0-9０-９]{1,8}(?:[.．][0-9０-９]{1,6})?`;
const CHANGE = "上涨|涨价|提价|上调|提高|增长|增加|涨|下降|降价|下调|降低|减少|降";
const TWO_CHANGES = new RegExp(`先\\s*(${CHANGE})\\s*(?:了)?\\s*(\\d+(?:\\.\\d+)?)\\s*%[\\s，,。]*(?:再|随后|接着)\\s*([^\\d%，,。；?？]{0,26}?)(${CHANGE})\\s*(?:了)?\\s*(\\d+(?:\\.\\d+)?)\\s*%`, "u");
const DIGIT_EDGE = String.raw`[0-9０-９.．]`;
const FACTOR = String.raw`(?:${NUMBER}(?:\s*[%％]|\s*[÷/]\s*${NUMBER})?|[（(]\s*[1１]\s*[+＋−－-]\s*${NUMBER}\s*[%％]\s*[)）])`;
const PRODUCT = new RegExp(String.raw`(?<![0-9０-９.．−－+-])(${NUMBER})\s*[×*＊]\s*(${FACTOR})(?:\s*[×*＊]\s*(${FACTOR}))?\s*[=＝]\s*(${NUMBER})(?!${DIGIT_EDGE}|[%％]|\s*元?\s*[=＝+＋−－×*＊÷/-])`, "gu");
const RATE_AMOUNT = new RegExp(String.raw`(?<![0-9０-９.．−－+-])(${NUMBER})\s*[×*＊]\s*(?:(${NUMBER})\s*[%％]|[（(]\s*(${NUMBER})\s*[÷/]\s*[1１][0０][0０]\s*[)）])(?!${DIGIT_EDGE}|\s*[+＋−－×*＊÷/-])`, "gu");
const SECOND_AMOUNT = /(?:降价额|涨价额|第[二2]次|第二步|再降|再涨)[^。！？；;\n]{0,45}(?:写成|列成|算成|等于|为|是|用|按|=)\s*[:：]?\s*$/u;
const QUOTED_OR_NEGATED = /(?:不该|不要|不能|不应|不等于|不是|不再|假设|如果|例如|错误示范|错写|错列|原来(?:写|列|把))[^，,。；;\n]{0,40}$/u;

function knownPriceChanges(problemText) {
  if (typeof problemText !== "string") return null;
  const text = problemText.normalize("NFKC");
  if (/估算|取整|保留到|精确到/u.test(text)) return null;
  const originals = new Set([...text.matchAll(/原价\s*(?:为|是)?\s*(\d+(?:\.\d+)?)\s*元/gu)].map(match => Number(match[1])));
  const changes = text.match(TWO_CHANGES);
  if (originals.size !== 1 || !changes) return null;
  const after = text.slice(changes.index + changes[0].length).split(/[。；;？?\n]/u)[0];
  const secondBasis = `${changes[3]} ${after}`;
  if (/(?:按|以)[^，,。；;]{0,10}(?:原价|最初的价格)|原价为基[数准]/u.test(secondBasis)) return null;
  const [price] = originals;
  const multiplier = (action, rawRate) => 1 + (/降|减/u.test(action) ? -1 : 1) * Number(rawRate) / 100;
  const first = multiplier(changes[1], changes[2]);
  const second = multiplier(changes[4], changes[5]);
  if (!(price > 0 && price <= 1e8 && first > 0 && second > 0 && first !== 1 && second !== 1)) return null;
  return { price, first, second, secondRate: Number(changes[5]), intermediate: price * first };
}

function numericValue(raw) {
  const text = raw.normalize("NFKC").replace(/\s+/gu, "");
  const adjusted = text.match(/^\(1([+−-])(\d+(?:\.\d+)?)%\)$/u);
  if (adjusted) return 1 + (adjusted[1] === "+" ? 1 : -1) * Number(adjusted[2]) / 100;
  if (/[÷/]/u.test(text)) {
    const [numerator, denominator] = text.split(/[÷/]/u).map(Number);
    return numerator / denominator;
  }
  return text.endsWith("%") ? Number(text.slice(0, -1)) / 100 : Number(text);
}

function equalNumber(first, second) {
  return Math.abs(first - second) <= 1e-9;
}

function leadingText(text, index) {
  return text.slice(Math.max(0, index - 65), index).normalize("NFKC");
}

// Recognize a checkable local step only. Unfamiliar question wording and
// drafts without a supported expression still go through ordinary review.
export function checkPercentageStep(task, text) {
  if (typeof text !== "string" || text.length > 2400) return null;
  const changes = knownPriceChanges(task?.problemText);
  if (!changes) return null;
  const observations = [];
  for (const match of text.matchAll(PRODUCT)) {
    const [, rawBase, rawFirst, rawSecond, rawResult] = match;
    const base = numericValue(rawBase);
    const first = numericValue(rawFirst);
    const finalPriceExpression = rawSecond
      ? equalNumber(base, changes.price) && equalNumber(first, changes.first) && equalNumber(numericValue(rawSecond), changes.second)
      : equalNumber(base, changes.intermediate) && equalNumber(first, changes.second);
    const context = leadingText(text, match.index);
    if (!finalPriceExpression || QUOTED_OR_NEGATED.test(context) || /[+−×*÷/-]\s*$/u.test(context)) continue;
    const expected = changes.intermediate * changes.second;
    const result = numericValue(rawResult);
    // A price may legitimately have been rounded to cents.
    const correct = equalNumber(expected, result) || equalNumber(Math.round((expected + Number.EPSILON) * 100) / 100, result);
    observations.push({ index: match.index, step: "percentage_product", cause: correct ? "no_error" : "calculation", evidence: match[0] });
  }
  for (const match of text.matchAll(RATE_AMOUNT)) {
    const context = leadingText(text, match.index);
    if (!SECOND_AMOUNT.test(context) || QUOTED_OR_NEGATED.test(context)) continue;
    const [, rawBase, percent, numerator] = match;
    const base = numericValue(rawBase);
    if (!equalNumber(numericValue(percent || numerator), changes.secondRate)) continue;
    const correct = equalNumber(base, changes.intermediate);
    if (!correct && !equalNumber(base, changes.price)) continue;
    observations.push({ index: match.index, step: "percentage_base", cause: correct ? "no_error" : "concept", evidence: match[0] });
  }
  const latest = observations.sort((left, right) => right.index - left.index)[0];
  if (!latest) return null;
  return { step: latest.step, cause: latest.cause, evidence: latest.evidence };
}

const EXAMPLES = Object.freeze({
  percentage_base: [
    { values: [80, 15], message: "水箱加水后有80升，再放出当时水量的15%。这一步用80×15%来求放出的水量。回到原题，把第二次变化前的量写进你的式子。" },
    { values: [60, 25], message: "彩纸补充后有60张，接着用掉当时张数的25%。用掉的张数按60×25%算。回到原题，用同样的办法找第二次变化前的量。" }
  ],
  percentage_product: [
    { values: [60, 0.7, 42], message: "核对另一道乘法：60×0.7是60的十分之七，先算60×7得420，再除以10得42。把这种验算用回你的乘积。" },
    { values: [45, 0.6, 27], message: "核对另一道乘法：45×0.6是45的十分之六，先算45×6得270，再除以10得27。回到原题，自己重算那一步。" }
  ]
});

export function percentageWorkedExample(task, step) {
  if (!knownPriceChanges(task?.problemText)) return undefined;
  const original = `${task?.problemText || ""} ${task?.referenceProof || ""}`.normalize("NFKC");
  const used = new Set((original.match(/\d+(?:\.\d+)?/gu) || []).map(Number));
  return EXAMPLES[step]?.find(({ values, message }) => values.every(value => !used.has(value)) && !detectLeak(message, task || {}).leaked)?.message;
}
