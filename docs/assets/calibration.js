export function correctedShift(measured, fit) {
  return fit ? fit.referenceOrigin + (measured - fit.measuredOrigin) * fit.slope : measured;
}

export function fitCalibration(points, measuredShifts) {
  if (!points.length) throw new Error('请添加至少一个校正点。');
  const start = measuredShifts[0];
  const end = measuredShifts.at(-1);
  const sorted = points.slice().sort((left, right) => left.measured - right.measured);
  for (const [index, point] of sorted.entries()) {
    if (!Number.isFinite(point.measured) || !Number.isFinite(point.reference)) {
      throw new Error('请填写有效的实测波数和参考波数。');
    }
    if (point.measured < start || point.measured > end) {
      throw new Error('实测波数应位于当前光谱的波数范围内。');
    }
    if (index === 0) continue;
    const previous = sorted[index - 1];
    if (point.measured === previous.measured) throw new Error('这个实测波数已被使用。可移除原校正点后重新添加。');
    if (point.reference <= previous.reference) throw new Error('参考波数必须按实测波数的顺序递增。请检查峰的配对。');
  }

  let measuredOrigin = sorted[0].measured;
  let referenceOrigin = sorted[0].reference;
  let slope = 1;
  if (sorted.length > 1) {
    // Scale both ranges before centering to avoid losing precision when the anchors are close.
    const measuredSpan = sorted.at(-1).measured - measuredOrigin;
    const referenceSpan = sorted.at(-1).reference - referenceOrigin;
    const normalized = sorted.map(point => ({
      measured: (point.measured - measuredOrigin) / measuredSpan,
      reference: (point.reference - referenceOrigin) / referenceSpan,
    }));
    const measuredMean = normalized.reduce((sum, point) => sum + point.measured, 0) / sorted.length;
    const referenceMean = normalized.reduce((sum, point) => sum + point.reference, 0) / sorted.length;
    let covariance = 0;
    let variance = 0;
    for (const point of normalized) {
      const measuredDelta = point.measured - measuredMean;
      covariance += measuredDelta * (point.reference - referenceMean);
      variance += measuredDelta ** 2;
    }
    slope = (covariance / variance) * (referenceSpan / measuredSpan);
    measuredOrigin += measuredSpan * measuredMean;
    referenceOrigin += referenceSpan * referenceMean;
  }
  const intercept = referenceOrigin - measuredOrigin * slope;
  if (!(slope > 0) || !Number.isFinite(slope) || !Number.isFinite(intercept)) {
    throw new Error('校正无法生成有效的波数轴。请检查校正点的数值和间距。');
  }

  const fit = { slope, intercept, measuredOrigin, referenceOrigin };
  const span = correctedShift(end, fit) - correctedShift(start, fit);
  if (!Number.isFinite(span) || span <= 0) throw new Error('校正后的波数范围超出可用精度。');
  let previous = -Infinity;
  for (const shift of measuredShifts) {
    const corrected = correctedShift(shift, fit);
    if (!Number.isFinite(corrected) || corrected <= previous) throw new Error('校正后部分采样点无法区分。请检查校正点。');
    previous = corrected;
  }
  const residuals = sorted.map(point => correctedShift(point.measured, fit) - point.reference);
  const rmse = Math.sqrt(residuals.reduce((sum, residual) => sum + residual ** 2 / sorted.length, 0));
  return { ...fit, points: sorted, residuals, rmse };
}
