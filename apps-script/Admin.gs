/**
 * Admin.gs — Master Configuration
 *   1. Attribute configuration: every field, organised Module ▸ Sub-Module ▸ Section.
 *   2. Master dropdowns: named option lists used by dropdown attributes.
 *
 * Sheets: Attribute_Config, Dropdown_Lists, Dropdown_Items (created automatically).
 */

const SHEET_ATTR = 'Attribute_Config';
const SHEET_DD_LISTS = 'Dropdown_Lists';
const SHEET_DD_ITEMS = 'Dropdown_Items';
const CONFIG_CACHE_KEY = 'CFG_BUNDLE_V4';

const ATTR_HEADERS = [
  'Attr ID', 'Module', 'Sub-Module', 'Section', 'Section Key', 'Field Key', 'Label', 'Type',
  'Placeholder', 'Help Text', 'Required', 'Visible', 'Position', 'Dropdown List',
  'System', 'Core', 'Status', 'Updated At', 'Updated By', 'Parent Attribute', 'Show When',
  'In BFM Register', 'Allow Import', 'Allow Export'
];

const FORCE_CORE_ATTRS = ['PAY_TRANCHES.dateOfPayment', 'PAY_TRANCHES.paymentRefNo'];

/** Custom attributes added once for the BFM print-out. */
const PRINT_ATTRS_FLAG = 'PRINT_ATTRS_V1';
const PRINT_ATTRS = [
  { k: 'cf_po_value', l: 'PO / WO Value', t: 'currency', p: 'Total order value' },
  { k: 'cf_po_description', l: 'PO / WO Description', t: 'textarea', p: 'What was ordered' },
  { k: 'cf_nature_of_order', l: 'Nature of Order', t: 'select', d: 'LST_NATURE_OF_ORDER' },
  { k: 'cf_payment_type', l: 'Payment Type', t: 'select', d: 'LST_PAYMENT_TYPES' }
];

/** Sections whose attributes can be shown as BFM Register columns. */
const REGISTER_SECTIONS = ['PUR_MEMO_HEADER', 'PUR_LINE_ITEMS', 'PROC_UPDATE', 'PAY_HEADER'];
/** Shown in the BFM Register until the admin changes the mapping. */
const DEFAULT_REGISTER_ATTRS = ['PUR_MEMO_HEADER.memoNo', 'PUR_MEMO_HEADER.bfmDate', 'PUR_MEMO_HEADER.school', 'PUR_MEMO_HEADER.indentingDept',
  'PUR_MEMO_HEADER.supplierName', 'PUR_LINE_ITEMS.netPayable', 'PROC_UPDATE.procStatus', 'PAY_HEADER.paymentStatus'];
/** Calculated BFM Register columns (not attributes). */
const REGISTER_COMPUTED = [
  { key: 'invoiceCount', label: 'Invoices' }, { key: 'paid', label: 'Amount Paid' },
  { key: 'balance', label: 'Balance Due' }, { key: 'paymentCount', label: 'Payments (UTR count)' }
];
const REGISTER_COMPUTED_DEFAULT = ['invoiceCount', 'paid'];
const REGISTER_PROP = 'BFM_REGISTER_COMPUTED';

function registerComputedEnabled_() {
  const raw = PropertiesService.getScriptProperties().getProperty(REGISTER_PROP);
  if (!raw) return REGISTER_COMPUTED_DEFAULT.slice();
  try { return JSON.parse(raw).filter(k => REGISTER_COMPUTED.some(c => c.key === k)); } catch (e) { return REGISTER_COMPUTED_DEFAULT.slice(); }
}
/** Required and core attributes must stay importable, otherwise imports could never succeed. */
function importLocked_(a) {
  return a.core === 'Y' || (a.required === 'Y' && !a.parentKey);
}
const DD_LIST_HEADERS = ['List ID', 'List Name', 'Description', 'Status', 'Updated At', 'Updated By', 'Parent List'];
const DD_ITEM_HEADERS = ['Item ID', 'List ID', 'Value', 'Position', 'Status', 'Updated At', 'Updated By', 'Parent Item'];

const CUSTOM_ATTR_TYPES = ['text', 'textarea', 'number', 'currency', 'date', 'select', 'multiselect',
  'checkbox', 'email', 'phone', 'url', 'file'];
const LIST_TYPES = ['select', 'multiselect'];
const MAX_UPLOAD_MB = 10;

/** Kept for compatibility: no dropdown is locked any more (statuses are master lists now). */
const LOCKED_OPTION_KEYS = [];

/** Status dropdowns are master lists. Their built-in values drive the payment logic, so those
 *  values cannot be renamed or deleted; new statuses can be added and all can be re-ordered. */
const PROTECTED_LIST_VALUES = {
  LST_PROC_STATUSES: () => PROC_STATUSES,
  LST_PAY_STATUSES: () => PAYMENT_STATUSES
};
/** Attributes that must stay bound to their status list. */
const FIXED_LIST_ATTRS = { procStatus: 'LST_PROC_STATUSES', paymentStatus: 'LST_PAY_STATUSES' };

/** A built-in attribute may change type only within its family, so stored data stays valid. */
const TYPE_FAMILIES = [
  ['text', 'textarea', 'select', 'email', 'phone', 'url'],
  ['number', 'currency'],
  ['date'],
  ['readonly']
];
function allowedTypesFor_(attr) {
  if (attr.system !== 'Y') return CUSTOM_ATTR_TYPES;
  if (FIXED_LIST_ATTRS[attr.fieldKey]) return ['select'];
  const seed = SYSTEM_ATTRIBUTES.find(s => s.s === attr.sectionKey && s.k === attr.fieldKey);
  const base = seed ? seed.t : attr.type;
  return TYPE_FAMILIES.find(f => f.indexOf(base) !== -1) || [base];
}

/** Where system dropdown attributes live in Master_Tracker (for rename propagation). */
const TRACKER_COL_BY_KEY = { budgetDept: 5, school: 7, category: 8 };

/** UI layout catalogue. Modules / sub-modules / sections map to screens, so they are fixed;
 *  attributes inside them are configurable. */
const ATTR_SECTIONS = [
  { key: 'PUR_MEMO_HEADER', module: 'Purchase (Directorate of Procurement)', subModule: 'Purchase Memo Entry', section: 'Memo Header & Supplier / PO Details', type: 'form', allowCustom: true },
  { key: 'PUR_LINE_ITEMS', module: 'Purchase (Directorate of Procurement)', subModule: 'Purchase Memo Entry', section: 'Invoice / Bill Line Items', type: 'table', allowCustom: true },
  { key: 'PUR_EDIT', module: 'Purchase (Directorate of Procurement)', subModule: 'Edit Submitted Bill', section: 'Edit Bill Row', type: 'form', allowCustom: false },
  { key: 'PROC_UPDATE', module: 'Finance — Bill Processing (CFAO)', subModule: 'Bill Processing & ERP', section: 'Update Bill Processing & ERP Voucher', type: 'form', allowCustom: true },
  { key: 'PAY_HEADER', module: 'Finance — Payments (CFAO)', subModule: 'Payment & UTR', section: 'Payment Details', type: 'form', allowCustom: true },
  { key: 'PAY_TRANCHES', module: 'Finance — Payments (CFAO)', subModule: 'Payment & UTR', section: 'Payment Tranche Ledger', type: 'table', allowCustom: false }
];

