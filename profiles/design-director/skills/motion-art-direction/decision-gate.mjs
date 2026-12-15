import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const siteDecisions = ['theme', 'typography', 'composition', 'icons', 'controls', 'navigation', 'motion', 'assets'];
const storeDecisions = ['catalog', 'product', 'cart'];
const stages = ['brief', 'concept', 'production'];

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

function hasEvidence(evidence, revision) {
  return isRecord(evidence) && evidence.revision === revision && hasText(evidence.ref);
}

function checkDecision(decision, plan, problems) {
  const { id, status, question, candidates, searches, choice, recommendation, reason, response } = decision;
  if (!hasText(question)) problems.push(`${id}: question required`);
  if (status === 'not_applicable') {
    if (!hasText(reason) || !hasEvidence(response, plan.revision)) {
      problems.push(`${id}: exclusion needs an explanation and a current owner decision`);
    }
    return;
  }
  if (!['accepted', 'delegated', 'fallback'].includes(status)) {
    problems.push(`${id}: awaiting a decision`);
    return;
  }
  if (!hasEvidence(response, plan.revision)) {
    problems.push(`${id}: ${status === 'delegated' ? 'explicit delegation' : 'current decision reference'} required`);
  }
  if (!Array.isArray(searches) || searches.length === 0 || !searches.every(search =>
    isRecord(search) && [search.source, search.query, search.result].every(hasText))) {
    problems.push(`${id}: search source, query and observed result required`);
  }
  if (status === 'fallback' && !hasText(reason)) problems.push(`${id}: fallback reason required`);
  const floor = status === 'fallback' ? 1 : 2;
  if (!Array.isArray(candidates) || candidates.length < floor) {
    problems.push(`${id}: show at least ${floor} candidate(s)`);
    return;
  }
  const candidateIds = new Set();
  const previews = new Set();
  for (const candidate of candidates) {
    if (!isRecord(candidate) || ![candidate.id, candidate.source, candidate.preview, candidate.observation, candidate.use].every(hasText)) {
      problems.push(`${id}: each candidate needs an id, source, preview, observation and proposed use`);
      continue;
    }
    if (candidateIds.has(candidate.id) || previews.has(candidate.preview)) problems.push(`${id}: repeat candidate ${candidate.id}`);
    candidateIds.add(candidate.id);
    previews.add(candidate.preview);
    if (!['reference', 'adapt', 'local'].includes(candidate.useMode)) problems.push(`${id}: ${candidate.id} needs a use mode`);
    if (candidate.useMode === 'adapt' && ![candidate.format, candidate.rights].every(hasText)) {
      problems.push(`${id}: ${candidate.id} needs source format and usage terms`);
    }
  }
  if (!candidateIds.has(recommendation) || !candidateIds.has(choice)) {
    problems.push(`${id}: recommendation and choice must name candidates shown for this decision`);
  }
}

export function validateDecisions(plan, { stage, board, root, round, revision, scope, comparisonDigest, comparisonChoice }) {
  if (!stages.includes(stage)) throw new Error('stage must be brief, concept or production');
  if (!isRecord(plan)) throw new Error('decision file must contain an object');
  if (![board, root, revision].every(hasText) || !Number.isSafeInteger(round) || round < 1 ||
    !['site', 'storefront'].includes(scope)) {
    throw new Error('expected board, root, positive round, revision and scope are required');
  }
  const problems = [];
  for (const [field, expected] of Object.entries({ board, root, round, revision, scope })) {
    if (plan[field] !== expected) problems.push(`${field}: does not match the current brief`);
  }
  if (!['interactive', 'autonomous'].includes(plan.mode)) problems.push('mode: use interactive or autonomous');
  if (plan.mode === 'autonomous' && !hasEvidence(plan.delegation, revision)) {
    problems.push('mode: autonomous requires explicit owner delegation');
  }
  const required = new Set([...siteDecisions, ...(scope === 'storefront' ? storeDecisions : [])]);
  const seen = new Set();
  if (!Array.isArray(plan.decisions)) throw new Error('decisions must be an array');
  for (const decision of plan.decisions) {
    if (!isRecord(decision) || !hasText(decision.id)) {
      problems.push('decision id required');
      continue;
    }
    if (seen.has(decision.id)) problems.push(`${decision.id}: duplicate decision`);
    seen.add(decision.id);
    required.delete(decision.id);
    checkDecision(decision, plan, problems);
  }
  for (const missing of required) problems.push(`${missing}: missing decision`);

  const { briefApproval, conceptApproval, ...brief } = plan;
  const decisionsDigest = digest(brief);
  if (stage !== 'brief' && (!hasEvidence(briefApproval, revision) || briefApproval.decisionsDigest !== decisionsDigest)) {
    problems.push('brief approval: current revision and decision digest must match');
  }
  if (stage === 'production' && (!isDigest(comparisonDigest) || !hasEvidence(conceptApproval, revision) ||
    conceptApproval.decisionsDigest !== decisionsDigest || conceptApproval.comparisonDigest !== comparisonDigest ||
    !hasText(comparisonChoice) || conceptApproval.choice !== comparisonChoice)) {
    problems.push('concept approval: current revision, decision digest, comparison digest and choice must match');
  }
  return { ok: problems.length === 0, stage, decisionsDigest, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [stage, path, board, root, round, revision, scope, comparisonDigest, comparisonChoice] = process.argv.slice(2);
    const result = validateDecisions(JSON.parse(readFileSync(path, 'utf8')), {
      stage, board, root, round: Number(round), revision, scope, comparisonDigest, comparisonChoice,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
