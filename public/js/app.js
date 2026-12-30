import { api } from './api.js';
import { generateTiuQuestions } from './generators.js';
import { renderLineChart, renderMasteryBars, renderKraepelinCurve } from './charts.js';
import { mountPsikotesView, launchPsikotesExam } from './psikotes.js';
import { renderStudyHub, launchStudySession } from './study.js';
import { renderPejuangAsnHub, pickStratifiedPejuang } from './pejuang_asn.js';
import { saveActiveSession, loadActiveSession, clearActiveSession, formatSavedAgo } from './session.js';

const CAT_LABELS = {
  TWK: 'TWK',
  TIU: 'TIU',
  TKP: 'TKP',
  SKB_IT: 'SKB IT',
  SKB_KEBIJAKAN: 'SKB Kebijakan & DJP'
};
const CAT_BADGE = {
  TWK: 'badge-twk',
  TIU: 'badge-tiu',
  TKP: 'badge-tkp',
  SKB_IT: 'badge-skb',
  SKB_KEBIJAKAN: 'badge-skb'
};
const KEYS = ['A', 'B', 'C', 'D', 'E'];

const VIEW_HEADERS = {
  dashboard: ['Dashboard Persiapan', 'Kementerian Keuangan — Direktorat Jenderal Pajak (PENG-1/PANREK/2026)'],
  learn: ['Mode Belajar SKD & SKB', 'Pelajari materi & bank soal per sub-topik tanpa timer, tandai penguasaan, dan uji cepat'],
  tryout: ['Simulasi CAT BKN', 'Format ujian realistis dengan timer, ragu-ragu, dan navigasi nomor soal'],
  pejuang: ['Tes & Materi Pejuang ASN', 'Bank soal terverifikasi + Rangkuman Lengkap TWK, TIU & TKP (KepmenPANRB 674/2026)'],
  drill: ['Latihan Fokus', 'Perdalam sub-topik lemah, ulangi soal salah, atau pelajari soal ditandai'],
  psikotes: ['Lab Psikotes', 'Komponen 30% SKB (menggugurkan): Kraepelin/Pauli & Tes Kecermatan'],
  tkk: ['Kesiapan TKK', 'Komponen 20% SKB (menggugurkan): Tes Kesehatan & Kebugaran'],
  materi: ['Ringkasan Materi', 'Cheat sheet terstruktur untuk SKD, SKB IT, Kebijakan Publik & DJP'],
  bank: ['Bank Soal & Editor', 'Jelajahi seluruh soal, tambah soal FR pribadi, atau impor/ekspor JSON'],
  history: ['Riwayat & Analitik', 'Pantau tren skor Try Out dan buka ulang pembahasan kapan saja']
};

const TKK_CHECKLIST_ITEMS = [
  { id: 'med_tensi', group: 'Kesehatan', text: 'Cek tekanan darah rutin (target normal ~110–129 / 70–84 mmHg)' },
  { id: 'med_bmi', group: 'Kesehatan', text: 'Pantau Indeks Massa Tubuh (BMI) ideal pada rentang 18,5 – 24,9' },
  { id: 'med_mata', group: 'Kesehatan', text: 'Pemeriksaan tajam penglihatan (minus/silinder) & tes buta warna (Ishihara)' },
  { id: 'med_gigi', group: 'Kesehatan', text: 'Pemeriksaan & perawatan gigi (tambal/scaling bila perlu)' },
  { id: 'med_lab', group: 'Kesehatan', text: 'Cek lab darah lengkap, gula darah puasa, kolesterol, fungsi hati/ginjal & urine' },
  { id: 'med_tidur', group: 'Kesehatan', text: 'Pola tidur 7–8 jam teratur, kurangi begadang & kafein berlebih H-7 tes' },
  { id: 'fit_lari', group: 'Kebugaran', text: 'Latihan lari 12 menit (Cooper Test) minimal 3× seminggu (target ≥ 2.400 m)' },
  { id: 'fit_push', group: 'Kebugaran', text: 'Latihan push-up 1 menit progresif (target pria ≥ 30, wanita ≥ 20)' },
  { id: 'fit_sit', group: 'Kebugaran', text: 'Latihan sit-up 1 menit progresif (target ≥ 30 repetisi)' },
  { id: 'fit_shuttle', group: 'Kebugaran', text: 'Latihan kelincahan shuttle run 4×10m & peregangan dinamis' }
];

const state = {
  meta: null,
  questions: [],
  materi: [],
  progress: null,
  activeView: 'dashboard',
  cleanupView: null,
  exam: null,
  lastReport: null,
  drillConfig: {
    mode: 'pool',
    category: 'ALL',
    topic: 'ALL',
    difficulty: 'ALL',
    count: 10,
    instant: true
  },
  strictMode: false,
  studyState: { track: 'skd', category: 'ALL', filter: 'unmastered' },
  pejuang: {
    loaded: false,
    loading: false,
    meta: null,
    questions: [],
    materi: [],
    tab: 'tryout',
    studyCat: 'ALL',
    studyFilter: 'unmastered',
    materiFilter: 'ALL',
    materiSearch: '',
    drillCat: 'ALL',
    drillTopic: 'ALL',
    drillMode: 'pool',
    drillCount: 15,
    drillInstant: true
  },
  historyFilter: 'all',
  bankFilter: { search: '', category: 'ALL', source: 'ALL', difficulty: 'ALL' },
  materiFilter: 'ALL'
};

// ===== UTILS =====
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRichBlock(text) {
  const raw = String(text ?? '');
  if (!raw) return '';
  // Split around fenced code blocks first so preformatted code is never wrapped in <p>
  const parts = [];
  const codeRe = /```(\w+)?\n([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = codeRe.exec(raw)) !== null) {
    if (m.index > last) {
      parts.push({ type: 'text', val: raw.slice(last, m.index) });
    }
    parts.push({ type: 'code', val: m[2].trim() });
    last = m.index + m[0].length;
  }
  if (last < raw.length) parts.push({ type: 'text', val: raw.slice(last) });

  return parts.map((p) => {
    if (p.type === 'code') return `<pre><code>${esc(p.val)}</code></pre>`;
    return p.val
      .split(/\n{2,}/)
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => `<p class="rich-p">${renderInline(para)}</p>`)
      .join('');
  }).join('');
}

function renderStem(text) {
  return renderRichBlock(text);
}

function renderInline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function daysUntil(dateStr) {
  const target = new Date(`${dateStr}T00:00:00+07:00`);
  const now = new Date();
  const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  return diff;
}

function calcStreak(studyDays = []) {
  if (!studyDays.length) return 0;
  const set = new Set(studyDays);
  let streak = 0;
  const d = new Date();
  for (let i = 0; i < 365; i++) {
    const iso = d.toLocaleDateString('en-CA');
    if (set.has(iso)) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else if (i === 0) {
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function toast(msg) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function openModal(html) {
  const bd = document.getElementById('modalBackdrop');
  const card = document.getElementById('modalCard');
  card.style.width = '';
  card.innerHTML = html;
  bd.classList.remove('hidden');
  return card;
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
  document.getElementById('modalCard').style.width = '';
}

function computeTopicMastery() {
  const map = new Map();
  for (const att of state.progress.attempts || []) {
    for (const out of att.questionOutcomes || []) {
      const key = `${CAT_LABELS[out.category] || out.category} · ${out.topic || 'Umum'}`;
      if (!map.has(key)) map.set(key, { label: key, category: out.category, topic: out.topic, correct: 0, total: 0, earned: 0, maxPts: 0 });
      const rec = map.get(key);
      rec.total++;
      rec.maxPts += 5;
      rec.earned += out.score ?? (out.isCorrect ? 5 : 0);
      if (out.isCorrect) rec.correct++;
    }
  }
  return [...map.values()]
    .map((r) => {
      const isTkp = r.category === 'TKP';
      return {
        ...r,
        pct: isTkp ? (r.maxPts ? (r.earned / r.maxPts) * 100 : 0) : (r.total ? (r.correct / r.total) * 100 : 0),
        detail: isTkp ? `${r.earned}/${r.maxPts} pt` : `${r.correct}/${r.total}`
      };
    })
    .sort((a, b) => a.pct - b.pct);
}

function isSkdFullType(t) {
  return t === 'skd_full' || t === 'skd_hots' || t === 'pejuang_skd_full';
}

function isSkdMiniType(t) {
  return t === 'skd_mini' || t === 'pejuang_skd_mini';
}

function isSkdType(t) {
  return isSkdFullType(t) || isSkdMiniType(t);
}

function getLatestSkdScore() {
  const skd = (state.progress.attempts || []).find((a) => isSkdType(a.type));
  if (!skd) return null;
  if (isSkdFullType(skd.type)) return skd.summary.totalScore;
  // Normalize mini to 550 scale for estimator
  return Math.round((skd.summary.totalScore / Math.max(1, skd.summary.maxScore)) * 550);
}

function getLatestSkbPct() {
  const skb = (state.progress.attempts || []).find((a) => String(a.type).startsWith('skb_'));
  if (!skb) return null;
  return skb.summary.pct;
}

function evaluateSkdPass(scores, jalur = 'umum') {
  const { twk, tiu, tkp } = scores;
  const total = twk + tiu + tkp;
  if (jalur === 'cumlaude') {
    const pass = total >= 311 && tiu >= 85;
    return { pass, detail: `Cumlaude: Total ${total}/311, TIU ${tiu}/85` };
  }
  if (jalur === 'disabilitas') {
    const pass = total >= 286 && tiu >= 60;
    return { pass, detail: `Disabilitas/Papua: Total ${total}/286, TIU ${tiu}/60` };
  }
  const pass = twk >= 65 && tiu >= 80 && tkp >= 166;
  return { pass, detail: `TWK ${twk}/65 · TIU ${tiu}/80 · TKP ${tkp}/166` };
}

function pickByCategory(cat, count, excludeIds = new Set()) {
  const pool = state.questions.filter((q) => q.category === cat && !excludeIds.has(q.id));
  return shuffle(pool).slice(0, count);
}

// ===== BOOT =====
async function init() {
  bindShellEvents();
  try {
    const meta = await api.getMeta();
    const [qRes, mRes, progress] = await Promise.all([
      api.getQuestions('ALL'),
      api.getMateri(),
      api.getProgress()
    ]);
    state.meta = meta;
    state.questions = qRes.questions;
    state.materi = mRes.modules;
    state.progress = progress;
    applyTheme(progress.profile?.theme || 'light');
    updateChrome();
    navigate('dashboard');
    checkAndRestoreActiveSession();
  } catch (err) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="card">
        <h3 class="card-title" style="color:var(--red);">Gagal memuat data aplikasi</h3>
        <p class="muted small mt-1">${esc(err.message)}. Pastikan server Node.js berjalan dengan <code>npm start</code>.</p>
      </div>`;
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀' : '☾';
}

function updateChrome() {
  const skdDate = state.meta?.formation?.jadwal?.find((j) => j.key === 'skd')?.start || '2027-02-02';
  const d = daysUntil(skdDate);
  const cdEl = document.getElementById('cdDays');
  if (cdEl) cdEl.textContent = d > 0 ? `${d} hari lagi` : d === 0 ? 'Hari ini!' : 'Berlangsung';
  const streakEl = document.getElementById('streakCount');
  if (streakEl) streakEl.textContent = `${calcStreak(state.progress?.studyDays)} hari`;
}

function openSidebar() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebarBackdrop')?.classList.remove('hidden');
}

function closeSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebarBackdrop')?.classList.add('hidden');
}

function bindShellEvents() {
  document.querySelectorAll('#navList .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeSidebar();
      navigate(btn.dataset.view);
    });
  });
  document.getElementById('openSidebarBtn').addEventListener('click', openSidebar);
  document.getElementById('closeSidebarBtn').addEventListener('click', closeSidebar);
  document.getElementById('sidebarBackdrop')?.addEventListener('click', closeSidebar);
  document.getElementById('quickStartBtn').addEventListener('click', () => navigate('tryout'));
  document.getElementById('themeToggle').addEventListener('click', async () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    if (state.progress) {
      state.progress.profile.theme = next;
      try { await api.saveProgress({ profile: state.progress.profile }); } catch { /* ignore */ }
    }
  });
  document.getElementById('modalBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modalBackdrop') closeModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modalOpen = !document.getElementById('modalBackdrop').classList.contains('hidden');
    if (modalOpen) {
      closeModal();
      return;
    }
    if (document.getElementById('sidebar')?.classList.contains('open')) {
      closeSidebar();
    }
  });
}