const DEFAULT_DROPDOWN_LISTS = [
  { id: 'LST_SCHOOLS', name: 'Schools / Units', description: 'Schools and central units of SRM University AP',
    values: () => Object.keys(SCHOOL_DEPARTMENTS).map(v => ({ value: v, parent: '' })) },
  { id: 'LST_DEPARTMENTS', name: 'Departments', description: 'Departments, grouped under their School / Unit', parentListId: 'LST_SCHOOLS',
    values: () => Object.keys(SCHOOL_DEPARTMENTS).reduce((out, sch) => out.concat(SCHOOL_DEPARTMENTS[sch].map(d => ({ value: d, parent: sch }))), []) },
  { id: 'LST_CATEGORIES', name: 'Bill Categories', description: 'Expenditure category of the bill',
    values: () => CATEGORIES.map(v => ({ value: v, parent: '' })) },
  { id: 'LST_PROC_STATUSES', name: 'Bill Processing Statuses', description: 'Finance bill processing stages. Built-in stages drive the payment logic and cannot be renamed or deleted.',
    values: () => PROC_STATUSES.map(v => ({ value: v, parent: '' })) },
  { id: 'LST_NATURE_OF_ORDER', name: 'Nature of Order', description: 'Nature of the purchase / work order (printed on the BFM)',
    values: () => ['Supply', 'Service', 'Works', 'AMC', 'Consultancy', 'Rental / Lease'].map(v => ({ value: v, parent: '' })) },
  { id: 'LST_PAYMENT_TYPES', name: 'Payment Types', description: 'Type of payment requested in the BFM (printed on the BFM)',
    values: () => ['Advance', 'Part Payment', 'Running Bill', 'Final Payment', 'Full Payment', 'Retention Release'].map(v => ({ value: v, parent: '' })) },
  { id: 'LST_PAY_STATUSES', name: 'Payment Statuses', description: 'Payment stages. Built-in stages drive the payment logic and cannot be renamed or deleted.',
    values: () => PAYMENT_STATUSES.map(v => ({ value: v, parent: '' })) }
];

// s=section, k=field key, l=label, t=type, p=placeholder, r=required, c=core (cannot hide/delete/make optional), d=dropdown list
const SYSTEM_ATTRIBUTES = [
  { s: 'PUR_MEMO_HEADER', k: 'memoNo', l: 'BFM Memo No', t: 'readonly', c: 1, first: 1,
    h: 'Auto-generated when the BFM is submitted (sequence starts at 0002501).' },
  { s: 'PUR_MEMO_HEADER', k: 'bfmDate', l: 'BFM Date', t: 'date', r: 1, c: 1 },
  { s: 'PUR_MEMO_HEADER', k: 'submittedBy', l: 'Submitted By', t: 'text', p: 'Name of indenter / buyer', r: 1, c: 1 },
  { s: 'PUR_MEMO_HEADER', k: 'school', l: 'School / Unit', t: 'select', r: 1, c: 1, d: 'LST_SCHOOLS' },
  { s: 'PUR_MEMO_HEADER', k: 'indentingDept', l: 'Indenting Dept', t: 'text', p: 'Enter indenting department manually', r: 1, c: 1 },
  { s: 'PUR_MEMO_HEADER', k: 'budgetDept', l: 'Budget Dept', t: 'select', r: 1, c: 1, d: 'LST_DEPARTMENTS', pk: 'school' },
  { s: 'PUR_MEMO_HEADER', k: 'budgetRefNo', l: 'Budget Ref No', t: 'text', p: 'e.g. CAP-2026-04' },
  { s: 'PUR_MEMO_HEADER', k: 'category', l: 'Category', t: 'select', d: 'LST_CATEGORIES' },
  { s: 'PUR_MEMO_HEADER', k: 'supplierName', l: 'Supplier Name', t: 'text', p: 'Vendor legal name', r: 1, c: 1 },
  { s: 'PUR_MEMO_HEADER', k: 'supplierGstin', l: 'Supplier GSTIN', t: 'text', p: '15-char GSTIN' },
  { s: 'PUR_MEMO_HEADER', k: 'poNo', l: 'PO / Work Order No', t: 'text', p: 'PO number' },
  { s: 'PUR_MEMO_HEADER', k: 'poDate', l: 'PO Date', t: 'date' },
  { s: 'PUR_MEMO_HEADER', k: 'purchaseRemarks', l: 'Remarks (Purchase)', t: 'text', p: 'Optional memo-level notes' },

  { s: 'PUR_LINE_ITEMS', k: 'invoiceNo', l: 'Invoice No', t: 'text', p: 'INV-001', r: 1, c: 1 },
  { s: 'PUR_LINE_ITEMS', k: 'invoiceDate', l: 'Invoice Date', t: 'date' },
  { s: 'PUR_LINE_ITEMS', k: 'grossAmount', l: 'Gross Amount', t: 'number', c: 1 },
  { s: 'PUR_LINE_ITEMS', k: 'gstPct', l: 'GST %', t: 'number' },
  { s: 'PUR_LINE_ITEMS', k: 'gstAmount', l: 'GST Amount', t: 'number' },
  { s: 'PUR_LINE_ITEMS', k: 'grossTotal', l: 'Gross Total', t: 'readonly' },
  { s: 'PUR_LINE_ITEMS', k: 'advanceAdj', l: 'Advance Adjusted', t: 'number' },
  { s: 'PUR_LINE_ITEMS', k: 'netPayable', l: 'Net Payable', t: 'readonly', c: 1 },

  { s: 'PUR_EDIT', k: 'indentingDept', l: 'Indenting Dept', t: 'text', p: 'Enter indenting department' },
  { s: 'PUR_EDIT', k: 'budgetDept', l: 'Budget Dept', t: 'select', d: 'LST_DEPARTMENTS' },
  { s: 'PUR_EDIT', k: 'budgetRefNo', l: 'Budget Ref No', t: 'text' },
  { s: 'PUR_EDIT', k: 'supplierName', l: 'Supplier Name', t: 'text', r: 1, c: 1 },
  { s: 'PUR_EDIT', k: 'invoiceNo', l: 'Invoice No', t: 'text', r: 1, c: 1 },
  { s: 'PUR_EDIT', k: 'invoiceDate', l: 'Invoice Date', t: 'date' },
  { s: 'PUR_EDIT', k: 'grossAmount', l: 'Gross Amount', t: 'number', c: 1 },
  { s: 'PUR_EDIT', k: 'gstPct', l: 'GST %', t: 'number' },
  { s: 'PUR_EDIT', k: 'advanceAdj', l: 'Advance Adjusted', t: 'number' },
  { s: 'PUR_EDIT', k: 'remarks', l: 'Remarks (Purchase)', t: 'text' },

  { s: 'PROC_UPDATE', k: 'procStatus', l: 'Finance Status Bill Processing', t: 'select', r: 1, c: 1, d: 'LST_PROC_STATUSES' },
  { s: 'PROC_UPDATE', k: 'billReceivedBy', l: 'Bill Received By', t: 'text', p: 'Name of receiver' },
  { s: 'PROC_UPDATE', k: 'dateOfReceipt', l: 'Date of Receipt', t: 'date' },
  { s: 'PROC_UPDATE', k: 'erpVoucherDate', l: 'ERP Voucher Date', t: 'date' },
  { s: 'PROC_UPDATE', k: 'erpJvNo', l: 'ERP JV No', t: 'text', p: 'Journal Voucher No' },
  { s: 'PROC_UPDATE', k: 'payPreview', l: 'Finance Status Payments (Preview)', t: 'readonly' },

  { s: 'PAY_HEADER', k: 'processedBy', l: 'Payment Processed By', t: 'text', p: 'Person processing payment', r: 1, c: 1 },
  { s: 'PAY_HEADER', k: 'paymentStatus', l: 'Finance Status Payments', t: 'select', c: 1, d: 'LST_PAY_STATUSES' },
  { s: 'PAY_HEADER', k: 'liveBalance', l: 'Live Balance Due', t: 'readonly' },

  { s: 'PAY_TRANCHES', k: 'trancheStatus', l: 'Tranche Status', t: 'readonly' },
  { s: 'PAY_TRANCHES', k: 'dateOfPayment', l: 'Date of Payment', t: 'date', r: 1, c: 1 },
  { s: 'PAY_TRANCHES', k: 'paymentRefNo', l: 'Payment Ref No', t: 'text', p: 'UTR / NEFT / Chq No', r: 1, c: 1 },
  { s: 'PAY_TRANCHES', k: 'amountPaid', l: 'Amount Paid', t: 'number', c: 1 },
  { s: 'PAY_TRANCHES', k: 'processedBy', l: 'Processed By', t: 'text', p: 'Processor name' },
  { s: 'PAY_TRANCHES', k: 'remarks', l: 'Remarks', t: 'text', p: 'Optional note' }
];

