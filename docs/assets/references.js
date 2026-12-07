const biology = {
  title: 'Species identification and strain discrimination of fermentation yeasts Saccharomyces cerevisiae and Saccharomyces uvarum using Raman spectroscopy and convolutional neural networks',
  citation: 'Wang et al., AEM, 2023',
  label: 'DOI 10.1128/aem.01673-23',
  url: 'https://journals.asm.org/doi/10.1128/aem.01673-23',
};
const polystyrene = {
  title: 'Raman instruments calibration and verification protocols',
  citation: 'CWA 18133, 表 8',
  label: 'CWA 18133:2024，表 8',
  url: 'https://www.cencenelec.eu/media/CEN-CENELEC/CWAs/RI/2024/cwa18133-1.pdf#page=24',
};
const silicon = {
  title: 'Reliable estimation of Raman shift and its uncertainty for a non-doped Si substrate (NMIJ CRM 5606-a)',
  citation: 'Itoh & Shirono, JRS, 2020',
  label: 'DOI 10.1002/jrs.6003',
  url: 'https://analyticalsciencejournals.onlinelibrary.wiley.com/doi/abs/10.1002/jrs.6003',
};
const calcite = {
  title: 'Reliable Estimation of Wavenumbers for Calcite Peaks',
  citation: 'Itoh, JRS, 2026',
  label: 'DOI 10.1002/jrs.70126，表 7',
  url: 'https://analyticalsciencejournals.onlinelibrary.wiley.com/doi/10.1002/jrs.70126',
};
const graphite = {
  title: 'Raman Spectrum of Graphene and Graphene Layers',
  citation: 'Ferrari et al., PRL, 2006',
  label: 'DOI 10.1103/PhysRevLett.97.187401',
  url: 'https://journals.aps.org/prl/abstract/10.1103/PhysRevLett.97.187401',
};
const laboratorySolvents = {
  title: 'Open-source Raman spectra of chemical compounds for active pharmaceutical ingredient development',
  citation: 'Flanagan & Glavin, Sci. Data, 2025',
  label: 'DOI 10.1038/s41597-025-04848-6，表 2–3',
  url: 'https://www.nature.com/articles/s41597-025-04848-6.pdf#page=4',
};
const polymerParticles = {
  title: 'Rapid Microplastic Detection Using High-Throughput Screening Raman Spectroscopy',
  citation: 'Shiwani et al., ACS Omega, 2025',
  label: 'DOI 10.1021/acsomega.5c04522',
  url: 'https://pubs.acs.org/doi/10.1021/acsomega.5c04522',
};

function bands(source, group, icon, entries) {
  return entries.map(([shift, title, assignment, description, glyph = icon]) => ({
    shift, title, assignment, description, icon: glyph, source, group,
  }));
}

function chemicalBands(source, description, samples) {
  return samples.flatMap(([name, english, shifts, aliases = []]) => {
    const title = english + '（' + name + '）';
    const sampleNames = [name, english, ...aliases];
    const entries = shifts.map(shift => [shift, title, name + '参考峰', description]);
    return bands(source, '化学样品', 'molecule', entries).map(band => ({ ...band, sampleNames }));
  });
}

export const matchTolerance = 8;

