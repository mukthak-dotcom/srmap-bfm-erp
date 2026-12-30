/**
 * Code.gs — SRM University AP · Payment Process ERP (BFM Portal)
 * Workflow: Purchase memo (Directorate of Procurement) → Finance bill processing & ERP (CFAO)
 *           → Payments & multi-tranche UTR (CFAO)
 *
 * Every function the browser can call takes the session token as its FIRST argument
 * and checks the user's role permissions (see Auth.gs). Field labels, order, visibility,
 * required flags, dropdown lists and custom fields come from Admin.gs.
 */

const APP_NAME = 'SRM AP Payment Process ERP';
const SHEET_TRACKER = 'Master_Tracker';
const SHEET_PAYMENT_LOG = 'Payment_Log';
const FINANCE_NOTIFY_EMAIL = ''; // Optional: e.g. 'finance@srmap.edu.in'
const PROTECTED_SHEET_ALLOWED_EDITORS = []; // Optional: e.g. ['admin@srmap.edu.in']
const INIT_CACHE_KEY = 'INIT_OK_V8';
const SHEET_DELETED = 'Deleted_Bills';
const DELETED_HEADERS = ['Deleted At', 'Deleted By', 'Reason', 'BFM No', 'Invoice No', 'Net Payable', 'Row Data (JSON)'];
const CUSTOM_COL_START = 31; // Custom attribute columns start after AD (30)

/* Seed values only — after first run, edit these under Administration ▸ Master Dropdowns. */
const SCHOOL_DEPARTMENTS = {
  'SEAS': ['CSE', 'ECE', 'EEE', 'Mechanical', 'CIVIL', 'Physics', 'Chemistry', 'Biology', 'Mathematics',
    'ESE', 'QiTI', 'AiTI', 'Defence', 'Health', 'Energy', 'Office of DEAN SEAS'],
  'ESLA': ['Economics', 'Literature & languages', 'History', 'Psychology', 'Socio-Anthropology',
    'Media Studies', 'Political Science', 'Office of DEAN ESLA'],
  'PSB': ['Management', 'Office of DEAN PSB'],
  'SRM University AP': ['Academic Affairs', 'CLM- I&M', 'CLM- F&M', 'Communication', 'CR&CS', 'Examination',
    'HR', 'ITKM', 'Library', 'Medical Center', 'QAR', 'Research', 'Sports', 'Student Affairs', 'TLC', 'Administration']
};
const CATEGORIES = ['CAPEX', 'OPEX', 'AMC', 'Services', 'Events'];

/* Workflow statuses drive the payment logic, so they stay fixed in code. */
const PROC_STATUSES = ['Submitted to Finance', 'Received', 'Under Verification', 'Query Raised', 'Voucher Accounted'];
const PAYMENT_STATUSES = ['Pending for payment', 'Received for Payment', 'Partially Paid', 'Fully Paid', 'Hold'];
/* Built-in statuses above drive the logic; extra statuses can be added under Master Dropdowns. */
function procStatuses_() { return getListValues_('LST_PROC_STATUSES', PROC_STATUSES); }
function paymentStatuses_() { return getListValues_('LST_PAY_STATUSES', PAYMENT_STATUSES); }

const TRACKER_HEADERS = [
  'BFM No', 'BFM Date', 'Submitted By', 'Indenting Dept', 'Budget Dept', 'Budget Ref No', 'School / Unit',
  'Category', 'Supplier Name', 'Supplier GSTIN', 'PO / Work Order No', 'PO Date', 'Invoice No', 'Invoice Date',
  'Gross Amount', 'GST %', 'GST Amount', 'Gross Total', 'Advance Adjusted', 'Net Payable', 'Remarks (Purchase)',
  'Finance Status Bill Processing', 'Bill Received By', 'Date of Receipt', 'ERP Voucher Date', 'ERP JV No',
  'Finance Status Payments', 'Latest Payment Date', 'Payment Ref No', 'Amount Paid'
]; // A..AD (1..30). Custom attributes follow from AE (31).

const PAYMENT_LOG_HEADERS = [
  'Row Ref', 'BFM No', 'Invoice No', 'Tranche #', 'Date of Payment', 'Payment Ref No', 'Amount Paid',
  'Remarks', 'Processed By', 'Updated At'
];

/* =========================================================================
 * Web app entry & bootstrap
 * ========================================================================= */

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getInitialConfig(token) {
  const user = requireUser_(token);
  ensureSheetsInitialized_();
  const bundle = getConfigBundle_();
  return {
    appName: APP_NAME,
    user: publicUser_(user),
    spreadsheetUrl: hasPerm_(user, 'SHEET_LINK') ? SpreadsheetApp.getActiveSpreadsheet().getUrl() : '',
    procStatuses: procStatuses_(),
    paymentStatuses: paymentStatuses_(),
    sections: ATTR_SECTIONS,
    attributes: bundle.attributes,
    lists: bundle.lists,
    register: bundle.register,
    printConfig: readPrintConfig_(),
    lockedOptionKeys: LOCKED_OPTION_KEYS
  };
}

function syncSheetHeadersNow(token) {
  requirePermission_(token, 'ADMIN_ATTRIBUTES');
  ensureSheetsInitialized_(true);
  return { success: true };
}

function getOrCreateSheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function invalidateInit_() {
  CacheService.getScriptCache().remove(INIT_CACHE_KEY);
}

/** Creates/repairs all sheets, headers, validations and protections. Cached for 10 minutes. */
function ensureSheetsInitialized_(force) {
  const cache = CacheService.getScriptCache();
  if (!force && cache.get(INIT_CACHE_KEY)) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const tracker = getOrCreateSheet_(ss, SHEET_TRACKER);
  syncHeadersIfNeeded_(tracker, TRACKER_HEADERS, '#0f172a');
  const payLog = getOrCreateSheet_(ss, SHEET_PAYMENT_LOG);
  syncHeadersIfNeeded_(payLog, PAYMENT_LOG_HEADERS, '#1e3a8a');

  const deleted = getOrCreateSheet_(ss, SHEET_DELETED);
  syncHeadersIfNeeded_(deleted, DELETED_HEADERS, '#7f1d1d');
  const authSheets = ensureAuthSheets_(ss);
  const configSheets = ensureConfigSheets_(ss);
  syncCustomColumns_(tracker);
  applySheetValidations_(tracker);

  [tracker, payLog, deleted].concat(authSheets, configSheets).forEach(sh => applySheetProtection_(sh, ss));
  cache.put(INIT_CACHE_KEY, '1', 600);
}

function syncHeadersIfNeeded_(sheet, expectedHeaders, bgHex) {
  const numCols = expectedHeaders.length;
  if (sheet.getMaxColumns() < numCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), numCols - sheet.getMaxColumns());
  }
  const currentRow1 = sheet.getRange(1, 1, 1, numCols).getValues()[0];
  let mismatch = false;
  for (let i = 0; i < numCols; i++) {
    if (String(currentRow1[i] || '').trim() !== expectedHeaders[i]) { mismatch = true; break; }
  }
  if (mismatch || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, numCols).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, numCols).setFontWeight('bold').setBackground(bgHex).setFontColor('#ffffff');
  }
}

function applySheetProtection_(sheet, ss) {
  const existing = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  const protection = existing.length > 0
    ? existing[0]
    : sheet.protect().setDescription('Locked for BFM Portal — manual sheet edits disabled');
  protection.setWarningOnly(false);

  const owner = ss.getOwner();
  const allowedSet = new Set((PROTECTED_SHEET_ALLOWED_EDITORS || []).map(e => String(e || '').trim().toLowerCase()).filter(Boolean));
  if (owner && owner.getEmail()) allowedSet.add(owner.getEmail().toLowerCase());

  const toRemove = protection.getEditors().filter(u => {
    const email = (u.getEmail() || '').toLowerCase();
    return email && !allowedSet.has(email);
  });
  if (toRemove.length > 0) protection.removeEditors(toRemove);
  if (allowedSet.size > 0) protection.addEditors(Array.from(allowedSet));
  try { protection.setDomainEdit(false); } catch (e) { /* not applicable to personal accounts */ }
}

function applySheetValidations_(tracker) {
  const maxRows = Math.max(tracker.getMaxRows(), 200);
  const schools = getAttrOptions_('PUR_MEMO_HEADER', 'school', Object.keys(SCHOOL_DEPARTMENTS));
  const depts = getAttrOptions_('PUR_MEMO_HEADER', 'budgetDept', Array.from(new Set(Object.values(SCHOOL_DEPARTMENTS).flat())));
  const cats = getAttrOptions_('PUR_MEMO_HEADER', 'category', CATEGORIES);

  tracker.getRange(2, 1, maxRows - 1, TRACKER_HEADERS.length).clearDataValidations();
  const listRule = (vals, allowInvalid) => SpreadsheetApp.newDataValidation()
    .requireValueInList(vals.slice(0, 500), true).setAllowInvalid(allowInvalid).build();

  if (depts.length) tracker.getRange(2, 5, maxRows - 1, 1).setDataValidation(listRule(depts, true));   // E Budget Dept
  if (schools.length) tracker.getRange(2, 7, maxRows - 1, 1).setDataValidation(listRule(schools, true)); // G School / Unit
  if (cats.length) tracker.getRange(2, 8, maxRows - 1, 1).setDataValidation(listRule(cats, true));      // H Category
  tracker.getRange(2, 22, maxRows - 1, 1).setDataValidation(listRule(procStatuses_(), true));            // V
  tracker.getRange(2, 27, maxRows - 1, 1).setDataValidation(listRule(paymentStatuses_(), true));         // AA
}

/* =========================================================================
 * Custom attribute columns in Master_Tracker
 * ========================================================================= */

function customHeader_(a) {
  return '[' + a.fieldKey + '] ' + a.label + (a.status === 'Deleted' ? ' (deleted)' : '');
}

