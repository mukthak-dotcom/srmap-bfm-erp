/**
 * Auth.gs — User Access module
 * SRM University AP · Payment Process ERP (Office of the CFAO & Directorate of Procurement)
 *
 * Users, roles, permissions, sessions, passwords, forgot-password (email OTP),
 * Super Admin password reset, account lock-out and the audit log.
 *
 * FIRST-TIME SETUP
 *   1. Set SUPER_ADMIN_EMAIL below (and ALLOWED_EMAIL_DOMAINS if needed).
 *   2. In the Apps Script editor choose setupSuperAdmin from the function list and click Run.
 *   3. Open View ▸ Executions (or the log panel) to read the temporary password.
 *      It is also emailed to SUPER_ADMIN_EMAIL. You must change it at first sign-in.
 *   Run setupSuperAdmin again at any time to recover a locked-out Super Admin.
 */

const SHEET_USERS = 'Users';
const SHEET_ROLES = 'Roles';
const SHEET_AUDIT = 'Audit_Log';

const ALLOWED_EMAIL_DOMAINS = ['srmap.edu.in'];  // Official domains allowed for new users. [] = allow any domain.
const SUPER_ADMIN_EMAIL = '';                    // e.g. 'cfao.office@srmap.edu.in'. Blank = the account running setupSuperAdmin.

/** Created by createInitialSuperAdmins() (run once from the editor). They must change the password at first sign-in. */
const INITIAL_SUPER_ADMINS = [
  { email: 'muktha.k@srmap.edu.in', name: 'Muktha K', password: 'Admin@2026' },
  { email: 'rajeshkannan.s@srmap.edu.in', name: 'Rajeshkannan S', password: 'Admin@2026' }
];
const SUPER_ADMIN_ROLE = 'Super Admin';

const SESSION_IDLE_MINUTES = 60;   // Sign-out after this much inactivity (max 360 — CacheService limit).
const MAX_FAILED_LOGINS = 5;       // Wrong passwords before a temporary lock.
const LOCKOUT_MINUTES = 15;
const OTP_TTL_MINUTES = 15;        // Forgot-password code validity.
const OTP_MAX_REQUESTS_PER_HOUR = 3;
const HASH_ITERATIONS = 1000;      // HMAC-SHA256 rounds per password hash.
const MIN_PASSWORD_LENGTH = 8;

const USER_HEADERS = [
  'Email', 'Full Name', 'Employee ID', 'Designation', 'Department', 'Roles', 'Status',
  'Must Change Password', 'Password Hash', 'Password Salt', 'Failed Attempts', 'Locked Until',
  'Last Login', 'Session Version', 'Created At', 'Created By', 'Updated At', 'Updated By',
  'Password Changed At', 'Extra Permissions', 'Denied Permissions'
];
const ROLE_HEADERS = ['Role Name', 'Description', 'Permissions', 'System Role', 'Status', 'Updated At', 'Updated By'];
const AUDIT_HEADERS = ['Timestamp', 'Actor', 'Action', 'Target', 'Details'];

const M_PUR = 'Purchase Memo Entry (Directorate of Procurement)';
const M_PROC = 'Bill Processing & ERP (Office of the CFAO)';
const M_PAY = 'Payment & UTR (Office of the CFAO)';
const M_CFG = 'Master Configuration';

/** Every feature of every module has its own permission. `sub` groups them on screen. */
const PERMISSIONS = [
  { key: 'PURCHASE_CREATE',  module: M_PUR,  sub: 'New BFM Memo',     label: 'Create & submit BFM memos' },
  { key: 'PURCHASE_VIEW',    module: M_PUR,  sub: 'BFM Register',     label: 'View BFM Register & BFM details' },
  { key: 'PURCHASE_EDIT',    module: M_PUR,  sub: 'BFM Register',     label: 'Modify BFMs and bill rows' },
  { key: 'PURCHASE_DELETE',  module: M_PUR,  sub: 'BFM Register',     label: 'Delete BFMs and bill rows' },
  { key: 'PURCHASE_DASH',    module: M_PUR,  sub: 'Dashboard',        label: 'View Purchase dashboard' },
  { key: 'PURCHASE_IMPORT',  module: M_PUR,  sub: 'Import / Export',  label: 'Import BFM memos from Excel' },
  { key: 'PURCHASE_EXPORT',  module: M_PUR,  sub: 'Import / Export',  label: 'Export records & dashboard (Excel / PDF / PPT)' },

  { key: 'PROC_VIEW',        module: M_PROC, sub: 'Processing Queue', label: 'View bill processing queue' },
  { key: 'PROC_UPDATE',      module: M_PROC, sub: 'Processing Queue', label: 'Update processing status & ERP voucher' },
  { key: 'PROC_DASH',        module: M_PROC, sub: 'Dashboard',        label: 'View Bill Processing dashboard' },
  { key: 'PROC_IMPORT',      module: M_PROC, sub: 'Import / Export',  label: 'Import processing updates from Excel' },
  { key: 'PROC_EXPORT',      module: M_PROC, sub: 'Import / Export',  label: 'Export records & dashboard (Excel / PDF / PPT)' },

  { key: 'PAY_VIEW',         module: M_PAY,  sub: 'BFM Payment Register', label: 'View BFM Payment Register & payment history' },
  { key: 'PAY_UPDATE',       module: M_PAY,  sub: 'BFM Payment Register', label: 'Record & modify payments / UTRs' },
  { key: 'PAY_DELETE',       module: M_PAY,  sub: 'BFM Payment Register', label: 'Delete recorded payments / UTRs' },
  { key: 'PAY_DASH',         module: M_PAY,  sub: 'Dashboard',        label: 'View Payments dashboard' },
  { key: 'PAY_IMPORT',       module: M_PAY,  sub: 'Import / Export',  label: 'Import payments / UTRs from Excel' },
  { key: 'PAY_EXPORT',       module: M_PAY,  sub: 'Import / Export',  label: 'Export records & dashboard (Excel / PDF / PPT)' },

  { key: 'ADMIN_ATTRIBUTES', module: M_CFG,  sub: 'Attribute Configuration', label: 'Create / modify / delete / re-order attributes' },
  { key: 'ADMIN_DROPDOWNS',  module: M_CFG,  sub: 'Master Dropdowns',  label: 'Manage master dropdown lists & options' },
  { key: 'ADMIN_MAPPING',    module: M_CFG,  sub: 'School ↔ Department Mapping', label: 'Map departments to schools / directorates' },
  { key: 'ADMIN_USERS',      module: M_CFG,  sub: 'Users & Access',    label: 'Add / modify users, reset passwords, import / export users' },
  { key: 'ADMIN_ROLES',      module: M_CFG,  sub: 'Roles & Permissions', label: 'Create / modify / delete roles' },
  { key: 'AUDIT_VIEW',       module: M_CFG,  sub: 'Audit Log',         label: 'View audit log' },
  { key: 'ADMIN_CONFIG_TRANSFER', module: M_CFG, sub: 'Configuration transfer', label: 'Export / import the master configuration' },
  { key: 'SHEET_LINK',       module: M_CFG,  sub: 'Google Sheet',      label: 'See link to the underlying Google Sheet' }
];

