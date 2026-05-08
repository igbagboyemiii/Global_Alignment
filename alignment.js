/* =========================================================
   SequenceAlign — alignment.js
   Global: Needleman-Wunsch
   Local:  Smith-Waterman
   ========================================================= */

// ── Particles ─────────────────────────────────────────────
(function spawnParticles() {
  const container = document.getElementById('bgParticles');
  const colors = ['#6366f1','#8b5cf6','#a78bfa','#22d3ee','#10b981'];
  for (let i = 0; i < 22; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 4 + 2;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random()*100}%;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      opacity:${Math.random()*0.5+0.1};
      animation-duration:${Math.random()*20+15}s;
      animation-delay:${Math.random()*15}s;
    `;
    container.appendChild(p);
  }
})();

// ── Live character counters ────────────────────────────────
function bindCounter(textareaId, metaId) {
  const ta   = document.getElementById(textareaId);
  const meta = document.getElementById(metaId);
  const update = () => {
    const len = ta.value.trim().replace(/\s/g,'').length;
    meta.textContent = `${len} character${len !== 1 ? 's' : ''}`;
  };
  ta.addEventListener('input', update);
}
bindCounter('seq1','seq1Meta');
bindCounter('seq2','seq2Meta');

// ── Score bar widths ────────────────────────────────────────
['matchScore','mismatchPenalty','gapPenalty'].forEach(id => {
  document.getElementById(id).addEventListener('input', updateBars);
});
function updateBars() {
  const m  = parseInt(document.getElementById('matchScore').value) || 0;
  const mm = parseInt(document.getElementById('mismatchPenalty').value) || 0;
  const g  = parseInt(document.getElementById('gapPenalty').value) || 0;
  document.getElementById('matchBar').style.width    = Math.min(100, (m/10)*100) + '%';
  document.getElementById('mismatchBar').style.width = Math.min(100, (Math.abs(mm)/10)*100) + '%';
  document.getElementById('gapBar').style.width      = Math.min(100, (Math.abs(g)/10)*100) + '%';
}
updateBars();

// ── Quick examples ──────────────────────────────────────────
const EXAMPLES = {
  dna:     { s1: 'AGCTGAC',  s2: 'GCATGCU' },
  protein: { s1: 'HEAGAWGHEE', s2: 'PAWHEAE' },
  classic: { s1: 'GATTACA', s2: 'GCATGCU' },
};

function loadExample(key) {
  const ex = EXAMPLES[key];
  document.getElementById('seq1').value = ex.s1;
  document.getElementById('seq2').value = ex.s2;
  ['seq1','seq2'].forEach(id => {
    const e = document.getElementById(id);
    e.dispatchEvent(new Event('input'));
  });
}

// ── Error helper ────────────────────────────────────────────
function showError(msg) {
  const toast = document.getElementById('errorToast');
  toast.textContent = '⚠ ' + msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 4000);
}

// ── Tab switcher ────────────────────────────────────────────
function switchTab(name) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('hidden', c.id !== 'tab-' + name));
}

// ── Main entry ──────────────────────────────────────────────
function runAlignment() {
  const raw1 = document.getElementById('seq1').value.trim().toUpperCase().replace(/\s/g,'');
  const raw2 = document.getElementById('seq2').value.trim().toUpperCase().replace(/\s/g,'');

  if (!raw1 || !raw2) { showError('Please enter both sequences.'); return; }
  if (raw1.length > 60 || raw2.length > 60) { showError('Sequences must be ≤ 60 characters for readable matrix display.'); return; }

  const match    = parseInt(document.getElementById('matchScore').value);
  const mismatch = parseInt(document.getElementById('mismatchPenalty').value);
  const gap      = parseInt(document.getElementById('gapPenalty').value);

  if (isNaN(match) || isNaN(mismatch) || isNaN(gap)) { showError('All scoring values must be valid numbers.'); return; }

  const runGlobal = document.getElementById('runGlobal').checked;
  const runLocal  = document.getElementById('runLocal').checked;
  if (!runGlobal && !runLocal) { showError('Please enable at least one algorithm.'); return; }

  // Loading state
  const btn = document.getElementById('runBtn');
  btn.classList.add('loading');
  btn.querySelector('span:last-of-type').textContent = 'Computing…';

  setTimeout(() => {
    try {
      const resultsSection = document.getElementById('resultsSection');
      const tabs           = document.getElementById('resultTabs');
      resultsSection.style.display = 'block';

      // Manage tab visibility
      const globalTabBtn = tabs.querySelector('[data-tab="global"]');
      const localTabBtn  = tabs.querySelector('[data-tab="local"]');
      globalTabBtn.style.display = runGlobal ? '' : 'none';
      localTabBtn.style.display  = runLocal  ? '' : 'none';

      if (runGlobal) {
        const result = needlemanWunsch(raw1, raw2, match, mismatch, gap);
        renderResult('global', raw1, raw2, result);
        switchTab('global');
      }
      if (runLocal) {
        const result = smithWaterman(raw1, raw2, match, mismatch, gap);
        renderResult('local', raw1, raw2, result);
        if (!runGlobal) switchTab('local');
      }

      resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch(err) {
      showError('Computation error: ' + err.message);
    }

    btn.classList.remove('loading');
    btn.querySelector('span:last-of-type').textContent = 'Run Alignment';
  }, 60);
}

// ══════════════════════════════════════════════════════════
//  NEEDLEMAN-WUNSCH  (Global Alignment)
// ══════════════════════════════════════════════════════════
function needlemanWunsch(seq1, seq2, matchScore, mismatchScore, gapScore) {
  const m = seq1.length, n = seq2.length;

  // Allocate matrix (m+1) × (n+1)
  const dp = Array.from({length: m+1}, () => new Array(n+1).fill(0));

  // Initialise first row & column
  for (let i = 0; i <= m; i++) dp[i][0] = i * gapScore;
  for (let j = 0; j <= n; j++) dp[0][j] = j * gapScore;

  // Fill
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
      const up   = dp[i-1][j]   + gapScore;
      const left = dp[i][j-1]   + gapScore;
      dp[i][j]   = Math.max(diag, up, left);
    }
  }

  // Traceback
  const path = new Set();
  let i = m, j = n;
  while (i > 0 || j > 0) {
    path.add(`${i},${j}`);
    if (i === 0) { j--; continue; }
    if (j === 0) { i--; continue; }
    const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
    if (dp[i][j] === diag) { i--; j--; }
    else if (dp[i][j] === dp[i-1][j] + gapScore) { i--; }
    else { j--; }
  }
  path.add('0,0');

  // Reconstruct alignment strings
  let a1 = '', a2 = '';
  i = m; j = n;
  while (i > 0 || j > 0) {
    if (i === 0) { a1 = '-' + a1; a2 = seq2[j-1] + a2; j--; }
    else if (j === 0) { a1 = seq1[i-1] + a1; a2 = '-' + a2; i--; }
    else {
      const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
      if (dp[i][j] === diag) { a1 = seq1[i-1] + a1; a2 = seq2[j-1] + a2; i--; j--; }
      else if (dp[i][j] === dp[i-1][j] + gapScore) { a1 = seq1[i-1] + a1; a2 = '-' + a2; i--; }
      else { a1 = '-' + a1; a2 = seq2[j-1] + a2; j--; }
    }
  }

  return { dp, path, a1, a2, score: dp[m][n], isGlobal: true, maxCell: null };
}

// ══════════════════════════════════════════════════════════
//  SMITH-WATERMAN  (Local Alignment)
// ══════════════════════════════════════════════════════════
function smithWaterman(seq1, seq2, matchScore, mismatchScore, gapScore) {
  const m = seq1.length, n = seq2.length;

  const dp = Array.from({length: m+1}, () => new Array(n+1).fill(0));

  let maxVal = 0, maxI = 0, maxJ = 0;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
      const up   = dp[i-1][j]   + gapScore;
      const left = dp[i][j-1]   + gapScore;
      dp[i][j]   = Math.max(0, diag, up, left);
      if (dp[i][j] > maxVal) { maxVal = dp[i][j]; maxI = i; maxJ = j; }
    }
  }

  // Traceback from max cell
  const path = new Set();
  let i = maxI, j = maxJ;
  while (i > 0 && j > 0 && dp[i][j] > 0) {
    path.add(`${i},${j}`);
    const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
    if (dp[i][j] === diag) { i--; j--; }
    else if (dp[i][j] === dp[i-1][j] + gapScore) { i--; }
    else { j--; }
  }
  path.add(`${i},${j}`);

  // Reconstruct aligned strings
  let a1 = '', a2 = '';
  i = maxI; j = maxJ;
  while (i > 0 && j > 0 && dp[i][j] > 0) {
    const diag = dp[i-1][j-1] + (seq1[i-1] === seq2[j-1] ? matchScore : mismatchScore);
    if (dp[i][j] === diag) { a1 = seq1[i-1] + a1; a2 = seq2[j-1] + a2; i--; j--; }
    else if (dp[i][j] === dp[i-1][j] + gapScore) { a1 = seq1[i-1] + a1; a2 = '-' + a2; i--; }
    else { a1 = '-' + a1; a2 = seq2[j-1] + a2; j--; }
  }

  return { dp, path, a1, a2, score: maxVal, isGlobal: false, maxCell: `${maxI},${maxJ}` };
}

// ══════════════════════════════════════════════════════════
//  RENDER RESULT
// ══════════════════════════════════════════════════════════
function renderResult(type, seq1, seq2, result) {
  const { dp, path, a1, a2, score, maxCell } = result;

  // ── Summary stats ──────────────────────────────────────
  const matches    = [...a1].filter((c,i) => c === a2[i] && c !== '-').length;
  const mismatches = [...a1].filter((c,i) => c !== a2[i] && c !== '-' && a2[i] !== '-').length;
  const gaps       = [...a1].filter(c => c === '-').length + [...a2].filter(c => c === '-').length;
  const identity   = a1.length ? ((matches / a1.length) * 100).toFixed(1) : '0.0';

  const summaryEl = document.getElementById(`${type}Summary`);
  summaryEl.innerHTML = `
    <div class="stat-chip">
      <span class="stat-label">Alignment Score</span>
      <span class="stat-value ${score >= 0 ? 'positive' : 'negative'}">${score}</span>
    </div>
    <div class="stat-chip">
      <span class="stat-label">Matches</span>
      <span class="stat-value positive">${matches}</span>
    </div>
    <div class="stat-chip">
      <span class="stat-label">Mismatches</span>
      <span class="stat-value negative">${mismatches}</span>
    </div>
    <div class="stat-chip">
      <span class="stat-label">Gaps</span>
      <span class="stat-value amber">${gaps}</span>
    </div>
    <div class="stat-chip">
      <span class="stat-label">Identity</span>
      <span class="stat-value indigo">${identity}%</span>
    </div>
    <div class="stat-chip">
      <span class="stat-label">Length</span>
      <span class="stat-value neutral">${a1.length}</span>
    </div>
  `;

  // ── Aligned sequences display ───────────────────────────
  const alignedEl = document.getElementById(`${type}Aligned`);

  const buildSeqHtml = (seq, refSeq) =>
    [...seq].map((ch, i) => {
      let cls = 'seq-char';
      if (ch === '-')          cls += ' gap';
      else if (ch === refSeq[i]) cls += ' match';
      else                       cls += ' mismatch';
      return `<span class="${cls}">${ch}</span>`;
    }).join('');

  const matchLineHtml = [...a1].map((ch, i) => {
    if (ch === '-' || a2[i] === '-') return '<span class="space"> </span>';
    return ch === a2[i]
      ? '<span class="pipe">|</span>'
      : '<span class="dot">·</span>';
  }).join('');

  alignedEl.innerHTML = `
    <div class="aligned-row">
      <span class="aligned-label">Seq 1</span>
      <span class="aligned-seq">${buildSeqHtml(a1, a2)}</span>
    </div>
    <div class="aligned-row">
      <span class="aligned-label"></span>
      <span class="match-line">${matchLineHtml}</span>
    </div>
    <div class="aligned-row">
      <span class="aligned-label">Seq 2</span>
      <span class="aligned-seq">${buildSeqHtml(a2, a1)}</span>
    </div>
  `;

  // ── Matrix ──────────────────────────────────────────────
  renderMatrix(`${type}Matrix`, seq1, seq2, dp, path, maxCell);
}

// ══════════════════════════════════════════════════════════
//  RENDER MATRIX TABLE
// ══════════════════════════════════════════════════════════
function renderMatrix(containerId, seq1, seq2, dp, path, maxCell) {
  const m = seq1.length, n = seq2.length;
  const container = document.getElementById(containerId);

  // Find global max for highlighting
  let globalMax = -Infinity;
  for (let i = 0; i <= m; i++)
    for (let j = 0; j <= n; j++)
      if (dp[i][j] > globalMax) globalMax = dp[i][j];

  let html = '<table class="matrix-table"><thead><tr>';

  // Top-left corner cell
  html += '<th class="row-header" style="min-width:52px"></th>';
  // Empty column header for gap row
  html += '<th style="color:#475569; font-weight:600;">—</th>';
  // Sequence 2 headers
  for (let j = 0; j < n; j++) {
    html += `<th>${seq2[j]}</th>`;
  }
  html += '</tr></thead><tbody>';

  for (let i = 0; i <= m; i++) {
    html += '<tr>';

    // Row header
    if (i === 0) {
      html += '<td class="row-header-td">—</td>';
    } else {
      html += `<td class="row-header-td">${seq1[i-1]}</td>`;
    }

    // Cells
    for (let j = 0; j <= n; j++) {
      const val       = dp[i][j];
      const key       = `${i},${j}`;
      const onPath    = path.has(key);
      const isMax     = maxCell ? key === maxCell : (val === globalMax);

      let classes = [];
      if (onPath) classes.push('on-path');
      if (isMax)  classes.push('is-max');
      if (val < 0) classes.push('neg');
      else if (val === 0) classes.push('zero');
      else classes.push('pos');

      // Arrow indicator on path
      const arrow = onPath ? getArrow(i, j, dp, path) : '';

      html += `<td class="${classes.join(' ')}" title="dp[${i}][${j}] = ${val}">${val}${arrow}</td>`;
    }
    html += '</tr>';
  }

  html += '</tbody></table>';
  container.innerHTML = html;
}

// ── Direction arrow for traceback cell ─────────────────────
function getArrow(i, j, dp, path) {
  if (i === 0 && j === 0) return '';
  const candidates = [
    { key: `${i-1},${j-1}`, arrow: ' ↖' },
    { key: `${i-1},${j}`,   arrow: ' ↑' },
    { key: `${i},${j-1}`,   arrow: ' ←' },
  ];
  for (const c of candidates) {
    if (path.has(c.key)) return `<span style="font-size:0.65rem;opacity:0.6;">${c.arrow}</span>`;
  }
  return '';
}
