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

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) { [x, y] = [y, x % y]; }
  return x || 1;
}

function fmtId(n) {
  return Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toFixed(2).replace('.', ',');
}

function fmtRp(n) {
  return `Rp${Math.round(n).toLocaleString('id-ID')}`;
}

function makeNumericOptions(correct, spreads = [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 8, 10], formatter = fmtId) {
  const set = new Set([correct]);
  const pool = shuffle(spreads);
  for (const s of pool) {
    if (set.size >= 5) break;
    const cand = Number((correct + s).toFixed(4));
    if (cand !== correct && cand > 0) set.add(cand);
  }
  let extra = 1;
  while (set.size < 5) {
    set.add(correct + extra * (Math.abs(spreads[0]) || 2));
    extra++;
  }
  const options = shuffle([...set]);
  return {
    options: options.map((n) => formatter(n)),
    answer: options.indexOf(correct)
  };
}

function nextId(prefix) {
  seqCounter++;
  return `GEN-${prefix}-${Date.now().toString(36)}-${seqCounter}`;
}

// 1. Deret HOTS: pola ×a ± b
function genDeretCampuran() {
  const mult = pick([2, 3]);
  const delta = mult === 2 ? pick([-3, -2, -1, 1, 3, 5]) : pick([-4, -2, -1, 1, 2]);
  const start = randInt(3, 8);
  const terms = [start];
  for (let i = 0; i < 5; i++) {
    const next = terms[terms.length - 1] * mult + delta;
    if (next <= 0 || next > 999) return genDeretLarikTiga();
    terms.push(next);
  }
  const ans = terms.pop();
  const stepStr = delta >= 0 ? `+ ${delta}` : `− ${Math.abs(delta)}`;
  const { options, answer } = makeNumericOptions(ans, [-8, -6, -4, -2, -1, 1, 2, 4, 6, 8, 12]);
  return {
    id: nextId('DRC'),
    category: 'TIU',
    topic: 'Numerik — Deret HOTS',
    difficulty: 'hots',
    question: `Tentukan nilai suku berikutnya pada pola deret berikut:\n${terms.join(', ')}, ...`,
    options,
    answer,
    explanation: `Pola rekursif: U(n) = ${mult} × U(n−1) ${stepStr}. Cek: ${terms[0]}×${mult}${delta >= 0 ? '+' : ''}${delta} = ${terms[1]}, ..., sehingga ${terms[terms.length - 1]}×${mult}${delta >= 0 ? '+' : ''}${delta} = ${ans}.`,
    ref: 'TIU 2024 HOTS — Deret Operasi Campuran',
    source: 'generator'
  };
}

// 2. Deret HOTS: 3 larik (interleave 3 pola)
function genDeretLarikTiga() {
  const a0 = randInt(4, 14), da = randInt(3, 7);
  const b0 = randInt(40, 75), db = randInt(3, 6);
  const c0 = randInt(2, 5);
  // Sequence: a0, b0, c0, a1, b1, c1, a2, b2, c2 -> ask c2 or b2
  const terms = [
    a0, b0, c0,
    a0 + da, b0 - db, c0 * 2,
    a0 + 2 * da, b0 - 2 * db, c0 * 4,
    a0 + 3 * da
  ];
  const ans = b0 - 3 * db;
  if (ans <= 0) return genDeretTingkatDua();
  const { options, answer } = makeNumericOptions(ans, [-9, -6, -4, -3, -1, 1, 3, 4, 6, 9]);
  return {
    id: nextId('DL3'),
    category: 'TIU',
    topic: 'Numerik — Deret HOTS',
    difficulty: 'hots',
    question: `Perhatikan pola lompat tiga larik pada barisan berikut:\n${terms.join(', ')}, ...`,
    options,
    answer,
    explanation: `Pola terpisah 3 larik:\n• Larik 1 (urutan 1, 4, 7, 10): +${da} → ${a0}, ${a0 + da}, ${a0 + 2 * da}, ${a0 + 3 * da}\n• Larik 2 (urutan 2, 5, 8, 11): −${db} → ${b0}, ${b0 - db}, ${b0 - 2 * db}, ${ans}\n• Larik 3 (urutan 3, 6, 9): ×2 → ${c0}, ${c0 * 2}, ${c0 * 4}\nJadi suku ke-11 adalah ${ans}.`,
    ref: 'TIU 2024 HOTS — Deret 3 Larik',
    source: 'generator'
  };
}

// 3. Deret bertingkat 2 (beda kedua konstan / negatif)
function genDeretTingkatDua() {
  const start = randInt(10, 28);
  const d0 = randInt(2, 9);
  const dd = pick([2, 3, 4, 5]);
  const terms = [start];
  for (let i = 0; i < 6; i++) {
    terms.push(terms[terms.length - 1] + d0 + i * dd);
  }
  const ans = terms.pop();
  const { options, answer } = makeNumericOptions(ans, [-9, -6, -4, -2, -1, 1, 2, 4, 6, 9]);
  return {
    id: nextId('DT2'),
    category: 'TIU',
    topic: 'Numerik — Deret HOTS',
    difficulty: 'hots',
    question: `Tentukan bilangan yang tepat untuk melengkapi deret berikut:\n${terms.join(', ')}, ...`,
    options,
    answer,
    explanation: `Deret tingkat 2: selisih pertama ${d0}, ${d0 + dd}, ${d0 + 2 * dd}, ${d0 + 3 * dd}, ${d0 + 4 * dd}, sehingga selisih berikutnya +${d0 + 5 * dd}. Jadi ${terms[terms.length - 1]} + ${d0 + 5 * dd} = ${ans}.`,
    ref: 'TIU 2024 HOTS — Deret Tingkat Dua',
    source: 'generator'
  };
}

