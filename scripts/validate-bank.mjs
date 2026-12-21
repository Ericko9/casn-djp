import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const qDir = path.join(__dirname, '..', 'data', 'questions');
const files = ['twk.json', 'tiu.json', 'tkp.json', 'skb_it.json', 'skb_kebijakan_djp.json'];
const MAX_LONGEST_BIAS_PCT = 35;

const seenIds = new Set();
const seenText = new Set();
let errors = 0;
let total = 0;
let biasWarnings = 0;

console.log('\n📊 Ringkasan & Audit Bias Bank Soal:');

for (const file of files) {
  const fullPath = path.join(qDir, file);
  const items = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const topics = {};
  const diffs = {};
  const keyDist = [0, 0, 0, 0, 0];
  let longestIsBest = 0;
  let uniqueLongest = 0;

  for (const [idx, q] of items.entries()) {
    total++;
    const label = `${file}[${idx}] (${q.id || 'NO-ID'})`;

    if (!q.id || seenIds.has(q.id)) {
      console.error(`❌ Duplicate/missing ID: ${label}`);
      errors++;
    }
    seenIds.add(q.id);

    const normText = String(q.question || '').trim().toLowerCase();
    if (normText.length < 15 || seenText.has(normText)) {
      console.error(`❌ Invalid/duplicate question text: ${label}`);
      errors++;
    }
    seenText.add(normText);

    if (!Array.isArray(q.options) || q.options.length !== 5 || q.options.some((o) => !String(o).trim())) {
      console.error(`❌ Options must be 5 non-empty strings: ${label}`);
      errors++;
    }

    let bestIdx = 0;
    if (q.category === 'TKP') {
      const sorted = Array.isArray(q.scores) ? [...q.scores].sort((a, b) => a - b).join(',') : '';
      if (sorted !== '1,2,3,4,5') {
        console.error(`❌ TKP scores must be permutation of 1..5: ${label} -> ${JSON.stringify(q.scores)}`);
        errors++;
      } else {
        bestIdx = q.scores.indexOf(5);
      }
    } else {
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 4) {
        console.error(`❌ Answer index invalid (0..4): ${label} -> ${q.answer}`);
        errors++;
      } else {
        bestIdx = q.answer;
      }
    }
    keyDist[bestIdx]++;

    if (!q.explanation || String(q.explanation).trim().length < 15) {
      console.error(`❌ Explanation missing/too short: ${label}`);
      errors++;
    }

    if (Array.isArray(q.options) && q.options.length === 5) {
      const lens = q.options.map((o) => String(o).length);
      const maxL = Math.max(...lens);
      if (lens[bestIdx] === maxL) {
        longestIsBest++;
        if (lens.filter((l) => l === maxL).length === 1) uniqueLongest++;
      }
    }

    topics[q.topic] = (topics[q.topic] || 0) + 1;
    diffs[q.difficulty || 'unknown'] = (diffs[q.difficulty || 'unknown'] || 0) + 1;
  }

  const pctLong = items.length ? Math.round((longestIsBest / items.length) * 100) : 0;
  const pctUniqueLong = items.length ? Math.round((uniqueLongest / items.length) * 100) : 0;
  const flag = pctUniqueLong > MAX_LONGEST_BIAS_PCT ? '⚠️ BIAS PANJANG' : '✅ Seimbang';
  if (pctUniqueLong > MAX_LONGEST_BIAS_PCT) biasWarnings++;

  console.log(`\n  • ${file}: ${items.length} soal | ${JSON.stringify(diffs)}`);
  console.log(`    Panjang maks=kunci: ${longestIsBest}/${items.length} (${pctLong}%) | Unik terpanjang: ${uniqueLongest}/${items.length} (${pctUniqueLong}%) → ${flag}`);
  console.log(`    Distribusi kunci A-E: ${keyDist.join(' / ')}`);
}

console.log(`\nTotal: ${total} soal kurasi unik | Error: ${errors} | Peringatan Bias: ${biasWarnings}`);
if (errors > 0) process.exit(1);
if (biasWarnings > 0 && process.argv.includes('--strict-bias')) process.exit(2);
console.log('✅ Validasi struktur bank soal LULUS!');