/* =========================================================================
 * Sheet setup & seeding
 * ========================================================================= */

function sectionByKey_(key) {
  return ATTR_SECTIONS.find(s => s.key === key) || null;
}

function newItemId_() {
  return 'I' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function ensureConfigSheets_(ss) {
  const now = new Date();
  let changed = false;

  // Dropdown lists
  const listSh = getOrCreateSheet_(ss, SHEET_DD_LISTS);
  syncHeadersIfNeeded_(listSh, DD_LIST_HEADERS, '#065f46');
  const itemSh = getOrCreateSheet_(ss, SHEET_DD_ITEMS);
  syncHeadersIfNeeded_(itemSh, DD_ITEM_HEADERS, '#065f46');

  const haveLists = {};
  readDropdownLists_(true).forEach(l => { haveLists[l.id] = true; });
  DEFAULT_DROPDOWN_LISTS.forEach(def => {
    if (haveLists[def.id]) return;
    listSh.appendRow([def.id, def.name, def.description, 'Active', now, 'system', def.parentListId || '']);
    const vals = def.values();
    if (vals.length) {
      const start = itemSh.getLastRow() + 1;
      itemSh.getRange(start, 1, vals.length, DD_ITEM_HEADERS.length).setValues(
        vals.map((v, i) => [newItemId_(), def.id, safeText_(v.value), i + 1, 'Active', now, 'system', safeText_(v.parent)])
      );
    }
    changed = true;
  });

  // Attributes
  const attrSh = getOrCreateSheet_(ss, SHEET_ATTR);
  syncHeadersIfNeeded_(attrSh, ATTR_HEADERS, '#065f46');
  const existing = readAttributeRows_(attrSh);
  const haveIds = {};
  const maxPos = {};
  existing.forEach(a => {
    // migration: bind built-in dropdowns that were created before their master list existed
    const seed = SYSTEM_ATTRIBUTES.find(sa => sa.s + '.' + sa.k === a.id);
    if (seed && seed.d && !a.listId && a.status === 'Active' && a.type === 'select') {
      attrSh.getRange(a.row, 14).setValue(seed.d);
      changed = true;
    }
    // migration: payment date and UTR identify a payment, so they are always mandatory
    if (seed && seed.c && a.core !== 'Y' && FORCE_CORE_ATTRS.indexOf(a.id) !== -1) {
      attrSh.getRange(a.row, 11).setValue('Y');
      attrSh.getRange(a.row, 16).setValue('Y');
      changed = true;
    }
    haveIds[a.id] = true;
    maxPos[a.sectionKey] = Math.max(maxPos[a.sectionKey] || 0, a.position);
  });
  const rows = [];
  SYSTEM_ATTRIBUTES.forEach(sa => {
    const id = sa.s + '.' + sa.k;
    if (haveIds[id]) return;
    const sec = sectionByKey_(sa.s);
    maxPos[sa.s] = (maxPos[sa.s] || 0) + 1;
    rows.push(attrToRow_({
      id: id, module: sec.module, subModule: sec.subModule, section: sec.section, sectionKey: sa.s,
      fieldKey: sa.k, label: sa.l, type: sa.t, placeholder: sa.p || '', helpText: sa.h || '',
      required: sa.r ? 'Y' : 'N', visible: 'Y', position: sa.first ? 0 : maxPos[sa.s], listId: sa.d || '',
      system: 'Y', core: sa.c ? 'Y' : 'N', status: 'Active', updatedAt: now, updatedBy: 'system',
      parentKey: sa.pk || '', showWhen: ''
    }));
  });
  // One-time: attributes printed on the BFM print-out (admins may edit or delete them afterwards)
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(PRINT_ATTRS_FLAG)) {
    const sec = sectionByKey_('PUR_MEMO_HEADER');
    PRINT_ATTRS.forEach(pa => {
      const id = 'PUR_MEMO_HEADER.' + pa.k;
      if (haveIds[id]) return;
      maxPos[sec.key] = (maxPos[sec.key] || 0) + 1;
      rows.push(attrToRow_({
        id: id, module: sec.module, subModule: sec.subModule, section: sec.section, sectionKey: sec.key,
        fieldKey: pa.k, label: pa.l, type: pa.t, placeholder: pa.p || '', helpText: '',
        required: 'N', visible: 'Y', position: maxPos[sec.key], listId: pa.d || '',
        system: 'N', core: 'N', status: 'Active', updatedAt: now, updatedBy: 'system', parentKey: '', showWhen: ''
      }));
    });
    props.setProperty(PRINT_ATTRS_FLAG, '1');
  }
  if (rows.length) {
    attrSh.getRange(attrSh.getLastRow() + 1, 1, rows.length, ATTR_HEADERS.length).setValues(rows);
    changed = true;
  }
  if (changed) invalidateConfigCache_();
  return [attrSh, listSh, itemSh];
}

/* =========================================================================
 * Read / write helpers
 * ========================================================================= */

function attrToRow_(a) {
  return [
    a.id, a.module, a.subModule, a.section, a.sectionKey, a.fieldKey, safeText_(a.label), a.type,
    safeText_(a.placeholder), safeText_(a.helpText), a.required, a.visible, a.position, a.listId || '',
    a.system, a.core, a.status, a.updatedAt || new Date(), a.updatedBy || '',
    a.parentKey || '', safeText_(a.showWhen),
    a.inRegister || '', a.allowImport || 'Y', a.allowExport || 'Y'
  ];
}

function readAttributeRows_(sh) {
  sh = sh || SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ATTR);
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, ATTR_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2,
    id: String(r[0] || '').trim(),
    module: String(r[1] || ''),
    subModule: String(r[2] || ''),
    section: String(r[3] || ''),
    sectionKey: String(r[4] || '').trim(),
    fieldKey: String(r[5] || '').trim(),
    label: String(r[6] || '').trim(),
    type: String(r[7] || 'text').trim(),
    placeholder: String(r[8] || ''),
    helpText: String(r[9] || ''),
    required: String(r[10] || 'N').trim() === 'Y' ? 'Y' : 'N',
    visible: String(r[11] || 'Y').trim() === 'N' ? 'N' : 'Y',
    position: Number(r[12]) || 0,
    listId: String(r[13] || '').trim(),
    system: String(r[14] || 'N').trim() === 'Y' ? 'Y' : 'N',
    core: String(r[15] || 'N').trim() === 'Y' ? 'Y' : 'N',
    status: String(r[16] || 'Active').trim(),
    updatedAt: fmtDateTime_(r[17]),
    updatedBy: String(r[18] || ''),
    parentKey: String(r[19] || '').trim(),
    showWhen: String(r[20] || '').trim(),
    inRegister: String(r[21] || '').trim(),
    allowImport: String(r[22] || 'Y').trim() === 'N' ? 'N' : 'Y',
    allowExport: String(r[23] || 'Y').trim() === 'N' ? 'N' : 'Y'
  })).filter(a => a.id && a.fieldKey).map(a => {
    // blank = default mapping; only BFM-related sections can be register columns
    if (REGISTER_SECTIONS.indexOf(a.sectionKey) === -1) a.inRegister = 'N';
    else if (a.inRegister !== 'Y' && a.inRegister !== 'N') a.inRegister = DEFAULT_REGISTER_ATTRS.indexOf(a.id) !== -1 ? 'Y' : 'N';
    if (importLocked_(a)) a.allowImport = 'Y';
    return a;
  });
}

