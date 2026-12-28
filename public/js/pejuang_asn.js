const MAT_LABELS = {
  ALL: 'Semua',
  KISI_2026: 'Kisi-Kisi 2026',
  TWK: 'TWK',
  TIU: 'TIU',
  TKP: 'TKP'
};

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Pick questions evenly across all sub-topics inside a category so every
 * Pejuang ASN Try Out covers all sub-topics proportionally.
 */
export function pickStratifiedPejuang(questions, category, count) {
  const pool = questions.filter((q) => q.category === category);
  if (!pool.length || count <= 0) return [];
  const byTopic = new Map();
  for (const q of pool) {
    const t = q.topic || 'Umum';
    if (!byTopic.has(t)) byTopic.set(t, []);
    byTopic.get(t).push(q);
  }
  const buckets = [...byTopic.values()].map((list) => shuffle(list));
  const picked = [];
  let round = 0;
  while (picked.length < count) {
    let addedAny = false;
    for (const b of shuffle(buckets)) {
      if (picked.length >= count) break;
      if (round < b.length) {
        picked.push(b[round]);
        addedAny = true;
      }
    }
    if (!addedAny) break;
    round++;
  }
  return shuffle(picked);
}

export function renderPejuangAsnHub(container, {
  pejuangState,
  progress,
  strictMode,
  catLabels,
  catBadge,
  esc,
  onJalurChange,
  onStrictChange,
  onStateChange,
  onStartPreset,
  onStartDrill,
  onStartStudy,
  onQuickDrill,
  onOpenGenerator
}) {
  const meta = pejuangState.meta || {};
  const questions = pejuangState.questions || [];
  const materi = pejuangState.materi || [];
  const tab = pejuangState.tab || 'tryout';

  const masteredSet = new Set(progress.masteredIds || []);
  const wrongSet = new Set(progress.wrongIds || []);
  const bmSet = new Set(progress.bookmarks || []);

  const twkList = questions.filter((q) => q.category === 'TWK');
  const tiuList = questions.filter((q) => q.category === 'TIU');
  const tkpList = questions.filter((q) => q.category === 'TKP');
  const masteredCount = questions.filter((q) => masteredSet.has(q.id)).length;
  const masteryPct = questions.length ? Math.round((masteredCount / questions.length) * 100) : 0;

  const wrongPa = questions.filter((q) => wrongSet.has(q.id));
  const bmPa = questions.filter((q) => bmSet.has(q.id));

  container.innerHTML = `
    <section class="hero-banner pa-hero">
      <div style="flex:1;min-width:240px;">
        <div class="hero-kicker">Bank Khusus · Sumber Paket Pejuang ASN</div>
        <h2>Tes &amp; Materi Pejuang ASN — SKD 2026</h2>
        <p>Kumpulan soal terverifikasi lengkap dengan pembahasan &amp; rangkuman materi resmi mengacu <strong>KepmenPANRB No. 674 Tahun 2026</strong>. Terpisah dari bank utama DJP agar statistik &amp; evaluasi tetap bersih.</p>
        <div class="hero-meta">
          <span>📘 TWK: <strong>${twkList.length} soal</strong></span>
          <span>🧮 TIU: <strong>${tiuList.length} soal</strong></span>
          <span>🎯 TKP: <strong>${tkpList.length} soal</strong></span>
          <span>📚 Materi: <strong>${materi.length} modul</strong></span>
        </div>
      </div>
      <div style="min-width:170px;text-align:right;" class="pa-progress-col">
        <div class="mono" style="font-size:1.6rem;font-weight:800;color:#fde047;">${masteryPct}%</div>
        <div class="xs" style="color:rgba(241,245,249,0.85);">${masteredCount} / ${questions.length} soal dikuasai</div>
        <div class="progress-track mt-1" style="background:rgba(255,255,255,0.18);">
          <div class="progress-fill" style="width:${masteryPct}%;background:#eab308;"></div>
        </div>
      </div>
    </section>

    <div class="card mt-3 mb-2">
      <div class="flex-between gap-2">
        <div>
          <h3 class="card-title">Pengaturan Simulasi Pejuang ASN</h3>
          <p class="card-desc">Jalur NAB &amp; Mode Ketat disinkronkan dengan seluruh menu simulasi CAT.</p>
        </div>
        <div class="flex-center flex-wrap gap-2">
          <label class="small muted">Jalur:</label>
          <select id="paJalur" style="width:auto;max-width:100%;">
            <option value="umum" ${progress.profile?.jalur === 'umum' ? 'selected' : ''}>Umum (TWK≥65, TIU≥80, TKP≥166)</option>
            <option value="cumlaude" ${progress.profile?.jalur === 'cumlaude' ? 'selected' : ''}>Cumlaude (Total≥311, TIU≥85)</option>
            <option value="disabilitas" ${progress.profile?.jalur === 'disabilitas' ? 'selected' : ''}>Disabilitas/Papua (Total≥286, TIU≥60)</option>
          </select>
          <label class="flex-center small" style="cursor:pointer;white-space:nowrap;">
            <input type="checkbox" id="paStrict" ${strictMode ? 'checked' : ''} /> Mode Ketat (tanpa jeda)
          </label>
        </div>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${tab === 'tryout' ? 'active' : ''}" data-patab="tryout">Simulasi Try Out</button>
      <button class="tab-btn ${tab === 'study' ? 'active' : ''}" data-patab="study">Belajar per Sub-Topik (${(meta.topics?.TWK?.length || 0) + (meta.topics?.TIU?.length || 0) + (meta.topics?.TKP?.length || 0)})</button>
      <button class="tab-btn ${tab === 'materi' ? 'active' : ''}" data-patab="materi">Rangkuman Materi (${materi.length} Modul)</button>
    </div>

    <div id="paTabBody"></div>
  `;

  container.querySelector('#paJalur').addEventListener('change', (e) => onJalurChange(e.target.value));
  container.querySelector('#paStrict').addEventListener('change', (e) => onStrictChange(e.target.checked));
  container.querySelectorAll('[data-patab]').forEach((b) => {
    b.addEventListener('click', () => onStateChange({ tab: b.dataset.patab }));
  });

  const body = container.querySelector('#paTabBody');

  if (tab === 'tryout') {
    const dCat = pejuangState.drillCat || 'ALL';
    const dTopic = pejuangState.drillTopic || 'ALL';
    const dMode = pejuangState.drillMode || 'pool';
    const dCount = Number(pejuangState.drillCount || 15);
    const dInstant = pejuangState.drillInstant !== false;

    const availTopics = [...new Set(
      (dCat === 'ALL' ? questions : questions.filter((q) => q.category === dCat)).map((q) => q.topic)
    )].sort((a, b) => a.localeCompare(b, 'id'));

    const matchedPool = (() => {
      if (dMode === 'wrong') return wrongPa;
      if (dMode === 'bookmark') return bmPa;
      return questions.filter((q) => {
        if (dCat !== 'ALL' && q.category !== dCat) return false;
        if (dTopic !== 'ALL' && q.topic !== dTopic) return false;
        return true;
      });
    })();

    body.innerHTML = `
      <div class="grid-3">
        <div class="preset-card featured">
          <span class="badge badge-tiu" style="width:fit-content;">Standar BKN · Pejuang ASN</span>
          <h3>Try Out SKD Pejuang ASN Penuh</h3>
          <p class="small muted">30 TWK + 35 TIU + 45 TKP diambil merata dari seluruh sub-topik Pejuang ASN (termasuk Rekap FR, Deret Tabel SVG, Optimasi Biaya &amp; Kecukupan Data).</p>
          <div class="preset-specs">
            <div class="spec-box"><b>110</b><small>Soal</small></div>
            <div class="spec-box"><b>100</b><small>Menit</small></div>
            <div class="spec-box"><b>550</b><small>Skor Maks</small></div>
          </div>
          <button class="btn btn-gold" data-pa-preset="pejuang_skd_full">Mulai SKD Pejuang ASN</button>
        </div>

        <div class="preset-card">
          <span class="badge badge-twk" style="width:fit-content;">Latihan Cepat</span>
          <h3>Try Out SKD Pejuang ASN Mini</h3>
          <p class="small muted">Sprint harian 30 menit: 9 TWK + 10 TIU + 14 TKP dari paket Pejuang ASN dengan konversi skala 550 &amp; evaluasi NAB otomatis.</p>
          <div class="preset-specs">
            <div class="spec-box"><b>33</b><small>Soal</small></div>
            <div class="spec-box"><b>30</b><small>Menit</small></div>
            <div class="spec-box"><b>165</b><small>Skor Maks</small></div>
          </div>
          <button class="btn btn-primary" data-pa-preset="pejuang_skd_mini">Mulai SKD Mini (33)</button>
        </div>

        <div class="preset-card">
          <span class="badge badge-twk" style="width:fit-content;">Fokus TWK</span>
          <h3>Try Out TWK Pejuang ASN</h3>
          <p class="small muted">30 soal merata: Nasionalisme, Integritas, Bela Negara, Empat Konsensus Kebangsaan, Bahasa Indonesia &amp; Rekap FR Kedinasan 2026.</p>
          <div class="preset-specs">
            <div class="spec-box"><b>30</b><small>Soal</small></div>
            <div class="spec-box"><b>30</b><small>Menit</small></div>
            <div class="spec-box"><b>150</b><small>Skor Maks</small></div>
          </div>
          <button class="btn btn-secondary" data-pa-preset="pejuang_twk">Mulai Fokus TWK (30)</button>
        </div>

        <div class="preset-card">
          <span class="badge badge-tiu" style="width:fit-content;">Fokus TIU</span>
          <h3>Try Out TIU Pejuang ASN</h3>
          <p class="small muted">35 soal merata: Deret Tabel SVG, Optimasi Biaya, Kecukupan Data, Penalaran Induktif, Silogisme, Perbandingan &amp; Analitis.</p>
          <div class="preset-specs">
            <div class="spec-box"><b>35</b><small>Soal</small></div>
            <div class="spec-box"><b>35</b><small>Menit</small></div>
            <div class="spec-box"><b>175</b><small>Skor Maks</small></div>
          </div>
          <button class="btn btn-secondary" data-pa-preset="pejuang_tiu">Mulai Fokus TIU (35)</button>
        </div>

        <div class="preset-card">
          <span class="badge badge-tkp" style="width:fit-content;">Fokus TKP</span>
          <h3>Try Out TKP Pejuang ASN</h3>
          <p class="small muted">45 soal merata dari 6 aspek resmi TKP dengan bobot skor lengkap 1–5 dan pembahasan alasan tiap pilihan.</p>
          <div class="preset-specs">
            <div class="spec-box"><b>45</b><small>Soal</small></div>
            <div class="spec-box"><b>35</b><small>Menit</small></div>
            <div class="spec-box"><b>225</b><small>Skor Maks</small></div>
          </div>
          <button class="btn btn-secondary" data-pa-preset="pejuang_tkp">Mulai Fokus TKP (45)</button>
        </div>
      </div>

      <div class="card mt-3">
        <div class="card-header">
          <div>
            <h3 class="card-title">Latihan Kustom Pejuang ASN</h3>
            <p class="card-desc">Pilih kategori, sub-topik, atau ulangi khusus soal Pejuang ASN yang pernah salah / ditandai.</p>
          </div>
        </div>
        <div class="grid-4">
          <div>
            <label class="field-label">Mode Soal</label>
            <select id="paDrMode">
              <option value="pool" ${dMode === 'pool' ? 'selected' : ''}>Pilih Kategori &amp; Topik</option>
              <option value="wrong" ${dMode === 'wrong' ? 'selected' : ''}>Perlu Ulang PA (${wrongPa.length})</option>
              <option value="bookmark" ${dMode === 'bookmark' ? 'selected' : ''}>Ditandai PA (${bmPa.length})</option>
            </select>
          </div>
          <div>
            <label class="field-label">Kategori</label>
            <select id="paDrCat" ${dMode !== 'pool' ? 'disabled' : ''}>
              <option value="ALL" ${dCat === 'ALL' ? 'selected' : ''}>Semua SKD</option>
              <option value="TWK" ${dCat === 'TWK' ? 'selected' : ''}>TWK (${twkList.length})</option>
              <option value="TIU" ${dCat === 'TIU' ? 'selected' : ''}>TIU (${tiuList.length})</option>
              <option value="TKP" ${dCat === 'TKP' ? 'selected' : ''}>TKP (${tkpList.length})</option>
            </select>
          </div>
          <div>
            <label class="field-label">Sub-Topik</label>
            <select id="paDrTopic" ${dMode !== 'pool' ? 'disabled' : ''}>
              <option value="ALL">Semua Sub-Topik</option>
              ${availTopics.map((t) => `<option value="${esc(t)}" ${dTopic === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Jumlah Soal</label>
            <select id="paDrCount">
              ${[10, 15, 20, 30, 50].map((n) => `<option value="${n}" ${dCount === n ? 'selected' : ''}>${n} soal</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="flex-between mt-3" style="padding-top:14px;border-top:1px solid var(--border);gap:12px;">
          <label class="flex-center small" style="cursor:pointer;">
            <input type="checkbox" id="paDrInstant" ${dInstant ? 'checked' : ''} />
            <strong>Mode Belajar Instan</strong> <span class="muted">(kunci &amp; pembahasan langsung tampil)</span>
          </label>
          <div class="flex-center gap-2">
            <span class="small muted">Tersedia: <strong>${matchedPool.length}</strong> soal</span>
            <button class="btn btn-primary" id="paDrStartBtn" ${matchedPool.length === 0 ? 'disabled' : ''}>Mulai Latihan Pejuang ASN</button>
          </div>
        </div>
      </div>

      ${Array.isArray(meta.skippedNotes) && meta.skippedNotes.length ? `
        <div class="explain-box mt-3">
          <strong>Catatan Kualitas Impor PDF</strong>
          <ul class="xs" style="padding-left:18px;margin:6px 0 8px;display:flex;flex-direction:column;gap:4px;">
            ${meta.skippedNotes.map((n) => `<li>${esc(n)}</li>`).join('')}
          </ul>
          <button class="btn btn-sm btn-secondary" id="paOpenGenBtn">Buka Generator TIU &amp; Figural SVG →</button>
        </div>
      ` : ''}
    `;

    body.querySelectorAll('[data-pa-preset]').forEach((b) => {
      b.addEventListener('click', () => onStartPreset(b.dataset.paPreset));
    });
    body.querySelector('#paDrMode').addEventListener('change', (e) => {
      onStateChange({ drillMode: e.target.value });
    });
    body.querySelector('#paDrCat').addEventListener('change', (e) => {
      onStateChange({ drillCat: e.target.value, drillTopic: 'ALL' });
    });
    body.querySelector('#paDrTopic').addEventListener('change', (e) => {
      onStateChange({ drillTopic: e.target.value });
    });
    body.querySelector('#paDrCount').addEventListener('change', (e) => {
      pejuangState.drillCount = Number(e.target.value);
    });
    body.querySelector('#paDrInstant').addEventListener('change', (e) => {
      pejuangState.drillInstant = e.target.checked;
    });
    body.querySelector('#paDrStartBtn').addEventListener('click', () => {
      const selected = shuffle(matchedPool).slice(0, Number(pejuangState.drillCount || 15));
      if (!selected.length) return;
      const label = dMode === 'wrong'
        ? 'Pejuang ASN · Review Salah'
        : dMode === 'bookmark'
          ? 'Pejuang ASN · Review Bookmark'
          : `Pejuang ASN · ${dCat === 'ALL' ? 'Campuran SKD' : dCat}${dTopic !== 'ALL' ? ` — ${dTopic}` : ''}`;
      onStartDrill({
        title: label,
        questions: selected,
        instant: Boolean(pejuangState.drillInstant)
      });
    });
    body.querySelector('#paOpenGenBtn')?.addEventListener('click', onOpenGenerator);
    return;
  }

  if (tab === 'study') {
    const studyCat = ['ALL', 'TWK', 'TIU', 'TKP'].includes(pejuangState.studyCat) ? pejuangState.studyCat : 'ALL';
    const studyFilter = pejuangState.studyFilter || 'unmastered';
    const scoped = studyCat === 'ALL' ? questions : questions.filter((q) => q.category === studyCat);

    const applyFilter = (list) => {
      if (studyFilter === 'unmastered') return list.filter((q) => !masteredSet.has(q.id));
      if (studyFilter === 'wrong') return list.filter((q) => wrongSet.has(q.id));
      if (studyFilter === 'bookmark') return list.filter((q) => bmSet.has(q.id));
      return list;
    };

    const topicMap = new Map();
    for (const q of scoped) {
      const key = `${q.category}::${q.topic}`;
      if (!topicMap.has(key)) {
        topicMap.set(key, { key, category: q.category, topic: q.topic, items: [], mastered: 0, wrong: 0, bookmarked: 0 });
      }
      const g = topicMap.get(key);
      g.items.push(q);
      if (masteredSet.has(q.id)) g.mastered++;
      if (wrongSet.has(q.id)) g.wrong++;
      if (bmSet.has(q.id)) g.bookmarked++;
    }
    const order = ['TWK', 'TIU', 'TKP'];
    const groups = [...topicMap.values()].sort((a, b) => {
      const cd = order.indexOf(a.category) - order.indexOf(b.category);
      return cd !== 0 ? cd : a.topic.localeCompare(b.topic, 'id');
    });

    body.innerHTML = `
      <div class="card mb-2">
        <div class="flex-between gap-2">
          <div class="flex-center flex-wrap gap-2">
            ${[
              ['ALL', `Semua (${questions.length})`],
              ['TWK', `TWK (${twkList.length})`],
              ['TIU', `TIU (${tiuList.length})`],
              ['TKP', `TKP (${tkpList.length})`]
            ].map(([k, lbl]) => `<button class="tab-btn ${studyCat === k ? 'active' : ''}" data-pasc="${k}">${lbl}</button>`).join('')}
          </div>
          <select id="paStudyFilter" style="width:auto;" aria-label="Filter soal belajar">
            <option value="unmastered" ${studyFilter === 'unmastered' ? 'selected' : ''}>Prioritas Belum Paham</option>
            <option value="all" ${studyFilter === 'all' ? 'selected' : ''}>Semua Soal</option>
            <option value="wrong" ${studyFilter === 'wrong' ? 'selected' : ''}>Perlu Ulang (${scoped.filter((q) => wrongSet.has(q.id)).length})</option>
            <option value="bookmark" ${studyFilter === 'bookmark' ? 'selected' : ''}>Ditandai (${scoped.filter((q) => bmSet.has(q.id)).length})</option>
          </select>
        </div>
      </div>

      <div class="grid-2">
        ${groups.map((g) => {
          const pct = g.items.length ? Math.round((g.mastered / g.items.length) * 100) : 0;
          const barColor = pct >= 80 ? 'var(--green)' : pct >= 40 ? 'var(--gold)' : 'var(--navy-2)';
          const flen = applyFilter(g.items).length;
          const disabled = (studyFilter === 'wrong' || studyFilter === 'bookmark') && flen === 0;
          const batchLabel = studyFilter === 'unmastered'
            ? (flen > 0 ? `${Math.min(40, flen)}/${flen} belum paham` : 'Ulang sesi')
            : studyFilter === 'wrong'
              ? `${flen} perlu ulang`
              : studyFilter === 'bookmark'
                ? `${flen} ditandai`
                : `${Math.min(40, g.items.length)}/${g.items.length} soal`;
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
                <button class="btn btn-sm btn-primary" style="flex:1;" data-pa-study="${esc(g.key)}" ${disabled ? 'disabled' : ''}>
                  Belajar Santai <span class="xs" style="opacity:0.85;">(${batchLabel})</span>
                </button>
                <button class="btn btn-sm btn-secondary" data-pa-qdrill="${esc(g.key)}">
                  Uji Cepat (10)
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    body.querySelectorAll('[data-pasc]').forEach((b) => {
      b.addEventListener('click', () => onStateChange({ studyCat: b.dataset.pasc }));
    });
    body.querySelector('#paStudyFilter').addEventListener('change', (e) => {
      onStateChange({ studyFilter: e.target.value });
    });
    body.querySelectorAll('[data-pa-study]').forEach((b) => {
      b.addEventListener('click', () => {
        const g = groups.find((x) => x.key === b.dataset.paStudy);
        if (!g) return;
        let pool = applyFilter(g.items);
        if (!pool.length && studyFilter === 'unmastered') pool = g.items;
        if (!pool.length) return;
        onStartStudy({
          title: `Pejuang ASN · ${g.category} — ${g.topic}`,
          questions: shuffle(pool).slice(0, 40)
        });
      });
    });
    body.querySelectorAll('[data-pa-qdrill]').forEach((b) => {
      b.addEventListener('click', () => {
        const g = groups.find((x) => x.key === b.dataset.paQdrill);
        if (!g) return;
        onQuickDrill(g.category, g.topic, shuffle(g.items).slice(0, 10));
      });
    });
    return;
  }

  // ---- TAB: RANGKUMAN MATERI (21 MODULES) ----
  const matFilter = pejuangState.materiFilter || 'ALL';
  const matSearch = pejuangState.materiSearch || '';

  body.innerHTML = `
    <div class="card mb-2">
      <div class="flex-between gap-2">
        <div class="flex-center flex-wrap gap-2">
          ${['ALL', 'KISI_2026', 'TWK', 'TIU', 'TKP'].map((k) => {
            const cnt = k === 'ALL' ? materi.length : materi.filter((m) => m.category === k).length;
            return `<button class="tab-btn ${matFilter === k ? 'active' : ''}" data-pamf="${k}">${MAT_LABELS[k]} (${cnt})</button>`;
          }).join('')}
        </div>
        <input type="text" id="paMatSearch" placeholder="Cari materi atau kata kunci..." value="${esc(matSearch)}" style="max-width:260px;" aria-label="Cari materi Pejuang ASN" />
      </div>
    </div>
    <div id="paMatResults"></div>
  `;

  function renderMateriResults() {
    const resEl = body.querySelector('#paMatResults');
    if (!resEl) return;
    const kw = (pejuangState.materiSearch || '').trim().toLowerCase();
    const list = materi.filter((m) => {
      if (matFilter !== 'ALL' && m.category !== matFilter) return false;
      if (kw) {
        const hay = `${m.title} ${m.summary} ${(m.bullets || []).join(' ')} ${(m.keywords || []).join(' ')}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
    if (!list.length) {
      resEl.innerHTML = `<div class="card"><p class="muted small">Tidak ada modul materi yang cocok dengan pencarian.</p></div>`;
      return;
    }
    resEl.innerHTML = `
      <div class="grid-2">
        ${list.map((m) => {
          const bCls = m.category === 'KISI_2026' ? 'badge-skb' : (catBadge[m.category] || 'badge-warn');
          return `
            <div class="card">
              <div class="flex-between mb-1" style="align-items:flex-start;gap:8px;">
                <span class="badge ${bCls}">${esc(MAT_LABELS[m.category] || m.category)}</span>
                <span class="xs muted" style="text-align:right;">${esc(m.ref || '')}</span>
              </div>
              <h3 class="card-title mt-1">${esc(m.title)}</h3>
              <p class="card-desc mt-1">${esc(m.summary)}</p>
              <ul class="small mt-2" style="padding-left:18px;display:flex;flex-direction:column;gap:6px;margin:0;">
                ${(m.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}
              </ul>
              ${Array.isArray(m.keywords) && m.keywords.length ? `
                <div class="pa-chip-row mt-2">
                  ${m.keywords.map((k) => `<span class="pa-keyword-chip">${esc(k)}</span>`).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  body.querySelectorAll('[data-pamf]').forEach((b) => {
    b.addEventListener('click', () => onStateChange({ materiFilter: b.dataset.pamf }));
  });
  let searchTimer = null;
  body.querySelector('#paMatSearch').addEventListener('input', (e) => {
    pejuangState.materiSearch = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderMateriResults, 140);
  });
  renderMateriResults();

  return () => {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  };
}
