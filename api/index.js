import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(process.cwd(), 'data');
const QUESTIONS_DIR = path.join(DATA_DIR, 'questions');
const MATERI_FILE = path.join(DATA_DIR, 'materi.json');
const PEJUANG_DIR = path.join(DATA_DIR, 'pejuang_asn');

const FORMATION_META = {
  kode: 'JP4291044',
  jabatan: 'PENELAAH TEKNIS KEBIJAKAN',
  instansi: 'Kementerian Keuangan',
  unit: 'Direktorat Jenderal Pajak (DJP)',
  jenisFormasi: 'Umum',
  kuota: 74,
  usiaMin: 18,
  usiaMax: 28,
  gajiMin: 6765700,
  gajiMax: 11243200,
  dasarHukum: 'PENG-1/PANREK/2026 & KepmenPANRB No. 674 Tahun 2026',
  kualifikasi: [
    'S-1 Sistem dan Teknologi Informasi',
    'S-1 Sistem Informasi',
    'S-1 Ilmu Informatika',
    'S-1 Teknik Informatika',
    'S-1 Teknik Komputer',
    'S-1 Ilmu Komputer',
    'S-1 Teknologi Informasi'
  ],
  nabUmum: { twk: 65, tiu: 80, tkp: 166 },
  bobotAkhir: { skd: 0.4, skb: 0.6 },
  bobotSkb: { cat: 0.5, psikotes: 0.3, tkk: 0.2 },
  jadwal: [
    { key: 'admin_pengumuman', label: 'Pengumuman Seleksi Administrasi', start: '2027-01-05', end: '2027-01-08' },
    { key: 'skd', label: 'Pelaksanaan SKD CAT BKN', start: '2027-02-02', end: '2027-02-21' },
    { key: 'skd_hasil', label: 'Pengumuman Hasil SKD', start: '2027-03-01', end: '2027-03-07' },
    { key: 'skb_cat', label: 'Pelaksanaan SKB CAT BKN', start: '2027-03-30', end: '2027-04-06' },
    { key: 'skb_noncat', label: 'SKB Non-CAT (Psikotes & TKK)', start: '2027-04-03', end: '2027-04-12' },
    { key: 'hasil_akhir', label: 'Pengumuman Hasil Akhir', start: '2027-04-15', end: '2027-04-20' }
  ]
};

let cachedQuestions = null;
let cachedMateri = null;
let cachedPejuangMeta = null;
let cachedPejuangMateri = null;
const cachedPejuangByCat = {};

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function getQuestions() {
  if (cachedQuestions) return cachedQuestions;
  const files = ['twk.json', 'tiu.json', 'tkp.json', 'skb_it.json', 'skb_kebijakan_djp.json'];
  const all = [];
  for (const f of files) {
    const items = readJsonSafe(path.join(QUESTIONS_DIR, f), []);
    for (const q of items) all.push({ ...q, source: 'bawaan' });
  }
  cachedQuestions = all;
  return all;
}

function getMateri() {
  if (cachedMateri) return cachedMateri;
  cachedMateri = readJsonSafe(MATERI_FILE, []);
  return cachedMateri;
}

function getPejuangMeta() {
  if (cachedPejuangMeta) return cachedPejuangMeta;
  cachedPejuangMeta = readJsonSafe(path.join(PEJUANG_DIR, 'meta.json'), {});
  return cachedPejuangMeta;
}

function getPejuangMateri() {
  if (cachedPejuangMateri) return cachedPejuangMateri;
  cachedPejuangMateri = readJsonSafe(path.join(PEJUANG_DIR, 'materi.json'), []);
  return cachedPejuangMateri;
}

function getPejuangQuestions(category = 'ALL') {
  const fileMap = { TWK: 'twk.json', TIU: 'tiu.json', TKP: 'tkp.json' };
  const upper = String(category || 'ALL').toUpperCase().trim();
  const keys = upper === 'ALL' ? ['TWK', 'TIU', 'TKP'] : (fileMap[upper] ? [upper] : []);
  const out = [];
  for (const k of keys) {
    if (!cachedPejuangByCat[k]) {
      cachedPejuangByCat[k] = readJsonSafe(path.join(PEJUANG_DIR, fileMap[k]), []);
    }
    for (const q of cachedPejuangByCat[k]) out.push(q);
  }
  return out;
}

export default function handler(req, res) {
  const urlObj = new URL(req.url || '/', `https://${req.headers.host || 'localhost'}`);
  const pathname = (urlObj.searchParams.get('__api_path') || urlObj.pathname).split('?')[0];
  const method = req.method || 'GET';

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (pathname === '/api/health' && method === 'GET') {
    return res.status(200).json({ ok: true, mode: 'vercel-serverless', time: new Date().toISOString() });
  }

  if (pathname === '/api/meta' && method === 'GET') {
    const questions = getQuestions();
    const counts = questions.reduce((acc, q) => {
      acc[q.category] = (acc[q.category] || 0) + 1;
      return acc;
    }, {});
    return res.status(200).json({
      formation: FORMATION_META,
      counts,
      totalQuestions: questions.length,
      storageMode: 'browser'
    });
  }

  if (pathname === '/api/questions' && method === 'GET') {
    const category = urlObj.searchParams.get('category');
    let questions = getQuestions();
    if (category && category !== 'ALL') {
      questions = questions.filter((q) => q.category === category);
    }
    return res.status(200).json({ questions });
  }

  if (pathname === '/api/materi' && method === 'GET') {
    return res.status(200).json({ modules: getMateri() });
  }

  if (pathname === '/api/pejuang-asn/meta' && method === 'GET') {
    return res.status(200).json(getPejuangMeta());
  }

  if (pathname === '/api/pejuang-asn/materi' && method === 'GET') {
    return res.status(200).json({ modules: getPejuangMateri() });
  }

  if (pathname === '/api/pejuang-asn/questions' && method === 'GET') {
    const category = urlObj.searchParams.get('category') || 'ALL';
    const topic = urlObj.searchParams.get('topic') || '';
    let questions = getPejuangQuestions(category);
    if (topic && topic !== 'ALL') {
      questions = questions.filter((q) => q.topic === topic);
    }
    return res.status(200).json({ questions });
  }

  return res.status(501).json({
    error: 'Mode serverless (Vercel): progres dan soal kustom disimpan otomatis di browser (localStorage).',
    useLocalStorage: true
  });
}
