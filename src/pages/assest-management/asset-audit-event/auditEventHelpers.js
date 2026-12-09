import { getUnscannedAssetAuditItems } from '@/services/apiServices';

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
  COMPLETED: {
    label: 'Completed',
    className: 'text-emerald-700 border-emerald-200 bg-emerald-50',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'text-red-700 border-red-200 bg-red-50',
  },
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
    uuid: item?.uuid || item?.qrUuid || item?.qrCode || '',
    unscannedQrUuids: Array.isArray(item?.unscannedQrUuids)
      ? item.unscannedQrUuids.filter(Boolean)
      : [],
    assignedQty: Number(item?.assignedQty ?? 0),
    scannedQty: Number(item?.scannedQty ?? 0),
    assignedQty: Number(item?.assignedQty ?? 0) || 0,
    scannedQty: Number(item?.scannedQty ?? 0) || 0,
    remainingQty: Number(remainingQty) || 0,
    scanStatus: item?.scanStatus || '',
    generatedQrCount: Number(item?.generatedQrCount ?? 0),
    generatedQrCount: Number(item?.generatedQrCount ?? 0) || 0,
    scanStatus: item?.scanStatus || '',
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

  return {
    items,
    totalAssets: Number.isFinite(totalAssets) ? totalAssets : items.length,
    totalItems: Number.isFinite(totalItems) ? totalItems : computedTotalItems,
  };
};

/**
 * Fetches remaining (unscanned) assets for an audit event via /api/asset-audit/unscanned.
 */
export const fetchUnscannedAssetsForEvent = async (auditEventId) => {
  const eventId = Number(auditEventId);
  if (!eventId) {
    return { items: [], totalAssets: 0, totalItems: 0 };
  }
  const res = await getUnscannedAssetAuditItems(eventId, '');
  return normalizeUnscannedResponse(res);
};
