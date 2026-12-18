# SRM AP Payment Process ERP — BFM Portal
Office of the CFAO & Directorate of Procurement · Google Apps Script web app

## Files

| File | Paste into Apps Script as | What it does |
|---|---|---|
| `Code.gs` | `Code.gs` (replace the old one) | Purchase → Bill Processing → Payment workflow, custom-field storage, uploads, Excel import, dashboards |
| `Auth.gs` | new script file `Auth` | Sign-in, passwords, forgot password, users, roles, permissions, audit log |
| `Admin.gs` | new script file `Admin` | Master Configuration: attributes, sub-attributes, master dropdowns |
| `Index.html` | HTML file `Index` (replace the old one) | The whole user interface (registers, forms, dashboards, Master Configuration) |
| `appsscript.json` | Project Settings ▸ show manifest | Time zone, V8 runtime, web-app access |

## 1. Install (about 15 minutes)

1. Open the Google Sheet that holds `Master_Tracker` (make a copy first if it already has live data).
2. **Extensions ▸ Apps Script**.
3. Replace `Code.gs` and `Index.html` with the new versions. Add two script files named **Auth** and **Admin** and paste `Auth.gs` and `Admin.gs` into them.
4. **Project Settings (⚙) ▸ tick "Show appsscript.json"**, then paste the contents of `appsscript.json` into it.
5. In `Auth.gs` set:
   - `SUPER_ADMIN_EMAIL` — for example the CFAO office account (`'cfao.office@srmap.edu.in'`)
   - `ALLOWED_EMAIL_DOMAINS` — already `['srmap.edu.in']`
6. Optional, in `Code.gs`: `FINANCE_NOTIFY_EMAIL` (sends an email for every new BFM).
7. Choose **createInitialSuperAdmins** in the function drop-down and click **Run**. Approve the permission prompt.
   This creates the two Super Admins listed in `INITIAL_SUPER_ADMINS` in `Auth.gs` (`muktha.k@srmap.edu.in` and `rajeshkannan.s@srmap.edu.in`, password `Admin@2026`).
   Each must set a new password at first sign-in. (`setupSuperAdmin` remains available for recovery.)
   *Alternative:* choose **setupSuperAdmin** in the function drop-down and click **Run**. Approve the permission prompt (Sheets, Gmail send, Drive).
   The **Execution log** shows the temporary Super Admin password, which is also emailed.
   All new sheets are created automatically: `Users`, `Roles`, `Audit_Log`, `Attribute_Config`, `Dropdown_Lists`, `Dropdown_Items`, `Deleted_Bills`.
8. Optional: if you configured attributes and dropdowns in the hosted preview, export them there (*Master Configuration ▸ Configuration Transfer ▸ ⬇ Export master configuration*), then sign in here and use *⬆ Import master configuration*.

## 2. Host it (deploy as a web app)

1. **Deploy ▸ New deployment ▸ Select type: Web app**.
2. Description: `BFM Portal v1`.
3. **Execute as: Me** (the owner account). This is required: the app reads and writes the sheet with the owner's access, so staff do **not** need access to the Google Sheet itself.
4. **Who has access: Anyone within SRM University AP** (your Google Workspace domain).
   Staff first pass Google's own @srmap.edu.in sign-in, then the portal's own login with their role. That gives two layers.
   (Choose *Anyone* only if people without an @srmap.edu.in Google account must use it.)
5. Click **Deploy** and copy the **Web app URL** (`https://script.google.com/a/macros/srmap.edu.in/s/…/exec`). That is the portal link to share.
6. **Updating later:** *Deploy ▸ Manage deployments ▸ ✏ Edit ▸ Version: New version ▸ Deploy*. The URL stays the same.

Optional, for a friendlier link:
- Use a short link (e.g. `go.srmap.edu.in/bfm`), or
- Embed it in a Google Site: *Insert ▸ Embed ▸ URL*, then publish the site to the university domain.

## 3. First sign-in & setup order