/** Permissions only a Super Admin may hand out (to a role or a user). */
const SUPER_ADMIN_ONLY_PERMS = ['ADMIN_USERS', 'ADMIN_ROLES', 'ADMIN_CONFIG_TRANSFER'];

const DEFAULT_ROLES = [
  { name: SUPER_ADMIN_ROLE, description: 'Full access. Assigns roles and resets passwords.', permissions: PERMISSIONS.map(p => p.key), system: 'Y' },
  { name: 'Procurement Officer', description: 'Directorate of Procurement — raises and edits BFM memos.',
    permissions: ['PURCHASE_CREATE', 'PURCHASE_VIEW', 'PURCHASE_EDIT', 'PURCHASE_DASH', 'PURCHASE_IMPORT', 'PURCHASE_EXPORT'], system: 'N' },
  { name: 'Finance - Bill Processing', description: 'Office of the CFAO — receives bills, verifies, posts ERP vouchers.',
    permissions: ['PURCHASE_VIEW', 'PROC_VIEW', 'PROC_UPDATE', 'PROC_DASH', 'PROC_IMPORT', 'PROC_EXPORT', 'PAY_VIEW'], system: 'N' },
  { name: 'Finance - Payments', description: 'Office of the CFAO — releases payments and records UTRs.',
    permissions: ['PROC_VIEW', 'PAY_VIEW', 'PAY_UPDATE', 'PAY_DASH', 'PAY_IMPORT', 'PAY_EXPORT'], system: 'N' },
  { name: 'CFAO Viewer', description: 'Read-only view of all stages, dashboards and the audit log.',
    permissions: ['PURCHASE_VIEW', 'PURCHASE_DASH', 'PURCHASE_EXPORT', 'PROC_VIEW', 'PROC_DASH', 'PROC_EXPORT', 'PAY_VIEW', 'PAY_DASH', 'PAY_EXPORT', 'AUDIT_VIEW'], system: 'N' }
];

/** One-time upgrade of roles saved before the detailed permissions existed: nobody loses access they had. */
const PERMISSION_UPGRADES = {
  PURCHASE_VIEW: ['PURCHASE_DASH', 'PURCHASE_EXPORT'], PURCHASE_CREATE: ['PURCHASE_IMPORT'],
  PROC_VIEW: ['PROC_DASH', 'PROC_EXPORT'], PROC_UPDATE: ['PROC_IMPORT'],
  PAY_VIEW: ['PAY_DASH', 'PAY_EXPORT'], PAY_UPDATE: ['PAY_IMPORT'],
  ADMIN_DROPDOWNS: ['ADMIN_MAPPING']
};

/* =========================================================================
 * Sheet setup
 * ========================================================================= */

function ensureAuthSheets_(ss) {
  const users = getOrCreateSheet_(ss, SHEET_USERS);
  syncHeadersIfNeeded_(users, USER_HEADERS, '#7c2d12');

  const roles = getOrCreateSheet_(ss, SHEET_ROLES);
  syncHeadersIfNeeded_(roles, ROLE_HEADERS, '#7c2d12');
  if (roles.getLastRow() < 2) {
    PropertiesService.getScriptProperties().setProperty('PERM_MIGRATION', '2'); // new install: roles already detailed
    const now = new Date();
    roles.getRange(2, 1, DEFAULT_ROLES.length, ROLE_HEADERS.length).setValues(
      DEFAULT_ROLES.map(r => [r.name, r.description, r.permissions.join(', '), r.system, 'Active', now, 'system'])
    );
  } else {
    // Keep Super Admin role complete if new permissions are added in code.
    const all = readRoles_();
    const sa = all.find(r => r.name === SUPER_ADMIN_ROLE);
    const allKeys = PERMISSIONS.map(p => p.key);
    if (!sa) {
      roles.appendRow([SUPER_ADMIN_ROLE, DEFAULT_ROLES[0].description, allKeys.join(', '), 'Y', 'Active', new Date(), 'system']);
    } else if (sa.permissions.length !== allKeys.length || sa.status !== 'Active' || sa.system !== 'Y') {
      roles.getRange(sa.row, 3, 1, 3).setValues([[allKeys.join(', '), 'Y', 'Active']]);
    }
  }

  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('PERM_MIGRATION') !== '2') {
    readRoles_().forEach(r => {
      if (r.name === SUPER_ADMIN_ROLE) return;
      const set = r.permissions.slice();
      r.permissions.forEach(p => (PERMISSION_UPGRADES[p] || []).forEach(x => { if (set.indexOf(x) === -1) set.push(x); }));
      if (set.length !== r.permissions.length) roles.getRange(r.row, 3).setValue(set.join(', '));
    });
    props.setProperty('PERM_MIGRATION', '2');
  }

  const audit = getOrCreateSheet_(ss, SHEET_AUDIT);
  syncHeadersIfNeeded_(audit, AUDIT_HEADERS, '#334155');
  return [users, roles, audit];
}