function getCustomColumnMap_(tracker) {
  const lastCol = tracker.getLastColumn();
  const map = {};
  if (lastCol < CUSTOM_COL_START) return map;
  const hdr = tracker.getRange(1, CUSTOM_COL_START, 1, lastCol - CUSTOM_COL_START + 1).getValues()[0];
  hdr.forEach((h, i) => {
    const m = String(h || '').match(/^\[([A-Za-z0-9_]+)\]/);
    if (m) map[m[1]] = CUSTOM_COL_START + i;
  });
  return map;
}

function syncCustomColumns_(tracker) {
  // custom attributes, plus the built-in BFM Memo No which is also kept in a tagged column
  const customs = readAttributeRows_().filter(a => a.system !== 'Y' || (a.sectionKey === 'PUR_MEMO_HEADER' && a.fieldKey === MEMO_NO_KEY));
  const map = getCustomColumnMap_(tracker);
  let lastCol = Math.max(tracker.getLastColumn(), TRACKER_HEADERS.length);
  customs.forEach(a => {
    const header = customHeader_(a);
    if (map[a.fieldKey]) {
      const cell = tracker.getRange(1, map[a.fieldKey]);
      if (String(cell.getValue()) !== header) cell.setValue(header);
    } else if (a.status === 'Active') {
      lastCol += 1;
      if (tracker.getMaxColumns() < lastCol) {
        tracker.insertColumnsAfter(tracker.getMaxColumns(), lastCol - tracker.getMaxColumns());
      }
      tracker.getRange(1, lastCol).setValue(header)
        .setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
      map[a.fieldKey] = lastCol;
    }
  });
  return map;
}

function normalizeCustomValue_(attr, raw) {
  if (raw === undefined || raw === null) return '';
  const t = attr.type;
  if (t === 'number' || t === 'currency') {
    const s = String(raw).trim();
    return s === '' ? '' : parseAmt_(s);
  }
  if (t === 'date') return formatDateIso_(raw);
  if (t === 'checkbox') return (raw === true || /^(yes|y|true|1)$/i.test(String(raw).trim())) ? 'Yes' : 'No';
  if (t === 'multiselect') return safeText_((Array.isArray(raw) ? raw : String(raw).split(/\s*,\s*/)).filter(Boolean).join(', '));
  return safeText_(raw);
}

function valueOf_(attr, obj) {
  if (!obj) return '';
  return attr.system === 'Y' ? obj[attr.fieldKey] : (obj.custom || {})[attr.fieldKey];
}

/** True when a sub-attribute's "show when" condition is met (or it has none). */
function isAttrApplicable_(attr, sectionAttrs, obj) {
  if (attr.visible !== 'Y') return false;
  if (!attr.parentKey) return true;
  const parent = sectionAttrs.find(a => a.fieldKey === attr.parentKey);
  if (!parent) return true;
  if (!isAttrApplicable_(parent, sectionAttrs, obj)) return false;
  if (!attr.showWhen) return true;
  const pv = valueOf_(parent, obj);
  const vals = Array.isArray(pv) ? pv.map(String) : String(pv === undefined || pv === null ? '' : pv).split(/\s*,\s*/);
  const wanted = attr.showWhen.split('|').map(x => x.trim().toLowerCase());
  if (parent.type === 'checkbox') {
    const on = pv === true || /^(yes|y|true|1)$/i.test(String(pv));
    return wanted.indexOf(on ? 'yes' : 'no') !== -1;
  }
  return vals.some(v => wanted.indexOf(String(v).trim().toLowerCase()) !== -1);
}

/** Server-side check of configured required fields and value formats. */
function validateRequired_(sectionKey, obj, rowLabel, customOnly) {
  const sectionAttrs = getActiveAttributes_().filter(a => a.sectionKey === sectionKey);
  const where = rowLabel ? ' (' + rowLabel + ')' : '';
  sectionAttrs
    .filter(a => !customOnly || a.system !== 'Y')
    .filter(a => a.type !== 'readonly' && isAttrApplicable_(a, sectionAttrs, obj))
    .forEach(a => {
      const v = valueOf_(a, obj);
      const empty = v === undefined || v === null || (Array.isArray(v) ? !v.length : String(v).trim() === '') ||
        (a.type === 'checkbox' && !(v === true || /^(yes|y|true|1)$/i.test(String(v))));
      if (a.required === 'Y' && empty) throw new Error(a.label + ' is required' + where + '.');
      if (empty) return;
      const driver = a.type === 'select' ? cascadeDriver_(a, sectionAttrs) : null;
      if (driver) {
        const msg = cascadeError_(a.listId, String(v).trim(), String(valueOf_(driver, obj) || '').trim(), a.label);
        if (msg) throw new Error(msg + where);
      }
      if (a.system === 'Y') return;
      const sv = String(v).trim();
      if (a.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sv)) throw new Error(a.label + ' must be a valid email address' + where + '.');
      if (a.type === 'phone' && !/^\+?[0-9 ()-]{7,20}$/.test(sv)) throw new Error(a.label + ' must be a valid phone number' + where + '.');
      if ((a.type === 'url' || a.type === 'file') && !/^https?:\/\/\S+$/i.test(sv)) throw new Error(a.label + ' must be a valid link (https://…)' + where + '.');
      if ((a.type === 'number' || a.type === 'currency') && isNaN(Number(sv.replace(/,/g, '')))) throw new Error(a.label + ' must be a number' + where + '.');
      if (a.type === 'select' && a.listId) {
        const allowed = getListValues_(a.listId, []);
        if (allowed.length && allowed.indexOf(sv) === -1) throw new Error(a.label + ': "' + sv + '" is not in the dropdown list' + where + '.');
      }
    });
}

/* =========================================================================
 * File-upload attributes → Google Drive
 * ========================================================================= */

function getUploadFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('UPLOAD_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* recreate */ }
  }
  const folder = DriveApp.createFolder('BFM Portal Uploads');
  props.setProperty('UPLOAD_FOLDER_ID', folder.getId());
  return folder;
}

function uploadAttachment(token, fileName, mimeType, base64Data) {
  const user = requireAnyPermission_(token, ['PURCHASE_CREATE', 'PURCHASE_EDIT', 'PROC_UPDATE', 'PAY_UPDATE']);
  const name = String(fileName || 'attachment').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
  const bytes = Utilities.base64Decode(String(base64Data || ''));
  if (!bytes.length) throw new Error('The file is empty.');
  if (bytes.length > MAX_UPLOAD_MB * 1024 * 1024) throw new Error('Files must be ' + MAX_UPLOAD_MB + ' MB or smaller.');
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
  const blob = Utilities.newBlob(bytes, String(mimeType || 'application/octet-stream'), stamp + '_' + name);
  const file = getUploadFolder_().createFile(blob);
  file.setDescription('Uploaded via BFM Portal by ' + user.email);
  try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* personal account: stays private */ }
  audit_(user.email, 'FILE_UPLOADED', file.getName(), file.getUrl());
  return { url: file.getUrl(), name: file.getName() };
}

/** Writes custom values (from the given sections) into numRows rows starting at startRow. */
function writeCustomValues_(tracker, startRow, numRows, sectionKeys, customObj) {
  if (!customObj || typeof customObj !== 'object') return;
  const attrs = getActiveAttributes_().filter(a => a.system !== 'Y' && sectionKeys.indexOf(a.sectionKey) !== -1 &&
    Object.prototype.hasOwnProperty.call(customObj, a.fieldKey));
  if (!attrs.length) return;
  let map = getCustomColumnMap_(tracker);
  if (attrs.some(a => !map[a.fieldKey])) map = syncCustomColumns_(tracker);
  attrs.forEach(a => {
    const val = normalizeCustomValue_(a, customObj[a.fieldKey]);
    const block = [];
    for (let i = 0; i < numRows; i++) block.push([val]);
    tracker.getRange(startRow, map[a.fieldKey], numRows, 1).setValues(block);
  });
}

/* =========================================================================
 * Utilities
 * ========================================================================= */

function parseAmt_(val) {
  if (typeof val === 'number') return isFinite(val) ? Math.round(val * 100) / 100 : 0;
  if (val === null || val === undefined) return 0;
  const num = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function formatDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return Utilities.formatDate(parsed, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return str;
}

function formatTimestampStr_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  }
  return String(val).trim();
}

function computeLineAmounts_(grossAmt, gstPct, gstAmtInput, advanceAdj) {
  const gross = parseAmt_(grossAmt);
  const pct = parseAmt_(gstPct);
  const adv = parseAmt_(advanceAdj);
  const gst = (gstAmtInput !== undefined && gstAmtInput !== null && String(gstAmtInput).trim() !== '')
    ? parseAmt_(gstAmtInput)
    : Math.round(((gross * pct) / 100) * 100) / 100;
  const grossTotal = Math.round((gross + gst) * 100) / 100;
  const netPayable = Math.max(0, Math.round((grossTotal - adv) * 100) / 100);
  return { gross, pct, gst, grossTotal, adv, netPayable };
}

function derivePaymentStatus_(procStatus, amountPaid, payableAmt, existingStatus, requestedStatus) {
  const paid = parseAmt_(amountPaid);
  const payable = parseAmt_(payableAmt);
  const pStatus = String(procStatus || '').trim();
  const curStatus = String(existingStatus || '').trim();
  const reqStatus = String(requestedStatus || '').trim();

  if (payable > 0 && paid >= payable - 0.01) return 'Fully Paid';
  if (paid > 0) return 'Partially Paid';
  if (pStatus === 'Query Raised') return 'Hold';
  if (pStatus === 'Voucher Accounted') return 'Received for Payment';
  if (pStatus === 'Submitted to Finance' && (!curStatus || curStatus === 'Pending for payment')) return 'Pending for payment';
  const payList = paymentStatuses_();
  if (payList.indexOf(reqStatus) !== -1) return reqStatus;
  if (payList.indexOf(curStatus) !== -1) return curStatus;
  return 'Pending for payment';
}