function readDropdownLists_(includeDeleted) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_LISTS);
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, DD_LIST_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2,
    id: String(r[0] || '').trim(),
    name: String(r[1] || '').trim(),
    description: String(r[2] || '').trim(),
    status: String(r[3] || 'Active').trim(),
    updatedAt: fmtDateTime_(r[4]),
    updatedBy: String(r[5] || ''),
    parentListId: String(r[6] || '').trim()
  })).filter(l => l.id && (includeDeleted || l.status === 'Active'));
}

function readDropdownItems_(includeDeleted) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_ITEMS);
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, DD_ITEM_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2,
    id: String(r[0] || '').trim(),
    listId: String(r[1] || '').trim(),
    value: String(r[2] || '').trim(),
    position: Number(r[3]) || 0,
    status: String(r[4] || 'Active').trim(),
    updatedAt: fmtDateTime_(r[5]),
    updatedBy: String(r[6] || ''),
    parent: String(r[7] || '').trim()
  })).filter(it => it.id && (includeDeleted || it.status === 'Active'));
}

function invalidateConfigCache_() {
  const cache = CacheService.getScriptCache();
  cache.remove(CONFIG_CACHE_KEY);
  invalidateInit_();
}

/** Active attributes + active dropdown lists (with ordered values). Cached 5 minutes. */
function getConfigBundle_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CONFIG_CACHE_KEY);
  if (hit) {
    try { return JSON.parse(hit); } catch (e) { /* rebuild */ }
  }
  const items = readDropdownItems_(false);
  const lists = readDropdownLists_(false).map(l => {
    const own = items.filter(it => it.listId === l.id).sort((a, b) => a.position - b.position);
    return {
      id: l.id,
      name: l.name,
      description: l.description,
      parentListId: l.parentListId,
      values: own.map(it => it.value),
      items: own.map(it => ({ value: it.value, parent: it.parent }))
    };
  });
  const attributes = readAttributeRows_().filter(a => a.status === 'Active')
    .sort((a, b) => a.position - b.position)
    .map(a => { const c = Object.assign({}, a); delete c.row; return c; });
  const bundle = { attributes: attributes, lists: lists,
    register: { computed: REGISTER_COMPUTED, enabled: registerComputedEnabled_(), sections: REGISTER_SECTIONS } };
  try { cache.put(CONFIG_CACHE_KEY, JSON.stringify(bundle), 300); } catch (e) { /* too large to cache */ }
  return bundle;
}

function getActiveAttributes_() {
  return getConfigBundle_().attributes;
}

/**
 * Cascading dropdowns: returns an error message when `value` (from a list with a parent list,
 * e.g. Departments) is not mapped under `parentValue` (e.g. the selected School), else ''.
 */
function cascadeError_(listId, value, parentValue, label) {
  if (!listId || !value || !parentValue) return '';
  const list = getConfigBundle_().lists.find(l => l.id === listId);
  if (!list || !list.parentListId) return '';
  const item = list.items.find(it => it.value === value);
  if (!item) return '';
  if (item.parent && item.parent !== parentValue) {
    return label + ' "' + value + '" is not mapped to "' + parentValue + '". It belongs to "' + item.parent + '".';
  }
  return '';
}

/** The attribute in the same section that drives a cascading dropdown (its parent list's attribute). */
function cascadeDriver_(attr, sectionAttrs) {
  const list = getConfigBundle_().lists.find(l => l.id === attr.listId);
  if (!list || !list.parentListId) return null;
  const byParent = attr.parentKey ? sectionAttrs.find(x => x.fieldKey === attr.parentKey && x.listId === list.parentListId) : null;
  return byParent || sectionAttrs.find(x => x.fieldKey !== attr.fieldKey && x.listId === list.parentListId) || null;
}

function isProtectedValue_(listId, value) {
  const f = PROTECTED_LIST_VALUES[listId];
  return !!f && f().indexOf(value) !== -1;
}

function getListValues_(listId, fallback) {
  const l = getConfigBundle_().lists.find(x => x.id === listId);
  return l && l.values.length ? l.values : (fallback || []);
}

function getAttrOptions_(sectionKey, fieldKey, fallback) {
  const a = getActiveAttributes_().find(x => x.sectionKey === sectionKey && x.fieldKey === fieldKey);
  return a && a.listId ? getListValues_(a.listId, fallback) : (fallback || []);
}

function writeAttr_(sh, a) {
  sh.getRange(a.row, 1, 1, ATTR_HEADERS.length).setValues([attrToRow_(a)]);
}

/* =========================================================================
 * Attribute configuration — public API
 * ========================================================================= */

function getAttributeAdminData(token) {
  requirePermission_(token, 'ADMIN_ATTRIBUTES');
  ensureSheetsInitialized_();
  const bundle = getConfigBundle_();
  return {
    sections: ATTR_SECTIONS,
    attributes: bundle.attributes,
    lists: bundle.lists.map(l => ({ id: l.id, name: l.name, count: l.values.length, parentListId: l.parentListId })),
    allowedTypes: bundle.attributes.reduce((m, a) => { m[a.id] = allowedTypesFor_(a); return m; }, {}),
    fixedListAttrs: FIXED_LIST_ATTRS,
    customTypes: CUSTOM_ATTR_TYPES,
    lockedOptionKeys: LOCKED_OPTION_KEYS
  };
}

function slugKey_(raw) {
  let s = String(raw || '').trim().toLowerCase().replace(/^cf_/, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) throw new Error('Field key could not be derived — enter a label with letters or numbers.');
  if (/^[0-9]/.test(s)) s = 'f_' + s;
  return ('cf_' + s).slice(0, 40);
}

