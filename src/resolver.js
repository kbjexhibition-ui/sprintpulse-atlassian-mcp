// -*- coding: utf-8 -*-
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { scanSprintBlockers, draftUnblockPlan, SAMPLE_SPRINT_ISSUES } from './index.js';

const ResolverCtor = Resolver.default || Resolver;
const resolver = new ResolverCtor();

async function fetchLiveJiraIssues(projectKey) {
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const resp = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=25&fields=summary,status,priority,assignee,updated`,
      { headers: { Accept: 'application/json' } }
    );
  if (!resp.ok) {
    throw new Error(`Jira API ${resp.status}`);
  }
  const data = await resp.json();
  const raw = data.issues || [];
  if (raw.length === 0) return null;

  const now = Date.now();
  return raw.map((it) => {
    const f = it.fields || {};
    const summary = f.summary || '(no summary)';
    const statusName = f.status?.name || 'To Do';
    const prioName = f.priority?.name || 'Medium';
    const assigneeName = f.assignee?.displayName || 'Unassigned';
    const updatedMs = f.updated ? Date.parse(f.updated) : now;
    let hoursSinceUpdate = Math.max(1, Math.round((now - updatedMs) / 3600000));
    // Honor explicit stale/blocked signals in summary or status
    const lower = summary.toLowerCase();
    const isBlocked = /blocked|blocker|p0/.test(lower) || /blocked/i.test(statusName);
    const staleMatch = summary.match(/stale\s*(\d+)h/i);
    if (staleMatch) hoursSinceUpdate = Math.max(hoursSinceUpdate, Number(staleMatch[1]));

    return {
      key: it.key,
      summary,
      status: isBlocked ? 'Blocked' : statusName,
      priority: /p0|highest|high/i.test(prioName + ' ' + summary) ? 'Highest' : prioName,
      assignee: assigneeName,
      hoursSinceUpdate,
      blockedBy: /waiting|awaiting|blocking/i.test(lower) ? ['Upstream Dependency'] : [],
      storyPoints: 5,
    };
  });
}

resolver.define('liveScanSprint', async (req) => {
  const t0 = Date.now();
  const projectKey = req?.context?.extension?.project?.key || 'KAN';
  const staleHoursThreshold = Number(req?.payload?.staleHoursThreshold || 48);
  let source = 'Live Jira Cloud REST API';
  let issues = null;
  try {
    issues = await fetchLiveJiraIssues(projectKey);
  } catch (err) {
    source = `Fallback (${err.message})`;
  }
  const result = await scanSprintBlockers({
    projectKey,
    staleHoursThreshold,
    issues: issues || SAMPLE_SPRINT_ISSUES,
  });
  return { ...result, source, elapsedMs: Date.now() - t0 };
});

resolver.define('liveDraftPlan', async (req) => {
  const projectKey = req?.context?.extension?.project?.key || 'KAN';
  const staleHoursThreshold = Number(req?.payload?.staleHoursThreshold || 48);
  let issues = null;
  try {
    issues = await fetchLiveJiraIssues(projectKey);
  } catch {
    issues = null;
  }
  return await draftUnblockPlan({
    projectKey,
    staleHoursThreshold,
    issues: issues || SAMPLE_SPRINT_ISSUES,
  });
});

export const handler = resolver.getDefinitions();
