import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Initializes server-side Supabase client with Service Role Key (if present) or Anon Key
export function getSupabaseServerClient(): SupabaseClient {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

// A client that acts as the signed-in user, so row rules and auth.uid() apply
export function getSupabaseUserClient(token: string): SupabaseClient {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * Adds one to the user's coach messages for today and says whether they are still within the daily allowance.
 * If the counter cannot be reached (the migration has not been run, or the database is down) the message is allowed.
 */
export async function withinCoachAllowance(authHeader: string | null | undefined, perDay: number): Promise<boolean> {
  try {
    const token = (authHeader || '').replace('Bearer ', '').trim();
    const { data, error } = await getSupabaseUserClient(token).rpc('bump_coach_usage');
    if (error) { console.warn('[coach] daily limit not applied:', error.message); return true; }
    return typeof data !== 'number' || data <= perDay;
  } catch {
    return true;
  }
}

// Authenticates user from Bearer token
export async function authenticateUserFromHeader(authHeader?: string | null) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { user: null, error: 'Missing or invalid Authorization header' };
  }

  const token = authHeader.replace('Bearer ', '').trim();
  const supabase = getSupabaseServerClient();

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return { user: null, error: error?.message || 'Unauthorized user token' };
  }

  return { user, error: null };
}