function saveAttribute(token, data) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  data = data || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ATTR);
    const all = readAttributeRows_(sh);
    const lists = readDropdownLists_(false);
    const label = String(data.label || '').trim();
    if (!label) throw new Error('Label is required.');
    if (label.length > 80) throw new Error('Label must be 80 characters or fewer.');

    let attr;
    let action;
    if (data.id) {
      attr = all.find(a => a.id === data.id && a.status === 'Active');
      if (!attr) throw new Error('Attribute not found.');
      action = 'ATTRIBUTE_UPDATED';
      attr.label = label;
      attr.placeholder = String(data.placeholder || '').trim();
      attr.helpText = String(data.helpText || '').trim();
      attr.visible = data.visible === false ? 'N' : 'Y';
      const t = String(data.type || attr.type);
      if (allowedTypesFor_(attr).indexOf(t) === -1) {
        throw new Error('"' + attr.label + '" can be changed to: ' + allowedTypesFor_(attr).join(', ') + '.');
      }
      attr.type = t;
      attr.required = attr.type === 'readonly' ? 'N' : (data.required ? 'Y' : 'N');
      // rename the field key of a custom attribute (its sheet column is renamed too)
      if (attr.system !== 'Y' && data.fieldKey && slugKey_(data.fieldKey) !== attr.fieldKey) {
        const newKey = slugKey_(data.fieldKey);
        if (all.some(a => a.fieldKey === newKey)) throw new Error('Field key "' + newKey + '" already exists. Choose another.');
        const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
        const col = getCustomColumnMap_(tracker)[attr.fieldKey];
        if (col) tracker.getRange(1, col).setValue('[' + newKey + '] ' + attr.label);
        all.filter(a => a.parentKey === attr.fieldKey && a.sectionKey === attr.sectionKey).forEach(ch => {
          ch.parentKey = newKey; ch.updatedAt = new Date(); ch.updatedBy = user.email; writeAttr_(sh, ch);
        });
        audit_(user.email, 'ATTRIBUTE_KEY_RENAMED', attr.id, attr.fieldKey + ' → ' + newKey);
        attr.fieldKey = newKey;
        attr.id = attr.sectionKey + '.' + newKey;
      }
      if (attr.system !== 'Y') {
        if (data.sectionKey && data.sectionKey !== attr.sectionKey) {
          const target = sectionByKey_(data.sectionKey);
          const cur = sectionByKey_(attr.sectionKey);
          if (!target || !target.allowCustom || target.module !== cur.module) {
            throw new Error('Custom attributes can only move to sections of the same module that accept custom fields.');
          }
          if (all.some(a => a.status === 'Active' && a.sectionKey === attr.sectionKey && a.parentKey === attr.fieldKey)) {
            throw new Error('Move or delete its sub-attributes first.');
          }
          attr.sectionKey = target.key;
          attr.subModule = target.subModule;
          attr.section = target.section;
          attr.parentKey = '';
          attr.position = all.filter(a => a.sectionKey === target.key && a.status === 'Active')
            .reduce((m, a) => Math.max(m, a.position), 0) + 1;
        }
      }
    } else {
      const sec = sectionByKey_(data.sectionKey);
      if (!sec) throw new Error('Choose a section.');
      if (!sec.allowCustom) throw new Error('New attributes cannot be added to "' + sec.section + '". It is a fixed table layout.');
      const type = String(data.type || 'text');
      if (CUSTOM_ATTR_TYPES.indexOf(type) === -1) throw new Error('Invalid attribute type.');
      const key = slugKey_(data.fieldKey || label);
      if (all.some(a => a.fieldKey === key)) throw new Error('Field key "' + key + '" already exists (including deleted attributes). Use a different label or key.');
      action = 'ATTRIBUTE_CREATED';
      attr = {
        row: sh.getLastRow() + 1,
        id: sec.key + '.' + key, module: sec.module, subModule: sec.subModule, section: sec.section,
        sectionKey: sec.key, fieldKey: key, label: label, type: type,
        placeholder: String(data.placeholder || '').trim(), helpText: String(data.helpText || '').trim(),
        required: data.required ? 'Y' : 'N', visible: data.visible === false ? 'N' : 'Y',
        position: all.filter(a => a.sectionKey === sec.key && a.status === 'Active').reduce((m, a) => Math.max(m, a.position), 0) + 1,
        listId: '', system: 'N', core: 'N', status: 'Active', parentKey: '', showWhen: ''
      };
    }

    // BFM Register / import / export options
    if ('inRegister' in data) attr.inRegister = REGISTER_SECTIONS.indexOf(attr.sectionKey) !== -1 && data.inRegister ? 'Y' : 'N';
    else if (!attr.inRegister) attr.inRegister = 'N';
    if ('allowImport' in data) attr.allowImport = data.allowImport === false ? 'N' : 'Y';
    if ('allowExport' in data) attr.allowExport = data.allowExport === false ? 'N' : 'Y';
    if (!attr.allowImport) attr.allowImport = 'Y';
    if (!attr.allowExport) attr.allowExport = 'Y';

    // Dropdown list binding
    if (FIXED_LIST_ATTRS[attr.fieldKey] && attr.system === 'Y') {
      attr.listId = FIXED_LIST_ATTRS[attr.fieldKey];
    } else if (LIST_TYPES.indexOf(attr.type) !== -1) {
      const listId = String(data.listId || '').trim();
      if (!lists.some(l => l.id === listId)) throw new Error('Choose a master dropdown list for this attribute.');
      attr.listId = listId;
    } else if (LIST_TYPES.indexOf(attr.type) === -1) {
      attr.listId = '';
    }

    // Main / sub-attribute relationship (form sections only, one level deep)
    const sec = sectionByKey_(attr.sectionKey);
    const parentKey = String(data.parentKey || '').trim();
    if (parentKey && sec.type === 'form') {
      if (parentKey === attr.fieldKey) throw new Error('An attribute cannot be its own parent.');
      const parent = all.find(a => a.status === 'Active' && a.sectionKey === attr.sectionKey && a.fieldKey === parentKey);
      if (!parent) throw new Error('The main (parent) attribute must be in the same section.');
      if (parent.parentKey) throw new Error('"' + parent.label + '" is already a sub-attribute. Only one level of sub-attributes is supported.');
      if (all.some(a => a.status === 'Active' && a.sectionKey === attr.sectionKey && a.parentKey === attr.fieldKey && a.id !== attr.id)) {
        throw new Error('This attribute has its own sub-attributes, so it cannot become a sub-attribute.');
      }
      attr.parentKey = parentKey;
      attr.showWhen = String(data.showWhen || '').trim();
    } else {
      attr.parentKey = '';
      attr.showWhen = '';
    }

    attr.updatedAt = new Date();
    attr.updatedBy = user.email;
    writeAttr_(sh, attr);
    invalidateConfigCache_();
    if (attr.system !== 'Y') {
      syncCustomColumns_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER));
    }
    audit_(user.email, action, attr.id, attr.label + ' [' + attr.type + ']' + (attr.parentKey ? ' under ' + attr.parentKey : ''));
    return { success: true, attributes: getActiveAttributes_() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * BFM Register mapping and import / export options for many attributes at once.
 * data = { attrs: [{ id, inRegister, allowImport, allowExport }], computed: ['invoiceCount', ...] }
 */
function saveRegisterMapping(token, data) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  data = data || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_();
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ATTR);
    const all = readAttributeRows_(sh);
    let changed = 0;
    (Array.isArray(data.attrs) ? data.attrs : []).forEach(x => {
      const a = all.find(y => y.id === x.id && y.status === 'Active');
      if (!a) return;
      const before = [a.inRegister, a.allowImport, a.allowExport].join();
      if ('inRegister' in x) a.inRegister = REGISTER_SECTIONS.indexOf(a.sectionKey) !== -1 && x.inRegister ? 'Y' : 'N';
      if ('allowImport' in x) a.allowImport = importLocked_(a) || x.allowImport !== false ? 'Y' : 'N';
      if ('allowExport' in x) a.allowExport = x.allowExport === false ? 'N' : 'Y';
      if ([a.inRegister, a.allowImport, a.allowExport].join() === before) return;
      a.updatedAt = new Date(); a.updatedBy = user.email;
      writeAttr_(sh, a);
      changed++;
    });
    if (Array.isArray(data.computed)) {
      const keys = data.computed.filter(k => REGISTER_COMPUTED.some(c => c.key === k));
      PropertiesService.getScriptProperties().setProperty(REGISTER_PROP, JSON.stringify(keys));
    }
    invalidateConfigCache_();
    audit_(user.email, 'REGISTER_MAPPING_UPDATED', 'BFM Register', changed + ' attribute(s) changed' +
      (Array.isArray(data.computed) ? '; calculated columns: ' + data.computed.join(', ') : ''));
    return { success: true, changed: changed, bundle: getConfigBundle_() };
  } finally {
    lock.releaseLock();
  }
}

function deleteAttribute(token, attrId) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ATTR);
    const attr = readAttributeRows_(sh).find(a => a.id === attrId && a.status === 'Active');
    if (!attr) throw new Error('Attribute not found.');
    if (attr.system === 'Y') throw new Error('Built-in attributes cannot be deleted. You can hide them instead (unless they are mandatory).');
    const kids = readAttributeRows_(sh).filter(a => a.status === 'Active' && a.sectionKey === attr.sectionKey && a.parentKey === attr.fieldKey);
    if (kids.length) throw new Error('Delete or re-parent its sub-attributes first: ' + kids.map(k => k.label).join(', '));
    attr.status = 'Deleted';
    attr.updatedAt = new Date();
    attr.updatedBy = user.email;
    writeAttr_(sh, attr);
    invalidateConfigCache_();
    // Data already captured stays in its Master_Tracker column, marked "(deleted)".
    syncCustomColumns_(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER));
    audit_(user.email, 'ATTRIBUTE_DELETED', attr.id, attr.label);
    return { success: true, attributes: getActiveAttributes_() };
  } finally {
    lock.releaseLock();
  }
}

