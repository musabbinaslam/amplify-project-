import { Tabs } from 'expo-router/tabs';
import { LayoutGrid, List, Phone, Wallet } from 'lucide-react-native';
import { TabBar, type TabItem } from '@/components/ui';
import { colors } from '@/theme';

const items: TabItem[] = [
  { name: 'index', label: 'Calls', icon: Phone },
  { name: 'logs', label: 'Logs', icon: List },
  { name: 'wallet', label: 'Wallet', icon: Wallet },
  { name: 'more', label: 'More', icon: LayoutGrid },
];

export default function AgentTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(props) => <TabBar items={items} state={props.state} navigateToTab={props.navigateToTab} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="logs" />
      <Tabs.Screen name="wallet" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
