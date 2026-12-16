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

const coreCatalogueChannels = {
  '21st.dev': ['template', 'theme', 'component', 'site', 'logo', 'inspiration'],
  'horizonx.so': ['library', 'tools'],
  'behance.net': ['gallery'],
};
const catalogueChannels = { ...coreCatalogueChannels, 'motionsites.ai': ['designs', 'backgrounds'] };
const motionSiteDecisions = new Set(['motion', 'cinematic-hero', '3d-scene', 'video-background']);
const fullCoverage = ['21st.dev/template', '21st.dev/theme', '21st.dev/component',
  'horizonx.so/library', 'horizonx.so/tools', 'behance.net/gallery', 'motionsites.ai'];

function checkResearchScope(plan, problems) {
  if (!['full', 'focused'].includes(plan.researchScope)) {
    problems.push('researchScope: use full or focused');
  }
  const main = plan.decisions.find(decision => decision?.id === plan.mainDecision);
  if (!main || !hasText(main.id)
    || ['not_applicable', 'retained'].includes(main.status)) {
    problems.push('mainDecision: name the active direction or focused design question');
  }
}

function catalogueSearches(decision, plan, problems) {
  const valid = [];
  for (const search of Array.isArray(decision.searches) ? decision.searches : []) {
    if (!isRecord(search) || !Object.hasOwn(catalogueChannels, search.source)) continue;
    if (!catalogueChannels[search.source].includes(search.channel) ||
      ![search.query, search.result, search.ref].every(hasText) ||
      !['matched', 'no_match', 'blocked'].includes(search.outcome) ||
      (search.source === 'behance.net' && !/\bsite:(?:www\.)?behance\.net\/gallery(?:\s|$)/i.test(search.query))) {
      problems.push(`${decision.id}: invalid catalogue evidence for ${search.source}`);
      continue;
    }
    valid.push(search);
  }
  const entries = valid.filter(search => {
    if (search.outcome !== 'blocked' || hasEvidence(search.fallbackApproval, plan.revision)) return true;
    if (!valid.some(other => other.source === search.source && other.channel === search.channel &&
      other.outcome !== 'blocked')) {
      problems.push(`${decision.id}: ${search.source}/${search.channel} needs an approved replacement`);
    }
    return false;
  });
  const requiredChannel = decision.id === 'video-background' ? 'backgrounds' : 'designs';
  if (motionSiteDecisions.has(decision.id) &&
    !entries.some(search => search.source === 'motionsites.ai' && search.channel === requiredChannel)) {
    problems.push(`${decision.id}: missing motionsites.ai/${requiredChannel}`);
  }
  return entries;
}

function checkCoverage(plan, problems, presented = []) {
  const decisions = plan.decisions;
  const searches = decisions.flatMap(decision => {
    if (!isRecord(decision) || ['retained', 'not_applicable'].includes(decision.status)) return [];
    const entries = catalogueSearches(decision, plan, problems);
    if (!entries.length && (decision.id === plan.mainDecision || decision.status !== 'open' || presented.includes(decision.id))) {
      problems.push(`${decision.id}: record a verified catalogue search`);
    }
    return entries;
  });
  const required = plan.researchScope === 'full' ? fullCoverage : Object.keys(coreCatalogueChannels);
  for (const channel of required) {
    if (!searches.some(search => channel.includes('/') ?
      channel === `${search.source}/${search.channel}` : channel === search.source)) {
      problems.push(`research: missing ${channel}`);
    }
  }
  if (plan.researchScope === 'full') {
    const behanceDecisions = decisions.filter(decision => isRecord(decision) &&
      !['retained', 'not_applicable'].includes(decision.status) &&
      ['theme', 'assets', 'typography', 'composition', 'motion', 'controls', 'product', 'site-template'].includes(decision.id));
    const querySet = group => new Set(behanceDecisions.filter(decision => group.includes(decision.id))
      .flatMap(decision => Array.isArray(decision.searches) ? decision.searches : [])
      .filter(search => searches.includes(search) && search.source === 'behance.net').map(search => search.query));
    const style = querySet(['theme', 'assets', 'typography']);
    const interfaceQueries = querySet(['composition', 'motion', 'controls', 'product', 'site-template']);
    if (![...style].some(query => [...interfaceQueries].some(other => query !== other))) {
      problems.push('research: distinct Behance queries required for art direction and interface or motion');
    }
  }
}