function navigate(view) {
  if (typeof state.cleanupView === 'function') {
    state.cleanupView();
    state.cleanupView = null;
  }
  state.activeView = view;
  document.querySelectorAll('#navList .nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const [title, subtitle] = VIEW_HEADERS[view] || VIEW_HEADERS.dashboard;
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;

  const container = document.getElementById('viewContainer');
  if (view === 'dashboard') renderDashboard(container);
  else if (view === 'learn') renderLearnView(container);
  else if (view === 'tryout') renderTryoutHub(container);
  else if (view === 'pejuang') renderPejuangView(container);
  else if (view === 'drill') renderDrillHub(container);
  else if (view === 'psikotes') {
    state.cleanupView = mountPsikotesView(container, {
      progress: state.progress,
      strictMode: state.strictMode,
      onStrictChange: (val) => { state.strictMode = val; },
      onStartTest: (kind, config, strict) => startPsikotes(kind, config, strict),
      onViewLog: (log) => openPsikotesReportModal(log, {
        onRetry: () => {
          const isKr = !String(log.type).startsWith('Kecermatan');
          startPsikotes(
            isKr ? 'kraepelin' : 'kecermatan',
            isKr ? { cols: log.columns || 8, secPerCol: log.secPerCol || 20 } : { duration: log.secPerCol || 60, mode: log.mode || 'symbols' },
            Boolean(state.strictMode)
          );
        }
      }),
      onDeleteLog: async (id) => {
        try {
          const res = await api.deletePsikotesLog(id);
          state.progress.psikotesLogs = res.psikotesLogs;
          toast('Riwayat psikotes dihapus.');
        } catch (err) {
          toast(`Gagal menghapus riwayat: ${err.message}`);
        }
      }
    });
  } else if (view === 'tkk') renderTkkView(container);
  else if (view === 'materi') renderMateriView(container);
  else if (view === 'bank') renderBankView(container);
  else if (view === 'history') renderHistoryView(container);
}

// ===== 1. DASHBOARD =====
function renderDashboard(container) {
  const f = state.meta.formation;
  const attempts = state.progress.attempts || [];
  const psiLogs = state.progress.psikotesLogs || [];
  const skdAttempts = attempts.filter((a) => isSkdType(a.type));
  const skbAttempts = attempts.filter((a) => String(a.type).startsWith('skb_'));
  const drillAttempts = attempts.filter((a) => String(a.type).startsWith('drill_') || (String(a.type).startsWith('pejuang_') && !isSkdType(a.type)));
  const latestSkd = getLatestSkdScore();
  const latestSkb = getLatestSkbPct();
  const doneChecks = TKK_CHECKLIST_ITEMS.filter((i) => state.progress.tkk?.checklist?.[i.id]).length;
  const tkkPct = Math.round((doneChecks / TKK_CHECKLIST_ITEMS.length) * 100);
  const weakTopics = computeTopicMastery().filter((t) => t.total >= 2).slice(0, 5);
  const wrongCount = (state.progress.wrongIds || []).length;
  const bmCount = (state.progress.bookmarks || []).length;

  const calcSkd = latestSkd ?? 380;
  const calcSkbCat = latestSkb ?? 72;
  const calcPsi = 78;
  const calcTkk = 80;
  const savedSession = loadActiveSession();
  const resumeBannerHtml = savedSession ? (() => {
    let detailTxt = '';
    if (savedSession.kind === 'exam') {
      const total = savedSession.questions?.length || 0;
      const ans = Array.isArray(savedSession.answers) ? savedSession.answers.filter((a) => a !== null).length : 0;
      detailTxt = `Dijawab ${ans}/${total} soal · Sisa waktu ${formatClock(savedSession.leftSec || 0)}${savedSession.strict ? ' · Mode Ketat' : ''}`;
    } else if (savedSession.kind === 'study') {
      const total = savedSession.questions?.length || 0;
      detailTxt = `Mode Belajar · Soal ${(savedSession.idx || 0) + 1}/${total}`;
    } else if (savedSession.kind === 'psikotes') {
      detailTxt = `Psikotes · Sisa waktu ${formatClock(savedSession.totalLeftSec || 0)}`;
    }
    return `
      <section class="resume-banner mb-2" id="resumeBanner">
        <div class="resume-banner-info">
          <div class="flex-center flex-wrap gap-2 mb-1">
            <span class="badge badge-warn">SESI TERTUNDA</span>
            <span class="xs muted">Disimpan ${esc(formatSavedAgo(savedSession.savedAt))}</span>
          </div>
          <strong style="font-size:0.98rem;">${esc(savedSession.title || 'Sesi Latihan')}</strong>
          <div class="small muted mt-1">${esc(detailTxt)}</div>
        </div>
        <div class="resume-banner-actions">
          <button class="btn btn-gold" id="resumeBannerGoBtn">Lanjutkan Sesi</button>
          <button class="btn btn-danger btn-sm" id="resumeBannerDelBtn">Hapus Sesi</button>
        </div>
      </section>
    `;
  })() : '';

  container.innerHTML = `
    ${resumeBannerHtml}
    <section class="hero-banner">
      <div>
        <div class="hero-kicker">Target Resmi · Kode ${esc(f.kode)}</div>
        <h2>${esc(f.jabatan)}</h2>
        <p>${esc(f.instansi)} — <strong>${esc(f.unit)}</strong>. Persiapan terpadu SKD (40%) + SKB CAT BKN (50% dari SKB) + Psikotes (30%, menggugurkan) + TKK (20%, menggugurkan).</p>
        <div class="hero-meta">
          <span>👥 Kuota: <strong>${f.kuota} orang</strong> (Umum)</span>
          <span>📚 Bank Soal: <strong>${state.questions.length} kurasi + generator TIU tak terbatas</strong></span>
          <span>⚖️ NAB Umum: <strong>TWK 65 · TIU 80 · TKP 166</strong></span>
        </div>
      </div>
      <div class="hero-actions">
        <button class="btn btn-gold" id="heroStartSkd">Mulai SKD Penuh (110)</button>
        <button class="btn btn-secondary" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.28);" id="heroStartSkb">Simulasi SKB DJP (60)</button>
      </div>
    </section>

    <section class="grid-4 mt-3">
      <div class="kpi-card">
        <div class="kpi-label">Total Sesi Selesai</div>
        <div class="kpi-value">${attempts.length + psiLogs.length}</div>
        <div class="kpi-sub">${skdAttempts.length} SKD · ${skbAttempts.length} SKB · ${drillAttempts.length} Latihan · ${psiLogs.length} Psikotes</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Estimasi SKD Terakhir</div>
        <div class="kpi-value" style="color:${latestSkd ? (latestSkd >= 400 ? 'var(--green)' : 'var(--amber)') : 'var(--text-soft)'};">${latestSkd ?? '—'}<span class="xs soft"> /550</span></div>
        <div class="kpi-sub">Target pribadi: ${state.progress.profile.targetSkd}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Skor SKB Terakhir</div>
        <div class="kpi-value" style="color:${latestSkb !== null ? (latestSkb >= 75 ? 'var(--green)' : 'var(--amber)') : 'var(--text-soft)'};">${latestSkb !== null ? `${latestSkb}%` : '—'}</div>
        <div class="kpi-sub">Target pribadi: ${state.progress.profile.targetSkb}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Kesiapan TKK &amp; Review</div>
        <div class="kpi-value">${tkkPct}%</div>
        <div class="kpi-sub">${wrongCount} soal salah · ${bmCount} ditandai</div>
      </div>
    </section>

    <section class="grid-asym mt-3">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Kalkulator Integrasi Nilai Akhir (40% SKD + 60% SKB)</h3>
            <p class="card-desc">Sesuai PermenPANRB 18/2026 &amp; PENG-1/PANREK/2026 untuk memetakan peluang peringkat 74 besar.</p>
          </div>
          <span class="badge badge-skb" id="calcFinalBadge">Estimasi: —</span>
        </div>
        <div class="calc-row">
          <span class="small"><strong>SKD</strong> (0–550) · bobot 40%</span>
          <input type="range" id="calcSkd" min="250" max="550" value="${calcSkd}" />
          <span class="calc-val" id="calcSkdVal">${calcSkd}</span>
        </div>
        <div class="calc-row">
          <span class="small"><strong>SKB CAT</strong> (0–100) · 50% SKB</span>
          <input type="range" id="calcSkbCat" min="0" max="100" value="${calcSkbCat}" />
          <span class="calc-val" id="calcSkbCatVal">${calcSkbCat}</span>
        </div>
        <div class="calc-row">
          <span class="small"><strong>Psikotes</strong> (0–100) · 30% SKB</span>
          <input type="range" id="calcPsi" min="0" max="100" value="${calcPsi}" />
          <span class="calc-val" id="calcPsiVal">${calcPsi}</span>
        </div>
        <div class="calc-row">
          <span class="small"><strong>TKK</strong> (0–100) · 20% SKB</span>
          <input type="range" id="calcTkk" min="0" max="100" value="${calcTkk}" />
          <span class="calc-val" id="calcTkkVal">${calcTkk}</span>
        </div>
        <div class="explain-box mt-2" id="calcSummaryBox"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Roadmap Jadwal Kemenkeu 2026</h3>
            <p class="card-desc">Mengacu PENG-1/PANREK/2026 (dapat berubah sesuai sscasn.bkn.go.id)</p>
          </div>
        </div>
        <div class="timeline">
          ${f.jadwal.map((j) => {
            const d = daysUntil(j.start);
            const endDiff = daysUntil(j.end);
            const statusText = endDiff < 0 ? 'Selesai' : (d > 0 ? `H-${d}` : 'Aktif');
            return `<div class="timeline-item ${d > 0 && d <= 50 ? 'upcoming' : ''}">
              <span class="tl-dot"></span>
              <div>
                <div class="tl-label">${esc(j.label)}</div>
                <div class="tl-date">${j.start} s.d. ${j.end}</div>
              </div>
              <div class="tl-days">${statusText}</div>
            </div>`;
          }).join('')}
        </div>
      </div>
    </section>

    <section class="grid-2 mt-3">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Fokus Perbaikan Hari Ini</h3>
            <p class="card-desc">Sub-topik dengan akurasi terendah dari latihan &amp; try out Anda.</p>
          </div>
          ${wrongCount ? `<button class="btn btn-sm btn-danger" id="dashRetryWrong">Ulangi ${wrongCount} Salah</button>` : ''}
        </div>
        ${weakTopics.length ? renderMasteryBars(weakTopics) : `<p class="muted small">Selesaikan 1 simulasi mini atau latihan fokus untuk memunculkan rekomendasi topik lemah otomatis.</p>`}
        <div class="flex flex-wrap gap-2 mt-3">
          <button class="btn btn-sm btn-primary" id="dashLearnSkd">Mode Belajar SKD →</button>
          <button class="btn btn-sm btn-primary" id="dashLearnSkb">Mode Belajar SKB →</button>
          <button class="btn btn-sm btn-gold" id="dashGoPejuang">Tes Pejuang ASN →</button>
          <button class="btn btn-sm btn-secondary" id="dashGoDrill">Latihan Fokus →</button>
          ${bmCount ? `<button class="btn btn-sm btn-secondary" id="dashOpenBm">Buka ${bmCount} Bookmark</button>` : ''}
          <button class="btn btn-sm btn-secondary" id="dashGoPsi">Latih Kraepelin →</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Aktivitas Terakhir</h3>
            <p class="card-desc">Ringkasan 5 sesi try out atau latihan terbaru.</p>
          </div>
          <button class="btn btn-sm btn-ghost" id="dashAllHistory">Semua →</button>
        </div>
        ${attempts.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Sesi</th><th>Skor</th><th>Status</th><th></th></tr></thead>
          <tbody>${attempts.slice(0, 5).map((a) => `<tr>
            <td><strong>${esc(a.title)}</strong><div class="xs muted">${new Date(a.createdAt).toLocaleDateString('id-ID')}</div></td>
            <td class="mono"><strong>${esc(a.summary.displayScore)}</strong></td>
            <td>${a.summary.pass === true ? '<span class="badge badge-pass">Lulus</span>' : a.summary.pass === false ? '<span class="badge badge-fail">Belum</span>' : '<span class="badge">Latihan</span>'}</td>
            <td><button class="btn btn-sm btn-ghost" data-open-att="${esc(a.id)}">Pembahasan</button></td>
          </tr>`).join('')}</tbody>
        </table></div>` : `<p class="muted small">Belum ada riwayat pengerjaan. Klik <strong>Mulai SKD Penuh</strong> atau <strong>Latihan Fokus</strong> untuk memulai!</p>`}
      </div>
    </section>
  `;

  function updateCalc() {
    const skd = Number(container.querySelector('#calcSkd').value);
    const skbCat = Number(container.querySelector('#calcSkbCat').value);
    const psi = Number(container.querySelector('#calcPsi').value);
    const tkk = Number(container.querySelector('#calcTkk').value);
    container.querySelector('#calcSkdVal').textContent = skd;
    container.querySelector('#calcSkbCatVal').textContent = skbCat;
    container.querySelector('#calcPsiVal').textContent = psi;
    container.querySelector('#calcTkkVal').textContent = tkk;

    const skdNorm = (skd / 550) * 100;
    const skbTotal = skbCat * 0.5 + psi * 0.3 + tkk * 0.2;
    const finalScore = skdNorm * 0.4 + skbTotal * 0.6;
    container.querySelector('#calcFinalBadge').textContent = `Nilai Akhir: ${finalScore.toFixed(2)}`;
    container.querySelector('#calcSummaryBox').innerHTML = `
      <strong>Rincian Pembobotan</strong>
      SKD terkonversi: <code class="mono">${skdNorm.toFixed(2)}</code> × 40% = <strong>${(skdNorm * 0.4).toFixed(2)}</strong> &nbsp;|&nbsp;
      SKB gabungan: <code class="mono">${skbTotal.toFixed(2)}</code> × 60% = <strong>${(skbTotal * 0.6).toFixed(2)}</strong> &nbsp;→&nbsp;
      <strong>Total Estimasi: ${finalScore.toFixed(2)} / 100</strong>.
      <div class="xs muted mt-1">Catatan: Setiap 10 poin kenaikan pada SKB CAT memberi dampak ±0,30 poin ke Nilai Akhir — setara ±4,1 poin SKD!</div>
    `;
  }
  ['#calcSkd', '#calcSkbCat', '#calcPsi', '#calcTkk'].forEach((sel) => container.querySelector(sel).addEventListener('input', updateCalc));
  updateCalc();

  container.querySelector('#resumeBannerGoBtn')?.addEventListener('click', () => {
    const saved = loadActiveSession();
    if (saved) restoreActiveSession(saved, { forcePaused: true });
    else renderDashboard(container);
  });
  container.querySelector('#resumeBannerDelBtn')?.addEventListener('click', () => {
    const card = openModal(`
      <h3 class="card-title">Hapus sesi tersimpan?</h3>
      <p class="small muted mt-1">Progres sesi yang belum dikirim akan dihapus permanen. Riwayat try out sebelumnya tetap aman.</p>
      <div class="flex-between mt-3">
        <button class="btn btn-secondary" id="mCancel">Batal</button>
        <button class="btn btn-danger" id="mDelSes">Ya, Hapus Sesi</button>
      </div>
    `);
    card.querySelector('#mCancel').onclick = closeModal;
    card.querySelector('#mDelSes').onclick = () => {
      clearActiveSession();
      closeModal();
      toast('Sesi tersimpan dihapus.');
      renderDashboard(container);
    };
  });
  container.querySelector('#heroStartSkd').addEventListener('click', () => startPreset('skd_full'));
  container.querySelector('#heroStartSkb').addEventListener('click', () => startPreset('skb_60'));
  container.querySelector('#dashLearnSkd').addEventListener('click', () => {
    state.studyState.track = 'skd';
    state.studyState.category = 'ALL';
    navigate('learn');
  });
  container.querySelector('#dashLearnSkb').addEventListener('click', () => {
    state.studyState.track = 'skb';
    state.studyState.category = 'ALL';
    navigate('learn');
  });
  container.querySelector('#dashGoPejuang')?.addEventListener('click', () => navigate('pejuang'));
  container.querySelector('#dashGoDrill').addEventListener('click', () => navigate('drill'));
  container.querySelector('#dashGoPsi').addEventListener('click', () => navigate('psikotes'));
  container.querySelector('#dashAllHistory').addEventListener('click', () => navigate('history'));
  container.querySelector('#dashRetryWrong')?.addEventListener('click', () => {
    state.drillConfig.mode = 'wrong';
    navigate('drill');
  });
  container.querySelector('#dashOpenBm')?.addEventListener('click', () => {
    state.drillConfig.mode = 'bookmark';
    navigate('drill');
  });
  container.querySelectorAll('[data-open-att]').forEach((b) => {
    b.addEventListener('click', () => {
      const att = attempts.find((x) => x.id === b.dataset.openAtt);
      if (att) openReportModal(att);
    });
  });
}

// ===== 1B. MODE BELAJAR SKD & SKB =====
async function persistStudyStatus(questionId, mode) {
  const masteredSet = new Set(state.progress.masteredIds || []);
  const wrongSet = new Set(state.progress.wrongIds || []);
  if (mode === 'mastered') {
    masteredSet.add(questionId);
    wrongSet.delete(questionId);
  } else if (mode === 'review') {
    wrongSet.add(questionId);
    masteredSet.delete(questionId);
  } else {
    masteredSet.delete(questionId);
    wrongSet.delete(questionId);
  }
  const studyDays = Array.isArray(state.progress.studyDays) ? [...state.progress.studyDays] : [];
  const today = new Date().toLocaleDateString('en-CA');
  if (!studyDays.includes(today)) {
    studyDays.push(today);
    studyDays.sort();
  }
  state.progress.masteredIds = [...masteredSet];
  state.progress.wrongIds = [...wrongSet];
  state.progress.studyDays = studyDays;
  updateChrome();
  try {
    await api.saveProgress({
      masteredIds: state.progress.masteredIds,
      wrongIds: state.progress.wrongIds,
      studyDays: state.progress.studyDays
    });
  } catch (err) {
    toast(`Gagal menyimpan progres belajar: ${err.message}`);
  }
}

function startStudyFromSession(saved) {
  if (typeof state.cleanupView === 'function') {
    state.cleanupView();
    state.cleanupView = null;
  }
  const onClose = () => {
    state.cleanupView = null;
    navigate(state.activeView);
  };
  state.cleanupView = launchStudySession({
    title: saved.title || 'Mode Belajar',
    questions: saved.questions || [],
    overlay: document.getElementById('examOverlay'),
    progress: state.progress,
    formationKode: saved.formationKode || state.meta?.formation?.kode || 'JP4291044',
    catLabels: CAT_LABELS,
    catBadge: CAT_BADGE,
    esc,
    renderStem,
    renderInline,
    renderExplain: renderRichBlock,
    openModal,
    closeModal,
    onSetStatus: persistStudyStatus,
    onToggleBookmark: async (qid) => {
      try {
        const res = await api.toggleBookmark(qid);
        state.progress.bookmarks = res.bookmarks;
        toast(res.bookmarked ? 'Soal ditambahkan ke Bookmark' : 'Bookmark dihapus');
      } catch (err) {
        toast(err.message);
      }
    },
    onClose,
    resume: saved,
    onSaveSession: (snap) => saveActiveSession(snap),
    onClearSession: () => clearActiveSession()
  });
}

function restoreActiveSession(saved, { forcePaused = false } = {}) {
  if (!saved) return;
  if (saved.kind === 'exam') {
    let nextLeft = Number(saved.leftSec ?? saved.totalSec ?? 0);
    let startPaused = forcePaused || !saved.strict;
    if (saved.strict && !forcePaused) {
      const elapsedAway = Math.max(0, Math.floor((Date.now() - Number(saved.savedAt || Date.now())) / 1000));
      nextLeft = Math.max(0, nextLeft - elapsedAway);
      startPaused = false;
      if (nextLeft <= 0) {
        const card = openModal(`
          <h3 class="card-title">Waktu Mode Ketat Telah Habis</h3>
          <p class="small muted mt-1">Sesi <strong>${esc(saved.title)}</strong> berjalan selama Anda meninggalkan halaman dan waktu tersisa sudah habis. Hitung nilai dari jawaban tersimpan?</p>
          <div class="flex-between mt-3">
            <button class="btn btn-danger" id="mExpDrop">Hapus Sesi</button>
            <button class="btn btn-gold" id="mExpGrade">Hitung Nilai Tersimpan</button>
          </div>
        `);
        card.querySelector('#mExpDrop').onclick = () => {
          clearActiveSession();
          closeModal();
          renderDashboard(document.getElementById('viewContainer'));
        };
        card.querySelector('#mExpGrade').onclick = () => {
          closeModal();
          launchExam({
            type: saved.type,
            title: saved.title,
            questions: saved.questions,
            durationSec: saved.totalSec,
            instant: Boolean(saved.instant),
            strict: Boolean(saved.strict),
            resume: { ...saved, leftSec: 0, paused: true }
          });
          finishExam();
        };
        return;
      }
    }
    launchExam({
      type: saved.type,
      title: saved.title,
      questions: saved.questions,
      durationSec: saved.totalSec,
      instant: Boolean(saved.instant),
      strict: Boolean(saved.strict),
      resume: { ...saved, leftSec: nextLeft, paused: startPaused }
    });
    toast(saved.strict && !forcePaused ? 'Sesi Mode Ketat dilanjutkan otomatis.' : 'Sesi ujian sebelumnya dipulihkan otomatis!');
    return;
  }
  if (saved.kind === 'study') {
    startStudyFromSession(saved);
    toast('Sesi Mode Belajar dipulihkan otomatis!');
    return;
  }
  if (saved.kind === 'psikotes') {
    let nextLeft = Number(saved.totalLeftSec ?? saved.duration ?? 60);
    let startPaused = forcePaused || !saved.strict;
    if (saved.strict && !forcePaused) {
      const elapsedAway = Math.max(0, Math.floor((Date.now() - Number(saved.savedAt || Date.now())) / 1000));
      nextLeft = Math.max(0, nextLeft - elapsedAway);
      startPaused = false;
    }
    startPsikotes(
      saved.psikotesKind,
      saved.config || {},
      Boolean(saved.strict),
      { ...saved, totalLeftSec: nextLeft, paused: startPaused }
    );
    toast('Sesi Psikotes dipulihkan otomatis!');
  }
}

function checkAndRestoreActiveSession() {
  const saved = loadActiveSession();
  if (!saved) return;
  restoreActiveSession(saved, { forcePaused: false });
}

function renderLearnView(container) {
  renderStudyHub(container, {
    questions: state.questions,
    materi: state.materi,
    progress: state.progress,
    studyState: state.studyState,
    catLabels: CAT_LABELS,
    catBadge: CAT_BADGE,
    esc,
    onStateChange: (patch) => {
      state.studyState = { ...state.studyState, ...patch };
      renderLearnView(container);
    },
    onStartStudy: ({ title, questions }) => {
      if (!questions.length) return toast('Tidak ada soal pada filter ini.');
      if (typeof state.cleanupView === 'function') {
        state.cleanupView();
        state.cleanupView = null;
      }
      state.cleanupView = launchStudySession({
        title,
        questions,
        overlay: document.getElementById('examOverlay'),
        progress: state.progress,
        formationKode: state.meta?.formation?.kode || 'JP4291044',
        catLabels: CAT_LABELS,
        catBadge: CAT_BADGE,
        esc,
        renderStem,
        renderInline,
        renderExplain: renderRichBlock,
        openModal,
        closeModal,
        onSetStatus: persistStudyStatus,
        onToggleBookmark: async (qid) => {
          try {
            const res = await api.toggleBookmark(qid);
            state.progress.bookmarks = res.bookmarks;
            toast(res.bookmarked ? 'Soal ditambahkan ke Bookmark' : 'Bookmark dihapus');
          } catch (err) {
            toast(err.message);
          }
        },
        onClose: () => {
          state.cleanupView = null;
          renderLearnView(container);
        },
        onSaveSession: (snap) => saveActiveSession(snap),
        onClearSession: () => clearActiveSession()
      });
    },
    onQuickDrill: (category, topic) => {
      const pool = shuffle(state.questions.filter((q) => q.category === category && q.topic === topic)).slice(0, 10);
      if (!pool.length) return toast('Tidak ada soal untuk sub-topik ini.');
      launchExam({
        type: 'drill_pool',
        title: `Uji Cepat · ${CAT_LABELS[category] || category} — ${topic}`,
        questions: pool,
        durationSec: Math.max(300, pool.length * 60),
        instant: true,
        strict: Boolean(state.strictMode)
      });
    }
  });
}

// ===== 2. TRY OUT HUB =====
function renderTryoutHub(container) {
  container.innerHTML = `
    <div class="card mb-2">
      <div class="flex-between">
        <div>
          <h3 class="card-title">Pengaturan Simulasi Ujian</h3>
          <p class="card-desc">Jalur NAB digunakan untuk evaluasi lulus/tidak lulus otomatis pada SKD.</p>
        </div>
        <div class="flex-center flex-wrap gap-2">
          <label class="small muted">Jalur:</label>
          <select id="simJalur" style="width:auto;max-width:100%;">
            <option value="umum" ${state.progress.profile.jalur === 'umum' ? 'selected' : ''}>Umum (TWK≥65, TIU≥80, TKP≥166)</option>
            <option value="cumlaude" ${state.progress.profile.jalur === 'cumlaude' ? 'selected' : ''}>Cumlaude (Total≥311, TIU≥85)</option>
            <option value="disabilitas" ${state.progress.profile.jalur === 'disabilitas' ? 'selected' : ''}>Disabilitas/Papua (Total≥286, TIU≥60)</option>
          </select>
          <label class="flex-center small" style="cursor:pointer;white-space:nowrap;">
            <input type="checkbox" id="simStrict" ${state.strictMode ? 'checked' : ''} /> Mode Ketat (tanpa jeda)
          </label>
        </div>
      </div>
    </div>

    <div class="grid-3 mt-2">
      <div class="preset-card featured">
        <span class="badge badge-tiu" style="width:fit-content;">Rekomendasi Utama</span>
        <h3>Try Out SKD Penuh (Standar BKN)</h3>
        <p class="small muted">Komposisi resmi KepmenPANRB 674/2026: 30 TWK + 35 TIU (gabungan kurasi &amp; generator fresh) + 45 TKP.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>110</b><small>Soal</small></div>
          <div class="spec-box"><b>100</b><small>Menit</small></div>
          <div class="spec-box"><b>550</b><small>Skor Maks</small></div>
        </div>
        <button class="btn btn-gold" data-preset="skd_full">Mulai SKD Penuh</button>
      </div>

      <div class="preset-card">
        <span class="badge badge-twk" style="width:fit-content;">Latihan Cepat</span>
        <h3>Try Out SKD Mini (Sprint)</h3>
        <p class="small muted">Ideal untuk pemanasan harian 30 menit: 9 TWK + 10 TIU + 14 TKP dengan estimasi skor terkonversi.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>33</b><small>Soal</small></div>
          <div class="spec-box"><b>30</b><small>Menit</small></div>
          <div class="spec-box"><b>165</b><small>Skor Maks</small></div>
        </div>
        <button class="btn btn-primary" data-preset="skd_mini">Mulai SKD Mini</button>
      </div>

      <div class="preset-card featured">
        <span class="badge badge-skb" style="width:fit-content;">Khusus JP4291044 DJP</span>
        <h3>Try Out SKB CAT BKN (Terpadu)</h3>
        <p class="small muted">Bobot seimbang 50% Teknis IT (SPBE, SQL, Cloud, Cyber/PDP) + 50% Kebijakan, Keuangan Negara &amp; DJP Coretax.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>60</b><small>Soal</small></div>
          <div class="spec-box"><b>60</b><small>Menit</small></div>
          <div class="spec-box"><b>100</b><small>Skor %</small></div>
        </div>
        <button class="btn btn-gold" data-preset="skb_60">Mulai SKB Terpadu (60)</button>
      </div>

      <div class="preset-card">
        <span class="badge badge-twk" style="width:fit-content;">Latihan Cepat · SKB</span>
        <h3>Try Out SKB Mini (Sprint)</h3>
        <p class="small muted">Pemanasan harian 30 menit khusus JP4291044: 15 soal Teknis IT + 15 soal Kebijakan, Fiskal &amp; DJP Coretax.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>30</b><small>Soal</small></div>
          <div class="spec-box"><b>30</b><small>Menit</small></div>
          <div class="spec-box"><b>100</b><small>Skor %</small></div>
        </div>
        <button class="btn btn-primary" data-preset="skb_mini">Mulai SKB Mini</button>
      </div>

      <div class="preset-card featured">
        <span class="badge badge-skb" style="width:fit-content;">Standar CAT BKN</span>
        <h3>Try Out SKB Full (100 Soal)</h3>
        <p class="small muted">Simulasi penuh standar SKB CAT BKN: 50 soal Teknis IT + 50 soal Kebijakan Publik, Fiskal &amp; Perpajakan DJP (mayoritas HOTS).</p>
        <div class="preset-specs">
          <div class="spec-box"><b>100</b><small>Soal</small></div>
          <div class="spec-box"><b>90</b><small>Menit</small></div>
          <div class="spec-box"><b>100</b><small>Skor %</small></div>
        </div>
        <button class="btn btn-primary" data-preset="skb_100">Mulai SKB Full (100)</button>
      </div>

      <div class="preset-card">
        <span class="badge badge-skb" style="width:fit-content;">Spesialis IT</span>
        <h3>Try Out SKB IT &amp; Sistem Informasi</h3>
        <p class="small muted">100 soal acak dari bank B/5457 Pranata Komputer: SPBE &amp; BTIIK, Risiko SPBE, Jaringan/CIDR/VLAN, UML/RPL/WCAG, SQL, Cyber/PDP &amp; Statistika.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>100</b><small>Soal</small></div>
          <div class="spec-box"><b>90</b><small>Menit</small></div>
          <div class="spec-box"><b>100</b><small>Skor %</small></div>
        </div>
        <button class="btn btn-secondary" data-preset="skb_it">Mulai SKB IT (100)</button>
      </div>

      <div class="preset-card">
        <span class="badge badge-tkp" style="width:fit-content;">Spesialis DJP</span>
        <h3>Try Out SKB Kebijakan &amp; Perpajakan</h3>
        <p class="small muted">100 soal acak dari bank B/5457 Analis Kebijakan &amp; Kemenkeu: RIA, Advokasi, ANRI 5/2021, Kearsipan, Perpres 158/2024, PMK 131/2024 &amp; Coretax.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>100</b><small>Soal</small></div>
          <div class="spec-box"><b>90</b><small>Menit</small></div>
          <div class="spec-box"><b>100</b><small>Skor %</small></div>
        </div>
        <button class="btn btn-secondary" data-preset="skb_keb">Mulai SKB Kebijakan (100)</button>
      </div>

      <div class="preset-card featured">
        <span class="badge badge-fail" style="width:fit-content;">Mode Ekstrem · 100% HOTS</span>
        <h3>SKD Neraka (Khusus HOTS)</h3>
        <p class="small muted">30 TWK HOTS + 35 TIU HOTS (kurasi + generator matriks 3×3/tabel/berpapasan) + 45 TKP jebakan tipis 4 vs 5.</p>
        <div class="preset-specs">
          <div class="spec-box"><b>110</b><small>Soal</small></div>
          <div class="spec-box"><b>100</b><small>Menit</small></div>
          <div class="spec-box"><b>550</b><small>Skor Maks</small></div>
        </div>
        <button class="btn btn-danger" data-preset="skd_hots">Mulai SKD HOTS Ekstrem</button>
      </div>

      <div class="preset-card featured" style="border-color:var(--blue);">
        <span class="badge badge-tiu" style="width:fit-content;">Bank Tambahan · 1.675 Soal</span>
        <h3>Try Out SKD Pejuang ASN</h3>
        <p class="small muted">Paket soal &amp; pembahasan Pejuang ASN (Rekap FR Kedinasan 2026, Deret Tabel SVG, Optimasi Biaya, Kecukupan Data &amp; 21 modul rangkuman).</p>
        <div class="preset-specs">
          <div class="spec-box"><b>110</b><small>Soal</small></div>
          <div class="spec-box"><b>100</b><small>Menit</small></div>
          <div class="spec-box"><b>550</b><small>Skor Maks</small></div>
        </div>
        <div class="flex-center gap-2" style="width:100%;">
          <button class="btn btn-primary" style="flex:1;" id="tryoutStartPaBtn">Mulai SKD Pejuang ASN</button>
          <button class="btn btn-secondary" id="tryoutOpenPaHubBtn">Buka Hub</button>
        </div>
      </div>
    </div>

    <div class="card mt-3">
      <h3 class="card-title">Pintasan Keyboard di Dalam Simulasi CAT</h3>
      <div class="flex flex-wrap gap-2 mt-2 small muted">
        <span><code>A</code>–<code>E</code> atau <code>1</code>–<code>5</code> Pilih jawaban</span> ·
        <span><code>←</code> / <code>→</code> Pindah soal</span> ·
        <span><code>R</code> Tandai Ragu-ragu</span> ·
        <span><code>B</code> Simpan Bookmark</span>
      </div>
    </div>
  `;

  container.querySelector('#simJalur').addEventListener('change', async (e) => {
    state.progress.profile.jalur = e.target.value;
    try { await api.saveProgress({ profile: state.progress.profile }); } catch { /* ignore */ }
  });

  container.querySelector('#simStrict').addEventListener('change', (e) => {
    state.strictMode = e.target.checked;
  });

  container.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const strict = Boolean(state.strictMode);
      startPreset(btn.dataset.preset, { strict });
    });
  });

  container.querySelector('#tryoutStartPaBtn')?.addEventListener('click', () => startPejuangPreset('pejuang_skd_full', { strict: Boolean(state.strictMode) }));
  container.querySelector('#tryoutOpenPaHubBtn')?.addEventListener('click', () => navigate('pejuang'));
}

// ===== 2B. PEJUANG ASN HUB =====
async function ensurePejuangData() {
  if (state.pejuang.loaded) return true;
  if (state.pejuang.loading) return false;
  state.pejuang.loading = true;
  try {
    const [meta, mRes, qRes] = await Promise.all([
      api.getPejuangAsnMeta(),
      api.getPejuangAsnMateri(),
      api.getAllPejuangAsnQuestions()
    ]);
    state.pejuang.meta = meta || {};
    state.pejuang.materi = Array.isArray(mRes?.modules) ? mRes.modules : [];
    state.pejuang.questions = Array.isArray(qRes?.questions) ? qRes.questions : [];
    state.pejuang.loaded = true;
    return true;
  } catch (err) {
    toast(`Gagal memuat paket Pejuang ASN: ${err.message}`);
    return false;
  } finally {
    state.pejuang.loading = false;
  }
}

async function startPejuangPreset(presetKey, { strict = false } = {}) {
  const ok = await ensurePejuangData();
  if (!ok || !state.pejuang.questions.length) {
    toast('Bank soal Pejuang ASN belum tersedia.');
    return;
  }
  const pool = state.pejuang.questions;
  let questions = [];
  let title = '';
  let durationSec = 0;

  if (presetKey === 'pejuang_skd_full') {
    const twk = pickStratifiedPejuang(pool, 'TWK', 30);
    const tiu = pickStratifiedPejuang(pool, 'TIU', 35);
    const tkp = pickStratifiedPejuang(pool, 'TKP', 45);
    questions = [...twk, ...tiu, ...tkp];
    title = 'Try Out SKD Pejuang ASN (Penuh 110 Soal)';
    durationSec = 100 * 60;
  } else if (presetKey === 'pejuang_skd_mini') {
    const twk = pickStratifiedPejuang(pool, 'TWK', 9);
    const tiu = pickStratifiedPejuang(pool, 'TIU', 10);
    const tkp = pickStratifiedPejuang(pool, 'TKP', 14);
    questions = [...twk, ...tiu, ...tkp];
    title = 'Try Out SKD Pejuang ASN Mini (Sprint 30 mnt)';
    durationSec = 30 * 60;
  } else if (presetKey === 'pejuang_twk') {
    questions = pickStratifiedPejuang(pool, 'TWK', 30);
    title = 'Try Out Fokus TWK — Pejuang ASN (30 Soal)';
    durationSec = 30 * 60;
  } else if (presetKey === 'pejuang_tiu') {
    questions = pickStratifiedPejuang(pool, 'TIU', 35);
    title = 'Try Out Fokus TIU — Pejuang ASN (35 Soal)';
    durationSec = 35 * 60;
  } else if (presetKey === 'pejuang_tkp') {
    questions = pickStratifiedPejuang(pool, 'TKP', 45);
    title = 'Try Out Fokus TKP — Pejuang ASN (45 Soal)';
    durationSec = 35 * 60;
  }

  if (!questions.length) return toast('Soal untuk preset ini tidak ditemukan.');
  launchExam({ type: presetKey, title, questions, durationSec, instant: false, strict });
}

async function renderPejuangView(container) {
  if (!state.pejuang.loaded) {
    container.innerHTML = `
      <div class="card">
        <h3 class="card-title">Memuat Paket Pejuang ASN…</h3>
        <p class="small muted mt-1">Menyiapkan bank soal terverifikasi TWK, TIU, TKP &amp; 21 modul rangkuman materi.</p>
      </div>`;
    const ok = await ensurePejuangData();
    if (state.activeView !== 'pejuang') return;
    if (!ok) {
      container.innerHTML = `
        <div class="card">
          <h3 class="card-title" style="color:var(--red);">Gagal memuat data Pejuang ASN</h3>
          <p class="small muted mt-1">Pastikan server berjalan dan file <code>data/pejuang_asn/*.json</code> tersedia.</p>
        </div>`;
      return;
    }
  }

  const cleanup = renderPejuangAsnHub(container, {
    pejuangState: state.pejuang,
    progress: state.progress,
    strictMode: Boolean(state.strictMode),
    catLabels: CAT_LABELS,
    catBadge: CAT_BADGE,
    esc,
    onJalurChange: async (jalur) => {
      state.progress.profile.jalur = jalur;
      try { await api.saveProgress({ profile: state.progress.profile }); } catch { /* ignore */ }
    },
    onStrictChange: (val) => {
      state.strictMode = val;
    },
    onStateChange: (patch) => {
      state.pejuang = { ...state.pejuang, ...patch };
      renderPejuangView(container);
    },
    onStartPreset: (key) => startPejuangPreset(key, { strict: Boolean(state.strictMode) }),
    onStartDrill: ({ title, questions, instant }) => {
      launchExam({
        type: 'pejuang_drill',
        title,
        questions,
        durationSec: Math.max(300, questions.length * 60),
        instant,
        strict: Boolean(state.strictMode)
      });
    },
    onStartStudy: ({ title, questions }) => {
      if (!questions.length) return toast('Tidak ada soal pada filter ini.');
      if (typeof state.cleanupView === 'function') {
        state.cleanupView();
        state.cleanupView = null;
      }
      state.cleanupView = launchStudySession({
        title,
        questions,
        overlay: document.getElementById('examOverlay'),
        progress: state.progress,
        formationKode: 'PEJUANG-ASN',
        catLabels: CAT_LABELS,
        catBadge: CAT_BADGE,
        esc,
        renderStem,
        renderInline,
        renderExplain: renderRichBlock,
        openModal,
        closeModal,
        onSetStatus: persistStudyStatus,
        onToggleBookmark: async (qid) => {
          try {
            const res = await api.toggleBookmark(qid);
            state.progress.bookmarks = res.bookmarks;
            toast(res.bookmarked ? 'Soal ditambahkan ke Bookmark' : 'Bookmark dihapus');
          } catch (err) {
            toast(err.message);
          }
        },
        onClose: () => {
          state.cleanupView = null;
          renderPejuangView(container);
        },
        onSaveSession: (snap) => saveActiveSession(snap),
        onClearSession: () => clearActiveSession()
      });
    },
    onQuickDrill: (category, topic, questions) => {
      if (!questions.length) return toast('Tidak ada soal pada sub-topik ini.');
      launchExam({
        type: 'pejuang_drill',
        title: `Uji Cepat PA · ${CAT_LABELS[category] || category} — ${topic}`,
        questions,
        durationSec: Math.max(300, questions.length * 60),
        instant: true,
        strict: Boolean(state.strictMode)
      });
    },
    onOpenGenerator: () => {
      state.drillConfig.mode = 'gen_tiu';
      navigate('drill');
    }
  });
  if (typeof cleanup === 'function') state.cleanupView = cleanup;
}

