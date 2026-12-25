import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDesktopChoice } from './desktop-choice.mjs';

const siteDecisions = ['theme', 'typography', 'composition', 'icons', 'controls', 'navigation', 'motion', 'assets'];
const storeDecisions = ['catalog', 'product', 'cart'];
const stages = ['brief', 'concept', 'preview', 'desktop-choice', 'production'];
const sourceKinds = new Set(['prompt', 'code', 'figma', 'asset']);
const codeExtensions = new Set(['.html', '.htm', '.css', '.scss', '.js', '.jsx', '.mjs', '.ts', '.tsx', '.vue', '.svelte']);
const compositionCriteria = ['composition', 'typography', 'visual', 'mobile', 'references'];
const conceptVariants = ['a', 'b'];
const conceptViewports = ['desktop', 'mobile'];
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');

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

function needsLocalPreview(candidate, requireMotionSites = true) {
  const catalogues = requireMotionSites ? catalogueChannels : coreCatalogueChannels;
  return [candidate?.source, candidate?.preview].some(value => {
    if (!isWebUrl(value)) return false;
    const host = new URL(value).hostname;
    return Object.keys(catalogues).some(domain => host === domain || host.endsWith(`.${domain}`));
  });
}

function isMedia(buffer) {
  return buffer.subarray(0, 8).equals(pngSignature) ||
    buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ||
    (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') ||
    /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6)) ||
    buffer.toString('ascii', 4, 8) === 'ftyp' ||
    buffer.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'));
}

function checkFigmaReadback(file, bytes) {
  if (!isWebUrl(file.designUrl)) return false;
  const url = new URL(file.designUrl);
  const [, type, key] = url.pathname.split('/');
  const nodeId = url.searchParams.get('node-id')?.replaceAll('-', ':');
  if (url.protocol !== 'https:' || !['figma.com', 'www.figma.com'].includes(url.hostname) ||
      !['design', 'file'].includes(type) || !key || !nodeId) return false;
  const readback = JSON.parse(bytes.toString('utf8'));
  return readback?.fileKey === key && readback.nodeId === nodeId && hasText(readback.ref) &&
    Array.isArray(readback.layers) && readback.layers.length > 0 && readback.layers.every(hasText);
}

function matchesReferenceKind(kind, file, head, size) {
  if (kind === 'preview') return isMedia(head);
  if (kind === 'png') return head.subarray(0, 8).equals(pngSignature) && head.toString('ascii', 12, 16) === 'IHDR';
  if (!kind || kind === 'asset') return true;
  if (isMedia(head)) return false;
  const extension = extname(file.path).toLowerCase();
  const zip = head.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'));
  const plainText = !zip && !head.includes(0) && hasText(head.toString('utf8'));
  if (kind === 'prompt') {
    return ['.txt', '.md'].includes(extension) && plainText && !/^\s*<(?:!doctype\s+html|html\b)/i.test(head.toString('utf8'));
  }
  if (kind === 'code') {
    return extension === '.zip' ? zip : codeExtensions.has(extension) && plainText;
  }
  if (kind === 'figma') {
    if (extension === '.fig' && !file.designUrl) return zip || head.toString('ascii', 0, 8) === 'fig-kiwi';
    return extension === '.json' && head.length === size && checkFigmaReadback(file, head);
  }
  return false;
}

