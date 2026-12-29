import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const paDir = path.join(rootDir, 'data', 'pejuang_asn');
const mainDir = path.join(rootDir, 'data', 'questions');

const MAX_BYTES = 2.5 * 1024 * 1024;
const PUA_RE = /[\uE000-\uF8FF]/;
const MATH_ITALIC_RE = /[\u{1D400}-\u{1D7FF}]/u;
const HEADER_LEAK_RE = /(BY\s*:\s*Pejuang|Halaman\s+\d+(?:\s+dari\s+\d+)?)/i;
const BROKEN_MATH_RE = /([×÷]\s*adalah|dari\s+adalah|hasil\s+dari\s*\.{2,}|mendekati\s+dari\s*\.\.\.)/i;
const OPT_PREFIX_RE = /^[A-Ea-e][.)]\s+/;
const MULTI_SPACE_RE = / {2,}|\t/;
const TRIPLE_NL_RE = /\n{3,}/;
const SPACE_BEFORE_PUNCT_RE = /\s+[?!]|(?:Jawaban|Pembahasan|Penjelasan|Diketahui|Premis\s*\d|Pernyataan\s*\(\d\))\s+:/i;
const DOUBLE_PERIOD_RE = /\.\s+\.|[A-E]\.\s*\./;
const REDUPL_BREAK_RE = /\b([A-Za-z]{2,})-\s+\1\b/i;
const LEAKED_DERET_HDR_RE = /(?:Suku\s+ke-\s+Nilai|Urutan\s+ke-\s+Angka|Suku\s+ke-\s+Bilangan)/i;
const FLATTENED_TABLE_RE = /(?:Kelompok\s+Tani\s+Tani\s+\w+|Sub\s+Bagian\s+Anggaran\s+Realisasi|Jenis\s+Pesanan\s+Harga\s+per\s+Kotak|Jenis\s+Paket\s+Diskon\s+Biaya|Metode\s+Pembayaran\s+Diskon\s+Biaya)/i;
const DERET_SVG_PROSE_RE = /(?:adalah|tersebut|pada|berapakah)/i;

function isSafeSvg(svg) {
  if (typeof svg !== 'string') return false;
  const trimmed = svg.trim();
  if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>')) return false;
  if (/<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:/i.test(trimmed)) return false;
  return true;
}

