import { getModuleRights, getPages } from '@/services/apiServices';

const FALLBACK_MODULES = [
  'Proposal',
  'Quotation',
  'Purchase Order',
  'Invoice',
  'Production',
  'Inventory',
  'Vendor',
  'Asset Management',
];

/**
 * Extracts raw array from heterogeneous API responses.
 */
export const extractTermsList = (res) => {
  const payload = res?.data?.data ?? res?.data ?? [];
  let list = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === 'object') {
    const known =
      payload.TermsAndConditions ??
      payload.termsAndConditions ??
      payload.TermsAndCondition ??
      payload.termsAndCondition ??
      payload.content ??
      payload.items ??
      payload.terms;
    if (Array.isArray(known)) {
      list = known;
    } else {
      const firstArray = Object.values(payload).find(Array.isArray);
      if (firstArray) list = firstArray;
    }
  }
  return list.filter((item) => item && item.isDelete !== true);
};

export const extractTermsDetail = (res) => {
  const payload = res?.data?.data ?? res?.data;
  if (!payload || typeof payload !== 'object') return null;
  if (Array.isArray(payload)) return payload[0] || null;
  const candidate =
    payload.TermsAndConditions ??
    payload.termsAndConditions ??
    payload.TermsAndCondition ??
    payload.termsAndCondition;
  if (Array.isArray(candidate)) return candidate[0] || null;
  if (candidate && typeof candidate === 'object') return candidate;
  return payload;
};

/**
 * Fetches unique module names from Module Rights & Pages APIs with safe fallback.
 */
export const fetchMasterModuleOptions = async (extraModuleName = '') => {
  const seen = new Map();
  const addName = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  };

  const [rightsRes, pagesRes] = await Promise.allSettled([
    getModuleRights(),
    getPages(false, true),
  ]);

  if (rightsRes.status === 'fulfilled') {
    const raw =
      rightsRes.value?.data?.data ??
      rightsRes.value?.data?.content ??
      rightsRes.value?.data ??
      [];
    if (Array.isArray(raw)) {
      raw.forEach((m) => addName(m?.name || m?.moduleName || m?.module));
    }
  }

  if (pagesRes.status === 'fulfilled') {
    const moduleGroups =
      pagesRes.value?.data?.data?.ModuleWiseUserRights ?? [];
    if (Array.isArray(moduleGroups)) {
      moduleGroups.forEach((g) => addName(g?.moduleName || g?.name));
    }
  }

  if (seen.size === 0) {
    FALLBACK_MODULES.forEach(addName);
  }

  if (extraModuleName) {
    addName(extraModuleName);
  }

  return Array.from(seen.values())
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ value: name, label: name }));
};

/**
 * Splits an individual feature description into clean numbered/line points when
 * legacy data packs multiple "1. ... 2. ..." clauses into one string.
 */
export const splitPointText = (text) => {
  const clean = String(text || '').trim();
  if (!clean) return [];

  // Split multi-line entries first
  const lines = clean
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return lines.map((l) => l.replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean);
  }

  // Split inline numbered clauses like "1. First... 2. Second... 3. Third..."
  const hasMultipleNumberedMarkers = /\b1\.\s+/.test(clean) && /\s+2\.\s+/.test(clean);
  if (hasMultipleNumberedMarkers) {
    return clean
      .split(/\s+(?=\d+\.\s+)/)
      .map((part) => part.replace(/^\d+[.)]\s+/, '').trim())
      .filter(Boolean);
  }

  return [clean];
};

/**
 * Normalizes a backend Terms & Conditions Master record into { id, description } features
 * and flattened display points.
 */
export const extractFeaturesFromRecord = (record) => {
  const rawFeatures = Array.isArray(record?.termsAndConditionFeatures)
    ? record.termsAndConditionFeatures
    : Array.isArray(record?.features)
      ? record.features
      : Array.isArray(record?.termsAndConditionDetails)
        ? record.termsAndConditionDetails
        : [];

  return rawFeatures
    .map((f, idx) => {
      if (typeof f === 'string') {
        return { key: `f-${idx}`, id: 0, description: f.trim() };
      }
      const desc = String(
        f?.description ?? f?.termDescription ?? f?.details ?? ''
      ).trim();
      return {
        key: `f-${f?.id || idx}`,
        id: Number(f?.id) || 0,
        description: desc,
      };
    })
    .filter((f) => f.description);
};

export const extractDisplayPoints = (record) => {
  const features = extractFeaturesFromRecord(record);
  const points = [];
  features.forEach((feat) => {
    const parts = splitPointText(feat.description);
    parts.forEach((part, partIdx) => {
      points.push({
        key: `${feat.key}-${partIdx}`,
        featureId: feat.id || 0,
        text: part,
      });
    });
  });
  return points;
};