/* =========================================================================
 * Small helpers
 * ========================================================================= */

function normEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isAllowedDomain_(email) {
  if (!ALLOWED_EMAIL_DOMAINS || !ALLOWED_EMAIL_DOMAINS.length) return true;
  const domain = email.split('@')[1] || '';
  return ALLOWED_EMAIL_DOMAINS.some(d => domain === String(d).toLowerCase());
}

function splitList_(val) {
  return String(val || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean);
}

/** Stops user text from being read as a spreadsheet formula. */
function safeText_(val) {
  const s = String(val === null || val === undefined ? '' : val).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function fmtDateTime_(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
}

function randomBytes_(n) {
  let out = [];
  while (out.length < n) {
    const d = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()
    );
    out = out.concat(d.map(b => (b + 256) % 256));
  }
  return out.slice(0, n);
}

function randomFromCharset_(charset, count) {
  let result = '';
  while (result.length < count) {
    const bytes = randomBytes_(count * 2);
    for (let i = 0; i < bytes.length && result.length < count; i++) {
      const limit = 256 - (256 % charset.length);
      if (bytes[i] < limit) result += charset.charAt(bytes[i] % charset.length);
    }
  }
  return result;
}

function generateTempPassword_() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const special = '@#$%&*!?';
  const chars = (randomFromCharset_(upper, 3) + randomFromCharset_(lower, 4) +
    randomFromCharset_(digits, 3) + randomFromCharset_(special, 2)).split('');
  const bytes = randomBytes_(chars.length);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[i] % (i + 1);
    const t = chars[i]; chars[i] = chars[j]; chars[j] = t;
  }
  return chars.join('');
}

function getPepper_() {
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty('AUTH_PEPPER');
  if (!pepper) {
    pepper = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('AUTH_PEPPER', pepper);
  }
  return pepper;
}

function newSalt_() {
  return 's' + Utilities.getUuid().replace(/-/g, '');
}

function hashPassword_(password, salt) {
  const key = Utilities.newBlob(getPepper_() + '|' + salt).getBytes();
  let digest = Utilities.computeHmacSha256Signature(Utilities.newBlob(String(password)).getBytes(), key);
  for (let i = 1; i < HASH_ITERATIONS; i++) {
    digest = Utilities.computeHmacSha256Signature(digest, key);
  }
  return 'v1$' + Utilities.base64EncodeWebSafe(digest);
}

function constantTimeEquals_(a, b) {
  a = String(a || ''); b = String(b || '');
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function verifyPassword_(password, salt, storedHash) {
  if (!salt || !storedHash) return false;
  return constantTimeEquals_(hashPassword_(password, salt), storedHash);
}

function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))
    .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function validatePasswordStrength_(pw, email) {
  const p = String(pw || '');
  if (p.length < MIN_PASSWORD_LENGTH) throw new Error('Password must be at least ' + MIN_PASSWORD_LENGTH + ' characters.');
  if (!/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/[0-9]/.test(p) || !/[^A-Za-z0-9]/.test(p)) {
    throw new Error('Password must include an uppercase letter, a lowercase letter, a number and a special character.');
  }
  const local = String(email || '').split('@')[0];
  if (local && local.length >= 4 && p.toLowerCase().indexOf(local.toLowerCase()) !== -1) {
    throw new Error('Password must not contain your email name.');
  }
}

/* =========================================================================
 * Users & roles storage
 * ========================================================================= */

function getUsersSheet_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_USERS);
}

function rowToUser_(r, rowNum) {
  const lu = r[11];
  return {
    row: rowNum,
    email: normEmail_(r[0]),
    name: String(r[1] || '').trim(),
    employeeId: String(r[2] || '').trim(),
    designation: String(r[3] || '').trim(),
    department: String(r[4] || '').trim(),
    roles: splitList_(r[5]),
    status: String(r[6] || 'Active').trim(),
    mustChange: String(r[7] || '').trim() === 'Y',
    hash: String(r[8] || ''),
    salt: String(r[9] || ''),
    failed: Number(r[10]) || 0,
    lockedUntil: lu instanceof Date ? lu.getTime() : (lu ? new Date(lu).getTime() || 0 : 0),
    lastLogin: r[12] || '',
    sessionVersion: Number(r[13]) || 1,
    createdAt: r[14] || '',
    createdBy: String(r[15] || ''),
    updatedAt: r[16] || '',
    updatedBy: String(r[17] || ''),
    pwdChangedAt: r[18] || '',
    extraPerms: splitList_(r[19]),
    deniedPerms: splitList_(r[20])
  };
}