function candidateFloor(decision, plan, problems) {
  if (hasText(decision.shortlistReason)) {
    const attempted = Array.isArray(decision.searches) ? decision.searches : [];
    if (new Set(attempted.filter(search => hasText(search?.query) && hasText(search?.result) &&
      hasText(search?.ref)).map(search => JSON.stringify([search.source, search.channel, search.query]))).size < 2) {
      problems.push(`${decision.id}: short shortlist needs two distinct documented search attempts`);
    }
    return 1;
  }
  return decision.id === plan.mainDecision ? 5 : 4;
}

function comparisonEvidence(decision, plan) {
  const { id, question, candidates, recommendation, shortlistReason } = decision;
  const { board, root, round, revision } = plan;
  return digest({ board, root, round, revision, id, question, candidates, recommendation, shortlistReason });
}

function checkComparison(decision, plan, problems) {
  const { id, candidates } = decision;
  const ids = checkCandidates(id, candidates, candidateFloor(decision, plan, problems), problems);
  if (!ids || ids.size !== candidates.length) return;
  if (candidates.length > (id === plan.mainDecision ? 7 : 5)) {
    problems.push(`${id}: split the comparison into focused questions`);
  }
  for (const candidate of candidates) {
    if (!hasText(candidate.label)) problems.push(`${id}: ${candidate.id} needs a label`);
    if (!isWebUrl(candidate.source) && candidate.useMode !== 'local') {
      problems.push(`${id}: ${candidate.id} needs a source URL`);
    }
    if (!isWebUrl(candidate.preview) && !/\.(?:png|jpe?g|webp|gif|mp4|webm)$/i.test(candidate.preview)) {
      problems.push(`${id}: ${candidate.id} needs a preview URL or media path`);
    }
    if (!hasText(candidate.format) || !hasText(candidate.rights)) {
      problems.push(`${id}: ${candidate.id} needs format and availability or usage terms`);
    }
    if (id === 'motion' && ![candidate.action, candidate.result].every(hasText)) {
      problems.push(`${id}: ${candidate.id} needs a verified action and visible result`);
    }
  }
  if (id === 'typography' && (!hasText(candidates[0].sample) ||
    !candidates.every(candidate => hasText(candidate.sample) && candidate.sample.trim() === candidates[0].sample.trim()))) {
    problems.push(`${id}: compare the same sample in each preview`);
  }
  if (!ids.has(decision.recommendation)) problems.push(`${id}: recommendation must name a candidate shown`);
  return ids;
}