/* ---------- BFM Memo No: running 7-digit sequence (0002501, 0002502, …) ---------- */
const MEMO_NO_KEY = 'memoNo';
const MEMO_SEQ_PROP = 'MEMO_SEQ_NEXT';
const MEMO_SEQ_START = 2501;
const MEMO_NO_DIGITS = 7;

function formatMemoNo_(v) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  return /^\d+$/.test(s) ? s.padStart(MEMO_NO_DIGITS, '0') : s;
}
function memoNoColumn_(tracker) {
  let map = getCustomColumnMap_(tracker);
  if (!map[MEMO_NO_KEY]) map = syncCustomColumns_(tracker);
  return map[MEMO_NO_KEY] || 0;
}
/** Highest memo number already used in the tracker (0 if none). */
function maxMemoNoUsed_(tracker) {
  const col = getCustomColumnMap_(tracker)[MEMO_NO_KEY];
  const last = tracker.getLastRow();
  if (!col || last < 2) return 0;
  return tracker.getRange(2, col, last - 1, 1).getValues()
    .reduce((m, r) => Math.max(m, parseInt(String(r[0] || '').replace(/\D/g, ''), 10) || 0), 0);
}
/** The next memo number that will be issued (does not reserve it). */
function peekNextMemoNo_(tracker) {
  const prop = parseInt(PropertiesService.getScriptProperties().getProperty(MEMO_SEQ_PROP), 10) || MEMO_SEQ_START;
  return Math.max(prop, maxMemoNoUsed_(tracker) + 1);
}
/** Reserves and returns the next memo number. Call while holding the script lock. */
function issueMemoNo_(tracker) {
  const n = peekNextMemoNo_(tracker);
  PropertiesService.getScriptProperties().setProperty(MEMO_SEQ_PROP, String(n + 1));
  return formatMemoNo_(n);
}
function writeMemoNo_(tracker, startRow, numRows, memoNo) {
  const col = memoNoColumn_(tracker);
  if (!col || !memoNo) return;
  const block = [];
  for (let i = 0; i < numRows; i++) block.push([memoNo]);
  tracker.getRange(startRow, col, numRows, 1).setNumberFormat('@').setValues(block);
}

/** Admin: see or change the next BFM Memo No. */
function getMemoNoSequence(token) {
  requirePermission_(token, 'ADMIN_ATTRIBUTES');
  ensureSheetsInitialized_();
  const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
  const used = maxMemoNoUsed_(tracker);
  return { next: formatMemoNo_(peekNextMemoNo_(tracker)), lastUsed: used ? formatMemoNo_(used) : '', start: formatMemoNo_(MEMO_SEQ_START) };
}
function setMemoNoSequence(token, next) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  const n = parseInt(String(next || '').replace(/\D/g, ''), 10);
  if (!n || n < 1 || n > 9999999) throw new Error('Enter a number between 1 and 9999999.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const used = maxMemoNoUsed_(tracker);
    if (n <= used) throw new Error('Memo No ' + formatMemoNo_(used) + ' is already used. The next number must be higher.');
    PropertiesService.getScriptProperties().setProperty(MEMO_SEQ_PROP, String(n));
    audit_(user.email, 'MEMO_SEQUENCE_SET', 'BFM Memo No', 'Next number: ' + formatMemoNo_(n));
    return { next: formatMemoNo_(n) };
  } finally {
    lock.releaseLock();
  }
}

