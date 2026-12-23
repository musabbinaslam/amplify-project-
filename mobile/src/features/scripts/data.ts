import { useAuth } from '@/store/auth';
import { SCRIPTS, type Script, type ScriptField, type ScriptPrompt, type ScriptSection } from './scriptData';

export { SCRIPTS, SCRIPT_OPTIONS } from './scriptData';
export type { Script, ScriptField, ScriptPrompt, ScriptSection } from './scriptData';

export const DEFAULT_SCRIPT_ID = 'final-expense-en';

/** Values typed into one script: text, a yes/no checkbox, or the picked options of a group. */
export type ScriptValues = Record<string, unknown>;

export type ScriptBlock =
  | { kind: 'prompt'; prompt: ScriptPrompt }
  | { kind: 'fields'; fields: ScriptField[] }
  | { kind: 'tip'; text: string }
  | { kind: 'group'; group: NonNullable<ScriptSection['conditionGroup']> }
  | { kind: 'tiers'; tiers: NonNullable<ScriptSection['quoteTiers']> }
  | { kind: 'warning'; text: string }
  | { kind: 'checklist'; items: string[] };

/** A section's pieces in the order the website renders them (ScriptPage.jsx renderSection). */
export function sectionBlocks(s: ScriptSection): ScriptBlock[] {
  const out: ScriptBlock[] = [];
  const prompts = (list?: ScriptPrompt[]) => list?.forEach((prompt) => out.push({ kind: 'prompt', prompt }));
  const fields = (list?: ScriptField[]) => {
    if (list?.length) out.push({ kind: 'fields', fields: list });
  };
  prompts(s.prompts);
  fields(s.fields);
  prompts(s.additionalPrompts);
  fields(s.additionalFields);
  if (s.tip) out.push({ kind: 'tip', text: s.tip });
  if (s.conditionGroup) out.push({ kind: 'group', group: s.conditionGroup });
  fields(s.trailingFields);
  if (s.quoteTiers?.length) out.push({ kind: 'tiers', tiers: s.quoteTiers });
  prompts(s.trailingPrompts);
  if (s.warning) out.push({ kind: 'warning', text: s.warning });
  if (s.checklist?.length) out.push({ kind: 'checklist', items: s.checklist });
  if (s.trailingChecklist?.length) out.push({ kind: 'checklist', items: s.trailingChecklist });
  prompts(s.morePrompts);
  fields(s.moreFields);
  prompts(s.finalPrompts);
  fields(s.finalFields);
  prompts(s.bankPrompts);
  fields(s.bankFields);
  prompts(s.closingPrompts);
  return out;
}

/** Labels for fill-ins that the website only shows as a gap inside a sentence. */
const INLINE_LABELS: Record<string, string> = {
  agentName: 'Your name',
  clientState: 'State',
  companyName: 'Company name',
  officePhone: 'Office phone',
};

export const inlineLabel = (prompt: ScriptPrompt) => prompt.label || INLINE_LABELS[prompt.field ?? ''] || prompt.placeholder || 'Value';

/** Inline fill-ins of a section, once each, so they can be edited next to the text. */
export function inlineFields(s: ScriptSection): ScriptField[] {
  const seen = new Set<string>();
  const out: ScriptField[] = [];
  for (const block of sectionBlocks(s)) {
    if (block.kind !== 'prompt' || !block.prompt.field || seen.has(block.prompt.field)) continue;
    seen.add(block.prompt.field);
    out.push({ id: block.prompt.field, label: inlineLabel(block.prompt), type: 'text', placeholder: block.prompt.placeholder });
  }
  return out;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** "[Client Name]" style gaps written into the script text itself. */
const NAMED_GAPS: [RegExp, string][] = [
  [/\[(client|customer|prospect) name\]/gi, 'clientName'],
  [/\[reason for calling\]/gi, 'callReason'],
];

export function fillGaps(raw: string, values: ScriptValues) {
  let out = raw;
  for (const [pattern, key] of NAMED_GAPS) {
    const value = text(values[key]);
    if (value) out = out.replace(pattern, value);
  }
  return out;
}

export type PromptParts = { before: string; value: string; filled: boolean; after: string };

/** Splits an inline prompt into text, the fill-in (or a readable blank) and the rest. */
export function promptParts(prompt: ScriptPrompt, values: ScriptValues): PromptParts {
  const value = text(values[prompt.field ?? '']);
  const lead = prompt.text ? `${fillGaps(prompt.text, values)} ` : prompt.label ? `${prompt.label}: ` : '';
  const after = prompt.after ? (/^[.,!?]/.test(prompt.after) ? prompt.after : ` ${prompt.after}`) : '';
  return { before: lead, value: value || `[${inlineLabel(prompt)}]`, filled: Boolean(value), after: fillGaps(after, values) };
}

/** `**bold**` runs (the website's only markup); other asterisks are stage directions and are dropped. */
export function richRuns(raw: string): { text: string; bold: boolean }[] {
  return raw
    .split(/\*{2,3}/)
    .map((part, i) => ({ text: part.replace(/\*/g, ''), bold: i % 2 === 1 }))
    .filter((run) => run.text.length > 0);
}

const plain = (raw: string) => raw.replace(/\*/g, '');

/** Which built-in script fits a campaign. The website has no campaign link, so this goes by the campaign id. */
export function scriptIdForCampaign(campaignId: string | null): string {
  const id = (campaignId ?? '').toLowerCase();
  if (!id) return DEFAULT_SCRIPT_ID;
  if (id.includes('aca')) return 'aca';
  if (id.includes('medicare')) return id.includes('inbound') ? 'medicare-inbound' : 'medicare';
  if (id.includes('spanish') || /(^|_)es(_|$)/.test(id)) return 'final-expense-es';
  if (id.includes('inbound') || id.includes('tv')) return 'fe-inbound';
  return DEFAULT_SCRIPT_ID;
}

function previewOf(script: Script, values: ScriptValues): string[] {
  const out: string[] = [];
  script.sections.forEach((section, index) => {
    out.push(`${String(index + 1).padStart(2, '0')} · ${section.title}`);
    for (const block of sectionBlocks(section)) {
      if (block.kind === 'prompt') {
        const { prompt } = block;
        if (prompt.field) {
          const parts = promptParts(prompt, values);
          // A bare "Client Name: ___" line is a note field, not something to read out.
          if (!prompt.text && !parts.filled) continue;
          out.push(plain(`${parts.before}${parts.value}${parts.after}`));
        } else if (prompt.text) {
          out.push(plain(fillGaps(prompt.text, values)));
        }
      } else if (block.kind === 'tip' || block.kind === 'warning') {
        out.push(block.text);
      } else if (block.kind === 'checklist') {
        out.push(block.items.map((item) => `• ${item}`).join('\n'));
      }
    }
  });
  return out;
}

export type ScriptPreview = { id: string; title: string; paragraphs: string[] };

/** The script shown in the in-call sheet: plain paragraphs with the agent's saved fill-ins. */
export function scriptPreviewFor(campaignId: string | null): ScriptPreview {
  const id = scriptIdForCampaign(campaignId);
  const script = SCRIPTS[id] ?? SCRIPTS[DEFAULT_SCRIPT_ID];
  const profile = useAuth.getState().profile;
  const saved = (profile?.scriptValues?.[script.id] ?? {}) as ScriptValues;
  const ownName = profile?.fullName || profile?.name || profile?.displayName || '';
  const values: ScriptValues = { ...saved, agentName: text(saved.agentName) || ownName };
  return { id: script.id, title: script.title, paragraphs: previewOf(script, values) };
}
