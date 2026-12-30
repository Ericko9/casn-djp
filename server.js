import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3077);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const QUESTIONS_DIR = path.join(DATA_DIR, 'questions');
const PROGRESS_FILE = path.join(DATA_DIR, 'progress.json');
const CUSTOM_Q_FILE = path.join(DATA_DIR, 'custom_questions.json');
const MATERI_FILE = path.join(DATA_DIR, 'materi.json');
const PEJUANG_DIR = path.join(DATA_DIR, 'pejuang_asn');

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

function computeBaseDataVersion() {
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

const BASE_DATA_VERSION = computeBaseDataVersion();

function getDataVersion() {
  try {
    const mtime = Math.floor(fs.statSync(CUSTOM_Q_FILE).mtimeMs);
    return `${BASE_DATA_VERSION}-${mtime}`;
  } catch {
    return BASE_DATA_VERSION;
  }
}

function sendCachedJson(req, res, payload, versionTag, cacheControl = 'public, max-age=3600') {
  const body = JSON.stringify(payload);
  const etag = `W/"${versionTag}-${crypto.createHash('sha1').update(body).digest('hex').slice(0, 10)}"`;
  if (req.headers?.['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
    res.end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    ETag: etag,
    Vary: 'Accept-Encoding'
  });
  res.end(body);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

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

function defaultProgress() {
  return {
    profile: {
      name: 'Ericko',
      age: 24,
      gender: 'L',
      targetSkd: 440,
      targetSkb: 80,
      jalur: 'umum',
      theme: 'light'
    },
    attempts: [],
    bookmarks: [],
    wrongIds: [],
    masteredIds: [],
    psikotesLogs: [],
    tkk: {
      checklist: {},
      logs: []
    },
    studyDays: []
  };
}

function ensureDataFiles() {
  fs.mkdirSync(QUESTIONS_DIR, { recursive: true });
  if (!fs.existsSync(PROGRESS_FILE)) {
    fs.writeFileSync(PROGRESS_FILE, JSON.stringify(defaultProgress(), null, 2), 'utf8');
  }
  if (!fs.existsSync(CUSTOM_Q_FILE)) {
    fs.writeFileSync(CUSTOM_Q_FILE, JSON.stringify([], null, 2), 'utf8');
  }
}

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const unique = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const tmp = `${filePath}.${unique}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function isSafeSvg(svg) {
  if (typeof svg !== 'string') return false;
  const trimmed = svg.trim();
  if (!trimmed.startsWith('<svg')) return false;
  if (/<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:/i.test(trimmed)) return false;
  return true;
}

function loadAllQuestions() {
  const files = ['twk.json', 'tiu.json', 'tkp.json', 'skb_it.json', 'skb_kebijakan_djp.json'];
  const builtIn = [];
  for (const file of files) {
    const items = readJson(path.join(QUESTIONS_DIR, file), []);
    for (const q of items) {
      builtIn.push({ ...q, source: 'bawaan' });
    }
  }
  const custom = readJson(CUSTOM_Q_FILE, []).map((q) => ({ ...q, source: 'kustom' }));
  return [...builtIn, ...custom];
}

function loadPejuangQuestions(category = 'ALL') {
  const fileMap = { TWK: 'twk.json', TIU: 'tiu.json', TKP: 'tkp.json' };
  const upper = String(category || 'ALL').toUpperCase().trim();
  const keys = upper === 'ALL' ? ['TWK', 'TIU', 'TKP'] : (fileMap[upper] ? [upper] : []);
  const out = [];
  for (const k of keys) {
    const items = readJson(path.join(PEJUANG_DIR, fileMap[k]), []);
    for (const q of items) out.push(q);
  }
  return out;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function parseBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload terlalu besar (maks 2 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeCustomQuestion(raw) {
  const validCategories = ['TWK', 'TIU', 'TKP', 'SKB_IT', 'SKB_KEBIJAKAN'];
  const category = String(raw.category || '').toUpperCase().trim();
  if (!validCategories.includes(category)) {
    throw new Error(`Kategori tidak valid: ${category}`);
  }
  const question = String(raw.question || '').trim();
  if (question.length < 10) {
    throw new Error('Teks soal terlalu pendek (minimal 10 karakter).');
  }
  const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o || '').trim()) : [];
  if (options.length !== 5 || options.some((o) => !o)) {
    throw new Error('Opsi jawaban harus tepat 5 pilihan (A-E) dan tidak boleh kosong.');
  }
  const normalized = {
    id: String(raw.id || `KST-${Date.now()}-${Math.floor(Math.random() * 1000)}`),
    category,
    topic: String(raw.topic || 'Umum').trim(),
    difficulty: ['dasar', 'menengah', 'hots'].includes(raw.difficulty) ? raw.difficulty : 'menengah',
    question,
    options,
    explanation: String(raw.explanation || 'Pembahasan ditambahkan oleh pengguna.').trim(),
    ref: String(raw.ref || 'Catatan Pribadi / FR').trim(),
    source: 'kustom'
  };
  if (isSafeSvg(raw.svg)) {
    normalized.svg = raw.svg.trim();
  }
  if (category === 'TKP') {
    const scores = Array.isArray(raw.scores) ? raw.scores.map(Number) : [];
    const sorted = [...scores].sort((a, b) => a - b);
    if (sorted.join(',') !== '1,2,3,4,5') {
      throw new Error('Skor TKP harus berisi permutasi lengkap nilai 1, 2, 3, 4, 5.');
    }
    normalized.scores = scores;
  } else {
    const answer = Number(raw.answer);
    if (!Number.isInteger(answer) || answer < 0 || answer > 4) {
      throw new Error('Indeks jawaban benar harus 0 (A) sampai 4 (E).');
    }
    normalized.answer = answer;
  }
  return normalized;
}

function recordStudyDay(progress) {
  const today = new Date().toLocaleDateString('en-CA');
  if (!Array.isArray(progress.studyDays)) progress.studyDays = [];
  if (!progress.studyDays.includes(today)) {
    progress.studyDays.push(today);
    progress.studyDays.sort();
  }
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let target = resolved;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(PUBLIC_DIR, 'index.html');
  }
  const ext = path.extname(target).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
  fs.createReadStream(target).pipe(res);
}

const IS_VERCEL = Boolean(process.env.VERCEL);

if (!IS_VERCEL) {
  ensureDataFiles();
}

export default async function requestHandler(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = (urlObj.searchParams.get('__api_path') || urlObj.pathname).split('?')[0];
  const method = req.method || 'GET';

  try {
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: IS_VERCEL ? 'vercel-server' : 'local-server',
        time: new Date().toISOString()
      });
    }

    if (pathname === '/api/meta' && method === 'GET') {
      const questions = loadAllQuestions();
      const counts = questions.reduce((acc, q) => {
        acc[q.category] = (acc[q.category] || 0) + 1;
        return acc;
      }, {});
      const dataVersion = getDataVersion();
      return sendCachedJson(
        req,
        res,
        {
          formation: FORMATION_META,
          counts,
          totalQuestions: questions.length,
          dataVersion,
          ...(IS_VERCEL ? { storageMode: 'browser' } : {})
        },
        dataVersion,
        IS_VERCEL ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' : 'no-store'
      );
    }

    if (pathname === '/api/questions' && method === 'GET') {
      const category = urlObj.searchParams.get('category');
      let questions = loadAllQuestions();
      if (category && category !== 'ALL') {
        questions = questions.filter((q) => q.category === category);
      }
      return sendJson(res, 200, { questions });
    }

    if (pathname === '/api/materi' && method === 'GET') {
      return sendCachedJson(req, res, { modules: readJson(MATERI_FILE, []) }, BASE_DATA_VERSION);
    }

    if (pathname === '/api/pejuang-asn/meta' && method === 'GET') {
      return sendCachedJson(
        req,
        res,
        { ...readJson(path.join(PEJUANG_DIR, 'meta.json'), {}), dataVersion: BASE_DATA_VERSION },
        BASE_DATA_VERSION
      );
    }

    if (pathname === '/api/pejuang-asn/materi' && method === 'GET') {
      return sendCachedJson(req, res, { modules: readJson(path.join(PEJUANG_DIR, 'materi.json'), []) }, BASE_DATA_VERSION);
    }

    if (pathname === '/api/pejuang-asn/questions' && method === 'GET') {
      const category = urlObj.searchParams.get('category') || 'ALL';
      const topic = urlObj.searchParams.get('topic') || '';
      let questions = loadPejuangQuestions(category);
      if (topic && topic !== 'ALL') {
        questions = questions.filter((q) => q.topic === topic);
      }
      return sendCachedJson(req, res, { questions }, BASE_DATA_VERSION);
    }

    if (IS_VERCEL && pathname.startsWith('/api/')) {
      return sendJson(res, 501, {
        error: 'Mode serverless (Vercel): progres dan soal kustom disimpan otomatis di browser (localStorage).',
        useLocalStorage: true
      });
    }

    if (pathname === '/api/questions/custom' && method === 'POST') {
      const body = await parseBody(req);
      const custom = readJson(CUSTOM_Q_FILE, []);
      if (Array.isArray(body.items)) {
        const added = [];
        for (const item of body.items) {
          const norm = normalizeCustomQuestion(item);
          if (!custom.some((c) => c.id === norm.id)) {
            custom.push(norm);
            added.push(norm);
          }
        }
        writeJsonAtomic(CUSTOM_Q_FILE, custom);
        return sendJson(res, 201, { added: added.length, items: added });
      }
      const norm = normalizeCustomQuestion(body);
      const idx = custom.findIndex((c) => c.id === norm.id);
      if (idx >= 0) custom[idx] = norm;
      else custom.push(norm);
      writeJsonAtomic(CUSTOM_Q_FILE, custom);
      return sendJson(res, 201, { item: norm });
    }

    if (pathname.startsWith('/api/questions/custom/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.replace('/api/questions/custom/', ''));
      const custom = readJson(CUSTOM_Q_FILE, []);
      const filtered = custom.filter((c) => c.id !== id);
      if (filtered.length === custom.length) {
        return sendJson(res, 404, { error: 'Soal kustom tidak ditemukan.' });
      }
      writeJsonAtomic(CUSTOM_Q_FILE, filtered);
      return sendJson(res, 200, { deleted: id });
    }

    if (pathname === '/api/progress' && method === 'GET') {
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      return sendJson(res, 200, progress);
    }

    if (pathname === '/api/progress' && method === 'PUT') {
      const body = await parseBody(req);
      const current = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      const merged = {
        ...current,
        ...body,
        profile: { ...current.profile, ...(body.profile || {}) },
        tkk: { ...current.tkk, ...(body.tkk || {}) }
      };
      writeJsonAtomic(PROGRESS_FILE, merged);
      return sendJson(res, 200, merged);
    }

    if (pathname === '/api/attempts' && method === 'POST') {
      const attempt = await parseBody(req, 4 * 1024 * 1024);
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      const entry = {
        ...attempt,
        id: attempt.id || `ATT-${Date.now()}`,
        createdAt: attempt.createdAt || new Date().toISOString()
      };
      progress.attempts.unshift(entry);
      if (progress.attempts.length > 100) progress.attempts = progress.attempts.slice(0, 100);

      // Update wrong/mastered queues from curated (non-ephemeral) questions
      if (Array.isArray(attempt.questionOutcomes)) {
        const wrongSet = new Set(progress.wrongIds || []);
        const masteredSet = new Set(progress.masteredIds || []);
        for (const out of attempt.questionOutcomes) {
          if (!out.id || String(out.id).startsWith('GEN-')) continue;
          if (out.isCorrect) {
            wrongSet.delete(out.id);
            masteredSet.add(out.id);
          } else {
            wrongSet.add(out.id);
            masteredSet.delete(out.id);
          }
        }
        progress.wrongIds = [...wrongSet];
        progress.masteredIds = [...masteredSet];
      }
      recordStudyDay(progress);
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 201, { attempt: entry, progress });
    }

    if (pathname.startsWith('/api/attempts/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.replace('/api/attempts/', ''));
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      progress.attempts = (progress.attempts || []).filter((a) => a.id !== id);
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 200, { deleted: id });
    }

    if (pathname === '/api/bookmarks/toggle' && method === 'POST') {
      const { questionId } = await parseBody(req);
      if (!questionId) return sendJson(res, 400, { error: 'questionId wajib diisi.' });
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      const set = new Set(progress.bookmarks || []);
      let active = false;
      if (set.has(questionId)) set.delete(questionId);
      else {
        set.add(questionId);
        active = true;
      }
      progress.bookmarks = [...set];
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 200, { questionId, bookmarked: active, bookmarks: progress.bookmarks });
    }

    if (pathname === '/api/psikotes-log' && method === 'POST') {
      const log = await parseBody(req);
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      const entry = {
        ...log,
        id: `PSI-${Date.now()}`,
        createdAt: new Date().toISOString()
      };
      if (!Array.isArray(progress.psikotesLogs)) progress.psikotesLogs = [];
      progress.psikotesLogs.unshift(entry);
      if (progress.psikotesLogs.length > 60) progress.psikotesLogs = progress.psikotesLogs.slice(0, 60);
      recordStudyDay(progress);
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 201, { log: entry, psikotesLogs: progress.psikotesLogs });
    }

    if (pathname.startsWith('/api/psikotes-log/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.replace('/api/psikotes-log/', ''));
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      progress.psikotesLogs = (progress.psikotesLogs || []).filter((l) => l.id !== id);
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 200, { deleted: id, psikotesLogs: progress.psikotesLogs });
    }

    if (pathname === '/api/tkk' && method === 'PUT') {
      const body = await parseBody(req);
      const progress = { ...defaultProgress(), ...readJson(PROGRESS_FILE, {}) };
      if (!progress.tkk) progress.tkk = { checklist: {}, logs: [] };
      if (body.checklist && typeof body.checklist === 'object') {
        progress.tkk.checklist = { ...progress.tkk.checklist, ...body.checklist };
      }
      if (body.newLog) {
        progress.tkk.logs.unshift({
          ...body.newLog,
          id: `TKK-${Date.now()}`,
          createdAt: new Date().toISOString()
        });
        if (progress.tkk.logs.length > 50) progress.tkk.logs = progress.tkk.logs.slice(0, 50);
      }
      if (body.deleteLogId) {
        progress.tkk.logs = (progress.tkk.logs || []).filter((l) => l.id !== body.deleteLogId);
      }
      writeJsonAtomic(PROGRESS_FILE, progress);
      return sendJson(res, 200, { tkk: progress.tkk });
    }

    if (pathname === '/api/reset' && method === 'POST') {
      const fresh = defaultProgress();
      writeJsonAtomic(PROGRESS_FILE, fresh);
      return sendJson(res, 200, fresh);
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: `Endpoint tidak ditemukan: ${pathname}` });
    }

    serveStatic(pathname, res);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 400, { error: err.message || 'Terjadi kesalahan server.' });
  }
}

if (!IS_VERCEL) {
  const server = http.createServer(requestHandler);
  server.listen(PORT, HOST, () => {
    console.log(`\n🚀 CAT Prep Kemenkeu DJP (JP4291044) berjalan di: http://${HOST}:${PORT}\n`);
  });
}
