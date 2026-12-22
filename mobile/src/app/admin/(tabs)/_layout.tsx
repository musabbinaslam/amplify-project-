import { Tabs } from 'expo-router/tabs';
import { Activity, LayoutGrid, Megaphone, PieChart, Users } from 'lucide-react-native';
import { TabBar, type TabItem } from '@/components/ui';
import { colors } from '@/theme';

const items: TabItem[] = [
  { name: 'index', label: 'Overview', icon: PieChart },
  { name: 'live', label: 'Live', icon: Activity },
  { name: 'agents', label: 'Agents', icon: Users },
  { name: 'campaigns', label: 'Campaigns', icon: Megaphone },
  { name: 'more', label: 'More', icon: LayoutGrid },
];

export default function AdminTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }} tabBar={(props) => <TabBar items={items} state={props.state} navigateToTab={props.navigateToTab} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="live" />
      <Tabs.Screen name="agents" />
      <Tabs.Screen name="campaigns" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
