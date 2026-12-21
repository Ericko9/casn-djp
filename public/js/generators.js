let seqCounter = 1;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function makeNumericOptions(correct, spreads = [-6, -4, -2, -1, 1, 2, 3, 4, 5, 6, 8, 10]) {
  const set = new Set([correct]);
  const pool = shuffle(spreads);
  for (const s of pool) {
    if (set.size >= 5) break;
    const cand = correct + s;
    if (cand !== correct && cand >= 0) set.add(cand);
  }
  let extra = 1;
  while (set.size < 5) {
    set.add(correct + extra * 7);
    extra++;
  }
  const options = shuffle([...set]);
  return {
    options: options.map((n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','))),
    answer: options.indexOf(correct)
  };
}

function nextId(prefix) {
  seqCounter++;
  return `GEN-${prefix}-${Date.now().toString(36)}-${seqCounter}`;
}

function genDeretAritmatikaBertingkat() {
  const start = randInt(2, 18);
  const d0 = randInt(2, 7);
  const step = randInt(2, 5);
  const terms = [start];
  for (let i = 0; i < 6; i++) {
    terms.push(terms[terms.length - 1] + d0 + i * step);
  }
  const ans = terms.pop();
  const { options, answer } = makeNumericOptions(ans, [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6]);
  return {
    id: nextId('DRT'),
    category: 'TIU',
    topic: 'Numerik — Deret',
    difficulty: 'menengah',
    question: `Tentukan bilangan berikutnya pada deret berikut:\n${terms.join(', ')}, ...`,
    options,
    answer,
    explanation: `Deret bertingkat: selisih awal adalah +${d0}, dan setiap langkah selisih bertambah +${step}. Selisih terakhir adalah +${d0 + 5 * step}, sehingga ${terms[terms.length - 1]} + ${d0 + 5 * step} = ${ans}.`,
    ref: 'TIU Numerik — Generator Deret Bertingkat',
    source: 'generator'
  };
}

function genDeretSelangSeling() {
  const a0 = randInt(3, 15);
  const da = randInt(3, 8);
  const b0 = randInt(20, 48);
  const db = randInt(2, 6);
  const terms = [a0, b0, a0 + da, b0 - db, a0 + 2 * da, b0 - 2 * db, a0 + 3 * da];
  const ans = b0 - 3 * db;
  if (ans <= 0) return genDeretAritmatikaBertingkat();
  const { options, answer } = makeNumericOptions(ans, [-6, -4, -2, -1, 1, 2, 4, 6]);
  return {
    id: nextId('DRT'),
    category: 'TIU',
    topic: 'Numerik — Deret',
    difficulty: 'menengah',
    question: `Lengkapi pola deret angka berikut:\n${terms.join(', ')}, ...`,
    options,
    answer,
    explanation: `Deret selang-seling: suku ganjil bertambah +${da} (${a0}, ${a0 + da}, ${a0 + 2 * da}, ${a0 + 3 * da}); suku genap berkurang −${db} (${b0}, ${b0 - db}, ${b0 - 2 * db}, ${ans}).`,
    ref: 'TIU Numerik — Generator Deret Selang-Seling',
    source: 'generator'
  };
}

function genHitungCepat() {
  const pctChoices = [
    { label: '12,5%', num: 1, den: 8 },
    { label: '25%', num: 1, den: 4 },
    { label: '37,5%', num: 3, den: 8 },
    { label: '62,5%', num: 5, den: 8 },
    { label: '75%', num: 3, den: 4 }
  ];
  const p = pick(pctChoices);
  const base1 = p.den * randInt(8, 30);
  const part1 = (p.num * base1) / p.den;
  const f2 = pick([{ label: '1/2', num: 1, den: 2 }, { label: '1/3', num: 1, den: 3 }, { label: '1/4', num: 1, den: 4 }, { label: '1/5', num: 1, den: 5 }]);
  const base2 = f2.den * randInt(10, 40);
  const part2 = (f2.num * base2) / f2.den;
  const ans = part1 + part2;
  const { options, answer } = makeNumericOptions(ans, [-30, -20, -15, -10, -5, 5, 10, 15, 20, 30]);
  return {
    id: nextId('HTG'),
    category: 'TIU',
    topic: 'Numerik — Hitung Cepat',
    difficulty: 'dasar',
    question: `Hasil dari ${p.label} × ${base1} + ${f2.label} × ${base2} adalah...`,
    options,
    answer,
    explanation: `Ubah persen ke pecahan istimewa: ${p.label} = ${p.num}/${p.den}, sehingga (${p.num}/${p.den}) × ${base1} = ${part1}. Lalu ${f2.label} × ${base2} = ${part2}. Total = ${part1} + ${part2} = ${ans}.`,
    ref: 'TIU Numerik — Generator Pecahan Istimewa',
    source: 'generator'
  };
}

