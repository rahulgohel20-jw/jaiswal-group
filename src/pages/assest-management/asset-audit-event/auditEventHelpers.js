import {
  getAllEmployees,
  getEmployeeById,
  getPages,
  getUnscannedAssetAuditItems,
  getUserRightsByRole,
} from '@/services/apiServices';

export const AUDIT_STATUS_CONFIG = {
  NOT_STARTED: {
    label: 'Not Started',
    className: 'text-amber-700 border-amber-200 bg-amber-50',
  },
  STARTED: {
    label: 'Started',
    className: 'text-blue-700 border-blue-200 bg-blue-50',
  },
  PAUSED: {
    label: 'Paused',
    className: 'text-orange-700 border-orange-200 bg-orange-50',
  },
  PENDING_APPROVAL: {
    label: 'Pending Approval',
    className: 'text-purple-700 border-purple-200 bg-purple-50',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'text-emerald-700 border-emerald-200 bg-emerald-50',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'text-red-700 border-red-200 bg-red-50',
  },
};

export const DISCREPANCY_STATUS_OPTIONS = [
  { value: 'MISSING', label: 'Missing', className: 'bg-red-50 text-red-700 border-red-200' },
  { value: 'SENT_FOR_REPAIR', label: 'Sent for Repair', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'TRANSFERRED', label: 'Transferred', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'DAMAGED', label: 'Damaged', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  { value: 'OTHER', label: 'Other', className: 'bg-gray-100 text-gray-700 border-gray-200' },
];

export const DISCREPANCY_STATUS_MAP = DISCREPANCY_STATUS_OPTIONS.reduce((acc, item) => {
  acc[item.value] = item;
  return acc;
}, {});

export const getDiscrepancyStatusMeta = (status) => {
  const key = String(status || '').toUpperCase();
  return (
    DISCREPANCY_STATUS_MAP[key] || {
      value: key,
      label: status || 'Unknown',
      className: 'bg-gray-100 text-gray-700 border-gray-200',
    }
  );
};

export const isAuditWindowExpired = (endDateTimeStr) => {
  const endDate = parseAuditDateTime(endDateTimeStr);
  if (!endDate || Number.isNaN(endDate.getTime())) return false;
  return new Date() > endDate;
};

/**
 * Extracts unique non-empty category names sorted alphabetically from an asset list.
 */
export const extractCategoryOptions = (assets = []) => {
  const seen = new Set();
  (assets || []).forEach((asset) => {
    const cat = String(asset?.categoryName || '').trim();
    if (cat && cat !== '-') {
      seen.add(cat);
    }
  });
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
};

/**
 * Extracts unique non-empty location names sorted alphabetically from an asset list.
 */
export const extractLocationOptions = (assets = []) => {
  const seen = new Set();
  (assets || []).forEach((asset) => {
    const unitLocs = Array.isArray(asset?.unitLocationNames) ? asset.unitLocationNames : [];
    if (unitLocs.length > 0) {
      unitLocs.forEach((loc) => {
        const trimmed = String(loc || '').trim();
        if (trimmed && trimmed !== '-') seen.add(trimmed);
      });
    } else {
      const loc = String(asset?.locationName || '').trim();
      if (loc && loc !== '-') seen.add(loc);
    }
  });
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
};

/**
 * Filters an asset list by optional category name, location name, and search text.
 */
export const filterAuditAssets = (
  assets = [],
  { search = '', category = 'ALL', location = 'ALL' } = {}
) => {
  const term = String(search || '').trim().toLowerCase();
  const catFilter = String(category || 'ALL').trim();
  const locFilter = String(location || 'ALL').trim();

  return (assets || []).filter((asset) => {
    if (catFilter && catFilter !== 'ALL') {
      const assetCat = String(asset?.categoryName || '').trim();
      if (assetCat.toLowerCase() !== catFilter.toLowerCase()) {
        return false;
      }
    }

    if (locFilter && locFilter !== 'ALL') {
      const unitLocs = Array.isArray(asset?.unitLocationNames) ? asset.unitLocationNames : [];
      const fallbackLoc = String(asset?.locationName || '').trim();
      const targetLower = locFilter.toLowerCase();
      const matchesLoc =
        unitLocs.some((l) => String(l || '').trim().toLowerCase() === targetLower) ||
        fallbackLoc.toLowerCase() === targetLower;
      if (!matchesLoc) {
        return false;
      }
    }

    if (!term) return true;
    const fields = [
      asset?.itemName,
      asset?.assetCode,
      asset?.categoryName,
      asset?.brandName,
      asset?.modelNumber,
      asset?.serialNumber,
      asset?.locationName,
      asset?.uuid,
      asset?.discrepancyStatus,
      asset?.remarks,
      ...(asset?.unitLocationNames || []),
      ...(asset?.unscannedQrUuids || []),
      ...(asset?.subDetails || []).map((s) => s?.uuid || s?.serialNumber),
    ];
    return fields.some((f) => String(f || '').toLowerCase().includes(term));
  });
};

/**
 * Parses "DD/MM/YYYY hh:mm:ss A" (or ISO/standard date string) into a Date object.
 */
export const parseAuditDateTime = (dateTimeStr) => {
  if (!dateTimeStr) return null;
  const parts = String(dateTimeStr).trim().split(' ');
  if (parts.length < 2 || !parts[0].includes('/')) {
    return new Date(dateTimeStr);
  }

  const [day, month, year] = parts[0].split('/').map(Number);
  const timeParts = parts[1].split(':').map(Number);
  let hours = timeParts[0] || 0;
  const minutes = timeParts[1] || 0;
  const seconds = timeParts[2] || 0;
  const modifier = parts[2]?.toUpperCase();

  if (modifier === 'PM' && hours < 12) hours += 12;
  if (modifier === 'AM' && hours === 12) hours = 0;

  return new Date(year, month - 1, day, hours, minutes, seconds);
};

/**
 * Extracts only the display date portion (DD/MM/YYYY) from datetime strings.
 */
export const formatDateOnly = (dateTimeStr) => {
  if (!dateTimeStr) return '-';
  const trimmed = String(dateTimeStr).trim();
  return trimmed.includes(' ') ? trimmed.split(' ')[0] : trimmed;
};

const extractUnscannedList = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];

  const candidateKeys = [
    'unscannedAssets',
    'remainingAssets',
    'assetDetails',
    'unscannedItems',
    'remainingItems',
    'assets',
    'items',
    'content',
    'list',
    'data',
  ];

  for (const key of candidateKeys) {
    if (Array.isArray(raw[key])) {
      return raw[key];
    }
  }
  return [];
};

