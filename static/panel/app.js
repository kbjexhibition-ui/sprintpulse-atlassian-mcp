let LAST_SCAN = null;
let ACTIVE_FILTER = 'all';
let SELECTED_KEY = null;
let DEMO_MODE = false;

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function initials(name) {
  if (!name || name === 'Unassigned') return '?';
  return name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function setFilter(f) {
  ACTIVE_FILTER = f;
  document.querySelectorAll('#filterSeg button').forEach((b) => {
    b.classList.toggle('active', b.dataset.filter === f);
  });
  renderTable();
}

function drawDonut(crit, warn, low) {
  const svg = document.getElementById('donutSvg');
  const total = crit + warn + low;
  const r = 44, cx = 60, cy = 60, C = 2 * Math.PI * r;
  let circles = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#EBECF0" stroke-width="14" />`;
  if (total > 0) {
    const segs = [
      { val: crit, color: '#C9372C' },
      { val: warn, color: '#E56910' },
      { val: low, color: '#1F845A' },
    ];
    let offset = 0;
    for (const s of segs) {
      if (!s.val) continue;
      const len = (s.val / total) * C;
      circles += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
    }
  }
  circles += `<text x="60" y="57" text-anchor="middle" font-size="20" font-weight="700" fill="#172B4D">${total}</text>`;
  circles += `<text x="60" y="73" text-anchor="middle" font-size="11" fill="#626F86">Issues</text>`;
  svg.innerHTML = circles;
  document.getElementById('legCrit').textContent = crit;
  document.getElementById('legWarn').textContent = warn;
  document.getElementById('legLow').textContent = low;
}

function selectIssue(key) {
  SELECTED_KEY = key;
  renderTable();
  const item = (LAST_SCAN?.rankedIssues || []).find((i) => i.key === key);
  if (!item) return;
  document.getElementById('inspKey').textContent = item.key;
  const actionText = item.assignee === 'Unassigned'
    ? 'Assign an on-call owner immediately to clear downstream sprint blockers.'
    : item.riskScore >= 60
      ? `Schedule a 15-minute triage with ${item.assignee} before standup and escalate upstream dependencies.`
      : 'Monitor progress during daily standup — no immediate escalation required.';
  const tags = (item.reasons && item.reasons.length)
    ? item.reasons.map((r) => `<span class="sig-tag hot">${esc(r)}</span>`).join(' ')
    : '<span class="sig-tag">Flowing normally</span>';
  document.getElementById('inspectorBody').innerHTML = `
    <div class="insp-title">${esc(item.summary)}</div>
    <div class="signals-wrap">${tags}</div>
    <div class="insp-meta">Owner: <strong>${esc(item.assignee)}</strong> · Risk: <strong>${item.riskScore}/100</strong></div>
    <div class="insp-step"><strong>Next Step:</strong> ${esc(actionText)}</div>
  `;
}

function renderTable() {
  const status = LAST_SCAN?.status || 'ok';
  const issues = LAST_SCAN?.rankedIssues || [];
  const tbody = document.getElementById('issueRows');

  if (status === 'error') {
    document.getElementById('rowCountMeta').textContent = 'Unavailable';
    tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">Unable to load live Jira issues (${esc(LAST_SCAN?.error || 'Jira API error')}). Click "Scan Live Sprint" to retry, or click "Try Demo Data" to preview with synthetic samples.</td></tr>`;
    return;
  }
  if (status === 'empty') {
    document.getElementById('rowCountMeta').textContent = '0 items';
    tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">No issues found in project <strong>${esc(LAST_SCAN?.projectKey || '')}</strong> (0 issues). Add issues to this Jira project or click "Try Demo Data" to preview sample scoring.</td></tr>`;
    return;
  }

  const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
  const filtered = issues.filter((it) => {
    if (ACTIVE_FILTER === 'high' && it.riskScore < 50) return false;
    if (ACTIVE_FILTER === 'blocked' && it.status !== 'Blocked') return false;
    if (ACTIVE_FILTER === 'unassigned' && it.assignee !== 'Unassigned') return false;
    if (q && !(it.key + ' ' + it.summary + ' ' + it.assignee + ' ' + (it.reasons || []).join(' ')).toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById('rowCountMeta').textContent = `${filtered.length} of ${issues.length} items`;
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No matching sprint issues for current filter.</td></tr>';
    return;
  }
  tbody.innerHTML = filtered.map((it) => {
    const rCls = it.riskScore >= 60 ? 'high' : it.riskScore >= 35 ? 'med' : 'low';
    const stCls = it.status === 'Blocked' ? 'st-blocked' : it.status === 'In Progress' ? 'st-progress' : 'st-other';
    const avCls = it.assignee === 'Unassigned' ? 'avatar unassigned' : 'avatar';
    const selCls = it.key === SELECTED_KEY ? 'selected' : '';
    const sigs = (it.reasons && it.reasons.length)
      ? it.reasons.slice(0, 2).map((r) => `<span class="sig-tag ${it.riskScore >= 60 ? 'hot' : ''}">${esc(r)}</span>`).join('')
      : '<span class="sig-tag">Flowing normally</span>';
    return `<tr class="${selCls}" data-key="${esc(it.key)}">
      <td>
        <div class="item-top">
          <span class="issue-key">${esc(it.key)}</span>
          <span class="issue-summary">${esc(it.summary)}</span>
        </div>
        <div class="signals-wrap">${sigs}</div>
      </td>
      <td><span class="status-tag ${stCls}">${esc(it.status)}</span></td>
      <td><span class="avatar-cell"><span class="${avCls}">${esc(initials(it.assignee))}</span>${esc(it.assignee)}</span></td>
      <td class="risk-cell">
        <div class="risk-top"><span class="risk-${rCls}">${it.riskScore} / 100</span></div>
        <div class="bar-bg"><div class="bar-fill bar-${rCls}" data-width="${it.riskScore}"></div></div>
      </td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.bar-fill[data-width]').forEach((el) => {
    el.style.width = el.dataset.width + '%';
  });
  tbody.querySelectorAll('tr[data-key]').forEach((tr) => {
    tr.addEventListener('click', () => selectIssue(tr.dataset.key));
  });
}

function renderScan(data) {
  LAST_SCAN = data;
  const status = data.status || 'ok';
  const issues = data.rankedIssues || [];
  const errBanner = document.getElementById('errorBanner');
  const demoBanner = document.getElementById('demoBanner');

  errBanner.classList.toggle('hidden', status !== 'error');
  if (status === 'error') {
    errBanner.textContent = `Unable to query live Jira issues: ${data.error || 'Jira API unavailable'}. No synthetic sample data was substituted.`;
  }
  demoBanner.classList.toggle('hidden', status !== 'demo');

  const crit = issues.filter((i) => i.riskScore >= 60).length;
  const warn = issues.filter((i) => i.riskScore >= 35 && i.riskScore < 60).length;
  const low = issues.length - crit - warn;
  const unass = issues.filter((i) => i.assignee === 'Unassigned').length;

  document.getElementById('crumbProj').textContent = data.projectKey || 'KAN';
  document.getElementById('mTotal').textContent = status === 'error' ? '—' : (data.totalScanned ?? issues.length);
  document.getElementById('mSource').textContent = data.source || 'Live Jira Cloud API';
  document.getElementById('mCrit').textContent = status === 'error' ? '—' : crit;
  document.getElementById('mWarn').textContent = status === 'error' ? '—' : warn;
  document.getElementById('mUnassigned').textContent = status === 'error' ? '—' : unass;

  const hEl = document.getElementById('mHealth');
  hEl.textContent = data.sprintHealth || 'GREEN';
  hEl.className = 'kpi-val c-' + (data.sprintHealth || 'GREEN');
  document.getElementById('mLatency').textContent = status === 'error'
    ? 'Live fetch failed'
    : `Evaluated in ${data.elapsedMs || 95}ms`;

  drawDonut(crit, warn, low);

  if (issues.length === 0) {
    SELECTED_KEY = null;
    document.getElementById('inspKey').textContent = status === 'error' ? 'Unavailable' : 'No issues';
    document.getElementById('inspectorBody').innerHTML = status === 'error'
      ? '<div class="empty-cell">Live Jira data is currently unavailable. Retry scanning or switch to Demo Mode explicitly.</div>'
      : '<div class="empty-cell">This project currently has 0 issues to analyze.</div>';
    renderTable();
    return;
  }

  if (!SELECTED_KEY || !issues.some((i) => i.key === SELECTED_KEY)) {
    SELECTED_KEY = issues[0].key;
  }
  renderTable();
  selectIssue(SELECTED_KEY);
}

async function runScan(useDemo = false) {
  DEMO_MODE = Boolean(useDemo);
  const btn = document.getElementById('btnScan');
  const st = document.getElementById('statusLine');
  const staleHoursThreshold = Number(document.getElementById('staleSelect').value || 48);
  btn.disabled = true;
  st.textContent = DEMO_MODE
    ? `Loading synthetic demo sprint data (threshold ${staleHoursThreshold}h)...`
    : `Scanning live Jira REST API issues (stale threshold ${staleHoursThreshold}h)...`;
  try {
    const res = await window.__sprintpulseInvoke('liveScanSprint', { staleHoursThreshold, useDemo: DEMO_MODE });
    renderScan(res);
    if (res.status === 'error') {
      st.textContent = `Live Jira fetch unavailable (${res.error || 'API error'}).`;
    } else if (res.status === 'empty') {
      st.textContent = `Live scan complete — 0 issues found in project ${res.projectKey}.`;
    } else if (res.status === 'demo') {
      st.textContent = `Demo Mode active — ${res.totalScanned} synthetic sample issues evaluated.`;
    } else {
      st.textContent = `Live scan complete (${res.source}) — ${res.totalScanned} issues evaluated in ${res.elapsedMs || 95}ms.`;
    }
  } catch (e) {
    renderScan({
      projectKey: document.getElementById('crumbProj').textContent || 'KAN',
      status: 'error',
      sprintHealth: 'UNAVAILABLE',
      source: 'Unavailable (Bridge error)',
      error: e.message,
      rankedIssues: [],
      totalScanned: 0,
    });
    st.textContent = 'Unavailable: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

async function runPlan() {
  const btn = document.getElementById('btnPlan');
  const st = document.getElementById('statusLine');
  const staleHoursThreshold = Number(document.getElementById('staleSelect').value || 48);
  btn.disabled = true;
  st.textContent = DEMO_MODE
    ? 'Generating standup brief from synthetic demo data...'
    : 'Generating Confluence-ready standup unblock digest from live Jira...';
  try {
    const res = await window.__sprintpulseInvoke('liveDraftPlan', { staleHoursThreshold, useDemo: DEMO_MODE });
    document.getElementById('planPanel').classList.remove('hidden');
    document.getElementById('planOutput').textContent = res.digestMarkdown;
    st.textContent = res.status === 'error'
      ? `Standup brief unavailable (${res.error || 'Jira API error'}).`
      : `Standup brief ready for ${res.projectKey} (Health: ${res.sprintHealth}, Mode: ${res.mode}).`;
  } catch (e) {
    st.textContent = 'Error: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

function copyDigest() {
  const text = document.getElementById('planOutput').textContent || '';
  if (navigator.clipboard) navigator.clipboard.writeText(text);
  document.getElementById('statusLine').textContent = 'Copied Confluence Markdown digest to clipboard.';
}

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnScan').addEventListener('click', () => runScan(false));
  document.getElementById('btnDemo').addEventListener('click', () => runScan(true));
  document.getElementById('btnBackLive').addEventListener('click', () => runScan(false));
  document.getElementById('btnPlan').addEventListener('click', runPlan);
  document.getElementById('btnCopy').addEventListener('click', copyDigest);
  document.getElementById('searchInput').addEventListener('input', renderTable);
  document.getElementById('staleSelect').addEventListener('change', () => runScan(DEMO_MODE));
  document.querySelectorAll('#filterSeg button').forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.filter));
  });
  runScan(false);
});
