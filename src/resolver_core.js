// -*- coding: utf-8 -*-
import { scanSprintBlockers, draftUnblockPlan, SAMPLE_SPRINT_ISSUES } from './index.js';

export async function resolveSprintScan({
  projectKey = 'KAN',
  staleHoursThreshold = 48,
  useDemo = false,
  fetchIssues,
}) {
  const t0 = Date.now();
  if (useDemo) {
    const result = await scanSprintBlockers({
      projectKey,
      staleHoursThreshold,
      issues: SAMPLE_SPRINT_ISSUES,
    });
    return {
      ...result,
      status: 'demo',
      mode: 'demo',
      source: 'Demo Mode (Synthetic Sample Issues)',
      error: null,
      elapsedMs: Date.now() - t0,
    };
  }

  let issues;
  try {
    issues = await fetchIssues(projectKey);
  } catch (err) {
    const msg = err?.message || 'Jira API unavailable';
    return {
      projectKey,
      staleHoursThreshold,
      totalScanned: 0,
      highRiskCount: 0,
      sprintHealth: 'UNAVAILABLE',
      rankedIssues: [],
      status: 'error',
      mode: 'live',
      source: 'Unavailable (Jira API error)',
      error: msg,
      elapsedMs: Date.now() - t0,
    };
  }

  if (!Array.isArray(issues) || issues.length === 0) {
    return {
      projectKey,
      staleHoursThreshold,
      totalScanned: 0,
      highRiskCount: 0,
      sprintHealth: 'EMPTY',
      rankedIssues: [],
      status: 'empty',
      mode: 'live',
      source: 'Live Jira Cloud REST API (0 issues)',
      error: null,
      elapsedMs: Date.now() - t0,
    };
  }

  const result = await scanSprintBlockers({
    projectKey,
    staleHoursThreshold,
    issues,
  });
  return {
    ...result,
    status: 'ok',
    mode: 'live',
    source: 'Live Jira Cloud REST API',
    error: null,
    elapsedMs: Date.now() - t0,
  };
}

export async function resolveUnblockPlan({
  projectKey = 'KAN',
  staleHoursThreshold = 48,
  useDemo = false,
  fetchIssues,
}) {
  if (useDemo) {
    const plan = await draftUnblockPlan({
      projectKey,
      staleHoursThreshold,
      issues: SAMPLE_SPRINT_ISSUES,
    });
    return {
      ...plan,
      status: 'demo',
      mode: 'demo',
      source: 'Demo Mode (Synthetic Sample Issues)',
      error: null,
      digestMarkdown: `> **Note:** Generated from synthetic demo sample issues.\n\n${plan.digestMarkdown}`,
    };
  }

  let issues;
  try {
    issues = await fetchIssues(projectKey);
  } catch (err) {
    const msg = err?.message || 'Jira API unavailable';
    return {
      projectKey,
      sprintHealth: 'UNAVAILABLE',
      status: 'error',
      mode: 'live',
      source: 'Unavailable (Jira API error)',
      error: msg,
      digestMarkdown: [
        `## SprintPulse Daily Risk Brief (${projectKey})`,
        `- **Status**: Unavailable — unable to query live Jira issues (${msg}).`,
        `- No sample or synthetic data was substituted. Please verify Jira permissions and retry.`,
      ].join('\n'),
    };
  }

  if (!Array.isArray(issues) || issues.length === 0) {
    return {
      projectKey,
      sprintHealth: 'EMPTY',
      status: 'empty',
      mode: 'live',
      source: 'Live Jira Cloud REST API (0 issues)',
      error: null,
      digestMarkdown: [
        `## SprintPulse Daily Risk Brief (${projectKey})`,
        `- **Sprint Health**: EMPTY (0 issues found in project ${projectKey})`,
        ``,
        `### Recommended Unblock Actions`,
        `- No active issues exist in this project yet.`,
      ].join('\n'),
    };
  }

  const plan = await draftUnblockPlan({
    projectKey,
    staleHoursThreshold,
    issues,
  });
  return {
    ...plan,
    status: 'ok',
    mode: 'live',
    source: 'Live Jira Cloud REST API',
    error: null,
  };
}
