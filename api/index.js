import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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
const cachedResponses = new Map();

const STATIC_VERSION_FILES = [
  'questions/twk.json',
  'questions/tiu.json',
  'questions/tkp.json',
  'questions/skb_it.json',
  'questions/skb_kebijakan_djp.json',
  'materi.json',
  'pejuang_asn/twk.json',
  'pejuang_asn/tiu.json',
  'pejuang_asn/tkp.json',
  'pejuang_asn/materi.json',
  'pejuang_asn/meta.json'
];

function computeDataVersion() {
  const hash = crypto.createHash('sha1');
  for (const rel of STATIC_VERSION_FILES) {
    try {
      hash.update(rel);
      hash.update(fs.readFileSync(path.join(DATA_DIR, rel)));
    } catch {
      // ignore missing file
    }
  }
  return `v-${hash.digest('hex').slice(0, 12)}`;
}

const DATA_VERSION = computeDataVersion();

function sendCachedJson(req, res, key, payload, cacheControl) {
  let entry = cachedResponses.get(key);
  if (!entry) {
    const body = JSON.stringify(payload);
    const etag = `W/"${DATA_VERSION}-${crypto.createHash('sha1').update(body).digest('hex').slice(0, 10)}"`;
    entry = { payload, etag };
    cachedResponses.set(key, entry);
  }
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', entry.etag);
  res.setHeader('Vary', 'Accept-Encoding');
  const inm = req.headers?.['if-none-match'];
  if (inm && inm === entry.etag) {
    res.status(304);
    if (typeof res.end === 'function') return res.end();
    return res.json(null);
  }
  return res.status(200).json(entry.payload);
}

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

  if (pathname === '/api/health' && method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, mode: 'vercel-serverless', dataVersion: DATA_VERSION, time: new Date().toISOString() });
  }

  if (pathname === '/api/meta' && method === 'GET') {
    const questions = getQuestions();
    const counts = questions.reduce((acc, q) => {
      acc[q.category] = (acc[q.category] || 0) + 1;
      return acc;
    }, {});
    return sendCachedJson(
      req,
      res,
      'meta',
      {
        formation: FORMATION_META,
        counts,
        totalQuestions: questions.length,
        dataVersion: DATA_VERSION,
        storageMode: 'browser'
      },
      'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
    );
  }

  if (pathname === '/api/questions' && method === 'GET') {
    const category = urlObj.searchParams.get('category') || 'ALL';
    const key = `questions:${category}`;
    let questions = getQuestions();
    if (category && category !== 'ALL') {
      questions = questions.filter((q) => q.category === category);
    }
    return sendCachedJson(
      req,
      res,
      key,
      { questions },
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
    );
  }

  if (pathname === '/api/materi' && method === 'GET') {
    return sendCachedJson(
      req,
      res,
      'materi',
      { modules: getMateri() },
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
    );
  }

  if (pathname === '/api/pejuang-asn/meta' && method === 'GET') {
    return sendCachedJson(
      req,
      res,
      'pa:meta',
      { ...getPejuangMeta(), dataVersion: DATA_VERSION },
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
    );
  }

  if (pathname === '/api/pejuang-asn/materi' && method === 'GET') {
    return sendCachedJson(
      req,
      res,
      'pa:materi',
      { modules: getPejuangMateri() },
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
    );
  }

  if (pathname === '/api/pejuang-asn/questions' && method === 'GET') {
    const category = urlObj.searchParams.get('category') || 'ALL';
    const topic = urlObj.searchParams.get('topic') || '';
    const key = `pa:q:${category}:${topic}`;
    let questions = getPejuangQuestions(category);
    if (topic && topic !== 'ALL') {
      questions = questions.filter((q) => q.topic === topic);
    }
    return sendCachedJson(
      req,
      res,
      key,
      { questions },
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
    );
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(501).json({
    error: 'Mode serverless (Vercel): progres dan soal kustom disimpan otomatis di browser (localStorage).',
    useLocalStorage: true
  });
}