// 4. Aljabar & Pecahan Bersarang / Rasionalisasi
function genHitungHots() {
  const variant = pick(['pecahan', 'identitas', 'akar']);
  if (variant === 'identitas') {
    const a = randInt(125, 345);
    const b = randInt(55, a - 25);
    const k = pick([1, 2]);
    // (a^2 - b^2)/(a - b) * k or (a^2 - b^2)/(a + b)
    const askDiff = Math.random() > 0.5;
    const ans = askDiff ? (a - b) : (a + b) * k;
    const expr = askDiff
      ? `(${a}² − ${b}²) ÷ (${a} + ${b})`
      : `${k === 2 ? '2 × ' : ''}(${a}² − ${b}²) ÷ (${a} − ${b})`;
    const { options, answer } = makeNumericOptions(ans, [-30, -20, -10, -4, -2, 2, 4, 10, 20, 30]);
    return {
      id: nextId('IDN'),
      category: 'TIU',
      topic: 'Numerik — Hitung Cepat HOTS',
      difficulty: 'hots',
      question: `Nilai dari ${expr} adalah...`,
      options,
      answer,
      explanation: `Gunakan identitas selisih kuadrat a² − b² = (a − b)(a + b). ${askDiff ? `Hasil = a − b = ${a} − ${b} = ${ans}.` : `Hasil = ${k === 2 ? '2 × ' : ''}(a + b) = ${k === 2 ? '2 × ' : ''}(${a} + ${b}) = ${ans}.`}`,
      ref: 'TIU 2024 HOTS — Identitas Aljabar',
      source: 'generator'
    };
  }
  if (variant === 'akar') {
    // Classic rationalisation + evaluation: mult / (sqrt(m) - n) - sqrt(m) = n when m - n^2 = 1
    const n = randInt(3, 12);
    const m = n * n + 1;
    const mult = pick([1, 2, 3]);
    const k = randInt(2, 9);
    if (mult === 1) {
      const ans = n + k;
      const { options, answer } = makeNumericOptions(ans, [-5, -3, -2, -1, 1, 2, 3, 5, 7]);
      return {
        id: nextId('AKR'),
        category: 'TIU',
        topic: 'Numerik — Hitung Cepat HOTS',
        difficulty: 'hots',
        question: `Nilai dari  1 / (√${m} − ${n}) − √${m} + ${k}  adalah...`,
        options,
        answer,
        explanation: `Rasionalkan pecahan dengan mengalikan sekawan (√${m} + ${n})/(√${m} + ${n}):\nPenyebut = ${m} − ${n * n} = 1, sehingga 1/(√${m} − ${n}) = √${m} + ${n}.\nMaka (√${m} + ${n}) − √${m} + ${k} = ${n} + ${k} = ${ans}.`,
        ref: 'TIU 2024 HOTS — Rasionalisasi Bentuk Akar',
        source: 'generator'
      };
    }
    const diff = pick([2, 3, 4, 5]);
    const m2 = n * n + diff;
    const ans = mult * diff + k;
    const { options, answer } = makeNumericOptions(ans, [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6]);
    return {
      id: nextId('AKR'),
      category: 'TIU',
      topic: 'Numerik — Hitung Cepat HOTS',
      difficulty: 'hots',
      question: `Nilai dari  ${mult}(√${m2} − ${n})(√${m2} + ${n}) + ${k}  adalah...`,
      options,
      answer,
      explanation: `Gunakan identitas (a − b)(a + b) = a² − b²:\n(√${m2})² − ${n}² = ${m2} − ${n * n} = ${diff}.\nSehingga ${mult}(${diff}) + ${k} = ${mult * diff} + ${k} = ${ans}.`,
      ref: 'TIU 2024 HOTS — Perkalian Sekawan Akar',
      source: 'generator'
    };
  }
  // Pecahan campuran & persen bertingkat
  const p = pick([
    { lbl: '37,5%', num: 3, den: 8 },
    { lbl: '62,5%', num: 5, den: 8 },
    { lbl: '87,5%', num: 7, den: 8 },
    { lbl: '16⅔%', num: 1, den: 6 },
    { lbl: '83⅓%', num: 5, den: 6 }
  ]);
  const q = pick([
    { lbl: '2/3', num: 2, den: 3 },
    { lbl: '3/4', num: 3, den: 4 },
    { lbl: '4/5', num: 4, den: 5 },
    { lbl: '3/7', num: 3, den: 7 }
  ]);
  const base1 = p.den * randInt(12, 36);
  const base2 = q.den * randInt(10, 30);
  const part1 = (p.num * base1) / p.den;
  const part2 = (q.num * base2) / q.den;
  const ans = part1 - part2;
  if (ans <= 5) return genDeretCampuran();
  const { options, answer } = makeNumericOptions(ans, [-25, -18, -12, -8, -4, 4, 8, 12, 18, 25]);
  return {
    id: nextId('PCH'),
    category: 'TIU',
    topic: 'Numerik — Hitung Cepat HOTS',
    difficulty: 'hots',
    question: `Hitunglah hasil dari:\n${p.lbl} × ${fmtId(base1)} − ${q.lbl} × ${fmtId(base2)} = ...`,
    options,
    answer,
    explanation: `${p.lbl} = ${p.num}/${p.den}, sehingga (${p.num}/${p.den}) × ${base1} = ${part1}. Sementara ${q.lbl} × ${base2} = ${part2}. Selisih = ${part1} − ${part2} = ${ans}.`,
    ref: 'TIU 2024 HOTS — Pecahan Istimewa',
    source: 'generator'
  };
}

