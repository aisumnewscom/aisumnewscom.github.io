'use client';

import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL} from './supabase';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'inbrief-supabase-auth',
      },
    });
  }
  return browserClient;
}