function saveAttributeOrder(token, sectionKey, orderedIds) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  if (!sectionByKey_(sectionKey)) throw new Error('Unknown section.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ATTR);
    const attrs = readAttributeRows_(sh).filter(a => a.sectionKey === sectionKey && a.status === 'Active');
    const ids = Array.isArray(orderedIds) ? orderedIds : [];
    const ordered = ids.map(id => attrs.find(a => a.id === id)).filter(Boolean);
    attrs.forEach(a => { if (ordered.indexOf(a) === -1) ordered.push(a); });
    ordered.forEach((a, i) => {
      if (a.position !== i + 1) sh.getRange(a.row, 13).setValue(i + 1);
    });
    invalidateConfigCache_();
    audit_(user.email, 'ATTRIBUTE_REORDERED', sectionKey, ordered.map(a => a.fieldKey).join(' > '));
    return { success: true, attributes: getActiveAttributes_() };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * Master dropdowns — public API
 * ========================================================================= */

/** Dropdown changes need "Manage master dropdowns"; the School ↔ Department mapping screen may also
 *  change linked (parent / child) lists with "Map departments to schools". */
function requireListPerm_(token, listId) {
  const user = requireAnyPermission_(token, ['ADMIN_DROPDOWNS', 'ADMIN_MAPPING']);
  if (hasPerm_(user, 'ADMIN_DROPDOWNS')) return user;
  const lists = readDropdownLists_(false);
  const l = lists.find(x => x.id === listId);
  const linked = l && (l.parentListId || lists.some(x => x.parentListId === l.id));
  if (!linked) throw new Error('ACCESS_DENIED: Your role can change only School ↔ Department mappings, not other dropdown lists.');
  return user;
}

function getDropdownAdminData(token) {
  requireAnyPermission_(token, ['ADMIN_DROPDOWNS', 'ADMIN_ATTRIBUTES', 'ADMIN_MAPPING']);
  ensureSheetsInitialized_();
  const items = readDropdownItems_(false);
  const attrs = getActiveAttributes_();
  const lists = readDropdownLists_(false).map(l => ({
    id: l.id,
    name: l.name,
    description: l.description,
    updatedAt: l.updatedAt,
    updatedBy: l.updatedBy,
    parentListId: l.parentListId,
    usedBy: attrs.filter(a => a.listId === l.id).map(a => a.module + ' ▸ ' + a.section + ' ▸ ' + a.label),
    items: items.filter(it => it.listId === l.id).sort((a, b) => a.position - b.position)
      .map(it => ({ id: it.id, value: it.value, parent: it.parent, position: it.position, updatedAt: it.updatedAt, updatedBy: it.updatedBy }))
  }));
  return { lists: lists };
}

function saveDropdownList(token, data, isNew) {
  const user = requirePermission_(token, 'ADMIN_DROPDOWNS');
  data = data || {};
  const name = String(data.name || '').trim();
  if (!name || name.length > 60) throw new Error('List name is required (max 60 characters).');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_LISTS);
    const lists = readDropdownLists_(false);
    if (lists.some(l => l.name.toLowerCase() === name.toLowerCase() && l.id !== data.id)) {
      throw new Error('A dropdown list with this name already exists.');
    }
    let id = data.id;
    const parentListId = String(data.parentListId || '').trim();
    if (parentListId) {
      const p = lists.find(x => x.id === parentListId);
      if (!p) throw new Error('Parent list not found.');
      if (p.id === id) throw new Error('A list cannot be its own parent.');
      if (p.parentListId) throw new Error('"' + p.name + '" already has a parent list. Only one level is supported.');
      if (id && lists.some(x => x.parentListId === id)) throw new Error('Other lists depend on this list, so it cannot have a parent list.');
    }
    if (isNew) {
      id = 'LST_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
      sh.appendRow([id, safeText_(name), safeText_(data.description), 'Active', new Date(), user.email, parentListId]);
      audit_(user.email, 'DROPDOWN_LIST_CREATED', id, name);
    } else {
      const l = lists.find(x => x.id === id);
      if (!l) throw new Error('Dropdown list not found.');
      sh.getRange(l.row, 2, 1, 6).setValues([[safeText_(name), safeText_(data.description), 'Active', new Date(), user.email, parentListId]]);
      audit_(user.email, 'DROPDOWN_LIST_UPDATED', id, (l.name !== name ? 'Renamed "' + l.name + '" → "' + name + '"' : name));
    }
    invalidateConfigCache_();
    return { success: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

function deleteDropdownList(token, listId) {
  const user = requirePermission_(token, 'ADMIN_DROPDOWNS');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const l = readDropdownLists_(false).find(x => x.id === listId);
    if (!l) throw new Error('Dropdown list not found.');
    if (PROTECTED_LIST_VALUES[listId]) throw new Error('This status list is used by the workflow and cannot be deleted. You can add, re-order and rename new statuses in it.');
    const children = readDropdownLists_(false).filter(x => x.parentListId === listId);
    if (children.length) throw new Error('Lists depend on this one: ' + children.map(c => c.name).join(', ') + '. Remove that link first.');
    const usedBy = getActiveAttributes_().filter(a => a.listId === listId);
    if (usedBy.length) {
      throw new Error('This list is used by ' + usedBy.length + ' attribute(s): ' +
        usedBy.map(a => a.label).join(', ') + '. Point them to another list first.');
    }
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_LISTS)
      .getRange(l.row, 4, 1, 3).setValues([['Deleted', new Date(), user.email]]);
    invalidateConfigCache_();
    audit_(user.email, 'DROPDOWN_LIST_DELETED', listId, l.name);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Create or modify (rename) one option. When renaming with updateExisting = true,
 * the old text is replaced in Master_Tracker columns that use this list.
 */
function saveDropdownItem(token, listId, data, updateExisting) {
  const user = requireListPerm_(token, listId);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const res = saveDropdownItemCore_(user, listId, data || {}, updateExisting);
    invalidateConfigCache_();
    return res;
  } finally {
    lock.releaseLock();
  }
}

function saveDropdownItemCore_(user, listId, data, updateExisting) {
  const value = String(data.value || '').trim();
  if (!value || value.length > 100) throw new Error('Option text is required (max 100 characters).');
  const lists = readDropdownLists_(false);
  const list = lists.find(l => l.id === listId);
  if (!list) throw new Error('Dropdown list not found.');
  let parent = String(data.parent || '').trim();
  if (list.parentListId) {
    const parentValues = readDropdownItems_(false).filter(it => it.listId === list.parentListId).map(it => it.value);
    if (!parent) throw new Error('Choose the parent option for "' + value + '".');
    if (parentValues.indexOf(parent) === -1) throw new Error('Parent option "' + parent + '" does not exist in the parent list.');
  } else {
    parent = '';
  }
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_ITEMS);
  const items = readDropdownItems_(false).filter(it => it.listId === listId);
  if (items.some(it => it.value.toLowerCase() === value.toLowerCase() && it.id !== data.id)) {
    throw new Error('"' + value + '" already exists in this list.');
  }
  let replaced = 0;
  if (!data.id) {
    const pos = items.reduce((m, it) => Math.max(m, it.position), 0) + 1;
    sh.appendRow([newItemId_(), listId, safeText_(value), pos, 'Active', new Date(), user.email, safeText_(parent)]);
    audit_(user.email, 'DROPDOWN_OPTION_CREATED', listId, value + (parent ? ' (under ' + parent + ')' : ''));
  } else {
    const it = items.find(x => x.id === data.id);
    if (!it) throw new Error('Option not found.');
    if (it.value !== value && isProtectedValue_(listId, it.value)) {
      throw new Error('"' + it.value + '" is a built-in status used by the payment logic, so it cannot be renamed. You can add new statuses and re-order them.');
    }
    sh.getRange(it.row, 3).setValue(safeText_(value));
    sh.getRange(it.row, 6, 1, 3).setValues([[new Date(), user.email, safeText_(parent)]]);
    if (it.value !== value) {
      // keep child options pointing at the renamed parent option
      readDropdownLists_(false).filter(l => l.parentListId === listId).forEach(child => {
        readDropdownItems_(false).filter(ci => ci.listId === child.id && ci.parent === it.value)
          .forEach(ci => sh.getRange(ci.row, 8).setValue(safeText_(value)));
      });
      if (updateExisting) replaced = propagateOptionRename_(listId, it.value, value);
    }
    audit_(user.email, 'DROPDOWN_OPTION_UPDATED', listId,
      '"' + it.value + '" → "' + value + '"' + (updateExisting ? ' (' + replaced + ' existing record cell(s) updated)' : ''));
  }
  return { success: true, replaced: replaced };
}