function userToRow_(u) {
  return [
    u.email, safeText_(u.name), safeText_(u.employeeId), safeText_(u.designation), safeText_(u.department),
    (u.roles || []).join(', '), u.status || 'Active', u.mustChange ? 'Y' : 'N',
    u.hash || '', u.salt || '', u.failed || 0, u.lockedUntil ? new Date(u.lockedUntil) : '',
    u.lastLogin || '', u.sessionVersion || 1, u.createdAt || '', u.createdBy || '',
    u.updatedAt || '', u.updatedBy || '', u.pwdChangedAt || '',
    (u.extraPerms || []).join(', '), (u.deniedPerms || []).join(', ')
  ];
}

function readUsers_() {
  const sh = getUsersSheet_();
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, USER_HEADERS.length).getValues()
    .map((r, i) => rowToUser_(r, i + 2))
    .filter(u => u.email);
}

function findUser_(email) {
  const e = normEmail_(email);
  if (!e) return null;
  return readUsers_().find(u => u.email === e) || null;
}

function writeUser_(u) {
  const sh = getUsersSheet_();
  if (!u.row) u.row = sh.getLastRow() + 1;
  sh.getRange(u.row, 1, 1, USER_HEADERS.length).setValues([userToRow_(u)]);
}

function readRoles_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ROLES);
  const last = sh ? sh.getLastRow() : 0;
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, ROLE_HEADERS.length).getValues()
    .map((r, i) => ({
      row: i + 2,
      name: String(r[0] || '').trim(),
      description: String(r[1] || '').trim(),
      permissions: splitList_(r[2]),
      system: String(r[3] || 'N').trim(),
      status: String(r[4] || 'Active').trim(),
      updatedAt: fmtDateTime_(r[5]),
      updatedBy: String(r[6] || '')
    }))
    .filter(r => r.name);
}

function resolvePermissions_(roleNames) {
  const names = roleNames || [];
  if (names.indexOf(SUPER_ADMIN_ROLE) !== -1) return PERMISSIONS.map(p => p.key);
  const valid = PERMISSIONS.map(p => p.key);
  const set = {};
  readRoles_().forEach(r => {
    if (r.status === 'Active' && names.indexOf(r.name) !== -1) {
      r.permissions.forEach(p => { if (valid.indexOf(p) !== -1) set[p] = true; });
    }
  });
  return Object.keys(set);
}

/** A user's access = permissions of their roles + permissions allowed for them − permissions denied for them. */
function resolveUserPermissions_(user) {
  if (isSuperAdmin_(user)) return PERMISSIONS.map(p => p.key);
  const valid = PERMISSIONS.map(p => p.key);
  const set = resolvePermissions_(user.roles);
  (user.extraPerms || []).forEach(p => { if (valid.indexOf(p) !== -1 && set.indexOf(p) === -1) set.push(p); });
  return set.filter(p => (user.deniedPerms || []).indexOf(p) === -1);
}

function isSuperAdmin_(u) {
  return !!u && (u.roles || []).indexOf(SUPER_ADMIN_ROLE) !== -1;
}

function countActiveSuperAdmins_() {
  return readUsers_().filter(u => u.status === 'Active' && isSuperAdmin_(u)).length;
}

function publicUser_(u) {
  return {
    email: u.email,
    name: u.name || u.email,
    employeeId: u.employeeId,
    designation: u.designation,
    department: u.department,
    roles: u.roles,
    permissions: u.permissions || resolveUserPermissions_(u),
    isSuperAdmin: isSuperAdmin_(u),
    mustChangePassword: u.mustChange
  };
}

/* =========================================================================
 * Sessions & guards (used by every server function)
 * ========================================================================= */

function putSession_(token, s) {
  CacheService.getScriptCache().put('S_' + token, JSON.stringify(s), Math.min(SESSION_IDLE_MINUTES, 360) * 60);
}

function createSession_(user) {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  putSession_(token, { e: user.email, v: user.sessionVersion });
  return token;
}

function requireUser_(token, allowPendingPasswordChange) {
  if (!token || typeof token !== 'string' || token.length < 32) {
    throw new Error('AUTH_REQUIRED: Please sign in.');
  }
  const cache = CacheService.getScriptCache();
  const raw = cache.get('S_' + token);
  if (!raw) throw new Error('AUTH_REQUIRED: Your session has expired. Please sign in again.');
  const s = JSON.parse(raw);
  const user = findUser_(s.e);
  if (!user || user.status !== 'Active' || user.sessionVersion !== s.v) {
    cache.remove('S_' + token);
    throw new Error('AUTH_REQUIRED: Your session is no longer valid. Please sign in again.');
  }
  if (user.mustChange && !allowPendingPasswordChange) {
    throw new Error('PASSWORD_CHANGE_REQUIRED: Please set a new password to continue.');
  }
  putSession_(token, s); // sliding expiry
  user.permissions = resolveUserPermissions_(user);
  return user;
}

function hasPerm_(user, perm) {
  return (user.permissions || []).indexOf(perm) !== -1;
}

function requirePermission_(token, perm) {
  const user = requireUser_(token);
  if (!hasPerm_(user, perm)) throw new Error('ACCESS_DENIED: Your role does not allow this action.');
  return user;
}

function requireAnyPermission_(token, perms) {
  const user = requireUser_(token);
  if (!perms.some(p => hasPerm_(user, p))) throw new Error('ACCESS_DENIED: Your role does not allow this action.');
  return user;
}

/* =========================================================================
 * Audit log
 * ========================================================================= */

function audit_(actor, action, target, details) {
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_AUDIT);
    if (!sh) return;
    sh.appendRow([new Date(), safeText_(actor), action, safeText_(target), safeText_(String(details || '').slice(0, 1000))]);
  } catch (e) {
    Logger.log('Audit write failed: ' + e);
  }
}

