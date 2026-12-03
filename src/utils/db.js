import { unwrapSupabase } from './errors.js'

export async function nextDisplayOrder(supabase, table) {
  const rows = unwrapSupabase(
    await supabase
      .from(table)
      .select('display_order')
      .order('display_order', { ascending: false })
      .limit(1),
    `Could not determine next display order for ${table}.`,
  )
  return (rows?.[0]?.display_order ?? 0) + 1
}