function genSoalCeritaPekerja() {
  const days = pick([12, 15, 16, 18, 20, 24]);
  const mult = randInt(2, 4);
  const workers = randInt(4, 10);
  const totalWork = workers * days;
  const factor = pick([2, 3, 4]);
  // pick newWorkers divisible
  const possibleD = [];
  for (let d = 6; d < days; d++) {
    if (totalWork % d === 0 && totalWork / d > workers && totalWork / d <= workers + 12) {
      possibleD.push(d);
    }
  }
  const targetDays = possibleD.length ? pick(possibleD) : Math.floor(days / 2);
  if (totalWork % targetDays !== 0) return genHitungCepat();
  const needed = totalWork / targetDays;
  const extra = needed - workers;
  const { options, answer } = makeNumericOptions(extra, [-3, -2, -1, 1, 2, 3, 4, 5]);
  return {
    id: nextId('PKJ'),
    category: 'TIU',
    topic: 'Numerik — Soal Cerita',
    difficulty: 'menengah',
    question: `Suatu proyek pengarsipan digital dapat diselesaikan oleh ${workers} pegawai dalam ${days} hari. Jika pimpinan meminta proyek tersebut selesai dalam waktu ${targetDays} hari, berapa orang TAMBAHAN pegawai yang diperlukan (dengan asumsi produktivitas sama)?`,
    options: options.map((o) => `${o} orang`),
    answer,
    explanation: `Perbandingan berbalik nilai: total beban = ${workers} × ${days} = ${totalWork} orang-hari. Untuk selesai ${targetDays} hari dibutuhkan ${totalWork} / ${targetDays} = ${needed} pegawai. Tambahan = ${needed} − ${workers} = ${extra} orang.`,
    ref: 'TIU Numerik — Generator Pekerja & Waktu',
    source: 'generator'
  };
}

function genSoalCeritaKecepatan() {
  const v1 = pick([30, 40, 45, 50, 60]);
  const t1Min = pick([30, 40, 48, 60, 72, 90]);
  const dist = (v1 * t1Min) / 60;
  if (!Number.isInteger(dist)) return genHitungCepat();
  const v2 = pick([40, 50, 60, 75, 80, 90].filter((v) => v !== v1));
  const t2Min = (dist / v2) * 60;
  if (!Number.isInteger(t2Min)) return genSoalCeritaPekerja();
  const { options, answer } = makeNumericOptions(t2Min, [-15, -12, -10, -5, 5, 10, 12, 15]);
  return {
    id: nextId('KCP'),
    category: 'TIU',
    topic: 'Numerik — Soal Cerita',
    difficulty: 'menengah',
    question: `Seorang pegawai menempuh perjalanan ke kantor dengan kecepatan rata-rata ${v1} km/jam dan tiba dalam waktu ${t1Min} menit. Jika keesokan harinya ia berkendara dengan kecepatan ${v2} km/jam melalui rute yang sama, berapa menit waktu tempuhnya?`,
    options: options.map((o) => `${o} menit`),
    answer,
    explanation: `Jarak = ${v1} km/jam × (${t1Min}/60) jam = ${dist} km. Waktu tempuh baru = ${dist} / ${v2} jam = ${t2Min} menit.`,
    ref: 'TIU Numerik — Generator Kecepatan',
    source: 'generator'
  };
}

