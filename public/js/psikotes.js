function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function playColumnCue() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // ignore audio errors when blocked or unsupported
  }
}

export function launchPsikotesExam({
  kind,
  config = {},
  strict = false,
  overlay,
  profileName = 'Peserta',
  formationKode = 'JP4291044',
  formatClock,
  openModal,
  closeModal,
  onComplete,
  onCancel,
  resume = null,
  onSaveSession,
  onClearSession
}) {
  const isKraepelin = kind === 'kraepelin';
  const totalCols = Number(resume?.totalCols ?? config.cols ?? 8);
  const secPerCol = Number(resume?.secPerCol ?? config.secPerCol ?? 20);
  const duration = Number(resume?.duration ?? (isKraepelin ? totalCols * secPerCol : Number(config.duration || 60)));
  const mode = resume?.mode || config.mode || 'symbols';

  const sets = {
    symbols: [['◆', '▲', '●', '★', '■'], ['⊕', '⊗', '◇', '▽', '⬟'], ['♣', '♠', '♥', '♦', '✦']],
    letters: [['p', 'q', 'b', 'd', 'o'], ['M', 'W', 'N', 'V', 'Z'], ['E', 'F', 'L', 'T', 'I']],
    digits: [['2', '5', '8', '6', '9'], ['1', '7', '4', '0', '3']]
  };
  const keys = ['A', 'B', 'C', 'D', 'E'];

  const COL_BREAK_SEC = 2;
  let colIdx = Number(resume?.colIdx ?? 0);
  let colTimeLeft = Number(resume?.colTimeLeft ?? secPerCol);
  let colBreakLeft = Number(resume?.colBreakLeft ?? 0);
  let totalLeftSec = Number(resume?.totalLeftSec ?? duration);
  let paused = resume ? Boolean(resume.paused) : false;
  let finished = false;
  let timerId = null;

  let topNum = Number(resume?.topNum ?? (1 + Math.floor(Math.random() * 9)));
  let botNum = Number(resume?.botNum ?? (1 + Math.floor(Math.random() * 9)));
  let correct = Number(resume?.correct ?? 0);
  let wrong = Number(resume?.wrong ?? 0);
  const colStats = Array.isArray(resume?.colStats) && resume.colStats.length === totalCols
    ? resume.colStats.map((s) => ({ correct: Number(s?.correct || 0), wrong: Number(s?.wrong || 0) }))
    : Array.from({ length: totalCols }, () => ({ correct: 0, wrong: 0 }));

  let pool = Array.isArray(resume?.pool) && resume.pool.length === 5
    ? [...resume.pool]
    : (sets[mode]?.[Math.floor(Math.random() * (sets[mode]?.length || 1))] || sets.symbols[0]);
  let missingIdx = Number(resume?.missingIdx ?? 0);
  let promptSyms = Array.isArray(resume?.promptSyms) && resume.promptSyms.length === 4 ? [...resume.promptSyms] : [];

  function persist() {
    if (finished || typeof onSaveSession !== 'function') return;
    onSaveSession({
      kind: 'psikotes',
      psikotesKind: kind,
      title: isKraepelin ? 'Tes Pauli / Kraepelin' : `Tes Kecermatan (${mode})`,
      config: { cols: totalCols, secPerCol, duration, mode },
      strict: Boolean(strict),
      totalCols,
      secPerCol,
      duration,
      mode,
      colIdx,
      colTimeLeft,
      colBreakLeft,
      totalLeftSec,
      paused,
      topNum,
      botNum,
      correct,
      wrong,
      colStats,
      pool,
      missingIdx,
      promptSyms
    });
  }

  function nextKecermatanRound() {
    if ((correct + wrong) % 12 === 0 && (correct + wrong) > 0) {
      const modeSets = sets[mode] || sets.symbols;
      pool = modeSets[Math.floor(Math.random() * modeSets.length)];
    }
    missingIdx = Math.floor(Math.random() * 5);
    promptSyms = shuffle(pool.filter((_, i) => i !== missingIdx));
  }

  if (!isKraepelin && !promptSyms.length) nextKecermatanRound();

  function onVisibility() {
    if (finished) return;
    if (document.hidden) {
      if (!strict && !paused) {
        paused = true;
        persist();
        paint();
      } else {
        persist();
      }
    }
  }

  function onPageHide() {
    if (!finished) persist();
  }

  function cleanup() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function submitKraepelin(d) {
    if (paused || finished || colBreakLeft > 0) return;
    const expected = (topNum + botNum) % 10;
    if (d === expected) {
      correct++;
      colStats[colIdx].correct++;
    } else {
      wrong++;
      colStats[colIdx].wrong++;
    }
    botNum = topNum;
    topNum = 1 + Math.floor(Math.random() * 9);
    paint();
  }

  function submitKecermatan(idx) {
    if (paused || finished) return;
    if (idx === missingIdx) correct++;
    else wrong++;
    nextKecermatanRound();
    paint();
  }

  function onKey(e) {
    if (finished || paused) return;
    if (!document.getElementById('modalBackdrop')?.classList.contains('hidden')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;

    if (isKraepelin) {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        if (colBreakLeft > 0) return;
        submitKraepelin(Number(e.key));
      }
    } else {
      const k = e.key.toUpperCase();
      if (keys.includes(k)) {
        e.preventDefault();
        submitKecermatan(keys.indexOf(k));
      } else if (k >= '1' && k <= '5') {
        e.preventDefault();
        submitKecermatan(Number(k) - 1);
      }
    }
  }

  function confirmExit() {
    openModal(`
      <h3 class="card-title">Keluar dari sesi psikotes?</h3>
      <p class="small muted mt-1">Progres sesi ini belum disimpan ke riwayat.</p>
      <div class="flex-between mt-3">
        <button class="btn btn-secondary" id="mCancel">Lanjut Tes</button>
        <button class="btn btn-danger" id="mQuit">Ya, Keluar</button>
      </div>
    `);
    document.getElementById('mCancel').onclick = closeModal;
    document.getElementById('mQuit').onclick = () => {
      closeModal();
      finished = true;
      if (typeof onClearSession === 'function') onClearSession();
      cleanup();
      if (onCancel) onCancel();
    };
  }

  function confirmFinish() {
    const total = correct + wrong;
    openModal(`
      <h3 class="card-title">Akhiri &amp; Simpan Hasil Psikotes?</h3>
      <p class="small muted mt-1">Ringkasan sementara sesi ${isKraepelin ? 'Kraepelin / Pauli' : 'Kecermatan'}:</p>
      <div class="modal-stats-3 mt-2">
        <div class="spec-box"><b>${total}</b><small>Dijawab</small></div>
        <div class="spec-box"><b style="color:var(--green);">${correct}</b><small>Benar</small></div>
        <div class="spec-box"><b style="color:var(--red);">${wrong}</b><small>Salah</small></div>
      </div>
      <div class="flex-between mt-3">
        <button class="btn btn-secondary" id="mKeep">Lanjut Mengerjakan</button>
        <button class="btn btn-gold" id="mSubmit">Kirim &amp; Lihat Hasil</button>
      </div>
    `);
    document.getElementById('mKeep').onclick = closeModal;
    document.getElementById('mSubmit').onclick = () => {
      closeModal();
      finish();
    };
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (typeof onClearSession === 'function') onClearSession();
    cleanup();
    const totalAns = correct + wrong;
    const accuracy = totalAns ? Math.round((correct / totalAns) * 100) : 0;
    const elapsedSec = Math.max(1, duration - totalLeftSec);

    let log;
    if (isKraepelin) {
      const usedCount = colBreakLeft > 0 && colStats[colIdx].correct === 0 && colStats[colIdx].wrong === 0
        ? Math.max(1, colIdx)
        : colIdx + 1;
      const usedCols = colStats.slice(0, usedCount);
      const avgPerCol = usedCols.reduce((a, b) => a + b.correct, 0) / Math.max(1, usedCols.length);
      const variance = usedCols.reduce((a, b) => a + Math.pow(b.correct - avgPerCol, 2), 0) / Math.max(1, usedCols.length);
      const stdDev = Math.sqrt(variance);
      const stability = avgPerCol > 0 ? Math.max(0, Math.min(100, Math.round(100 - (stdDev / avgPerCol) * 100))) : 0;
      log = {
        type: 'Kraepelin/Pauli',
        correct,
        wrong,
        accuracy,
        stability,
        columns: totalCols,
        secPerCol,
        elapsedSec,
        strict,
        detail: usedCols
      };
    } else {
      const rpm = Math.round((totalAns / Math.max(1, elapsedSec)) * 60);
      log = {
        type: `Kecermatan (${mode})`,
        correct,
        wrong,
        accuracy,
        stability: rpm,
        columns: 1,
        secPerCol: duration,
        elapsedSec,
        strict,
        mode
      };
    }
    if (onComplete) onComplete(log, { kind, config, strict });
  }

  function paint() {
    const ratio = totalLeftSec / Math.max(1, duration);
    const title = isKraepelin ? 'Tes Pauli / Kraepelin (Hitung Cepat)' : 'Tes Kecermatan (Simbol Hilang)';
    const subtitle = isKraepelin
      ? `${esc(profileName)} · ${esc(formationKode)} · Kolom ${colIdx + 1} dari ${totalCols}`
      : `${esc(profileName)} · ${esc(formationKode)} · ${correct + wrong} dijawab`;

    const cStat = colStats[colIdx] || { correct: 0, wrong: 0 };
    const inBreak = isKraepelin && colBreakLeft > 0;
    const prevStat = inBreak ? (colStats[colIdx - 1] || { correct: 0, wrong: 0 }) : null;
    const colBadgeCls = inBreak
      ? 'badge-warn'
      : colTimeLeft <= 3
        ? 'badge-fail'
        : colTimeLeft <= 5
          ? 'badge-warn'
          : '';
    const colBarPct = Math.max(0, Math.min(100, Math.round((colTimeLeft / Math.max(1, secPerCol)) * 100)));
    const colBarCls = !inBreak && colTimeLeft <= 3 ? 'danger' : (!inBreak && colTimeLeft <= 5 ? 'warn' : '');
    const stageCls = isKraepelin
      ? `kraepelin-stage mt-3 ${colIdx % 2 === 0 ? 'col-odd' : 'col-even'}${inBreak ? ' is-transition' : ''}`
      : 'kraepelin-stage mt-3';

    overlay.innerHTML = `
      <div class="exam-header">
        <div class="exam-title">
          <strong>${title}</strong>
          <span>${subtitle}</span>
        </div>
        <div class="flex-center gap-2">
          <div class="exam-timer ${paused ? 'warn' : (totalLeftSec <= 10 || ratio <= 0.1 ? 'danger' : ratio <= 0.25 ? 'warn' : '')}" id="examTimer">${paused ? `JEDA · ${formatClock(totalLeftSec)}` : formatClock(totalLeftSec)}</div>
          ${!strict ? `<button class="btn btn-sm btn-secondary" id="pauseBtn">${paused ? 'Lanjut' : 'Jeda'}</button>` : ''}
          <button class="btn btn-sm btn-danger" id="exitExamBtn">Keluar</button>
          <button class="btn btn-sm btn-gold" id="submitExamBtn">Selesai &amp; Nilai</button>
        </div>
      </div>
      <div class="exam-body single-pane">
        ${paused ? `
          <section class="exam-pause-card">
            <div class="badge badge-warn mb-2">TIMER DIHENTIKAN</div>
            <h3 class="card-title" style="font-size:1.3rem;">Tes Psikotes Dijeda</h3>
            <p class="small muted mt-2">Stimulus disembunyikan sementara agar latihan tetap objektif. Klik tombol di bawah untuk melanjutkan sisa waktu <strong>${formatClock(totalLeftSec)}</strong>.</p>
            <button class="btn btn-gold btn-lg mt-3" id="resumeExamBtn">Lanjutkan Tes</button>
          </section>
        ` : `
          <section class="question-pane">
            <div class="q-head">
              <div class="flex-center flex-wrap">
                <span class="badge badge-skb">${isKraepelin ? `Kolom ${colIdx + 1} / ${totalCols}` : esc(mode.toUpperCase())}</span>
                <span class="badge badge-pass">Benar: ${correct}</span>
                <span class="badge badge-fail">Salah: ${wrong}</span>
                ${isKraepelin ? `<span class="badge ${colBadgeCls}">${inBreak ? `Pindah Kolom (${colBreakLeft}d)` : `Kolom ini: ${formatClock(colTimeLeft)}`}</span>` : ''}
              </div>
              <span class="xs muted">${strict ? 'Mode Ketat' : 'Mode Normal'}</span>
            </div>

            ${isKraepelin ? `
              <div class="${stageCls}">
                <div class="kr-col-bar" aria-label="Sisa waktu kolom">
                  <div class="kr-col-bar-fill ${colBarCls}" style="width:${inBreak ? 100 : colBarPct}%;"></div>
                </div>
                ${inBreak ? `
                  <div class="kr-transition-box">
                    <span class="badge badge-warn">PINDAH KOLOM</span>
                    <h3>Kolom ${colIdx + 1} / ${totalCols}</h3>
                    <div class="small muted">Kolom ${colIdx} selesai: <strong style="color:var(--green);">${prevStat.correct} benar</strong> · <strong style="color:var(--red);">${prevStat.wrong} salah</strong></div>
                    <div class="kr-transition-count">Mulai dalam ${colBreakLeft} detik...</div>
                    <p class="xs soft">Input dikunci sejenak agar ketikan terakhir tidak salah masuk ke kolom baru.</p>
                  </div>
                ` : `
                  <div class="muted xs">Kolom ini: ${cStat.correct} benar · ${cStat.wrong} salah</div>
                  ${colTimeLeft <= 3 && colIdx < totalCols - 1 ? `<div class="kr-col-warn">Hampir pindah ke Kolom ${colIdx + 2}... (${colTimeLeft}d)</div>` : ''}
                  <div class="kr-pair">
                    <div>${topNum}</div>
                    <div class="kr-plus">+</div>
                    <div>${botNum}</div>
                  </div>
                `}
                <div class="kr-keypad">
                  ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<button class="kr-key" data-digit="${n}" type="button" ${inBreak ? 'disabled' : ''}>${n}</button>`).join('')}
                </div>
                <p class="xs soft">${inBreak ? 'Bersiap untuk penjumlahan baru di kolom berikutnya.' : 'Tekan angka <code>0–9</code> di keyboard atau klik keypad (ambil digit satuan hasil penjumlahan).'}</p>
              </div>
            ` : `
              <div class="kraepelin-stage mt-3">
                <div class="xs muted" style="font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">Tabel Referensi</div>
                <div class="kecermatan-ref">
                  ${pool.map((s, i) => `<div class="kc-cell"><div class="kc-sym">${s}</div><div class="kc-lbl">${keys[i]} (${i + 1})</div></div>`).join('')}
                </div>
                <div class="xs muted mt-2">Manakah simbol yang <strong>HILANG</strong> di bawah ini?</div>
                <div class="kc-prompt">${promptSyms.map((s) => `<span>${s}</span>`).join('')}</div>
                <div class="flex flex-wrap gap-2">
                  ${keys.map((k, i) => `<button class="btn btn-secondary" style="min-width:64px;font-family:var(--mono);" data-kci="${i}" type="button">${k}</button>`).join('')}
                </div>
                <p class="xs soft">Tekan <code>A–E</code> atau <code>1–5</code> di keyboard atau klik tombol jawaban.</p>
              </div>
            `}
          </section>
        `}
      </div>
    `;

    overlay.querySelector('#resumeExamBtn')?.addEventListener('click', () => {
      paused = false;
      persist();
      paint();
    });
    overlay.querySelector('#pauseBtn')?.addEventListener('click', () => {
      paused = !paused;
      persist();
      paint();
    });
    overlay.querySelector('#exitExamBtn')?.addEventListener('click', confirmExit);
    overlay.querySelector('#submitExamBtn')?.addEventListener('click', confirmFinish);
    overlay.querySelectorAll('[data-digit]').forEach((b) => {
      b.addEventListener('click', () => submitKraepelin(Number(b.dataset.digit)));
    });
    overlay.querySelectorAll('[data-kci]').forEach((b) => {
      b.addEventListener('click', () => submitKecermatan(Number(b.dataset.kci)));
    });
  }

  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  persist();
  paint();

  timerId = setInterval(() => {
    if (paused || finished) return;
    if (isKraepelin && colBreakLeft > 0) {
      colBreakLeft--;
      paint();
      return;
    }
    totalLeftSec--;
    if (isKraepelin) {
      colTimeLeft--;
      if (colTimeLeft <= 0 && totalLeftSec > 0) {
        if (colIdx < totalCols - 1) {
          colIdx++;
          colTimeLeft = secPerCol;
          topNum = 1 + Math.floor(Math.random() * 9);
          botNum = 1 + Math.floor(Math.random() * 9);
          colBreakLeft = COL_BREAK_SEC;
          playColumnCue();
          persist();
          paint();
          return;
        }
      }
    }
    if (totalLeftSec <= 0) {
      totalLeftSec = 0;
      finish();
      return;
    }
    if (totalLeftSec % 5 === 0) persist();
    paint();
  }, 1000);

  return cleanup;
}

export function mountPsikotesView(container, { progress, strictMode = false, onStrictChange, onStartTest, onViewLog, onDeleteLog }) {
  let activeTab = 'kraepelin';

  function renderShell() {
    const recentLogs = (progress.psikotesLogs || []).slice(0, 15);
    container.innerHTML = `
      <div class="card mb-2">
        <div class="flex-between">
          <div>
            <h3 class="card-title">Pengaturan Sesi Psikotes</h3>
            <p class="card-desc">Semua simulasi menggunakan layar ujian terfokus yang sama dengan Try Out CAT (timer MM:SS, jeda, konfirmasi, dan modal laporan).</p>
          </div>
          <label class="flex-center small" style="cursor:pointer;white-space:nowrap;">
            <input type="checkbox" id="psiStrict" ${strictMode ? 'checked' : ''} /> Mode Ketat (tanpa jeda)
          </label>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${activeTab === 'kraepelin' ? 'active' : ''}" data-ptab="kraepelin">Tes Pauli / Kraepelin (Hitung Cepat)</button>
        <button class="tab-btn ${activeTab === 'kecermatan' ? 'active' : ''}" data-ptab="kecermatan">Tes Kecermatan (Simbol Hilang)</button>
        <button class="tab-btn ${activeTab === 'riwayat' ? 'active' : ''}" data-ptab="riwayat">Riwayat &amp; Tips Psikotes (${(progress.psikotesLogs || []).length})</button>
      </div>
      <div id="psikotesStage"></div>
    `;

    container.querySelector('#psiStrict').addEventListener('change', (e) => {
      strictMode = e.target.checked;
      if (onStrictChange) onStrictChange(strictMode);
    });

    container.querySelectorAll('[data-ptab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.ptab;
        renderShell();
      });
    });

    const stage = container.querySelector('#psikotesStage');
    if (activeTab === 'kraepelin') renderKraepelinIntro(stage);
    else if (activeTab === 'kecermatan') renderKecermatanIntro(stage);
    else renderHistoryTab(stage, recentLogs);
  }

  function renderKraepelinIntro(stage) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Simulasi Tes Pauli / Kraepelin</h3>
            <p class="card-desc">Jumlahkan dua angka yang tampil dan tekan <strong>digit satuan</strong> hasilnya (mis. 7 + 8 = 15 → tekan <strong>5</strong>). Gunakan tombol keyboard <code>0–9</code> untuk kecepatan maksimal! Saat berpindah kolom tersedia peringatan 3 detik terakhir, warna aksen kolom bergantian, bunyi penanda halus, dan <strong>jeda 2 detik</strong> dengan input terkunci otomatis.</p>
          </div>
          <span class="badge badge-warn">Menggugurkan (30% SKB)</span>
        </div>
        <div class="grid-3 mt-2">
          <div>
            <label class="field-label">Jumlah Kolom (Segmen Waktu)</label>
            <select id="krCols">
              <option value="5">5 Kolom (Sprint Cepat)</option>
              <option value="8" selected>8 Kolom (Standar Latihan)</option>
              <option value="12">12 Kolom (Daya Tahan)</option>
            </select>
          </div>
          <div>
            <label class="field-label">Durasi per Kolom</label>
            <select id="krSec">
              <option value="15">15 detik / kolom</option>
              <option value="20" selected>20 detik / kolom</option>
              <option value="30">30 detik / kolom</option>
            </select>
          </div>
          <div style="display:flex;align-items:flex-end;">
            <button class="btn btn-primary" style="width:100%;" id="krStartBtn">Mulai Tes Kraepelin</button>
          </div>
        </div>
        <div class="explain-box mt-3">
          <strong>Tips Penilaian Psikotes Kemenkeu</strong>
          Pada Kraepelin/Pauli, psikolog tidak hanya menilai <em>kecepatan puncak</em>, tetapi juga <strong>stabilitas / konsistensi grafik</strong> (hindari grafik turun tajam), <strong>ketelitian</strong> (minim salah), dan <strong>ketahanan fokus</strong>.
        </div>
      </div>
    `;
    stage.querySelector('#krStartBtn').addEventListener('click', () => {
      const cols = Number(stage.querySelector('#krCols').value);
      const secPerCol = Number(stage.querySelector('#krSec').value);
      if (onStartTest) onStartTest('kraepelin', { cols, secPerCol }, strictMode);
    });
  }

  function renderKecermatanIntro(stage) {
    stage.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Simulasi Tes Kecermatan (Simbol Hilang)</h3>
            <p class="card-desc">Amati 5 simbol referensi (A–E). Temukan <strong>1 simbol yang HILANG</strong> dari 4 simbol yang ditampilkan di bawah. Gunakan tombol keyboard <code>A–E</code> atau <code>1–5</code>.</p>
          </div>
          <span class="badge badge-tiu">Fokus &amp; Speed</span>
        </div>
        <div class="grid-3 mt-2">
          <div>
            <label class="field-label">Durasi Latihan</label>
            <select id="kcDur">
              <option value="45">45 detik (Sprint)</option>
              <option value="60" selected>60 detik (Standar)</option>
              <option value="120">120 detik (Tahan Fokus)</option>
            </select>
          </div>
          <div>
            <label class="field-label">Jenis Karakter</label>
            <select id="kcMode">
              <option value="symbols" selected>Simbol Geometris (◆ ▲ ● ★ ■)</option>
              <option value="letters">Huruf Mirip (p q b d o)</option>
              <option value="digits">Angka Acak</option>
            </select>
          </div>
          <div style="display:flex;align-items:flex-end;">
            <button class="btn btn-primary" style="width:100%;" id="kcStartBtn">Mulai Tes Kecermatan</button>
          </div>
        </div>
      </div>
    `;
    stage.querySelector('#kcStartBtn').addEventListener('click', () => {
      const duration = Number(stage.querySelector('#kcDur').value);
      const mode = stage.querySelector('#kcMode').value;
      if (onStartTest) onStartTest('kecermatan', { duration, mode }, strictMode);
    });
  }

  function renderHistoryTab(stage, logs) {
    stage.innerHTML = `
      <div class="grid-asym">
        <div class="card">
          <h3 class="card-title mb-2">Riwayat Sesi Psikotes</h3>
          ${logs.length ? `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Waktu</th><th>Jenis</th><th>Benar / Salah</th><th>Akurasi</th><th>Skor</th><th></th></tr></thead>
            <tbody>${logs.map((l) => `<tr>
              <td class="xs muted">${new Date(l.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td><strong>${esc(l.type)}</strong></td>
              <td class="mono"><span style="color:var(--green);">${l.correct}</span> / <span style="color:var(--red);">${l.wrong}</span></td>
              <td class="mono">${l.accuracy}%</td>
              <td class="mono">${l.stability}${String(l.type).startsWith('Kecermatan') ? '/mnt' : '%'}</td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm btn-secondary" data-view-psi="${esc(l.id)}">Hasil</button>
                <button class="btn btn-sm btn-ghost" style="color:var(--red);" data-del-psi="${esc(l.id)}">Hapus</button>
              </td>
            </tr>`).join('')}</tbody>
          </table></div>` : `<p class="muted small">Belum ada sesi Psikotes yang tersimpan.</p>`}
        </div>
        <div class="card">
          <h3 class="card-title mb-2">Panduan Psikotes Kepribadian &amp; Proyeksi</h3>
          <ul class="small" style="padding-left:18px;display:flex;flex-direction:column;gap:8px;">
            <li><strong>EPPS / PAPI Kostick:</strong> Jawab <em>konsisten</em>! Tidak ada jawaban salah, tapi kontradiksi antar pasangan soal akan terdeteksi. Tunjukkan profil ASN Kemenkeu: teliti, teratur, berintegritas, kolaboratif, tahan tekanan.</li>
            <li><strong>Tes Wartegg (8 Kotak):</strong> Buat gambar rapi, bermakna, proporsional, tidak ekstrem/mengerikan, dan berikan judul positif di luar kotak.</li>
            <li><strong>Tes Baum (Pohon):</strong> Gambar pohon berkayu utuh (akar, batang, cabang, daun/buah), hindari pohon rapuh/kelapa/bambu.</li>
            <li><strong>DAP (Orang):</strong> Gambar manusia utuh proporsional sedang beraktivitas positif dengan detail wajah, jari, dan berpakaian rapi.</li>
          </ul>
        </div>
      </div>
    `;

    stage.querySelectorAll('[data-view-psi]').forEach((b) => {
      b.addEventListener('click', () => {
        const log = (progress.psikotesLogs || []).find((x) => x.id === b.dataset.viewPsi);
        if (log && onViewLog) onViewLog(log);
      });
    });
    stage.querySelectorAll('[data-del-psi]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (onDeleteLog) {
          await onDeleteLog(b.dataset.delPsi);
          renderShell();
        }
      });
    });
  }

  renderShell();
  return null;
}
