const GRADES = new Map([
  ["七年级", "七年级"], ["八年级", "八年级"], ["九年级", "九年级"],
  ["初中其他年级", "初中其他年级"], ["初中", "初中"],
  ["高一", "高一"], ["高二", "高二"], ["高三", "高三"], ["高中", "高中"],
  ["高一年级", "高一"], ["高二年级", "高二"], ["高三年级", "高三"],
  ["高中一年级", "高一"], ["高中二年级", "高二"], ["高中三年级", "高三"],
  ["十年级", "高一"], ["十一年级", "高二"], ["十二年级", "高三"]
]);

export function normalizeGrade(value) {
  return GRADES.get(typeof value === "string" ? value.normalize("NFKC").trim() : "") || "初中";
}

export function mathScope(value) {
  const grade = normalizeGrade(value);
  const high = /^(高[一二三]|高中)$/u.test(grade);
  return {
    grade,
    subject: high ? "高中数学" : "初中数学",
    recognition: high
      ? "当前是高中数学。数列、圆锥曲线、空间向量、条件概率、导数等均可导入；教材进度差异不等于非数学题。只因题面不清、缺题或不是可辨认的数学题时要求澄清。解析几何计算题不等于需要附图的几何证明题。"
      : "当前是初中数学。题型可为计算、方程、不等式、应用题、函数、统计概率或几何等；超出初中范围时可建议选择对应高中年级重新识别。"
  };
}