function generateNextBfmNumber_(trackerSheet, bfmDateStr) {
  const dateObj = bfmDateStr ? new Date(bfmDateStr) : new Date();
  const validDate = isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const prefix = 'BFM-' + Utilities.formatDate(validDate, Session.getScriptTimeZone(), 'yyyyMM') + '-';
  const lastRow = trackerSheet.getLastRow();
  let maxSeq = 0;
  if (lastRow > 1) {
    trackerSheet.getRange(2, 1, lastRow - 1, 1).getValues().forEach(r => {
      const code = String(r[0] || '').trim();
      if (code.indexOf(prefix) === 0) {
        const seq = parseInt(code.split('-').pop(), 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    });
  }
  return prefix + String(maxSeq + 1).padStart(4, '0');
}

function extractLastProcessedBy_(summaryStr) {
  const m = String(summaryStr || '').match(/Last Processed By:\s*([^|]+)$/i);
  return m ? m[1].trim() : '';
}

/* =========================================================================
 * 1. Purchase memo entry
 * ========================================================================= */

function submitMemo(token, payload) {
  return submitMemoInternal_(requirePermission_(token, 'PURCHASE_CREATE'), payload, {});
}

function submitMemoInternal_(user, payload, opts) {
  payload = payload || {};
  opts = opts || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    ensureSheetsInitialized_();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tracker = ss.getSheetByName(SHEET_TRACKER);

    const bfmDate = formatDateIso_(payload.bfmDate) || formatDateIso_(new Date());
    const submittedBy = String(payload.submittedBy || user.name || user.email).trim();
    const school = String(payload.school || '').trim();
    const indentingDept = String(payload.indentingDept || '').trim();
    const budgetDept = String(payload.budgetDept || '').trim();
    const budgetRefNo = String(payload.budgetRefNo || '').trim();
    const category = String(payload.category || '').trim();
    const supplierName = String(payload.supplierName || '').trim();
    const supplierGstin = String(payload.supplierGstin || '').trim().toUpperCase();
    const poNo = String(payload.poNo || '').trim();
    const poDate = formatDateIso_(payload.poDate);
    const purchaseRemarks = String(payload.purchaseRemarks || '').trim();

    validateRequired_('PUR_MEMO_HEADER', Object.assign({}, payload, { bfmDate: bfmDate, submittedBy: submittedBy }));

    const items = Array.isArray(payload.items) ? payload.items : [];
    const validItems = items.filter(it => String(it.invoiceNo || '').trim() !== '' || parseAmt_(it.grossAmount) > 0);
    if (validItems.length === 0) throw new Error('At least one bill / invoice row is required.');

    const bfmNo = generateNextBfmNumber_(tracker, bfmDate);
    const memoNo = issueMemoNo_(tracker);
    const rowsToAppend = [];

    validItems.forEach((it, i) => {
      // Invoice No may be hidden or optional in Master Configuration: generate one when blank
      const invoiceNo = String(it.invoiceNo || '').trim() || (bfmNo + '/' + (i + 1));
      it.invoiceNo = invoiceNo;
      validateRequired_('PUR_LINE_ITEMS', it, 'invoice row #' + (i + 1));
      const calc = computeLineAmounts_(it.grossAmount, it.gstPct, it.gstAmount, it.advanceAdj);
      rowsToAppend.push([
        bfmNo, bfmDate, safeText_(submittedBy), safeText_(indentingDept), safeText_(budgetDept), safeText_(budgetRefNo),
        safeText_(school), safeText_(category), safeText_(supplierName), safeText_(supplierGstin), safeText_(poNo), poDate,
        safeText_(invoiceNo), formatDateIso_(it.invoiceDate),
        calc.gross, calc.pct, calc.gst, calc.grossTotal, calc.adv, calc.netPayable,
        safeText_(it.remarks || purchaseRemarks || ''),
        'Submitted to Finance', '', '', '', '', 'Pending for payment', '', '', 0
      ]);
    });

    const startRow = tracker.getLastRow() + 1;
    tracker.getRange(startRow, 1, rowsToAppend.length, TRACKER_HEADERS.length).setValues(rowsToAppend);
    writeMemoNo_(tracker, startRow, rowsToAppend.length, memoNo);
    writeCustomValues_(tracker, startRow, rowsToAppend.length, ['PUR_MEMO_HEADER'], payload.custom);
    validItems.forEach((it, i) => writeCustomValues_(tracker, startRow + i, 1, ['PUR_LINE_ITEMS'], it.custom));

    const totalNet = rowsToAppend.reduce((s, r) => s + parseAmt_(r[19]), 0);
    audit_(user.email, opts.silent ? 'BFM_IMPORTED' : 'BFM_SUBMITTED', bfmNo, 'Memo No ' + memoNo + ' | ' + supplierName + ' | ' + rowsToAppend.length + ' invoice(s) | Net ₹' + totalNet.toFixed(2));

    if (FINANCE_NOTIFY_EMAIL && !opts.silent) {
      try {
        MailApp.sendEmail({
          to: FINANCE_NOTIFY_EMAIL,
          subject: 'New BFM Submitted: ' + bfmNo + ' (' + supplierName + ')',
          body:
            'A new Bill Forwarding Memo has been submitted.\n\n' +
            'BFM No: ' + bfmNo + '\nBFM Memo No: ' + memoNo + '\nBFM Date: ' + bfmDate + '\nSubmitted By: ' + submittedBy + ' (' + user.email + ')\n' +
            'School / Unit: ' + school + '\nIndenting Dept: ' + indentingDept + '\nBudget Dept: ' + budgetDept + '\n' +
            'Budget Ref No: ' + (budgetRefNo || '-') + '\nSupplier: ' + supplierName + '\n' +
            'Invoices Count: ' + rowsToAppend.length + '\nTotal Net Payable: ₹' + totalNet.toFixed(2) + '\n\n' +
            'Open portal: ' + ScriptApp.getService().getUrl()
        });
      } catch (mailErr) {
        Logger.log('Email notification error: ' + mailErr);
      }
    }

    return { success: true, bfmNo: bfmNo, memoNo: memoNo, bfmDate: bfmDate, rowCount: rowsToAppend.length, startRow: startRow };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * Search (all three teams)
 * ========================================================================= */

function searchBillsForWorkflow(token, query, procFilter, payFilter) {
  requireAnyPermission_(token, ['PURCHASE_VIEW', 'PROC_VIEW', 'PAY_VIEW']);
  ensureSheetsInitialized_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tracker = ss.getSheetByName(SHEET_TRACKER);
  const payLogSheet = ss.getSheetByName(SHEET_PAYMENT_LOG);

  const lastRow = tracker.getLastRow();
  if (lastRow < 2) return [];

  const q = String(query || '').trim().toLowerCase();
  const pFilt = String(procFilter || '').trim();
  const payFilt = String(payFilter || '').trim();

  const width = Math.max(tracker.getLastColumn(), TRACKER_HEADERS.length);
  const trackerVals = tracker.getRange(2, 1, lastRow - 1, width).getValues();
  const customMap = getCustomColumnMap_(tracker);
  const activeCustom = getActiveAttributes_().filter(a => a.system !== 'Y' && customMap[a.fieldKey]);

  const tranchesByRow = {};
  const tranchesByKey = {};
  const logLastRow = payLogSheet ? payLogSheet.getLastRow() : 0;
  if (logLastRow > 1) {
    const logVals = payLogSheet.getRange(2, 1, logLastRow - 1, PAYMENT_LOG_HEADERS.length).getValues();
    logVals.forEach(lv => {
      const rRef = Number(lv[0]);
      const lBfm = String(lv[1] || '').trim();
      const lInv = String(lv[2] || '').trim();
      if (!rRef && !lBfm) return;
      const tObj = {
        rowRef: rRef, bfmNo: lBfm, invoiceNo: lInv, trancheNo: Number(lv[3] || 1),
        dateOfPayment: formatDateIso_(lv[4]), paymentRefNo: String(lv[5] || '').trim(),
        amountPaid: parseAmt_(lv[6]), remarks: String(lv[7] || '').trim(),
        processedBy: String(lv[8] || '').trim(), updatedAt: formatTimestampStr_(lv[9]), status: 'Paid'
      };
      if (rRef) (tranchesByRow[rRef] = tranchesByRow[rRef] || []).push(tObj);
      if (lBfm || lInv) {
        const k = lBfm + '||' + lInv;
        (tranchesByKey[k] = tranchesByKey[k] || []).push(tObj);
      }
    });
  }

  const results = [];
  trackerVals.forEach((r, idx) => {
    const rowRef = idx + 2;
    const bfmNo = String(r[0] || '').trim();
    const invoiceNo = String(r[12] || '').trim();
    const netPayable = parseAmt_(r[19]);
    const procStatus = String(r[21] || 'Submitted to Finance').trim();
    const amountPaid = parseAmt_(r[29]);
    const paymentStatus = derivePaymentStatus_(procStatus, amountPaid, netPayable, String(r[26] || '').trim(), '');
    const paymentRefSummary = String(r[28] || '').trim();
    const rowTranches = (tranchesByRow[rowRef] && tranchesByRow[rowRef].length)
      ? tranchesByRow[rowRef] : (tranchesByKey[bfmNo + '||' + invoiceNo] || []);
    const latestTranche = rowTranches.length ? rowTranches[rowTranches.length - 1] : null;
    const paymentProcessedBy = latestTranche && latestTranche.processedBy
      ? latestTranche.processedBy : extractLastProcessedBy_(paymentRefSummary);

    if (pFilt && procStatus !== pFilt) return;
    if (payFilt && paymentStatus !== payFilt) return;

    const memoNo = customMap[MEMO_NO_KEY] ? formatMemoNo_(r[customMap[MEMO_NO_KEY] - 1]) : '';
    const custom = {};
    activeCustom.forEach(a => {
      const v = r[customMap[a.fieldKey] - 1];
      custom[a.fieldKey] = a.type === 'date' ? formatDateIso_(v) : (v === null || v === undefined ? '' : v);
    });

    const bill = {
      rowRef: rowRef, bfmNo: bfmNo, memoNo: memoNo, bfmDate: formatDateIso_(r[1]), submittedBy: String(r[2] || '').trim(),
      indentingDept: String(r[3] || '').trim(), budgetDept: String(r[4] || '').trim(), budgetRefNo: String(r[5] || '').trim(),
      school: String(r[6] || '').trim(), category: String(r[7] || '').trim(), supplierName: String(r[8] || '').trim(),
      supplierGstin: String(r[9] || '').trim(), poNo: String(r[10] || '').trim(), poDate: formatDateIso_(r[11]),
      invoiceNo: invoiceNo, invoiceDate: formatDateIso_(r[13]), grossAmount: parseAmt_(r[14]), gstPct: parseAmt_(r[15]),
      gstAmount: parseAmt_(r[16]), grossTotal: parseAmt_(r[17]), advanceAdj: parseAmt_(r[18]), netPayable: netPayable,
      remarks: String(r[20] || '').trim(), procStatus: procStatus, billReceivedBy: String(r[22] || '').trim(),
      dateOfReceipt: formatDateIso_(r[23]), erpVoucherDate: formatDateIso_(r[24]), erpJvNo: String(r[25] || '').trim(),
      paymentStatus: paymentStatus, latestPaymentDate: formatDateIso_(r[27]), paymentRefSummary: paymentRefSummary,
      amountPaid: amountPaid, balanceDue: Math.max(0, Math.round((netPayable - amountPaid) * 100) / 100),
      paymentProcessedBy: paymentProcessedBy, tranches: rowTranches, custom: custom
    };

    if (q) {
      const hay = [
        bill.bfmNo, bill.bfmDate, bill.submittedBy, bill.indentingDept, bill.budgetDept, bill.budgetRefNo, bill.school,
        bill.supplierName, bill.supplierGstin, bill.poNo, bill.invoiceNo, bill.erpJvNo, bill.procStatus,
        bill.paymentStatus, bill.paymentRefSummary, bill.paymentProcessedBy
      ].concat(Object.keys(custom).map(k => custom[k])).join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return;
    }
    results.push(bill);
  });

  return results.reverse();
}

/* =========================================================================
 * Edit a submitted bill row
 * ========================================================================= */

function updatePurchaseBill(token, payload) {
  const user = requirePermission_(token, 'PURCHASE_EDIT');
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const rowRef = Number(payload.rowRef);
    if (!rowRef || rowRef < 2 || rowRef > tracker.getLastRow()) throw new Error('Invalid row reference.');

    validateRequired_('PUR_EDIT', payload);
    {
      const schoolNow = String(tracker.getRange(rowRef, 7).getValue() || '').trim();
      const bd = getActiveAttributes_().find(a => a.sectionKey === 'PUR_EDIT' && a.fieldKey === 'budgetDept');
      const msg = bd && payload.budgetDept ? cascadeError_(bd.listId, String(payload.budgetDept).trim(), schoolNow, bd.label) : '';
      if (msg) throw new Error(msg);
    }
    validateRequired_('PUR_MEMO_HEADER', payload, null, true);
    validateRequired_('PUR_LINE_ITEMS', payload, null, true);

    const existing = tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).getValues()[0];
    const calc = computeLineAmounts_(payload.grossAmount, payload.gstPct, payload.gstAmount, payload.advanceAdj);
    const pick = (key, idx) => safeText_(payload[key] !== undefined ? payload[key] : existing[idx]);

    const updated = existing.slice();
    if (payload.bfmDate) updated[1] = formatDateIso_(payload.bfmDate);
    if (payload.submittedBy) updated[2] = safeText_(payload.submittedBy);
    updated[3] = pick('indentingDept', 3);
    updated[4] = pick('budgetDept', 4);
    updated[5] = pick('budgetRefNo', 5);
    if (payload.school) updated[6] = safeText_(payload.school);
    if (payload.category) updated[7] = safeText_(payload.category);
    if (payload.supplierName) updated[8] = safeText_(payload.supplierName);
    if (payload.supplierGstin !== undefined) updated[9] = safeText_(String(payload.supplierGstin).toUpperCase());
    if (payload.poNo !== undefined) updated[10] = safeText_(payload.poNo);
    if (payload.poDate !== undefined) updated[11] = formatDateIso_(payload.poDate);       // fixed: no longer wipes PO Date
    if (payload.invoiceNo) updated[12] = safeText_(payload.invoiceNo);
    if (payload.invoiceDate !== undefined) updated[13] = formatDateIso_(payload.invoiceDate);
    updated[14] = calc.gross;
    updated[15] = calc.pct;
    updated[16] = calc.gst;
    updated[17] = calc.grossTotal;
    updated[18] = calc.adv;
    updated[19] = calc.netPayable;
    updated[20] = pick('remarks', 20);
    updated[26] = derivePaymentStatus_(String(updated[21] || '').trim(), parseAmt_(updated[29]), calc.netPayable, String(updated[26] || '').trim(), '');

    tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).setValues([updated]);
    writeCustomValues_(tracker, rowRef, 1, ['PUR_MEMO_HEADER', 'PUR_LINE_ITEMS'], payload.custom);
    audit_(user.email, 'BILL_EDITED', String(existing[0]) + ' / ' + updated[12],
      'Net payable ₹' + parseAmt_(existing[19]).toFixed(2) + ' → ₹' + calc.netPayable.toFixed(2));
    return { success: true, rowRef: rowRef };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * 2. Finance — bill processing & ERP voucher
 * ========================================================================= */

function updateBillProcessing(token, payload) {
  return updateBillProcessingInternal_(requirePermission_(token, 'PROC_UPDATE'), payload);
}

function updateBillProcessingInternal_(user, payload) {
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const rowRef = Number(payload.rowRef);
    if (!rowRef || rowRef < 2 || rowRef > tracker.getLastRow()) throw new Error('Invalid row reference.');

    const procStatus = String(payload.procStatus || '').trim();
    if (procStatuses_().indexOf(procStatus) === -1) throw new Error('Invalid bill processing status.');
    validateRequired_('PROC_UPDATE', payload);

    const billReceivedBy = String(payload.billReceivedBy || '').trim();
    const dateOfReceipt = formatDateIso_(payload.dateOfReceipt);
    const erpVoucherDate = formatDateIso_(payload.erpVoucherDate);
    const erpJvNo = String(payload.erpJvNo || '').trim();

    if (procStatus === 'Voucher Accounted' && (!erpVoucherDate || !erpJvNo)) {
      throw new Error('ERP Voucher Date and ERP JV No are mandatory when marking status as "Voucher Accounted".');
    }

    const existing = tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).getValues()[0];
    const nextPayStatus = derivePaymentStatus_(procStatus, parseAmt_(existing[29]), parseAmt_(existing[19]), String(existing[26] || '').trim(), '');

    tracker.getRange(rowRef, 22, 1, 6).setValues([[
      procStatus, safeText_(billReceivedBy), dateOfReceipt, erpVoucherDate, safeText_(erpJvNo), nextPayStatus
    ]]);
    writeCustomValues_(tracker, rowRef, 1, ['PROC_UPDATE'], payload.custom);
    audit_(user.email, 'BILL_PROCESSING_UPDATED', String(existing[0]) + ' / ' + existing[12],
      String(existing[21] || '-') + ' → ' + procStatus + (erpJvNo ? ' | JV ' + erpJvNo : ''));

    return { success: true, rowRef: rowRef, procStatus: procStatus, paymentStatus: nextPayStatus };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * 3. Finance — payments & multi-tranche UTR
 * ========================================================================= */

function updatePaymentAndUtr(token, payload) {
  const user = requirePermission_(token, 'PAY_UPDATE');
  if (!hasPerm_(user, 'PAY_DELETE')) {
    // removing an already recorded tranche needs the delete permission
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const rowRef = Number((payload || {}).rowRef);
    if (rowRef >= 2 && rowRef <= tracker.getLastRow()) {
      const cur = tracker.getRange(rowRef, 1, 1, 13).getValues()[0];
      const before = readTranchesForRow_(rowRef, String(cur[0]).trim(), String(cur[12]).trim()).map(trancheKey_);
      const after = ((payload || {}).tranches || []).filter(t => parseAmt_(t.amountPaid) > 0 || String(t.paymentRefNo || '').trim())
        .map(trancheKey_);
      if (after.length < before.length) throw new Error('ACCESS_DENIED: Your role cannot delete recorded payments. Ask a user with the "Delete recorded payments" permission.');
    }
  }
  return updatePaymentInternal_(user, payload);
}

function trancheKey_(t) {
  return String(t.paymentRefNo || '').trim().toUpperCase() + '|' + formatDateIso_(t.dateOfPayment) + '|' + parseAmt_(t.amountPaid).toFixed(2);
}

function updatePaymentInternal_(user, payload) {
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    ensureSheetsInitialized_();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tracker = ss.getSheetByName(SHEET_TRACKER);
    const payLogSheet = ss.getSheetByName(SHEET_PAYMENT_LOG);

    const rowRef = Number(payload.rowRef);
    if (!rowRef || rowRef < 2 || rowRef > tracker.getLastRow()) throw new Error('Invalid Master_Tracker row reference.');

    const processedBy = String(payload.processedBy || user.name || user.email).trim();
    validateRequired_('PAY_HEADER', { processedBy: processedBy, paymentStatus: payload.paymentStatus, custom: payload.custom });
    const incomingTranches = Array.isArray(payload.tranches) ? payload.tranches : [];

    const rowValues = tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).getValues()[0];
    const bfmNo = String(rowValues[0] || '').trim();       // always taken from the sheet, not the browser
    const invoiceNo = String(rowValues[12] || '').trim();
    const netPayable = parseAmt_(rowValues[19]);
    const procStatus = String(rowValues[21] || '').trim();
    const existingPayStatus = String(rowValues[26] || '').trim();

    let totalPaid = 0;
    let latestDate = '';
    const summaryParts = [];
    const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');

    const cleanTranches = incomingTranches
      .filter(t => parseAmt_(t.amountPaid) > 0 || String(t.paymentRefNo || '').trim() !== '')
      .map((t, idx) => {
        validateRequired_('PAY_TRANCHES', t, 'tranche #' + (idx + 1));
        const amt = parseAmt_(t.amountPaid);
        const payDate = formatDateIso_(t.dateOfPayment);
        const refNo = String(t.paymentRefNo || '').trim();
        const trancheBy = String(t.processedBy || processedBy || '').trim();
        totalPaid = Math.round((totalPaid + amt) * 100) / 100;
        if (payDate && (!latestDate || payDate >= latestDate)) latestDate = payDate;
        summaryParts.push('Tranche #' + (idx + 1) + ': ' + (refNo || 'UTR') + ' (₹' + amt.toFixed(2) +
          (payDate ? ' on ' + payDate : '') + ')' + (trancheBy ? ' [By: ' + trancheBy + ']' : ''));
        return {
          rowRef: rowRef, bfmNo: bfmNo, invoiceNo: invoiceNo, trancheNo: idx + 1, dateOfPayment: payDate,
          paymentRefNo: refNo, amountPaid: amt, remarks: String(t.remarks || '').trim(),
          processedBy: trancheBy, updatedAt: nowStr, status: 'Paid'
        };
      });

    const lastLogRow = payLogSheet.getLastRow();
    const logCols = Math.max(payLogSheet.getLastColumn(), PAYMENT_LOG_HEADERS.length);
    const existingLogs = lastLogRow > 1 ? payLogSheet.getRange(2, 1, lastLogRow - 1, logCols).getValues() : [];

    const keptLogs = existingLogs
      .filter(r => Number(r[0]) !== rowRef && !(String(r[1] || '').trim() === bfmNo && String(r[2] || '').trim() === invoiceNo))
      .map(r => [Number(r[0]), String(r[1] || ''), String(r[2] || ''), Number(r[3] || 1), formatDateIso_(r[4]),
        safeText_(r[5]), parseAmt_(r[6]), safeText_(r[7]), safeText_(r[8]), formatTimestampStr_(r[9]) || nowStr]);

    const newLogRows = cleanTranches.map(t => [t.rowRef, t.bfmNo, t.invoiceNo, t.trancheNo, t.dateOfPayment,
      safeText_(t.paymentRefNo), t.amountPaid, safeText_(t.remarks), safeText_(t.processedBy), t.updatedAt]);

    const combinedLogs = keptLogs.concat(newLogRows);
    if (lastLogRow > 1) payLogSheet.getRange(2, 1, lastLogRow - 1, logCols).clearContent();
    if (combinedLogs.length > 0) {
      payLogSheet.getRange(2, 1, combinedLogs.length, PAYMENT_LOG_HEADERS.length).setValues(combinedLogs);
    }

    const finalPaymentStatus = derivePaymentStatus_(procStatus, totalPaid, netPayable, existingPayStatus, payload.paymentStatus);
    const summaryText = summaryParts.length
      ? summaryParts.join(' ; ') + (processedBy ? ' | Last Processed By: ' + processedBy : '')
      : (processedBy ? 'Processed By: ' + processedBy : '');

    tracker.getRange(rowRef, 27, 1, 4).setValues([[finalPaymentStatus, latestDate, safeText_(summaryText), totalPaid]]);
    writeCustomValues_(tracker, rowRef, 1, ['PAY_HEADER'], payload.custom);
    audit_(user.email, 'PAYMENT_SAVED', bfmNo + ' / ' + invoiceNo,
      cleanTranches.length + ' tranche(s) | Paid ₹' + totalPaid.toFixed(2) + ' of ₹' + netPayable.toFixed(2) + ' | ' + finalPaymentStatus);

    return {
      success: true, rowRef: rowRef, paymentStatus: finalPaymentStatus, processedBy: processedBy,
      totalPaid: totalPaid, latestPaymentDate: latestDate, paymentRefSummary: summaryText,
      balanceDue: Math.max(0, Math.round((netPayable - totalPaid) * 100) / 100), tranches: cleanTranches
    };
  } finally {
    lock.releaseLock();
  }
}


