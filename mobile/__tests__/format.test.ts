import { cents, duration, money, phone, pct, timer } from '@/lib/format';
import { resolveMode } from '@/store/appMode';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

describe('format', () => {
  it('formats campaign prices (dollars) and wallet amounts (cents)', () => {
    expect(money(25)).toBe('$25');
    expect(money(25, { cents: true })).toBe('$25.00');
    expect(cents(41250)).toBe('$412.50');
    expect(cents(null)).toBe('$0.00');
    expect(cents(-2750)).toMatch(/^-\$27\.50$|^\(\$27\.50\)$|^\$-27\.50$/);
  });

  it('formats call timers and talk time', () => {
    expect(timer(0)).toBe('00:00');
    expect(timer(75)).toBe('01:15');
    expect(timer(3725)).toMatch(/1:02:05$/);
    expect(duration(0)).toBeTruthy();
    expect(pct(0.256)).toBe('26%');
  });

  it('formats US numbers and leaves others readable', () => {
    expect(phone('+12145550148')).toBe('(214) 555-0148');
    expect(phone('2145550148')).toBe('(214) 555-0148');
    expect(phone('')).toBeTruthy();
    expect(phone(null)).toBeTruthy();
  });
});

describe('which app an account opens in', () => {
  it('sends agents to the agent app whatever was stored', () => {
    expect(resolveMode({ role: 'agent' }, 'admin')).toBe('agent');
    expect(resolveMode(null, null)).toBe('agent');
  });
  it('sends admins to the admin app unless they chose the agent app', () => {
    expect(resolveMode({ role: 'admin' }, null)).toBe('admin');
    expect(resolveMode({ role: 'admin' }, 'agent')).toBe('agent');
  });
});
