// Server-side user administration (create user / reset password / activate-deactivate).
// Uses the service-role key, which only exists in the Edge Function environment – never in the frontend.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const authHeader = req.headers.get('Authorization') ?? ''
    const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })
    const { data: allowed, error: permErr } = await caller.rpc('has_permission', { p_code: 'users.manage' })
    if (permErr || !allowed) return json({ error: 'You are not permitted to manage users.' }, 403)

    const admin = createClient(url, service, { auth: { persistSession: false } })
    const body = await req.json()
    if (body.action === 'create') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'A valid email is required.' }, 400)
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400)
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: body.full_name ?? '' } })
      if (error) return json({ error: error.message }, 400)
      // Grant access as the caller so scope rules apply; never leave a half-configured login behind.
      const { error: accessErr } = await caller.rpc('set_user_access', {
        p_user_id: data.user.id, p_role_ids: body.role_ids ?? [], p_scopes: body.scopes ?? [], p_employee_id: body.employee_id || null,
      })
      if (accessErr) {
        await admin.auth.admin.deleteUser(data.user.id)
        return json({ error: accessErr.message }, 400)
      }
      return json({ user_id: data.user.id })
    }
    if (body.action === 'reset_password') {
      if (String(body.password ?? '').length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400)
      const { data: canManage, error: scopeErr } = await caller.rpc('can_manage_user', { p_user_id: body.user_id })
      if (scopeErr || !canManage) return json({ error: 'You are not permitted to manage this user.' }, 403)
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: body.password })
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