/* =========================================================================
 * Import (Excel / CSV parsed in the browser, sent as row objects)
 * ========================================================================= */

const IMPORT_MAX_ROWS = 300;

function buildRowIndex_(tracker) {
  const last = tracker.getLastRow();
  const map = {};
  if (last < 2) return map;
  tracker.getRange(2, 1, last - 1, 13).getValues().forEach((r, i) => {
    const k = String(r[0] || '').trim().toUpperCase() + '||' + String(r[12] || '').trim().toUpperCase();
    if (!map[k]) map[k] = i + 2;
  });
  return map;
}

function readTranchesForRow_(rowRef, bfmNo, invoiceNo) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PAYMENT_LOG);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, PAYMENT_LOG_HEADERS.length).getValues()
    .filter(r => Number(r[0]) === rowRef || (String(r[1]).trim() === bfmNo && String(r[2]).trim() === invoiceNo))
    .map(r => ({ dateOfPayment: formatDateIso_(r[4]), paymentRefNo: String(r[5] || ''), amountPaid: parseAmt_(r[6]),
      remarks: String(r[7] || ''), processedBy: String(r[8] || '') }));
}

/**
 * module: 'purchase' | 'processing' | 'payment'
 * rows:   array of objects keyed by field key (custom values under .custom).
 *         purchase rows may carry memoGroup — rows sharing it become one BFM memo.
 *         processing / payment rows identify the bill by bfmNo + invoiceNo.
 */
