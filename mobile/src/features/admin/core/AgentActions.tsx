import { useState } from 'react';
import { View } from 'react-native';
import { Flag, Headphones, Pause, Play, ShieldCheck, Trash2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { flagAgent, forceRemoveAgent, liftAgentFlag, setAgentPaused, setSupportRole } from './api';
import { ReasonSheet } from './ReasonSheet';

/** The reason the website pre-fills in its flag dialog. */
const DEFAULT_FLAG_REASON = 'Low billable rate — below 30% threshold';

type Props = { agentId: string; name: string; role: string; flagged: boolean; paused: boolean; online: boolean };

/** Pause, flag, support role and force-remove: the per-agent actions the website's agent table has. */
export function AgentActions({ agentId, name, role, flagged, paused, online }: Props) {
  const [busy, setBusy] = useState<null | 'pause' | 'flag' | 'role' | 'remove'>(null);
  const [flagOpen, setFlagOpen] = useState(false);

  const run = async (what: NonNullable<typeof busy>, action: () => Promise<unknown>, done: string) => {
    setBusy(what);
    try {
      await action();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const togglePause = async () => {
    if (!paused && !(await confirm(`Pause ${name}?`, 'They stop receiving calls until you resume them.', 'Pause agent', true))) return;
    await run('pause', () => setAgentPaused(agentId, !paused), paused ? `${name} resumed.` : `${name} paused.`);
  };

  const liftFlag = async () => {
    if (!(await confirm(`Lift the flag on ${name}?`, 'They will be able to take calls immediately.', 'Lift flag'))) return;
    await run('flag', () => liftAgentFlag(agentId), `The flag on ${name} was lifted.`);
  };

  // The API only moves accounts between agent and support; admin, QA and manager roles are set elsewhere.
  const supportNext = role === 'support' ? 'agent' : ['admin', 'qa', 'manager'].includes(role) ? null : 'support';
  const changeRole = async () => {
    if (!supportNext) return;
    const promote = supportNext === 'support';
    const ok = await confirm(promote ? `Promote ${name} to support staff?` : `Demote ${name} from support back to agent?`, promote ? 'They will only see the support desk.' : undefined, promote ? 'Make support' : 'Demote', !promote);
    if (!ok) return;
    await run('role', () => setSupportRole(agentId, supportNext), promote ? `${name} is now support staff.` : `${name} is now an agent.`);
  };

  const remove = async () => {
    const ok = await confirm(`Force remove ${name}?`, 'This clears all their active sessions and call states and takes them offline right away.', 'Force remove', true);
    if (!ok) return;
    await run('remove', () => forceRemoveAgent(agentId), `${name} was removed from the pool.`);
  };

  const off = busy !== null;

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button
          text={paused ? 'Resume agent' : 'Pause agent'}
          kind="ghost"
          height={52}
          style={{ flexGrow: 1, flexBasis: '45%', paddingHorizontal: 10 }}
          icon={paused ? <Play size={16} color={colors.text} /> : <Pause size={16} color={colors.text} />}
          loading={busy === 'pause'}
          disabled={off}
          onPress={togglePause}
        />
        <Button
          text={flagged ? 'Lift flag' : 'Flag agent'}
          kind="ghost"
          height={52}
          style={{ flexGrow: 1, flexBasis: '45%', paddingHorizontal: 10 }}
          icon={flagged ? <ShieldCheck size={16} color={colors.text} /> : <Flag size={16} color={colors.text} />}
          loading={busy === 'flag'}
          disabled={off}
          onPress={flagged ? liftFlag : () => setFlagOpen(true)}
        />
        {supportNext ? (
          <Button
            text={supportNext === 'support' ? 'Make support' : 'Demote support'}
            kind="ghost"
            height={52}
            style={{ flexGrow: 1, flexBasis: '100%' }}
            icon={<Headphones size={16} color={colors.text} />}
            loading={busy === 'role'}
            disabled={off}
            onPress={changeRole}
          />
        ) : null}
      </View>

      <View style={{ padding: 16, paddingTop: 14, gap: 10, borderRadius: 18, backgroundColor: '#1f1310' }}>
        <View style={{ gap: 2 }}>
          <T size={16} weight="600" accessibilityRole="header">
            Agent emergency management
          </T>
          <T size={14} color={colors.textDim} lh={1.4}>
            {online ? 'Takes the agent offline immediately.' : 'Use this if the agent is stuck in a call or shows online when they are not. They are not in the pool right now.'}
          </T>
        </View>
        <Button text="Force remove from pool" kind="danger" height={48} icon={<Trash2 size={18} color={colors.text} />} loading={busy === 'remove'} disabled={off} onPress={remove} />
      </View>

      <ReasonSheet
        visible={flagOpen}
        onClose={() => setFlagOpen(false)}
        title={`Flag ${name}`}
        body="This removes them from the pool right away and blocks go-live until you lift the flag."
        label="Reason shown to agent"
        placeholder={`e.g. ${DEFAULT_FLAG_REASON}`}
        initial={DEFAULT_FLAG_REASON}
        minLength={3}
        confirmText="Flag agent"
        danger
        onSubmit={async (reason) => {
          await flagAgent(agentId, reason);
          toast.success(`${name} has been flagged.`);
        }}
      />
    </>
  );
}
