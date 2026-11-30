import * as XLSX from 'xlsx'
import { downloadBlob } from './utils'

export interface ExportColumn<T> { header: string; value: (row: T) => string | number | boolean | null | undefined }

export function exportRows<T>(rows: T[], columns: ExportColumn<T>[], filename: string, format: 'xlsx' | 'csv' = 'xlsx', sheetName = 'Data') {
  // Prefix text that spreadsheet apps would evaluate as a formula (CSV injection).
  const safe = (v: string | number | boolean) => (format === 'csv' && typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v)
  const data = rows.map((r) => Object.fromEntries(columns.map((c) => [c.header, safe(c.value(r) ?? '')])))
  const ws = XLSX.utils.json_to_sheet(data, { header: columns.map((c) => c.header) })
  ws['!cols'] = columns.map((c) => ({ wch: Math.min(60, Math.max(c.header.length + 2, ...data.slice(0, 200).map((d) => String(d[c.header] ?? '').length + 1))) }))
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws)
    downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`)
    return
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31))
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${filename}.xlsx`)
}

export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellDates: true, raw: /\.(csv|txt)$/i.test(file.name) })
  const ws = wb.Sheets[wb.SheetNames[0]!]
  if (!ws) return []
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
}

export function downloadTemplate(headers: string[], sample: (string | number)[], filename: string) {
  const ws = XLSX.utils.aoa_to_sheet([headers, sample])
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 2) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Template')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  downloadBlob(new Blob([out]), `${filename}.xlsx`)
}