function importModuleData(token, module, rows) {
  const perm = { purchase: 'PURCHASE_IMPORT', processing: 'PROC_IMPORT', payment: 'PAY_IMPORT' }[module];
  if (!perm) throw new Error('Unknown module for import.');
  const user = requirePermission_(token, perm);
  ensureSheetsInitialized_();
  rows = (Array.isArray(rows) ? rows : []).filter(r => r && typeof r === 'object');
  if (!rows.length) throw new Error('The file has no data rows.');
  if (rows.length > IMPORT_MAX_ROWS) throw new Error('Import up to ' + IMPORT_MAX_ROWS + ' rows at a time.');

  // Attributes whose import is switched off in Master Configuration are ignored.
  const impSections = { purchase: ['PUR_MEMO_HEADER', 'PUR_LINE_ITEMS'], processing: ['PROC_UPDATE'], payment: ['PAY_TRANCHES', 'PAY_HEADER'] }[module];
  const blocked = getActiveAttributes_().filter(a => impSections.indexOf(a.sectionKey) !== -1 && a.allowImport === 'N');
  rows.forEach(r => blocked.forEach(a => {
    if (a.system === 'Y') delete r[a.fieldKey];
    else if (r.custom) delete r.custom[a.fieldKey];
  }));

  const results = [];
  const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);

  if (module === 'purchase') {
    const groups = [];
    const byKey = {};
    rows.forEach((r, i) => {
      const g = String(r.memoGroup || '').trim();
      const key = g ? 'G:' + g : 'R:' + i;
      if (!byKey[key]) { byKey[key] = { label: g ? 'Memo group "' + g + '"' : 'Row ' + (i + 2), rows: [] }; groups.push(byKey[key]); }
      byKey[key].rows.push(r);
    });
    groups.forEach(g => {
      const h = g.rows[0];
      const payload = Object.assign({}, h, {
        custom: h.custom || {},
        items: g.rows.map(r => ({ invoiceNo: r.invoiceNo, invoiceDate: r.invoiceDate, grossAmount: r.grossAmount,
          gstPct: r.gstPct, gstAmount: r.gstAmount, advanceAdj: r.advanceAdj, remarks: r.purchaseRemarks, custom: r.custom || {} }))
      });
      try {
        const res = submitMemoInternal_(user, payload, { silent: true });
        results.push({ ok: true, ref: g.label, message: res.bfmNo + ' created with ' + res.rowCount + ' invoice(s)' });
      } catch (e) {
        results.push({ ok: false, ref: g.label, message: String(e.message || e) });
      }
    });
  } else {
    const index = buildRowIndex_(tracker);
    rows.forEach((r, i) => {
      const ref = 'Row ' + (i + 2) + ' (' + (r.bfmNo || '?') + ' / ' + (r.invoiceNo || '?') + ')';
      try {
        const key = String(r.bfmNo || '').trim().toUpperCase() + '||' + String(r.invoiceNo || '').trim().toUpperCase();
        const rowRef = index[key];
        if (!rowRef) throw new Error('No bill found with this BFM No and Invoice No.');
        const cur = tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).getValues()[0];
        const filled = {};
        Object.keys(r.custom || {}).forEach(k => { if (String(r.custom[k]).trim() !== '') filled[k] = r.custom[k]; });
        r.custom = filled; // blank cells keep the current value
        if (module === 'processing') {
          const pick = (k, idx, isDate) => (r[k] !== undefined && String(r[k]).trim() !== '') ? r[k] : (isDate ? formatDateIso_(cur[idx]) : cur[idx]);
          const res = updateBillProcessingInternal_(user, {
            rowRef: rowRef,
            procStatus: pick('procStatus', 21),
            billReceivedBy: pick('billReceivedBy', 22),
            dateOfReceipt: pick('dateOfReceipt', 23, true),
            erpVoucherDate: pick('erpVoucherDate', 24, true),
            erpJvNo: pick('erpJvNo', 25),
            custom: r.custom || {}
          });
          results.push({ ok: true, ref: ref, message: 'Updated → ' + res.procStatus + ' / ' + res.paymentStatus });
        } else {
          if (!(parseAmt_(r.amountPaid) > 0)) throw new Error('Amount Paid must be greater than zero.');
          const existing = readTranchesForRow_(rowRef, String(cur[0]).trim(), String(cur[12]).trim());
          const dup = existing.some(t => r.paymentRefNo && String(t.paymentRefNo).trim() === String(r.paymentRefNo).trim());
          if (dup) throw new Error('Payment Ref No ' + r.paymentRefNo + ' is already recorded for this bill.');
          const tranche = { dateOfPayment: r.dateOfPayment, paymentRefNo: r.paymentRefNo, amountPaid: r.amountPaid,
            processedBy: r.processedBy || user.name || user.email, remarks: r.remarks };
          const res = updatePaymentInternal_(user, {
            rowRef: rowRef, processedBy: r.processedBy || user.name || user.email,
            paymentStatus: '', custom: r.custom || {}, tranches: existing.concat([tranche])
          });
          results.push({ ok: true, ref: ref, message: 'Tranche added · ' + res.paymentStatus + ' · balance ₹' + res.balanceDue.toFixed(2) });
        }
      } catch (e) {
        results.push({ ok: false, ref: ref, message: String(e.message || e) });
      }
    });
  }
  const okCount = results.filter(x => x.ok).length;
  audit_(user.email, 'IMPORT_' + module.toUpperCase(), rows.length + ' row(s)', okCount + ' succeeded, ' + (results.length - okCount) + ' failed');
  return { results: results, succeeded: okCount, failed: results.length - okCount };
}

/* =========================================================================
 * Dashboards
 * ========================================================================= */