const normalizeSubDetail = (sub, idx, fallbackLocation = '') => {
  if (typeof sub === 'string') {
    return {
      id: `${idx}-${sub}`,
      uuid: sub,
      serialNumber: '',
      locationName: fallbackLocation,
      qty: 1,
    };
  }
  return {
    id: sub?.id ?? sub?.qrId ?? idx,
    uuid: sub?.uuid || sub?.qrUuid || sub?.qrCode || '',
    serialNumber: sub?.serialNumber || sub?.assetSerialNumber || '',
    locationName:
      sub?.assetUnitLocationName || sub?.locationName || sub?.subLocationName || fallbackLocation,
    qty: Number(sub?.qty ?? sub?.quantity ?? 1) || 1,
  };
};

const normalizeUnscannedItem = (item, idx) => {
  const unitLocationNames = Array.isArray(item?.unitLocationNames)
    ? item.unitLocationNames.filter(Boolean)
    : [];
  const locationName =
    item?.assetUnitLocationName ||
    item?.locationName ||
    item?.subOutletName ||
    (unitLocationNames.length > 0 ? unitLocationNames.join(', ') : '');

  const rawSub =
    item?.subDetails ||
    item?.unscannedDetails ||
    item?.unscannedSubDetails ||
    item?.unscannedItems ||
    item?.qrDetails ||
    item?.qrCodes ||
    item?.unscannedQrUuids ||
    item?.items ||
    (Array.isArray(item?.unscannedQrUuids) && item.unscannedQrUuids.length > 0
      ? item.unscannedQrUuids
      : []);

  const subDetails = Array.isArray(rawSub)
    ? rawSub.map((sub, sIdx) => normalizeSubDetail(sub, sIdx, locationName))
    : [];

  const remainingQty =
    item?.remainingQty ??
    item?.unscannedQty ??
    item?.pendingQty ??
    item?.totalUnscannedQty ??
    item?.totalRemainingQty ??
    item?.qty ??
    item?.quantity ??
    (subDetails.length > 0 ? subDetails.length : 1);

  const locationFromList = Array.isArray(item?.unitLocationNames)
    ? item.unitLocationNames.filter(Boolean).join(', ')
    : '';

  const assignedQty = Number(item?.assignedQty ?? 0) || 0;
  const scannedQty = Number(item?.scannedQty ?? 0) || 0;
  const reconciledQty = Number(item?.reconciledQty ?? item?.discrepancyQty ?? 0) || 0;
  const unaccountedQtyRaw =
    item?.unaccountedQty ??
    item?.remainingUnaccountedQty ??
    Math.max(0, Number(remainingQty || 0) - reconciledQty);
  const unaccountedQty = Math.max(0, Number(unaccountedQtyRaw) || 0);

  const existingDiscrepancies = Array.isArray(item?.existingDiscrepancies || item?.discrepancies)
    ? (item.existingDiscrepancies || item.discrepancies).map((d, dIdx) => ({
        id: d?.id ?? d?.discrepancyId ?? `disc-${idx}-${dIdx}`,
        assetId: d?.assetId ?? item?.assetId ?? item?.id ?? null,
        uuid: d?.uuid || '',
        qty: Number(d?.qty ?? d?.quantity ?? 1) || 1,
        discrepancyStatus: d?.discrepancyStatus || d?.status || 'OTHER',
        remarks: d?.remarks || '',
        recordedBy: d?.recordedBy ?? null,
        recordedByName: d?.recordedByName || '',
        recordedAt: d?.recordedAt || '',
      }))
    : [];

  const custodians = Array.isArray(item?.custodians || item?.expectedCustodians)
    ? (item.custodians || item.expectedCustodians)
        .map((c) => {
          if (typeof c === 'string') return { type: '', id: null, name: c };
          const type = String(c?.type || c?.custodianType || '').toUpperCase();
          const id = c?.id ?? c?.value ?? c?.custodianValue ?? null;
          const name = c?.name || c?.custodianName || c?.label || '';
          return name || id ? { type, id, name: name || `${type} #${id}` } : null;
        })
        .filter(Boolean)
    : [];

  return {
    id: item?.id ?? item?.assetId ?? item?.assetQrId ?? `unscanned-${idx}`,
    assetId: item?.assetId ?? item?.id ?? null,
    itemName: item?.itemName || item?.assetName || item?.name || '-',
    assetCode: item?.assetCode || item?.code || '',
    categoryName: item?.categoryName || item?.category || '-',
    brandName: item?.brandName || item?.brand || '',
    modelNumber: item?.modelNumber || '',
    serialNumber: item?.serialNumber || '',
    unitLocationNames,
    locationName,
    custodians,
    uuid: item?.uuid || item?.qrUuid || item?.qrCode || '',
    unscannedQrUuids: Array.isArray(item?.unscannedQrUuids)
      ? item.unscannedQrUuids.filter(Boolean)
      : [],
    assignedQty,
    scannedQty,
    reconciledQty,
    unaccountedQty,
    remainingQty: Number(remainingQty) || 0,
    scanStatus: item?.scanStatus || '',
    generatedQrCount: Number(item?.generatedQrCount ?? 0) || 0,
    existingDiscrepancies,
    subDetails,
  };
};