// 5. Pekerja-Hari Berhenti di Tengah (Multi-Step!)
function genPekerjaBerhenti() {
  for (let tries = 0; tries < 25; tries++) {
    const workers = pick([8, 10, 12, 15, 16, 18, 20, 24]);
    const totalDays = pick([20, 24, 25, 28, 30, 32, 36, 40]);
    const worked = randInt(5, Math.floor(totalDays * 0.4));
    const stopped = randInt(3, 8);
    const remainDays = totalDays - worked - stopped;
    if (remainDays < 6) continue;
    const remainWork = workers * (totalDays - worked);
    if (remainWork % remainDays !== 0) continue;
    const needed = remainWork / remainDays;
    const extra = needed - workers;
    if (extra < 2 || extra > 24) continue;
    const askTotal = Math.random() > 0.5;
    const ans = askTotal ? needed : extra;
    const { options, answer } = makeNumericOptions(ans, [-4, -3, -2, -1, 1, 2, 3, 4, 5, 6], (n) => `${n} orang`);
    return {
      id: nextId('PKH'),
      category: 'TIU',
      topic: 'Numerik — Soal Cerita HOTS',
      difficulty: 'hots',
      question: `Suatu proyek migrasi sistem direncanakan selesai oleh ${workers} analis dalam waktu ${totalDays} hari. Setelah dikerjakan selama ${worked} hari, pekerjaan terpaksa dihentikan selama ${stopped} hari karena gangguan infrastruktur. Agar proyek tetap selesai tepat waktu, ${askTotal ? 'berapa TOTAL analis yang harus bekerja pada sisa hari tersebut?' : 'berapa TAMBAHAN analis yang dibutuhkan pada sisa hari tersebut?'}`,
      options,
      answer,
      explanation: `Total beban = ${workers} × ${totalDays} = ${workers * totalDays} orang-hari.\nSudah dikerjakan = ${workers} × ${worked} = ${workers * worked} orang-hari.\nSisa beban = ${remainWork} orang-hari.\nSisa waktu efektif = ${totalDays} − ${worked} − ${stopped} = ${remainDays} hari.\nAnalis dibutuhkan = ${remainWork} / ${remainDays} = ${needed} orang${askTotal ? '.' : ` → tambahan = ${needed} − ${workers} = ${extra} orang.`}`,
      ref: 'TIU 2024 HOTS — Perbandingan Berbalik Nilai (Berhenti Tengah)',
      source: 'generator'
    };
  }
  return genDeretCampuran();
}

// 6. Kecepatan Berpapasan Beda Jam / Rata-rata Harmonik PP
function genKecepatanHots() {
  if (Math.random() > 0.45) {
    // Berpapasan berbeda jam berangkat
    const v1 = pick([40, 45, 50, 60, 65]);
    const v2 = pick([50, 55, 60, 70, 75, 80]);
    const gapHrs = pick([0.5, 1]);
    const tMeet = pick([1.5, 2, 2.5, 3]);
    const startH = pick([7, 8]);
    const dist = v1 * gapHrs + (v1 + v2) * tMeet;
    if (!Number.isInteger(dist)) return genPekerjaBerhenti();
    const totalMin = Math.round((startH + gapHrs + tMeet) * 60);
    const fmtTime = (mins) => `Pukul ${String(Math.floor(mins / 60)).padStart(2, '0')}.${String(mins % 60).padStart(2, '0')}`;
    const optsRaw = shuffle([totalMin, totalMin - 30, totalMin - 15, totalMin + 15, totalMin + 30]);
    return {
      id: nextId('BRP'),
      category: 'TIU',
      topic: 'Numerik — Soal Cerita HOTS',
      difficulty: 'hots',
      question: `Kota A dan Kota B berjarak ${dist} km. Andi berangkat dari A menuju B pukul ${String(startH).padStart(2, '0')}.00 dengan kecepatan ${v1} km/jam. ${gapHrs === 0.5 ? '30 menit' : '1 jam'} kemudian, Budi berangkat dari B menuju A melalui jalur yang sama dengan kecepatan ${v2} km/jam. Pada pukul berapakah mereka berpapasan?`,
      options: optsRaw.map(fmtTime),
      answer: optsRaw.indexOf(totalMin),
      explanation: `Jarak yang sudah ditempuh Andi sebelum Budi berangkat = ${v1} × ${gapHrs} = ${v1 * gapHrs} km.\nSisa jarak saat keduanya sama-sama bergerak = ${dist} − ${v1 * gapHrs} = ${dist - v1 * gapHrs} km.\nWaktu berpapasan sejak Budi berangkat = ${dist - v1 * gapHrs} / (${v1} + ${v2}) = ${tMeet} jam.\nJadi bertemu pada ${fmtTime(totalMin)}.`,
      ref: 'TIU 2024 HOTS — Kecepatan Berpapasan Beda Jam',
      source: 'generator'
    };
  }
  // Rata-rata kecepatan pulang-pergi (harmonik!)
  const pairs = [[40, 60, 48], [30, 60, 40], [30, 70, 42], [20, 80, 32], [60, 90, 72], [50, 75, 60], [24, 40, 30]];
  const [v1, v2, harm] = pick(pairs);
  const arith = (v1 + v2) / 2;
  const distSet = new Set([harm, arith, harm - 4, harm + 4, harm - 2, harm + 6]);
  const optsNum = shuffle([...distSet].slice(0, 5));
  return {
    id: nextId('HRM'),
    category: 'TIU',
    topic: 'Numerik — Soal Cerita HOTS',
    difficulty: 'hots',
    question: `Sebuah mobil menempuh perjalanan pulang-pergi dari kantor pusat ke kantor wilayah dengan jarak yang sama. Saat berangkat kecepatannya ${v1} km/jam dan saat pulang ${v2} km/jam. Berapakah kecepatan rata-rata seluruh perjalanan tersebut?`,
    options: optsNum.map((n) => `${fmtId(n)} km/jam`),
    answer: optsNum.indexOf(harm),
    explanation: `Jebakan klasik: kecepatan rata-rata pulang-pergi BUKAN rata-rata aritmatika (${arith} km/jam), melainkan rata-rata harmonik = 2·v₁·v₂ / (v₁ + v₂) = 2×${v1}×${v2} / (${v1}+${v2}) = ${harm} km/jam.`,
    ref: 'TIU 2024 HOTS — Kecepatan Rata-rata Harmonik',
    source: 'generator'
  };
}

