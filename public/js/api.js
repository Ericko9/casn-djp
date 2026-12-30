const LS_PROGRESS_KEY = 'cat_prep_djp_progress_v1';
const LS_CUSTOM_Q_KEY = 'cat_prep_djp_custom_q_v1';
const CACHE_PREFIX = 'cat-prep-bank-';
const SS_META_KEY = 'cat_prep_meta_cache_v1';
const META_TTL_MS = 5 * 60 * 1000;

let browserOnlyMode = false;
let activeDataVersion = 'v1';

function canUseCacheApi() {
  return typeof window !== 'undefined' && typeof window.caches !== 'undefined';
}

function getCacheName(ver = activeDataVersion) {
  return `${CACHE_PREFIX}${ver || 'v1'}`;
}

async function cacheGetJson(url) {
  if (!canUseCacheApi()) return null;
  try {
    const cache = await caches.open(getCacheName());
    const match = await cache.match(url);
    if (!match) return null;
    return await match.json();
  } catch {
    return null;
  }
}

async function cachePutJson(url, data) {
  if (!canUseCacheApi()) return;
  try {
    const cache = await caches.open(getCacheName());
    const res = new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
    await cache.put(url, res);
  } catch {
    // ignore cache quota/privacy errors
  }
}

async function cacheDeleteUrl(url) {
  if (!canUseCacheApi()) return;
  try {
    const cache = await caches.open(getCacheName());
    await cache.delete(url);
  } catch {
    // ignore
  }
}

async function pruneOldCaches(currentVersion) {
  if (!canUseCacheApi()) return;
  try {
    const keep = getCacheName(currentVersion);
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== keep)
        .map((k) => caches.delete(k))
    );
  } catch {
    // ignore
  }
}

