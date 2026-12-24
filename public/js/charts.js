function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderLineChart(points, { maxVal = 550, minVal = 0, threshold = null, thresholdLabel = '', color = '#19446e', unit = '' } = {}) {
  if (!points || !points.length) {
    return `<div class="muted small" style="padding:28px 0;text-align:center;">Belum ada data riwayat untuk ditampilkan. Selesaikan minimal 1 simulasi!</div>`;
  }
  const safePts = points.map((p) => {
    const n = Number(p.value);
    return { ...p, value: Number.isFinite(n) ? n : 0 };
  });
  const w = 540;
  const h = 190;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const cw = w - padL - padR;
  const ch = h - padT - padB;
  const range = Math.max(1, maxVal - minVal);
  const yOf = (v) => padT + ch - ((Math.max(minVal, Math.min(maxVal, v)) - minVal) / range) * ch;
  const xOf = (i) => (safePts.length === 1 ? padL + cw / 2 : padL + (i / (safePts.length - 1)) * cw);

  const gridLines = 4;
  let grids = '';
  for (let i = 0; i <= gridLines; i++) {
    const val = minVal + (range * i) / gridLines;
    const y = yOf(val);
    grids += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="currentColor" stroke-opacity="0.1" stroke-dasharray="3 3"/>`;
    grids += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="currentColor" opacity="0.6">${Math.round(val)}</text>`;
  }

  let thr = '';
  if (threshold !== null) {
    const ty = yOf(threshold);
    thr = `<line x1="${padL}" y1="${ty}" x2="${w - padR}" y2="${ty}" stroke="#d97706" stroke-width="1.6" stroke-dasharray="6 4"/>
           <text x="${w - padR}" y="${ty - 5}" text-anchor="end" font-size="9.5" font-weight="700" fill="#d97706">${esc(thresholdLabel || threshold)}</text>`;
  }

  const poly = safePts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
  const area = safePts.length > 1
    ? `${xOf(0).toFixed(1)},${(padT + ch).toFixed(1)} ${poly} ${xOf(safePts.length - 1).toFixed(1)},${(padT + ch).toFixed(1)}`
    : '';

  const safeUnit = esc(unit);
  const dots = safePts.map((p, i) => {
    const x = xOf(i).toFixed(1);
    const y = yOf(p.value).toFixed(1);
    return `<g>
      <circle cx="${x}" cy="${y}" r="4.5" fill="${color}" stroke="#fff" stroke-width="1.8"/>
      <text x="${x}" y="${y - 9}" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">${esc(p.value)}${safeUnit}</text>
      <text x="${x}" y="${h - 10}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.65">${esc(p.label)}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;color:var(--text);">
    ${grids}
    ${thr}
    ${area ? `<polygon points="${area}" fill="${color}" opacity="0.1"/>` : ''}
    ${safePts.length > 1 ? `<polyline points="${poly}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
    ${dots}
  </svg>`;
}

export function renderKraepelinCurve(columnTotals) {
  if (!columnTotals || !columnTotals.length) return '';
  const maxVal = Math.max(8, ...columnTotals.map((c) => c.correct));
  const points = columnTotals.map((c, idx) => ({
    label: `K${idx + 1}`,
    value: c.correct
  }));
  return renderLineChart(points, { maxVal: maxVal + 2, minVal: 0, color: '#c9972c' });
}

export function renderMasteryBars(items) {
  if (!items.length) return `<div class="muted small">Belum ada statistik topik.</div>`;
  return items.map((item) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(item.pct) || 0)));
    const barColor = pct >= 75 ? 'var(--green)' : pct >= 55 ? 'var(--gold)' : 'var(--red)';
    const detail = item.detail || `${item.correct}/${item.total}`;
    return `<div style="margin-bottom:11px;">
      <div class="flex-between small" style="margin-bottom:4px;">
        <span style="font-weight:600;">${esc(item.label)}</span>
        <span class="mono" style="font-weight:700;color:${barColor};">${pct}% <span class="soft" style="font-weight:500;">(${esc(detail)})</span></span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
    </div>`;
  }).join('');
}