function getAuditLog(token, query, limit) {
  requirePermission_(token, 'AUDIT_VIEW');
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_AUDIT);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const max = Math.min(Number(limit) || 300, 1000);
  const scan = Math.min(last - 1, 5000);
  const vals = sh.getRange(last - scan + 1, 1, scan, AUDIT_HEADERS.length).getValues().reverse();
  const q = String(query || '').trim().toLowerCase();
  const out = [];
  for (let i = 0; i < vals.length && out.length < max; i++) {
    const r = vals[i];
    const row = { at: fmtDateTime_(r[0]), actor: String(r[1] || ''), action: String(r[2] || ''), target: String(r[3] || ''), details: String(r[4] || '') };
    if (q && [row.actor, row.action, row.target, row.details].join(' ').toLowerCase().indexOf(q) === -1) continue;
    out.push(row);
  }
  return out;
}

/* =========================================================================
 * Sign-in, sign-out, sessions (public — callable before sign-in)
 * ========================================================================= */

function login(email, password) {
  ensureSheetsInitialized_();
  const e = normEmail_(email);
  const generic = 'Invalid email or password.';
  if (!e || !password) throw new Error(generic);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const user = findUser_(e);
    if (!user || !user.hash) {
      audit_(e, 'LOGIN_FAILED', e, 'Unknown account');
      throw new Error(generic);
    }
    const now = Date.now();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new Error('This account is temporarily locked after repeated failed attempts. Try again after ' +
        fmtDateTime_(new Date(user.lockedUntil)) + ', or ask the Super Admin to unlock it.');
    }
    if (!verifyPassword_(password, user.salt, user.hash)) {
      user.failed += 1;
      let note = 'Wrong password (' + user.failed + ')';
      if (user.failed >= MAX_FAILED_LOGINS) {
        user.lockedUntil = now + LOCKOUT_MINUTES * 60000;
        user.failed = 0;
        note = 'Account locked for ' + LOCKOUT_MINUTES + ' minutes';
      }
      writeUser_(user);
      audit_(e, 'LOGIN_FAILED', e, note);
      throw new Error(generic);
    }
    if (user.status !== 'Active') {
      audit_(e, 'LOGIN_BLOCKED', e, 'Account ' + user.status);
      throw new Error('Your account is inactive. Please contact the Super Admin.');
    }
    user.failed = 0;
    user.lockedUntil = 0;
    user.lastLogin = new Date();
    writeUser_(user);
    const token = createSession_(user);
    audit_(e, 'LOGIN', e, '');
    user.permissions = resolveUserPermissions_(user);
    return { token: token, mustChangePassword: user.mustChange, user: publicUser_(user) };
  } finally {
    lock.releaseLock();
  }
}

function getSession(token) {
  try {
    const user = requireUser_(token, true);
    return { user: publicUser_(user), mustChangePassword: user.mustChange };
  } catch (e) {
    return null;
  }
}

function logout(token) {
  try {
    const raw = CacheService.getScriptCache().get('S_' + token);
    if (raw) {
      audit_(JSON.parse(raw).e, 'LOGOUT', '', '');
      CacheService.getScriptCache().remove('S_' + token);
    }
  } catch (e) { /* ignore */ }
  return { success: true };
}