/**
 * Normalizes the GET /api/asset-audit/unscanned response into a uniform structure.
 */
export const normalizeUnscannedResponse = (res) => {
  const raw = res?.data?.data ?? res?.data ?? res;
  const list = extractUnscannedList(raw);
  const items = list.map(normalizeUnscannedItem);

  const computedTotalItems = items.reduce((sum, item) => sum + (Number(item.remainingQty) || 0), 0);
  const computedReconciledQty = items.reduce((sum, item) => sum + (Number(item.reconciledQty) || 0), 0);
  const computedUnaccountedQty = items.reduce((sum, item) => sum + (Number(item.unaccountedQty) || 0), 0);

  const totalAssets =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Number(
        raw.totalAssetsPending ??
        raw.totalUnscannedAssets ??
        raw.totalRemainingAssets ??
        items.length
      )
      : items.length;
  const totalItems =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Number(
        raw.totalRemainingQty ??
        raw.totalUnscannedItems ??
        raw.totalRemainingItems ??
        raw.totalUnscannedQty ??
        computedTotalItems
      )
      : computedTotalItems;

  const totalReconciledQty =
    raw && typeof raw === 'object' && !Array.isArray(raw) && raw.totalReconciledQty != null
      ? Number(raw.totalReconciledQty)
      : computedReconciledQty;

  const totalUnaccountedQty =
    raw && typeof raw === 'object' && !Array.isArray(raw) && raw.totalUnaccountedQty != null
      ? Number(raw.totalUnaccountedQty)
      : computedUnaccountedQty;

  const readyForSubmission =
    raw && typeof raw === 'object' && !Array.isArray(raw) && typeof raw.readyForSubmission === 'boolean'
      ? raw.readyForSubmission
      : totalUnaccountedQty === 0;

  return {
    items,
    totalAssets: Number.isFinite(totalAssets) ? totalAssets : items.length,
    totalItems: Number.isFinite(totalItems) ? totalItems : computedTotalItems,
    totalReconciledQty: Number.isFinite(totalReconciledQty) ? totalReconciledQty : computedReconciledQty,
    totalUnaccountedQty: Number.isFinite(totalUnaccountedQty) ? totalUnaccountedQty : computedUnaccountedQty,
    readyForSubmission,
  };
};

