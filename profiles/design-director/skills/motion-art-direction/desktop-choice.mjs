import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const profileName = /^[a-z0-9][a-z0-9_-]*$/;
const messageUid = /^[0-9a-f]{32}$/;
const submissionId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const visibleRows = '(active = 1 OR compacted = 1) AND display_kind IS NULL AND _compressed_summary = 0';

const includes = (root, path) => {
  const entry = relative(root, path);
  return entry !== '..' && !entry.startsWith('..' + sep) && !isAbsolute(entry);
};

function findJournal(hermesHome, profile) {
  const home = realpathSync(hermesHome);
  const root = basename(dirname(home)) === 'profiles' ? dirname(dirname(home)) : home;
  const folder = profile === 'default' ? root : join(root, 'profiles', profile);
  const file = join(folder, 'state.db');
  if (realpathSync(file) !== file || !statSync(file).isFile()) throw new Error('Desktop journal must be a regular profile database');
  return file;
}

function mediaPaths(content) {
  // The documented chat form is a whole-line directive outside code fences.
  const markers = [];
  let fence;
  for (const line of content.split(/\r?\n/)) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})\s*(.*)$/.exec(line);
    if (fence) {
      if (delimiter?.[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2]) fence = undefined;
    } else if (delimiter) {
      fence = delimiter[1];
    } else if (line.startsWith('MEDIA:')) {
      markers.push(line.slice('MEDIA:'.length).trim());
    }
  }
  return markers;
}

function showsFrames(content, paths) {
  const markers = mediaPaths(content);
  return markers.length === paths.length && markers.every((path, index) => path === paths[index]);
}

function submittedChoice(row) {
  if (!row?.platform_message_id) return;
  let metadata;
  try { metadata = JSON.parse(row.display_metadata); } catch { return; }
  if (!submissionId.test(metadata?.submission_id ?? '') || !submissionId.test(metadata?.gateway_input_owner ?? '')) return;
  const line = row.content.trim().split(/\r?\n/, 1)[0].trim();
  const match = /^(?:(?:выбираю|утверждаю)\s+)?(?:вариант\s+)?([abаб])[.!]?$/iu.exec(line);
  if (match) return ['a', 'а'].includes(match[1].toLowerCase()) ? 'a' : 'b';
}

export function readDesktopChoice({ profile, sessionId, presentationUid, replyUid } = {},
  { hermesHome = process.env.HERMES_HOME || join(homedir(), '.hermes'), paths, directory, choice, capture }) {
  if (typeof profile !== 'string' || !profileName.test(profile) || typeof sessionId !== 'string' ||
      !sessionId || (!capture && (!messageUid.test(presentationUid ?? '') || !messageUid.test(replyUid ?? '')))) {
    throw new Error('Specify the original Desktop profile, session and message IDs');
  }
  const db = new DatabaseSync(findJournal(hermesHome, profile), { readOnly: true, timeout: 3000 });
  try {
    db.exec('BEGIN');
    const session = db.prepare('SELECT source, created_source, profile_name, cwd FROM sessions WHERE id = ?').get(sessionId);
    if (session?.source !== 'local' || session.created_source !== 'desktop' || session.profile_name !== profile ||
        !session.cwd || !includes(realpathSync(session.cwd), realpathSync(directory))) {
      throw new Error('The journal session must be the original Desktop chat for this project');
    }
    const assistant = db.prepare(`SELECT id, message_uid, content FROM messages
      WHERE session_id = ? AND role = 'assistant' AND ${visibleRows} AND finish_reason = 'stop'
      AND (? IS NULL OR message_uid = ?) AND instr(content, ?) > 0 ORDER BY id DESC`);
    const target = capture ? null : presentationUid;
    const presentation = assistant.all(sessionId, target, target, paths[0])
      .find(row => messageUid.test(row.message_uid) && showsFrames(row.content, paths));
    if (!presentation) throw new Error('The published Desktop message must contain the four approved frame paths in order');

    const rows = db.prepare(`SELECT id, message_uid, content, display_metadata, platform_message_id FROM messages
      WHERE session_id = ? AND role = 'user' AND ${visibleRows} AND id > ?
      AND (? IS NULL OR message_uid = ?) ORDER BY id DESC LIMIT 1`);
    // Capture uses the current submitted message. Replay checks that exact row.
    const reply = rows.get(sessionId, presentation.id, capture ? null : replyUid, capture ? null : replyUid);
    if (!reply || !messageUid.test(reply.message_uid) || submittedChoice(reply) !== choice) {
      throw new Error('A separate Desktop reply choosing this variant must follow the four frames');
    }
    const newer = db.prepare(`SELECT content FROM messages WHERE session_id = ? AND role = 'assistant'
      AND ${visibleRows} AND finish_reason = 'stop' AND id > ? AND id < ? AND instr(content, 'MEDIA:') > 0`);
    const anotherComparison = newer.all(sessionId, presentation.id, reply.id).some(({ content }) => {
      const markers = mediaPaths(content);
      return markers.length === paths.length && markers.every(path =>
        isAbsolute(path) && /\.png$/i.test(path) && /^[a-f0-9]{64}$/.test(basename(dirname(path))));
    });
    if (anotherComparison) throw new Error('A newer Desktop comparison was shown before this reply');
    return { profile, sessionId, presentationUid: presentation.message_uid, replyUid: reply.message_uid };
  } finally {
    db.close();
  }
}