function startPreset(presetKey, { strict = false } = {}) {
  let questions = [];
  let title = '';
  let durationSec = 0;

  if (presetKey === 'skd_full') {
    const twk = pickByCategory('TWK', 30);
    const tiuCurated = pickByCategory('TIU', 20);
    const tiuGen = generateTiuQuestions(15);
    const tkp = pickByCategory('TKP', 45);
    questions = [...twk, ...shuffle([...tiuCurated, ...tiuGen]), ...tkp];
    title = 'Try Out SKD Penuh (Standar BKN HOTS)';
    durationSec = 100 * 60;
  } else if (presetKey === 'skd_mini') {
    const twk = pickByCategory('TWK', 9);
    const tiu = shuffle([...pickByCategory('TIU', 5), ...generateTiuQuestions(5)]);
    const tkp = pickByCategory('TKP', 14);
    questions = [...twk, ...tiu, ...tkp];
    title = 'Try Out SKD Mini (Sprint HOTS 30 mnt)';
    durationSec = 30 * 60;
  } else if (presetKey === 'skb_60') {
    questions = shuffle([...pickByCategory('SKB_IT', 30), ...pickByCategory('SKB_KEBIJAKAN', 30)]);
    title = 'Try Out SKB Terpadu — JP4291044 DJP (60 Soal)';
    durationSec = 60 * 60;
  } else if (presetKey === 'skb_mini') {
    questions = shuffle([...pickByCategory('SKB_IT', 15), ...pickByCategory('SKB_KEBIJAKAN', 15)]);
    title = 'Try Out SKB Mini (Sprint 30 mnt)';
    durationSec = 30 * 60;
  } else if (presetKey === 'skb_100') {
    questions = shuffle([...pickByCategory('SKB_IT', 50), ...pickByCategory('SKB_KEBIJAKAN', 50)]);
    title = 'Try Out SKB Full — Standar CAT BKN (100 Soal)';
    durationSec = 90 * 60;
  } else if (presetKey === 'skd_hots') {
    const pickHots = (cat, n) => {
      const hots = shuffle(state.questions.filter((q) => q.category === cat && q.difficulty === 'hots'));
      const rest = shuffle(state.questions.filter((q) => q.category === cat && q.difficulty !== 'hots'));
      return [...hots, ...rest].slice(0, n);
    };
    const twk = pickHots('TWK', 30);
    const tiuCurated = pickHots('TIU', 23);
    const tiuGen = generateTiuQuestions(12);
    const tkp = pickHots('TKP', 45);
    questions = [...twk, ...shuffle([...tiuCurated, ...tiuGen]), ...tkp];
    title = 'SKD Ekstrem — 100% HOTS (110 Soal)';
    durationSec = 100 * 60;
  } else if (presetKey === 'skb_it') {
    questions = shuffle(pickByCategory('SKB_IT', 100));
    title = 'Try Out SKB IT & Sistem Informasi (100 Soal)';
    durationSec = 90 * 60;
  } else if (presetKey === 'skb_keb') {
    questions = shuffle(pickByCategory('SKB_KEBIJAKAN', 100));
    title = 'Try Out SKB Kebijakan, Fiskal & DJP (100 Soal)';
    durationSec = 90 * 60;
  }

  launchExam({ type: presetKey, title, questions, durationSec, instant: false, strict });
}

