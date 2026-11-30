# UI / UX Wireframes

## Application shell
```
+--------------------------------------------------------------------------------+
| [Logo] Daily Task Tracking | [ Search tasks, IDs, employees ] [+New] ☾ ⛶ 🔔 [👤]|
+-------------+------------------------------------------------------------------+
| Overview    |  Page title                                  [Views][⟳][Export]  |
|  Dashboard  |  Quick add: [description.....] [assignee] [commit] [prio] [Add]  |
|  Notific.   |  [Search] (My)(Open)(Overdue)(Due today)(Review)(Drafts)[Filters]|
| Tasks       |  +------------------------------------------------------------+  |
|  Tracker    |  |☐|Task ID|Date|Unit|Dept|Description|From|To|Prio|Commit|...|  |
|  My tasks   |  |☐|TSK-…  |    |    |    | inline-editable cells           |  |
|  Overdue    |  +------------------------------------------------------------+  |
|  Review     |  Showing 1–50 of 312      Rows [50]  ‹ Page 1 of 7 ›             |
|  History    |                                                                  |
| Reports     |                                                                  |
| Masters …   |                                                                  |
| Admin …     |                                                                  |
+-------------+------------------------------------------------------------------+
| © Company                 Version 1.0.0                 User · Role            |
+--------------------------------------------------------------------------------+
```

## Task drawer (right side sheet, full screen on mobile)
```
+---------------------------------------------+
| TSK-20261130-0001  (In Progress)          ✕ |
| Assigned to | Commitment | Remaining | Age  |
| [Hold] [Complete] [Submit review] [Cancel]  |
| Details | Remarks | Activity | Commitments | Attachments |
|  Description*  [.........................]  |
|  Date  Type  Company*  Unit  Dept  Priority |
|  From  To*  Commitment*  [x] Requires review|
|  Reason for commitment change* (if changed) |
|                              [Save changes] |
+---------------------------------------------+
```

## Mobile task card
```
+--------------------------------+
| TSK-20261130-0001   (Overdue)  |
| Close open audit observations… |
| To: Meena Iyer   Prio: High    |
| Commit: 04-Dec 1:43 PM  2d late|
| Last remark: …                 |
+--------------------------------+
```

## Dashboard
KPI cards (13) → status donut, priority bars, overdue aging, daily trend, weekly/monthly on-time, employee and department performance, upcoming commitments list. Tabs: Executive / Department / My dashboard.
