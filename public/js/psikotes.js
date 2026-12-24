import { renderKraepelinCurve } from './charts.js';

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

export function mountPsikotesView(container, { progress, onLogSaved, toast }) {
  let activeTab = 'kraepelin';
  let timerId = null;
  let activeKeyHandler = null;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function cleanup() {
    stopTimer();
    if (activeKeyHandler) {
      window.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
  }

  function isKeyBlocked(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return true;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return true;
    if (!document.getElementById('modalBackdrop')?.classList.contains('hidden')) return true;
    if (!document.getElementById('examOverlay')?.classList.contains('hidden')) return true;
    return false;
  }

  function renderShell() {
    cleanup();
    const recentLogs = (progress.psikotesLogs || []).slice(0, 8);
    container.innerHTML = `
      <div class="tabs">
        <button class="tab-btn ${activeTab === 'kraepelin' ? 'active' : ''}" data-ptab="kraepelin">Tes Pauli / Kraepelin (Hitung Cepat)</button>
        <button class="tab-btn ${activeTab === 'kecermatan' ? 'active' : ''}" data-ptab="kecermatan">Tes Kecermatan (Simbol Hilang)</button>
        <button class="tab-btn ${activeTab === 'riwayat' ? 'active' : ''}" data-ptab="riwayat">Riwayat &amp; Tips Psikotes (${recentLogs.length})</button>
      </div>
      <div id="psikotesStage"></div>
    `;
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
            <p class="card-desc">Jumlahkan dua angka yang tampil dan tekan <strong>digit satuan</strong> hasilnya (mis. 7 + 8 = 15 → tekan <strong>5</strong>). Gunakan tombol keyboard <code>0–9</code> untuk kecepatan maksimal!</p>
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
      startKraepelin(stage, cols, secPerCol);
    });
  }

  function startKraepelin(stage, totalCols, secPerCol) {
    let colIdx = 0;
    let timeLeft = secPerCol;
    let topNum = 1 + Math.floor(Math.random() * 9);
    let botNum = 1 + Math.floor(Math.random() * 9);
    let totalCorrect = 0;
    let totalWrong = 0;
    let finished = false;
    const colStats = Array.from({ length: totalCols }, () => ({ correct: 0, wrong: 0 }));

    function onKey(e) {
      if (isKeyBlocked(e)) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        submitDigit(Number(e.key));
      }
    }

    function submitDigit(d) {
      const expected = (topNum + botNum) % 10;
      if (d === expected) {
        totalCorrect++;
        colStats[colIdx].correct++;
      } else {
        totalWrong++;
        colStats[colIdx].wrong++;
      }
      botNum = topNum;
      topNum = 1 + Math.floor(Math.random() * 9);
      paint();
    }

    function paint() {
      const cStat = colStats[colIdx];
      stage.innerHTML = `
        <div class="card">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-skb">Kolom ${colIdx + 1} / ${totalCols}</span>
              <span class="badge badge-pass">Benar: ${totalCorrect}</span>
              <span class="badge badge-fail">Salah: ${totalWrong}</span>
            </div>
            <div class="flex-center">
              <strong class="mono" style="font-size:1.2rem;color:${timeLeft <= 5 ? 'var(--red)' : 'var(--text)'};">${timeLeft}d</strong>
              <button class="btn btn-sm btn-danger" id="krStopBtn">Akhiri</button>
            </div>
          </div>
          <div class="kraepelin-stage">
            <div class="muted xs">Kolom ini: ${cStat.correct} benar · ${cStat.wrong} salah</div>
            <div class="kr-pair">
              <div>${topNum}</div>
              <div class="kr-plus">+</div>
              <div>${botNum}</div>
            </div>
            <div class="kr-keypad">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<button class="kr-key" data-digit="${n}">${n}</button>`).join('')}
            </div>
            <p class="xs soft">Tekan angka 0–9 di keyboard atau klik keypad di atas (ambil digit satuan hasil penjumlahan).</p>
          </div>
        </div>
      `;
      stage.querySelectorAll('[data-digit]').forEach((b) => {
        b.addEventListener('click', () => submitDigit(Number(b.dataset.digit)));
      });
      stage.querySelector('#krStopBtn').addEventListener('click', finish);
    }

    async function finish() {
      if (finished) return;
      finished = true;
      cleanup();
      const totalAns = totalCorrect + totalWrong;
      const accuracy = totalAns ? Math.round((totalCorrect / totalAns) * 100) : 0;
      const avgPerCol = colStats.reduce((a, b) => a + b.correct, 0) / Math.max(1, colIdx + 1);
      const usedCols = colStats.slice(0, colIdx + 1);
      const variance = usedCols.reduce((a, b) => a + Math.pow(b.correct - avgPerCol, 2), 0) / Math.max(1, usedCols.length);
      const stdDev = Math.sqrt(variance);
      const stability = avgPerCol > 0 ? Math.max(0, Math.min(100, Math.round(100 - (stdDev / avgPerCol) * 100))) : 0;

      const log = {
        type: 'Kraepelin/Pauli',
        correct: totalCorrect,
        wrong: totalWrong,
        accuracy,
        stability,
        columns: totalCols,
        secPerCol,
        detail: usedCols
      };
      try {
        await onLogSaved(log);
        toast('Hasil Kraepelin tersimpan!');
      } catch { /* ignore */ }

      stage.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Hasil Tes Kraepelin / Pauli</h3>
              <p class="card-desc">Analisis kecepatan, akurasi, dan konsistensi grafik kerja per kolom.</p>
            </div>
            <button class="btn btn-primary" id="krAgainBtn">Latihan Lagi</button>
          </div>
          <div class="grid-4 mt-2">
            <div class="kpi-card"><div class="kpi-label">Total Benar</div><div class="kpi-value" style="color:var(--green);">${totalCorrect}</div></div>
            <div class="kpi-card"><div class="kpi-label">Total Salah</div><div class="kpi-value" style="color:var(--red);">${totalWrong}</div></div>
            <div class="kpi-card"><div class="kpi-label">Akurasi</div><div class="kpi-value">${accuracy}%</div></div>
            <div class="kpi-card"><div class="kpi-label">Stabilitas Grafik</div><div class="kpi-value" style="color:var(--gold);">${stability}%</div></div>
          </div>
          <div class="mt-3">
            <h4 class="small muted mb-2">Kurva Performa per Kolom (Benar)</h4>
            ${renderKraepelinCurve(usedCols)}
          </div>
        </div>
      `;
      stage.querySelector('#krAgainBtn').addEventListener('click', () => renderKraepelinIntro(stage));
    }

    cleanup();
    activeKeyHandler = onKey;
    window.addEventListener('keydown', onKey);
    paint();
    timerId = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 0) {
        if (colIdx < totalCols - 1) {
          colIdx++;
          timeLeft = secPerCol;
          topNum = 1 + Math.floor(Math.random() * 9);
          botNum = 1 + Math.floor(Math.random() * 9);
        } else {
          finish();
          return;
        }
      }
      paint();
    }, 1000);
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
      startKecermatan(stage, Number(stage.querySelector('#kcDur').value), stage.querySelector('#kcMode').value);
    });
  }

  function startKecermatan(stage, duration, mode) {
    const sets = {
      symbols: [['◆', '▲', '●', '★', '■'], ['⊕', '⊗', '◇', '▽', '⬟'], ['♣', '♠', '♥', '♦', '✦']],
      letters: [['p', 'q', 'b', 'd', 'o'], ['M', 'W', 'N', 'V', 'Z'], ['E', 'F', 'L', 'T', 'I']],
      digits: [['2', '5', '8', '6', '9'], ['1', '7', '4', '0', '3']]
    };
    const keys = ['A', 'B', 'C', 'D', 'E'];
    let pool = sets[mode][Math.floor(Math.random() * sets[mode].length)];
    let missingIdx = 0;
    let promptSyms = [];
    let correct = 0;
    let wrong = 0;
    let timeLeft = duration;
    let finished = false;

    function nextRound() {
      if ((correct + wrong) % 12 === 0 && (correct + wrong) > 0) {
        pool = sets[mode][Math.floor(Math.random() * sets[mode].length)];
      }
      missingIdx = Math.floor(Math.random() * 5);
      promptSyms = shuffle(pool.filter((_, i) => i !== missingIdx));
    }

    function answer(idx) {
      if (idx === missingIdx) correct++;
      else wrong++;
      nextRound();
      paint();
    }

    function onKey(e) {
      if (isKeyBlocked(e)) return;
      const k = e.key.toUpperCase();
      if (keys.includes(k)) { e.preventDefault(); answer(keys.indexOf(k)); }
      else if (k >= '1' && k <= '5') { e.preventDefault(); answer(Number(k) - 1); }
    }

    function paint() {
      stage.innerHTML = `
        <div class="card">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-pass">Benar: ${correct}</span>
              <span class="badge badge-fail">Salah: ${wrong}</span>
            </div>
            <div class="flex-center">
              <strong class="mono" style="font-size:1.2rem;color:${timeLeft <= 10 ? 'var(--red)' : 'var(--text)'};">${timeLeft}d</strong>
              <button class="btn btn-sm btn-danger" id="kcStopBtn">Akhiri</button>
            </div>
          </div>
          <div class="kraepelin-stage">
            <div class="xs muted" style="font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">Tabel Referensi</div>
            <div class="kecermatan-ref">
              ${pool.map((s, i) => `<div class="kc-cell"><div class="kc-sym">${s}</div><div class="kc-lbl">${keys[i]} (${i + 1})</div></div>`).join('')}
            </div>
            <div class="xs muted mt-2">Manakah simbol yang <strong>HILANG</strong> di bawah ini?</div>
            <div class="kc-prompt">${promptSyms.map((s) => `<span>${s}</span>`).join('')}</div>
            <div class="flex flex-wrap gap-2">
              ${keys.map((k, i) => `<button class="btn btn-secondary" style="min-width:64px;font-family:var(--mono);" data-kci="${i}">${k}</button>`).join('')}
            </div>
          </div>
        </div>
      `;
      stage.querySelectorAll('[data-kci]').forEach((b) => b.addEventListener('click', () => answer(Number(b.dataset.kci))));
      stage.querySelector('#kcStopBtn').addEventListener('click', finish);
    }

    async function finish() {
      if (finished) return;
      finished = true;
      cleanup();
      const total = correct + wrong;
      const accuracy = total ? Math.round((correct / total) * 100) : 0;
      const rpm = Math.round((total / Math.max(1, duration - timeLeft)) * 60);
      try {
        await onLogSaved({ type: `Kecermatan (${mode})`, correct, wrong, accuracy, stability: rpm, columns: 1, secPerCol: duration });
        toast('Hasil Kecermatan tersimpan!');
      } catch { /* ignore */ }
      stage.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div><h3 class="card-title">Hasil Tes Kecermatan</h3><p class="card-desc">Evaluasi ketelitian dan kecepatan pemindaian simbol.</p></div>
            <button class="btn btn-primary" id="kcAgainBtn">Latihan Lagi</button>
          </div>
          <div class="grid-4 mt-2">
            <div class="kpi-card"><div class="kpi-label">Benar</div><div class="kpi-value" style="color:var(--green);">${correct}</div></div>
            <div class="kpi-card"><div class="kpi-label">Salah</div><div class="kpi-value" style="color:var(--red);">${wrong}</div></div>
            <div class="kpi-card"><div class="kpi-label">Akurasi</div><div class="kpi-value">${accuracy}%</div></div>
            <div class="kpi-card"><div class="kpi-label">Kecepatan</div><div class="kpi-value" style="color:var(--gold);">${rpm}/mnt</div></div>
          </div>
        </div>
      `;
      stage.querySelector('#kcAgainBtn').addEventListener('click', () => renderKecermatanIntro(stage));
    }

    nextRound();
    cleanup();
    activeKeyHandler = onKey;
    window.addEventListener('keydown', onKey);
    paint();
    timerId = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 0) finish();
      else paint();
    }, 1000);
  }

  function renderHistoryTab(stage, logs) {
    stage.innerHTML = `
      <div class="grid-asym">
        <div class="card">
          <h3 class="card-title mb-2">Riwayat Sesi Psikotes</h3>
          ${logs.length ? `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Waktu</th><th>Jenis</th><th>Benar / Salah</th><th>Akurasi</th><th>Skor Stabil/RPM</th></tr></thead>
            <tbody>${logs.map((l) => `<tr>
              <td class="xs muted">${new Date(l.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td><strong>${esc(l.type)}</strong></td>
              <td class="mono"><span style="color:var(--green);">${l.correct}</span> / <span style="color:var(--red);">${l.wrong}</span></td>
              <td class="mono">${l.accuracy}%</td>
              <td class="mono">${l.stability}${String(l.type).startsWith('Kecermatan') ? '/mnt' : '%'}</td>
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
  }

  renderShell();
  return cleanup;
}
