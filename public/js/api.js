const LS_KEY = 'cat_prep_djp_progress_v1';

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  getMeta: () => request('/api/meta'),
  getQuestions: (category = 'ALL') => request(`/api/questions?category=${encodeURIComponent(category)}`),
  addCustomQuestion: (payload) => request('/api/questions/custom', { method: 'POST', body: JSON.stringify(payload) }),
  importCustomQuestions: (items) => request('/api/questions/custom', { method: 'POST', body: JSON.stringify({ items }) }),
  deleteCustomQuestion: (id) => request(`/api/questions/custom/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getMateri: () => request('/api/materi'),

  async getProgress() {
    try {
      const data = await request('/api/progress');
      localStorage.setItem(LS_KEY, JSON.stringify(data));
      return data;
    } catch {
      const cached = localStorage.getItem(LS_KEY);
      if (cached) return JSON.parse(cached);
      throw new Error('Tidak dapat memuat progres.');
    }
  },
  saveProgress: (partial) => request('/api/progress', { method: 'PUT', body: JSON.stringify(partial) }),
  saveAttempt: (attempt) => request('/api/attempts', { method: 'POST', body: JSON.stringify(attempt) }),
  deleteAttempt: (id) => request(`/api/attempts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  toggleBookmark: (questionId) => request('/api/bookmarks/toggle', { method: 'POST', body: JSON.stringify({ questionId }) }),
  savePsikotesLog: (log) => request('/api/psikotes-log', { method: 'POST', body: JSON.stringify(log) }),
  updateTkk: (payload) => request('/api/tkk', { method: 'PUT', body: JSON.stringify(payload) }),
  resetProgress: () => request('/api/reset', { method: 'POST' })
};
