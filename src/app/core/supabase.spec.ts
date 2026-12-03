import { missingConfig } from './supabase';

describe('missingConfig', () => {
  it('lists the missing variables', () => {
    expect(missingConfig({ supabaseUrl: '', supabaseAnonKey: '' })).toEqual([
      'SUPABASE_URL',
      'SUPABASE_ANON_KEY',
    ]);
    expect(missingConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: '' })).toEqual([
      'SUPABASE_ANON_KEY',
    ]);
  });

  it('is empty when everything is set', () => {
    expect(missingConfig({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'k' })).toEqual(
      [],
    );
  });
});
