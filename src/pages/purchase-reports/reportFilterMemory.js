// Remembers the filters last used for each report, per user and company, in this browser.
import { getData, setData } from '@/lib/storage';

const LISTS = [
  ['outletIds', 'unit'],
  ['subOutletIds', 'site'],
  ['vendorIds', 'vendor'],
  ['categoryIds', 'category', 'categories'],
  ['rawMaterialIds', 'item'],
  ['statuses', 'status', 'statuses'],
];

const storageKey = (companyId) => {
  const userCode =
    localStorage.getItem('userCode') || sessionStorage.getItem('userCode') || '';
  return `purchaseReportFilters:${userCode}:${companyId || 0}`;
};

const hasSelection = (f) =>
  LISTS.some(([field]) => f[field]?.length > 0) ||
  Boolean(f.fromDate || f.toDate) ||
  Boolean(f.expiringDays && f.expiringDays !== '30');

export const getSavedFilters = (companyId) => getData(storageKey(companyId)) || {};

export const clearSavedFilters = (companyId, type) => {
  const all = getSavedFilters(companyId);
  delete all[type];
  setData(storageKey(companyId), all);
};

export const saveFilters = (companyId, type, filters) => {
  if (!hasSelection(filters)) {
    clearSavedFilters(companyId, type);
    return;
  }
  setData(storageKey(companyId), {
    ...getSavedFilters(companyId),
    [type]: { ...filters, savedAt: Date.now() },
  });
};

const toDisplayDate = (value) => value.split('-').reverse().join('/');

export const describeFilters = (f) => {
  const parts = [];
  if (f.fromDate || f.toDate) {
    const from = f.fromDate ? toDisplayDate(f.fromDate) : 'Start';
    const to = f.toDate ? toDisplayDate(f.toDate) : 'Today';
    parts.push(`${from} to ${to}`);
  }
  LISTS.forEach(([field, one, many]) => {
    const count = f[field]?.length || 0;
    if (count) parts.push(`${count} ${count > 1 ? many || `${one}s` : one}`);
  });
  if (f.expiringDays && f.expiringDays !== '30') parts.push(`${f.expiringDays} days`);
  return parts.join(', ');
};

// A filter the report does not offer is never sent
export const buildReportPayload = (report, format, filters, companyId) => {
  const offers = (name) => report.filters.includes(name);
  const numbers = (name, values) => (offers(name) ? (values || []).map(Number) : []);
  const outletIds = (filters.outletIds || []).map(Number);

  return {
    type: report.type,
    format,
    fromDate: filters.fromDate || null,
    toDate: filters.toDate || null,
    companyId: outletIds.length !== 1 && companyId ? Number(companyId) : null,
    outletIds,
    subOutletIds: numbers('subOutlet', filters.subOutletIds),
    vendorIds: numbers('vendor', filters.vendorIds),
    categoryIds: numbers('category', filters.categoryIds),
    rawMaterialIds: numbers('rawMaterial', filters.rawMaterialIds),
    statuses: offers('status') ? filters.statuses || [] : [],
    expiringDays:
      offers('expiringDays') && Number(filters.expiringDays) > 0
        ? Number(filters.expiringDays)
        : null,
  };
};
