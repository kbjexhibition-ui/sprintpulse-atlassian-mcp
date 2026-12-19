import assert from 'node:assert/strict';
import { scanSprintBlockers, draftUnblockPlan } from '../src/index.js';
import { resolveSprintScan, resolveUnblockPlan } from '../src/resolver_core.js';
import { handleRpcRequest } from '../mcp-server/sprintpulse_mcp.mjs';

// 1. Core scoring & MCP bridge tests
const scan = await scanSprintBlockers({ projectKey: 'ENG', staleHoursThreshold: 48 });
assert.equal(scan.sprintHealth, 'RED');
assert.equal(scan.rankedIssues[0].key, 'ENG-399');

const plan = await draftUnblockPlan({ projectKey: 'ENG' });
assert.ok(plan.digestMarkdown.includes('ENG-399'));
assert.ok(plan.digestMarkdown.includes('ENG-412'));

const listRes = await handleRpcRequest({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
assert.equal(listRes.result.tools.length, 2);

const callRes = await handleRpcRequest({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/call',
  params: { name: 'atlassian_scan_sprint_blockers', arguments: { projectKey: 'ENG' } },
});
const parsed = JSON.parse(callRes.result.content[0].text);
assert.equal(parsed.highRiskCount, 2);

// 2. Empty Jira project must return 0 issues (never substitute sample issues)
const emptyScan = await resolveSprintScan({
  projectKey: 'EMPTYPROJ',
  fetchIssues: async () => [],
});
assert.equal(emptyScan.status, 'empty');
assert.equal(emptyScan.totalScanned, 0);
assert.equal(emptyScan.sprintHealth, 'EMPTY');
assert.equal(emptyScan.rankedIssues.length, 0);

const emptyPlan = await resolveUnblockPlan({
  projectKey: 'EMPTYPROJ',
  fetchIssues: async () => [],
});
assert.equal(emptyPlan.status, 'empty');
assert.equal(emptyPlan.sprintHealth, 'EMPTY');
assert.ok(!emptyPlan.digestMarkdown.includes('ENG-399'));

// 3. Jira API failure must report UNAVAILABLE (never substitute sample issues)
const failScan = await resolveSprintScan({
  projectKey: 'FAILPROJ',
  fetchIssues: async () => { throw new Error('Jira API 503'); },
});
assert.equal(failScan.status, 'error');
assert.equal(failScan.sprintHealth, 'UNAVAILABLE');
assert.equal(failScan.rankedIssues.length, 0);
assert.equal(failScan.error, 'Jira API 503');

const failPlan = await resolveUnblockPlan({
  projectKey: 'FAILPROJ',
  fetchIssues: async () => { throw new Error('Jira API 503'); },
});
assert.equal(failPlan.status, 'error');
assert.equal(failPlan.sprintHealth, 'UNAVAILABLE');
assert.ok(failPlan.digestMarkdown.includes('Unavailable'));
assert.ok(!failPlan.digestMarkdown.includes('ENG-399'));

// 4. Demo sample data must ONLY load when useDemo=true is explicitly requested
const demoScan = await resolveSprintScan({
  projectKey: 'DEMO',
  useDemo: true,
  fetchIssues: async () => [],
});
assert.equal(demoScan.status, 'demo');
assert.equal(demoScan.mode, 'demo');
assert.equal(demoScan.rankedIssues[0].key, 'ENG-399');

console.log('[CODEGEIST SMOKE TEST PASS] All Live / Empty / Error / Demo / MCP assertions passed:', {
  sprintHealth: parsed.sprintHealth,
  emptyStatus: emptyScan.status,
  failStatus: failScan.status,
  demoStatus: demoScan.status,
  mcpTools: listRes.result.tools.map((t) => t.name),
});