/**
 * Bulk import of options from Excel/CSV. rows = [{ value, parent }].
 * mode 'append' adds new values only; 'replace' also removes options not in the file.
 */
function importDropdownItems(token, listId, rows, mode) {
  const user = requireListPerm_(token, listId);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const list = readDropdownLists_(false).find(l => l.id === listId);
    if (!list) throw new Error('Dropdown list not found.');
    const clean = (Array.isArray(rows) ? rows : []).map(r => ({
      value: String((r && r.value) || '').trim(), parent: String((r && r.parent) || '').trim()
    })).filter(r => r.value);
    if (!clean.length) throw new Error('The file has no option values.');
    const existing = readDropdownItems_(false).filter(it => it.listId === listId);
    const byLower = {};
    existing.forEach(it => { byLower[it.value.toLowerCase()] = it; });
    let added = 0, updated = 0, removed = 0;
    const errors = [];
    const seen = {};
    clean.forEach((r, i) => {
      const k = r.value.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      try {
        const cur = byLower[k];
        if (!cur) { saveDropdownItemCore_(user, listId, r, false); added++; }
        else if (list.parentListId && r.parent && r.parent !== cur.parent) {
          saveDropdownItemCore_(user, listId, { id: cur.id, value: cur.value, parent: r.parent }, false); updated++;
        }
      } catch (e) { errors.push('Row ' + (i + 2) + ': ' + e.message); }
    });
    if (mode === 'replace') {
      const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_ITEMS);
      existing.filter(it => !seen[it.value.toLowerCase()] && !isProtectedValue_(listId, it.value)).forEach(it => {
        sh.getRange(it.row, 5, 1, 3).setValues([['Deleted', new Date(), user.email]]);
        removed++;
      });
    }
    invalidateConfigCache_();
    audit_(user.email, 'DROPDOWN_IMPORT', listId, 'Added ' + added + ', updated ' + updated + ', removed ' + removed + ', errors ' + errors.length);
    return { success: true, added: added, updated: updated, removed: removed, errors: errors };
  } finally {
    lock.releaseLock();
  }
}

function deleteDropdownItem(token, itemId) {
  const target = readDropdownItems_(false).find(x => x.id === itemId);
  const user = requireListPerm_(token, target ? target.listId : '');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const all = readDropdownItems_(false);
    const it = all.find(x => x.id === itemId);
    if (!it) throw new Error('Option not found.');
    if (isProtectedValue_(it.listId, it.value)) {
      throw new Error('"' + it.value + '" is a built-in status used by the payment logic, so it cannot be deleted.');
    }
    const childLists = readDropdownLists_(false).filter(l => l.parentListId === it.listId).map(l => l.id);
    const mapped = all.filter(x => childLists.indexOf(x.listId) !== -1 && x.parent === it.value);
    if (mapped.length) {
      throw new Error('"' + it.value + '" still has ' + mapped.length + ' option(s) mapped under it (' +
        mapped.slice(0, 5).map(x => x.value).join(', ') + (mapped.length > 5 ? ', …' : '') + '). Move or remove them first.');
    }
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_ITEMS)
      .getRange(it.row, 5, 1, 3).setValues([['Deleted', new Date(), user.email]]);
    invalidateConfigCache_();
    audit_(user.email, 'DROPDOWN_OPTION_DELETED', it.listId, it.value + ' (existing records keep this value)');
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function saveDropdownItemOrder(token, listId, orderedItemIds) {
  const user = requirePermission_(token, 'ADMIN_DROPDOWNS');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DD_ITEMS);
    const items = readDropdownItems_(false).filter(it => it.listId === listId);
    const ids = Array.isArray(orderedItemIds) ? orderedItemIds : [];
    const ordered = ids.map(id => items.find(it => it.id === id)).filter(Boolean);
    items.sort((a, b) => a.position - b.position).forEach(it => { if (ordered.indexOf(it) === -1) ordered.push(it); });
    ordered.forEach((it, i) => { if (it.position !== i + 1) sh.getRange(it.row, 4).setValue(i + 1); });
    invalidateConfigCache_();
    audit_(user.email, 'DROPDOWN_OPTIONS_REORDERED', listId, ordered.map(it => it.value).join(' > ').slice(0, 900));
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

/** Replace oldVal with newVal (whole-cell match) in every Master_Tracker column fed by this list. */
function propagateOptionRename_(listId, oldVal, newVal) {
  const tracker = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_TRACKER);
  const lastRow = tracker.getLastRow();
  if (lastRow < 2) return 0;
  const cols = {};
  const customMap = getCustomColumnMap_(tracker);
  getActiveAttributes_().filter(a => a.listId === listId).forEach(a => {
    if (a.system === 'Y' && TRACKER_COL_BY_KEY[a.fieldKey]) cols[TRACKER_COL_BY_KEY[a.fieldKey]] = true;
    if (a.system !== 'Y' && customMap[a.fieldKey]) cols[customMap[a.fieldKey]] = true;
  });
  let count = 0;
  Object.keys(cols).forEach(c => {
    count += tracker.getRange(2, Number(c), lastRow - 1, 1)
      .createTextFinder(oldVal).matchEntireCell(true).matchCase(true).replaceAllWith(newVal);
  });
  return count;
}

/* =========================================================================
 * Transfer master configuration (attributes, dropdowns, roles) between copies,
 * e.g. from the hosted preview into the Google Apps Script deployment.
 * ========================================================================= */

const CONFIG_TRANSFER_SHEETS = [
  { name: SHEET_ATTR, headers: () => ATTR_HEADERS },
  { name: SHEET_DD_LISTS, headers: () => DD_LIST_HEADERS },
  { name: SHEET_DD_ITEMS, headers: () => DD_ITEM_HEADERS },
  { name: SHEET_ROLES, headers: () => ROLE_HEADERS }
];

function exportMasterConfig(token) {
  const user = requirePermission_(token, 'ADMIN_CONFIG_TRANSFER');
  ensureSheetsInitialized_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = {};
  CONFIG_TRANSFER_SHEETS.forEach(def => {
    const sh = ss.getSheetByName(def.name);
    const width = def.headers().length;
    const last = sh.getLastRow();
    sheets[def.name] = last > 1 ? sh.getRange(2, 1, last - 1, width).getValues().map(r => r.map(v => v instanceof Date ? v.toISOString() : v)) : [];
  });
  audit_(user.email, 'CONFIG_EXPORTED', '', Object.keys(sheets).map(k => k + ': ' + sheets[k].length).join(', '));
  return { app: 'SRM AP Payment Process ERP', kind: 'master-configuration', version: 1, exportedAt: new Date().toISOString(), exportedBy: user.email, sheets: sheets, registerComputed: registerComputedEnabled_(), printConfig: readPrintConfig_() };
}

