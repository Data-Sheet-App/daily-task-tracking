# Role & Permission Matrix

Defaults seeded in `20261130000600_reference_data.sql`; Admins with `roles.manage` can change them in **Roles & Permissions**. Data visibility is additionally limited to the user's access scope (company / unit / department). Employees always see tasks they are assigned to or assigned; managers also see tasks of their reporting employees.

| Permission | Super Admin | Admin | Manager | Employee | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| View all tasks in scope (`task.view_all`) | ✓ | ✓ | ✓ | own | ✓ |
| Create (`task.create`) | ✓ | ✓ | ✓ | ✓ | |
| Edit (`task.edit`) | ✓ | ✓ | ✓ | own | |
| Assign (`task.assign`) | ✓ | ✓ | ✓ | ✓ | |
| Reassign (`task.reassign`) | ✓ | ✓ | ✓ | | |
| Change Assigned From | ✓ | ✓ | ✓ | | |
| Review (`task.review`) | ✓ | ✓ | ✓ | | |
| Approve (`task.approve`) | ✓ | ✓ | ✓ | | |
| Cancel (`task.cancel`) | ✓ | ✓ | ✓ | | |
| Reopen (`task.reopen`) | ✓ | ✓ | ✓ | | |
| Export (`data.export`) | ✓ | ✓ | ✓ | | ✓ |
| Import (`data.import`) | ✓ | ✓ | ✓ | | |
| Manage Master Data | ✓ | ✓ | | | |
| View Reports | ✓ | ✓ | ✓ | | ✓ |
| Team Dashboard | ✓ | ✓ | ✓ | | ✓ |
| Manage Users | ✓ | ✓ (within own scope) | | | |
| Manage Roles | ✓ | | | | |
| View Audit Logs | ✓ | ✓ | | | |
| Manage Settings | ✓ | ✓ | | | |

Only a Super Admin can grant or remove Super Admin access. Assignees can always update status/remarks on their own tasks; the assigner (or a reviewer) approves tasks that require review.
