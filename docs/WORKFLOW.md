# Task Workflow

```mermaid
stateDiagram-v2
  [*] --> Draft: Save draft
  Draft --> NotStarted: Assign (assignee + commitment required)
  [*] --> NotStarted: Create & assign
  NotStarted --> InProgress: Start
  InProgress --> OnHold: Hold
  OnHold --> InProgress: Resume
  InProgress --> PendingReview: Submit for review (requires_review)
  PendingReview --> Completed: Approve (reviewer / assigner)
  PendingReview --> InProgress: Return with remark
  InProgress --> Completed: Complete (no review / self-assigned / reviewer)
  Completed --> Reopened: Reopen (reason required)
  Cancelled --> Reopened: Reopen (reason required)
  Reopened --> InProgress: Start
  NotStarted --> Cancelled: Cancel (reason required)
  InProgress --> Cancelled: Cancel (reason required)
  OnHold --> Cancelled: Cancel (reason required)
  Draft --> [*]: Delete draft
```

```mermaid
sequenceDiagram
  actor M as Manager
  participant DB as Postgres (RPC)
  actor E as Employee
  M->>DB: create_task(assign)
  DB-->>DB: TSK code, activity, commitment baseline
  DB-->>E: notification "Task assigned" (realtime)
  E->>DB: change_task_status(In Progress)
  E->>DB: add_task_remark / update_task(commitment + reason)
  E->>DB: submit_task_for_review
  DB-->>M: notification "Review requested"
  M->>DB: review_task(approve | return)
  DB-->>E: notification "Approved" / "Returned"
  Note over DB: pg_cron reminders: 24h / 1h before, at deadline, daily overdue (deduplicated)
```

**Overdue** = commitment passed and status not Completed/Cancelled (computed in `v_tasks`). **Carry-forward** = task open at the start of a day that was created on an earlier day (`task_history_range`).