function changePassword(token, currentPassword, newPassword) {
  const user = requireUser_(token, true);
  if (!verifyPassword_(currentPassword, user.salt, user.hash)) throw new Error('Current password is incorrect.');
  validatePasswordStrength_(newPassword, user.email);
  if (currentPassword === newPassword) throw new Error('New password must be different from the current password.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const fresh = findUser_(user.email);
    fresh.salt = newSalt_();
    fresh.hash = hashPassword_(newPassword, fresh.salt);
    fresh.mustChange = false;
    fresh.pwdChangedAt = new Date();
    fresh.sessionVersion += 1; // signs out every other session
    fresh.updatedAt = new Date();
    fresh.updatedBy = user.email;
    writeUser_(fresh);
    CacheService.getScriptCache().remove('S_' + token);
    const newToken = createSession_(fresh);
    audit_(user.email, 'PASSWORD_CHANGED', user.email, 'Self-service');
    fresh.permissions = resolveUserPermissions_(fresh);
    return { success: true, token: newToken, user: publicUser_(fresh) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Forgot password (email one-time code) ---------- */

function requestPasswordReset(email) {
  ensureSheetsInitialized_();
  const e = normEmail_(email);
  const msg = 'If an active account exists for this email, a 6-digit verification code has been sent to it. The code is valid for ' + OTP_TTL_MINUTES + ' minutes.';
  if (!e || !isValidEmail_(e)) throw new Error('Please enter your official email address.');

  const cache = CacheService.getScriptCache();
  const rk = 'OTPREQ_' + e;
  const n = Number(cache.get(rk) || 0);
  if (n >= OTP_MAX_REQUESTS_PER_HOUR) {
    throw new Error('Too many reset requests. Please wait an hour or contact the Super Admin.');
  }
  cache.put(rk, String(n + 1), 3600);

  const user = findUser_(e);
  if (!user || user.status !== 'Active') {
    audit_(e, 'RESET_REQUEST_IGNORED', e, user ? 'Inactive account' : 'Unknown account');
    return { message: msg };
  }
  const otp = randomFromCharset_('0123456789', 6);
  cache.put('OTP_' + e, JSON.stringify({ h: sha256Hex_(otp + '|' + e), a: 0 }), OTP_TTL_MINUTES * 60);
  try {
    MailApp.sendEmail({
      to: e,
      subject: APP_NAME + ' — password reset code',
      body:
        'Dear ' + (user.name || 'user') + ',\n\n' +
        'Your verification code to reset your password is: ' + otp + '\n\n' +
        'The code is valid for ' + OTP_TTL_MINUTES + ' minutes. If you did not request this, ignore this email ' +
        'and inform the Office of the CFAO.\n\n— ' + APP_NAME
    });
  } catch (mailErr) {
    Logger.log('OTP email failed: ' + mailErr);
    throw new Error('Could not send the email right now. Please contact the Super Admin for a password reset.');
  }
  audit_(e, 'RESET_CODE_SENT', e, '');
  return { message: msg };
}

function resetPasswordWithOtp(email, otp, newPassword) {
  ensureSheetsInitialized_();
  const e = normEmail_(email);
  const cache = CacheService.getScriptCache();
  const raw = cache.get('OTP_' + e);
  if (!raw) throw new Error('The verification code has expired or was not requested. Please request a new code.');
  const rec = JSON.parse(raw);
  if (rec.a >= 5) {
    cache.remove('OTP_' + e);
    throw new Error('Too many wrong codes. Please request a new code.');
  }
  if (!constantTimeEquals_(sha256Hex_(String(otp || '').trim() + '|' + e), rec.h)) {
    rec.a += 1;
    cache.put('OTP_' + e, JSON.stringify(rec), OTP_TTL_MINUTES * 60);
    throw new Error('Incorrect verification code.');
  }
  validatePasswordStrength_(newPassword, e);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const user = findUser_(e);
    if (!user || user.status !== 'Active') throw new Error('This account is not active.');
    user.salt = newSalt_();
    user.hash = hashPassword_(newPassword, user.salt);
    user.mustChange = false;
    user.failed = 0;
    user.lockedUntil = 0;
    user.sessionVersion += 1;
    user.pwdChangedAt = new Date();
    user.updatedAt = new Date();
    user.updatedBy = e + ' (forgot password)';
    writeUser_(user);
    cache.remove('OTP_' + e);
    audit_(e, 'PASSWORD_RESET_OTP', e, 'Reset via emailed code');
    return { success: true, message: 'Your password has been updated. Please sign in.' };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * User administration (Super Admin / ADMIN_USERS)
 * ========================================================================= */

function listUsers(token) {
  requirePermission_(token, 'ADMIN_USERS');
  const now = Date.now();
  const users = readUsers_().map(u => ({
    email: u.email,
    name: u.name,
    employeeId: u.employeeId,
    designation: u.designation,
    department: u.department,
    roles: u.roles,
    status: u.status,
    mustChange: u.mustChange,
    locked: !!(u.lockedUntil && u.lockedUntil > now),
    lockedUntil: u.lockedUntil ? fmtDateTime_(new Date(u.lockedUntil)) : '',
    lastLogin: fmtDateTime_(u.lastLogin),
    createdAt: fmtDateTime_(u.createdAt),
    createdBy: u.createdBy,
    updatedAt: fmtDateTime_(u.updatedAt),
    updatedBy: u.updatedBy,
    extraPerms: u.extraPerms,
    deniedPerms: u.deniedPerms,
    isSuperAdmin: isSuperAdmin_(u)
  }));
  const roles = readRoles_().filter(r => r.status === 'Active').map(r => ({ name: r.name, description: r.description,
    permissions: r.name === SUPER_ADMIN_ROLE ? PERMISSIONS.map(p => p.key) : r.permissions }));
  return { users: users, roles: roles, permissions: PERMISSIONS, superAdminOnly: SUPER_ADMIN_ONLY_PERMS };
}

function sendCredentialEmail_(user, tempPassword, isNew) {
  try {
    MailApp.sendEmail({
      to: user.email,
      subject: APP_NAME + (isNew ? ' — your new account' : ' — your password was reset'),
      body:
        'Dear ' + (user.name || 'user') + ',\n\n' +
        (isNew ? 'An account has been created for you.' : 'Your password has been reset by the Super Admin.') + '\n\n' +
        'Sign-in email: ' + user.email + '\n' +
        'Temporary password: ' + tempPassword + '\n\n' +
        'You will be asked to set your own password when you sign in.\n' +
        'Portal: ' + ScriptApp.getService().getUrl() + '\n\n— ' + APP_NAME
    });
    return true;
  } catch (e) {
    Logger.log('Credential email failed: ' + e);
    return false;
  }
}

function saveUser(token, data, isNew) {
  const admin = requirePermission_(token, 'ADMIN_USERS');
  data = data || {};
  const e = normEmail_(data.email);
  if (!isValidEmail_(e)) throw new Error('Enter a valid official email ID.');
  if (isNew && !isAllowedDomain_(e)) {
    throw new Error('Only official email IDs are allowed (' + ALLOWED_EMAIL_DOMAINS.join(', ') + ').');
  }
  const name = String(data.name || '').trim();
  if (!name) throw new Error('Full name is required.');

  const activeRoles = readRoles_().filter(r => r.status === 'Active').map(r => r.name);
  const roles = (Array.isArray(data.roles) ? data.roles : []).map(String).filter(r => activeRoles.indexOf(r) !== -1);
  if (!roles.length) throw new Error('Assign at least one role.');
  if (roles.indexOf(SUPER_ADMIN_ROLE) !== -1 && !isSuperAdmin_(admin)) {
    throw new Error('Only a Super Admin can assign the Super Admin role.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let user = findUser_(e);
    let tempPassword = '';
    let emailSent = false;
    if (isNew) {
      if (user) throw new Error('A user with this email already exists.');
      tempPassword = generateTempPassword_();
      const salt = newSalt_();
      user = {
        email: e, status: 'Active', mustChange: true, salt: salt, hash: hashPassword_(tempPassword, salt),
        failed: 0, lockedUntil: 0, sessionVersion: 1, createdAt: new Date(), createdBy: admin.email
      };
    } else {
      if (!user) throw new Error('User not found.');
      if (isSuperAdmin_(user) && !isSuperAdmin_(admin)) throw new Error('Only a Super Admin can modify a Super Admin account.');
      if (isSuperAdmin_(user) && roles.indexOf(SUPER_ADMIN_ROLE) === -1) {
        if (user.email === admin.email) throw new Error('You cannot remove your own Super Admin role.');
        if (user.status === 'Active' && countActiveSuperAdmins_() <= 1) throw new Error('At least one active Super Admin is required.');
      }
    }
    const validPerms = PERMISSIONS.map(p => p.key);
    const cleanPerms = list => (Array.isArray(list) ? list : []).map(String).filter(p => validPerms.indexOf(p) !== -1);
    if (data.extraPerms !== undefined || data.deniedPerms !== undefined) {
      const extra = cleanPerms(data.extraPerms);
      const denied = cleanPerms(data.deniedPerms).filter(p => extra.indexOf(p) === -1);
      const before = user.extraPerms || [];
      const newlyGranted = extra.filter(p => before.indexOf(p) === -1);
      if (!isSuperAdmin_(admin) && newlyGranted.some(p => SUPER_ADMIN_ONLY_PERMS.indexOf(p) !== -1)) {
        throw new Error('Only a Super Admin can give user, role or configuration-transfer administration.');
      }
      user.extraPerms = extra;
      user.deniedPerms = denied;
    }
    user.name = name;
    user.employeeId = String(data.employeeId || '').trim();
    user.designation = String(data.designation || '').trim();
    user.department = String(data.department || '').trim();
    user.roles = roles;
    user.updatedAt = new Date();
    user.updatedBy = admin.email;
    writeUser_(user);

    if (isNew && data.sendEmail !== false) emailSent = sendCredentialEmail_(user, tempPassword, true);
    audit_(admin.email, isNew ? 'USER_CREATED' : 'USER_UPDATED', e, 'Roles: ' + roles.join(', ') +
      ((user.extraPerms || []).length ? ' | Also allowed: ' + user.extraPerms.join(', ') : '') +
      ((user.deniedPerms || []).length ? ' | Denied: ' + user.deniedPerms.join(', ') : ''));
    return { success: true, email: e, tempPassword: isNew ? tempPassword : '', emailSent: emailSent };
  } finally {
    lock.releaseLock();
  }
}

function getUserForAdmin_(admin, email) {
  const user = findUser_(email);
  if (!user) throw new Error('User not found.');
  if (isSuperAdmin_(user) && !isSuperAdmin_(admin)) throw new Error('Only a Super Admin can change a Super Admin account.');
  return user;
}

function setUserStatus(token, email, status) {
  const admin = requirePermission_(token, 'ADMIN_USERS');
  if (['Active', 'Inactive'].indexOf(status) === -1) throw new Error('Invalid status.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const user = getUserForAdmin_(admin, email);
    if (status === 'Inactive') {
      if (user.email === admin.email) throw new Error('You cannot deactivate your own account.');
      if (isSuperAdmin_(user) && user.status === 'Active' && countActiveSuperAdmins_() <= 1) {
        throw new Error('At least one active Super Admin is required.');
      }
      user.sessionVersion += 1;
    }
    user.status = status;
    user.updatedAt = new Date();
    user.updatedBy = admin.email;
    writeUser_(user);
    audit_(admin.email, status === 'Active' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', user.email, '');
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function adminResetPassword(token, email, sendEmail) {
  const admin = requirePermission_(token, 'ADMIN_USERS');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const user = getUserForAdmin_(admin, email);
    const temp = generateTempPassword_();
    user.salt = newSalt_();
    user.hash = hashPassword_(temp, user.salt);
    user.mustChange = true;
    user.failed = 0;
    user.lockedUntil = 0;
    user.sessionVersion += 1;
    user.pwdChangedAt = new Date();
    user.updatedAt = new Date();
    user.updatedBy = admin.email;
    writeUser_(user);
    const emailSent = sendEmail === false ? false : sendCredentialEmail_(user, temp, false);
    audit_(admin.email, 'PASSWORD_RESET_BY_ADMIN', user.email, emailSent ? 'Emailed to user' : 'Not emailed');
    return { success: true, email: user.email, tempPassword: temp, emailSent: emailSent };
  } finally {
    lock.releaseLock();
  }
}

function unlockUser(token, email) {
  const admin = requirePermission_(token, 'ADMIN_USERS');
  const user = getUserForAdmin_(admin, email);
  user.failed = 0;
  user.lockedUntil = 0;
  user.updatedAt = new Date();
  user.updatedBy = admin.email;
  writeUser_(user);
  audit_(admin.email, 'USER_UNLOCKED', user.email, '');
  return { success: true };
}

function forceLogoutUser(token, email) {
  const admin = requirePermission_(token, 'ADMIN_USERS');
  const user = getUserForAdmin_(admin, email);
  user.sessionVersion += 1;
  user.updatedAt = new Date();
  user.updatedBy = admin.email;
  writeUser_(user);
  audit_(admin.email, 'USER_SESSIONS_REVOKED', user.email, '');
  return { success: true };
}

/* =========================================================================
 * Roles & permissions
 * ========================================================================= */

function listRoles(token) {
  requireAnyPermission_(token, ['ADMIN_ROLES', 'ADMIN_USERS']);
  const users = readUsers_();
  const roles = readRoles_().map(r => Object.assign({}, r, {
    userCount: users.filter(u => u.roles.indexOf(r.name) !== -1).length,
    permissions: r.name === SUPER_ADMIN_ROLE ? PERMISSIONS.map(p => p.key) : r.permissions
  }));
  return { roles: roles, permissions: PERMISSIONS, superAdminOnly: SUPER_ADMIN_ONLY_PERMS };
}

function saveRole(token, role, isNew) {
  const admin = requirePermission_(token, 'ADMIN_ROLES');
  role = role || {};
  const name = String(role.name || '').trim();
  if (!name || name.length > 60) throw new Error('Role name is required (max 60 characters).');
  if (/[,\n]/.test(name)) throw new Error('Role name cannot contain commas.');
  const valid = PERMISSIONS.map(p => p.key);
  const perms = (Array.isArray(role.permissions) ? role.permissions : []).filter(p => valid.indexOf(p) !== -1);
  if (!isSuperAdmin_(admin) && perms.some(p => SUPER_ADMIN_ONLY_PERMS.indexOf(p) !== -1)) {
    throw new Error('Only a Super Admin can grant user, role or configuration-transfer administration.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ROLES);
    const roles = readRoles_();
    const existing = roles.find(r => r.name.toLowerCase() === name.toLowerCase());
    if (isNew) {
      if (existing) throw new Error('A role with this name already exists.');
      sh.appendRow([safeText_(name), safeText_(role.description), perms.join(', '), 'N', 'Active', new Date(), admin.email]);
    } else {
      if (!existing) throw new Error('Role not found.');
      if (existing.name === SUPER_ADMIN_ROLE) throw new Error('The Super Admin role always has every permission and cannot be edited.');
      const status = role.status === 'Inactive' ? 'Inactive' : 'Active';
      sh.getRange(existing.row, 2, 1, 6).setValues([[safeText_(role.description), perms.join(', '), existing.system, status, new Date(), admin.email]]);
    }
    audit_(admin.email, isNew ? 'ROLE_CREATED' : 'ROLE_UPDATED', name, perms.join(', '));
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteRole(token, name) {
  const admin = requirePermission_(token, 'ADMIN_ROLES');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const role = readRoles_().find(r => r.name === name);
    if (!role) throw new Error('Role not found.');
    if (role.system === 'Y') throw new Error('System roles cannot be deleted.');
    const inUse = readUsers_().filter(u => u.roles.indexOf(name) !== -1).length;
    if (inUse) throw new Error('This role is assigned to ' + inUse + ' user(s). Reassign them first.');
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ROLES).deleteRow(role.row);
    audit_(admin.email, 'ROLE_DELETED', name, '');
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================================
 * Bootstrap — run from the Apps Script editor only
 * ========================================================================= */

/** Creates (or resets) the Super Admins listed in INITIAL_SUPER_ADMINS. Run once from the editor. */
function createInitialSuperAdmins() {
  const active = normEmail_(Session.getActiveUser().getEmail());
  const effective = normEmail_(Session.getEffectiveUser().getEmail());
  if (!active || active !== effective) {
    throw new Error('Run createInitialSuperAdmins() from the Apps Script editor while signed in as the script owner.');
  }
  ensureSheetsInitialized_(true);
  const done = [];
  INITIAL_SUPER_ADMINS.forEach(a => {
    const e = normEmail_(a.email);
    let user = findUser_(e);
    if (!user) user = { email: e, createdAt: new Date(), createdBy: active, sessionVersion: 1, roles: [] };
    if (user.roles.indexOf(SUPER_ADMIN_ROLE) === -1) user.roles.push(SUPER_ADMIN_ROLE);
    user.name = user.name || a.name;
    user.status = 'Active';
    user.salt = newSalt_();
    user.hash = hashPassword_(a.password, user.salt);
    user.mustChange = true;
    user.failed = 0;
    user.lockedUntil = 0;
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    user.updatedAt = new Date();
    user.updatedBy = active + ' (createInitialSuperAdmins)';
    writeUser_(user);
    audit_(active, 'SUPER_ADMIN_CREATED', e, 'Initial Super Admin');
    done.push(e);
  });
  const msg = 'Super Admins ready: ' + done.join(', ') + '. Each must set a new password at first sign-in.';
  Logger.log(msg);
  return msg;
}

function setupSuperAdmin() {
  const active = normEmail_(Session.getActiveUser().getEmail());
  const effective = normEmail_(Session.getEffectiveUser().getEmail());
  if (!active || active !== effective) {
    throw new Error('Run setupSuperAdmin() from the Apps Script editor while signed in as the script owner.');
  }
  ensureSheetsInitialized_(true);
  const e = normEmail_(SUPER_ADMIN_EMAIL || active);
  if (!isValidEmail_(e)) throw new Error('SUPER_ADMIN_EMAIL is not a valid email address.');

  const temp = generateTempPassword_();
  let user = findUser_(e);
  if (!user) {
    user = { email: e, name: 'Super Admin', createdAt: new Date(), createdBy: active, sessionVersion: 1, roles: [] };
  }
  if (user.roles.indexOf(SUPER_ADMIN_ROLE) === -1) user.roles.push(SUPER_ADMIN_ROLE);
  user.status = 'Active';
  user.salt = newSalt_();
  user.hash = hashPassword_(temp, user.salt);
  user.mustChange = true;
  user.failed = 0;
  user.lockedUntil = 0;
  user.sessionVersion = (user.sessionVersion || 1) + 1;
  user.updatedAt = new Date();
  user.updatedBy = active + ' (setupSuperAdmin)';
  writeUser_(user);
  audit_(active, 'SUPER_ADMIN_SETUP', e, 'Bootstrap / recovery');

  const emailed = sendCredentialEmail_(user, temp, false);
  const msg = 'Super Admin ready: ' + e + ' | Temporary password: ' + temp +
    (emailed ? ' (also emailed)' : '') + ' | You must change it at first sign-in.';
  Logger.log(msg);
  console.log(msg);
  return msg;
}