/**
 * Fetches remaining (unscanned) assets for an audit event via /api/asset-audit/unscanned.
 */
export const fetchUnscannedAssetsForEvent = async (auditEventId) => {
  const eventId = Number(auditEventId);
  if (!eventId) {
    return {
      items: [],
      totalAssets: 0,
      totalItems: 0,
      totalReconciledQty: 0,
      totalUnaccountedQty: 0,
      readyForSubmission: false,
    };
  }
  const res = await getUnscannedAssetAuditItems(eventId, '');
  return normalizeUnscannedResponse(res);
};

/**
 * Resolves employees eligible to approve asset audits based on User Rights / Role Rights
 * (checks Asset Audit Approval / Approve Asset Audit page rights or Asset Audit Event approve right, plus Admin).
 */
export const fetchRightsBasedAuditApprovers = async (organizationId = null) => {
  try {
    const [empRes, pagesRes] = await Promise.all([
      getAllEmployees(0).catch(() => null),
      getPages(false, true).catch(() => null),
    ]);

    const empBody = empRes?.data?.data ?? empRes?.data ?? empRes;
    const rawEmployees = Array.isArray(empBody)
      ? empBody
      : Array.isArray(empBody?.content)
        ? empBody.content
        : Array.isArray(empBody?.employees)
          ? empBody.employees
          : [];

    const modules = pagesRes?.data?.data?.ModuleWiseUserRights ?? [];
    const approvalPageIds = new Set();
    const auditEventPageIds = new Set();
    modules.forEach((m) => {
      (m.userRightsPages ?? []).forEach((p) => {
        const name = String(p.pagename || p.pageName || '').trim().toLowerCase();
        const pid = Number(p.pageId ?? p.pageid ?? p.id ?? 0);
        if (!pid) return;
        if (
          name === 'asset audit approval' ||
          name === 'approve asset audit' ||
          name === 'audit approval'
        ) {
          approvalPageIds.add(pid);
        }
        if (name === 'asset audit event') {
          auditEventPageIds.add(pid);
        }
      });
    });

    const uniqueRoleIds = Array.from(
      new Set(
        rawEmployees
          .map((e) => Number(e?.roleId ?? e?.role?.id ?? 0))
          .filter((id) => id > 0)
      )
    );

    const eligibleRoleIds = new Set();
    await Promise.all(
      uniqueRoleIds.map(async (roleId) => {
        try {
          const rRes = await getUserRightsByRole(roleId);
          const userRights = rRes?.data?.data?.UserRights ?? [];
          let hasRight = false;
          userRights.forEach((mod) => {
            (mod.userRights ?? []).forEach((right) => {
              const pid = Number(right.pageid ?? right.pageId ?? 0);
              if (approvalPageIds.has(pid)) {
                if (
                  right.view ||
                  right.add ||
                  right.edit ||
                  right.approve ||
                  right.canApprove
                ) {
                  hasRight = true;
                }
              }
              if (auditEventPageIds.has(pid)) {
                if (right.approve || right.canApprove || right.isApprove) {
                  hasRight = true;
                }
              }
            });
          });
          if (hasRight) {
            eligibleRoleIds.add(String(roleId));
          }
        } catch {
          // Skip role rights lookup errors individually
        }
      })
    );

    const orgIdNum = Number(organizationId || 0);
    const eligible = rawEmployees.filter((emp) => {
      if (!emp || emp.active === false || emp.isActive === false || emp.deleted === true) {
        return false;
      }
      const userType = String(emp.userType || emp.roleName || emp.role?.name || '').toUpperCase();
      const isRoleAdmin =
        userType.includes('ADMIN') ||
        emp.isAdmin === true ||
        emp.is_admin === true;
      const empRoleId = String(emp.roleId ?? emp.role?.id ?? '');
      const hasRoleRight = eligibleRoleIds.has(empRoleId);

      if (!isRoleAdmin && !hasRoleRight) return false;

      if (orgIdNum > 0 && Array.isArray(emp.accessAssignments) && emp.accessAssignments.length > 0) {
        const hasOrgAccess = emp.accessAssignments.some(
          (a) =>
            Number(a?.outletId || 0) === orgIdNum ||
            Number(a?.organizationId || 0) === orgIdNum ||
            String(a?.userLevel || '').toUpperCase() === 'GROUP' ||
            String(a?.userLevel || '').toUpperCase() === 'SUB_COMPANY'
        );
        if (!hasOrgAccess && !isRoleAdmin) return false;
      }
      return true;
    });

    return eligible.map((emp) => {
      const fullName =
        [emp.firstName, emp.middlename, emp.lastName].filter(Boolean).join(' ').trim() ||
        emp.fullName ||
        emp.name ||
        emp.username ||
        `User #${emp.id}`;
      const roleLabel = emp.roleName || emp.role?.name || emp.userType || '';
      return {
        value: String(emp.id),
        label: roleLabel ? `${fullName} (${roleLabel})` : fullName,
        name: fullName,
        roleLabel,
      };
    });
  } catch (err) {
    console.error('Failed to fetch rights-based audit approvers:', err);
    return [];
  }
};

