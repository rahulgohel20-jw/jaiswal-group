/**
 * Normalization helpers and response/payload builders for Raw Material Brand Mapping.
 * Aligned with exact `/api/rawmaterial/getbyid`, `/api/rawmaterial/getall`,
 * `/api/rawmaterial/getrawmaterialbycategory`, `/api/rawmaterialcategory/getall`,
 * `/api/rawmaterialcategorybrand/getbycategoryid`, and Swagger DTOs:
 * - RawMaterialBrandMappingRequestDto
 * - RawMaterialBrandMappingUpdateRequestDto
 */

export const normalizeCategoryOption = (item) => {
  const id = Number(item?.id ?? item?.categoryId ?? 0);
  const name = item?.nameEnglish || item?.name || item?.categoryName || '';
  return {
    value: id > 0 ? String(id) : '',
    id,
    name,
    label: name,
    isActive: item?.isActive !== false,
  };
};

export const normalizeBrandOption = (item) => {
  const id = Number(item?.brandId ?? item?.id ?? 0);
  const name = item?.brandName || item?.nameEnglish || item?.name || '';
  return {
    id,
    name,
    mappingId: item?.id ? Number(item.id) : null,
  };
};

const extractUnitLabel = (item, unitNameById) => {
  if (item?.unit && typeof item.unit === 'object') {
    return item.unit.symbolEnglish || item.unit.nameEnglish || '';
  }
  if (item?.unitName || item?.unitSymbol) {
    return item.unitSymbol || item.unitName;
  }
  const unitId = Number(item?.unit ?? item?.unitId ?? 0);
  if (unitId > 0 && unitNameById?.has(unitId)) {
    return unitNameById.get(unitId);
  }
  return '';
};

const hasValue = (val) => val !== null && val !== undefined && val !== '';

/**
 * Normalizes a single entry from `brandMappings[]` in `/rawmaterial/getbyid` or `/rawmaterialbrandmapping/*`,
 * keeping both brand-level override values (`minStock`, `hsnCode`, etc.) and backend `effective*` values.
 */
export const normalizeMappedBrand = (m) => {
  const id = Number(m?.id ?? m?.mappingId ?? 0);
  const brandId = Number(m?.brandId ?? m?.brand?.id ?? 0);
  const brandName =
    m?.brandName || m?.brand?.name || m?.name || (brandId ? `Brand #${brandId}` : '');

  return {
    id,
    rawMaterialId: Number(m?.rawMaterialId ?? 0),
    rawMaterialName: m?.rawMaterialName || '',
    categoryId: Number(m?.categoryId ?? 0),
    categoryName: m?.categoryName || '',
    brandId,
    brandName,
    isDefault: Boolean(m?.isDefault),
    isActive: m?.isActive === undefined || m?.isActive === null ? true : Boolean(m.isActive),
    createdAt: m?.createdAt || '',

    // Stock Inventory — brand overrides (null means inherited from raw material master)
    minStock: hasValue(m?.minStock) ? m.minStock : '',
    maxStock: hasValue(m?.maxStock) ? m.maxStock : '',
    minOrder: hasValue(m?.minOrder) ? m.minOrder : '',
    effectiveMinStock: m?.effectiveMinStock ?? 0,
    effectiveMaxStock: m?.effectiveMaxStock ?? 0,
    effectiveMinOrder: m?.effectiveMinOrder ?? 0,

    // Taxation — brand overrides (null means inherited from raw material master)
    hsnCode: m?.hsnCode ?? '',
    tax: hasValue(m?.tax) ? m.tax : '',
    cgst: hasValue(m?.cgst) ? m.cgst : '',
    sgst: hasValue(m?.sgst) ? m.sgst : '',
    igst: hasValue(m?.igst) ? m.igst : '',
    isCessApplicable:
      m?.isCessApplicable === null || m?.isCessApplicable === undefined
        ? null
        : Boolean(m.isCessApplicable),
    cess: hasValue(m?.cess) ? m.cess : '',
    effectiveHsnCode: m?.effectiveHsnCode ?? '',
    effectiveTax: m?.effectiveTax ?? 0,
    effectiveCgst: m?.effectiveCgst ?? 0,
    effectiveSgst: m?.effectiveSgst ?? 0,
    effectiveIgst: m?.effectiveIgst ?? 0,
    effectiveIsCessApplicable: Boolean(m?.effectiveIsCessApplicable),
    effectiveCess: m?.effectiveCess ?? 0,
  };
};

