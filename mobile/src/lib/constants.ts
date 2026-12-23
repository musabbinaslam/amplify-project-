/** Post-call outcomes, same values as the web dialer (CallLogStatusCells.jsx). */
export const DISPOSITIONS = [
  { value: 'policy_closed', label: 'Policy Closed', tone: 'green' },
  { value: 'callback', label: 'Call back', tone: 'cyan' },
  { value: 'not_interested', label: 'Not Interested', tone: 'neutral' },
  { value: 'does_not_qualify', label: "Doesn't qualify", tone: 'neutral' },
  { value: 'over_age', label: 'Over Age', tone: 'neutral' },
  { value: 'thinks_its_free', label: "Thinks it's free", tone: 'neutral' },
  { value: 'call_dropped', label: 'Call dropped', tone: 'yellow' },
  { value: 'busy', label: 'Busy', tone: 'yellow' },
  { value: 'dead_air', label: 'Dead Air', tone: 'yellow' },
] as const;

export type DispositionValue = (typeof DISPOSITIONS)[number]['value'];

const LEGACY: Record<string, string> = { sold: 'Sold', no_answer: 'No Answer' };

export const dispositionLabel = (value: string | null | undefined) =>
  DISPOSITIONS.find((d) => d.value === value)?.label ?? (value ? LEGACY[value] ?? value.replace(/_/g, ' ') : '');

export const CONTEST_CATEGORIES = [
  { value: 'disconnect', label: 'Call disconnected' },
  { value: 'server_outage', label: 'Server or platform outage' },
  { value: 'audio_quality', label: 'Audio or connection quality' },
  { value: 'other', label: 'Other' },
] as const;

export const US_STATES: readonly [string, string][] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'], ['CO', 'Colorado'], ['CT', 'Connecticut'],
  ['DE', 'Delaware'], ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'],
  ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'],
  ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'],
  ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'],
  ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
];

export const CALL_HOURS = 'Mon–Sat, 9 AM–7 PM EST';
