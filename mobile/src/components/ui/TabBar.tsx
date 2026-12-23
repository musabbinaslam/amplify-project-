import type { ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { T } from './Text';

export type TabItem = { name: string; label: string; icon: ComponentType<{ size?: number; color?: string }>; badge?: number };

type Props = { items: TabItem[]; state: { index: number; routes: { key: string; name: string }[] }; navigateToTab: (routeKey: string) => void };

/** Bottom tab bar matching the design (84 px on the artboard, grows with the home indicator). */
export function TabBar({ items, state, navigateToTab }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingTop: 8, paddingHorizontal: 8, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: colors.tabBar, borderTopWidth: 1, borderTopColor: colors.line }}>
      {items.map((item) => {
        const index = state.routes.findIndex((r) => r.name === item.name);
        if (index < 0) return null;
        const on = state.index === index;
        const Icon = item.icon;
        const color = on ? colors.green : colors.sub;
        return (
          <Pressable
            key={item.name}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) navigateToTab(state.routes[index].key);
            }}
            style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 4 }}
          >
            <View>
              <Icon size={22} color={color} />
              {item.badge ? (
                <View style={{ position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: colors.redButton, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={10} weight="700">
                    {item.badge > 9 ? '9+' : item.badge}
                  </T>
                </View>
              ) : null}
            </View>
            <T size={12} weight={on ? '600' : '500'} color={color}>
              {item.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