function importMasterConfig(token, data) {
  const user = requirePermission_(token, 'ADMIN_CONFIG_TRANSFER');
  if (!data || data.kind !== 'master-configuration' || !data.sheets) throw new Error('This is not a master configuration file exported from the ERP.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureSheetsInitialized_(true);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const counts = [];
    CONFIG_TRANSFER_SHEETS.forEach(def => {
      const rows = data.sheets[def.name];
      if (!Array.isArray(rows)) return;
      const width = def.headers().length;
      const sh = ss.getSheetByName(def.name);
      const last = sh.getLastRow();
      if (last > 1) sh.getRange(2, 1, last - 1, Math.max(width, sh.getLastColumn())).clearContent();
      const clean = rows.filter(r => Array.isArray(r) && r.some(v => v !== '' && v !== null))
        .map(r => { const out = r.slice(0, width).map(v => (typeof v === 'string' && /^[=+@]/.test(v) ? "'" + v : v)); while (out.length < width) out.push(''); return out; });
      if (clean.length) sh.getRange(2, 1, clean.length, width).setValues(clean);
      counts.push(def.name + ': ' + clean.length);
    });
    if (data.printConfig && typeof data.printConfig === 'object') {
      PropertiesService.getScriptProperties().setProperty(PRINT_CONFIG_PROP, JSON.stringify(sanitizePrintConfig_(Object.assign({}, defaultPrintConfig_(), data.printConfig))));
    }
    if (Array.isArray(data.registerComputed)) {
      PropertiesService.getScriptProperties().setProperty(REGISTER_PROP,
        JSON.stringify(data.registerComputed.filter(k => REGISTER_COMPUTED.some(c => c.key === k))));
    }
    invalidateConfigCache_();
    ensureSheetsInitialized_(true); // re-adds anything missing, keeps the Super Admin role complete, creates custom columns
    audit_(user.email, 'CONFIG_IMPORTED', data.exportedBy || '', counts.join(', '));
    return { success: true, summary: counts.join(' · ') };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * BFM print-out setup (Master Configuration ▸ Print Setup)
 * ========================================================================= */
const PRINT_CONFIG_PROP = 'PRINT_CONFIG_V1';

function defaultPrintConfig_() {
  return {
    orgName: 'SRM University AP - Amaravati',
    orgAddress: 'Neerukonda Village, Mangalagiri Mandal, Guntur Dist - 522502',
    title: 'Bill Forwarding Memo',
    numberLabel: 'BFM Number:', numberMode: 'memo_bfm', dateLabel: 'Date:', dateFormat: 'DD-MM-YYYY',
    columns: [
      { label: 'S.No', source: 'sno', width: 10, show: true },
      { label: 'PO / WO Number', source: 'PUR_MEMO_HEADER.poNo', width: 22, show: true },
      { label: 'PO/WO Date', source: 'PUR_MEMO_HEADER.poDate', width: 18, show: true },
      { label: 'PO/WO Value', source: 'PUR_MEMO_HEADER.cf_po_value', width: 20, show: true },
      { label: 'Invoice/PI Number', source: 'PUR_LINE_ITEMS.invoiceNo', width: 20, show: true },
      { label: 'Invoice/PI Date', source: 'PUR_LINE_ITEMS.invoiceDate', width: 18, show: true },
      { label: 'Supplier Name', source: 'PUR_MEMO_HEADER.supplierName', width: 24, show: true },
      { label: 'PO/ WO Description', source: 'PUR_MEMO_HEADER.cf_po_description', width: 36, show: true },
      { label: 'Gross Total', source: 'PUR_LINE_ITEMS.grossTotal', width: 22, show: true }
    ],
    advanceLabel: 'Advance Adjusted Amount', showAdvance: true,
    netLabel: 'Net Payable (Recommended)',
    wordsLabel: 'Rupees:', showWords: true,
    lines: [
      { label: 'Nature of Order:', source: 'PUR_MEMO_HEADER.cf_nature_of_order', show: true },
      { label: 'Payment Type:', source: 'PUR_MEMO_HEADER.cf_payment_type', show: true },
      { label: 'Category:', source: 'PUR_MEMO_HEADER.category', show: true }
    ],
    pairLine: { show: true, label1: 'School/Unit:', source1: 'PUR_MEMO_HEADER.school', label2: 'Budget Dept:', source2: 'PUR_MEMO_HEADER.budgetDept' },
    remarks: { show: true, label: 'Remarks (Purchase):', source: 'PUR_MEMO_HEADER.purchaseRemarks' },
    signatures: [
      { title: 'Prepared By', bottom: 'Signature', showName: true },
      { title: 'Verified By', bottom: 'Signature', showName: false },
      { title: 'Approved by', bottom: 'Head Procurement', showName: false }
    ],
    footer: '',
    fontSize: 10
  };
}

function readPrintConfig_() {
  const raw = PropertiesService.getScriptProperties().getProperty(PRINT_CONFIG_PROP);
  const def = defaultPrintConfig_();
  if (!raw) return def;
  try { return sanitizePrintConfig_(Object.assign({}, def, JSON.parse(raw))); } catch (e) { return def; }
}

function sanitizePrintConfig_(c) {
  const def = defaultPrintConfig_();
  const txt = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max || 200);
  const src = v => /^(sno|memoNo|bfmNo|[A-Z_]+\.[A-Za-z0-9_]+)$/.test(String(v || '')) ? String(v) : '';
  const out = {
    orgName: txt(c.orgName, 150), orgAddress: txt(c.orgAddress, 250), title: txt(c.title, 120),
    numberLabel: txt(c.numberLabel, 60), dateLabel: txt(c.dateLabel, 40),
    numberMode: ['memo_bfm', 'memo', 'bfm'].indexOf(c.numberMode) !== -1 ? c.numberMode : def.numberMode,
    dateFormat: ['DD-MM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY'].indexOf(c.dateFormat) !== -1 ? c.dateFormat : def.dateFormat,
    columns: (Array.isArray(c.columns) ? c.columns : def.columns).slice(0, 14).map(x => ({
      label: txt(x.label, 60), source: src(x.source), width: Math.max(6, Math.min(80, Number(x.width) || 18)), show: x.show !== false
    })).filter(x => x.source),
    advanceLabel: txt(c.advanceLabel, 80), showAdvance: c.showAdvance !== false,
    netLabel: txt(c.netLabel, 80), wordsLabel: txt(c.wordsLabel, 40), showWords: c.showWords !== false,
    lines: (Array.isArray(c.lines) ? c.lines : def.lines).slice(0, 12).map(x => ({ label: txt(x.label, 80), source: src(x.source), show: x.show !== false })).filter(x => x.source),
    pairLine: Object.assign({}, def.pairLine, c.pairLine || {}),
    remarks: Object.assign({}, def.remarks, c.remarks || {}),
    signatures: (Array.isArray(c.signatures) ? c.signatures : def.signatures).slice(0, 4).map(x => ({ title: txt(x.title, 60), bottom: txt(x.bottom, 60), showName: !!x.showName })),
    footer: txt(c.footer, 300),
    fontSize: Math.max(7, Math.min(13, Number(c.fontSize) || 10))
  };
  ['label1', 'label2'].forEach(k => { out.pairLine[k] = txt(out.pairLine[k], 60); });
  ['source1', 'source2'].forEach(k => { out.pairLine[k] = src(out.pairLine[k]); });
  out.pairLine.show = out.pairLine.show !== false;
  out.remarks = { show: out.remarks.show !== false, label: txt(out.remarks.label, 60), source: src(out.remarks.source) };
  if (!out.columns.some(x => x.show)) throw new Error('Keep at least one column in the invoice table.');
  return out;
}

function getPrintConfig(token) {
  requireUser_(token);
  return { config: readPrintConfig_(), defaults: defaultPrintConfig_() };
}

function savePrintConfig(token, cfg) {
  const user = requirePermission_(token, 'ADMIN_ATTRIBUTES');
  const clean = cfg && cfg.reset ? defaultPrintConfig_() : sanitizePrintConfig_(Object.assign({}, defaultPrintConfig_(), cfg || {}));
  PropertiesService.getScriptProperties().setProperty(PRINT_CONFIG_PROP, JSON.stringify(clean));
  invalidateConfigCache_();
  audit_(user.email, 'PRINT_SETUP_UPDATED', 'BFM print-out', cfg && cfg.reset ? 'Reset to the default format' : clean.columns.length + ' columns, ' + clean.lines.length + ' detail lines');
  return { success: true, config: clean };
}