function daysBetween_(a, b) {
  const da = new Date(a), db = new Date(b);
  if (isNaN(da.getTime()) || isNaN(db.getTime())) return null;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

function groupSum_(rows, keyFn, valFn) {
  const m = {};
  rows.forEach(r => {
    const k = keyFn(r) || '(blank)';
    if (!m[k]) m[k] = { label: k, value: 0, count: 0 };
    m[k].value = Math.round((m[k].value + (valFn ? valFn(r) : 0)) * 100) / 100;
    m[k].count += 1;
  });
  return Object.keys(m).map(k => m[k]);
}

function getDashboardData(token, module, filters) {
  const perm = { purchase: 'PURCHASE_DASH', processing: 'PROC_DASH', payment: 'PAY_DASH' }[module];
  if (!perm) throw new Error('Unknown dashboard.');
  requirePermission_(token, perm);
  ensureSheetsInitialized_();
  filters = filters || {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tracker = ss.getSheetByName(SHEET_TRACKER);
  const last = tracker.getLastRow();
  const today = formatDateIso_(new Date());
  const from = formatDateIso_(filters.from);
  const to = formatDateIso_(filters.to);
  const school = String(filters.school || '').trim();

  const bills = last < 2 ? [] : tracker.getRange(2, 1, last - 1, TRACKER_HEADERS.length).getValues().map(r => {
    const net = parseAmt_(r[19]);
    const paid = parseAmt_(r[29]);
    const proc = String(r[21] || 'Submitted to Finance').trim();
    return {
      bfmNo: String(r[0] || '').trim(), bfmDate: formatDateIso_(r[1]), school: String(r[6] || '').trim(),
      budgetDept: String(r[4] || '').trim(), category: String(r[7] || '').trim(), supplier: String(r[8] || '').trim(),
      invoiceNo: String(r[12] || '').trim(), gross: parseAmt_(r[17]), net: net, proc: proc,
      receipt: formatDateIso_(r[23]), voucher: formatDateIso_(r[24]),
      payStatus: derivePaymentStatus_(proc, paid, net, String(r[26] || '').trim(), ''),
      paid: paid, balance: Math.max(0, Math.round((net - paid) * 100) / 100)
    };
  }).filter(b => b.bfmNo && (!from || b.bfmDate >= from) && (!to || b.bfmDate <= to) && (!school || b.school === school));

  const sum = (arr, f) => Math.round(arr.reduce((s, x) => s + f(x), 0) * 100) / 100;
  const month = d => (d || '').slice(0, 7);
  const sortDesc = arr => arr.sort((a, b) => b.value - a.value);
  const top = (arr, n) => sortDesc(arr).slice(0, n);
  const out = { module: module, generatedAt: formatTimestampStr_(new Date()), filters: { from: from, to: to, school: school } };

  if (module === 'purchase') {
    const memos = {};
    bills.forEach(b => { memos[b.bfmNo] = true; });
    out.kpis = [
      { label: 'BFM memos', value: Object.keys(memos).length, format: 'int' },
      { label: 'Invoices', value: bills.length, format: 'int' },
      { label: 'Gross total', value: sum(bills, b => b.gross), format: 'inr' },
      { label: 'Net payable', value: sum(bills, b => b.net), format: 'inr' },
      { label: 'Suppliers', value: Object.keys(groupSum_(bills, b => b.supplier).reduce((m, x) => (m[x.label] = 1, m), {})).length, format: 'int' }
    ];
    out.charts = [
      { id: 'monthly', title: 'Net payable submitted by month', type: 'line', unit: 'inr',
        data: groupSum_(bills, b => month(b.bfmDate), b => b.net).sort((a, b) => a.label < b.label ? -1 : 1) },
      { id: 'school', title: 'Net payable by School / Unit', type: 'hbar', unit: 'inr', data: top(groupSum_(bills, b => b.school, b => b.net), 12) },
      { id: 'category', title: 'Net payable by category', type: 'hbar', unit: 'inr', data: top(groupSum_(bills, b => b.category, b => b.net), 10) },
      { id: 'supplier', title: 'Top 10 suppliers by net payable', type: 'hbar', unit: 'inr', data: top(groupSum_(bills, b => b.supplier, b => b.net), 10) }
    ];
  } else if (module === 'processing') {
    const pending = bills.filter(b => b.proc !== 'Voucher Accounted');
    const tat = bills.filter(b => b.voucher && b.bfmDate).map(b => daysBetween_(b.bfmDate, b.voucher)).filter(d => d !== null && d >= 0);
    const ageBucket = b => {
      const d = daysBetween_(b.bfmDate, today);
      if (d === null) return '(no date)';
      return d <= 7 ? '0–7 days' : d <= 15 ? '8–15 days' : d <= 30 ? '16–30 days' : d <= 60 ? '31–60 days' : 'Over 60 days';
    };
    const ageOrder = ['0–7 days', '8–15 days', '16–30 days', '31–60 days', 'Over 60 days', '(no date)'];
    out.kpis = [
      { label: 'Bills', value: bills.length, format: 'int' },
      { label: 'Awaiting voucher', value: pending.length, format: 'int' },
      { label: 'Queries raised', value: bills.filter(b => b.proc === 'Query Raised').length, format: 'int' },
      { label: 'Vouchers accounted', value: bills.length - pending.length, format: 'int' },
      { label: 'Avg days BFM → voucher', value: tat.length ? Math.round(tat.reduce((a, b) => a + b, 0) / tat.length * 10) / 10 : 0, format: 'dec' }
    ];
    out.charts = [
      { id: 'status', title: 'Bills by processing status', type: 'hbar', unit: 'count',
        data: procStatuses_().map(s => ({ label: s, value: bills.filter(b => b.proc === s).length, count: bills.filter(b => b.proc === s).length })) },
      { id: 'ageing', title: 'Ageing of bills awaiting voucher (since BFM date)', type: 'bar', unit: 'count',
        data: ageOrder.map(a => { const c = pending.filter(b => ageBucket(b) === a).length; return { label: a, value: c, count: c }; }).filter(x => x.count || x.label !== '(no date)') },
      { id: 'monthly', title: 'Vouchers accounted by month', type: 'line', unit: 'count',
        data: groupSum_(bills.filter(b => b.voucher), b => month(b.voucher), () => 1).sort((a, b) => a.label < b.label ? -1 : 1) },
      { id: 'pendingSchool', title: 'Amount awaiting voucher by School / Unit', type: 'hbar', unit: 'inr', data: top(groupSum_(pending, b => b.school, b => b.net), 12) }
    ];
  } else {
    const logSh = ss.getSheetByName(SHEET_PAYMENT_LOG);
    const logLast = logSh.getLastRow();
    const inScope = {};
    bills.forEach(b => { inScope[b.bfmNo + '||' + b.invoiceNo] = true; });
    const tranches = logLast < 2 ? [] : logSh.getRange(2, 1, logLast - 1, PAYMENT_LOG_HEADERS.length).getValues()
      .map(r => ({ key: String(r[1]).trim() + '||' + String(r[2]).trim(), date: formatDateIso_(r[4]), amt: parseAmt_(r[6]) }))
      .filter(t => inScope[t.key]);
    const outstanding = bills.filter(b => b.balance > 0);
    out.kpis = [
      { label: 'Net payable', value: sum(bills, b => b.net), format: 'inr' },
      { label: 'Paid', value: sum(bills, b => b.paid), format: 'inr' },
      { label: 'Outstanding', value: sum(bills, b => b.balance), format: 'inr' },
      { label: 'Fully paid bills', value: bills.filter(b => b.payStatus === 'Fully Paid').length, format: 'int' },
      { label: 'Bills on hold', value: bills.filter(b => b.payStatus === 'Hold').length, format: 'int' }
    ];
    out.charts = [
      { id: 'monthly', title: 'Payments released by month', type: 'line', unit: 'inr',
        data: groupSum_(tranches.filter(t => t.date), t => month(t.date), t => t.amt).sort((a, b) => a.label < b.label ? -1 : 1) },
      { id: 'status', title: 'Net payable by payment status', type: 'hbar', unit: 'inr',
        data: paymentStatuses_().map(s => { const sel = bills.filter(b => b.payStatus === s); return { label: s, value: sum(sel, b => b.net), count: sel.length }; }) },
      { id: 'readyToPay', title: 'Outstanding by School / Unit', type: 'hbar', unit: 'inr', data: top(groupSum_(outstanding, b => b.school, b => b.balance), 12) },
      { id: 'supplier', title: 'Top 10 suppliers by outstanding balance', type: 'hbar', unit: 'inr', data: top(groupSum_(outstanding, b => b.supplier, b => b.balance), 10) }
    ];
  }
  return out;
}

/* =========================================================================
 * BFM register: modify a whole BFM, delete BFMs / bill rows (archived first)
 * ========================================================================= */

function findRowsByBfm_(tracker, bfmNo) {
  const last = tracker.getLastRow();
  const key = String(bfmNo || '').trim();
  if (last < 2 || !key) return [];
  return tracker.getRange(2, 1, last - 1, TRACKER_HEADERS.length).getValues()
    .map((vals, i) => ({ rowRef: i + 2, vals: vals }))
    .filter(r => String(r.vals[0]).trim() === key);
}

function rowHasPayments_(rowRef, vals) {
  if (parseAmt_(vals[29]) > 0) return true;
  return readTranchesForRow_(rowRef, String(vals[0]).trim(), String(vals[12]).trim()).some(t => t.amountPaid > 0);
}

/** Copies rows to Deleted_Bills, deletes them, and re-points Payment_Log row references. */
function deleteTrackerRows_(rowRefs, user, reason) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tracker = ss.getSheetByName(SHEET_TRACKER);
  const arch = ss.getSheetByName(SHEET_DELETED);
  const width = Math.max(tracker.getLastColumn(), TRACKER_HEADERS.length);
  const hdr = tracker.getRange(1, 1, 1, width).getValues()[0];
  const refs = Array.from(new Set(rowRefs.map(Number))).filter(r => r >= 2).sort((a, b) => b - a);
  refs.forEach(r => {
    const vals = tracker.getRange(r, 1, 1, width).getValues()[0];
    const obj = {};
    hdr.forEach((h, i) => { if (h) obj[h] = vals[i] instanceof Date ? formatDateIso_(vals[i]) : vals[i]; });
    arch.appendRow([new Date(), user.email, safeText_(reason || ''), String(vals[0]), safeText_(vals[12]), parseAmt_(vals[19]), JSON.stringify(obj)]);
    tracker.deleteRow(r);
  });
  // Payment_Log keeps a row reference: drop entries of deleted rows, shift the rest up
  const log = ss.getSheetByName(SHEET_PAYMENT_LOG);
  const last = log.getLastRow();
  if (last > 1 && refs.length) {
    const vals = log.getRange(2, 1, last - 1, PAYMENT_LOG_HEADERS.length).getValues();
    const kept = vals.filter(v => refs.indexOf(Number(v[0])) === -1).map(v => {
      const rr = Number(v[0]);
      const shift = refs.filter(d => d < rr).length;
      const out = v.slice();
      out[0] = rr ? rr - shift : v[0];
      return out;
    });
    log.getRange(2, 1, last - 1, PAYMENT_LOG_HEADERS.length).clearContent();
    if (kept.length) log.getRange(2, 1, kept.length, PAYMENT_LOG_HEADERS.length).setValues(kept);
  }
  return refs.length;
}

function deleteBillRow(token, rowRef, reason) {
  const user = requirePermission_(token, 'PURCHASE_DELETE');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    rowRef = Number(rowRef);
    if (!rowRef || rowRef < 2 || rowRef > tracker.getLastRow()) throw new Error('Invalid row reference.');
    const vals = tracker.getRange(rowRef, 1, 1, TRACKER_HEADERS.length).getValues()[0];
    if (rowHasPayments_(rowRef, vals)) throw new Error('Invoice ' + vals[12] + ' already has payments recorded. Delete its payments under Payment & UTR first.');
    if (!String(reason || '').trim()) throw new Error('Please give a reason for deleting.');
    deleteTrackerRows_([rowRef], user, reason);
    audit_(user.email, 'BILL_DELETED', vals[0] + ' / ' + vals[12], 'Reason: ' + reason + ' | Net ₹' + parseAmt_(vals[19]).toFixed(2));
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteBfm(token, bfmNo, reason) {
  const user = requirePermission_(token, 'PURCHASE_DELETE');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const rows = findRowsByBfm_(tracker, bfmNo);
    if (!rows.length) throw new Error('BFM ' + bfmNo + ' not found.');
    const paid = rows.filter(r => rowHasPayments_(r.rowRef, r.vals));
    if (paid.length) throw new Error(bfmNo + ' has payments recorded (' + paid.map(r => r.vals[12]).join(', ') + '). Delete those payments under Payment & UTR first.');
    if (!String(reason || '').trim()) throw new Error('Please give a reason for deleting.');
    const total = rows.reduce((s, r) => s + parseAmt_(r.vals[19]), 0);
    deleteTrackerRows_(rows.map(r => r.rowRef), user, reason);
    audit_(user.email, 'BFM_DELETED', bfmNo, rows.length + ' invoice(s) | Net ₹' + total.toFixed(2) + ' | Reason: ' + reason);
    return { success: true, deleted: rows.length };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Modify a whole BFM: header fields apply to every invoice row; items with rowRef are updated,
 * items without rowRef are added under the same BFM No, rows left out are deleted (archived).
 */
function updateBfm(token, bfmNo, payload) {
  const user = requirePermission_(token, 'PURCHASE_EDIT');
  payload = payload || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const rows = findRowsByBfm_(tracker, bfmNo);
    if (!rows.length) throw new Error('BFM ' + bfmNo + ' not found.');

    const h = {
      bfmDate: formatDateIso_(payload.bfmDate) || formatDateIso_(rows[0].vals[1]),
      submittedBy: String(payload.submittedBy || rows[0].vals[2] || user.name).trim(),
      school: String(payload.school || '').trim(),
      indentingDept: String(payload.indentingDept || '').trim(),
      budgetDept: String(payload.budgetDept || '').trim(),
      budgetRefNo: String(payload.budgetRefNo || '').trim(),
      category: String(payload.category || '').trim(),
      supplierName: String(payload.supplierName || '').trim(),
      supplierGstin: String(payload.supplierGstin || '').trim().toUpperCase(),
      poNo: String(payload.poNo || '').trim(),
      poDate: formatDateIso_(payload.poDate),
      purchaseRemarks: String(payload.purchaseRemarks || '').trim()
    };
    validateRequired_('PUR_MEMO_HEADER', Object.assign({}, payload, h));

    const items = (Array.isArray(payload.items) ? payload.items : [])
      .filter(it => String(it.invoiceNo || '').trim() !== '' || parseAmt_(it.grossAmount) > 0 || it.rowRef);
    if (!items.length) throw new Error('At least one bill / invoice row is required. To remove the whole BFM, use Delete.');
    items.forEach((it, i) => validateRequired_('PUR_LINE_ITEMS', it, 'invoice row #' + (i + 1)));

    const own = rows.map(r => r.rowRef);
    const kept = items.filter(it => own.indexOf(Number(it.rowRef)) !== -1);
    const removed = rows.filter(r => !kept.some(k => Number(k.rowRef) === r.rowRef));
    if (removed.length) {
      if (!hasPerm_(user, 'PURCHASE_DELETE')) throw new Error('ACCESS_DENIED: Removing invoice rows needs the "Delete BFMs and bill rows" permission.');
      const paid = removed.filter(r => rowHasPayments_(r.rowRef, r.vals));
      if (paid.length) throw new Error('Invoice ' + paid.map(r => r.vals[12]).join(', ') + ' has payments recorded and cannot be removed.');
    }

    const headerCols = r => {
      r[1] = h.bfmDate; r[2] = safeText_(h.submittedBy); r[3] = safeText_(h.indentingDept); r[4] = safeText_(h.budgetDept);
      r[5] = safeText_(h.budgetRefNo); r[6] = safeText_(h.school); r[7] = safeText_(h.category); r[8] = safeText_(h.supplierName);
      r[9] = safeText_(h.supplierGstin); r[10] = safeText_(h.poNo); r[11] = h.poDate;
    };
    const lineCols = (r, it, idx) => {
      const calc = computeLineAmounts_(it.grossAmount, it.gstPct, it.gstAmount, it.advanceAdj);
      r[12] = safeText_(String(it.invoiceNo || '').trim() || (bfmNo + '/' + (idx + 1)));
      r[13] = formatDateIso_(it.invoiceDate);
      r[14] = calc.gross; r[15] = calc.pct; r[16] = calc.gst; r[17] = calc.grossTotal; r[18] = calc.adv; r[19] = calc.netPayable;
      r[20] = safeText_(it.remarks !== undefined ? it.remarks : (r[20] || h.purchaseRemarks));
      r[26] = derivePaymentStatus_(String(r[21] || '').trim(), parseAmt_(r[29]), calc.netPayable, String(r[26] || '').trim(), '');
    };

    items.forEach((it, idx) => {
      const ref = Number(it.rowRef);
      if (own.indexOf(ref) === -1) return;
      const r = rows.find(x => x.rowRef === ref).vals.slice();
      headerCols(r);
      lineCols(r, it, idx);
      tracker.getRange(ref, 1, 1, TRACKER_HEADERS.length).setValues([r]);
      writeCustomValues_(tracker, ref, 1, ['PUR_MEMO_HEADER'], payload.custom);
      writeCustomValues_(tracker, ref, 1, ['PUR_LINE_ITEMS'], it.custom);
    });

    const added = items.map((it, idx) => ({ it: it, idx: idx })).filter(x => own.indexOf(Number(x.it.rowRef)) === -1);
    if (added.length) {
      const start = tracker.getLastRow() + 1;
      const newRows = added.map(x => {
        const r = new Array(TRACKER_HEADERS.length).fill('');
        r[0] = bfmNo; r[21] = 'Submitted to Finance'; r[26] = 'Pending for payment'; r[29] = 0;
        headerCols(r); lineCols(r, x.it, x.idx);
        return r;
      });
      tracker.getRange(start, 1, newRows.length, TRACKER_HEADERS.length).setValues(newRows);
      const memoCol = getCustomColumnMap_(tracker)[MEMO_NO_KEY];
      const memoNo = memoCol ? formatMemoNo_(tracker.getRange(rows[0].rowRef, memoCol).getValue()) : '';
      if (memoNo) writeMemoNo_(tracker, start, newRows.length, memoNo);
      added.forEach((x, i) => {
        writeCustomValues_(tracker, start + i, 1, ['PUR_MEMO_HEADER'], payload.custom);
        writeCustomValues_(tracker, start + i, 1, ['PUR_LINE_ITEMS'], x.it.custom);
      });
    }
    if (removed.length) deleteTrackerRows_(removed.map(r => r.rowRef), user, 'Removed while modifying ' + bfmNo);

    audit_(user.email, 'BFM_MODIFIED', bfmNo, kept.length + ' updated, ' + added.length + ' added, ' + removed.length + ' removed');
    return { success: true, bfmNo: bfmNo, updated: kept.length, added: added.length, removed: removed.length };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * BFM payments: one payment (UTR) can cover several invoices of a BFM,
 * and a BFM can be paid in many payments.
 * ========================================================================= */

function paymentTxnKey_(t) {
  return String(t.paymentRefNo || '').trim().toUpperCase() + '|' + formatDateIso_(t.dateOfPayment);
}

/**
 * p = { bfmNo, dateOfPayment, paymentRefNo, processedBy, remarks,
 *       allocations: [{ rowRef, amount }], original: { paymentRefNo, dateOfPayment } (when modifying) }
 */
function saveBfmPayment(token, p) {
  const user = requirePermission_(token, 'PAY_UPDATE');
  p = p || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let plan;
  try {
    ensureSheetsInitialized_();
    const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
    const bfmNo = String(p.bfmNo || '').trim();
    const rows = findRowsByBfm_(tracker, bfmNo);
    if (!rows.length) throw new Error('BFM ' + bfmNo + ' not found.');
    const utr = String(p.paymentRefNo || '').trim();
    const date = formatDateIso_(p.dateOfPayment);
    const lbl = (k, fb) => { const at = getActiveAttributes_().find(x => x.sectionKey === 'PAY_TRANCHES' && x.fieldKey === k); return at ? at.label : fb; };
    if (!date) throw new Error(lbl('dateOfPayment', 'Date of Payment') + ' is required.');
    if (!utr) throw new Error(lbl('paymentRefNo', 'Payment Ref / UTR No') + ' is required.');
    const processedBy = String(p.processedBy || user.name || user.email).trim();
    const allocations = (Array.isArray(p.allocations) ? p.allocations : [])
      .map(a => ({ rowRef: Number(a.rowRef), amount: parseAmt_(a.amount) })).filter(a => a.amount > 0);
    if (!allocations.length) throw new Error('Enter the amount paid against at least one invoice.');
    allocations.forEach(a => { if (!rows.some(r => r.rowRef === a.rowRef)) throw new Error('An invoice in this payment does not belong to ' + bfmNo + '.'); });

    const origKey = p.original ? paymentTxnKey_(p.original) : '';
    const per = rows.map(r => ({ r: r, tranches: readTranchesForRow_(r.rowRef, bfmNo, String(r.vals[12]).trim()) }));
    if (per.some(x => x.tranches.some(t => String(t.paymentRefNo).trim().toUpperCase() === utr.toUpperCase() && paymentTxnKey_(t) !== origKey))) {
      throw new Error('UTR / Ref ' + utr + ' is already recorded for ' + bfmNo + '. Edit that payment instead.');
    }
    plan = [];
    per.forEach(x => {
      let list = origKey ? x.tranches.filter(t => paymentTxnKey_(t) !== origKey) : x.tranches.slice();
      const changed = list.length !== x.tranches.length;
      const al = allocations.find(a => a.rowRef === x.r.rowRef);
      if (al) list.push({ dateOfPayment: date, paymentRefNo: utr, amountPaid: al.amount, processedBy: processedBy, remarks: String(p.remarks || '').trim() });
      if (!al && !changed) return;
      const total = list.reduce((s, t) => s + parseAmt_(t.amountPaid), 0);
      const net = parseAmt_(x.r.vals[19]);
      if (total > net + 0.01) {
        throw new Error('Invoice ' + x.r.vals[12] + ': total paid ₹' + total.toFixed(2) + ' would exceed its net payable ₹' + net.toFixed(2) + '.');
      }
      list.sort((a, b) => String(a.dateOfPayment).localeCompare(String(b.dateOfPayment)));
      plan.push({ rowRef: x.r.rowRef, tranches: list });
    });
  } finally {
    lock.releaseLock();
  }
  const results = plan.map(x => updatePaymentInternal_(user, { rowRef: x.rowRef, processedBy: String(p.processedBy || user.name || user.email).trim(), paymentStatus: '', tranches: x.tranches }));
  const amount = (p.allocations || []).reduce((s, a) => s + parseAmt_(a.amount), 0);
  audit_(user.email, p.original ? 'BFM_PAYMENT_MODIFIED' : 'BFM_PAYMENT_RECORDED', p.bfmNo,
    'UTR ' + p.paymentRefNo + ' | ' + formatDateIso_(p.dateOfPayment) + ' | ₹' + amount.toFixed(2) + ' over ' + plan.length + ' invoice(s)');
  return { success: true, invoices: results.length };
}

function deleteBfmPayment(token, bfmNo, original) {
  const user = requirePermission_(token, 'PAY_DELETE');
  const key = paymentTxnKey_(original || {});
  const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
  const rows = findRowsByBfm_(tracker, bfmNo);
  if (!rows.length) throw new Error('BFM ' + bfmNo + ' not found.');
  let removed = 0;
  let amount = 0;
  rows.forEach(r => {
    const list = readTranchesForRow_(r.rowRef, String(bfmNo).trim(), String(r.vals[12]).trim());
    const keep = list.filter(t => paymentTxnKey_(t) !== key);
    if (keep.length === list.length) return;
    list.filter(t => paymentTxnKey_(t) === key).forEach(t => { amount += parseAmt_(t.amountPaid); });
    removed += list.length - keep.length;
    updatePaymentInternal_(user, { rowRef: r.rowRef, processedBy: user.name || user.email, paymentStatus: '', tranches: keep });
  });
  if (!removed) throw new Error('That payment was not found. It may already have been deleted.');
  audit_(user.email, 'BFM_PAYMENT_DELETED', bfmNo, 'UTR ' + (original || {}).paymentRefNo + ' | ₹' + amount.toFixed(2));
  return { success: true, removed: removed };
}