1. Open the web-app URL and sign in as the Super Admin with the temporary password. Set a new password.
2. **Master Configuration ▸ Master Dropdowns.** Review Schools / Units, Departments (linked under Schools) and Bill Categories.
3. **Master Configuration ▸ Attribute Configuration.** Rename, hide, reorder or add the fields each team needs.
4. **Roles & Permissions.** Adjust the 5 starter roles if needed.
5. **Users & Access.** Add users one by one, or use **Import Users** with the Excel template. Each user gets a temporary password by email.

## 4. What each part does

### Sign-in & account management
- Sign-in with the official email ID and password. Passwords are salted and hashed (HMAC-SHA256, 1,000 rounds, with a secret key in Script Properties).
- Password rule: at least 8 characters with upper- and lowercase letters, a number and a special character.
- **Forgot password:** a 6-digit code is emailed and valid for 15 minutes. Limits: 3 requests per hour and 5 wrong tries per code.
- **Lock-out:** 5 wrong passwords lock the account for 15 minutes. The Super Admin can unlock it earlier.
- **Super Admin actions:** add a user, modify access, reset a password (temporary password emailed and shown once), activate or deactivate, unlock, and sign a user out of all devices.
- A temporary password must be changed at first sign-in. A password change or reset signs the user out of all other devices.
- Sessions time out after 60 minutes of inactivity (`SESSION_IDLE_MINUTES`).
- Every action is written to `Audit_Log` and can be viewed under **Master Configuration ▸ Audit Log**.

### Access control — modules, features, roles and users
Every feature of every module has its own permission (26 in total):

| Module | Features |
|---|---|
| Purchase Memo Entry | New BFM Memo · View BFM Register · Modify · Delete · Dashboard · Import · Export |
| Bill Processing & ERP | View queue · Update status / ERP voucher · Dashboard · Import · Export |
| Payment & UTR | View BFM Payment Register · Record / modify payments · Delete payments · Dashboard · Import · Export |
| Master Configuration | Attributes · Master Dropdowns · School ↔ Department Mapping · Users & Access · Roles & Permissions · Audit Log · Configuration Transfer · Google Sheet link |

- **Roles & Permissions**: each role ticks the features it allows, grouped by module, with *Select all* per module. The roles table shows a count per module (for example *Purchase 6/7*); hover over it for the list.
- **Users & Access → user dialog → Module access for this user**: shows every feature with what the user's roles give.
  - Set **Allow** to give one person something extra, or **Deny** to take something away, without creating a new role.
  - The *Result* column shows the final access.
  - Users with such changes show a **Custom access** badge.
- Only a Super Admin can give *Users & Access*, *Roles & Permissions* or *Configuration Transfer*, whether to a role or to one user.
- Screens show only what the user may use (tabs, views, buttons). The server checks the same permissions on every action.
- Roles saved before this version are upgraded once, so nobody loses access:
  - users who could view a module also get its Dashboard and Export;
  - users who could update it also get Import;
  - users with Master Dropdowns also get School ↔ Department Mapping.

**Starter roles** (editable):

| Role | Access |
|---|---|
| Super Admin | Everything. Only role that can assign Super Admin. Cannot be edited. |
| Procurement Officer | Purchase: new memo, register, modify, dashboard, import, export |
| Finance - Bill Processing | Purchase register (view); Bill Processing: all except delete; Payment register (view) |
| Finance - Payments | Bill Processing queue (view); Payment & UTR: record / modify, dashboard, import, export |
| CFAO Viewer | Read-only registers and dashboards of all three modules, exports, audit log |

A user can hold several roles. Their permissions are combined, then the user's own Allow / Deny is applied.

### Purchase Memo Entry ▸ BFM Register
- **✚ New BFM Memo** raises a memo. **📋 BFM Register** lists every submitted BFM in a table, with search and filters for school and processing status.
- One row per BFM shows the date, school, indenting dept, supplier, number of invoices, net payable, amount paid, bill-processing and payment status.
- **▸** expands a BFM to its invoice rows, each with *Edit row* and *Delete row*.
- **View**: the full BFM, including every memo field (custom attributes too), invoices with ERP voucher details, and every payment / UTR.
- **Modify**: opens the BFM in the entry form. Change any memo field (applied to all its invoice rows), change invoice rows, add new invoices under the same BFM No, or remove invoices.
- **Delete** (whole BFM or one row) asks for a reason. The deleted rows are copied to the **Deleted_Bills** sheet and the audit log first. Bills that already have payments cannot be deleted until those payments are deleted.
- What each user sees depends on their role:

| Permission | Allows |
|---|---|
| View / search submitted bills | View |
| Modify submitted BFMs and bill rows | Modify, Edit row |
| Delete BFMs and bill rows | Delete, removing invoices while modifying |

### Payment & UTR ▸ BFM Payment Register
- One row per BFM: net payable, paid, balance, **number of payments** and overall status.
- **One BFM can be paid in several payments, and one payment (UTR) can cover several invoices.**
- **+ Payment**: enter the date, UTR / ref no, processed by, remarks and the payment amount. **Split across invoices** fills each invoice's balance in order, and you can adjust the split by hand. Paying more than an invoice's balance, or reusing a UTR already recorded for the BFM, is refused.
- **▸** expands a BFM to its payment history: every payment with date, UTR, amount, how it was split across invoices, processed by and remarks. Each payment has **Modify** and **Delete**. The invoice table below it keeps the per-invoice *Invoice tranches* editor.
- Permissions:

| Permission | Allows |
|---|---|
| View payment queue | View |
| Record & modify payments / UTRs | + Payment, Modify |
| Delete recorded payments / UTRs | Delete. Removing a tranche in the per-invoice editor also needs it. |

- Each payment is stored per invoice in `Payment_Log`, one row per invoice and UTR, so Excel exports (Tranches sheet) list every payment and UTR.

### Moving your configuration (Configuration Transfer)
- **Master Configuration ▸ Configuration Transfer ▸ ⬇ Export master configuration** saves all attributes, master dropdowns, School–Department mappings and roles as one `.json` file.
- **⬆ Import master configuration** loads such a file into another copy. Use it to carry what you set up in the hosted preview into the Google Apps Script deployment. Bills, payments and users are not touched.

### Master Configuration ▸ Attributes
- Organised as **Main Module ▸ Sub-Module ▸ Section**. It covers every field in the app, and **every attribute is editable**.
- **All attributes (built-in and custom)** have these options:
  - **Edit**: change the label, placeholder, help text and type; switch mandatory on or off; show or hide it; choose its dropdown list; make it a sub-attribute or set *show when*.
  - **Hide / Show**: one-click toggle in the table.
  - **↑ ↓**: change position, then **Save Position Changes**.
- **Built-in attributes** can change type within a compatible family, so stored data stays valid:
  - Text ↔ Long text ↔ Dropdown ↔ Email ↔ Phone ↔ URL. For example, Indenting Dept can become a dropdown of Departments, and it then filters by School automatically.
  - Number ↔ Currency.
  - Date fields stay dates.
- **Built-in · workflow** marks attributes the process relies on (for example Invoice No, Gross Amount, Status). They can still be hidden or made optional, and the system fills defaults where it can:
  - today's date;
  - the signed-in user's name;
  - an automatic Invoice No in the form `BFM-YYYYMM-NNNN/1`.
- **Built-in field keys** stay fixed because the program and the sheet columns use them. They can be hidden but not deleted.
- **Custom attributes** can also be deleted, moved to another section of the same module, and have their field key renamed (the sheet column is renamed too).
- **New attributes** can be added to Memo Header, **Invoice / Bill Line Items** (a new column, stored per invoice), Bill Processing and Payment Details.
  - Types: Text, Long text, Number, Currency, Date, Dropdown, Multi-select, Checkbox, Email, Phone, URL, File upload.
  - Each one gets its own column in `Master_Tracker`, headed `[cf_key] Label`. Deleting hides it but keeps its data, and the column is then marked "(deleted)".
- **Workflow statuses** are now master lists under Master Dropdowns ("Bill Processing Statuses", "Payment Statuses"). You can add new statuses (for example "Returned to Department") and re-order them. The built-in statuses cannot be renamed or deleted because the payment logic depends on them.
- **Sub-attributes:** use **+ Sub** next to a main attribute. A sub-attribute can be set to *show only when* the main attribute has a given value. Mandatory checks apply only while it is shown.
- **Export all attributes (Excel)** gives a full configuration register.