// 7. Diskon Bertingkat + Untung/Rugi
function genDiskonUntung() {
  const base = pick([200000, 250000, 400000, 500000, 600000, 800000, 1000000]);
  const d1 = pick([10, 20, 25, 30]);
  const d2 = pick([10, 20]);
  const finalPrice = Math.round(base * (1 - d1 / 100) * (1 - d2 / 100));
  const wrongSum = Math.round(base * (1 - (d1 + d2) / 100));
  const effectivePct = Math.round((1 - (1 - d1 / 100) * (1 - d2 / 100)) * 100);
  const distractors = [
    wrongSum,
    Math.round(finalPrice + base * 0.05),
    Math.round(finalPrice - base * 0.05),
    Math.round(base * (1 - d1 / 100)),
    Math.round(base * (1 - d2 / 100))
  ];
  const uniq = [finalPrice];
  for (const d of shuffle(distractors)) {
    if (uniq.length >= 5) break;
    if (d > 0 && !uniq.includes(d)) uniq.push(d);
  }
  let step = 1;
  while (uniq.length < 5) {
    const c = finalPrice + step * 15000;
    if (!uniq.includes(c)) uniq.push(c);
    step++;
  }
  const opts = shuffle(uniq);
  return {
    id: nextId('DSK'),
    category: 'TIU',
    topic: 'Numerik — Aritmatika Sosial HOTS',
    difficulty: 'hots',
    question: `Sebuah perangkat komputer dibanderol dengan harga label ${fmtRp(base)}. Selama pameran, vendor memberikan diskon bertingkat sebesar ${d1}% + ${d2}%. Berapakah harga bersih yang harus dibayarkan?`,
    options: opts.map(fmtRp),
    answer: opts.indexOf(finalPrice),
    explanation: `Jebakan: diskon ${d1}% + ${d2}% ≠ ${d1 + d2}% (${fmtRp(wrongSum)})!\nTahap 1: ${fmtRp(base)} × (1 − ${d1 / 100}) = ${fmtRp(base * (1 - d1 / 100))}.\nTahap 2: dikali (1 − ${d2 / 100}) = ${fmtRp(finalPrice)} (setara diskon tunggal ${effectivePct}%).`,
    ref: 'TIU 2024 HOTS — Diskon Bertingkat',
    source: 'generator'
  };
}

