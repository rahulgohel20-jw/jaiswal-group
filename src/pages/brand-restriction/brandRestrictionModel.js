/**
 * Normalizers and DTO builders for Brand Restriction (`BrandMappingController`).
 */

export const ALL_SUB_OUTLETS_VALUE = '__ALL__';

export const extractArray = (res) => {
  if (!res) return [];
  const data = res?.data?.data ?? res?.data ?? res;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.content)) return data.content;
  if (Array.isArray(data?.items)) return data.items;
  // Named envelope, e.g. { data: { "Brand Mapping Details": [...] } }
  if (data && typeof data === 'object') {
    if (data.id && (data.brandId || data.outletId)) return [data];
    const firstArray = Object.values(data).find((v) => Array.isArray(v));
    if (firstArray) return firstArray;
  }
  return [];
};

export const extractOutlets = (res) => {
  return extractArray(res)
    .map((o) => ({
      id: Number(o?.id ?? o?.organizationId ?? o?.outletId ?? 0),
      name: o?.name || o?.companyNameEnglish || o?.companyName || o?.outletName || '',
    }))
    .filter((o) => o.id > 0 && o.name);
};

export const extractSubOutlets = (res) => {
  return extractArray(res)
    .map((s) => ({
      id: Number(s?.id ?? s?.subOutletId ?? 0),
      name: s?.subOutletName || s?.name || s?.locationName || '',
    }))
    .filter((s) => s.id > 0 && s.name);
};

export const extractBrands = (res) => {
  return extractArray(res)
    .map((b) => ({
      id: Number(b?.id ?? b?.brandId ?? 0),
      name: b?.name || b?.brandName || b?.nameEnglish || '',
    }))
    .filter((b) => b.id > 0 && b.name);
};

export const formatCreatedDate = (dateStr) => {
  if (!dateStr) return '—';
  const raw = String(dateStr).split('T')[0];
  const parts = raw.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return raw;
};

export const extractRestrictions = (res) => {
  return extractArray(res)
    .filter((r) => !r?.isDelete)
    .map((r) => ({
      id: Number(r?.id ?? 0),
      outletId: Number(r?.outletId ?? 0),
      outletName: r?.outletName || (r?.outletId ? `Unit #${r.outletId}` : '—'),
      subOutletId:
        r?.subOutletId !== null && r?.subOutletId !== undefined && Number(r.subOutletId) > 0
          ? Number(r.subOutletId)
          : null,
      subOutletName: r?.subOutletName || null,
      brandId: Number(r?.brandId ?? 0),
      brandName: r?.brandName || (r?.brandId ? `Brand #${r.brandId}` : '—'),
      createdAt: r?.createdAt || '',
      createdDateDisplay: formatCreatedDate(r?.createdAt),
    }))
    .filter((r) => r.id > 0);
};

/**
 * Builds `BrandMappingRequestDto`:
 * { outletId: number, subOutletId: number | null, brandId: number[], createdBy?: number }
 */
export const buildBrandRestrictionPayload = ({
  outletId,
  subOutletId,
  brandIds,
  createdBy,
}) => ({
  outletId: Number(outletId),
  subOutletId:
    subOutletId && subOutletId !== ALL_SUB_OUTLETS_VALUE ? Number(subOutletId) : null,
  brandId: (brandIds || []).map(Number).filter((id) => id > 0),
  ...(createdBy ? { createdBy: Number(createdBy) } : {}),
});