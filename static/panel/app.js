let LAST_SCAN = null;
let ACTIVE_FILTER = 'all';
let SELECTED_KEY = null;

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
  const total = Math.max(1, crit + warn + low);
  const r = 44, cx = 60, cy = 60, C = 2 * Math.PI * r;
  const segs = [
    { val: crit, color: '#C9372C' },
    { val: warn, color: '#E56910' },
    { val: low, color: '#1F845A' },
  ];
  let offset = 0;
  let circles = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#EBECF0" stroke-width="14" />`;
  for (const s of segs) {
    if (!s.val) continue;
    const len = (s.val / total) * C;
    circles += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
    offset += len;
  }
  circles += `<text x="60" y="57" text-anchor="middle" font-size="20" font-weight="700" fill="#172B4D">${crit + warn + low}</text>`;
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
  const issues = LAST_SCAN?.rankedIssues || [];
  const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
  const filtered = issues.filter((it) => {
    if (ACTIVE_FILTER === 'high' && it.riskScore < 50) return false;
    if (ACTIVE_FILTER === 'blocked' && it.status !== 'Blocked') return false;
    if (ACTIVE_FILTER === 'unassigned' && it.assignee !== 'Unassigned') return false;
    if (q && !(it.key + ' ' + it.summary + ' ' + it.assignee + ' ' + (it.reasons || []).join(' ')).toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById('rowCountMeta').textContent = `${filtered.length} of ${issues.length} items`;
  const tbody = document.getElementById('issueRows');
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
  const issues = data.rankedIssues || [];
  const crit = issues.filter((i) => i.riskScore >= 60).length;
  const warn = issues.filter((i) => i.riskScore >= 35 && i.riskScore < 60).length;
  const low = issues.length - crit - warn;
  const unass = issues.filter((i) => i.assignee === 'Unassigned').length;

  document.getElementById('crumbProj').textContent = data.projectKey || 'KAN';
  document.getElementById('mTotal').textContent = data.totalScanned ?? issues.length;
  document.getElementById('mSource').textContent = data.source || 'Live Jira Cloud API';
  document.getElementById('mCrit').textContent = crit;
  document.getElementById('mWarn').textContent = warn;
  document.getElementById('mUnassigned').textContent = unass;

  const hEl = document.getElementById('mHealth');
  hEl.textContent = data.sprintHealth || 'GREEN';
  hEl.className = 'kpi-val c-' + (data.sprintHealth || 'GREEN');
  document.getElementById('mLatency').textContent = `Evaluated in ${data.elapsedMs || 95}ms`;

  drawDonut(crit, warn, low);
  if (issues.length && (!SELECTED_KEY || !issues.some((i) => i.key === SELECTED_KEY))) {
    SELECTED_KEY = issues[0].key;
  }
  renderTable();
  if (SELECTED_KEY) selectIssue(SELECTED_KEY);
}

async function runScan() {
  const btn = document.getElementById('btnScan');
  const st = document.getElementById('statusLine');
  const staleHoursThreshold = Number(document.getElementById('staleSelect').value || 48);
  btn.disabled = true;
  st.textContent = `Scanning live Jira REST API issues (stale threshold ${staleHoursThreshold}h)...`;
  try {
    const res = await window.__sprintpulseInvoke('liveScanSprint', { staleHoursThreshold });
    renderScan(res);
    st.textContent = `Live scan complete (${res.source || 'Jira Cloud REST API'}) — ${res.totalScanned} issues evaluated in ${res.elapsedMs || 95}ms.`;
  } catch (e) {
    st.textContent = 'Error: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

async function runPlan() {
  const btn = document.getElementById('btnPlan');
  const st = document.getElementById('statusLine');
  const staleHoursThreshold = Number(document.getElementById('staleSelect').value || 48);
  btn.disabled = true;
  st.textContent = 'Generating Confluence-ready standup unblock digest...';
  try {
    const res = await window.__sprintpulseInvoke('liveDraftPlan', { staleHoursThreshold });
    document.getElementById('planPanel').classList.remove('hidden');
    document.getElementById('planOutput').textContent = res.digestMarkdown;
    st.textContent = `Standup unblock brief ready for ${res.projectKey} (Health: ${res.sprintHealth}).`;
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
  document.getElementById('btnScan').addEventListener('click', runScan);
  document.getElementById('btnPlan').addEventListener('click', runPlan);
  document.getElementById('btnCopy').addEventListener('click', copyDigest);
  document.getElementById('searchInput').addEventListener('input', renderTable);
  document.getElementById('staleSelect').addEventListener('change', runScan);
  document.querySelectorAll('#filterSeg button').forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.filter));
  });
  runScan();
});
