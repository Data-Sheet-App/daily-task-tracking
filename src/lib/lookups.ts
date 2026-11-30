import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Company, Department, Designation, DeptUnitMapping, Employee, Priority, TaskStatus, TaskType, Unit } from './types'

async function fetchAll<T>(table: string, order: string): Promise<T[]> {
  const { data, error } = await supabase.from(table).select('*').order('display_order').order(order)
  if (error) throw error
  return data as T[]
}

const opts = { staleTime: 5 * 60_000 }
export const useCompanies = () => useQuery({ queryKey: ['lookup', 'companies'], queryFn: () => fetchAll<Company>('companies', 'company_name'), ...opts })
export const useUnits = () => useQuery({ queryKey: ['lookup', 'units'], queryFn: () => fetchAll<Unit>('units', 'unit_name'), ...opts })
export const useDepartments = () => useQuery({ queryKey: ['lookup', 'departments'], queryFn: () => fetchAll<Department>('departments', 'department_name'), ...opts })
export const useDesignations = () => useQuery({ queryKey: ['lookup', 'designations'], queryFn: () => fetchAll<Designation>('designations', 'designation_name'), ...opts })
export const useEmployees = () => useQuery({ queryKey: ['lookup', 'employees'], queryFn: () => fetchAll<Employee>('employees', 'employee_name'), ...opts })
export const useTaskTypes = () => useQuery({ queryKey: ['lookup', 'task_types'], queryFn: () => fetchAll<TaskType>('task_types', 'task_type_name'), ...opts })
export const usePriorities = () => useQuery({ queryKey: ['lookup', 'priorities'], queryFn: () => fetchAll<Priority>('priorities', 'priority_level'), ...opts })
export const useStatuses = () => useQuery({ queryKey: ['lookup', 'task_statuses'], queryFn: () => fetchAll<TaskStatus>('task_statuses', 'status_name'), ...opts })
export const useMappings = () => useQuery({
  queryKey: ['lookup', 'department_unit_mappings'], ...opts,
  queryFn: async () => {
    const { data, error } = await supabase.from('department_unit_mappings').select('*')
    if (error) throw error
    return data as DeptUnitMapping[]
  },
})
export const useAssignableEmployees = () => useQuery({
  queryKey: ['lookup', 'assignable'], ...opts,
  queryFn: async () => {
    const { data, error } = await supabase.rpc('assignable_employees')
    if (error) throw error
    return data as Employee[]
  },
})

export function useSettings() {
  return useQuery({
    queryKey: ['lookup', 'settings'], ...opts,
    queryFn: async () => {
      const { data, error } = await supabase.from('application_settings').select('setting_key, setting_value')
      if (error) throw error
      return Object.fromEntries((data ?? []).map((r) => [r.setting_key, r.setting_value])) as Record<string, unknown>
    },
  })
}

export function useInvalidateLookups() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['lookup'] })
}

/** Departments available for a company/unit based on department-unit mappings */
export function filterDepartments(depts: Department[], maps: DeptUnitMapping[], companyId?: string | null, unitId?: string | null) {
  if (!companyId) return depts.filter((d) => d.is_active)
  const ids = new Set(maps.filter((m) => m.is_active && m.company_id === companyId && (!unitId || !m.unit_id || m.unit_id === unitId)).map((m) => m.department_id))
  return depts.filter((d) => d.is_active && ids.has(d.id))
}