### Master Configuration ▸ School ↔ Department Mapping
- Lists every School / Directorate with how many departments are mapped to it.
- **+ Add** creates a new School / Directorate and maps its departments in one step (one per line). A department that already exists under another school is moved.
- For the selected school you can add departments, move an existing department here, re-map a department to another school (the *Mapped to* drop-down), rename it or remove it.
- Rename or delete the school itself. A school that still has departments cannot be deleted until they are moved.
- **Everywhere a School is chosen**, every Department dropdown shows only the departments mapped to it. That covers memo entry, the edit screen (filtered by the bill's school), imports and any custom department attribute. The server also rejects a department that does not belong to the chosen school.
- The same screen works for any pair of linked lists created under Master Dropdowns.

### Master Configuration ▸ Master Dropdowns
- Create, rename, edit and delete lists. Add, rename, delete, reorder (↑ ↓ or A→Z) and import/export options.
- **Parent list:** makes a dependent list (for example Departments under Schools).
- **Renaming an option** can also update existing bill records that use the old text (tick box, on by default).
- Deleting an option keeps old records unchanged. The option just stops being offered.
- Status lists: new statuses can be added and re-ordered; the built-in ones are protected.

### Import / Export (each module)
- **⬆ Import** in Purchase, Bill Processing and Payment works the same way: *Download Excel template* (with Instructions and Lists sheets), fill it in, choose the file, preview it, import it, and read the per-row result.
  - Purchase: rows sharing a *Memo Group* become one BFM memo.
  - Bill Processing: updates bills, found by BFM No + Invoice No. Blank cells keep the current value.
  - Payment: adds one tranche per row. Duplicate UTRs are rejected.
  - Users and dropdown options can be imported the same way.
- **Export records:** Excel (payments include a Tranches sheet), PDF (A4 landscape) and PowerPoint. Exports use the current search and filter.

### Dashboards (each module)
- Filters: BFM date range and School / Unit.
- **Purchase:** memos, invoices, gross and net totals, suppliers; monthly trend; by school, category and top suppliers.
- **Bill Processing:** bills awaiting a voucher, queries, average days from BFM to voucher; by status; ageing buckets; monthly vouchers.
- **Payments:** net payable, paid, outstanding, fully paid, on hold; monthly releases; by status; outstanding by school and supplier.
- Each chart has a *Show data table* option.
- **Export dashboard:** Excel (one sheet per chart), PDF (chart image and table) and PowerPoint (editable native charts).

## 5. Things to know
- Dashboards and the Excel / PDF / PPT tools load free libraries (Chart.js, SheetJS, jsPDF, PptxGenJS) from **cdn.jsdelivr.net** in the user's browser. The campus network must allow that site.
- File uploads go to a Drive folder **"BFM Portal Uploads"** in the owner's Drive. On Google Workspace the files are shared view-only with the university domain.
- Email quota: about 1,500 emails per day on Workspace (100 per day on a personal account).
- Imports are limited to 300 rows per file to stay within Apps Script's 6-minute run limit.
- Keep the Google Sheet shared **only with admins**. The `Users` sheet holds password hashes, and staff do not need sheet access.
- **Locked out of every Super Admin account?** Run `setupSuperAdmin` again from the editor while signed in as the script owner. It issues a new temporary password.
- **Do not delete the `AUTH_PEPPER` Script Property.** If it is lost, every password must be reset.

## 6. Fixes made to the original code
- Editing a bill no longer clears its PO Date (the old `updatePurchaseBill` overwrote it with blank).
- `esc()` now escapes HTML properly. In the pasted copy it replaced characters with themselves, which allowed HTML injection.
- Text written to the sheet is protected against formula injection (values starting with `=`, `+`, `-` or `@`).
- Payment saves take the BFM No and Invoice No from the sheet, not from the browser.
- Sheet set-up and validation run once every 10 minutes instead of on every call, so the app is noticeably faster.