// ===== 3. DRILL / LATIHAN FOKUS =====
function renderDrillHub(container) {
  const cfg = state.drillConfig;
  const wrongIds = new Set(state.progress.wrongIds || []);
  const bmIds = new Set(state.progress.bookmarks || []);
  const wrongMainCount = state.questions.filter((q) => wrongIds.has(q.id)).length;
  const bmMainCount = state.questions.filter((q) => bmIds.has(q.id)).length;

  const topicsForCat = (cat) => {
    const src = cat === 'ALL' ? state.questions : state.questions.filter((q) => q.category === cat);
    return [...new Set(src.map((q) => q.topic))].sort();
  };

  function getFiltered() {
    if (cfg.mode === 'wrong') return state.questions.filter((q) => wrongIds.has(q.id));
    if (cfg.mode === 'bookmark') return state.questions.filter((q) => bmIds.has(q.id));
    if (cfg.mode === 'gen_tiu') return generateTiuQuestions(Number(cfg.count));
    return state.questions.filter((q) => {
      if (cfg.category !== 'ALL' && q.category !== cfg.category) return false;
      if (cfg.topic !== 'ALL' && q.topic !== cfg.topic) return false;
      if (cfg.difficulty !== 'ALL' && q.difficulty !== cfg.difficulty) return false;
      return true;
    });
  }

  const matched = getFiltered();
  const topics = topicsForCat(cfg.category);

  container.innerHTML = `
    <div class="tabs">
      <button class="tab-btn ${cfg.mode === 'pool' ? 'active' : ''}" data-dmode="pool">Pilih Topik &amp; Kategori</button>
      <button class="tab-btn ${cfg.mode === 'wrong' ? 'active' : ''}" data-dmode="wrong">Ulangi Soal Salah (${wrongMainCount})</button>
      <button class="tab-btn ${cfg.mode === 'bookmark' ? 'active' : ''}" data-dmode="bookmark">Soal Ditandai (${bmMainCount})</button>
      <button class="tab-btn ${cfg.mode === 'gen_tiu' ? 'active' : ''}" data-dmode="gen_tiu">Generator TIU Tak Terbatas (Math + SVG)</button>
    </div>

    <div class="card">
      <div class="grid-4">
        ${cfg.mode === 'pool' ? `
          <div>
            <label class="field-label">Kategori</label>
            <select id="drCat">
              <option value="ALL">Semua Kategori</option>
              ${Object.entries(CAT_LABELS).map(([k, v]) => `<option value="${k}" ${cfg.category === k ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Sub-Topik</label>
            <select id="drTopic">
              <option value="ALL">Semua Sub-Topik</option>
              ${topics.map((t) => `<option value="${esc(t)}" ${cfg.topic === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Tingkat Kesulitan</label>
            <select id="drDiff">
              <option value="ALL" ${cfg.difficulty === 'ALL' ? 'selected' : ''}>Semua Level</option>
              <option value="dasar" ${cfg.difficulty === 'dasar' ? 'selected' : ''}>Dasar</option>
              <option value="menengah" ${cfg.difficulty === 'menengah' ? 'selected' : ''}>Menengah</option>
              <option value="hots" ${cfg.difficulty === 'hots' ? 'selected' : ''}>HOTS</option>
            </select>
          </div>
        ` : `<div style="grid-column: span 3;">
          <label class="field-label">Mode Aktif</label>
          <p class="small muted" style="padding-top:6px;">
            ${cfg.mode === 'wrong' ? 'Menampilkan soal-soal yang sebelumnya pernah salah dijawab (atau TKP bukan skor 5).' : ''}
            ${cfg.mode === 'bookmark' ? 'Menampilkan soal-soal yang Anda tandai dengan tombol Bookmark.' : ''}
            ${cfg.mode === 'gen_tiu' ? 'Setiap sesi menghasilkan soal baru terverifikasi otomatis: deret angka, deret tabel SVG, pecahan istimewa, pekerja-hari, kecepatan, perbandingan P vs Q &amp; 3 variabel (P, Q, R), serta matriks 3×3 SVG!' : ''}
          </p>
        </div>`}
        <div>
          <label class="field-label">Jumlah Soal</label>
          <select id="drCount">
            ${[5, 10, 15, 20, 30, 50].map((n) => `<option value="${n}" ${Number(cfg.count) === n ? 'selected' : ''}>${n} soal</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="flex-between mt-3" style="padding-top:14px;border-top:1px solid var(--border);gap:12px;">
        <div class="flex-center flex-wrap gap-3">
          <label class="flex-center small" style="cursor:pointer;">
            <input type="checkbox" id="drInstant" ${cfg.instant ? 'checked' : ''} />
            <strong>Mode Belajar Instan</strong> <span class="muted">(kunci &amp; pembahasan langsung tampil)</span>
          </label>
          <label class="flex-center small" style="cursor:pointer;white-space:nowrap;">
            <input type="checkbox" id="drStrict" ${state.strictMode ? 'checked' : ''} /> Mode Ketat (tanpa jeda)
          </label>
        </div>
        <div class="flex-center gap-2">
          <span class="small muted">Tersedia: <strong>${cfg.mode === 'gen_tiu' ? '∞' : matched.length}</strong> soal</span>
          <button class="btn btn-primary" id="drStartBtn" ${matched.length === 0 && cfg.mode !== 'gen_tiu' ? 'disabled' : ''}>Mulai Latihan Fokus</button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-dmode]').forEach((b) => {
    b.addEventListener('click', () => {
      cfg.mode = b.dataset.dmode;
      renderDrillHub(container);
    });
  });
  container.querySelector('#drCat')?.addEventListener('change', (e) => {
    cfg.category = e.target.value;
    cfg.topic = 'ALL';
    renderDrillHub(container);
  });
  container.querySelector('#drTopic')?.addEventListener('change', (e) => {
    cfg.topic = e.target.value;
    renderDrillHub(container);
  });
  container.querySelector('#drDiff')?.addEventListener('change', (e) => {
    cfg.difficulty = e.target.value;
    renderDrillHub(container);
  });
  container.querySelector('#drCount').addEventListener('change', (e) => {
    cfg.count = Number(e.target.value);
  });
  container.querySelector('#drInstant').addEventListener('change', (e) => {
    cfg.instant = e.target.checked;
  });
  container.querySelector('#drStrict').addEventListener('change', (e) => {
    state.strictMode = e.target.checked;
  });
  container.querySelector('#drStartBtn').addEventListener('click', () => {
    const selected = cfg.mode === 'gen_tiu'
      ? generateTiuQuestions(Number(cfg.count))
      : shuffle(getFiltered()).slice(0, Number(cfg.count));
    if (!selected.length) return toast('Tidak ada soal yang cocok dengan filter.');
    const label = cfg.mode === 'wrong'
      ? 'Review Soal Salah'
      : cfg.mode === 'bookmark'
        ? 'Review Soal Ditandai'
        : cfg.mode === 'gen_tiu'
          ? 'Latihan TIU Generator'
          : `Latihan ${cfg.category === 'ALL' ? 'Campuran' : CAT_LABELS[cfg.category]}${cfg.topic !== 'ALL' ? ` · ${cfg.topic}` : ''}`;
    launchExam({
      type: `drill_${cfg.mode}`,
      title: label,
      questions: selected,
      durationSec: Math.max(300, selected.length * 60),
      instant: cfg.instant,
      strict: Boolean(state.strictMode)
    });
  });
}