export const normalizeRawMaterialRow = (item, { unitNameById, fullItemMap, mappingsByRmId } = {}) => {
  const id = Number(item?.id ?? 0);
  const full = fullItemMap?.get(id);
  const merged = full ? { ...full, ...item } : item;

  const rawMappings =
    (Array.isArray(merged?.brandMappings) && merged.brandMappings.length > 0
      ? merged.brandMappings
      : null) ||
    mappingsByRmId?.get(id) ||
    (Array.isArray(merged?.brands) ? merged.brands : []);

  const mappedBrands = rawMappings
    .map(normalizeMappedBrand)
    .filter((b) => b.brandId > 0 || b.brandName);

  const code =
    merged?.code ||
    merged?.itemCode ||
    merged?.rawMaterialCode ||
    merged?.materialCode ||
    '';

  return {
    id,
    name: merged?.nameEnglish || merged?.name || `Raw Material #${id}`,
    code,
    unit: extractUnitLabel(merged, unitNameById),
    categoryId: Number(
      merged?.rawMaterialCatId ??
        merged?.rawMaterialCat?.id ??
        merged?.rawMaterialCategory?.id ??
        merged?.categoryId ??
        0
    ),
    categoryName:
      merged?.rawMaterialCatNameEnglish ||
      merged?.rawMaterialCat?.nameEnglish ||
      merged?.rawMaterialCategoryName ||
      '',
    minStock: merged?.minStock ?? 0,
    maxStock: merged?.maxStock ?? 0,
    minOrder: merged?.minOrder ?? 0,
    hsnCode: merged?.hsnCode ?? '',
    tax: merged?.tax ?? 0,
    cess: merged?.cess ?? 0,
    isCessApplicable: Boolean(merged?.isCessApplicable),
    mappedBrands,
  };
};

export const extractCategoryList = (res) => {
  const raw =
    res?.data?.data?.['Raw Material Category Details'] ??
    res?.data?.data ??
    res?.data ??
    [];
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map(normalizeCategoryOption)
    .filter((c) => c.id > 0 && c.name);
};

export const extractCategoryBrandsList = (res) => {
  const raw =
    res?.data?.data?.['Raw Material Brand Details'] ??
    res?.data?.data ??
    res?.data ??
    [];
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  return list
    .map(normalizeBrandOption)
    .filter((b) => {
      if (!b.id || !b.name || seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    });
};

export const extractRawMaterialList = (res) => {
  const data = res?.data?.data;
  if (Array.isArray(data?.['Raw Material Details'])) {
    return data['Raw Material Details'];
  }
  if (Array.isArray(data?.content)) return data.content;
  if (Array.isArray(data)) return data;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

export const extractMappingArray = (res) => {
  const data = res?.data?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.content)) return data.content;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

export const toNullableNumber = (val) => {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

/**
 * Builds the `RawMaterialBrandMappingRequestDto` payload for POST /rawmaterialbrandmapping/assign
 */
export const buildAssignPayload = ({ rawMaterialIds, brandIds, defaultBrandId, userId }) => {
  const ids = (brandIds || []).map(Number).filter((id) => id > 0);
  const def = Number(defaultBrandId);
  return {
    rawMaterialIds: (rawMaterialIds || []).map(Number).filter((id) => id > 0),
    brandIds: ids,
    // defaultBrandId must be one of the selected brandIds; otherwise send null.
    defaultBrandId: def > 0 && ids.includes(def) ? def : null,
    ...(userId ? { userId: Number(userId) } : {}),
  };
};

/**
 * Builds the `RawMaterialBrandMappingUpdateRequestDto` payload for PUT /rawmaterialbrandmapping/update
 * covering Stock Inventory (`minStock`, `maxStock`, `minOrder`) and Taxation (`hsnCode`, `tax`, `cgst`, `sgst`, `igst`, `isCessApplicable`, `cess`).
 */
export const buildUpdateMappingPayload = (form, userId) => {
  const isCess =
    form.isCessApplicable === null || form.isCessApplicable === undefined
      ? null
      : Boolean(form.isCessApplicable);

  return {
    id: Number(form.id),
    isDefault: Boolean(form.isDefault),
    isActive: Boolean(form.isActive),
    minStock: toNullableNumber(form.minStock),
    maxStock: toNullableNumber(form.maxStock),
    minOrder: toNullableNumber(form.minOrder),
    hsnCode: String(form.hsnCode || '').trim() || null,
    tax: toNullableNumber(form.tax),
    cgst: toNullableNumber(form.cgst),
    sgst: toNullableNumber(form.sgst),
    igst: toNullableNumber(form.igst),
    isCessApplicable: isCess,
    cess: isCess === false ? 0 : toNullableNumber(form.cess),
    ...(userId ? { userId: Number(userId) } : {}),
  };
};