function verifyReferenceFile(file, directory, kind) {
  if (!directory || !hasText(file?.path) || /[\r\n]/.test(file.path) || !isDigest(file.sha256)) return false;
  let descriptor;
  try {
    const root = realpathSync(directory);
    const path = realpathSync(resolve(root, file.path));
    const location = relative(root, path);
    if (!location || isAbsolute(location) || location === '..' || location.startsWith(`..${sep}`)) return false;
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || !stat.size) return false;
    if (kind === 'qa') {
      const bytes = readFileSync(descriptor);
      if (bytes.length !== stat.size || createHash('sha256').update(bytes).digest('hex') !== file.sha256) return false;
      const report = JSON.parse(bytes);
      return isRecord(report) ? report : false;
    }
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let length = readSync(descriptor, buffer, 0, buffer.length, null);
    if (!matchesReferenceKind(kind, file, buffer.subarray(0, length), stat.size)) return false;
    let bytes = 0;
    while (length > 0) {
      hash.update(buffer.subarray(0, length));
      bytes += length;
      length = readSync(descriptor, buffer, 0, buffer.length, null);
    }
    return bytes === stat.size && hash.digest('hex') === file.sha256;
  } catch {
    return false;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

function checkSavedPreviews(decision, directory, problems, requireMotionSites = true) {
  for (const candidate of Array.isArray(decision.candidates) ? decision.candidates : []) {
    if ((needsLocalPreview(candidate, requireMotionSites) || candidate?.capture) &&
        !verifyReferenceFile(candidate?.capture, directory, 'preview')) {
      problems.push(`${decision.id}: ${candidate?.id} needs a saved preview media file and matching SHA-256 inside the brief directory`);
    }
  }
}

function selectedSource(decision) {
  if (decision.status === 'specified') return decision.useMode === 'adapt' ? decision.choice : undefined;
  if (!['accepted', 'delegated', 'fallback'].includes(decision.status) || !Array.isArray(decision.candidates)) return;
  const choice = decision.candidates.find(candidate => candidate?.id === decision.choice);
  return choice?.useMode === 'adapt' ? choice.source : undefined;
}

function checkReferenceFiles(plan, stage, directory, problems) {
  const requireMotionSites = stage === 'brief';
  let requiresArtifacts = false;
  for (const decision of plan.decisions.filter(isRecord)) {
    if (!['retained', 'not_applicable'].includes(decision.status)) {
      checkSavedPreviews(decision, directory, problems, requireMotionSites);
      if (Array.isArray(decision.candidates) &&
          decision.candidates.some(candidate => needsLocalPreview(candidate, requireMotionSites))) {
        requiresArtifacts = true;
      }
    }
    const source = selectedSource(decision);
    if (!hasText(source)) continue;
    requiresArtifacts = true;
    const kind = decision.artifactKind;
    const chosen = Array.isArray(decision.candidates)
      ? decision.candidates.find(candidate => candidate?.id === decision.choice)
      : undefined;
    if (chosen?.readySite && kind !== 'code') {
      problems.push(`${decision.id}: a chosen ready-made site requires the original code`);
      continue;
    }
    if ((stage === 'brief' || kind !== undefined) && !sourceKinds.has(kind)) {
      problems.push(`${decision.id}: choose the source format (prompt, code, figma or asset) before adaptation`);
      continue;
    }
    if (stage === 'brief') continue;
    checkAcquiredSource(plan, decision.id, source, kind, directory, problems);
  }
  if (requiresArtifacts && plan.referenceArtifacts !== true) {
    problems.push('referenceArtifacts: set true to bind catalogue previews and acquired sources to this brief');
  }
}

function checkAcquiredSource(plan, id, source, kind, directory, problems) {
  const file = Object.hasOwn(plan.referenceFiles ?? {}, id) ? plan.referenceFiles[id] : undefined;
  if (file?.source !== source || !hasText(file.rights) || !hasEvidence(file.approval, plan.revision)) {
    problems.push(`${id}: record the acquired source, its usage terms and current approval before adaptation`);
  } else if (kind && file.kind !== kind) {
    problems.push(`${id}: the acquired source must match the chosen format (${kind})`);
  } else if (!verifyReferenceFile(file, directory, kind)) {
    problems.push(`${id}: source file or SHA-256 could not be verified for the chosen format inside the brief directory`);
  }
}

function needsCompositionEvidence(plan) {
  return Object.hasOwn(plan, 'compositionPlan') || plan.decisions.some(decision =>
    (decision?.id === 'composition' && (decision.status === 'specified' || decision.impact === 'first-screen')) ||
    (decision?.id === 'assets' && decision.status === 'specified' &&
      (decision.impact !== 'secondary' || hasText(selectedSource(decision)))));
}

function checkCompositionPlan(plan, stage, directory, problems) {
  const composition = plan.compositionPlan;
  if (!isRecord(composition) || !['assemble', 'original'].includes(composition.mode) ||
      !hasText(composition.direction) || !Array.isArray(composition.parts) || composition.parts.length === 0) {
    problems.push('compositionPlan: record how the new composition will be built');
    return;
  }
  const reuse = plan.researchScope === 'reuse';
  if (reuse) {
    if (!hasText(composition.preserve)) {
      problems.push('compositionPlan: record what stays from the approved original');
    }
    const source = { path: plan.baseline?.sourceFile, sha256: plan.baseline?.sourceSha256 };
    if (!hasText(source.path) || !isDigest(source.sha256) ||
        (stage !== 'brief' && !verifyReferenceFile(source, directory, 'code'))) {
      problems.push('baseline: verify the original component source and SHA-256 inside the brief directory');
    }
  }
  const ids = new Set();
  for (const part of composition.parts) {
    if (!isRecord(part) || !hasText(part.id) || ids.has(part.id) || !hasText(part.use) ||
        !['adapt', 'reference', 'original'].includes(part.useMode)) {
      problems.push('compositionPlan: describe the use and give each part a distinct ID');
      continue;
    }
    ids.add(part.id);
    if (reuse && part.useMode !== 'reference' && !hasText(part.target)) {
      problems.push(`${part.id}: name the exact slot or component that changes`);
    }
    if (part.useMode === 'original') {
      if (!hasText(part.reason)) problems.push(`${part.id}: explain why existing components or assets did not fit`);
      continue;
    }
    if (!hasText(part.source) || (part.useMode === 'adapt' && !sourceKinds.has(part.kind))) {
      problems.push(`${part.id}: record the source and the reusable format for an adapted part`);
      continue;
    }
    if (part.useMode === 'adapt' && stage !== 'brief') {
      checkAcquiredSource(plan, part.id, part.source, part.kind, directory, problems);
    }
  }
  const adaptsPart = composition.parts.some(part => part?.useMode === 'adapt');
  const createsPart = composition.parts.some(part => part?.useMode === 'original');
  if (composition.mode === 'assemble' && !adaptsPart) {
    problems.push('compositionPlan: assemble requires an adapted part');
  }
  if (composition.mode === 'original' && (adaptsPart || !createsPart)) {
    problems.push('compositionPlan: original requires a new part and can use references');
  }
}

function checkFirstScreenPlan(composition, problems) {
  const { firstScreen, parts } = composition;
  if (!isRecord(firstScreen) || !Object.keys(firstScreen).length) {
    problems.push('compositionPlan.firstScreen: map every critical block to a part in A and B');
    return;
  }
  const partsById = new Map((Array.isArray(parts) ? parts : []).filter(isRecord).map(part => [part.id, part]));
  for (const [block, options] of Object.entries(firstScreen)) {
    if (!/^[a-z][a-z0-9-]*$/.test(block) || !isRecord(options) ||
        Object.keys(options).length !== conceptVariants.length) {
      problems.push(`compositionPlan.firstScreen: ${block} needs a block ID and two variant parts`);
      continue;
    }
    for (const variant of conceptVariants) {
      const part = partsById.get(options[variant]);
      const label = `firstScreen ${block}/${variant}`;
      if (!hasText(part?.target)) {
        problems.push(`${label}: name the implementation part and exact insertion point`);
        continue;
      }
      if (part.useMode === 'adapt' && ['code', 'figma', 'asset'].includes(part.kind)) {
        if (!hasText(part.component) || !hasText(part.preserve)) {
          problems.push(`${label}: name the source component and the trait to preserve`);
        }
      } else if (part.useMode === 'original') {
        if (!Array.isArray(part.checked) || !part.checked.length ||
            !part.checked.every(item => hasText(item?.source) && hasText(item.reason))) {
          problems.push(`${label}: cite checked sources and why each did not fit`);
        }
      } else {
        problems.push(`${label}: choose a concrete source or justify original implementation`);
      }
    }
  }
}

function checkFirstScreenPreview(preview, firstScreen, context, problems) {
  const { comparisonDigest, comparisonChoice, decisionsDigest, directory, ownerReview, desktopReview, stage } = context;
  const review = preview?.review;
  if (!isDigest(comparisonDigest) || preview?.build_sha256 !== comparisonDigest) {
    problems.push('compositionPreview: bind the A/B proof to the current build');
    return;
  }
  if (ownerReview && preview.decisionsDigest !== decisionsDigest) {
    problems.push('compositionPreview: bind the A/B proof to the current brief');
  }
  const needsCritic = !ownerReview || review !== undefined;
  if (needsCritic && (review?.build_sha256 !== comparisonDigest || review?.decisionsDigest !== decisionsDigest ||
      !hasText(preview.probeTask) || !hasText(review.task) || review.task === preview.probeTask)) {
    problems.push('compositionPreview: bind the A/B proof and independent review to the current brief and build');
    return;
  }
  const qa = verifyReferenceFile(preview.qa, directory, 'qa');
  if (qa?.stage !== 'concept-preview' || qa.qa_status !== 'PASS' || qa.build_sha256 !== comparisonDigest ||
      qa.review_snapshot?.build_sha256 !== comparisonDigest || !Array.isArray(qa.checks) ||
      !Array.isArray(qa.review_snapshot.files)) {
    problems.push('compositionPreview: verify the same-build A/B QA report and snapshot');
    return;
  }
  const files = new Set(qa.review_snapshot.files.map(file => file?.path).filter(hasText));
  const media = qa.review_snapshot.media?.screenshots;
  const frameHashes = new Set();
  for (const variant of conceptVariants) {
    const verdict = review?.variants?.[variant];
    if (needsCritic && !['ACCEPT', 'REQUEST_CHANGES'].includes(verdict?.verdict)) {
      problems.push(`compositionPreview: require an independent verdict for ${variant}`);
      continue;
    }
    for (const viewport of conceptViewports) {
      const key = `concept-${variant}-${viewport}`;
      const frame = preview.frames?.[variant]?.[viewport];
      const check = qa.checks.find(item => item?.viewport === viewport && item.status === 'PASS');
      if (!verifyReferenceFile(frame, directory, 'png') || frameHashes.has(frame?.sha256) ||
          frame.sha256 !== media?.[key]?.sha256 || (needsCritic && frame.sha256 !== verdict.frames?.[viewport]) ||
          check?.concepts?.[variant]?.frame !== key) {
        problems.push(`compositionPreview: verify distinct QA frame${needsCritic ? ' and critic hash' : ''} for ${key}`);
      }
      if (desktopReview && (!hasText(frame?.path) || basename(dirname(frame.path)) !== frame.sha256)) {
        problems.push(`compositionPreview: place ${key} inside a directory named by its SHA-256`);
      }
      frameHashes.add(frame?.sha256);
    }
    if (needsCritic) {
      for (const criterion of compositionCriteria) {
        if (!hasText(verdict.observations?.[criterion])) problems.push(`compositionPreview: ${variant} review ${criterion}`);
      }
    }
    for (const [block, options] of Object.entries(firstScreen)) {
      const evidence = needsCritic ? verdict.blocks?.[block] : preview.blocks?.[variant]?.[block];
      if (!isRecord(evidence) || evidence.part !== options?.[variant] ||
          !files.has(evidence.file) || (needsCritic && !hasText(evidence.observation))) {
        problems.push(`compositionPreview: ${variant}/${block} needs the planned part and frozen implementation file${needsCritic ? ' and visual finding' : ''}`);
      }
    }
  }
  if (needsCritic && (comparisonChoice !== undefined || stage === 'production' || !ownerReview) &&
      (!conceptVariants.includes(comparisonChoice) || review.variants?.[comparisonChoice]?.verdict !== 'ACCEPT')) {
    problems.push('compositionPreview: the chosen A/B variant must have an ACCEPT verdict');
  } else if (needsCritic && !conceptVariants.some(variant => review.variants?.[variant]?.verdict === 'ACCEPT')) {
    problems.push('compositionPreview: at least one A/B variant must have an ACCEPT verdict');
  } else if (ownerReview && (comparisonChoice !== undefined || ['production', 'desktop-choice'].includes(stage)) &&
      !conceptVariants.includes(comparisonChoice)) {
    problems.push('compositionPreview: choose a shown A/B variant');
  }
}

function firstScreenPresentation(frames, directory, review) {
  const entries = conceptVariants.flatMap(variant => conceptViewports.map(viewport => {
    const { path, sha256 } = frames[variant][viewport];
    return { variant, viewport, path, sha256 };
  }));
  const framesDigest = digest(entries.map(({ variant, viewport, sha256 }) => ({ variant, viewport, sha256 })));
  const paths = entries.map(({ path }) => resolve(directory, path));
  const choices = conceptVariants.filter(variant => !review || review.variants?.[variant]?.verdict === 'ACCEPT')
    .map(variant => variant.toUpperCase()).join(', ');
  const message = entries.map(({ variant, viewport }, index) =>
    `**${variant.toUpperCase()} · ${viewport === 'desktop' ? 'компьютер' : 'телефон'}**\n\nMEDIA:${paths[index]}`
  ).concat(`${choices} или доработать? Ответь отдельным сообщением в этом чате.`).join('\n\n');
  return { framesDigest, message, paths };
}

const desktopRef = ({ profile, sessionId }, uid) => `desktop:${profile}:${sessionId}:${uid}`;

function checkCompositionPreview(preview, context, problems) {
  const { comparisonDigest, comparisonChoice, decisionsDigest, directory, reviewState, preserve, styleRoles } = context;
  if (!isDigest(comparisonDigest) || preview?.build_sha256 !== comparisonDigest) {
    problems.push('compositionPreview: record the static preview for the current build');
    return;
  }
  const { desktop, mobile, probeTask, review } = preview;
  if (desktop?.sha256 === mobile?.sha256 || !verifyReferenceFile(desktop, directory, 'png') ||
      !verifyReferenceFile(mobile, directory, 'png')) {
    problems.push('compositionPreview: verify separate desktop and mobile PNG files with their SHA-256');
  }
  if (reviewState) {
    const journeyStep = (frame, viewport) => {
      if (!hasText(frame?.path)) return;
      const key = /^journey-(.+)-(desktop|mobile)-(?:no-preference|reduce)-([1-9]\d*)\.png$/.exec(basename(frame.path));
      if (key?.[1] === reviewState && key[2] === viewport) return key[3];
    };
    const desktopStep = journeyStep(desktop, 'desktop');
    if (!desktopStep || desktopStep !== journeyStep(mobile, 'mobile')) {
      problems.push(`compositionPreview: publish desktop and mobile frames for ${reviewState} after the same action`);
    }
  }
  if (!hasText(probeTask) || !hasText(review?.task) || probeTask === review.task) {
    problems.push('compositionPreview: name separate probe and critic cards');
  }
  if (Array.isArray(styleRoles) && styleRoles.length) {
    checkStyleEvidence(preview, context, problems);
  }
  if (!hasText(comparisonChoice) || !hasText(review?.task) || review.verdict !== 'ACCEPT' ||
      review.variant !== comparisonChoice || review.build_sha256 !== comparisonDigest || review.decisionsDigest !== decisionsDigest ||
      review.frames?.desktop !== desktop?.sha256 || review.frames?.mobile !== mobile?.sha256) {
    problems.push('compositionPreview: require an accepted review for this variant, build and both frames');
    return;
  }
  for (const criterion of compositionCriteria) {
    if (!hasText(review.observations?.[criterion])) problems.push(`compositionPreview: review ${criterion}`);
  }
  if (preserve && !hasText(review.observations?.preservation)) {
    problems.push('compositionPreview: review preservation of the approved original');
  }
}

function checkStyleEvidence(preview, { directory, comparisonDigest, reviewState, styleRoles }, problems) {
  const report = verifyReferenceFile(preview.qa, directory, 'qa');
  if (report?.qa_status !== 'PASS' || report.build_sha256 !== comparisonDigest || !Array.isArray(report.checks)) {
    problems.push('compositionPreview: verify the style parity QA report for the current build');
    return;
  }
  for (const viewport of ['desktop', 'mobile']) {
    const check = report.checks.find(item => item?.viewport === viewport && item.status === 'PASS');
    const frame = hasText(preview[viewport]?.path) ? basename(preview[viewport].path, '.png') : '';
    const journey = Array.isArray(check?.journeys) && check.journeys.find(item => item?.id === reviewState &&
      Array.isArray(item.steps) && item.steps.some(step => step?.frame === frame));
    const covered = journey ? journey.steps.flatMap(step => Array.isArray(step?.styleMatches) ? step.styleMatches : []) : [];
    const missing = styleRoles.filter(role => !covered.includes(role));
    if (missing.length) problems.push(`compositionPreview: style parity is missing on ${viewport} for ${missing.join(', ')}`);
  }
}

function checkVisualIntent(plan, problems, checkSubject, newComposition = false) {
  const intent = plan.visualIntent;
  if (!isRecord(intent) || !['visual', 'interaction', 'balanced'].includes(intent.priority) ||
      ![intent.notice, intent.action, intent.outcome].every(hasText)) {
    problems.push('visualIntent: record priority, first impression, essential action and demo outcome');
    return;
  }
  if (checkSubject && (intent.priority === 'visual' || newComposition)) {
    const subject = intent.subject;
    const confirmed = plan.mode === 'autonomous' ?
      hasText(subject?.assessmentRef) : hasEvidence(subject?.response, plan.revision);
    if (!isRecord(subject) || ![subject.description, subject.desktop, subject.mobile].every(hasText) ||
        subject.desktop === subject.mobile || !confirmed) {
      problems.push('visualIntent: show the subject on desktop and mobile and record the owner response');
    }
  }
  if (!Array.isArray(intent.references) || !intent.references.every(reference =>
    isRecord(reference) && [reference.source, reference.evidence].every(hasText) &&
    Array.isArray(reference.checks) && reference.checks.length > 0 &&
    reference.checks.every(check => isRecord(check) && [check.state, check.expected].every(hasText)))) {
    problems.push('visualIntent: each reference needs preview evidence and observable state checks');
  }
}

function checkImageSeries(series, problems) {
  const states = series?.states;
  if (!Array.isArray(states) || states.length < 2 ||
      !states.every(state => isRecord(state) && [state.id, state.change].every(hasText)) ||
      new Set(states.map(state => state.id.trim())).size !== states.length) {
    problems.push('imageSeries: name distinct states and the visible change in each');
  }
  const fixed = series?.fixed;
  if (![fixed?.camera, fixed?.lighting, fixed?.framing].every(hasText)) {
    problems.push('imageSeries: record the fixed camera, lighting and framing');
  }
  const route = series?.route;
  if (!['existing', 'generate', 'local', 'search'].includes(route?.kind) || !hasText(route.ref) ||
      (route.kind === 'generate' && Object.hasOwn(route, 'provider') && !hasText(route.provider)) ||
      (route.kind === 'search' && !hasText(route.onMiss))) {
    problems.push('imageSeries: record a source or production route for the complete series');
  }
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
  if (plan.researchScope === 'reuse') {
    const composition = plan.decisions.find(decision => decision?.id === 'composition');
    if (!hasText(plan.baseline?.ref) || !isDigest(plan.baseline?.comparisonDigest) ||
        composition?.status !== 'retained' || composition.previousChoiceRef !== plan.baseline.ref) {
      problems.push('research: reuse needs the approved composition and comparison digest from the baseline');
    }
    if (plan.decisions.some(decision => !['retained', 'specified', 'not_applicable'].includes(decision?.status))) {
      problems.push('research: reuse cannot contain an open visual comparison');
    }
  } else if (!['full', 'focused'].includes(plan.researchScope)) {
    problems.push('researchScope: use full, focused or reuse');
  }
  const main = plan.decisions.find(decision => decision?.id === plan.mainDecision);
  if (!main || !hasText(main.id)
    || main.status === 'not_applicable' || (main.status === 'retained' && plan.researchScope !== 'reuse')) {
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

function checkCoverage(plan, problems, presented = [], requireMotionSites = true) {
  if (plan.researchScope === 'reuse') return;
  const decisions = plan.decisions;
  const searches = decisions.flatMap(decision => {
    if (!isRecord(decision) || ['specified', 'retained', 'not_applicable'].includes(decision.status)) return [];
    const awaitingSeparateInterview = presented.length > 0 && decision.status === 'open' && !presented.includes(decision.id);
    const entries = catalogueSearches(decision, plan, awaitingSeparateInterview ? [] : problems);
    if (!entries.length && (decision.id === plan.mainDecision || decision.status !== 'open' || presented.includes(decision.id))) {
      problems.push(`${decision.id}: record a verified catalogue search`);
    }
    return entries;
  });
  const focusedSources = requireMotionSites ? catalogueChannels : coreCatalogueChannels;
  const required = plan.researchScope === 'full' ? fullCoverage : Object.keys(focusedSources);
  for (const channel of required) {
    if (!searches.some(search => channel.includes('/') ?
      channel === `${search.source}/${search.channel}` : channel === search.source)) {
      problems.push(`research: missing ${channel}`);
    }
  }
  if (plan.researchScope === 'full') {
    const behanceDecisions = decisions.filter(decision => isRecord(decision) &&
      !['specified', 'retained', 'not_applicable'].includes(decision.status) &&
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

function candidateFloor(decision, problems) {
  if (hasText(decision.shortlistReason)) {
    const attempted = Array.isArray(decision.searches) ? decision.searches : [];
    if (new Set(attempted.filter(search => hasText(search?.query) && hasText(search?.result) &&
      hasText(search?.ref)).map(search => JSON.stringify([search.source, search.channel, search.query]))).size < 2) {
      problems.push(`${decision.id}: short shortlist needs two distinct documented search attempts`);
    }
    return 1;
  }
  return 6;
}

function comparisonEvidence(decision, plan) {
  const { id, question, candidates, recommendation, shortlistReason } = decision;
  const { board, root, round, revision } = plan;
  return digest({ board, root, round, revision, id, question, candidates, recommendation, shortlistReason });
}

function checkComparison(decision, plan, problems) {
  const { id, candidates } = decision;
  const ids = checkCandidates(id, candidates, candidateFloor(decision, problems), problems);
  if (!ids || ids.size !== candidates.length) return;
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
    if (Object.hasOwn(candidate, 'readySite') && (candidate.useMode !== 'adapt' ||
      ![candidate.readySite?.fit, candidate.readySite?.changes].every(hasText))) {
      problems.push(`${id}: ${candidate.id} must offer a ready-made site as an adaptable source with its fit and changes`);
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
    if (!['focused', 'reuse'].includes(plan.researchScope) || !hasEvidence(response, plan.revision) ||
      !hasText(decision.previousChoiceRef) || !hasText(choice)) {
      problems.push(`${id}: retained decisions need the unchanged choice and both owner references in a focused brief`);
    }
    return;
  }
  if (status === 'specified') {
    if (![choice, decision.observation].every(hasText) || !hasEvidence(response, plan.revision)) {
      problems.push(`${id}: owner-specified choices need the exact choice, observed use and current owner reference`);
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

export function validateDecisions(plan, {
  stage, board, root, round, revision, scope, comparisonDigest, comparisonChoice, directory, desktop, hermesHome,
}) {
  if (!stages.includes(stage)) throw new Error('stage must be brief, concept, preview, desktop-choice or production');
  const problems = checkContext(plan, { board, root, round, revision, scope });
  const required = new Set([...siteDecisions, ...(scope === 'storefront' ? storeDecisions : [])]);
  const strict = stage !== 'production' || Object.hasOwn(plan, 'researchScope');
  if (strict) checkResearchScope(plan, problems);
  const newComposition = needsCompositionEvidence(plan);
  const retainedLayout = plan.decisions.some(decision => decision?.id === 'composition' && decision.status === 'retained');
  const changedControls = plan.decisions.some(decision => decision?.id === 'controls' &&
    ['specified', 'accepted', 'delegated', 'fallback'].includes(decision.status) &&
    (decision.impact !== 'copy' || hasText(selectedSource(decision))));
  const reviewState = plan.visualIntent?.reviewState;
  if (((retainedLayout || newComposition) && changedControls) || reviewState !== undefined) {
    if (typeof reviewState !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(reviewState)) {
      problems.push('visualIntent: name the changed state with its Playwright journey ID');
    }
  }
  const styleRoles = plan.visualIntent?.styleRoles;
  if ((retainedLayout && changedControls) || styleRoles !== undefined) {
    if (!Array.isArray(styleRoles) || !styleRoles.length || !styleRoles.every(role => typeof role === 'string' &&
        /^[a-z][a-z0-9-]*$/.test(role)) || new Set(styleRoles).size !== styleRoles.length) {
      problems.push('visualIntent: name the original style roles reused by the changed controls');
    }
    if (typeof reviewState !== 'string' || !hasText(reviewState)) {
      problems.push('visualIntent: use a Playwright journey for style parity');
    }
  }
  if (stage === 'brief' || Object.hasOwn(plan, 'visualIntent') || plan.researchScope === 'reuse' || newComposition) {
    checkVisualIntent(plan, problems, true, newComposition);
  }
  if (newComposition) checkCompositionPlan(plan, stage, directory, problems);
  if (Object.hasOwn(plan.visualIntent ?? {}, 'imageSeries')) {
    checkImageSeries(plan.visualIntent.imageSeries, problems);
  }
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
  if (strict) checkCoverage(plan, problems, [], stage === 'brief');
  for (const missing of required) problems.push(`${missing}: missing decision`);
  if (strict && plan.mode === 'interactive') checkRepeatedComparisons(plan.decisions, problems);
  if (stage === 'brief' || plan.referenceArtifacts === true || plan.decisions.some(d => isRecord(d) && selectedSource(d))) {
    checkReferenceFiles(plan, stage, directory, problems);
  }

  const { briefApproval, conceptApproval, referenceFiles, compositionPreview, ...brief } = plan;
  const decisionsDigest = digest(brief);
  const approvedBrief = hasEvidence(briefApproval, revision) && briefApproval.decisionsDigest === decisionsDigest;
  const firstScreen = plan.compositionPlan?.firstScreen;
  const firstScreenReview = plan.compositionPlan?.firstScreenReview;
  const desktopReview = firstScreenReview === 'desktop-owner';
  const ownerReview = desktopReview || firstScreenReview === 'owner';
  if (firstScreenReview !== undefined && (!ownerReview || plan.mode !== 'interactive' ||
      !isRecord(firstScreen) || !newComposition)) {
    problems.push('compositionPlan.firstScreenReview: owner review applies to a new interactive A/B brief');
  }
  if (Object.hasOwn(plan.compositionPlan ?? {}, 'firstScreen')) {
    checkFirstScreenPlan(plan.compositionPlan, problems);
    if (retainedLayout || plan.researchScope === 'reuse') {
      problems.push('compositionPlan.firstScreen: preserved layouts use the journey or adaptation proof');
    }
  } else if (newComposition && !retainedLayout && plan.researchScope !== 'reuse' && !approvedBrief) {
    problems.push('compositionPlan.firstScreen: map critical blocks for the two assembled first screens');
  }
  if (stage !== 'brief' && !approvedBrief) {
    problems.push('brief approval: current revision and decision digest must match');
  }
  if (stage === 'desktop-choice' && !desktopReview) {
    problems.push('desktop-choice: this brief does not use Desktop owner review');
  }
  let presentation;
  if (['preview', 'desktop-choice'].includes(stage) || (stage === 'production' &&
      (newComposition || reviewState !== undefined || Object.hasOwn(plan, 'compositionPreview')))) {
    if (isRecord(firstScreen)) {
      checkFirstScreenPreview(compositionPreview, firstScreen, {
        comparisonDigest, comparisonChoice, decisionsDigest, directory, ownerReview, desktopReview, stage,
      }, problems);
      if (ownerReview && problems.length === 0) {
        presentation = firstScreenPresentation(compositionPreview.frames, directory, compositionPreview.review);
      }
    } else {
      checkCompositionPreview(compositionPreview, {
        comparisonDigest, comparisonChoice, decisionsDigest, directory, reviewState, preserve: retainedLayout, styleRoles,
      }, problems);
    }
  }
  if (stage === 'production' && (!isDigest(comparisonDigest) || !hasEvidence(conceptApproval, revision) ||
    conceptApproval.decisionsDigest !== decisionsDigest || conceptApproval.comparisonDigest !== comparisonDigest ||
    !hasText(comparisonChoice) || conceptApproval.choice !== comparisonChoice)) {
    problems.push('concept approval: current revision, decision digest, comparison digest and choice must match');
  }
  if (stage === 'production' && ownerReview && (!presentation || conceptApproval?.framesDigest !== presentation.framesDigest ||
      !hasText(conceptApproval.presentationRef) || conceptApproval.presentationRef === conceptApproval.ref)) {
    problems.push('concept approval: link the displayed four-frame comparison and the separate owner choice');
  }
  const extra = {};
  if (stage === 'preview' && presentation) {
    extra.framesDigest = presentation.framesDigest;
    extra.message = presentation.message;
  }
  if (desktopReview && !problems.length && ['desktop-choice', 'production'].includes(stage)) {
    const capture = stage === 'desktop-choice';
    try {
      const evidence = readDesktopChoice(capture ? desktop : conceptApproval.desktop, {
        hermesHome, paths: presentation.paths, directory, choice: comparisonChoice, capture,
      });
      const presentationRef = desktopRef(evidence, evidence.presentationUid);
      const ref = desktopRef(evidence, evidence.replyUid);
      if (capture) {
        extra.conceptApproval = { revision, ref, presentationRef, decisionsDigest, comparisonDigest,
          framesDigest: presentation.framesDigest, choice: comparisonChoice, desktop: evidence };
      } else if (conceptApproval.ref !== ref || conceptApproval.presentationRef !== presentationRef) {
        problems.push('concept approval: references differ from the verified Desktop messages');
      }
    } catch (error) {
      problems.push(`Desktop approval: ${error.code ? 'cannot read the original profile journal' : error.message}`);
    }
  }
  return { ok: problems.length === 0, stage, decisionsDigest, problems, ...extra };
}

const candidateLabel = candidate => `${candidate.id} — ${candidate.label}`;
const isWebUrl = value => /^https?:\/\/[^\s<>]+$/i.test(value) && URL.canParse(value);

function describeCandidate(id, candidate) {
  const action = id === 'motion' ? `${candidate.action} → ${candidate.result}. ` : '';
  const readySite = candidate.readySite
    ? ` Готовый сайт. Подходит по брифу — ${candidate.readySite.fit}. Скачать и использовать целиком, если устраивает текущая версия. Скачать и доработать — ${candidate.readySite.changes}.`
    : '';
  return `${candidateLabel(candidate)}. ${action}${candidate.observation} В проекте — ${candidate.use}. Формат — ${candidate.format}. Доступ — ${candidate.rights}.${readySite}`;
}

function renderQuestion({ id, question, candidates, recommendation, shortlistReason }, directory) {
  const message = [`**${question}**`];
  if (id === 'typography') message.push(`Текст для сравнения «${candidates[0].sample.trim()}».`);
  for (const candidate of candidates) {
    const source = isWebUrl(candidate.source) ? `[Источник](<${candidate.source}>)` : candidate.source;
    const line = describeCandidate(id, candidate);
    if (candidate.capture || !isWebUrl(candidate.preview)) {
      const online = isWebUrl(candidate.preview) ? ` · [Предпросмотр](<${candidate.preview}>)` : '';
      message.push(`- ${line} ${source}${online}\n\nMEDIA:${resolve(directory, candidate.capture?.path ?? candidate.preview)}`);
    } else {
      message.push(`- ${line} [Предпросмотр](<${candidate.preview}>) · ${source}`);
    }
  }
  if (hasText(shortlistReason)) message.push(`Почему подборка короче. ${shortlistReason}`);
  message.push(`Рекомендация — ${candidateLabel(candidates.find(candidate => candidate.id === recommendation))}.`);
  return message.join('\n\n');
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
    checkSavedPreviews(decision, directory, problems);
  }
  const requiresSubject = decisions.some(({ id, candidates }) => {
    if (id === 'composition') return !Array.isArray(candidates) || !candidates.some(candidate => candidate?.readySite);
    return ['motion', 'controls', 'typography'].includes(id);
  });
  checkVisualIntent(plan, problems, requiresSubject, needsCompositionEvidence(plan));
  checkResearchScope(plan, problems);
  if (coversMain) checkCoverage(plan, problems, decisionIds);
  if (problems.length) return { ok: false, stage: 'interview', problems };
  const blocks = decisions.map(decision => renderQuestion(decision, directory));
  blocks.push('Ответь в чате названием варианта по каждому вопросу или напиши, что нужно подобрать заново.');
  const comparisons = Object.fromEntries(decisions.map(decision => [decision.id, comparisonEvidence(decision, plan)]));
  return { ok: true, stage: 'interview', comparisons, message: blocks.join('\n\n'), questions: [], problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [stage, path, board, root, round, revision, scope, ...args] = process.argv.slice(2);
    const plan = JSON.parse(readFileSync(path, 'utf8'));
    const context = { board, root, round: Number(round), revision, scope };
    const [comparisonDigest, comparisonChoice, profile, sessionId] = args;
    const directory = dirname(resolve(path));
    const home = resolve(process.env.HERMES_HOME || resolve(homedir(), '.hermes'));
    const currentProfile = basename(dirname(home)) === 'profiles' ? basename(home) : 'default';
    const desktop = { profile: profile ?? currentProfile, sessionId: sessionId ?? process.env.HERMES_SESSION_ID };
    const result = stage === 'interview' ? prepareInterview(plan, context, args, directory) :
      validateDecisions(plan, { ...context, stage, comparisonDigest, comparisonChoice, directory, desktop });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