function checkDecision(decision, plan, strict, problems) {
  const { id, status, question, candidates, searches, choice, recommendation, reason, response } = decision;
  if (!hasText(question)) problems.push(`${id}: question required`);
  if (status === 'not_applicable') {
    if (!hasText(reason) || !hasEvidence(response, plan.revision)) {
      problems.push(`${id}: exclusion needs an explanation and a current owner decision`);
    }
    return;
  }
  if (strict && status === 'retained') {
    if (plan.researchScope !== 'focused' || !hasEvidence(response, plan.revision) ||
      !hasText(decision.previousChoiceRef) || !hasText(choice)) {
      problems.push(`${id}: retained decisions need the unchanged choice and both owner references in a focused brief`);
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
  if (strict) {
    if (!hasEvidence(decision.delivery, plan.revision) ||
      decision.delivery.comparisonDigest !== comparisonEvidence(decision, plan) ||
      decision.delivery.ref === response?.ref) {
      problems.push(`${id}: record delivery of this comparison in the original chat before the owner response`);
    }
    if (hasText(decision.shortlistReason) && status !== 'fallback') {
      problems.push(`${id}: a short shortlist requires explicit fallback acceptance`);
    }
  }
  const candidateIds = strict ? checkComparison(decision, plan, problems) :
    checkCandidates(id, candidates, status === 'fallback' ? 1 : 2, problems);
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
  const strict = stage !== 'production' || Object.hasOwn(plan, 'researchScope');
  if (strict) checkResearchScope(plan, problems);
  const seen = new Set();
  for (const decision of plan.decisions) {
    if (!isRecord(decision) || !hasText(decision.id)) {
      problems.push('decision id required');
      continue;
    }
    if (seen.has(decision.id)) problems.push(`${decision.id}: duplicate decision`);
    seen.add(decision.id);
    required.delete(decision.id);
    checkDecision(decision, plan, strict, problems);
  }
  if (strict) checkCoverage(plan, problems);
  for (const missing of required) problems.push(`${missing}: missing decision`);
  if (strict && plan.mode === 'interactive') checkRepeatedComparisons(plan.decisions, problems);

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
  return `${candidateLabel(candidate)}. ${action}${candidate.observation} В проекте — ${candidate.use}. Формат — ${candidate.format}. Доступ — ${candidate.rights}.`;
}

function renderQuestion({ id, question, candidates, recommendation, shortlistReason }, directory) {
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
  if (hasText(shortlistReason)) message.push(`Почему подборка короче. ${shortlistReason}`);
  message.push(`Рекомендация — ${candidateLabel(candidates.find(candidate => candidate.id === recommendation))}.`);
  return message.join('\n\n');
}

function panelQuestion({ id, question, candidates, recommendation, shortlistReason }, { round, revision }) {
  // Desktop renders the question as plain text and choices as button labels.
  const lines = [question, `Круг ${round}, редакция ${revision}.`];
  if (id === 'typography') lines.push(`Текст для сравнения «${candidates[0].sample.trim()}».`);
  for (const candidate of candidates) {
    const preview = `Предпросмотр ${candidate.preview}`;
    const source = isWebUrl(candidate.source) && candidate.source !== candidate.preview
      ? `\nИсточник ${candidate.source}` : '';
    lines.push(`${describeCandidate(id, candidate)}\n${preview}${source}`);
  }
  if (hasText(shortlistReason)) lines.push(`Почему подборка короче. ${shortlistReason}`);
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
  const coversMain = decisionIds.includes(plan.mainDecision);
  for (const id of decisionIds) {
    const matches = plan.decisions.filter(decision => decision?.id === id);
    if (matches.length !== 1 || matches[0].status !== 'open') {
      problems.push(`${id}: expected one open decision`);
      continue;
    }
    const decision = matches[0];
    decisions.push(decision);
    if (!hasText(decision.question)) problems.push(`${id}: question required`);
    if (!coversMain && catalogueSearches(decision, plan, problems).length === 0) {
      problems.push(`${id}: record a verified catalogue search before presenting the options`);
    }
    checkComparison(decision, plan, problems);
  }
  checkResearchScope(plan, problems);
  if (coversMain) checkCoverage(plan, problems, decisionIds);
  if (problems.length) return { ok: false, stage: 'interview', problems };
  const fitsPanel = decisions.every(decision => decision.candidates.length <= 3 &&
    decision.candidates.every(candidate => isWebUrl(candidate.preview)));
  const questions = fitsPanel ? decisions.map(decision => panelQuestion(decision, context)) : [];
  const blocks = decisions.map(decision => renderQuestion(decision, directory));
  blocks.push('Ответь в чате названием варианта по каждому вопросу или напиши, что нужно подобрать заново.');
  const comparisons = Object.fromEntries(decisions.map(decision => [decision.id, comparisonEvidence(decision, plan)]));
  return { ok: true, stage: 'interview', comparisons, message: blocks.join('\n\n'), questions, problems };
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
