const ACTIVE_SESSION_KEY = 'cat_prep_djp_active_session_v1';
const MAX_SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function saveActiveSession(session) {
  if (!session || !session.kind) return false;
  try {
    const payload = {
      ...session,
      v: 1,
      savedAt: Date.now()
    };
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveSession() {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') {
      clearActiveSession();
      return null;
    }
    if (!['exam', 'study', 'psikotes'].includes(data.kind)) {
      clearActiveSession();
      return null;
    }
    if (!data.savedAt || Date.now() - Number(data.savedAt) > MAX_SESSION_AGE_MS) {
      clearActiveSession();
      return null;
    }
    if ((data.kind === 'exam' || data.kind === 'study') && (!Array.isArray(data.questions) || !data.questions.length)) {
      clearActiveSession();
      return null;
    }
    return data;
  } catch {
    clearActiveSession();
    return null;
  }
}

export function clearActiveSession() {
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatSavedAgo(savedAt) {
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(savedAt || Date.now())) / 1000));
  if (diffSec < 60) return 'baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari lalu`;
}