function shuffleQuestionOptions(q) {
  if (q.fixedOptions) return q;
  if (!Array.isArray(q.options) || q.options.length !== 5) return q;
  // Don't shuffle if options or explanation depend on fixed A-E letter references
  const combined = `${q.options.join(' ')} ${q.explanation || ''}`;
  if (/\b(opsi [a-e]|pilihan [a-e]|a dan b|b dan c|semua jawaban|keduanya benar|di atas benar|tidak ada jawaban|p > q|q > p|p = q|kotak [1-4]|kalimat \([1-5]\)|pernyataan \(1\) saja cukup)\b|\b[a-e]\s*\(\s*skor|\(\s*[a-e]\s*\)\s+[^\n]{0,160}?\bpoin\s+[1-5]\b|(?:^|\n)\s*[a-e]\.\s+|\bjawaban(?:\s+(?:tepat|benar|akhir))?\s*[:=]\s*[a-e]\b/i.test(combined)) {
    return q;
  }
  const indices = shuffle([0, 1, 2, 3, 4]);
  const options = indices.map((i) => q.options[i]);
  if (q.category === 'TKP' && Array.isArray(q.scores)) {
    const scores = indices.map((i) => q.scores[i]);
    return { ...q, options, scores };
  }
  return { ...q, options, answer: indices.indexOf(q.answer) };
}

// ===== 4. CAT EXAM ENGINE =====
function persistExamSession() {
  const ex = state.exam;
  if (!ex) return;
  saveActiveSession({
    kind: 'exam',
    returnView: state.activeView,
    type: ex.type,
    title: ex.title,
    questions: ex.questions,
    answers: ex.answers,
    doubts: [...ex.doubts],
    idx: ex.idx,
    totalSec: ex.totalSec,
    leftSec: ex.leftSec,
    paused: ex.paused,
    instant: ex.instant,
    strict: ex.strict,
    startedAt: ex.startedAt
  });
}

function launchExam({ type, title, questions, durationSec, instant = false, strict = false, resume = null }) {
  if (state.exam) teardownExam({ keepSession: true });
  const overlay = document.getElementById('examOverlay');
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  const preparedQuestions = resume && Array.isArray(resume.questions) && resume.questions.length
    ? resume.questions
    : questions.map((q) => shuffleQuestionOptions(q));

  state.exam = {
    type,
    title,
    questions: preparedQuestions,
    answers: resume && Array.isArray(resume.answers) && resume.answers.length === preparedQuestions.length
      ? [...resume.answers]
      : new Array(preparedQuestions.length).fill(null),
    doubts: new Set(Array.isArray(resume?.doubts) ? resume.doubts : []),
    idx: Number.isInteger(resume?.idx) ? Math.max(0, Math.min(preparedQuestions.length - 1, resume.idx)) : 0,
    totalSec: Number(resume?.totalSec ?? durationSec),
    leftSec: Number(resume?.leftSec ?? durationSec),
    paused: resume ? Boolean(resume.paused) : false,
    instant,
    strict,
    startedAt: Number(resume?.startedAt ?? Date.now()),
    timerId: null
  };

  function tick() {
    if (!state.exam || state.exam.paused) return;
    state.exam.leftSec--;
    const tEl = overlay.querySelector('#examTimer');
    if (tEl) {
      tEl.textContent = formatClock(state.exam.leftSec);
      const ratio = state.exam.leftSec / Math.max(1, state.exam.totalSec);
      tEl.classList.toggle('danger', state.exam.leftSec <= 120 || ratio <= 0.05);
      tEl.classList.toggle('warn', state.exam.leftSec > 120 && ratio <= 0.15);
    }
    if (state.exam.leftSec > 0 && state.exam.leftSec % 5 === 0) {
      persistExamSession();
    }
    if (state.exam.leftSec <= 0) {
      toast('Waktu habis! Jawaban dikirim otomatis.');
      finishExam();
    }
  }

  function onKey(e) {
    if (!state.exam || !document.getElementById('modalBackdrop').classList.contains('hidden')) return;
    if (state.exam.paused) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    const k = e.key.toUpperCase();
    if (KEYS.includes(k)) { selectAnswer(KEYS.indexOf(k)); }
    else if (k >= '1' && k <= '5') { selectAnswer(Number(k) - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveTo(state.exam.idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveTo(state.exam.idx - 1); }
    else if (k === 'R') { toggleDoubt(); }
    else if (k === 'B') { toggleExamBookmark(); }
  }

  function onVisibility() {
    const ex = state.exam;
    if (!ex) return;
    if (document.hidden) {
      if (!ex.strict && !ex.paused) {
        ex.paused = true;
        persistExamSession();
        renderExam();
      } else {
        persistExamSession();
      }
    }
  }

  function onPageHide() {
    if (state.exam) persistExamSession();
  }

  state.exam.onKey = onKey;
  state.exam.onVisibility = onVisibility;
  state.exam.onPageHide = onPageHide;
  state.exam.timerId = setInterval(tick, 1000);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  persistExamSession();
  renderExam({ resetScroll: true });
}

function selectAnswer(optIdx) {
  const ex = state.exam;
  if (!ex || ex.paused) return;
  ex.answers[ex.idx] = optIdx;
  persistExamSession();
  renderExam();
}

function moveTo(nextIdx) {
  const ex = state.exam;
  if (!ex || ex.paused || nextIdx < 0 || nextIdx >= ex.questions.length) return;
  ex.idx = nextIdx;
  persistExamSession();
  renderExam({ resetScroll: true });
}

function startPsikotes(kind, config, strict = false, resume = null) {
  const overlay = document.getElementById('examOverlay');
  if (typeof state.cleanupView === 'function') {
    state.cleanupView();
    state.cleanupView = null;
  }
  state.cleanupView = launchPsikotesExam({
    kind,
    config,
    strict,
    resume,
    overlay,
    profileName: state.progress.profile?.name || 'Peserta',
    formationKode: state.meta?.formation?.kode || 'JP4291044',
    formatClock,
    openModal,
    closeModal,
    onSaveSession: (snap) => saveActiveSession(snap),
    onClearSession: () => clearActiveSession(),
    onCancel: () => {
      state.cleanupView = null;
      navigate(state.activeView);
    },
    onComplete: async (log) => {
      state.cleanupView = null;
      try {
        const res = await api.savePsikotesLog(log);
        state.progress.psikotesLogs = res.psikotesLogs;
        updateChrome();
        toast('Hasil psikotes tersimpan!');
        openPsikotesReportModal(res.log, {
          onRetry: () => startPsikotes(kind, config, Boolean(state.strictMode))
        });
      } catch (err) {
        toast(`Gagal menyimpan hasil psikotes: ${err.message}`);
        openPsikotesReportModal({ ...log, createdAt: new Date().toISOString() }, {
          onRetry: () => startPsikotes(kind, config, Boolean(state.strictMode))
        });
      }
      navigate(state.activeView);
    }
  });
}

function openPsikotesReportModal(log, { onRetry } = {}) {
  const isKecermatan = String(log.type).startsWith('Kecermatan');
  const elapsed = log.elapsedSec || (isKecermatan ? log.secPerCol : (log.columns || 1) * (log.secPerCol || 0));
  const good = isKecermatan ? log.accuracy >= 85 : log.accuracy >= 85 && log.stability >= 70;
  const bd = document.getElementById('modalBackdrop');
  const card = document.getElementById('modalCard');
  card.style.width = 'min(940px, 100%)';

  card.innerHTML = `
    <div class="flex-between mb-2">
      <div>
        <h2 style="font-size:1.25rem;font-weight:800;">${esc(log.type)}</h2>
        <p class="xs muted">Selesai ${new Date(log.createdAt || Date.now()).toLocaleString('id-ID')} · Durasi ${formatClock(elapsed)}${log.strict ? ' · Mode Ketat' : ''}</p>
      </div>
      <div class="flex-center gap-2">
        <span class="badge ${good ? 'badge-pass' : 'badge-warn'}">${good ? 'OPTIMAL' : 'LATIHAN'}</span>
        <button class="icon-btn" id="psiRepCloseBtn">✕</button>
      </div>
    </div>

    <div class="grid-4 mt-2">
      <div class="kpi-card"><div class="kpi-label">Total Benar</div><div class="kpi-value" style="color:var(--green);">${log.correct}</div><div class="kpi-sub">dari ${log.correct + log.wrong} dijawab</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Salah</div><div class="kpi-value" style="color:var(--red);">${log.wrong}</div><div class="kpi-sub">Ketelitian</div></div>
      <div class="kpi-card"><div class="kpi-label">Akurasi</div><div class="kpi-value">${log.accuracy}%</div><div class="kpi-sub">Target aman: ≥85%</div></div>
      <div class="kpi-card"><div class="kpi-label">${isKecermatan ? 'Kecepatan' : 'Stabilitas Grafik'}</div><div class="kpi-value" style="color:var(--gold);">${log.stability}${isKecermatan ? '/mnt' : '%'}</div><div class="kpi-sub">${isKecermatan ? 'Respons per menit' : 'Target stabil: ≥70%'}</div></div>
    </div>

    <div class="explain-box mt-2">
      <strong>Evaluasi Sesi</strong>
      ${isKecermatan
        ? `Akurasi pemindaian ${log.accuracy}% dengan ritme ${log.stability} respons/menit. Pertahankan ketelitian di atas 85% sambil menaikkan tempo bertahap.`
        : `Akurasi hitung cepat ${log.accuracy}% dengan stabilitas grafik ${log.stability}%. Pada tes Pauli/Kraepelin, grafik yang datar atau menanjak lebih disukai dibanding cepat di awal lalu anjlok.`}
    </div>

    ${!isKecermatan && Array.isArray(log.detail) && log.detail.length ? `
      <div class="mt-3">
        <h4 class="card-title mb-2">Kurva Performa per Kolom (Benar)</h4>
        ${renderKraepelinCurve(log.detail)}
      </div>
    ` : ''}

    <div class="flex-between mt-3" style="padding-top:14px;border-top:1px solid var(--border);">
      <button class="btn btn-secondary" id="psiRepCloseBtn2">Tutup</button>
      ${onRetry ? `<button class="btn btn-primary" id="psiRepRetryBtn">Ulangi Tes</button>` : ''}
    </div>
  `;

  card.querySelector('#psiRepCloseBtn').onclick = closeModal;
  card.querySelector('#psiRepCloseBtn2').onclick = closeModal;
  card.querySelector('#psiRepRetryBtn')?.addEventListener('click', () => {
    closeModal();
    onRetry();
  });
  bd.classList.remove('hidden');
}

function toggleDoubt() {
  const ex = state.exam;
  if (!ex || ex.paused || ex.instant) return;
  if (ex.doubts.has(ex.idx)) ex.doubts.delete(ex.idx);
  else ex.doubts.add(ex.idx);
  persistExamSession();
  renderExam();
}

async function toggleExamBookmark() {
  const ex = state.exam;
  if (!ex || ex.paused) return;
  const q = ex.questions[ex.idx];
  if (String(q.id).startsWith('GEN-')) return toast('Soal generator acak tidak dapat di-bookmark.');
  try {
    const res = await api.toggleBookmark(q.id);
    state.progress.bookmarks = res.bookmarks;
    toast(res.bookmarked ? 'Soal ditambahkan ke Bookmark' : 'Bookmark dihapus');
    renderExam();
  } catch (err) {
    toast(err.message);
  }
}

function renderExam({ resetScroll = false } = {}) {
  const ex = state.exam;
  if (!ex) return;
  const overlay = document.getElementById('examOverlay');
  const prevBodyScroll = resetScroll ? 0 : (overlay.querySelector('.exam-body')?.scrollTop || 0);
  const prevPaneScroll = resetScroll ? 0 : (overlay.querySelector('.question-pane')?.scrollTop || 0);
  const q = ex.questions[ex.idx];
  const chosen = ex.answers[ex.idx];
  const reveal = ex.instant && chosen !== null;
  const isBm = (state.progress.bookmarks || []).includes(q.id);
  const answeredCount = ex.answers.filter((a) => a !== null).length;
  const doubtCount = ex.doubts.size;
  const emptyCount = ex.questions.length - answeredCount;
  const ratio = ex.leftSec / Math.max(1, ex.totalSec);

  overlay.innerHTML = `
    <div class="exam-header">
      <div class="exam-title">
        <strong>${esc(ex.title)}</strong>
        <span>${esc(state.progress.profile?.name || 'Peserta')} · ${esc(state.meta.formation.kode)} · Soal ${ex.idx + 1} dari ${ex.questions.length}</span>
      </div>
      <div class="flex-center gap-2">
        <div class="exam-timer ${ex.paused ? 'warn' : (ex.leftSec <= 120 || ratio <= 0.05 ? 'danger' : ratio <= 0.15 ? 'warn' : '')}" id="examTimer">${ex.paused ? `JEDA · ${formatClock(ex.leftSec)}` : formatClock(ex.leftSec)}</div>
        ${!ex.strict ? `<button class="btn btn-sm btn-secondary" id="pauseBtn">${ex.paused ? 'Lanjut' : 'Jeda'}</button>` : ''}
        <button class="btn btn-sm btn-danger" id="exitExamBtn">Keluar</button>
        <button class="btn btn-sm btn-gold" id="submitExamBtn">Selesai &amp; Nilai</button>
      </div>
    </div>
    <div class="exam-body">
      ${ex.paused ? `
        <section class="exam-pause-card">
          <div class="badge badge-warn mb-2">TIMER DIHENTIKAN</div>
          <h3 class="card-title" style="font-size:1.3rem;">Ujian Sedang Dijeda</h3>
          <p class="small muted mt-2">Dijawab: <strong>${answeredCount} / ${ex.questions.length} soal</strong> · Sisa waktu: <strong>${formatClock(ex.leftSec)}</strong>.</p>
          <p class="xs soft mt-1">Progres sesi tersimpan otomatis di browser — aman bila pindah aplikasi atau tab ditutup di HP.</p>
          <div class="flex-center flex-wrap gap-2 mt-3" style="justify-content:center;">
            <button class="btn btn-gold btn-lg" id="resumeExamBtn">Lanjutkan Ujian</button>
            <button class="btn btn-secondary" id="pauseSaveLaterBtn">Simpan &amp; Lanjut Nanti</button>
          </div>
        </section>
      ` : `
      <section class="question-pane">
        <div class="q-head">
          <div class="flex-center flex-wrap">
            <span class="q-num">No. ${ex.idx + 1}</span>
            <span class="badge ${CAT_BADGE[q.category] || ''}">${CAT_LABELS[q.category] || q.category}</span>
            <span class="badge">${esc(q.topic)}</span>
            ${q.difficulty ? `<span class="badge">${esc(q.difficulty.toUpperCase())}</span>` : ''}
          </div>
          ${!String(q.id).startsWith('GEN-') ? `<button class="btn btn-sm ${isBm ? 'btn-gold' : 'btn-secondary'}" id="bmBtn" title="Bookmark (B)">
            ${isBm ? '★ Ditandai' : '☆ Tandai'}
          </button>` : ''}
        </div>

        <div class="q-stem">${renderStem(q.question)}</div>
        ${q.svg ? `<div class="q-svg">${q.svg}</div>` : ''}

        <div class="options-list">
          ${q.options.map((opt, oi) => {
            let cls = 'option-item';
            if (chosen === oi) cls += ' selected';
            if (reveal) {
              if (q.category === 'TKP') {
                if (q.scores[oi] === 5) cls += ' correct';
                else if (chosen === oi && q.scores[oi] < 5) cls += ' wrong';
              } else {
                if (oi === q.answer) cls += ' correct';
                else if (chosen === oi && oi !== q.answer) cls += ' wrong';
              }
            }
            const scoreBadge = reveal && q.category === 'TKP'
              ? `<span class="opt-score-pill">Skor ${q.scores[oi]}</span>`
              : '';
            return `<button class="${cls}" data-opt="${oi}" type="button">
              <span class="opt-key">${KEYS[oi]}</span>
              <span class="opt-text">${renderInline(opt)}</span>
              ${scoreBadge}
            </button>`;
          }).join('')}
        </div>

        ${reveal ? `<div class="explain-box">
          <strong>Pembahasan ${q.category === 'TKP' ? `(Skor Anda: ${q.scores[chosen]}/5)` : (chosen === q.answer ? '· Jawaban Benar!' : `· Kunci: ${KEYS[q.answer]}`)}</strong>
          <div class="explain-body">${renderRichBlock(q.explanation)}</div>
          ${q.ref ? `<div class="xs muted mt-1">Referensi: ${esc(q.ref)}</div>` : ''}
        </div>` : ''}

        <div class="q-footer">
          <div class="flex-center gap-2">
            <button class="btn btn-secondary" id="prevBtn" ${ex.idx === 0 ? 'disabled' : ''}>← Sebelumnya</button>
            ${!ex.instant ? `<button class="btn ${ex.doubts.has(ex.idx) ? 'btn-gold' : 'btn-secondary'}" id="doubtBtn">
              ${ex.doubts.has(ex.idx) ? '✓ Ragu-ragu' : 'Ragu-ragu (R)'}
            </button>` : ''}
          </div>
          <div class="flex-center gap-2">
            ${ex.idx < ex.questions.length - 1
              ? `<button class="btn btn-primary" id="nextBtn">Simpan &amp; Lanjut →</button>`
              : `<button class="btn btn-gold" id="nextFinishBtn">Selesai Ujian →</button>`}
          </div>
        </div>
      </section>

      <aside class="nav-pane">
        <div class="nav-stats">
          <div class="nav-stat answered"><b>${answeredCount}</b><small>Dijawab</small></div>
          <div class="nav-stat doubt"><b>${doubtCount}</b><small>Ragu</small></div>
          <div class="nav-stat"><b>${emptyCount}</b><small>Kosong</small></div>
        </div>
        <div class="num-grid">
          ${ex.questions.map((_, i) => {
            let cls = 'num-btn';
            if (ex.doubts.has(i)) cls += ' doubt';
            else if (ex.answers[i] !== null) cls += ' answered';
            if (i === ex.idx) cls += ' active';
            return `<button class="${cls}" data-jump="${i}">${i + 1}</button>`;
          }).join('')}
        </div>
        <div class="legend-row">
          <span><i class="legend-dot" style="background:var(--green);"></i>Dijawab</span>
          <span><i class="legend-dot" style="background:#eab308;"></i>Ragu-ragu</span>
          <span><i class="legend-dot" style="background:var(--surface-alt);border:1px solid var(--border-strong);"></i>Kosong</span>
        </div>
        <div class="xs muted" style="margin-top:auto;">
          Tips: Gunakan <code>A–E</code> / <code>1–5</code> untuk memilih, <code>← →</code> navigasi cepat${!ex.instant ? ', <code>R</code> ragu-ragu' : ''}.
        </div>
      </aside>
      `}
    </div>
  `;

  if (!ex.paused && !resetScroll) {
    const bodyEl = overlay.querySelector('.exam-body');
    const paneEl = overlay.querySelector('.question-pane');
    if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
    if (paneEl) paneEl.scrollTop = prevPaneScroll;
  }

  overlay.querySelector('#resumeExamBtn')?.addEventListener('click', () => {
    ex.paused = false;
    persistExamSession();
    renderExam();
  });
  overlay.querySelector('#pauseSaveLaterBtn')?.addEventListener('click', () => {
    ex.paused = true;
    persistExamSession();
    teardownExam({ keepSession: true });
    toast('Sesi ujian disimpan. Anda bisa melanjutkannya kapan saja.');
    navigate('dashboard');
  });
  overlay.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => selectAnswer(Number(b.dataset.opt))));
  overlay.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => moveTo(Number(b.dataset.jump))));
  overlay.querySelector('#prevBtn')?.addEventListener('click', () => moveTo(ex.idx - 1));
  overlay.querySelector('#nextBtn')?.addEventListener('click', () => moveTo(ex.idx + 1));
  overlay.querySelector('#nextFinishBtn')?.addEventListener('click', confirmSubmitExam);
  overlay.querySelector('#doubtBtn')?.addEventListener('click', toggleDoubt);
  overlay.querySelector('#bmBtn')?.addEventListener('click', toggleExamBookmark);
  overlay.querySelector('#submitExamBtn').addEventListener('click', confirmSubmitExam);
  overlay.querySelector('#pauseBtn')?.addEventListener('click', () => {
    ex.paused = !ex.paused;
    persistExamSession();
    renderExam();
  });
  overlay.querySelector('#exitExamBtn').addEventListener('click', () => {
    openModal(`
      <h3 class="card-title">Keluar dari simulasi?</h3>
      <p class="small muted mt-1">Pilih <strong>Simpan &amp; Lanjut Nanti</strong> agar progres tidak hilang dan bisa diteruskan kapan saja, atau hapus sesi ini.</p>
      <div class="flex flex-wrap gap-2 mt-3" style="justify-content:flex-end;">
        <button class="btn btn-secondary" id="mCancel">Lanjut Ujian</button>
        <button class="btn btn-gold" id="mSaveLater">Simpan &amp; Lanjut Nanti</button>
        <button class="btn btn-danger" id="mQuit">Akhiri &amp; Hapus Sesi</button>
      </div>
    `);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mSaveLater').onclick = () => {
      closeModal();
      if (state.exam) {
        state.exam.paused = true;
        persistExamSession();
      }
      teardownExam({ keepSession: true });
      toast('Sesi ujian disimpan. Anda bisa melanjutkannya kapan saja.');
      navigate('dashboard');
    };
    document.getElementById('mQuit').onclick = () => {
      closeModal();
      clearActiveSession();
      teardownExam();
      navigate(state.activeView);
    };
  });
}

