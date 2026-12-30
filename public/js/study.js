const KEYS = ['A', 'B', 'C', 'D', 'E'];

const TRACKS = {
  skd: {
    label: 'Belajar SKD (TWK · TIU · TKP)',
    short: 'SKD',
    cats: ['TWK', 'TIU', 'TKP'],
    desc: 'Pahami materi & bank soal SKD per sub-topik tanpa tekanan timer. Tandai soal yang sudah paham atau perlu diulang.'
  },
  skb: {
    label: 'Belajar SKB (Teknis IT · Kebijakan & DJP)',
    short: 'SKB',
    cats: ['SKB_IT', 'SKB_KEBIJAKAN'],
    desc: 'Dalami kisi-kisi B/5457 Pranata Komputer & Analis Kebijakan beserta regulasi Kemenkeu/DJP terbaru tanpa timer.'
  }
};

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function renderStudyHub(container, {
  questions,
  materi,
  progress,
  studyState,
  catLabels,
  catBadge,
  esc,
  onStateChange,
  onStartStudy,
  onQuickDrill
}) {
  const trackKey = studyState.track === 'skb' ? 'skb' : 'skd';
  const track = TRACKS[trackKey];
  const validCats = track.cats;
  const activeCat = validCats.includes(studyState.category) ? studyState.category : 'ALL';
  const activeFilter = studyState.filter || 'unmastered';

  const masteredSet = new Set(progress.masteredIds || []);
  const wrongSet = new Set(progress.wrongIds || []);
  const bmSet = new Set(progress.bookmarks || []);

  const trackQuestions = questions.filter((q) => validCats.includes(q.category));
  const trackMastered = trackQuestions.filter((q) => masteredSet.has(q.id)).length;
  const trackPct = trackQuestions.length ? Math.round((trackMastered / trackQuestions.length) * 100) : 0;

  const catSummary = validCats.map((cat) => {
    const list = trackQuestions.filter((q) => q.category === cat);
    const done = list.filter((q) => masteredSet.has(q.id)).length;
    return { cat, total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
  });

  const scopedQuestions = activeCat === 'ALL'
    ? trackQuestions
    : trackQuestions.filter((q) => q.category === activeCat);

  function applyStudyFilter(list) {
    if (activeFilter === 'unmastered') return list.filter((q) => !masteredSet.has(q.id));
    if (activeFilter === 'wrong') return list.filter((q) => wrongSet.has(q.id));
    if (activeFilter === 'bookmark') return list.filter((q) => bmSet.has(q.id));
    return list;
  }

  const matchingMateri = (materi || []).filter((m) =>
    activeCat === 'ALL' ? validCats.includes(m.category) : m.category === activeCat
  );

  // Group scoped questions by (category, topic)
  const topicMap = new Map();
  for (const q of scopedQuestions) {
    const key = `${q.category}::${q.topic || 'Umum'}`;
    if (!topicMap.has(key)) {
      topicMap.set(key, {
        key,
        category: q.category,
        topic: q.topic || 'Umum',
        items: [],
        mastered: 0,
        wrong: 0,
        bookmarked: 0
      });
    }
    const g = topicMap.get(key);
    g.items.push(q);
    if (masteredSet.has(q.id)) g.mastered++;
    if (wrongSet.has(q.id)) g.wrong++;
    if (bmSet.has(q.id)) g.bookmarked++;
  }

  const topicGroups = [...topicMap.values()].sort((a, b) => {
    const catDiff = validCats.indexOf(a.category) - validCats.indexOf(b.category);
    if (catDiff !== 0) return catDiff;
    return a.topic.localeCompare(b.topic, 'id');
  });

  const filteredTrackCount = applyStudyFilter(scopedQuestions).length;

  container.innerHTML = `
    <div class="tabs">
      <button class="tab-btn ${trackKey === 'skd' ? 'active' : ''}" data-strack="skd">${TRACKS.skd.label}</button>
      <button class="tab-btn ${trackKey === 'skb' ? 'active' : ''}" data-strack="skb">${TRACKS.skb.label}</button>
    </div>

    <div class="card mb-2">
      <div class="flex-between" style="align-items:flex-start;">
        <div style="flex:1;min-width:240px;">
          <div class="flex-center flex-wrap gap-2 mb-1">
            <span class="badge badge-pass">Tanpa Timer</span>
            <span class="badge badge-skb">${trackQuestions.length} Soal Kurasi</span>
          </div>
          <h3 class="card-title">Progres Belajar ${track.short}</h3>
          <p class="card-desc">${track.desc}</p>
        </div>
        <div style="text-align:right;min-width:140px;">
          <div class="mono" style="font-size:1.45rem;font-weight:800;color:var(--green);">${trackPct}%</div>
          <div class="xs muted">${trackMastered} / ${trackQuestions.length} soal dikuasai</div>
        </div>
      </div>

      <div class="progress-track mt-2"><div class="progress-fill" style="width:${trackPct}%;background:var(--green);"></div></div>

      <div class="flex flex-wrap gap-2 mt-2">
        ${catSummary.map((c) => `
          <span class="badge ${catBadge[c.cat] || ''}">${esc(catLabels[c.cat] || c.cat)}: ${c.done}/${c.total} (${c.pct}%)</span>
        `).join('')}
      </div>

      <div class="flex-between mt-3" style="padding-top:14px;border-top:1px solid var(--border);gap:12px;">
        <div class="flex-center flex-wrap gap-2">
          <button class="tab-btn ${activeCat === 'ALL' ? 'active' : ''}" data-scat="ALL">Semua (${trackQuestions.length})</button>
          ${validCats.map((cat) => {
            const cnt = trackQuestions.filter((q) => q.category === cat).length;
            return `<button class="tab-btn ${activeCat === cat ? 'active' : ''}" data-scat="${cat}">${esc(catLabels[cat] || cat)} (${cnt})</button>`;
          }).join('')}
        </div>
        <div class="flex-center flex-wrap gap-2">
          <select id="studyFilterSel" style="width:auto;" aria-label="Filter soal belajar">
            <option value="unmastered" ${activeFilter === 'unmastered' ? 'selected' : ''}>Prioritas Belum Paham</option>
            <option value="all" ${activeFilter === 'all' ? 'selected' : ''}>Semua Soal</option>
            <option value="wrong" ${activeFilter === 'wrong' ? 'selected' : ''}>Perlu Ulang (${scopedQuestions.filter((q) => wrongSet.has(q.id)).length})</option>
            <option value="bookmark" ${activeFilter === 'bookmark' ? 'selected' : ''}>Ditandai (${scopedQuestions.filter((q) => bmSet.has(q.id)).length})</option>
          </select>
          <button class="btn btn-primary btn-sm" id="studyTrackStartBtn" ${scopedQuestions.length === 0 ? 'disabled' : ''}>
            Mulai Belajar ${activeCat === 'ALL' ? track.short : esc(catLabels[activeCat] || activeCat)} (${filteredTrackCount || scopedQuestions.length})
          </button>
        </div>
      </div>
    </div>

    ${matchingMateri.length ? `
      <details class="study-accordion mb-2">
        <summary>
          <span>Ringkasan Konsep &amp; Regulasi ${activeCat === 'ALL' ? track.short : esc(catLabels[activeCat] || activeCat)} (${matchingMateri.length} modul)</span>
          <span class="xs muted">Klik untuk buka/tutup</span>
        </summary>
        <div class="grid-2 mt-2">
          ${matchingMateri.map((m) => `
            <div class="study-materi-card">
              <span class="badge ${catBadge[m.category] || ''}">${esc(catLabels[m.category] || m.category)}</span>
              <h4 class="small" style="font-weight:700;margin-top:6px;">${esc(m.title)}</h4>
              <p class="xs muted mt-1">${esc(m.summary)}</p>
              <ul class="xs" style="padding-left:16px;margin:8px 0 0;display:flex;flex-direction:column;gap:5px;">
                ${(m.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}
              </ul>
            </div>
          `).join('')}
        </div>
      </details>
    ` : ''}

    <div class="grid-2 mt-2">
      ${topicGroups.map((g) => {
        const pct = g.items.length ? Math.round((g.mastered / g.items.length) * 100) : 0;
        const barColor = pct >= 80 ? 'var(--green)' : pct >= 40 ? 'var(--gold)' : 'var(--navy-2)';
        const filteredLen = applyStudyFilter(g.items).length;
        const emptyFiltered = activeFilter !== 'all' && filteredLen === 0;
        const btnNote = activeFilter === 'unmastered'
          ? (filteredLen > 0 ? `${filteredLen} belum paham` : 'Ulang semua')
          : activeFilter === 'wrong'
            ? `${filteredLen} perlu ulang`
            : activeFilter === 'bookmark'
              ? `${filteredLen} ditandai`
              : `${g.items.length} soal`;
        return `
          <div class="study-topic-card">
            <div class="flex-between" style="align-items:flex-start;gap:8px;">
              <div style="min-width:0;">
                <span class="badge ${catBadge[g.category] || ''}">${esc(catLabels[g.category] || g.category)}</span>
                <h4 class="card-title mt-1">${esc(g.topic)}</h4>
              </div>
              <div class="flex-center flex-wrap" style="gap:4px;">
                ${g.wrong > 0 ? `<span class="badge badge-fail">${g.wrong} ulang</span>` : ''}
                ${g.bookmarked > 0 ? `<span class="badge badge-warn">★ ${g.bookmarked}</span>` : ''}
              </div>
            </div>
            <div>
              <div class="flex-between xs muted" style="margin-bottom:4px;">
                <span>Penguasaan</span>
                <span class="mono" style="font-weight:700;color:${pct >= 80 ? 'var(--green)' : 'var(--text)'};">${g.mastered}/${g.items.length} (${pct}%)</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${barColor};"></div></div>
            </div>
            <div class="flex-between gap-2 mt-1" style="padding-top:8px;border-top:1px solid var(--border);">
              <button class="btn btn-sm btn-primary" style="flex:1;" data-study-key="${esc(g.key)}" ${(activeFilter === 'wrong' || activeFilter === 'bookmark') && emptyFiltered ? 'disabled' : ''}>
                Belajar Santai <span class="xs" style="opacity:0.85;">(${btnNote})</span>
              </button>
              <button class="btn btn-sm btn-secondary" data-drill-cat="${esc(g.category)}" data-drill-topic="${esc(g.topic)}">
                Uji Cepat
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('[data-strack]').forEach((b) => {
    b.addEventListener('click', () => {
      onStateChange({ track: b.dataset.strack, category: 'ALL' });
    });
  });

  container.querySelectorAll('[data-scat]').forEach((b) => {
    b.addEventListener('click', () => {
      onStateChange({ category: b.dataset.scat });
    });
  });

  container.querySelector('#studyFilterSel').addEventListener('change', (e) => {
    onStateChange({ filter: e.target.value });
  });

  container.querySelector('#studyTrackStartBtn').addEventListener('click', () => {
    let pool = applyStudyFilter(scopedQuestions);
    if (!pool.length) pool = scopedQuestions;
    const label = activeCat === 'ALL' ? track.short : (catLabels[activeCat] || activeCat);
    onStartStudy({
      title: `Mode Belajar ${label}`,
      questions: shuffle(pool)
    });
  });

  container.querySelectorAll('[data-study-key]').forEach((b) => {
    b.addEventListener('click', () => {
      const grp = topicGroups.find((x) => x.key === b.dataset.studyKey);
      if (!grp) return;
      let pool = applyStudyFilter(grp.items);
      if (!pool.length && activeFilter === 'unmastered') pool = grp.items;
      if (!pool.length) return;
      onStartStudy({
        title: `Belajar · ${catLabels[grp.category] || grp.category} — ${grp.topic}`,
        questions: shuffle(pool)
      });
    });
  });

  container.querySelectorAll('[data-drill-topic]').forEach((b) => {
    b.addEventListener('click', () => {
      onQuickDrill(b.dataset.drillCat, b.dataset.drillTopic);
    });
  });
}

export function launchStudySession({
  title,
  questions,
  overlay,
  progress,
  formationKode = 'JP4291044',
  catLabels,
  catBadge,
  esc,
  renderStem,
  renderInline,
  renderExplain,
  openModal,
  closeModal,
  onSetStatus,
  onToggleBookmark,
  onClose,
  resume = null,
  onSaveSession,
  onClearSession
}) {
  const safeQuestions = resume && Array.isArray(resume.questions) && resume.questions.length
    ? resume.questions
    : questions.map((q) => {
        if (q.fixedOptions) return q;
        if (!Array.isArray(q.options) || q.options.length !== 5) return q;
        const combined = `${q.options.join(' ')} ${q.explanation || ''}`;
        if (/\b(opsi [a-e]|pilihan [a-e]|a dan b|b dan c|semua jawaban|keduanya benar|di atas benar|tidak ada jawaban|p > q|q > p|p = q|kotak [1-4]|kalimat \([1-5]\)|pernyataan \(1\) saja cukup)\b|\b[a-e]\s*\(\s*skor|\(\s*[a-e]\s*\)\s+[^\n]{0,160}?\bpoin\s+[1-5]\b|(?:^|\n)\s*[a-e]\.\s+|\bjawaban(?:\s+(?:tepat|benar|akhir))?\s*[:=]\s*[a-e]\b/i.test(combined)) {
          return q;
        }
        const indices = shuffle([0, 1, 2, 3, 4]);
        const options = indices.map((i) => q.options[i]);
        if (q.category === 'TKP' && Array.isArray(q.scores)) {
          return { ...q, options, scores: indices.map((i) => q.scores[i]) };
        }
        return { ...q, options, answer: indices.indexOf(q.answer) };
      });

  let idx = Number.isInteger(resume?.idx) ? Math.max(0, Math.min(safeQuestions.length - 1, resume.idx)) : 0;
  let autoReveal = Boolean(resume?.autoReveal);
  let active = true;
  const selections = Array.isArray(resume?.selections) && resume.selections.length === safeQuestions.length
    ? [...resume.selections]
    : new Array(safeQuestions.length).fill(null);
  const revealedSet = new Set(Array.isArray(resume?.revealed) ? resume.revealed : []);
  const seenSet = new Set(Array.isArray(resume?.seen) && resume.seen.length ? resume.seen : [idx]);
  const sessionMastered = new Set(Array.isArray(resume?.sessionMastered) ? resume.sessionMastered : []);
  const sessionReview = new Set(Array.isArray(resume?.sessionReview) ? resume.sessionReview : []);

  function persist() {
    if (!active || typeof onSaveSession !== 'function') return;
    onSaveSession({
      kind: 'study',
      title,
      formationKode,
      questions: safeQuestions,
      idx,
      autoReveal,
      selections,
      revealed: [...revealedSet],
      seen: [...seenSet],
      sessionMastered: [...sessionMastered],
      sessionReview: [...sessionReview]
    });
  }

  function onVisibility() {
    if (active && document.hidden) persist();
  }

  function onPageHide() {
    if (active) persist();
  }

  function cleanup() {
    active = false;
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function isMastered(id) {
    return (progress.masteredIds || []).includes(id);
  }

  function isReview(id) {
    return (progress.wrongIds || []).includes(id);
  }

  function isBookmarked(id) {
    return (progress.bookmarks || []).includes(id);
  }

  function chooseOption(optIdx) {
    if (!active) return;
    selections[idx] = optIdx;
    revealedSet.add(idx);
    persist();
    render();
  }

  function revealCurrent() {
    if (!active) return;
    revealedSet.add(idx);
    persist();
    render();
  }

  function moveTo(nextIdx) {
    if (!active || nextIdx < 0 || nextIdx >= safeQuestions.length) return;
    idx = nextIdx;
    seenSet.add(idx);
    persist();
    render({ resetScroll: true });
  }

  async function toggleMastered() {
    if (!active) return;
    const q = safeQuestions[idx];
    const nextMode = isMastered(q.id) ? 'clear' : 'mastered';
    await onSetStatus(q.id, nextMode);
    if (nextMode === 'mastered') {
      sessionMastered.add(q.id);
      sessionReview.delete(q.id);
    } else {
      sessionMastered.delete(q.id);
    }
    persist();
    render();
  }

  async function toggleReview() {
    if (!active) return;
    const q = safeQuestions[idx];
    const nextMode = isReview(q.id) ? 'clear' : 'review';
    await onSetStatus(q.id, nextMode);
    if (nextMode === 'review') {
      sessionReview.add(q.id);
      sessionMastered.delete(q.id);
    } else {
      sessionReview.delete(q.id);
    }
    persist();
    render();
  }

  async function toggleBookmark() {
    if (!active) return;
    const q = safeQuestions[idx];
    await onToggleBookmark(q.id);
    render();
  }

  function finishSession() {
    if (typeof onClearSession === 'function') onClearSession();
    cleanup();
    const total = safeQuestions.length;
    const masteredTotal = safeQuestions.filter((q) => isMastered(q.id)).length;
    const reviewTotal = safeQuestions.filter((q) => isReview(q.id)).length;

    const card = openModal(`
      <div class="flex-between mb-2">
        <div>
          <h2 style="font-size:1.25rem;font-weight:800;">Ringkasan Sesi Belajar</h2>
          <p class="xs muted">${esc(title)}</p>
        </div>
        <button class="icon-btn" id="stCloseX">✕</button>
      </div>
      <div class="modal-stats-3 mt-2">
        <div class="spec-box"><b>${seenSet.size}/${total}</b><small>Dibuka</small></div>
        <div class="spec-box"><b style="color:var(--green);">${masteredTotal}</b><small>Sudah Paham</small></div>
        <div class="spec-box"><b style="color:var(--red);">${reviewTotal}</b><small>Perlu Ulang</small></div>
      </div>
      <div class="explain-box mt-2">
        <strong>Progres Tersimpan</strong>
        Dalam sesi ini Anda menandai <strong>${sessionMastered.size}</strong> soal sebagai paham dan <strong>${sessionReview.size}</strong> soal perlu diulang. Gunakan tombol <strong>Uji Cepat</strong> pada sub-topik untuk menguji retensi Anda.
      </div>
      <div class="flex-between mt-3">
        <button class="btn btn-primary" id="stDoneBtn" style="margin-left:auto;">Kembali ke Mode Belajar</button>
      </div>
    `);
    const closeAndRefresh = () => {
      closeModal();
      if (onClose) onClose();
    };
    card.querySelector('#stCloseX').onclick = closeAndRefresh;
    card.querySelector('#stDoneBtn').onclick = closeAndRefresh;
  }

  function onKey(e) {
    if (!active || !document.getElementById('modalBackdrop')?.classList.contains('hidden')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    const k = e.key.toUpperCase();
    if (KEYS.includes(k)) chooseOption(KEYS.indexOf(k));
    else if (k >= '1' && k <= '5') chooseOption(Number(k) - 1);
    else if (e.key === ' ') { e.preventDefault(); revealCurrent(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveTo(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveTo(idx - 1); }
    else if (k === 'P') toggleMastered();
    else if (k === 'U') toggleReview();
    else if (k === 'B') toggleBookmark();
  }

  function render({ resetScroll = false } = {}) {
    if (!active) return;
    const prevBodyScroll = resetScroll ? 0 : (overlay.querySelector('.exam-body')?.scrollTop || 0);
    const prevPaneScroll = resetScroll ? 0 : (overlay.querySelector('.question-pane')?.scrollTop || 0);

    const q = safeQuestions[idx];
    const chosen = selections[idx];
    const revealed = autoReveal || revealedSet.has(idx);
    const mastered = isMastered(q.id);
    const review = isReview(q.id);
    const bm = isBookmarked(q.id);

    const masteredCount = safeQuestions.filter((x) => isMastered(x.id)).length;
    const reviewCount = safeQuestions.filter((x) => isReview(x.id) && !isMastered(x.id)).length;
    const remainCount = safeQuestions.length - masteredCount - reviewCount;

    overlay.innerHTML = `
      <div class="exam-header">
        <div class="exam-title">
          <strong>${esc(title)}</strong>
          <span>Mode Belajar · Tanpa Timer · ${esc(formationKode)} · Soal ${idx + 1} dari ${safeQuestions.length}</span>
        </div>
        <div class="flex-center gap-2">
          <div class="study-pill" id="studyProgressPill">Paham ${masteredCount}/${safeQuestions.length}</div>
          <button class="btn btn-sm ${autoReveal ? 'btn-gold' : 'btn-secondary'}" id="flashToggleBtn" title="Tampilkan kunci dan pembahasan otomatis">
            ${autoReveal ? 'Flashcard: ON' : 'Flashcard: OFF'}
          </button>
          <button class="btn btn-sm btn-danger" id="exitStudyBtn">Selesai Belajar</button>
        </div>
      </div>

      <div class="exam-body">
        <section class="question-pane">
          <div class="q-head">
            <div class="flex-center flex-wrap">
              <span class="q-num">No. ${idx + 1}</span>
              <span class="badge ${catBadge[q.category] || ''}">${esc(catLabels[q.category] || q.category)}</span>
              <span class="badge">${esc(q.topic)}</span>
              ${q.difficulty ? `<span class="badge">${esc(q.difficulty.toUpperCase())}</span>` : ''}
              ${mastered ? '<span class="badge badge-pass">✓ Paham</span>' : ''}
              ${!mastered && review ? '<span class="badge badge-fail">Perlu Ulang</span>' : ''}
            </div>
            <button class="btn btn-sm ${bm ? 'btn-gold' : 'btn-secondary'}" id="stBmBtn" title="Bookmark (B)">
              ${bm ? '★ Ditandai' : '☆ Tandai'}
            </button>
          </div>

          <div class="q-stem">${renderStem(q.question)}</div>
          ${q.svg ? `<div class="q-svg">${q.svg}</div>` : ''}

          <div class="options-list">
            ${q.options.map((opt, oi) => {
              let cls = 'option-item';
              if (chosen === oi) cls += ' selected';
              if (revealed) {
                if (q.category === 'TKP') {
                  if (q.scores[oi] === 5) cls += ' correct';
                  else if (chosen === oi && q.scores[oi] < 5) cls += ' wrong';
                } else {
                  if (oi === q.answer) cls += ' correct';
                  else if (chosen === oi && oi !== q.answer) cls += ' wrong';
                }
              }
              const scoreBadge = revealed && q.category === 'TKP'
                ? `<span class="opt-score-pill">Skor ${q.scores[oi]}</span>`
                : '';
              return `<button class="${cls}" data-sopt="${oi}" type="button">
                <span class="opt-key">${KEYS[oi]}</span>
                <span class="opt-text">${renderInline(opt)}</span>
                ${scoreBadge}
              </button>`;
            }).join('')}
          </div>

          ${!revealed ? `
            <div class="mt-3">
              <button class="btn btn-secondary" id="stRevealBtn">Lihat Kunci &amp; Pembahasan (Space)</button>
            </div>
          ` : `
            <div class="explain-box">
              <strong>Pembahasan ${q.category === 'TKP' ? '(Skor 5 = Paling Optimal)' : `· Kunci: ${KEYS[q.answer]}`}</strong>
              <div class="explain-body">${(renderExplain || renderInline)(q.explanation)}</div>
              ${q.ref ? `<div class="xs muted mt-1">Referensi: ${esc(q.ref)}</div>` : ''}
            </div>
          `}

          <div class="q-footer">
            <div class="flex-center flex-wrap gap-2">
              <button class="btn btn-secondary" id="stPrevBtn" ${idx === 0 ? 'disabled' : ''}>← Sebelumnya</button>
              <button class="btn ${mastered ? 'btn-success' : 'btn-secondary'}" id="stMasterBtn">
                ${mastered ? '✓ Sudah Paham (P)' : 'Tandai Paham (P)'}
              </button>
              <button class="btn ${review ? 'btn-danger' : 'btn-secondary'}" id="stReviewBtn">
                ${review ? '✓ Perlu Ulang (U)' : 'Perlu Ulang (U)'}
              </button>
            </div>
            <div class="flex-center gap-2">
              ${idx < safeQuestions.length - 1
                ? `<button class="btn btn-primary" id="stNextBtn">Berikutnya →</button>`
                : `<button class="btn btn-gold" id="stSummaryBtn">Ringkasan Sesi →</button>`}
            </div>
          </div>
        </section>

        <aside class="nav-pane">
          <div class="nav-stats">
            <div class="nav-stat answered"><b>${masteredCount}</b><small>Paham</small></div>
            <div class="nav-stat review"><b>${reviewCount}</b><small>Ulang</small></div>
            <div class="nav-stat"><b>${remainCount}</b><small>Belum</small></div>
          </div>
          <div class="num-grid">
            ${safeQuestions.map((item, i) => {
              let cls = 'num-btn';
              if (isMastered(item.id)) cls += ' answered';
              else if (isReview(item.id)) cls += ' review';
              if (i === idx) cls += ' active';
              return `<button class="${cls}" data-sjump="${i}">${i + 1}</button>`;
            }).join('')}
          </div>
          <div class="legend-row">
            <span><i class="legend-dot" style="background:var(--green);"></i>Paham</span>
            <span><i class="legend-dot" style="background:var(--red-bg);border:1px solid var(--red-border);"></i>Perlu Ulang</span>
            <span><i class="legend-dot" style="background:var(--surface-alt);border:1px solid var(--border-strong);"></i>Belum</span>
          </div>
          <div class="xs muted" style="margin-top:auto;">
            Pintasan: <code>A–E</code>/<code>1–5</code> pilih · <code>Space</code> pembahasan · <code>P</code> paham · <code>U</code> ulang · <code>B</code> bookmark · <code>← →</code> pindah.
          </div>
        </aside>
      </div>
    `;

    if (!resetScroll) {
      const bodyEl = overlay.querySelector('.exam-body');
      const paneEl = overlay.querySelector('.question-pane');
      if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
      if (paneEl) paneEl.scrollTop = prevPaneScroll;
    }

    overlay.querySelectorAll('[data-sopt]').forEach((b) => b.addEventListener('click', () => chooseOption(Number(b.dataset.sopt))));
    overlay.querySelectorAll('[data-sjump]').forEach((b) => b.addEventListener('click', () => moveTo(Number(b.dataset.sjump))));
    overlay.querySelector('#stRevealBtn')?.addEventListener('click', revealCurrent);
    overlay.querySelector('#stPrevBtn')?.addEventListener('click', () => moveTo(idx - 1));
    overlay.querySelector('#stNextBtn')?.addEventListener('click', () => moveTo(idx + 1));
    overlay.querySelector('#stSummaryBtn')?.addEventListener('click', finishSession);
    overlay.querySelector('#stMasterBtn')?.addEventListener('click', toggleMastered);
    overlay.querySelector('#stReviewBtn')?.addEventListener('click', toggleReview);
    overlay.querySelector('#stBmBtn')?.addEventListener('click', toggleBookmark);
    overlay.querySelector('#flashToggleBtn')?.addEventListener('click', () => {
      autoReveal = !autoReveal;
      persist();
      render();
    });
    overlay.querySelector('#exitStudyBtn')?.addEventListener('click', finishSession);
  }

  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  persist();
  render({ resetScroll: true });

  return cleanup;
}