function genPerbandinganPQ() {
  const x = randInt(3, 12);
  const pct = pick([10, 20, 25, 30, 40]);
  const up = Math.random() > 0.35;
  const p = up ? 'Harga akhir setelah naik' : 'Harga akhir setelah turun';
  const desc = up
    ? `Suatu barang naik harga sebesar ${pct}%, lalu turun sebesar ${pct}% dari harga barunya.`
    : `Suatu barang turun harga sebesar ${pct}%, lalu naik sebesar ${pct}% dari harga barunya.`;
  const factor = up ? (1 + pct / 100) * (1 - pct / 100) : (1 - pct / 100) * (1 + pct / 100);
  const pctEnd = Math.round(factor * 10000) / 100;
  return {
    id: nextId('PBQ'),
    category: 'TIU',
    topic: 'Numerik — Perbandingan Kuantitatif',
    difficulty: 'hots',
    question: `${desc}\n• P = Harga akhir barang\n• Q = Harga awal barang (100%)\nManakah hubungan yang benar?`,
    options: [
      'P > Q',
      'Q > P',
      'P = Q',
      `P = ${pctEnd}% lebih besar dari Q`,
      'Informasi tidak cukup untuk menentukan hubungan'
    ],
    answer: 1,
    explanation: `Naik ${pct}% lalu turun ${pct}% (atau sebaliknya) menghasilkan faktor (1 − ${pct / 100}²) = ${pctEnd}% dari harga awal. Karena ${pctEnd}% < 100%, maka Q > P (nilai x=${x} tidak mengubah sifat ketidaksamaan).`,
    ref: 'TIU Numerik — Generator Perbandingan P vs Q',
    source: 'generator'
  };
}

