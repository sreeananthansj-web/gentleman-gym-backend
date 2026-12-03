import { createClient } from '@supabase/supabase-js'

const BASE_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
}

export function createSupabaseClients({ supabaseUrl, supabaseAnonKey }) {
  const anonClient = createClient(supabaseUrl, supabaseAnonKey, BASE_OPTIONS)

  function getAnonClient() {
    return anonClient
  }

  function createUserClient(accessToken) {
    return createClient(supabaseUrl, supabaseAnonKey, {
      ...BASE_OPTIONS,
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    })
  }

  return { getAnonClient, createUserClient }
}
