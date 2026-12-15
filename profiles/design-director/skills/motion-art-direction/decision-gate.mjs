import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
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

function checkCandidates(id, candidates, floor, problems) {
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
  return candidateIds;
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
  const candidateIds = checkCandidates(id, candidates, status === 'fallback' ? 1 : 2, problems);
  if (!candidateIds) return;
  if (!candidateIds.has(recommendation) || !candidateIds.has(choice)) {
    problems.push(`${id}: recommendation and choice must name candidates shown for this decision`);
  }
}

function checkRepeatedComparisons(decisions, problems) {
  const comparisons = new Map();
  for (const decision of decisions) {
    if (decision?.status !== 'accepted' || !hasText(decision.response?.ref) ||
      !Array.isArray(decision.candidates) || decision.candidates.length < 2) continue;
    if (!decision.candidates.every(candidate => hasText(candidate?.preview) && hasText(candidate?.use))) continue;
    const examples = decision.candidates
      .map(({ preview, use }) => JSON.stringify([preview.trim(), use.trim()]))
      .sort();
    const key = JSON.stringify([decision.response.ref.trim(), examples]);
    const ids = comparisons.get(key) ?? new Set();
    ids.add(decision.id);
    comparisons.set(key, ids);
  }
  for (const ids of comparisons.values()) {
    if (ids.size > 1) {
      problems.push(`Reused comparison and answer for ${[...ids].join(', ')}. Record the question answered and compare the other decisions separately.`);
    }
  }
}

function checkContext(plan, { board, root, round, revision, scope }) {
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
  if (!Array.isArray(plan.decisions)) throw new Error('decisions must be an array');
  return problems;
}

export function validateDecisions(plan, { stage, board, root, round, revision, scope, comparisonDigest, comparisonChoice }) {
  if (!stages.includes(stage)) throw new Error('stage must be brief, concept or production');
  const problems = checkContext(plan, { board, root, round, revision, scope });
  const required = new Set([...siteDecisions, ...(scope === 'storefront' ? storeDecisions : [])]);
  const seen = new Set();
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
  if (stage === 'brief' && plan.mode === 'interactive') checkRepeatedComparisons(plan.decisions, problems);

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

const candidateLabel = candidate => `${candidate.id} — ${candidate.label}`;
const isWebUrl = value => /^https?:\/\/[^\s<>]+$/i.test(value) && URL.canParse(value);

function describeCandidate(id, candidate) {
  const action = id === 'motion' ? `${candidate.action} → ${candidate.result}. ` : '';
  return `${candidateLabel(candidate)}. ${action}${candidate.observation} В проекте — ${candidate.use}.`;
}

function renderQuestion({ id, question, candidates, recommendation }, directory) {
  const message = [`**${question}**`];
  if (id === 'typography') message.push(`Текст для сравнения «${candidates[0].sample.trim()}».`);
  for (const candidate of candidates) {
    const source = isWebUrl(candidate.source) ? `[Источник](<${candidate.source}>)` : candidate.source;
    const line = describeCandidate(id, candidate);
    if (isWebUrl(candidate.preview)) {
      message.push(`- ${line} [Предпросмотр](<${candidate.preview}>) · ${source}`);
    } else {
      message.push(`- ${line} ${source}\n\nMEDIA:${resolve(directory, candidate.preview)}`);
    }
  }
  message.push(`Рекомендация — ${candidateLabel(candidates.find(candidate => candidate.id === recommendation))}.`);
  return message.join('\n\n');
}

function panelQuestion({ id, question, candidates, recommendation }, { round, revision }) {
  // Desktop renders the question as plain text and choices as button labels.
  const lines = [question, `Круг ${round}, редакция ${revision}.`];
  if (id === 'typography') lines.push(`Текст для сравнения «${candidates[0].sample.trim()}».`);
  for (const candidate of candidates) {
    const preview = `Предпросмотр ${candidate.preview}`;
    const source = isWebUrl(candidate.source) && candidate.source !== candidate.preview
      ? `\nИсточник ${candidate.source}` : '';
    lines.push(`${describeCandidate(id, candidate)}\n${preview}${source}`);
  }
  const recommended = candidates.find(candidate => candidate.id === recommendation);
  return {
    question: lines.join('\n\n'),
    choices: [recommended, ...candidates.filter(candidate => candidate !== recommended)].map(candidateLabel),
  };
}

export function prepareInterview(plan, context, decisionIds, directory) {
  const problems = checkContext(plan, context);
  if (decisionIds.length < 1 || decisionIds.length > 3 || new Set(decisionIds).size !== decisionIds.length) {
    throw new Error('interview needs one to three distinct decision IDs');
  }
  const decisions = [];
  for (const id of decisionIds) {
    const matches = plan.decisions.filter(decision => decision?.id === id);
    if (matches.length !== 1 || matches[0].status !== 'open') {
      problems.push(`${id}: expected one open decision`);
      continue;
    }
    const decision = matches[0];
    decisions.push(decision);
    const { question, candidates, recommendation } = decision;
    if (!hasText(question)) problems.push(`${id}: question required`);
    const ids = checkCandidates(id, candidates, 2, problems);
    if (!ids || ids.size !== candidates.length) continue;
    if (!ids.has(recommendation)) problems.push(`${id}: recommendation must name a candidate shown`);
    if (candidates.length > 3) problems.push(`${id}: show at most 3 candidates in a round`);
    for (const candidate of candidates) {
      if (!hasText(candidate.label)) problems.push(`${id}: ${candidate.id} needs a label`);
      if (!isWebUrl(candidate.preview) && !/\.(?:png|jpe?g|webp|gif|mp4|webm)$/i.test(candidate.preview)) {
        problems.push(`${id}: ${candidate.id} needs a preview URL or media path`);
      }
      if (id === 'motion' && ![candidate.action, candidate.result].every(hasText)) {
        problems.push(`${id}: ${candidate.id} needs a verified action and visible result`);
      }
    }
    if (id === 'typography' && (!hasText(candidates[0].sample) ||
      !candidates.every(candidate => hasText(candidate.sample) && candidate.sample.trim() === candidates[0].sample.trim()))) {
      problems.push(`${id}: compare the same sample in each preview`);
    }
  }
  if (problems.length) return { ok: false, stage: 'interview', problems };
  const fitsPanel = decisions.every(decision => decision.candidates.every(candidate => isWebUrl(candidate.preview)));
  const questions = fitsPanel ? decisions.map(decision => panelQuestion(decision, context)) : [];
  const blocks = decisions.map(decision => renderQuestion(decision, directory));
  blocks.push('Ответь в чате названием варианта по каждому вопросу или напиши, что нужно подобрать заново.');
  return { ok: true, stage: 'interview', message: blocks.join('\n\n'), questions, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [stage, path, board, root, round, revision, scope, ...args] = process.argv.slice(2);
    const plan = JSON.parse(readFileSync(path, 'utf8'));
    const context = { board, root, round: Number(round), revision, scope };
    const [comparisonDigest, comparisonChoice] = args;
    const result = stage === 'interview' ? prepareInterview(plan, context, args, dirname(resolve(path))) :
      validateDecisions(plan, { ...context, stage, comparisonDigest, comparisonChoice });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
