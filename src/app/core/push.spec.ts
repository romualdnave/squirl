import { PushEnvironment, appleDevice, deviceName, keyBytes, pushState } from './push';
import { toggled } from './notification-settings';

const env = (values: Partial<PushEnvironment>): PushEnvironment => ({
  supported: true,
  ios: false,
  standalone: false,
  permission: 'default',
  subscribed: false,
  ...values,
});

describe('pushState', () => {
  it('is off until the browser allows and the device subscribes', () => {
    expect(pushState(env({}))).toBe('off');
    expect(pushState(env({ permission: 'granted' }))).toBe('off');
    expect(pushState(env({ permission: 'granted', subscribed: true }))).toBe('on');
  });

  it('is denied once refused, whatever else', () => {
    expect(pushState(env({ permission: 'denied', subscribed: true }))).toBe('denied');
  });

  it('asks an iPhone to install Squirl first, in Safari', () => {
    expect(pushState(env({ supported: false, ios: true }))).toBe('install');
    expect(pushState(env({ supported: false, ios: true, standalone: true }))).toBe('unsupported');
    expect(pushState(env({ ios: true, standalone: true }))).toBe('off');
  });

  it('is unsupported elsewhere without the Push API', () => {
    expect(pushState(env({ supported: false }))).toBe('unsupported');
  });
});

describe('appleDevice', () => {
  it('tells an iPhone or an iPad, even in desktop mode', () => {
    expect(appleDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)')).toBe('iPhone');
    expect(appleDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('iPad');
    expect(appleDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(
      'iPad',
    );
    expect(
      appleDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0),
    ).toBeNull();
    expect(appleDevice('Mozilla/5.0 (Linux; Android 14; Pixel 7)')).toBeNull();
  });
});

describe('deviceName', () => {
  it('tells devices apart', () => {
    expect(
      deviceName(
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Android · Chrome');
    expect(
      deviceName(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('iPhone');
    expect(
      deviceName(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      ),
    ).toBe('Mac · Safari');
    expect(
      deviceName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
      ),
    ).toBe('Windows · Firefox');
    expect(deviceName('')).toBe('');
  });
});

describe('keyBytes', () => {
  it('decodes a base64url key', () => {
    expect([...keyBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
  });
});

describe('toggled', () => {
  it('mutes and unmutes a topic', () => {
    expect(toggled([], 'operation', false)).toEqual(['operation']);
    expect(toggled(['operation', 'share'], 'operation', true)).toEqual(['share']);
    expect(toggled(['share'], 'share', false)).toEqual(['share']);
  });
});