function confirmSubmitExam() {
  const ex = state.exam;
  if (!ex) return;
  const empty = ex.answers.filter((a) => a === null).length;
  const doubt = ex.doubts.size;
  openModal(`
    <h3 class="card-title">Akhiri &amp; Hitung Nilai?</h3>
    <p class="small muted mt-1">Pastikan Anda sudah memeriksa jawaban. Ringkasan sesi ini:</p>
    <div class="modal-stats-3 mt-2">
      <div class="spec-box"><b>${ex.questions.length - empty}</b><small>Dijawab</small></div>
      <div class="spec-box"><b style="color:var(--amber);">${doubt}</b><small>Ragu-ragu</small></div>
      <div class="spec-box"><b style="color:${empty ? 'var(--red)' : 'var(--green)'};">${empty}</b><small>Kosong</small></div>
    </div>
    <div class="flex-between mt-3">
      <button class="btn btn-secondary" id="mKeep">Periksa Lagi</button>
      <button class="btn btn-gold" id="mSubmit">Kirim &amp; Lihat Pembahasan</button>
    </div>
  `);
  document.getElementById('mKeep').onclick = closeModal;
  document.getElementById('mSubmit').onclick = () => { closeModal(); finishExam(); };
}

function teardownExam({ keepSession = false } = {}) {
  if (state.exam) {
    clearInterval(state.exam.timerId);
    window.removeEventListener('keydown', state.exam.onKey);
    if (state.exam.onVisibility) document.removeEventListener('visibilitychange', state.exam.onVisibility);
    if (state.exam.onPageHide) window.removeEventListener('pagehide', state.exam.onPageHide);
    state.exam = null;
  }
  if (!keepSession) {
    // caller explicitly clears active session on finish/discard
  }
  document.getElementById('examOverlay').classList.add('hidden');
  document.body.style.overflow = '';
}

async function finishExam() {
  const ex = state.exam;
  if (!ex) return;
  const elapsedSec = Math.max(1, ex.totalSec - ex.leftSec);
  const isSkd = isSkdType(ex.type);
  const isSkb = String(ex.type).startsWith('skb_');

  const catScores = { TWK: 0, TIU: 0, TKP: 0, SKB_IT: 0, SKB_KEBIJAKAN: 0 };
  const catMax = { TWK: 0, TIU: 0, TKP: 0, SKB_IT: 0, SKB_KEBIJAKAN: 0 };
  let totalScore = 0;
  let maxScore = 0;
  let correctCount = 0;

  const questionOutcomes = ex.questions.map((q, i) => {
    const chosen = ex.answers[i];
    const isTkp = q.category === 'TKP';
    let score = 0;
    let isCorrect = false;
    if (isTkp) {
      maxScore += 5;
      catMax.TKP += 5;
      if (chosen !== null) {
        score = q.scores[chosen];
        isCorrect = score === 5;
      }
    } else {
      maxScore += 5;
      catMax[q.category] = (catMax[q.category] || 0) + 5;
      if (chosen !== null && chosen === q.answer) {
        score = 5;
        isCorrect = true;
      }
    }
    totalScore += score;
    catScores[q.category] = (catScores[q.category] || 0) + score;
    if (isCorrect) correctCount++;

    return {
      id: q.id,
      category: q.category,
      topic: q.topic,
      difficulty: q.difficulty,
      question: q.question,
      svg: q.svg || null,
      options: q.options,
      answer: q.answer,
      scores: q.scores,
      chosen,
      score,
      isCorrect,
      doubt: ex.doubts.has(i),
      explanation: q.explanation,
      ref: q.ref
    };
  });

  const pct = maxScore ? Math.round((totalScore / maxScore) * 100) : 0;
  let pass = null;
  let passDetail = '';
  if (isSkdFullType(ex.type)) {
    const ev = evaluateSkdPass({ twk: catScores.TWK, tiu: catScores.TIU, tkp: catScores.TKP }, state.progress.profile?.jalur || 'umum');
    pass = ev.pass;
    passDetail = ev.detail;
  } else if (isSkdMiniType(ex.type)) {
    const scaled = {
      twk: Math.round((catScores.TWK / Math.max(1, catMax.TWK)) * 150),
      tiu: Math.round((catScores.TIU / Math.max(1, catMax.TIU)) * 175),
      tkp: Math.round((catScores.TKP / Math.max(1, catMax.TKP)) * 225)
    };
    const ev = evaluateSkdPass(scaled, state.progress.profile?.jalur || 'umum');
    pass = ev.pass;
    passDetail = `Konversi skala 550 → ${ev.detail}`;
  } else if (isSkb) {
    const targetSkb = state.progress.profile?.targetSkb ?? 80;
    pass = pct >= targetSkb;
    passDetail = `Skor SKB ${pct}% (Target: ${targetSkb}%)`;
  }

  const isTkpOnly = !isSkd && !isSkb && catMax.TKP > 0 && catMax.TKP === maxScore;
  const displayScore = isSkd
    ? `${totalScore}/${maxScore}`
    : isTkpOnly
      ? `${pct}% (${totalScore}/${maxScore} pt)`
      : `${pct}% (${correctCount}/${ex.questions.length})`;

  const attempt = {
    type: ex.type,
    title: ex.title,
    elapsedSec,
    summary: {
      totalScore,
      maxScore,
      pct,
      correctCount,
      totalQuestions: ex.questions.length,
      catScores,
      catMax,
      pass,
      passDetail,
      displayScore
    },
    questionOutcomes
  };

  clearActiveSession();
  teardownExam();

  try {
    const res = await api.saveAttempt(attempt);
    state.progress = res.progress;
    updateChrome();
    openReportModal(res.attempt);
  } catch (err) {
    toast(`Gagal menyimpan riwayat: ${err.message}`);
    openReportModal(attempt);
  }
  navigate(state.activeView);
}

// ===== 5. POST-EXAM REPORT & REVIEW MODAL =====
function openReportModal(attempt) {
  const s = attempt.summary;
  const isSkd = isSkdType(attempt.type);
  const isSkb = String(attempt.type).startsWith('skb_');
  const isTkpOnly = !isSkd && !isSkb && (s.catMax?.TKP || 0) > 0 && s.catMax.TKP === s.maxScore;
  const answeredTotal = (attempt.questionOutcomes || []).filter((o) => o.chosen !== null).length;
  const avgSec = Math.round((attempt.elapsedSec || 0) / Math.max(1, s.totalQuestions || (attempt.questionOutcomes || []).length));
  const numbered = (attempt.questionOutcomes || []).map((o, i) => ({ ...o, origNo: i + 1 }));
  let reviewFilter = 'all';

  // Compute sub-topic breakdown for this attempt
  const subMap = new Map();
  for (const out of attempt.questionOutcomes || []) {
    const key = `${CAT_LABELS[out.category] || out.category} · ${out.topic}`;
    if (!subMap.has(key)) subMap.set(key, { label: key, category: out.category, correct: 0, total: 0, earned: 0, maxPts: 0 });
    const r = subMap.get(key);
    r.total++;
    r.maxPts += 5;
    r.earned += out.score ?? (out.isCorrect ? 5 : 0);
    if (out.isCorrect) r.correct++;
  }
  const subItems = [...subMap.values()].map((r) => {
    const isTkp = r.category === 'TKP';
    return {
      ...r,
      pct: isTkp ? (r.maxPts ? (r.earned / r.maxPts) * 100 : 0) : (r.total ? (r.correct / r.total) * 100 : 0),
      detail: isTkp ? `${r.earned}/${r.maxPts} pt` : `${r.correct}/${r.total}`
    };
  }).sort((a, b) => a.pct - b.pct);

  const bd = document.getElementById('modalBackdrop');
  const card = document.getElementById('modalCard');
  card.style.width = 'min(940px, 100%)';

  function render() {
    const items = numbered.filter((o) => {
      if (reviewFilter === 'wrong') return !o.isCorrect;
      if (reviewFilter === 'doubt') return o.doubt;
      if (reviewFilter === 'empty') return o.chosen === null;
      return true;
    });

    card.innerHTML = `
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800;">${esc(attempt.title)}</h2>
          <p class="xs muted">Selesai ${new Date(attempt.createdAt || Date.now()).toLocaleString('id-ID')} · Durasi ${formatClock(attempt.elapsedSec)}</p>
        </div>
        <div class="flex-center gap-2">
          ${s.pass === true ? '<span class="badge badge-pass">LULUS AMBANG BATAS</span>' : s.pass === false ? '<span class="badge badge-fail">BELUM LULUS</span>' : '<span class="badge badge-skb">LATIHAN</span>'}
          <button class="icon-btn" id="repCloseBtn">✕</button>
        </div>
      </div>

      <div class="grid-4 mt-2">
        <div class="kpi-card"><div class="kpi-label">Skor Total</div><div class="kpi-value">${s.totalScore}<span class="xs soft">/${s.maxScore}</span></div><div class="kpi-sub">${s.pct}% capaian</div></div>
        ${isSkd ? `
          <div class="kpi-card"><div class="kpi-label">TWK</div><div class="kpi-value" style="color:var(--blue);">${s.catScores.TWK}<span class="xs soft">/${s.catMax.TWK}</span></div><div class="kpi-sub">NAB Umum: 65</div></div>
          <div class="kpi-card"><div class="kpi-label">TIU</div><div class="kpi-value" style="color:var(--amber);">${s.catScores.TIU}<span class="xs soft">/${s.catMax.TIU}</span></div><div class="kpi-sub">NAB Umum: 80</div></div>
          <div class="kpi-card"><div class="kpi-label">TKP</div><div class="kpi-value" style="color:var(--green);">${s.catScores.TKP}<span class="xs soft">/${s.catMax.TKP}</span></div><div class="kpi-sub">NAB Umum: 166</div></div>
        ` : isSkb ? `
          <div class="kpi-card"><div class="kpi-label">Benar / Total</div><div class="kpi-value" style="color:var(--green);">${s.correctCount}<span class="xs soft">/${s.totalQuestions}</span></div><div class="kpi-sub">Akurasi</div></div>
          <div class="kpi-card"><div class="kpi-label">SKB IT</div><div class="kpi-value">${s.catMax.SKB_IT ? `${Math.round((s.catScores.SKB_IT / s.catMax.SKB_IT) * 100)}%` : '—'}</div><div class="kpi-sub">${s.catScores.SKB_IT || 0}/${s.catMax.SKB_IT || 0} poin</div></div>
          <div class="kpi-card"><div class="kpi-label">Kebijakan &amp; DJP</div><div class="kpi-value">${s.catMax.SKB_KEBIJAKAN ? `${Math.round((s.catScores.SKB_KEBIJAKAN / s.catMax.SKB_KEBIJAKAN) * 100)}%` : '—'}</div><div class="kpi-sub">${s.catScores.SKB_KEBIJAKAN || 0}/${s.catMax.SKB_KEBIJAKAN || 0} poin</div></div>
        ` : `
          <div class="kpi-card"><div class="kpi-label">${isTkpOnly ? 'Skor 5 / Total' : 'Benar / Total'}</div><div class="kpi-value" style="color:var(--green);">${s.correctCount}<span class="xs soft">/${s.totalQuestions}</span></div><div class="kpi-sub">${isTkpOnly ? 'Jawaban optimal' : 'Akurasi'}</div></div>
          <div class="kpi-card"><div class="kpi-label">Dijawab / Total</div><div class="kpi-value">${answeredTotal}<span class="xs soft">/${s.totalQuestions}</span></div><div class="kpi-sub">${s.totalQuestions - answeredTotal} kosong</div></div>
          <div class="kpi-card"><div class="kpi-label">Rata-rata / Soal</div><div class="kpi-value" style="color:var(--amber);">${formatClock(avgSec)}</div><div class="kpi-sub">Total ${formatClock(attempt.elapsedSec)}</div></div>
        `}
      </div>
      ${s.passDetail ? `<div class="explain-box mt-2"><strong>Evaluasi NAB</strong>${esc(s.passDetail)}</div>` : ''}

      <div class="mt-3">
        <div class="flex-between mb-2">
          <h4 class="card-title">Evaluasi per Sub-Topik</h4>
          <span class="xs muted">Diurutkan dari capaian terendah ke tertinggi (${subItems.length} sub-topik)</span>
        </div>
        ${renderMasteryBars(subItems)}
      </div>

      <div class="tabs mt-3">
        <button class="tab-btn ${reviewFilter === 'all' ? 'active' : ''}" data-rf="all">Semua (${attempt.questionOutcomes.length})</button>
        <button class="tab-btn ${reviewFilter === 'wrong' ? 'active' : ''}" data-rf="wrong">Salah / Non-5 (${attempt.questionOutcomes.filter((o) => !o.isCorrect).length})</button>
        <button class="tab-btn ${reviewFilter === 'doubt' ? 'active' : ''}" data-rf="doubt">Ragu-ragu (${attempt.questionOutcomes.filter((o) => o.doubt).length})</button>
        <button class="tab-btn ${reviewFilter === 'empty' ? 'active' : ''}" data-rf="empty">Kosong (${attempt.questionOutcomes.filter((o) => o.chosen === null).length})</button>
      </div>

      <div>
        ${items.map((o) => {
          const isTkp4 = o.category === 'TKP' && o.score === 4;
          const cardCls = o.isCorrect ? 'is-correct' : (isTkp4 ? 'is-partial' : 'is-wrong');
          const badgeCls = o.isCorrect ? 'badge-pass' : (isTkp4 ? 'badge-warn' : 'badge-fail');
          const badgeTxt = o.category === 'TKP'
            ? (o.chosen === null ? 'Kosong (0/5)' : `Skor ${o.score}/5`)
            : (o.isCorrect ? 'Benar (+5)' : (o.chosen === null ? 'Kosong (0)' : 'Salah (0)'));
          return `
          <div class="review-card ${cardCls}">
            <div class="flex-between mb-2">
              <div class="flex-center flex-wrap">
                <strong class="mono">#${o.origNo}</strong>
                <span class="badge ${CAT_BADGE[o.category] || ''}">${CAT_LABELS[o.category] || o.category}</span>
                <span class="badge">${esc(o.topic)}</span>
                ${o.doubt ? '<span class="badge badge-warn">Ragu-ragu</span>' : ''}
              </div>
              <span class="badge ${badgeCls}">${badgeTxt}</span>
            </div>
            <div class="small" style="margin-bottom:10px;">${renderStem(o.question)}</div>
            ${o.svg ? `<div class="q-svg" style="padding:10px;">${o.svg}</div>` : ''}
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${o.options.map((opt, oi) => {
                const isBest = o.category === 'TKP' ? o.scores[oi] === 5 : oi === o.answer;
                const isPicked = oi === o.chosen;
                const isPartialPick = o.category === 'TKP' && isPicked && o.scores[oi] === 4;
                const bg = isBest ? 'var(--green-bg)' : (isPartialPick ? 'var(--amber-bg)' : (isPicked && !isBest ? 'var(--red-bg)' : 'var(--surface-alt)'));
                const bc = isBest ? 'var(--green-border)' : (isPartialPick ? 'var(--amber-border)' : (isPicked && !isBest ? 'var(--red-border)' : 'var(--border)'));
                return `<div class="small" style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:7px 11px;border-radius:8px;background:${bg};border:1px solid ${bc};">
                  <span style="flex:1;min-width:0;"><strong class="mono">${KEYS[oi]}.</strong> ${renderInline(opt)} ${isPicked ? '<em>(Pilihan Anda)</em>' : ''}</span>
                  ${o.category === 'TKP' ? `<span class="mono xs" style="font-weight:700;white-space:nowrap;flex-shrink:0;padding-top:1px;">${o.scores[oi]} pt</span>` : (isBest ? '<span class="xs" style="color:var(--green);font-weight:700;white-space:nowrap;flex-shrink:0;padding-top:1px;">Kunci</span>' : '')}
                </div>`;
              }).join('')}
            </div>
            <div class="explain-box mt-2" style="font-size:0.84rem;">
              <strong>Pembahasan</strong><div class="explain-body">${renderRichBlock(o.explanation)}</div>
              ${o.ref ? `<div class="xs muted mt-1">Ref: ${esc(o.ref)}</div>` : ''}
            </div>
          </div>`;
        }).join('') || `<p class="muted small">Tidak ada soal pada filter ini.</p>`}
      </div>

      <div class="flex-between mt-3" style="padding-top:14px;border-top:1px solid var(--border);">
        <button class="btn btn-secondary" id="repCloseBtn2">Tutup</button>
        <button class="btn btn-primary" id="repRetryBtn">Ulangi Sesi</button>
      </div>
    `;

    card.querySelector('#repCloseBtn').onclick = closeModal;
    card.querySelector('#repCloseBtn2').onclick = closeModal;
    card.querySelector('#repRetryBtn').onclick = () => {
      closeModal();
      const presets = ['skd_full', 'skd_mini', 'skb_mini', 'skb_60', 'skb_100', 'skb_it', 'skb_keb', 'skd_hots'];
      const paPresets = ['pejuang_skd_full', 'pejuang_skd_mini', 'pejuang_twk', 'pejuang_tiu', 'pejuang_tkp'];
      if (presets.includes(attempt.type)) startPreset(attempt.type, { strict: Boolean(state.strictMode) });
      else if (paPresets.includes(attempt.type)) startPejuangPreset(attempt.type, { strict: Boolean(state.strictMode) });
      else if (String(attempt.type).startsWith('pejuang_')) navigate('pejuang');
      else navigate('drill');
    };
    card.querySelectorAll('[data-rf]').forEach((b) => {
      b.onclick = () => { reviewFilter = b.dataset.rf; render(); };
    });
  }

  bd.classList.remove('hidden');
  render();
}