let cachedAuditUserMap = null;
let pendingAuditUserMapPromise = null;

const formatEmployeeDisplayName = (emp) => {
  if (!emp || typeof emp !== 'object') return '';
  const full = [emp.firstName, emp.middlename, emp.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  return full || emp.fullName || emp.empname || emp.name || emp.username || '';
};

/**
 * Loads and caches an ID -> Display Name map of employees for audit event/approval trails.
 */
export const fetchAuditUserMap = async (extraUserIds = []) => {
  if (!cachedAuditUserMap) {
    if (!pendingAuditUserMapPromise) {
      pendingAuditUserMapPromise = getAllEmployees(0)
        .then((res) => {
          const body = res?.data?.data ?? res?.data ?? res;
          const list = Array.isArray(body)
            ? body
            : Array.isArray(body?.content)
              ? body.content
              : Array.isArray(body?.employees)
                ? body.employees
                : [];
          const map = {};
          list.forEach((emp) => {
            if (emp?.id != null) {
              const name = formatEmployeeDisplayName(emp);
              if (name) map[String(emp.id)] = name;
            }
          });
          cachedAuditUserMap = map;
          return map;
        })
        .catch(() => ({}))
        .finally(() => {
          pendingAuditUserMapPromise = null;
        });
    }
    await pendingAuditUserMapPromise;
  }

  const map = cachedAuditUserMap || {};
  const missingIds = (extraUserIds || [])
    .map((id) => Number(id || 0))
    .filter((id) => id > 0 && !map[String(id)]);

  if (missingIds.length > 0) {
    await Promise.all(
      Array.from(new Set(missingIds)).map(async (uid) => {
        try {
          const res = await getEmployeeById(uid);
          const emp = res?.data?.data ?? res?.data ?? res;
          const name = formatEmployeeDisplayName(emp);
          if (name) {
            map[String(uid)] = name;
          }
        } catch {
          // Ignore individual lookup failure
        }
      })
    );
  }

  return { ...map };
};

export const resolveAuditUserName = (userId, explicitName = '', userMap = {}, fallback = '-') => {
  const trimmedExplicit = String(explicitName || '').trim();
  if (trimmedExplicit) return trimmedExplicit;
  if (userId != null && userId !== '' && Number(userId) > 0) {
    const mapped = userMap?.[String(userId)];
    if (mapped) return mapped;
    return `User #${userId}`;
  }
  return fallback;
};
