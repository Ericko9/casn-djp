import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const qDir = path.join(__dirname, '..', 'data', 'questions');
const files = ['twk.json', 'tiu.json', 'tkp.json', 'skb_it.json', 'skb_kebijakan_djp.json'];

const seenIds = new Set();
const seenText = new Set();
let errors = 0;
let total = 0;
const stats = {};

for (const file of files) {
  const fullPath = path.join(qDir, file);
  const items = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  stats[file] = { count: items.length, topics: {} };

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

    if (q.category === 'TKP') {
      const sorted = Array.isArray(q.scores) ? [...q.scores].sort((a, b) => a - b).join(',') : '';
      if (sorted !== '1,2,3,4,5') {
        console.error(`❌ TKP scores must be permutation of 1..5: ${label} -> ${JSON.stringify(q.scores)}`);
        errors++;
      }
    } else {
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 4) {
        console.error(`❌ Answer index invalid (0..4): ${label} -> ${q.answer}`);
        errors++;
      }
    }

    if (!q.explanation || String(q.explanation).trim().length < 15) {
      console.error(`❌ Explanation missing/too short: ${label}`);
      errors++;
    }

    stats[file].topics[q.topic] = (stats[file].topics[q.topic] || 0) + 1;
  }
}

console.log('\n📊 Ringkasan Bank Soal Kurasi:');
for (const [file, info] of Object.entries(stats)) {
  console.log(`  • ${file}: ${info.count} soal`);
  for (const [topic, c] of Object.entries(info.topics)) {
    console.log(`      - ${topic}: ${c}`);
  }
}
console.log(`\nTotal: ${total} soal kurasi unik | Error: ${errors}`);
if (errors > 0) process.exit(1);
console.log('✅ Semua validasi bank soal LULUS!');
