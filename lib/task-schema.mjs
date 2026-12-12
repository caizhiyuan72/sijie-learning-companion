function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function invalid(message, code = "INVALID_TASK") {
  const error = new Error(message);
  error.status = 400;
  error.code = code;
  throw error;
}

export function lines(value) {
  if (Array.isArray(value)) return value.map(item => clean(item?.content ?? item)).filter(Boolean);
  return clean(value).split(/\r?\n/).map(clean).filter(Boolean);
}

function firstText(...values) {
  for (const value of values) {
    const text = clean(value);
    if (text) return text;
  }
  return "";
}

function asConfidence(value, fallback = 0.7) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number > 1 && number <= 100 ? number / 100 : number));
}

function randomId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function normalizeStringList(value, max = 24) {
  return lines(value).slice(0, max).map(item => item.slice(0, 500));
}

function explicitGoalFromText(problemText) {
  // Transcribe an explicit request only. Never solve or infer a missing goal.
  const english = problemText.match(/\bsolve\s+for\s+([A-Za-z][A-Za-z0-9]*)\b/iu);
  if (english) return `求${english[1]}的值`;
  const chinese = problemText.match(/(?:求证|证明|求|计算|化简)\s*[:：]?[^。\n；;]{1,160}[。]?$/u);
  return chinese ? chinese[0].trim() : "";
}

export function normalizeProblemAnalysis(input = {}, existing = null) {
  const source = {
    ...(input && typeof input === "object" ? input : {}),
    ...(input?.analysis && typeof input.analysis === "object" ? input.analysis : {}),
    ...(input?.problem && typeof input.problem === "object" ? input.problem : {})
  };
  const problemText = firstText(source.problemText, source.text, source.statement, existing?.problemText);
  const diagramDescription = firstText(source.diagramDescription, source.figureDescription, source.diagram, existing?.diagramDescription);
  const proofGoal = firstText(source.proofGoal, source.goal, source.target, source.conclusion, existing?.proofGoal) || explicitGoalFromText(problemText);
  const typeHint = firstText(source.problemType, source.questionType, source.type, existing?.problemType);
  const geometry = source.isGeometryProof ?? source.isGeometry ?? source.geometryProof;
  const hasGeometryFlag = geometry !== undefined && geometry !== null && geometry !== "";
  const isGeometryProof = typeof geometry === "boolean"
    ? geometry
    : typeHint ? /几何|geometry|proof/iu.test(typeHint) : !/^(不是|否|false|no)$/iu.test(clean(geometry));
  const math = source.isMathProblem ?? source.isMathematics ?? source.isMath;
  const isMathProblem = typeof math === "boolean"
    ? math
    : hasGeometryFlag ? isGeometryProof : true;
  const confidence = asConfidence(source.confidence ?? source.recognitionConfidence ?? source.score, 0.7);
  const needsClarification = Boolean(source.needsClarification || source.clarificationRequired || confidence < 0.45 || !problemText || !proofGoal || (isGeometryProof && !diagramDescription));
  const problemType = typeHint || (isGeometryProof ? "geometry_proof" : "math_problem");
  const normalized = {
    id: firstText(source.id, existing?.id) || randomId("problem"),
    grade: firstText(source.grade, source.schoolGrade, existing?.grade) || "初中",
    subject: firstText(source.subject, existing?.subject) || (isGeometryProof ? "初中数学·几何证明" : "初中数学"),
    problemType: problemType.slice(0, 120),
    title: firstText(source.title, source.name, existing?.title) || (isGeometryProof ? "几何证明题" : "数学题"),
    problemText: problemText.slice(0, 5000),
    proofGoal: proofGoal.slice(0, 1000),
    diagramDescription: diagramDescription.slice(0, 2400),
    diagramAlt: firstText(source.diagramAlt, source.alt, existing?.diagramAlt) || diagramDescription.slice(0, 180),
    diagramSpec: source.diagramSpec ?? existing?.diagramSpec ?? null,
    learningGoal: firstText(source.learningGoal, source.objective, existing?.learningGoal).slice(0, 1000),
    knownFacts: normalizeStringList(source.knownFacts ?? source.known ?? source.givens ?? existing?.knownFacts, 24),
    knowledgePoints: normalizeStringList(source.knowledgePoints ?? source.concepts ?? source.tags ?? existing?.knowledgePoints, 12),
    isMathProblem,
    isGeometryProof,
    confidence,
    needsClarification,
    clarification: firstText(source.clarification, source.clarificationQuestion, existing?.clarification).slice(0, 800),
    feedback: firstText(source.feedback, source.message).slice(0, 1200)
  };
  if (!normalized.problemText && !normalized.needsClarification) invalid("识题结果缺少题目文字。", "INVALID_PROBLEM_ANALYSIS");
  if (!normalized.isMathProblem) {
    normalized.needsClarification = true;
    normalized.clarification ||= "这似乎不是初中数学题，请补充初中数学题图片或文字。";
  } else if (normalized.isGeometryProof && !normalized.diagramDescription) {
    normalized.needsClarification = true;
    normalized.clarification ||= "几何题还缺少图形关系，请补充题图或图形转录。";
  }
  if (!normalized.proofGoal) normalized.clarification ||= "尚未识别出题目要求求什么或证明什么，请补充目标后再次核验。";
  return normalized;
}
