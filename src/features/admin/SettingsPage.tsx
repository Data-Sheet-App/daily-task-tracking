import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase, errorMessage } from '@/lib/supabase'
import { Card, CardHeader, PageHeader, Skeleton, Switch } from '@/components/ui/misc'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'

interface Setting { setting_key: string; setting_value: unknown; description: string | null }
const LABELS: Record<string, string> = {
  app_name: 'Application name', company_name: 'Company / group name (header)', company_logo_url: 'Company logo URL', app_version: 'Application version',
  copyright_text: 'Footer copyright text', timezone: 'Display time zone (IANA)', review_required: 'Require review before completion (default)',
  reminder_hours: 'Default reminder hours before commitment (comma separated)', default_page_size: 'Default rows per page', max_attachment_mb: 'Max attachment size (MB)',
}

export function SettingsPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['settings-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('application_settings').select('*').order('setting_key')
      if (error) throw error
      return data as Setting[]
    },
  })
  const [form, setForm] = React.useState<Record<string, unknown>>({})
  React.useEffect(() => { if (data) setForm(Object.fromEntries(data.map((s) => [s.setting_key, s.setting_value]))) }, [data])
  const save = async () => {
    if (!String(form.timezone ?? '').trim()) { toast.error('Time zone is required'); return }
    if (form.timezone) { try { new Intl.DateTimeFormat('en', { timeZone: String(form.timezone) }) } catch { toast.error('Invalid time zone'); return } }
    const rows = (data ?? []).filter((s) => JSON.stringify(s.setting_value) !== JSON.stringify(form[s.setting_key])).map((s) => ({ setting_key: s.setting_key, setting_value: form[s.setting_key] as never }))
    if (!rows.length) { toast.info('No changes'); return }
    for (const r of rows) {
      const { error } = await supabase.from('application_settings').update({ setting_value: r.setting_value }).eq('setting_key', r.setting_key)
      if (error) { toast.error(errorMessage(error)); return }
    }
    toast.success('Settings saved'); void qc.invalidateQueries({ queryKey: ['settings-admin'] }); void qc.invalidateQueries({ queryKey: ['lookup'] })
  }
  return (
    <div className="space-y-3">
      <PageHeader title="Application Settings" description="Branding, time zone, workflow and reminder defaults" actions={<Button size="sm" onClick={() => void save()}>Save changes</Button>} />
      <Card className="max-w-3xl">
        <CardHeader title="General" />
        {isLoading ? <div className="p-4"><Skeleton className="h-64" /></div> : (
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {(data ?? []).map((s) => {
              const v = form[s.setting_key]
              const label = LABELS[s.setting_key] ?? s.setting_key
              if (typeof s.setting_value === 'boolean') return <label key={s.setting_key} className="flex items-center justify-between gap-3 rounded border p-3 text-sm sm:col-span-2">{label}<Switch checked={!!v} onCheckedChange={(c) => setForm({ ...form, [s.setting_key]: c })} /></label>
              if (Array.isArray(s.setting_value)) return <Field key={s.setting_key} label={label}><Input value={(v as number[] | undefined)?.join(', ') ?? ''} onChange={(e) => setForm({ ...form, [s.setting_key]: e.target.value.split(',').map((x) => Number(x.trim())).filter((n) => !isNaN(n) && n > 0) })} /></Field>
              if (typeof s.setting_value === 'number') return <Field key={s.setting_key} label={label}><Input type="number" value={String(v ?? '')} onChange={(e) => setForm({ ...form, [s.setting_key]: Number(e.target.value) })} /></Field>
              return <Field key={s.setting_key} label={label}><Input value={String(v ?? '')} onChange={(e) => setForm({ ...form, [s.setting_key]: e.target.value })} /></Field>
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
