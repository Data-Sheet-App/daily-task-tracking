# Database ER Diagram

```mermaid
erDiagram
  companies ||--o{ units : has
  companies ||--o{ department_unit_mappings : maps
  units ||--o{ department_unit_mappings : maps
  departments ||--o{ department_unit_mappings : maps
  companies ||--o{ employees : employs
  units ||--o{ employees : located
  departments ||--o{ employees : belongs
  employees ||--o{ employees : reports_to
  auth_users ||--o| employees : "user_id"
  auth_users ||--|| user_profiles : profile
  auth_users ||--o{ user_roles : has
  roles ||--o{ user_roles : granted
  roles ||--o{ role_permissions : has
  permissions ||--o{ role_permissions : in
  auth_users ||--o{ user_access_scopes : scoped
  companies ||--o{ user_access_scopes : scope
  companies ||--o{ tasks : owns
  units ||--o{ tasks : at
  departments ||--o{ tasks : for
  task_types ||--o{ tasks : classifies
  priorities ||--o{ tasks : prioritises
  task_statuses ||--o{ tasks : status
  employees ||--o{ tasks : "assigned_from / assigned_to"
  tasks ||--o{ task_comments : remarks
  tasks ||--o{ task_activity_history : activity
  tasks ||--o{ task_commitment_history : revisions
  tasks ||--o{ task_attachments : files
  tasks ||--o{ notifications : about
  auth_users ||--o{ notifications : receives
  auth_users ||--|| notification_preferences : prefers
  auth_users ||--o{ saved_table_views : saves

  tasks {
    uuid id PK
    text task_code UK "TSK-YYYYMMDD-0001"
    timestamptz task_date
    uuid company_id FK
    uuid unit_id FK
    uuid department_id FK
    uuid task_type_id FK
    text description
    uuid assigned_from_id FK
    uuid assigned_to_id FK
    uuid priority_id FK
    timestamptz original_commitment_at
    timestamptz commitment_at
    uuid status_id FK
    bool is_draft
    bool requires_review
    text latest_remark
    timestamptz completed_at
    int reopened_count
    int commitment_revision_count
  }
  task_commitment_history {
    uuid task_id FK
    timestamptz previous_commitment_at
    timestamptz new_commitment_at
    text reason
    uuid employee_id FK
  }
  task_activity_history {
    uuid task_id FK
    text activity_type
    text field_name
    text old_value
    text new_value
    text remark
  }
  audit_logs {
    bigint id PK
    text table_name
    text action
    jsonb old_data
    jsonb new_data
  }
```

Every master and transactional table carries `created_at, created_by, updated_at, updated_by`; masters carry `is_active` and `display_order`. Records referenced by tasks are deactivated, never hard-deleted (`on delete restrict`).