function readMetaSessionCache() {
  try {
    const raw = sessionStorage.getItem(SS_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !parsed.savedAt) return null;
    if (Date.now() - Number(parsed.savedAt) > META_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeMetaSessionCache(data) {
  try {
    sessionStorage.setItem(SS_META_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignore
  }
}

function clearMetaSessionCache() {
  try {
    sessionStorage.removeItem(SS_META_KEY);
  } catch {
    // ignore
  }
}

async function cachedRequest(url) {
  const cached = await cacheGetJson(url);
  if (cached !== null) return cached;
  const data = await request(url);
  cachePutJson(url, data);
  return data;
}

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

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalProgress() {
  const base = defaultProgress();
  const saved = readLocalJson(LS_PROGRESS_KEY, {});
  return {
    ...base,
    ...saved,
    profile: { ...base.profile, ...(saved.profile || {}) },
    tkk: { ...base.tkk, ...(saved.tkk || {}) }
  };
}

function writeLocalProgress(progress) {
  writeLocalJson(LS_PROGRESS_KEY, progress);
  return progress;
}

function recordStudyDay(progress) {
  const today = new Date().toLocaleDateString('en-CA');
  if (!Array.isArray(progress.studyDays)) progress.studyDays = [];
  if (!progress.studyDays.includes(today)) {
    progress.studyDays.push(today);
    progress.studyDays.sort();
  }
}

function isSafeSvg(svg) {
  if (typeof svg !== 'string') return false;
  const trimmed = svg.trim();
  if (!trimmed.startsWith('<svg')) return false;
  if (/<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:/i.test(trimmed)) return false;
  return true;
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

class LocalFallbackError extends Error {
  constructor(message) {
    super(message);
    this.useLocalStorage = true;
  }
}

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 501 || data?.useLocalStorage) {
    browserOnlyMode = true;
    throw new LocalFallbackError(data?.error || 'Menggunakan penyimpanan browser.');
  }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function withLocalFallback(serverFn, localFn) {
  if (browserOnlyMode) return localFn();
  try {
    return await serverFn();
  } catch (err) {
    if (err?.useLocalStorage) return localFn();
    throw err;
  }
}

function localGetCustomQuestions() {
  const items = readLocalJson(LS_CUSTOM_Q_KEY, []);
  return Array.isArray(items) ? items.map((q) => ({ ...q, source: 'kustom' })) : [];
}

function applyBrowserMetaOverlay(data) {
  if (data?.dataVersion) {
    activeDataVersion = data.dataVersion;
  }
  if (data?.storageMode === 'browser') {
    browserOnlyMode = true;
    const custom = localGetCustomQuestions();
    if (custom.length) {
      const counts = { ...(data.counts || {}) };
      for (const q of custom) counts[q.category] = (counts[q.category] || 0) + 1;
      return { ...data, counts, totalQuestions: (data.totalQuestions || 0) + custom.length };
    }
  }
  return data;
}

export const api = {
  async getMeta({ force = false } = {}) {
    if (!force) {
      const hit = readMetaSessionCache();
      if (hit) {
        return applyBrowserMetaOverlay(hit);
      }
    }
    const data = await request('/api/meta');
    if (data?.dataVersion) {
      activeDataVersion = data.dataVersion;
      pruneOldCaches(activeDataVersion);
    }
    writeMetaSessionCache(data);
    return applyBrowserMetaOverlay(data);
  },

  async getQuestions(category = 'ALL') {
    const url = `/api/questions?category=${encodeURIComponent(category)}`;
    const res = await cachedRequest(url);
    const base = Array.isArray(res?.questions) ? res.questions : [];
    if (!browserOnlyMode) return { questions: base };
    let custom = localGetCustomQuestions();
    if (category && category !== 'ALL') {
      custom = custom.filter((q) => q.category === category);
    }
    return { questions: [...base, ...custom] };
  },

  addCustomQuestion(payload) {
    return withLocalFallback(
      async () => {
        const res = await request('/api/questions/custom', { method: 'POST', body: JSON.stringify(payload) });
        clearMetaSessionCache();
        await cacheDeleteUrl('/api/questions?category=ALL');
        return res;
      },
      () => {
        clearMetaSessionCache();
        const custom = localGetCustomQuestions();
        const norm = normalizeCustomQuestion(payload);
        const idx = custom.findIndex((c) => c.id === norm.id);
        if (idx >= 0) custom[idx] = norm;
        else custom.push(norm);
        writeLocalJson(LS_CUSTOM_Q_KEY, custom);
        return { item: norm };
      }
    );
  },

  importCustomQuestions(items) {
    return withLocalFallback(
      async () => {
        const res = await request('/api/questions/custom', { method: 'POST', body: JSON.stringify({ items }) });
        clearMetaSessionCache();
        await cacheDeleteUrl('/api/questions?category=ALL');
        return res;
      },
      () => {
        clearMetaSessionCache();
        const custom = localGetCustomQuestions();
        const added = [];
        for (const item of items || []) {
          const norm = normalizeCustomQuestion(item);
          if (!custom.some((c) => c.id === norm.id)) {
            custom.push(norm);
            added.push(norm);
          }
        }
        writeLocalJson(LS_CUSTOM_Q_KEY, custom);
        return { added: added.length, items: added };
      }
    );
  },

  deleteCustomQuestion(id) {
    return withLocalFallback(
      async () => {
        const res = await request(`/api/questions/custom/${encodeURIComponent(id)}`, { method: 'DELETE' });
        clearMetaSessionCache();
        await cacheDeleteUrl('/api/questions?category=ALL');
        return res;
      },
      () => {
        clearMetaSessionCache();
        const custom = localGetCustomQuestions();
        const filtered = custom.filter((c) => c.id !== id);
        if (filtered.length === custom.length) {
          throw new Error('Soal kustom tidak ditemukan.');
        }
        writeLocalJson(LS_CUSTOM_Q_KEY, filtered);
        return { deleted: id };
      }
    );
  },

  getMateri: () => cachedRequest('/api/materi'),

  getPejuangAsnMeta: () => cachedRequest('/api/pejuang-asn/meta'),
  getPejuangAsnMateri: () => cachedRequest('/api/pejuang-asn/materi'),
  getPejuangAsnQuestions(category = 'TWK', topic = '') {
    const qs = new URLSearchParams({ category });
    if (topic) qs.set('topic', topic);
    return cachedRequest(`/api/pejuang-asn/questions?${qs.toString()}`);
  },
  async getAllPejuangAsnQuestions() {
    const [twk, tiu, tkp] = await Promise.all([
      cachedRequest('/api/pejuang-asn/questions?category=TWK'),
      cachedRequest('/api/pejuang-asn/questions?category=TIU'),
      cachedRequest('/api/pejuang-asn/questions?category=TKP')
    ]);
    return {
      questions: [
        ...(Array.isArray(twk?.questions) ? twk.questions : []),
        ...(Array.isArray(tiu?.questions) ? tiu.questions : []),
        ...(Array.isArray(tkp?.questions) ? tkp.questions : [])
      ]
    };
  },

  async clearLocalDataCache() {
    clearMetaSessionCache();
    if (!canUseCacheApi()) return;
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)));
    } catch {
      // ignore
    }
  },

  async getProgress() {
    if (browserOnlyMode) return readLocalProgress();
    try {
      const data = await request('/api/progress');
      writeLocalProgress(data);
      return data;
    } catch {
      return readLocalProgress();
    }
  },

  saveProgress(partial) {
    return withLocalFallback(
      async () => {
        const data = await request('/api/progress', { method: 'PUT', body: JSON.stringify(partial) });
        writeLocalProgress(data);
        return data;
      },
      () => {
        const current = readLocalProgress();
        const merged = {
          ...current,
          ...partial,
          profile: { ...current.profile, ...(partial?.profile || {}) },
          tkk: { ...current.tkk, ...(partial?.tkk || {}) }
        };
        return writeLocalProgress(merged);
      }
    );
  },

  saveAttempt(attempt) {
    return withLocalFallback(
      async () => {
        const data = await request('/api/attempts', { method: 'POST', body: JSON.stringify(attempt) });
        if (data?.progress) writeLocalProgress(data.progress);
        return data;
      },
      () => {
        const progress = readLocalProgress();
        const entry = {
          ...attempt,
          id: attempt.id || `ATT-${Date.now()}`,
          createdAt: attempt.createdAt || new Date().toISOString()
        };
        progress.attempts.unshift(entry);
        if (progress.attempts.length > 100) progress.attempts = progress.attempts.slice(0, 100);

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
        writeLocalProgress(progress);
        return { attempt: entry, progress };
      }
    );
  },

  deleteAttempt(id) {
    return withLocalFallback(
      () => request(`/api/attempts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      () => {
        const progress = readLocalProgress();
        progress.attempts = (progress.attempts || []).filter((a) => a.id !== id);
        writeLocalProgress(progress);
        return { deleted: id };
      }
    );
  },

  toggleBookmark(questionId) {
    return withLocalFallback(
      () => request('/api/bookmarks/toggle', { method: 'POST', body: JSON.stringify({ questionId }) }),
      () => {
        if (!questionId) throw new Error('questionId wajib diisi.');
        const progress = readLocalProgress();
        const set = new Set(progress.bookmarks || []);
        let active = false;
        if (set.has(questionId)) set.delete(questionId);
        else {
          set.add(questionId);
          active = true;
        }
        progress.bookmarks = [...set];
        writeLocalProgress(progress);
        return { questionId, bookmarked: active, bookmarks: progress.bookmarks };
      }
    );
  },

  savePsikotesLog(log) {
    return withLocalFallback(
      () => request('/api/psikotes-log', { method: 'POST', body: JSON.stringify(log) }),
      () => {
        const progress = readLocalProgress();
        const entry = {
          ...log,
          id: `PSI-${Date.now()}`,
          createdAt: new Date().toISOString()
        };
        if (!Array.isArray(progress.psikotesLogs)) progress.psikotesLogs = [];
        progress.psikotesLogs.unshift(entry);
        if (progress.psikotesLogs.length > 60) progress.psikotesLogs = progress.psikotesLogs.slice(0, 60);
        recordStudyDay(progress);
        writeLocalProgress(progress);
        return { log: entry, psikotesLogs: progress.psikotesLogs };
      }
    );
  },

  deletePsikotesLog(id) {
    return withLocalFallback(
      () => request(`/api/psikotes-log/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      () => {
        const progress = readLocalProgress();
        progress.psikotesLogs = (progress.psikotesLogs || []).filter((l) => l.id !== id);
        writeLocalProgress(progress);
        return { deleted: id, psikotesLogs: progress.psikotesLogs };
      }
    );
  },

  updateTkk(payload) {
    return withLocalFallback(
      () => request('/api/tkk', { method: 'PUT', body: JSON.stringify(payload) }),
      () => {
        const progress = readLocalProgress();
        if (!progress.tkk) progress.tkk = { checklist: {}, logs: [] };
        if (payload?.checklist && typeof payload.checklist === 'object') {
          progress.tkk.checklist = { ...progress.tkk.checklist, ...payload.checklist };
        }
        if (payload?.newLog) {
          progress.tkk.logs.unshift({
            ...payload.newLog,
            id: `TKK-${Date.now()}`,
            createdAt: new Date().toISOString()
          });
          if (progress.tkk.logs.length > 50) progress.tkk.logs = progress.tkk.logs.slice(0, 50);
        }
        if (payload?.deleteLogId) {
          progress.tkk.logs = (progress.tkk.logs || []).filter((l) => l.id !== payload.deleteLogId);
        }
        writeLocalProgress(progress);
        return { tkk: progress.tkk };
      }
    );
  },

  resetProgress() {
    return withLocalFallback(
      () => request('/api/reset', { method: 'POST' }),
      () => {
        const fresh = defaultProgress();
        return writeLocalProgress(fresh);
      }
    );
  }
};
