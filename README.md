## Live portal (shared data)

**https://mukthak-dotcom.github.io/srmap-bfm-erp/** opens the shared ERP, which runs on Google Apps Script under the SRM AP Google account and stores all users, BFMs and payments in one Google Sheet ("SRM AP Payment Process ERP"). Only @srmap.edu.in Google accounts can open it.

## BFM Register columns & Import / Export options

- **Master Configuration ▸ BFM Register & Import / Export**: tick which attributes appear as BFM Register columns (memo header, invoice line items, bill processing and payment attributes, plus calculated columns: Invoices, Amount Paid, Balance Due, Payments count), and which attributes are included in **Import** templates and **Export** files (Excel / PDF / PPT). Mandatory and workflow attributes always stay importable.
- The same three options are in the **New / Edit Attribute** window, for new and existing attributes.
- In **Purchase ▸ BFM Register**, each user can show or hide the mapped columns with **☰ Columns** (remembered per user on that computer).

`demo.html` is the old browser-only demo (data stays in each person's browser). Use it for training only — users created there cannot sign in on other computers.

# SRM AP Payment Process ERP — BFM Portal

Bill Forwarding Memo (BFM) workflow for **SRM University AP**: Office of the CFAO and Directorate of Procurement.

**Purchase Memo Entry → Bill Processing & ERP → Payment & UTR**, with role-based access, Master Configuration, dashboards, Excel import and Excel / PDF / PPT export.

## What is in this repository

| Path | What it is |
|---|---|
| `index.html` | The complete app as one web page. GitHub Pages serves it. |
| `apps-script/` | The production version for Google Apps Script, backed by a Google Sheet (`Code.gs`, `Auth.gs`, `Admin.gs`, `Index.html`, `appsscript.json`). |
| `docs/DEPLOYMENT.md` | Full installation, deployment and feature guide. |

## Two ways to run it

**1. GitHub Pages (`index.html`): preview and training**
- Opens in any browser. No server is needed.
- Data is stored in each visitor's own browser. Records are **not shared** between people.
- Use it for demos, training and setting up the Master Configuration.

**2. Google Apps Script (`apps-script/`): live use by all staff**
- Everyone works on the same Google Sheet.
- Sign-in, emails (password reset, new users) and file uploads to Google Drive are real.
- See `docs/DEPLOYMENT.md`, sections 1–2.

To move the setup from one to the other, use **Master Configuration → Configuration Transfer** to export the configuration from GitHub Pages and import it into Apps Script.

## Turn on GitHub Pages

Repository **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**.

After about a minute the app is live at `https://<your-account>.github.io/<repository-name>/`.

## Sign-in

The first Super Admin accounts are listed in `apps-script/Auth.gs` (`INITIAL_SUPER_ADMINS`). Each must set a new password at first sign-in.