// 8. Perbandingan Kuantitatif P vs Q — SEMUA 4 kemungkinan seimbang!
function genPerbandinganHots() {
  const mode = pick(['kuadrat_neg', 'rasionalisasi', 'pangkat_besar', 'diskon_vs_pct', 'pecahan_x']);
  const optsStd = [
    'P > Q',
    'Q > P',
    'P = Q',
    'P = 2Q',
    'Informasi tidak cukup untuk menentukan hubungan'
  ];

  if (mode === 'kuadrat_neg') {
    const k = pick([3, 4, 5, 6, 7]);
    const askCannot = Math.random() > 0.35;
    if (askCannot) {
      const c = pick([-2, -1, 0]);
      const yVal = k + c;
      const posCmp = c === 0 ? 'P = Q' : 'P > Q';
      return {
        id: nextId('PQK'),
        category: 'TIU',
        topic: 'Numerik — Perbandingan Kuantitatif',
        difficulty: 'hots',
        question: `Diketahui x² = ${k * k} dan y = ${yVal}.\n• P = x\n• Q = y\nManakah hubungan yang benar antara P dan Q?`,
        options: optsStd,
        answer: 4,
        explanation: `Jebakan klasik CPNS 2024! Dari x² = ${k * k}, maka x memiliki DUA nilai: x = +${k} atau x = −${k}. Dengan y = ${yVal}: saat x = +${k} diperoleh ${posCmp}, tetapi saat x = −${k} diperoleh P < Q. Karena dua kasus memberi hubungan berbeda, informasi tidak cukup untuk menentukan hubungan.`,
        ref: 'TIU 2024 HOTS — Jebakan Persamaan Kuadrat',
        source: 'generator'
      };
    }
    return {
      id: nextId('PQP'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif',
      difficulty: 'hots',
      question: `Diketahui x < 0 dan x² = ${k * k}.\n• P = x + ${k + 2}\n• Q = 1\nManakah hubungan yang benar?`,
      options: optsStd,
      answer: 0,
      explanation: `Karena x < 0 dan x² = ${k * k}, maka x = −${k}. Substitusi ke P = −${k} + ${k + 2} = 2. Karena 2 > 1, maka P > Q.`,
      ref: 'TIU 2024 HOTS — Perbandingan Kuantitatif Bersyarat',
      source: 'generator'
    };
  }

  if (mode === 'rasionalisasi') {
    const a = pick([5, 10, 17, 26]);
    const b = Math.round(Math.sqrt(a - 1));
    const flip = Math.random() > 0.5;
    return {
      id: nextId('PQR'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif',
      difficulty: 'hots',
      question: `Tentukan hubungan antara kuantitas P dan Q:\n• P = 1 / (√${a} − ${b})\n• Q = √${a} + ${b}${flip ? ' + 1' : ''}`,
      options: optsStd,
      answer: flip ? 1 : 2,
      explanation: `Rasionalkan P dengan mengali (√${a} + ${b})/(√${a} + ${b}): penyebut menjadi (${a} − ${b * b}) = 1, sehingga P = √${a} + ${b}. ${flip ? 'Karena Q = √' + a + ' + ' + (b + 1) + ', maka Q > P.' : 'Nilainya persis sama dengan Q, maka P = Q.'}`,
      ref: 'TIU 2024 HOTS — Rasionalisasi Penyebut',
      source: 'generator'
    };
  }

  if (mode === 'pangkat_besar') {
    // Compare 2^(10k) vs 3^(6k) -> 2^5=32 vs 3^3=27 -> P > Q, or 2^(3k) vs 3^(2k) -> 8 vs 9 -> Q > P
    const k = pick([4, 5, 6, 7]);
    const pBigger = Math.random() > 0.5;
    if (pBigger) {
      return {
        id: nextId('PQE'),
        category: 'TIU',
        topic: 'Numerik — Perbandingan Kuantitatif',
        difficulty: 'hots',
        question: `Bandingkan kedua bilangan eksponen berikut:\n• P = 2^(${5 * k})\n• Q = 3^(${3 * k})`,
        options: optsStd,
        answer: 0,
        explanation: `Sederhanakan dengan FPB pangkat (${k}): P = (2⁵)^${k} = 32^${k}, sedangkan Q = (3³)^${k} = 27^${k}. Karena 32 > 27, maka P > Q.`,
        ref: 'TIU 2024 HOTS — FPB Eksponen Besar',
        source: 'generator'
      };
    }
    return {
      id: nextId('PQE'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif',
      difficulty: 'hots',
      question: `Bandingkan kedua bilangan eksponen berikut:\n• P = 2^(${3 * k})\n• Q = 3^(${2 * k})`,
      options: optsStd,
      answer: 1,
      explanation: `Sederhanakan dengan FPB pangkat (${k}): P = (2³)^${k} = 8^${k}, sedangkan Q = (3²)^${k} = 9^${k}. Karena 9 > 8, maka Q > P.`,
      ref: 'TIU 2024 HOTS — FPB Eksponen Besar',
      source: 'generator'
    };
  }

  if (mode === 'diskon_vs_pct') {
    const useDiskon = Math.random() > 0.5;
    if (useDiskon) {
      const d1 = pick([10, 20, 25, 30]);
      const d2 = pick([10, 20]);
      const base = 100;
      const pVal = base * (1 - d1 / 100) * (1 - d2 / 100);
      const qVal = base * (1 - (d1 + d2) / 100);
      return {
        id: nextId('PQD'),
        category: 'TIU',
        topic: 'Numerik — Perbandingan Kuantitatif',
        difficulty: 'hots',
        question: `Dua toko menjual barang identik dengan harga label awal yang sama.\n• P = Harga akhir setelah diskon bertingkat ${d1}% + ${d2}%\n• Q = Harga akhir setelah diskon tunggal ${d1 + d2}%\nManakah hubungan yang benar antara P dan Q?`,
        options: optsStd,
        answer: 0,
        explanation: `Misalkan harga awal 100:\n• P = 100 × ${(1 - d1 / 100).toFixed(2)} × ${(1 - d2 / 100).toFixed(2)} = ${pVal.toFixed(1)}\n• Q = 100 × ${(1 - (d1 + d2) / 100).toFixed(2)} = ${qVal.toFixed(1)}\nDiskon bertingkat selalu memberi potongan lebih kecil daripada penjumlahan persennya (selisih ${(d1 * d2) / 100}%), sehingga P > Q.`,
        ref: 'TIU 2024 HOTS — Diskon Bertingkat vs Tunggal',
        source: 'generator'
      };
    }
    const x = pick([10, 20, 25, 30]);
    const pVal = 100 * (1 + x / 100) * (1 - x / 100);
    return {
      id: nextId('PQD'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif',
      difficulty: 'hots',
      question: `Harga sebuah barang awalnya bernilai Q (Q > 0).\n• P = Harga akhir setelah naik ${x}%, lalu turun ${x}%\n• Q = Harga awal sebelum perubahan\nManakah hubungan yang benar antara P dan Q?`,
      options: optsStd,
      answer: 1,
      explanation: `Ambil harga awal Q = 100:\n• P = 100 × ${(1 + x / 100).toFixed(2)} × ${(1 - x / 100).toFixed(2)} = ${pVal.toFixed(2)}\nKarena selalu turun sebesar (x²/100)% = ${(x * x) / 100}%, maka P < Q sehingga Q > P.`,
      ref: 'TIU 2024 HOTS — Persentase Naik-Turun Simetris',
      source: 'generator'
    };
  }

  // pecahan_x
  const isNeg = Math.random() > 0.5;
  return {
    id: nextId('PQF'),
    category: 'TIU',
    topic: 'Numerik — Perbandingan Kuantitatif',
    difficulty: 'hots',
    question: isNeg
      ? `Diketahui −1 < x < 0.\n• P = x²\n• Q = x³\nHubungan yang benar antara P dan Q adalah...`
      : `Diketahui x > 1.\n• P = 1 / x\n• Q = 1 / x²\nHubungan yang benar antara P dan Q adalah...`,
    options: optsStd,
    answer: 0,
    explanation: isNeg
      ? `Untuk x negatif (mis. x = −1/2): P = x² = +1/4 (positif) dan Q = x³ = −1/8 (negatif). Jadi P > Q.`
      : `Untuk x > 1 (mis. x = 2): P = 1/2 = 0,5 dan Q = 1/4 = 0,25. Karena penyebut x² > x, maka P > Q.`,
    ref: 'TIU 2024 HOTS — Pertidaksamaan Pecahan',
    source: 'generator'
  };
}

// 9. Analisis Tabel Data (SVG tajam!)
function genTabelDataSvg() {
  const units = ['KPP Alpha', 'KPP Beta', 'KPP Gamma', 'KPP Delta'];
  const pcts = shuffle([76, 82, 88, 92, 96, 102, 108, 114]).slice(0, 4);
  const rows = units.map((name, idx) => {
    const target = pick([200, 250, 300, 400, 500]);
    const pct = pcts[idx];
    const real = Math.round((target * pct) / 100);
    return { name, target, real, pct };
  });
  const best = [...rows].sort((a, b) => b.pct - a.pct)[0];
  const worst = [...rows].sort((a, b) => a.pct - b.pct)[0];
  const askBest = Math.random() > 0.45;
  const targetRow = askBest ? best : worst;

  const svgRows = rows.map((r, i) => `
    <rect x="10" y="${46 + i * 32}" width="400" height="32" fill="${i % 2 ? '#f8fafc' : '#ffffff'}" stroke="#e2e8f0" stroke-width="1"/>
    <text x="22" y="${66 + i * 32}" font-size="12" font-weight="600" fill="#0f2942">${r.name}</text>
    <text x="200" y="${66 + i * 32}" text-anchor="end" font-size="12" fill="#334155">${r.target} M</text>
    <text x="310" y="${66 + i * 32}" text-anchor="end" font-size="12" font-weight="700" fill="#19446e">${r.real} M</text>
    <text x="396" y="${66 + i * 32}" text-anchor="end" font-size="12" fill="#64748b">?</text>
  `).join('');

  const svg = `<svg viewBox="0 0 420 184" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="10" width="400" height="36" rx="4" fill="#0f2942"/>
    <text x="22" y="33" font-size="12" font-weight="700" fill="#f8fafc">Unit KPP</text>
    <text x="200" y="33" text-anchor="end" font-size="12" font-weight="700" fill="#f8fafc">Target (Rp)</text>
    <text x="310" y="33" text-anchor="end" font-size="12" font-weight="700" fill="#f8fafc">Realisasi (Rp)</text>
    <text x="396" y="33" text-anchor="end" font-size="12" font-weight="700" fill="#fde047">Capaian</text>
    ${svgRows}
  </svg>`;

  const opts = shuffle([...units, 'Semua capaian sama']);
  return {
    id: nextId('TBL'),
    category: 'TIU',
    topic: 'Numerik — Analisis Tabel Data',
    difficulty: 'hots',
    question: `Perhatikan tabel realisasi penerimaan pajak (dalam miliar rupiah) berikut. Unit KPP manakah yang mencatat persentase capaian (Realisasi ÷ Target) ${askBest ? 'TERTINGGI' : 'TERENDAH'}?`,
    svg,
    options: opts,
    answer: opts.indexOf(targetRow.name),
    explanation: rows.map((r) => `• ${r.name}: ${r.real}/${r.target} = ${((r.real / r.target) * 100).toFixed(1)}%`).join('\n') + `\nJadi capaian ${askBest ? 'tertinggi' : 'terendah'} adalah ${targetRow.name}.`,
    ref: 'TIU 2024 HOTS — Analisis Tabel Data',
    source: 'generator'
  };
}

// 10. Figural Matriks 3×3 (9 Kotak!) SVG — Ciri khas FR CPNS 2024!
function genFiguralMatrix3x3() {
  const startRot = pick([0, 45, 90]);
  const rowStep = pick([45, 90]);
  const dec = Math.random() > 0.5;

  function cell(r, c, hidden = false) {
    const x = 14 + c * 94;
    const y = 12 + r * 86;
    if (hidden) {
      return `<rect x="${x}" y="${y}" width="84" height="76" rx="8" fill="#fffbeb" stroke="#d97706" stroke-width="2" stroke-dasharray="5 4"/>
              <text x="${x + 42}" y="${y + 47}" text-anchor="middle" font-size="26" font-weight="800" fill="#b45309">?</text>`;
    }
    const rot = (startRot + r * 90 + c * rowStep) % 360;
    const dots = dec ? (5 - r - c) : (1 + r + c);
    const fills = ['#0f2942', '#c9972c', 'none'];
    const fill = fills[c];
    const dotSvg = Array.from({ length: dots }, (_, i) =>
      `<circle cx="${x + 12 + i * 9}" cy="${y + 13}" r="3" fill="#dc2626"/>`
    ).join('');
    return `
      <rect x="${x}" y="${y}" width="84" height="76" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.8"/>
      ${dotSvg}
      <g transform="translate(${x + 42}, ${y + 47}) rotate(${rot})">
        <polygon points="0,-19 -13,12 13,12" fill="${fill}" stroke="${fill === 'none' ? '#19446e' : fill}" stroke-width="2.6"/>
      </g>
    `;
  }

  let body = '';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      body += cell(r, c, r === 2 && c === 2);
    }
  }
  const ansRot = (startRot + 2 * 90 + 2 * rowStep) % 360;
  const ansDots = dec ? 1 : 5;
  const wrongDots = dec ? 2 : 4;
  const dirLabel = (deg) => ({ 0: 'Atas', 45: 'Kanan-Atas', 90: 'Kanan', 135: 'Kanan-Bawah', 180: 'Bawah', 225: 'Kiri-Bawah', 270: 'Kiri', 315: 'Kiri-Atas' }[deg] || `${deg}°`);

  const correctTxt = `Segitiga kosong (garis tepi), arah ${dirLabel(ansRot)} (${ansRot}°), ${ansDots} titik merah`;
  const wrongs = [
    `Segitiga terisi biru, arah ${dirLabel(ansRot)} (${ansRot}°), ${ansDots} titik merah`,
    `Segitiga terisi emas, arah ${dirLabel((ansRot + 90) % 360)} (${(ansRot + 90) % 360}°), ${ansDots} titik merah`,
    `Segitiga kosong (garis tepi), arah ${dirLabel((ansRot + 90) % 360)} (${(ansRot + 90) % 360}°), ${ansDots} titik merah`,
    `Segitiga kosong (garis tepi), arah ${dirLabel(ansRot)} (${ansRot}°), ${wrongDots} titik merah`
  ];
  const opts = shuffle([correctTxt, ...wrongs]);
  const svg = `<svg viewBox="0 0 300 272" xmlns="http://www.w3.org/2000/svg" style="max-width:300px;">${body}</svg>`;
  return {
    id: nextId('M33'),
    category: 'TIU',
    topic: 'Figural — Matriks 9 Kotak (3×3)',
    difficulty: 'hots',
    question: 'Amati matriks 3×3 berikut secara horizontal (baris) dan vertikal (kolom). Kombinasi yang TEPAT untuk mengisi kotak pojok kanan bawah (?) adalah...',
    svg,
    options: opts,
    answer: opts.indexOf(correctTxt),
    explanation: `Cek 3 atribut serentak:\n1) Jenis isi mengikuti kolom: Kolom 1 = biru solid, Kolom 2 = emas solid, Kolom 3 = kosong/garis tepi.\n2) Rotasi segitiga: +${rowStep}° tiap kolom ke kanan & +90° tiap baris ke bawah → (${startRot}° + 180° + ${2 * rowStep}°) mod 360° = ${ansRot}° (${dirLabel(ansRot)}).\n3) Titik merah ${dec ? 'berkurang −1' : 'bertambah +1'} ke kanan & ${dec ? '−1' : '+1'} ke bawah → ${ansDots} titik.`,
    ref: 'TIU 2024 HOTS — Figural Matriks 9 Kotak',
    source: 'generator'
  };
}

// 11. Perbandingan Kuantitatif 3 Variabel (P, Q, R) — Kisi-kisi Baru CPNS 2026!
function genPerbandingan3Variabel() {
  const mode = pick(['urut_akar', 'urut_eksponen', 'urut_pecahan', 'urut_persen']);
  if (mode === 'urut_akar') {
    const a = pick([2, 3, 5, 6, 7]);
    const k = pick([2, 3]);
    // P = k*sqrt(a), Q = a + 1, R = sqrt(k^2 * a + 3)
    const pVal = k * Math.sqrt(a);
    const qVal = a + 1;
    const rVal = Math.sqrt(k * k * a + 3);
    const items = [
      { lbl: 'P', val: pVal },
      { lbl: 'Q', val: qVal },
      { lbl: 'R', val: rVal }
    ];
    if (Math.abs(pVal - qVal) < 0.01 || Math.abs(qVal - rVal) < 0.01 || Math.abs(pVal - rVal) < 0.01) {
      return genPerbandinganHots();
    }
    const sorted = [...items].sort((x, y) => x.val - y.val);
    const correctTxt = `${sorted[0].lbl} < ${sorted[1].lbl} < ${sorted[2].lbl}`;
    const allPerms = [
      'P < Q < R', 'P < R < Q', 'Q < P < R', 'Q < R < P', 'R < P < Q', 'R < Q < P'
    ].filter((s) => s !== correctTxt);
    const opts = shuffle([correctTxt, ...shuffle(allPerms).slice(0, 4)]);
    return {
      id: nextId('P3A'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif (3 Variabel)',
      difficulty: 'hots',
      question: `Bandingkan ketiga kuantitas berikut tanpa kalkulator:\n• P = ${k}√${a}\n• Q = ${a + 1}\n• R = √(${k * k * a + 3})\nUrutan dari yang TERKECIL ke TERBESAR adalah...`,
      options: opts,
      answer: opts.indexOf(correctTxt),
      explanation: `Kuadratkan ketiganya (semua positif):\n• P² = ${k * k} × ${a} = ${k * k * a}\n• Q² = ${a + 1}² = ${(a + 1) * (a + 1)}\n• R² = ${k * k * a + 3}\nUrutan dari terkecil: ${correctTxt}.`,
      ref: 'TIU 2026 (KepmenPANRB 674/2026) — Perbandingan 3 Variabel',
      source: 'generator'
    };
  }
  if (mode === 'urut_eksponen') {
    const k = pick([4, 5, 6]);
    const pBase = 16; // 2^(4k)
    const qBase = 27; // 3^(3k)
    const rBase = 25; // 5^(2k)
    const optsAll = ['P < Q < R', 'P < R < Q', 'Q < P < R', 'R < P < Q', 'Q < R < P'];
    const correctTxt = 'P < R < Q';
    const opts = shuffle(optsAll);
    return {
      id: nextId('P3E'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif (3 Variabel)',
      difficulty: 'hots',
      question: `Diketahui tiga bilangan eksponen besar:\n• P = 2^(${4 * k})\n• Q = 3^(${3 * k})\n• R = 5^(${2 * k})\nUrutan yang benar dari yang TERKECIL ke TERBESAR adalah...`,
      options: opts,
      answer: opts.indexOf(correctTxt),
      explanation: `Sederhanakan dengan FPB pangkat (${k}):\n• P = (2⁴)^${k} = ${pBase}^${k}\n• Q = (3³)^${k} = ${qBase}^${k}\n• R = (5²)^${k} = ${rBase}^${k}\nKarena ${pBase} < ${rBase} < ${qBase}, maka ${correctTxt}.`,
      ref: 'TIU 2026 (KepmenPANRB 674/2026) — Perbandingan 3 Variabel',
      source: 'generator'
    };
  }
  if (mode === 'urut_pecahan') {
    const neg = Math.random() > 0.45;
    const correctTxt = neg ? 'R < P < Q' : 'R < Q < P';
    const opts = shuffle(['P < Q < R', 'P < R < Q', 'Q < P < R', 'R < P < Q', 'R < Q < P']);
    return {
      id: nextId('P3F'),
      category: 'TIU',
      topic: 'Numerik — Perbandingan Kuantitatif (3 Variabel)',
      difficulty: 'hots',
      question: neg
        ? `Diketahui −1 < x < 0. Tentukan urutan terkecil ke terbesar dari:\n• P = x\n• Q = x²\n• R = 1/x`
        : `Diketahui 0 < x < 1. Tentukan urutan terkecil ke terbesar dari:\n• P = 1/x\n• Q = √x\n• R = x²`,
      options: opts,
      answer: opts.indexOf(correctTxt),
      explanation: neg
        ? `Uji nilai x = −1/2:\n• P = −0,5\n• Q = (−1/2)² = +0,25\n• R = 1/(−1/2) = −2\nMaka urutan terkecil ke terbesar: R (−2) < P (−0,5) < Q (+0,25).`
        : `Uji nilai x = 1/4 = 0,25:\n• P = 1/0,25 = 4\n• Q = √0,25 = 0,5\n• R = (0,25)² = 0,0625\nMaka urutan terkecil ke terbesar: R < Q < P.`,
      ref: 'TIU 2026 (KepmenPANRB 674/2026) — Perbandingan 3 Variabel',
      source: 'generator'
    };
  }
  // urut_persen
  const x = pick([10, 20, 25, 30]);
  const pVal = 100 * (1 + x / 100) * (1 - x / 100);
  const qVal = 100 * (1 - x / 100) * (1 + x / 100);
  const rVal = 100;
  const correctTxt = 'P = Q < R';
  const opts = shuffle(['P = Q < R', 'P < Q < R', 'Q < P < R', 'R < P = Q', 'P = Q = R']);
  return {
    id: nextId('P3P'),
    category: 'TIU',
    topic: 'Numerik — Perbandingan Kuantitatif (3 Variabel)',
    difficulty: 'hots',
    question: `Harga awal tiga barang sama yaitu R:\n• P adalah harga akhir setelah naik ${x}%, lalu turun ${x}%.\n• Q adalah harga akhir setelah turun ${x}%, lalu naik ${x}%.\n• R adalah harga awal tanpa perubahan.\nHubungan yang benar antara P, Q, dan R adalah...`,
    options: opts,
    answer: opts.indexOf(correctTxt),
    explanation: `Ambil R = 100:\n• P = 100 × ${(1 + x / 100).toFixed(2)} × ${(1 - x / 100).toFixed(2)} = ${pVal.toFixed(2)}\n• Q = 100 × ${(1 - x / 100).toFixed(2)} × ${(1 + x / 100).toFixed(2)} = ${qVal.toFixed(2)}\n• R = ${rVal}\nKarena sifat perkalian komutatif dan keduanya turun (${(x * x) / 100}%), maka ${correctTxt}.`,
    ref: 'TIU 2026 (KepmenPANRB 674/2026) — Perbandingan 3 Variabel',
    source: 'generator'
  };
}

// 12. Deret Tabel Angka SVG (3×3) — Kisi-kisi Baru CPNS 2026!
function genDeretTabelSvg() {
  const op = pick(['mul_add', 'mul_sub', 'sq_diff']);
  const aVals = shuffle([3, 4, 5, 6, 7, 8, 9]).slice(0, 3);
  const bVals = shuffle([2, 3, 4, 5, 6, 7, 8]).slice(0, 3);
  const rows = [];
  let desc = '';
  for (let i = 0; i < 3; i++) {
    const a = aVals[i];
    const b = bVals[i];
    let c = 0;
    if (op === 'mul_add') {
      const k = 3;
      c = a * b + k;
      desc = 'Kolom 3 = (Kolom 1 × Kolom 2) + 3';
    } else if (op === 'mul_sub') {
      const d = 2 * a;
      c = a * b + d;
      desc = 'Kolom 3 = Kolom 1 × (Kolom 2 + 2)';
    } else {
      c = a * a - b;
      desc = 'Kolom 3 = (Kolom 1)² − Kolom 2';
    }
    rows.push([a, b, c]);
  }
  const ans = rows[2][2];
  const { options, answer } = makeNumericOptions(ans, [-9, -6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 9]);

  const cellsSvg = rows.map((row, r) => row.map((val, col) => {
    const x = 20 + col * 100;
    const y = 44 + r * 44;
    const isMissing = r === 2 && col === 2;
    return `<rect x="${x}" y="${y}" width="92" height="38" rx="6" fill="${isMissing ? '#fffbeb' : (r % 2 ? '#f8fafc' : '#ffffff')}" stroke="${isMissing ? '#d97706' : '#cbd5e1'}" stroke-width="${isMissing ? 2 : 1.3}" ${isMissing ? 'stroke-dasharray="5 3"' : ''}/>
      <text x="${x + 46}" y="${y + 24}" text-anchor="middle" font-size="${isMissing ? 18 : 15}" font-weight="800" fill="${isMissing ? '#b45309' : '#0f2942'}">${isMissing ? '?' : val}</text>`;
  }).join('')).join('');

  const svg = `<svg viewBox="0 0 332 184" xmlns="http://www.w3.org/2000/svg" style="max-width:340px;">
    <rect x="20" y="10" width="92" height="28" rx="4" fill="#0f2942"/><text x="66" y="29" text-anchor="middle" font-size="11" font-weight="700" fill="#f8fafc">Kolom 1</text>
    <rect x="120" y="10" width="92" height="28" rx="4" fill="#0f2942"/><text x="166" y="29" text-anchor="middle" font-size="11" font-weight="700" fill="#f8fafc">Kolom 2</text>
    <rect x="220" y="10" width="92" height="28" rx="4" fill="#19446e"/><text x="266" y="29" text-anchor="middle" font-size="11" font-weight="700" fill="#fde047">Kolom 3</text>
    ${cellsSvg}
  </svg>`;

  return {
    id: nextId('DTB'),
    category: 'TIU',
    topic: 'Numerik — Deret Tabel SVG',
    difficulty: 'hots',
    question: 'Amati pola operasi antar kolom pada tabel angka berikut. Bilangan yang tepat untuk menggantikan tanda (?) pada baris ke-3 adalah...',
    svg,
    options,
    answer,
    explanation: `Pola setiap baris: ${desc}.\n• Baris 1: ${rows[0][0]}, ${rows[0][1]} → ${rows[0][2]}\n• Baris 2: ${rows[1][0]}, ${rows[1][1]} → ${rows[1][2]}\n• Baris 3: ${rows[2][0]}, ${rows[2][1]} → ${ans}.`,
    ref: 'TIU 2026 (KepmenPANRB 674/2026) — Deret Tabel',
    source: 'generator'
  };
}

export function generateTiuQuestions(count = 10) {
  const pool = [
    genDeretCampuran,
    genDeretLarikTiga,
    genDeretTingkatDua,
    genDeretTabelSvg,
    genHitungHots,
    genPekerjaBerhenti,
    genKecepatanHots,
    genDiskonUntung,
    genPerbandinganHots,
    genPerbandingan3Variabel,
    genTabelDataSvg,
    genFiguralMatrix3x3
  ];
  const result = [];
  for (let i = 0; i < count; i++) {
    result.push(pool[i % pool.length]());
  }
  return shuffle(result);
}