// ===== 6. KESIAPAN TKK =====
function renderTkkView(container) {
  const checklist = state.progress.tkk?.checklist || {};
  const logs = state.progress.tkk?.logs || [];
  const doneCount = TKK_CHECKLIST_ITEMS.filter((i) => checklist[i.id]).length;
  const pct = Math.round((doneCount / TKK_CHECKLIST_ITEMS.length) * 100);

  container.innerHTML = `
    <div class="grid-asym">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Checklist Kesehatan &amp; Kebugaran Kemenkeu</h3>
            <p class="card-desc">TKK berbobot 20% dari SKB dan bersifat <strong>menggugurkan</strong> bila tidak memenuhi kriteria.</p>
          </div>
          <span class="badge badge-pass">${doneCount}/${TKK_CHECKLIST_ITEMS.length} (${pct}%)</span>
        </div>
        <div class="progress-track mb-2"><div class="progress-fill" style="width:${pct}%;"></div></div>
        <div style="display:flex;flex-direction:column;gap:8px;" class="mt-2">
          ${TKK_CHECKLIST_ITEMS.map((item) => `
            <label class="check-item ${checklist[item.id] ? 'done' : ''}">
              <input type="checkbox" data-chk="${item.id}" ${checklist[item.id] ? 'checked' : ''} />
              <div>
                <div class="xs soft" style="font-weight:700;text-transform:uppercase;">${item.group}</div>
                <span class="small">${esc(item.text)}</span>
              </div>
            </label>
          `).join('')}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <h3 class="card-title mb-2">Kalkulator BMI Ideal</h3>
          <div class="grid-2">
            <div><label class="field-label">Tinggi (cm)</label><input type="number" id="bmiH" value="170" min="120" max="220"/></div>
            <div><label class="field-label">Berat (kg)</label><input type="number" id="bmiW" value="65" min="30" max="180"/></div>
          </div>
          <div class="explain-box mt-2" id="bmiResult"></div>
        </div>

        <div class="card">
          <h3 class="card-title mb-2">Catat Latihan Fisik (Cooper Test / Kekuatan)</h3>
          <div class="grid-2">
            <div><label class="field-label">Tanggal</label><input type="date" id="tkkDate" value="${new Date().toLocaleDateString('en-CA')}"/></div>
            <div><label class="field-label">Lari 12 Menit (meter)</label><input type="number" id="tkkRun" placeholder="mis. 2400"/></div>
            <div><label class="field-label">Push-up (1 mnt)</label><input type="number" id="tkkPush" placeholder="mis. 32"/></div>
            <div><label class="field-label">Sit-up (1 mnt)</label><input type="number" id="tkkSit" placeholder="mis. 35"/></div>
          </div>
          <button class="btn btn-primary mt-2" style="width:100%;" id="tkkSaveLog">Simpan Catatan Latihan</button>
        </div>
      </div>
    </div>

    <div class="card mt-3">
      <h3 class="card-title mb-2">Riwayat Log Kebugaran</h3>
      ${logs.length ? `<div class="table-wrap"><table class="data-table">
        <thead><tr><th>Tanggal</th><th>Lari 12 mnt</th><th>Predikat Cooper</th><th>Push-up</th><th>Sit-up</th><th></th></tr></thead>
        <tbody>${logs.map((l) => {
          const dist = Number(l.run || 0);
          const pred = dist >= 2800 ? 'Sangat Baik' : dist >= 2400 ? 'Baik' : dist >= 2200 ? 'Cukup' : dist > 0 ? 'Perlu Ditingkatkan' : '—';
          return `<tr>
            <td class="mono small">${esc(l.date)}</td>
            <td class="mono">${dist ? `${dist} m` : '—'}</td>
            <td><span class="badge ${dist >= 2400 ? 'badge-pass' : dist >= 2200 ? 'badge-warn' : ''}">${pred}</span></td>
            <td class="mono">${l.pushup || '—'}</td>
            <td class="mono">${l.situp || '—'}</td>
            <td><button class="btn btn-sm btn-ghost" data-del-tkk="${esc(l.id)}">Hapus</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : `<p class="muted small">Belum ada catatan latihan fisik. Mulai catat lari 12 menit pertamamu hari ini!</p>`}
    </div>
  `;

  function updateBmi() {
    const hRaw = Number(container.querySelector('#bmiH').value);
    const wRaw = Number(container.querySelector('#bmiW').value);
    const resEl = container.querySelector('#bmiResult');
    if (!hRaw || !wRaw || hRaw <= 0 || wRaw <= 0) {
      resEl.innerHTML = `<strong>Masukkan tinggi &amp; berat badan</strong>Isi kedua angka lebih dari 0 untuk menghitung BMI ideal.`;
      return;
    }
    const h = hRaw / 100;
    const bmi = wRaw / (h * h);
    const status = bmi < 18.5 ? 'Kurus (di bawah ideal)' : bmi < 25 ? 'Normal / Ideal' : bmi < 30 ? 'Berlebih (Overweight)' : 'Obesitas';
    resEl.innerHTML = `<strong>BMI: ${bmi.toFixed(1)} — ${status}</strong>Rentang aman pemeriksaan kesehatan umumnya 18,5 – 24,9.`;
  }
  container.querySelector('#bmiH').addEventListener('input', updateBmi);
  container.querySelector('#bmiW').addEventListener('input', updateBmi);
  updateBmi();

  container.querySelectorAll('[data-chk]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      try {
        const patch = { [cb.dataset.chk]: cb.checked };
        const res = await api.updateTkk({ checklist: patch });
        state.progress.tkk = res.tkk;
        renderTkkView(container);
      } catch (err) {
        cb.checked = !cb.checked;
        toast(`Gagal memperbarui checklist: ${err.message}`);
      }
    });
  });

  container.querySelector('#tkkSaveLog').addEventListener('click', async () => {
    const date = container.querySelector('#tkkDate').value;
    const run = Number(container.querySelector('#tkkRun').value) || 0;
    const pushup = Number(container.querySelector('#tkkPush').value) || 0;
    const situp = Number(container.querySelector('#tkkSit').value) || 0;
    if (!date) return toast('Tanggal latihan wajib diisi.');
    if (run <= 0 && pushup <= 0 && situp <= 0) return toast('Isi minimal satu catatan latihan (lari, push-up, atau sit-up).');
    try {
      const res = await api.updateTkk({ newLog: { date, run, pushup, situp } });
      state.progress.tkk = res.tkk;
      toast('Log latihan TKK tersimpan!');
      renderTkkView(container);
    } catch (err) {
      toast(`Gagal menyimpan log TKK: ${err.message}`);
    }
  });

  container.querySelectorAll('[data-del-tkk]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const res = await api.updateTkk({ deleteLogId: b.dataset.delTkk });
        state.progress.tkk = res.tkk;
        toast('Log latihan dihapus.');
        renderTkkView(container);
      } catch (err) {
        toast(`Gagal menghapus log: ${err.message}`);
      }
    });
  });
}

// ===== 7. RINGKASAN MATERI =====
function renderMateriView(container) {
  const mods = state.materiFilter === 'ALL'
    ? state.materi
    : state.materi.filter((m) => m.category === state.materiFilter);

  container.innerHTML = `
    <div class="tabs">
      ${['ALL', 'TWK', 'TIU', 'TKP', 'SKB_IT', 'SKB_KEBIJAKAN', 'NON_CAT'].map((k) =>
        `<button class="tab-btn ${state.materiFilter === k ? 'active' : ''}" data-mf="${k}">${k === 'ALL' ? 'Semua Modul' : (CAT_LABELS[k] || 'Psikotes & TKK')}</button>`
      ).join('')}
    </div>
    <div class="grid-2">
      ${mods.map((m) => `
        <div class="card">
          <div class="card-header">
            <div>
              <span class="badge ${CAT_BADGE[m.category] || 'badge-warn'} mb-2">${CAT_LABELS[m.category] || 'SKB Non-CAT'}</span>
              <h3 class="card-title mt-1">${esc(m.title)}</h3>
              <p class="card-desc">${esc(m.summary)}</p>
            </div>
          </div>
          <ul class="small" style="padding-left:18px;display:flex;flex-direction:column;gap:8px;margin:0;">
            ${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}
          </ul>
        </div>
      `).join('')}
    </div>
  `;
  container.querySelectorAll('[data-mf]').forEach((b) => {
    b.addEventListener('click', () => { state.materiFilter = b.dataset.mf; renderMateriView(container); });
  });
}

