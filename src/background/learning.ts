import type { Skill } from '../shared/types';
import { bumpSkillVersion } from '../shared/skillImport';
import { hostMatches } from '../shared/url';
import { buildLearnPlaybook, LEARN_RECORDING_KEY, type LearnRecorderState, type LearnRecording, learnPageRef, sanitizeLearnEvent } from '../shared/learning';
import { getActiveProjectId, getSkills, saveSkills } from './storage';
import { visibleToProject } from '../shared/memoryGraph';

function emptyRecording(): LearnRecording {
  return {
    active: false,
    targetHost: '',
    startedAt: '',
    startPage: { url: '', title: '', host: '' },
    events: [],
  };
}

export async function getLearnRecording(): Promise<LearnRecording> {
  const result = await chrome.storage.local.get(LEARN_RECORDING_KEY);
  return (result[LEARN_RECORDING_KEY] as LearnRecording | undefined) ?? emptyRecording();
}

async function saveLearnRecording(recording: LearnRecording): Promise<void> {
  await chrome.storage.local.set({ [LEARN_RECORDING_KEY]: recording });
}

/** What a recorder content script on `host` is told: on/off for its own site only. */
export async function learnRecorderState(host: string): Promise<LearnRecorderState> {
  const recording = await getLearnRecording();
  const active = recording.active && !!host && hostMatches(host, recording.targetHost);
  return { active, targetHost: active ? recording.targetHost : '' };
}

// Content scripts cannot read extension storage (it is limited to trusted
// contexts), so tell the recorders on the target site when recording toggles.
async function notifyRecorders(state: LearnRecorderState, targetHost: string): Promise<void> {
  const tabs = await chrome.tabs.query({}).catch(() => [] as chrome.tabs.Tab[]);
  for (const tab of tabs) {
    if (tab.id === undefined || !tab.url) continue;
    const page = learnPageRef(tab.url, '');
    if (!page || !hostMatches(page.host, targetHost)) continue;
    chrome.tabs.sendMessage(tab.id, { type: 'learn_state', state }).catch(() => {});
  }
}

export async function startLearnRecording(): Promise<{ ok: boolean; recording?: LearnRecording; error?: string }> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const page = tab?.url ? learnPageRef(tab.url, tab.title ?? '') : null;
  if (!page) return { ok: false, error: 'Open a normal web page first.' };
  const recording: LearnRecording = {
    active: true,
    targetHost: page.host,
    startedAt: new Date().toISOString(),
    startPage: page,
    events: [],
  };
  await saveLearnRecording(recording);
  void notifyRecorders({ active: true, targetHost: page.host }, page.host);
  return { ok: true, recording };
}

export async function stopLearnRecording(): Promise<{ ok: boolean; skill?: Skill; error?: string }> {
  const recording = await getLearnRecording();
  if (!recording.active) return { ok: false, error: 'Learn mode is not active.' };
  await saveLearnRecording({ ...recording, active: false });
  void notifyRecorders({ active: false, targetHost: '' }, recording.targetHost);
  if (recording.events.length === 0) {
    return { ok: false, error: 'No interactions were recorded.' };
  }

  const { name, description, body } = buildLearnPlaybook(recording);
  const activeProjectId = await getActiveProjectId();
  const skills = await getSkills();
  const existing = skills.find((s) => s.origin && hostMatches(recording.targetHost, s.origin) && visibleToProject(s.projectId, activeProjectId));
  const idx = existing ? skills.findIndex((s) => s.id === existing.id) : -1;
  const skill: Skill = {
    id: idx >= 0 ? skills[idx].id : `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: existing?.name ?? name,
    description,
    body,
    origin: recording.targetHost,
    projectId: activeProjectId ?? undefined,
    version: bumpSkillVersion(existing?.version),
    source: { kind: 'generated', installedAt: new Date().toISOString() },
  };
  if (idx >= 0) skills[idx] = skill;
  else skills.push(skill);
  await saveSkills(skills);
  return { ok: true, skill };
}

export async function recordLearnEvent(raw: unknown): Promise<void> {
  const event = sanitizeLearnEvent(raw);
  if (!event) return;
  const recording = await getLearnRecording();
  if (!recording.active) return;
  if (!event.page.host || !hostMatches(event.page.host, recording.targetHost)) return;
  const events = [...recording.events, event].slice(-200);
  await saveLearnRecording({ ...recording, events });
}