function normStem(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

const mainIds = new Set();
for (const f of ['twk.json', 'tiu.json', 'tkp.json', 'skb_it.json', 'skb_kebijakan_djp.json']) {
  const arr = JSON.parse(fs.readFileSync(path.join(mainDir, f), 'utf8'));
  for (const q of arr) mainIds.add(q.id);
}

const requiredFiles = ['twk.json', 'tiu.json', 'tkp.json', 'materi.json', 'meta.json'];
let errors = 0;

for (const f of requiredFiles) {
  const p = path.join(paDir, f);
  if (!fs.existsSync(p)) {
    console.error(`❌ Missing file: ${f}`);
    errors++;
    continue;
  }
  const sz = fs.statSync(p).size;
  if (sz > MAX_BYTES) {
    console.error(`❌ File exceeds 2.5 MB limit: ${f} (${(sz / 1024 / 1024).toFixed(2)} MB)`);
    errors++;
  }
}

if (errors > 0) process.exit(1);

const meta = JSON.parse(fs.readFileSync(path.join(paDir, 'meta.json'), 'utf8'));
const materi = JSON.parse(fs.readFileSync(path.join(paDir, 'materi.json'), 'utf8'));

const seenIds = new Set();
const allByCat = {};
let total = 0;

console.log('\n📊 Validasi Bank Soal Pejuang ASN:');

for (const cat of ['TWK', 'TIU', 'TKP']) {
  const file = `${cat.toLowerCase()}.json`;
  const fullPath = path.join(paDir, file);
  const szKB = (fs.statSync(fullPath).size / 1024).toFixed(1);
  const items = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  allByCat[cat] = items;

  const seenSig = new Set();
  const keyDist = [0, 0, 0, 0, 0];
  const topicCounts = {};
  let svgCount = 0;
  let fixedCount = 0;

  for (const [idx, q] of items.entries()) {
    total++;
    const label = `${file}[${idx}] (${q.id || 'NO-ID'})`;

    if (!q.id || !q.id.startsWith(`PA-${cat}-`) || seenIds.has(q.id) || mainIds.has(q.id)) {
      console.error(`❌ Bad/duplicate/colliding ID: ${label}`);
      errors++;
    }
    seenIds.add(q.id);

    if (q.category !== cat) {
      console.error(`❌ Wrong category: ${label} -> ${q.category}`);
      errors++;
    }

    const stem = String(q.question || '').trim();
    if (stem.length < 15) {
      console.error(`❌ Stem too short: ${label}`);
      errors++;
    }
    if (PUA_RE.test(stem) || HEADER_LEAK_RE.test(stem) || BROKEN_MATH_RE.test(stem)) {
      console.error(`❌ Dirty/broken stem: ${label} -> ${stem.slice(0, 80)}`);
      errors++;
    }
    if (MULTI_SPACE_RE.test(stem) || TRIPLE_NL_RE.test(stem) || MATH_ITALIC_RE.test(stem) || SPACE_BEFORE_PUNCT_RE.test(stem) || DOUBLE_PERIOD_RE.test(stem) || REDUPL_BREAK_RE.test(stem)) {
      console.error(`❌ Readability issue in stem: ${label} -> ${JSON.stringify(stem.slice(0, 120))}`);
      errors++;
    }
    if (q.topic === 'Deret Angka (Bentuk Tabel)' && LEAKED_DERET_HDR_RE.test(stem)) {
      console.error(`❌ Leaked Deret header in stem: ${label} -> ${stem}`);
      errors++;
    }
    if (FLATTENED_TABLE_RE.test(stem)) {
      console.error(`❌ Flattened table in stem: ${label} -> ${stem.slice(0, 120)}`);
      errors++;
    }

    let sig = normStem(stem);
    if (q.svg !== undefined) {
      if (!isSafeSvg(q.svg)) {
        console.error(`❌ Unsafe/malformed SVG: ${label}`);
        errors++;
      } else {
        if (q.topic === 'Deret Angka (Bentuk Tabel)' && DERET_SVG_PROSE_RE.test(q.svg)) {
          console.error(`❌ Prose leaked into Deret SVG: ${label}`);
          errors++;
        }
        svgCount++;
        sig += '|' + crypto.createHash('sha1').update(q.svg).digest('hex').slice(0, 12);
      }
    }
    if (seenSig.has(sig)) {
      console.error(`❌ Duplicate question signature: ${label}`);
      errors++;
    }
    seenSig.add(sig);

    if (!Array.isArray(q.options) || q.options.length !== 5 || q.options.some((o) => !String(o).trim())) {
      console.error(`❌ Options must be 5 non-empty strings: ${label}`);
      errors++;
    } else {
      for (const o of q.options) {
        if (OPT_PREFIX_RE.test(o) || PUA_RE.test(o) || MULTI_SPACE_RE.test(o) || MATH_ITALIC_RE.test(o) || DOUBLE_PERIOD_RE.test(o) || REDUPL_BREAK_RE.test(o)) {
          console.error(`❌ Dirty option formatting: ${label} -> ${JSON.stringify(o.slice(0, 80))}`);
          errors++;
        }
      }
    }

    let bestIdx = 0;
    if (cat === 'TKP') {
      const sorted = Array.isArray(q.scores) ? [...q.scores].sort((a, b) => a - b).join(',') : '';
      if (sorted !== '1,2,3,4,5') {
        console.error(`❌ Invalid TKP scores: ${label} -> ${JSON.stringify(q.scores)}`);
        errors++;
      } else {
        bestIdx = q.scores.indexOf(5);
      }
    } else {
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 4) {
        console.error(`❌ Invalid answer index: ${label} -> ${q.answer}`);
        errors++;
      } else {
        bestIdx = q.answer;
      }
    }
    keyDist[bestIdx]++;

    const exp = String(q.explanation || '').trim();
    if (exp.length < 15 || PUA_RE.test(exp)) {
      console.error(`❌ Missing/dirty explanation: ${label}`);
      errors++;
    }
    if (MULTI_SPACE_RE.test(exp) || TRIPLE_NL_RE.test(exp) || MATH_ITALIC_RE.test(exp) || SPACE_BEFORE_PUNCT_RE.test(exp) || DOUBLE_PERIOD_RE.test(exp) || REDUPL_BREAK_RE.test(exp)) {
      console.error(`❌ Readability issue in explanation: ${label} -> ${JSON.stringify(exp.slice(0, 140))}`);
      errors++;
    }

    if (q.fixedOptions) fixedCount++;
    topicCounts[q.topic] = (topicCounts[q.topic] || 0) + 1;
  }

  console.log(`\n  • ${file}: ${items.length} soal (${szKB} KB) | SVG: ${svgCount} | fixedOptions: ${fixedCount}`);
  console.log(`    Distribusi kunci A-E: ${keyDist.join(' / ')}`);
  for (const [t, c] of Object.entries(topicCounts).sort()) {
    console.log(`      - ${t}: ${c}`);
  }

  // Verify meta.json matches
  if (meta.counts?.[cat] !== items.length) {
    console.error(`❌ meta.counts.${cat} (${meta.counts?.[cat]}) !== ${items.length}`);
    errors++;
  }
  const metaTopics = meta.topics?.[cat] || [];
  if (metaTopics.length !== Object.keys(topicCounts).length) {
    console.error(`❌ meta.topics.${cat} length mismatch`);
    errors++;
  }
  for (const mt of metaTopics) {
    if (topicCounts[mt.topic] !== mt.count) {
      console.error(`❌ meta.topics.${cat}.${mt.topic} mismatch: ${mt.count} vs ${topicCounts[mt.topic]}`);
      errors++;
    }
  }
}

// Minimum coverage checks
if (allByCat.TWK.length < 250) { console.error(`❌ TWK below minimum 250 (${allByCat.TWK.length})`); errors++; }
if (allByCat.TIU.length < 250) { console.error(`❌ TIU below minimum 250 (${allByCat.TIU.length})`); errors++; }
if (allByCat.TKP.length < 150) { console.error(`❌ TKP below minimum 150 (${allByCat.TKP.length})`); errors++; }
if (meta.totalQuestions !== total) { console.error(`❌ meta.totalQuestions (${meta.totalQuestions}) !== ${total}`); errors++; }

// Materi check
if (!Array.isArray(materi) || materi.length !== 21) {
  console.error(`❌ materi.json must have 21 modules, got ${materi?.length}`);
  errors++;
} else {
  for (const m of materi) {
    if (!m.id || !m.category || !m.title || !m.summary || !Array.isArray(m.bullets) || m.bullets.length < 3) {
      console.error(`❌ Invalid materi module: ${m?.id}`);
      errors++;
    }
    if (PUA_RE.test(JSON.stringify(m))) {
      console.error(`❌ PUA character in materi module: ${m?.id}`);
      errors++;
    }
  }
}

console.log(`\nMateri: ${materi.length} modul | Total Soal: ${total} | Error: ${errors}`);
if (errors > 0) process.exit(1);
console.log('✅ Validasi Pejuang ASN LULUS!');
