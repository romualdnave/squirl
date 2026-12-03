import { Injectable } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { env } from './env.generated';

export interface SupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

/** Names of the build-time variables that are missing from the given config. */
export function missingConfig(config: SupabaseConfig): string[] {
  return [
    config.supabaseUrl ? null : 'SUPABASE_URL',
    config.supabaseAnonKey ? null : 'SUPABASE_ANON_KEY',
  ].filter((name): name is string => name !== null);
}

/**
 * The single Supabase client. When the build has no configuration we do not
 * throw, which would leave a blank page: the app shows a configuration screen
 * instead (see App).
 */
@Injectable({ providedIn: 'root' })
export class Supabase {
  readonly missing = missingConfig(env);
  private instance: SupabaseClient | null = null;

  get configured(): boolean {
    return this.missing.length === 0;
  }

  get client(): SupabaseClient {
    if (!this.configured) {
      throw new Error(`Missing configuration: ${this.missing.join(', ')}`);
    }
    this.instance ??= createClient(env.supabaseUrl, env.supabaseAnonKey);
    return this.instance;
  }
}