// ===== 8. BANK SOAL & EDITOR =====
function renderBankView(container) {
  const bf = state.bankFilter;

  container.innerHTML = `
    <div class="card mb-2">
      <div class="flex-between gap-2">
        <div class="flex-center flex-wrap gap-2" style="flex:1;">
          <input type="text" id="bkSearch" placeholder="Cari soal, topik, atau pasal..." value="${esc(bf.search)}" style="max-width:250px;"/>
          <select id="bkCat" style="width:auto;">
            <option value="ALL">Semua Kategori (${state.questions.length})</option>
            ${Object.entries(CAT_LABELS).map(([k, v]) => `<option value="${k}" ${bf.category === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <select id="bkDiff" style="width:auto;">
            <option value="ALL" ${bf.difficulty === 'ALL' ? 'selected' : ''}>Semua Level</option>
            <option value="hots" ${bf.difficulty === 'hots' ? 'selected' : ''}>HOTS</option>
            <option value="menengah" ${bf.difficulty === 'menengah' ? 'selected' : ''}>Menengah</option>
            <option value="dasar" ${bf.difficulty === 'dasar' ? 'selected' : ''}>Dasar</option>
          </select>
          <select id="bkSrc" style="width:auto;">
            <option value="ALL" ${bf.source === 'ALL' ? 'selected' : ''}>Semua Sumber</option>
            <option value="bawaan" ${bf.source === 'bawaan' ? 'selected' : ''}>Bawaan</option>
            <option value="kustom" ${bf.source === 'kustom' ? 'selected' : ''}>Kustom / FR</option>
          </select>
        </div>
        <div class="flex-center flex-wrap gap-2">
          <button class="btn btn-sm btn-secondary" id="bkRefreshCacheBtn" title="Muat ulang bank soal terbaru dari server">Segarkan Cache</button>
          <button class="btn btn-sm btn-secondary" id="bkImportBtn">Impor JSON</button>
          <button class="btn btn-sm btn-secondary" id="bkExportBtn">Ekspor</button>
          <button class="btn btn-sm btn-primary" id="bkAddBtn">+ Tambah Soal</button>
        </div>
      </div>
    </div>

    <div class="card" id="bkResults"></div>
  `;

  function syncBankMeta() {
    if (state.meta) {
      state.meta.totalQuestions = state.questions.length;
      state.meta.counts = state.questions.reduce((acc, q) => {
        acc[q.category] = (acc[q.category] || 0) + 1;
        return acc;
      }, {});
    }
    const allOpt = container.querySelector('#bkCat option[value="ALL"]');
    if (allOpt) allOpt.textContent = `Semua Kategori (${state.questions.length})`;
  }

  function renderResults() {
    const resultsEl = container.querySelector('#bkResults');
    if (!resultsEl || state.activeView !== 'bank') return;
    const list = state.questions.filter((q) => {
      if (bf.category !== 'ALL' && q.category !== bf.category) return false;
      if (bf.source !== 'ALL' && q.source !== bf.source) return false;
      if (bf.difficulty !== 'ALL' && q.difficulty !== bf.difficulty) return false;
      if (bf.search && !(`${q.question} ${q.topic} ${q.ref}`.toLowerCase().includes(bf.search.toLowerCase()))) return false;
      return true;
    });

    resultsEl.innerHTML = `
      <p class="small muted mb-2">Menampilkan <strong>${list.length}</strong> soal (HOTS: <strong>${list.filter((q) => q.difficulty === 'hots').length}</strong>).</p>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>ID</th><th>Kategori</th><th>Level</th><th>Topik</th><th>Cuplikan Soal</th><th></th></tr></thead>
        <tbody>${list.slice(0, 800).map((q) => `<tr>
          <td class="mono xs nowrap">${esc(q.id)}</td>
          <td><span class="badge ${CAT_BADGE[q.category] || ''}">${CAT_LABELS[q.category] || q.category}</span></td>
          <td><span class="badge ${q.difficulty === 'hots' ? 'badge-fail' : q.difficulty === 'menengah' ? 'badge-warn' : ''}">${esc((q.difficulty || 'menengah').toUpperCase())}</span></td>
          <td class="small">${esc(q.topic)}</td>
          <td class="small">${esc(q.question.slice(0, 105))}${q.question.length > 105 ? '…' : ''}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm btn-ghost" data-view-q="${esc(q.id)}">Lihat</button>
            ${q.source === 'kustom' ? `<button class="btn btn-sm btn-ghost" style="color:var(--red);" data-del-q="${esc(q.id)}">Hapus</button>` : ''}
          </td>
        </tr>`).join('')}</tbody>
      </table></div>
      ${list.length > 800 ? `<p class="xs muted mt-2">Menampilkan 800 pertama. Gunakan pencarian untuk mempersempit.</p>` : ''}
    `;

    resultsEl.querySelectorAll('[data-view-q]').forEach((b) => {
      b.addEventListener('click', () => {
        const q = state.questions.find((x) => x.id === b.dataset.viewQ);
        if (!q) return;
        openModal(`
          <div class="flex-between mb-2">
            <div class="flex-center flex-wrap"><span class="badge ${CAT_BADGE[q.category] || ''}">${CAT_LABELS[q.category]}</span><span class="badge">${esc(q.topic)}</span></div>
            <button class="icon-btn" id="mClose">✕</button>
          </div>
          <div class="small" style="margin-bottom:12px;">${renderStem(q.question)}</div>
          ${q.svg ? `<div class="q-svg">${q.svg}</div>` : ''}
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${q.options.map((opt, i) => `<div class="small" style="padding:7px 10px;border-radius:8px;background:${(q.category === 'TKP' ? q.scores[i] === 5 : i === q.answer) ? 'var(--green-bg)' : 'var(--surface-alt)'};border:1px solid var(--border);display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <span style="flex:1;min-width:0;"><strong class="mono">${KEYS[i]}.</strong> ${renderInline(opt)}</span>
              ${q.category === 'TKP' ? `<strong class="mono xs" style="white-space:nowrap;flex-shrink:0;padding-top:1px;">${q.scores[i]} pt</strong>` : (i === q.answer ? '<strong class="xs" style="color:var(--green);white-space:nowrap;flex-shrink:0;padding-top:1px;">Kunci</strong>' : '')}
            </div>`).join('')}
          </div>
          <div class="explain-box mt-2"><strong>Pembahasan</strong><div class="explain-body">${renderRichBlock(q.explanation)}</div><div class="xs muted mt-1">${esc(q.ref || '')}</div></div>
        `);
        document.getElementById('mClose').onclick = closeModal;
      });
    });

    resultsEl.querySelectorAll('[data-del-q]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await api.deleteCustomQuestion(b.dataset.delQ);
          state.questions = state.questions.filter((q) => q.id !== b.dataset.delQ);
          syncBankMeta();
          toast('Soal kustom dihapus.');
          renderResults();
        } catch (err) { toast(err.message); }
      });
    });
  }

  let searchTimer = null;
  state.cleanupView = () => {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  };

  container.querySelector('#bkSearch').addEventListener('input', (e) => {
    bf.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (state.activeView !== 'bank') return;
      renderResults();
    }, 180);
  });
  container.querySelector('#bkCat').addEventListener('change', (e) => { bf.category = e.target.value; renderResults(); });
  container.querySelector('#bkDiff').addEventListener('change', (e) => { bf.difficulty = e.target.value; renderResults(); });
  container.querySelector('#bkSrc').addEventListener('change', (e) => { bf.source = e.target.value; renderResults(); });

  container.querySelector('#bkRefreshCacheBtn')?.addEventListener('click', async () => {
    try {
      await api.clearLocalDataCache();
      const [meta, qRes, mRes] = await Promise.all([
        api.getMeta({ force: true }),
        api.getQuestions('ALL'),
        api.getMateri()
      ]);
      state.meta = meta;
      state.questions = qRes.questions;
      state.materi = mRes.modules;
      state.pejuang.loaded = false;
      syncBankMeta();
      renderResults();
      toast('Cache bank soal diperbarui dari server.');
    } catch (err) {
      toast(`Gagal menyegarkan cache: ${err.message}`);
    }
  });
  container.querySelector('#bkAddBtn').addEventListener('click', openAddQuestionModal);
  container.querySelector('#bkExportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.questions, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bank-soal-cpns-djp-${new Date().toLocaleDateString('en-CA')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  container.querySelector('#bkImportBtn').addEventListener('click', () => {
    const card = openModal(`
      <h3 class="card-title mb-2">Impor Soal JSON (Array)</h3>
      <p class="xs muted mb-2">Format tiap item: <code>{ category, topic, question, options[5], answer (0..4) atau scores[5] untuk TKP, explanation, ref }</code>.</p>
      <textarea id="impArea" style="min-height:180px;font-family:var(--mono);font-size:0.78rem;" placeholder='[{"category":"SKB_KEBIJAKAN","topic":"Coretax","question":"...","options":["A","B","C","D","E"],"answer":0,"explanation":"..."}]'></textarea>
      <div class="flex-between mt-3">
        <button class="btn btn-secondary" id="mCancel">Batal</button>
        <button class="btn btn-primary" id="mImpGo">Impor Sekarang</button>
      </div>
    `);
    card.querySelector('#mCancel').onclick = closeModal;
    card.querySelector('#mImpGo').onclick = async () => {
      try {
        const items = JSON.parse(card.querySelector('#impArea').value);
        if (!Array.isArray(items)) throw new Error('JSON harus berupa array [...]');
        const res = await api.importCustomQuestions(items);
        const qRes = await api.getQuestions('ALL');
        state.questions = qRes.questions;
        syncBankMeta();
        closeModal();
        toast(`Berhasil mengimpor ${res.added} soal baru!`);
        renderResults();
      } catch (err) { toast(`Gagal impor: ${err.message}`); }
    };
  });

  renderResults();
}

function openAddQuestionModal() {
  const card = openModal(`
    <div class="flex-between mb-2">
      <h3 class="card-title">Tambah Soal Pribadi / Catatan FR</h3>
      <button class="icon-btn" id="mClose">✕</button>
    </div>
    <div class="grid-3">
      <div><label class="field-label">Kategori</label>
        <select id="nqCat">${Object.entries(CAT_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </div>
      <div><label class="field-label">Topik</label><input type="text" id="nqTopic" value="Coretax & DJP"/></div>
      <div><label class="field-label">Level</label>
        <select id="nqDiff"><option value="dasar">Dasar</option><option value="menengah" selected>Menengah</option><option value="hots">HOTS</option></select>
      </div>
    </div>
    <div class="mt-2"><label class="field-label">Pertanyaan</label><textarea id="nqQ" placeholder="Tulis pertanyaan lengkap..."></textarea></div>
    <div class="mt-2" style="display:flex;flex-direction:column;gap:6px;">
      ${KEYS.map((k, i) => `<input type="text" id="nqOpt${i}" placeholder="Pilihan ${k}"/>`).join('')}
    </div>
    <div class="grid-2 mt-2" id="nqKeyWrap">
      <div><label class="field-label">Kunci Jawaban</label>
        <select id="nqAns">${KEYS.map((k, i) => `<option value="${i}">${k}</option>`).join('')}</select>
      </div>
      <div><label class="field-label">Referensi / Sumber</label><input type="text" id="nqRef" placeholder="mis. UU HPP / FR"/></div>
    </div>
    <div class="mt-2"><label class="field-label">Pembahasan</label><textarea id="nqExp" placeholder="Jelaskan alasan jawaban benar..."></textarea></div>
    <div class="flex-between mt-3">
      <button class="btn btn-secondary" id="mCancel">Batal</button>
      <button class="btn btn-primary" id="nqSave">Simpan Soal</button>
    </div>
  `);
  card.querySelector('#mClose').onclick = closeModal;
  card.querySelector('#mCancel').onclick = closeModal;
  card.querySelector('#nqCat').addEventListener('change', (e) => {
    const isTkp = e.target.value === 'TKP';
    card.querySelector('#nqKeyWrap').firstElementChild.innerHTML = isTkp
      ? `<label class="field-label">Skor TKP (A,B,C,D,E)</label><input type="text" id="nqScores" value="5,4,3,2,1"/>`
      : `<label class="field-label">Kunci Jawaban</label><select id="nqAns">${KEYS.map((k, i) => `<option value="${i}">${k}</option>`).join('')}</select>`;
  });
  card.querySelector('#nqSave').onclick = async () => {
    const category = card.querySelector('#nqCat').value;
    const payload = {
      category,
      topic: card.querySelector('#nqTopic').value,
      difficulty: card.querySelector('#nqDiff').value,
      question: card.querySelector('#nqQ').value,
      options: KEYS.map((_, i) => card.querySelector(`#nqOpt${i}`).value),
      explanation: card.querySelector('#nqExp').value,
      ref: card.querySelector('#nqRef').value
    };
    if (category === 'TKP') {
      payload.scores = card.querySelector('#nqScores').value.split(',').map((s) => Number(s.trim()));
    } else {
      payload.answer = Number(card.querySelector('#nqAns').value);
    }
    try {
      const res = await api.addCustomQuestion(payload);
      state.questions.push(res.item);
      if (state.meta) {
        state.meta.totalQuestions = state.questions.length;
        state.meta.counts = state.questions.reduce((acc, q) => {
          acc[q.category] = (acc[q.category] || 0) + 1;
          return acc;
        }, {});
      }
      closeModal();
      toast('Soal kustom berhasil ditambahkan!');
      navigate('bank');
    } catch (err) {
      toast(err.message);
    }
  };
}

// ===== 9. RIWAYAT & ANALITIK =====
function renderHistoryView(container) {
  const attempts = state.progress.attempts || [];
  const psiLogs = state.progress.psikotesLogs || [];
  const targetSkb = state.progress.profile?.targetSkb ?? 80;
  const hf = state.historyFilter || 'all';

  const skdPts = [...attempts].filter((a) => isSkdType(a.type)).slice(0, 12).reverse().map((a, i) => ({
    label: `#${i + 1}`,
    value: isSkdFullType(a.type) ? a.summary.totalScore : Math.round((a.summary.totalScore / Math.max(1, a.summary.maxScore)) * 550)
  }));
  const skbPts = [...attempts].filter((a) => String(a.type).startsWith('skb_')).slice(0, 12).reverse().map((a, i) => ({
    label: `#${i + 1}`,
    value: a.summary.pct
  }));
  const mastery = computeTopicMastery();

  const unified = [
    ...attempts.map((a) => {
      const kind = isSkdType(a.type)
        ? 'skd'
        : String(a.type).startsWith('skb_') ? 'skb' : 'drill';
      return {
        kind,
        isPsi: false,
        id: a.id,
        title: a.title,
        createdAt: a.createdAt,
        duration: a.elapsedSec,
        displayScore: a.summary.displayScore,
        pass: a.summary.pass,
        raw: a
      };
    }),
    ...psiLogs.map((l) => {
      const isKec = String(l.type).startsWith('Kecermatan');
      const dur = l.elapsedSec || (isKec ? l.secPerCol : (l.columns || 1) * (l.secPerCol || 0));
      const good = isKec ? l.accuracy >= 85 : l.accuracy >= 85 && l.stability >= 70;
      return {
        kind: 'psikotes',
        isPsi: true,
        id: l.id,
        title: `Psikotes · ${l.type}`,
        createdAt: l.createdAt,
        duration: dur,
        displayScore: `${l.accuracy}% · ${l.stability}${isKec ? '/mnt' : '%'}`,
        pass: good ? true : null,
        raw: l
      };
    })
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const filtered = hf === 'all'
    ? unified
    : hf === 'pejuang'
      ? unified.filter((u) => !u.isPsi && String(u.raw?.type || '').startsWith('pejuang_'))
      : unified.filter((u) => u.kind === hf);

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div><h3 class="card-title">Tren Skor SKD (Skala 550)</h3><p class="card-desc">Garis putus = total NAB minimum umum (311).</p></div>
        </div>
        ${renderLineChart(skdPts, { maxVal: 550, minVal: 200, threshold: 311, thresholdLabel: 'Min 311', color: 'var(--blue)' })}
      </div>
      <div class="card">
        <div class="card-header">
          <div><h3 class="card-title">Tren Akurasi SKB (%)</h3><p class="card-desc">Garis putus = target pribadi SKB (${targetSkb}%).</p></div>
        </div>
        ${renderLineChart(skbPts, { maxVal: 100, minVal: 0, threshold: targetSkb, thresholdLabel: `Target ${targetSkb}%`, color: '#c9972c', unit: '%' })}
      </div>
    </div>

    <div class="card mt-3">
      <h3 class="card-title mb-2">Penguasaan per Sub-Topik (Dari Terlemah ke Terkuat)</h3>
      ${renderMasteryBars(mastery)}
    </div>

    <div class="card mt-3">
      <div class="card-header">
        <div><h3 class="card-title">Daftar Riwayat Ujian &amp; Psikotes (${unified.length})</h3><p class="card-desc">Semua sesi SKD, SKB, Latihan Fokus, dan Psikotes tersimpan dalam satu riwayat terpadu.</p></div>
        <button class="btn btn-sm btn-danger" id="resetAllBtn">Reset Semua Progres</button>
      </div>
      <div class="tabs mb-2">
        ${[
          ['all', `Semua (${unified.length})`],
          ['skd', `SKD (${unified.filter((u) => u.kind === 'skd').length})`],
          ['pejuang', `Pejuang ASN (${unified.filter((u) => !u.isPsi && String(u.raw?.type || '').startsWith('pejuang_')).length})`],
          ['skb', `SKB (${unified.filter((u) => u.kind === 'skb').length})`],
          ['drill', `Latihan (${unified.filter((u) => u.kind === 'drill').length})`],
          ['psikotes', `Psikotes (${unified.filter((u) => u.kind === 'psikotes').length})`]
        ].map(([k, lbl]) => `<button class="tab-btn ${hf === k ? 'active' : ''}" data-hf="${k}">${lbl}</button>`).join('')}
      </div>
      ${filtered.length ? `<div class="table-wrap"><table class="data-table">
        <thead><tr><th>Tanggal</th><th>Judul Sesi</th><th>Durasi</th><th>Skor</th><th>Status</th><th></th></tr></thead>
        <tbody>${filtered.map((u) => `<tr>
          <td class="xs muted">${new Date(u.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</td>
          <td><strong>${esc(u.title)}</strong></td>
          <td class="mono small">${formatClock(u.duration)}</td>
          <td class="mono"><strong>${esc(u.displayScore)}</strong></td>
          <td>${u.isPsi ? (u.pass === true ? '<span class="badge badge-pass">Optimal</span>' : '<span class="badge badge-warn">Latihan</span>') : (u.pass === true ? '<span class="badge badge-pass">Lulus</span>' : u.pass === false ? '<span class="badge badge-fail">Belum</span>' : '<span class="badge">Latihan</span>')}</td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm btn-secondary" data-open-kind="${u.kind}" data-open-id="${esc(u.id)}">${u.isPsi ? 'Hasil' : 'Pembahasan'}</button>
            <button class="btn btn-sm btn-ghost" style="color:var(--red);" data-del-kind="${u.kind}" data-del-id="${esc(u.id)}">Hapus</button>
          </td>
        </tr>`).join('')}</tbody>
      </table></div>` : `<p class="muted small">Belum ada riwayat pada kategori ini.</p>`}
    </div>
  `;

  container.querySelectorAll('[data-hf]').forEach((b) => {
    b.addEventListener('click', () => {
      state.historyFilter = b.dataset.hf;
      renderHistoryView(container);
    });
  });
  container.querySelectorAll('[data-open-id]').forEach((b) => {
    b.addEventListener('click', () => {
      const { openKind, openId } = b.dataset;
      if (openKind === 'psikotes') {
        const log = psiLogs.find((x) => x.id === openId);
        if (log) {
          const isKr = !String(log.type).startsWith('Kecermatan');
          openPsikotesReportModal(log, {
            onRetry: () => startPsikotes(
              isKr ? 'kraepelin' : 'kecermatan',
              isKr ? { cols: log.columns || 8, secPerCol: log.secPerCol || 20 } : { duration: log.secPerCol || 60, mode: log.mode || 'symbols' },
              Boolean(state.strictMode)
            )
          });
        }
      } else {
        const att = attempts.find((x) => x.id === openId);
        if (att) openReportModal(att);
      }
    });
  });
  container.querySelectorAll('[data-del-id]').forEach((b) => {
    b.addEventListener('click', async () => {
      const { delKind, delId } = b.dataset;
      try {
        if (delKind === 'psikotes') {
          const res = await api.deletePsikotesLog(delId);
          state.progress.psikotesLogs = res.psikotesLogs;
        } else {
          await api.deleteAttempt(delId);
          state.progress.attempts = state.progress.attempts.filter((x) => x.id !== delId);
        }
        toast('Riwayat dihapus.');
        renderHistoryView(container);
      } catch (err) {
        toast(`Gagal menghapus riwayat: ${err.message}`);
      }
    });
  });
  container.querySelector('#resetAllBtn').addEventListener('click', () => {
    openModal(`
      <h3 class="card-title">Reset seluruh progres belajar?</h3>
      <p class="small muted mt-1">Riwayat try out, bookmark, daftar soal salah, log Psikotes, dan checklist TKK akan dihapus (bank soal tetap aman).</p>
      <div class="flex-between mt-3">
        <button class="btn btn-secondary" id="mCancel">Batal</button>
        <button class="btn btn-danger" id="mReset">Ya, Reset</button>
      </div>
    `);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mReset').onclick = async () => {
      try {
        state.progress = await api.resetProgress();
        closeModal();
        updateChrome();
        toast('Progres berhasil direset.');
        renderHistoryView(container);
      } catch (err) {
        toast(`Gagal mereset progres: ${err.message}`);
      }
    };
  });
}

init();