function polygonPoints(cx, cy, r, sides, rotDeg = -90) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = ((rotDeg + (360 / sides) * i) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function genFiguralSvg() {
  const startRot = pick([0, 45, 90, 135]);
  const stepRot = pick([45, 90]);
  const startDots = randInt(1, 2);
  const colors = ['#0f2942', '#1d4ed8', '#b45309'];
  const c = pick(colors);

  const arrowCell = (x, idx) => {
    const rot = (startRot + idx * stepRot) % 360;
    const dotCount = startDots + idx;
    const dots = Array.from({ length: dotCount }, (_, i) =>
      `<circle cx="${x + 14 + i * 11}" cy="22" r="3.6" fill="#dc2626"/>`
    ).join('');
    return `
      <rect x="${x}" y="8" width="90" height="90" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
      ${dots}
      <g transform="translate(${x + 45}, 56) rotate(${rot})">
        <line x1="0" y1="18" x2="0" y2="-16" stroke="${c}" stroke-width="4" stroke-linecap="round"/>
        <polygon points="0,-24 -8,-12 8,-12" fill="${c}"/>
      </g>
      <text x="${x + 45}" y="109" text-anchor="middle" font-size="10" fill="#64748b">Pola ${idx + 1}</text>
    `;
  };

  const nextRot = (startRot + 3 * stepRot) % 360;
  const nextDots = startDots + 3;
  const dirLabel = (deg) => {
    const map = { 0: 'Atas', 45: 'Kanan-Atas', 90: 'Kanan', 135: 'Kanan-Bawah', 180: 'Bawah', 225: 'Kiri-Bawah', 270: 'Kiri', 315: 'Kiri-Atas' };
    return map[deg] || `${deg}°`;
  };

  const correctTxt = `Panah ke ${dirLabel(nextRot)} (${nextRot}°) dengan ${nextDots} titik merah`;
  const wrongs = [
    `Panah ke ${dirLabel((nextRot + 90) % 360)} (${(nextRot + 90) % 360}°) dengan ${nextDots} titik merah`,
    `Panah ke ${dirLabel((nextRot + 180) % 360)} (${(nextRot + 180) % 360}°) dengan ${nextDots} titik merah`,
    `Panah ke ${dirLabel(nextRot)} (${nextRot}°) dengan ${nextDots + 1} titik merah`,
    `Panah ke ${dirLabel((nextRot + 270) % 360)} (${(nextRot + 270) % 360}°) dengan ${nextDots - 1} titik merah`
  ];
  const uniqueOpts = shuffle([correctTxt, ...wrongs]);
  const svg = `<svg viewBox="0 0 420 116" xmlns="http://www.w3.org/2000/svg">
    ${arrowCell(6, 0)}${arrowCell(112, 1)}${arrowCell(218, 2)}
    <rect x="324" y="8" width="90" height="90" rx="10" fill="#fffbeb" stroke="#d97706" stroke-width="2" stroke-dasharray="5 4"/>
    <text x="369" y="61" text-anchor="middle" font-size="28" font-weight="800" fill="#b45309">?</text>
    <text x="369" y="109" text-anchor="middle" font-size="10" fill="#b45309">Pola 4 (?)</text>
  </svg>`;

  return {
    id: nextId('FIG'),
    category: 'TIU',
    topic: 'Figural — Analogi & Pola',
    difficulty: 'menengah',
    question: 'Amati rotasi searah jarum jam dan perubahan jumlah titik merah pada rangkaian gambar berikut. Deskripsi pola ke-4 yang benar adalah...',
    svg,
    options: uniqueOpts,
    answer: uniqueOpts.indexOf(correctTxt),
    explanation: `Panah berputar searah jarum jam sebesar +${stepRot}° tiap langkah (${startRot}° → ${(startRot + stepRot) % 360}° → ${(startRot + 2 * stepRot) % 360}° → ${nextRot}° = ${dirLabel(nextRot)}). Jumlah titik merah bertambah +1 tiap langkah sehingga menjadi ${nextDots}.`,
    ref: 'TIU Figural — Generator Rotasi SVG',
    source: 'generator'
  };
}

function genFiguralPolygon() {
  const startSides = pick([3, 4]);
  const shapes = { 3: 'Segitiga (3 sisi)', 4: 'Segiempat (4 sisi)', 5: 'Segilima (5 sisi)', 6: 'Segienam (6 sisi)', 7: 'Segitujuh (7 sisi)', 8: 'Segidelapan (8 sisi)' };
  const colorA = '#19446e';
  const colorB = '#c9972c';
  const nameA = 'biru tua';
  const nameB = 'emas';
  const cells = [0, 1, 2].map((i) => {
    const s = startSides + i;
    const x = 6 + i * 106;
    const fill = i % 2 === 0 ? colorA : colorB;
    return `<rect x="${x}" y="8" width="90" height="90" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
      <polygon points="${polygonPoints(x + 45, 53, 27, s)}" fill="${fill}" opacity="0.9"/>
      <text x="${x + 45}" y="109" text-anchor="middle" font-size="10" fill="#64748b">${s} sisi</text>`;
  }).join('');
  const nextS = startSides + 3;
  const correctTxt = `${shapes[nextS]} berwarna ${nameB}`;
  const wrongs = [
    `${shapes[nextS]} berwarna ${nameA}`,
    `${shapes[nextS + 1] || 'Lingkaran'} berwarna ${nameB}`,
    `${shapes[nextS - 1]} berwarna ${nameA}`,
    `${shapes[nextS + 1] || 'Lingkaran'} berwarna ${nameA}`
  ];
  const opts = shuffle([correctTxt, ...wrongs]);
  const svg = `<svg viewBox="0 0 420 116" xmlns="http://www.w3.org/2000/svg">
    ${cells}
    <rect x="324" y="8" width="90" height="90" rx="10" fill="#fffbeb" stroke="#d97706" stroke-width="2" stroke-dasharray="5 4"/>
    <text x="369" y="61" text-anchor="middle" font-size="28" font-weight="800" fill="#b45309">?</text>
    <text x="369" y="109" text-anchor="middle" font-size="10" fill="#b45309">? sisi</text>
  </svg>`;
  return {
    id: nextId('FGP'),
    category: 'TIU',
    topic: 'Figural — Analogi & Pola',
    difficulty: 'dasar',
    question: 'Perhatikan penambahan jumlah sisi dan pergantian warna pada seri bangun berikut. Bangun ke-4 adalah...',
    svg,
    options: opts,
    answer: opts.indexOf(correctTxt),
    explanation: `Jumlah sisi bertambah +1 (${startSides} → ${startSides + 1} → ${startSides + 2} → ${nextS}) dan warna bergantian (${nameA} → ${nameB} → ${nameA} → ${nameB}).`,
    ref: 'TIU Figural — Generator Poligon SVG',
    source: 'generator'
  };
}

export function generateTiuQuestions(count = 10) {
  const pool = [
    genDeretAritmatikaBertingkat,
    genDeretSelangSeling,
    genHitungCepat,
    genSoalCeritaPekerja,
    genSoalCeritaKecepatan,
    genPerbandinganPQ,
    genFiguralSvg,
    genFiguralPolygon
  ];
  const result = [];
  for (let i = 0; i < count; i++) {
    const fn = pool[i % pool.length];
    result.push(fn());
  }
  return shuffle(result);
}