export const referenceBands = [
  ...bands(biology, '生物样品', 'molecule', [
    [1002, 'Phenylalanine（苯丙氨酸）', 'Phenylalanine / 苯丙氨酸', '蛋白质相关的苯丙氨酸芳香环振动。'],
    [1448, 'CH₂ bending（脂质与蛋白质）', 'CH₂ 弯曲 / 脂质与蛋白质', '脂质和蛋白质中的 CH₂ 变形振动。', 'wave'],
    [1654, 'Amide I（酰胺 I 带）', 'Amide I / 蛋白质', '酰胺 I 带中的 C=O 伸缩振动。', 'helix'],
    [535, 'Cysteine（半胱氨酸）', '半胱氨酸 S–S 伸缩', '蛋白质中的二硫键振动。'],
    [640, 'Tyrosine（酪氨酸）', '酪氨酸相关振动', '文献中与酪氨酸芳香环振动相关的参考带。'],
    [759, 'Tryptophan（色氨酸）', '色氨酸相关振动', '蛋白质中色氨酸的特征带之一。'],
    [850, 'Tyrosine（酪氨酸）', '酪氨酸相关振动', '文献中归属于酪氨酸的一条带。'],
    [1030, 'Phenylalanine（苯丙氨酸）', '苯丙氨酸 C–H 面内弯曲', '苯丙氨酸的 C–H 面内弯曲振动。'],
    [1084, 'Phosphodiester（磷酸二酯）', '核酸磷酸二酯基团', '与核酸中的磷酸二酯基团相关。'],
    [1264, 'Triglycerides（甘油三酯）', '甘油三酯相关振动', '文献中归属于甘油三酯的脂质谱带。'],
    [1576, 'Adenine / Guanine（腺嘌呤与鸟嘌呤）', '腺嘌呤与鸟嘌呤环伸缩', '与两种嘌呤碱基的环伸缩相关。'],
    [1604, 'Phenylalanine / Tyrosine', '苯丙氨酸与酪氨酸芳香环', '芳香环 C=C 面内弯曲振动。'],
    [1670, 'Amide I（酰胺 I 带）', '酰胺 I / 反平行 β 折叠', '文献将该带与蛋白质的反平行 β 折叠关联。', 'helix'],
    [1747, 'Lipid C=O（脂质羰基）', '脂质 C=O 伸缩', '脂质相关的羰基伸缩振动。'],
  ]),
  ...bands(polystyrene, '常用参考材料', 'database',
    [620.9, 795.8, 1001.4, 1031.8, 1155.3, 1450.5, 1583.1, 1602.3, 2852.4, 2904.5, 3054.3]
      .map(shift => [shift, 'Polystyrene（聚苯乙烯）', '聚苯乙烯参考峰', 'CWA 18133 汇总的 ASTM E1840 聚苯乙烯参考峰。'])),
  ...bands(silicon, '常用参考材料', 'database', [
    [520.45, 'Silicon（单晶硅）', '单晶硅一阶声子峰', 'NMIJ CRM 5606-a 无掺杂单晶硅参考片的实测值，扩展不确定度为 0.28 cm⁻¹。'],
  ]),
  ...bands(calcite, '常用参考材料', 'molecule',
    [155.3, 281.6, 712.2, 1086, 1435.6]
      .map(shift => [shift, 'Calcite（方解石）', '方解石参考峰', '高纯方解石使用 632.8 nm He–Ne 激光测得的参考值。'])),
  ...bands(graphite, '碳材料', 'wave', [
    [1350, 'Graphitic carbon D（碳材料 D 带）', '石墨晶格缺陷相关 D 带', '约值。对激发波长敏感，常见于存在缺陷或边缘的石墨类材料。'],
    [1580, 'Graphitic carbon G（碳材料 G 带）', '石墨化碳 G 带', '约值。与 sp² 碳的面内振动相关。'],
    [2700, 'Graphitic carbon 2D（碳材料 2D 带）', '石墨化碳 2D 带', '约值。位置与形状受激发波长和层数影响。'],
  ]),
  // Selected measured bands from Flanagan & Glavin, Tables 2–3 (CC BY 4.0).
  ...chemicalBands(laboratorySolvents, '原文表 2–3 中原浓度试剂的部分实测峰。', [
    ['乙醇', 'Ethanol', [883, 1052, 1096, 1276, 1454, 2929]],
    ['甲醇', 'Methanol', [1034, 1452, 2835, 2944]],
    ['异丙醇', 'Isopropanol', [820, 953, 1452, 2920, 2975], ['2-Propanol', 'IPA']],
    ['丙酮', 'Acetone', [788, 1067, 1222, 1431, 1709, 2924]],
    ['乙腈', 'Acetonitrile', [380, 920, 1375, 2253, 2994], ['MeCN']],
    ['环己烷', 'Cyclohexane', [802, 1028, 1158, 1266, 1444, 2853, 2939]],
    ['二甲基亚砜', 'Dimethyl sulfoxide', [334, 669, 1044, 1419, 2913, 2997], ['DMSO']],
    ['乙酸乙酯', 'Ethyl acetate', [379, 634, 1115, 1454, 1736, 2941]],
    ['乙二醇', 'Ethylene glycol', [481, 865, 1091, 1271, 1462, 2881, 2937]],
    ['甲苯', 'Toluene', [786, 1003, 1030, 1210, 1605, 2920, 3056]],
  ]),
  ...chemicalBands(polymerParticles, '文献用 785 nm 激光测得的聚合物颗粒参考峰。', [
    ['聚乙烯', 'Polyethylene', [1063, 1129, 1294, 1440, 2846, 2881], ['PE']],
    ['聚对苯二甲酸乙二醇酯', 'PET', [1614, 1728], ['Polyethylene terephthalate']],
  ]),
];

export function matchReferences(shift) {
  const matches = [];
  for (const band of referenceBands) {
    const distance = Math.abs(shift - band.shift);
    if (distance <= matchTolerance) matches.push({ band, distance });
  }
  return matches.sort((left, right) => left.distance - right.distance);
}

export function searchReferences(query) {
  const search = query.trim().toLowerCase();
  if (!search) return referenceBands;
  const shift = Number(search);
  if (Number.isFinite(shift)) return matchReferences(shift).map(match => match.band);
  const exactSamples = referenceBands.filter(band => band.sampleNames?.some(name => name.toLowerCase() === search));
  if (exactSamples.length) return exactSamples;
  const terms = search.split(/\s+/);
  return referenceBands.filter(band => {
    const text = [band.shift, band.title, band.assignment, band.group, ...(band.sampleNames ?? [])].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
