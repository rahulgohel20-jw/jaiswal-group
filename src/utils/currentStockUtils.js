import {
  getCurrentStockBrandWise,
  getCurrentStockListGet,
  normalizeStockTransferItemType,
} from '@/services/apiServices';
import { readBrandId } from '@/components/common/BrandDropdown';

export const normalizeCompanyOption = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Company #${item.id}`,
  code: item.companyCode || item.shortCode || item.code || '',
});

export const normalizeOutletOption = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Unit #${item.id}`,
  code: item.companyCode || item.shortCode || item.code || '',
  parentId:
    item.parentId ??
    item.subCompanyId ??
    item.parentOrganizationId ??
    item.organizationId ??
    null,
});

export const normalizeSubOutletOption = (item) => ({
  id: item.id,
  name: item.subOutletName || item.name || `Sub-Unit #${item.id}`,
  code: item.subOutletCode || item.companyCode || item.code || '',
  organizationId:
    item.organizationId ?? item.outletId ?? item.outlet?.id ?? item.parentOrganizationId ?? null,
});

export const normalizeSubLocationOption = (item) => {
  const rawType = item.locationType || item.subLocationType || item.type || '';
  const locationType = String(rawType).trim().toUpperCase();
  return {
    id: item.id,
    name:
      item.locationName ||
      item.subLocationName ||
      item.name ||
      item.sub_location_name ||
      item.location_name ||
      `Location #${item.id}`,
    code: item.locationCode || item.shortCode || item.code || '',
    locationType: locationType || 'STORE',
    organizationId: item.organizationId ?? null,
    subOutletId: item.subOutletId ?? null,
    subOutletName: item.subOutletName || '',
  };
};

const toPositiveNumber = (val) => {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const toNumberOrZero = (val) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const normalizeBatchEntry = (b, fallbackRow = {}) => {
  const batchNumber = b?.batchNumber ?? b?.batchNo ?? b?.batchCode ?? '';
  const sourceStockBatchId = Number(
    b?.sourceStockBatchId ?? b?.stockBatchId ?? b?.batchId ?? b?.id ?? 0
  );
  const availableQty = toNumberOrZero(
    b?.availableQuantity ??
      b?.remainingQuantity ??
      b?.currentStock ??
      b?.availableStock ??
      b?.quantity ??
      b?.qty ??
      0
  );
  return {
    sourceStockBatchId,
    batchNumber: String(batchNumber || ''),
    expiryDate: b?.expiryDate || b?.expiry || '',
    quantity: availableQty,
    unitRate: toNumberOrZero(b?.unitRate ?? b?.rate ?? fallbackRow?.unitRate ?? 0),
    sourceShiftClosingId: Number(
      b?.sourceShiftClosingId ?? b?.shiftClosingId ?? fallbackRow?.sourceShiftClosingId ?? 0
    ),
    sourceProductionPlanId: Number(
      b?.sourceProductionPlanId ?? b?.productionPlanId ?? fallbackRow?.sourceProductionPlanId ?? 0
    ),
    sourceMealTypeId: Number(
      b?.sourceMealTypeId ?? b?.mealTypeId ?? fallbackRow?.sourceMealTypeId ?? 0
    ),
    planCode: b?.planCode || fallbackRow?.planCode || '',
    mealTypeName: b?.mealTypeName || fallbackRow?.mealTypeName || '',
  };
};

const normalizeBrandStockEntry = (b, fallbackRow = {}) => {
  const brandId = b?.brandId != null && Number(b.brandId) > 0 ? Number(b.brandId) : null;
  const rawBrandName = b?.brandName != null ? String(b.brandName).trim() : '';
  const brandName = rawBrandName || (brandId ? `Brand #${brandId}` : 'Without Brand');
  const currentStock = toNumberOrZero(
    b?.currentStock ?? b?.availableStock ?? b?.availableQty ?? b?.quantity ?? 0
  );
  const reservedQuantity = toNumberOrZero(b?.reservedQuantity ?? 0);
  const unitRate = toNumberOrZero(
    b?.avgCostRate ??
      b?.unitRate ??
      b?.rate ??
      b?.lastPurchaseRate ??
      fallbackRow?.unitRate ??
      0
  );
  const totalValue =
    b?.totalValuation !== undefined && b?.totalValuation !== null
      ? toNumberOrZero(b.totalValuation)
      : b?.totalValue !== undefined && b?.totalValue !== null
        ? toNumberOrZero(b.totalValue)
        : currentStock * unitRate;

  return {
    brandId,
    brandName,
    currentStock,
    reservedQuantity,
    unitRate,
    lastPurchaseRate: toNumberOrZero(b?.lastPurchaseRate ?? unitRate),
    totalValue,
    uomSymbol: b?.unitSymbol || b?.uomSymbol || b?.unitName || fallbackRow?.uomSymbol || 'KG',
  };
};

/**
 * Extracts raw list and total count from GET /current-stock/list response payloads.
 */
export const extractCurrentStockResponse = (res) => {
  const root = res?.data ?? {};
  const inner =
    root?.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? root.data
      : root;

  let list = [];
  if (Array.isArray(root?.data)) {
    list = root.data;
  } else if (Array.isArray(root)) {
    list = root;
  } else {
    const candidates = [
      inner?.content,
      inner?.list,
      inner?.items,
      inner?.data,
      inner?.['Current Stock Details'],
      root?.content,
      root?.list,
      root?.items,
    ];
    list = candidates.find(Array.isArray) || [];
  }

  const totalElements = Number(
    inner?.totalElements ??
      inner?.totalRecords ??
      inner?.totalCount ??
      inner?.total ??
      root?.totalElements ??
      root?.totalRecords ??
      root?.totalCount ??
      root?.total ??
      list.length
  );

  return {
    list,
    totalElements: Number.isFinite(totalElements) ? totalElements : list.length,
  };
};

/**
 * Normalizes a single GET /current-stock/list row across RAW_MATERIAL, FINISHED_FOOD, and other item types.
 */
export const normalizeCurrentStockRow = (raw, idx = 0, fallbackItemType = '') => {
  const resolvedType =
    normalizeStockTransferItemType(raw?.itemType) ||
    normalizeStockTransferItemType(fallbackItemType) ||
    'RAW_MATERIAL';

  const itemId = toPositiveNumber(
    resolvedType === 'FINISHED_FOOD'
      ? raw?.kitchenMenuItemId ?? raw?.itemId ?? raw?.menuItemId ?? raw?.id
      : raw?.itemId ?? raw?.rawMaterialId ?? raw?.kitchenMenuItemId ?? raw?.id
  );

  const itemName =
    raw?.itemName ||
    raw?.kitchenMenuItemName ||
    raw?.recipeName ||
    raw?.rawMaterialName ||
    raw?.nameEnglish ||
    raw?.name ||
    (itemId ? `Item #${itemId}` : `Row #${idx + 1}`);

  const itemCode = raw?.itemCode || raw?.sku || raw?.code || '';
  const unitId = toPositiveNumber(raw?.unitId ?? raw?.uomId ?? raw?.unit?.id);
  const uomSymbol =
    raw?.unitSymbol ||
    raw?.uomSymbol ||
    raw?.unitName ||
    raw?.uomName ||
    raw?.unit?.symbolEnglish ||
    raw?.unit?.nameEnglish ||
    'kg';

  const currentStock = toNumberOrZero(
    typeof raw?.currentStock === 'object' && raw?.currentStock !== null
      ? raw.currentStock.currentStock ?? raw.currentStock.availableStock
      : raw?.currentStock ?? raw?.availableStock ?? raw?.availableQty ?? raw?.stock ?? raw?.quantity
  );

  const unitRate = toNumberOrZero(
    raw?.unitRate ?? raw?.avgCostRate ?? raw?.rate ?? raw?.costRate ?? raw?.price
  );
  const totalValue =
    raw?.totalValuation !== undefined && raw?.totalValuation !== null
      ? toNumberOrZero(raw.totalValuation)
      : raw?.totalValue !== undefined && raw?.totalValue !== null
        ? toNumberOrZero(raw.totalValue)
        : currentStock * unitRate;

  const rawBatches = Array.isArray(raw?.batches)
    ? raw.batches
    : Array.isArray(raw?.batchDetails)
      ? raw.batchDetails
      : Array.isArray(raw?.stockBatches)
        ? raw.stockBatches
        : [];

  const rowBatchNumber = String(raw?.batchNumber ?? raw?.batchNo ?? '');
  const rowBatchId = Number(
    raw?.sourceStockBatchId ?? raw?.stockBatchId ?? raw?.batchId ?? 0
  );
  const rowExpiryDate = raw?.expiryDate || raw?.expiry || '';

  const baseMeta = {
    unitRate,
    sourceShiftClosingId: Number(raw?.sourceShiftClosingId ?? raw?.shiftClosingId ?? 0),
    sourceProductionPlanId: Number(raw?.sourceProductionPlanId ?? raw?.productionPlanId ?? 0),
    sourceMealTypeId: Number(raw?.sourceMealTypeId ?? raw?.mealTypeId ?? 0),
    planCode: raw?.planCode || raw?.productionPlanCode || '',
    mealTypeName: raw?.mealTypeName || raw?.shiftName || '',
  };

  let batches = [];
  if (rawBatches.length > 0) {
    batches = rawBatches.map((b) => normalizeBatchEntry(b, baseMeta));
  } else if (rowBatchNumber || rowBatchId > 0) {
    batches = [
      {
        sourceStockBatchId: rowBatchId,
        batchNumber: rowBatchNumber,
        expiryDate: rowExpiryDate,
        quantity: currentStock,
        ...baseMeta,
      },
    ];
  }

  const primaryBatch = batches[0] || null;
  const rawBrandWise = Array.isArray(raw?.brandWiseStock)
    ? raw.brandWiseStock
    : Array.isArray(raw?.brandStock)
      ? raw.brandStock
      : [];
  const brandWiseStock = rawBrandWise.map((b) =>
    normalizeBrandStockEntry(b, { unitRate, uomSymbol })
  );
  const resolvedBrandId =
    raw?.brandId != null && Number(raw.brandId) > 0
      ? Number(raw.brandId)
      : brandWiseStock.length === 1
        ? brandWiseStock[0].brandId
        : null;
  const resolvedBrandName =
    raw?.brandName ||
    raw?.brand?.nameEnglish ||
    raw?.brand?.name ||
    (brandWiseStock.length === 1 ? brandWiseStock[0].brandName : '') ||
    (resolvedType === 'RAW_MATERIAL' && brandWiseStock.length === 0 ? 'Without Brand' : '');
  const organizationId = toPositiveNumber(
    raw?.organizationId ?? raw?.outletId ?? raw?.organization?.id ?? raw?.outlet?.id
  );
  const organizationName =
    raw?.organizationName ||
    raw?.outletName ||
    raw?.unitName ||
    raw?.organization?.companyNameEnglish ||
    raw?.organization?.name ||
    raw?.outlet?.companyNameEnglish ||
    raw?.outlet?.name ||
    '';
  const subOutletId = toPositiveNumber(
    raw?.subOutletId ?? raw?.subUnitId ?? raw?.subOutlet?.id ?? raw?.subUnit?.id
  );
  const subOutletName =
    raw?.subOutletName ||
    raw?.subUnitName ||
    raw?.subOutlet?.subOutletName ||
    raw?.subOutlet?.name ||
    raw?.subUnit?.name ||
    '';
  const subLocationId = toPositiveNumber(
    raw?.subLocationId ?? raw?.locationId ?? raw?.subLocation?.id ?? raw?.location?.id
  );
  const subLocationName =
    raw?.subLocationName ||
    raw?.locationName ||
    raw?.subLocation?.locationName ||
    raw?.subLocation?.subLocationName ||
    raw?.subLocation?.name ||
    raw?.location?.name ||
    '';
  const rawLocationType = String(
    raw?.locationType ||
      raw?.subLocationType ||
      raw?.subLocation?.locationType ||
      raw?.subLocation?.type ||
      ''
  )
    .trim()
    .toUpperCase();

  return {
    ...raw,
    rowKey: `${resolvedType}-${itemId || idx}-${rowBatchId || rowBatchNumber || 'nobatch'}-${organizationId || 'noorg'}-${subOutletId || 'nosub'}-${subLocationId || 'noloc'}-${idx}`,
    itemType: resolvedType,
    itemId,
    kitchenMenuItemId: toPositiveNumber(raw?.kitchenMenuItemId ?? (resolvedType === 'FINISHED_FOOD' ? itemId : 0)),
    itemName,
    itemCode,
    categoryId: toPositiveNumber(
      raw?.categoryId ??
        raw?.rawMaterialCatId ??
        raw?.rawMaterialCategoryId ??
        raw?.menuCatId ??
        raw?.menuCategoryId ??
        raw?.kitchenMenuCategoryId ??
        raw?.rawMaterialCat?.id ??
        raw?.rawMaterialCategory?.id ??
        raw?.menuCategory?.id ??
        raw?.kitchenMenuCategory?.id ??
        raw?.category?.id
    ),
    categoryName:
      raw?.categoryName ||
      raw?.rawMaterialCategoryName ||
      raw?.rawMaterialCat?.nameEnglish ||
      raw?.rawMaterialCat?.name ||
      raw?.rawMaterialCategory?.nameEnglish ||
      raw?.rawMaterialCategory?.name ||
      raw?.menuCategoryName ||
      raw?.kitchenMenuCategoryName ||
      raw?.menuCategory?.nameEnglish ||
      raw?.menuCategory?.name ||
      raw?.kitchenMenuCategory?.nameEnglish ||
      raw?.kitchenMenuCategory?.name ||
      raw?.category?.nameEnglish ||
      raw?.category?.name ||
      (typeof raw?.category === 'string' ? raw.category : '') ||
      '',
    brandId: resolvedBrandId,
    brandName: resolvedBrandName,
    brandWiseStock,
    unitId,
    uomSymbol,
    currentStock,
    unitRate,
    totalValue,
    minStockAlert: raw?.minStockAlert ?? raw?.minStockLevel ?? null,
    organizationId,
    organizationName,
    subOutletId,
    subOutletName,
    subLocationId,
    subLocationName,
    locationType: rawLocationType,
    batchNumber: rowBatchNumber || primaryBatch?.batchNumber || '',
    sourceStockBatchId: rowBatchId || primaryBatch?.sourceStockBatchId || 0,
    expiryDate: rowExpiryDate || primaryBatch?.expiryDate || '',
    batches,
    sourceShiftClosingId: baseMeta.sourceShiftClosingId,
    sourceProductionPlanId: baseMeta.sourceProductionPlanId,
    sourceMealTypeId: baseMeta.sourceMealTypeId,
    planCode: baseMeta.planCode,
    mealTypeName: baseMeta.mealTypeName,
  };
};

/**
 * Expands rows that contain multiple nested batches into per-batch rows for item/batch transfers.
 */
export const expandStockRowsByBatch = (normalizedRows = []) => {
  const expanded = [];
  normalizedRows.forEach((row, rowIdx) => {
    if (Array.isArray(row.batches) && row.batches.length > 1) {
      row.batches.forEach((b, bIdx) => {
        if (b.quantity <= 0) return;
        expanded.push({
          ...row,
          rowKey: `${row.rowKey}-b-${b.sourceStockBatchId || b.batchNumber || bIdx}`,
          batchNumber: b.batchNumber || row.batchNumber,
          sourceStockBatchId: b.sourceStockBatchId || 0,
          expiryDate: b.expiryDate || row.expiryDate,
          currentStock: b.quantity,
          unitRate: b.unitRate || row.unitRate,
          sourceShiftClosingId: b.sourceShiftClosingId || row.sourceShiftClosingId,
          sourceProductionPlanId: b.sourceProductionPlanId || row.sourceProductionPlanId,
          sourceMealTypeId: b.sourceMealTypeId || row.sourceMealTypeId,
          planCode: b.planCode || row.planCode,
          mealTypeName: b.mealTypeName || row.mealTypeName,
          batches: [b],
        });
      });
    } else {
      expanded.push({
        ...row,
        rowKey: row.rowKey || `row-${rowIdx}`,
      });
    }
  });
  return expanded;
};

/**
 * Extracts available stock quantity from varied current-stock or brand-wise row objects.
 */
export const stockQtyOf = (s) => {
  if (!s) return 0;
  if (typeof s.currentStock === 'object' && s.currentStock !== null) {
    return toNumberOrZero(
      s.currentStock.currentStock ??
        s.currentStock.availableStock ??
        s.currentStock.availableQty ??
        s.currentStock.totalStock ??
        s.currentStock.closingStock ??
        s.currentStock.stock ??
        s.currentStock.quantity ??
        s.currentStock.qty
    );
  }
  return toNumberOrZero(
    s.currentStock ??
      s.availableStock ??
      s.availableQty ??
      s.actualStock ??
      s.totalStock ??
      s.closingStock ??
      s.brandStock ??
      s.stock ??
      s.quantity ??
      s.qty
  );
};

const BRAND_STOCK_ARRAY_KEYS = [
  'content',
  'list',
  'items',
  'Current Stock Details',
  'brandWiseStock',
  'brandWiseStocks',
  'brandStock',
  'brands',
  'stockDetails',
  'stocks',
  'stockList',
  'data',
];

const hasBrandAttribution = (s) =>
  Boolean(s && (Object.prototype.hasOwnProperty.call(s, 'brandId') || s.brand));

const extractBrandWiseStockRows = (res, itemId, brandId) => {
  const root = res?.data?.data ?? res?.data;
  let rawRows = [];

  if (Array.isArray(root)) {
    rawRows = root;
  } else if (root && typeof root === 'object') {
    const matchedArr = BRAND_STOCK_ARRAY_KEYS.map((k) => root[k]).find(Array.isArray);
    if (matchedArr) {
      rawRows = matchedArr;
    } else {
      const firstArr = Object.values(root).find(Array.isArray);
      rawRows = firstArr || [root];
    }
  }

  const targetItemId = Number(itemId);
  const hasExplicitItemIds = rawRows.some(
    (s) => s && (s.itemId != null || s.rawMaterialId != null || s.rawMaterial?.id != null)
  );
  if (hasExplicitItemIds) {
    rawRows = rawRows.filter(
      (s) => Number(s?.itemId ?? s?.rawMaterialId ?? s?.rawMaterial?.id ?? 0) === targetItemId
    );
  } else if (
    rawRows.length > 1 &&
    rawRows.some((s) => Number(s?.id) === targetItemId)
  ) {
    rawRows = rawRows.filter((s) => Number(s?.id) === targetItemId);
  }

  // Unpack nested brandWiseStock/brandStock arrays when returned inside item summary rows.
  const expanded = [];
  rawRows.forEach((r) => {
    const nested = Array.isArray(r?.brandWiseStock)
      ? r.brandWiseStock
      : Array.isArray(r?.brandStock)
        ? r.brandStock
        : null;
    if (nested && nested.length > 0) {
      nested.forEach((b) =>
        expanded.push({
          ...b,
          unitId: b?.unitId ?? r?.unitId,
          unitName: b?.unitName ?? r?.unitName,
          unitSymbol: b?.unitSymbol ?? r?.unitSymbol ?? r?.uomSymbol,
        })
      );
    } else {
      expanded.push(r);
    }
  });

  const targetBrand = brandId === null ? null : Number(brandId);
  let rows = expanded;
  if (rows.some(hasBrandAttribution)) {
    const matchedBrandRows = rows.filter(
      (s) => !hasBrandAttribution(s) || readBrandId(s) === targetBrand
    );
    rows = matchedBrandRows;
  }

  return {
    stock: rows.reduce((sum, s) => sum + stockQtyOf(s), 0),
    row: rows[0] || expanded[0] || null,
  };
};

const resolveUnbrandedStockFromList = (res, itemId) => {
  const { list } = extractCurrentStockResponse(res);
  const targetItemId = Number(itemId);
  const matchingRows = list.filter(
    (s) => Number(s?.itemId ?? s?.rawMaterialId ?? s?.rawMaterial?.id ?? s?.id ?? 0) === targetItemId
  );
  if (matchingRows.length === 0) return null;

  let stock = 0;
  let hasNestedBrandData = false;
  matchingRows.forEach((r) => {
    const nested = Array.isArray(r?.brandWiseStock)
      ? r.brandWiseStock
      : Array.isArray(r?.brandStock)
        ? r.brandStock
        : [];
    if (nested.length > 0) {
      hasNestedBrandData = true;
      const unbrandedEntries = nested.filter((b) => readBrandId(b) === null);
      if (unbrandedEntries.length > 0) {
        stock += unbrandedEntries.reduce((sum, b) => sum + stockQtyOf(b), 0);
      } else {
        const brandedSum = nested
          .filter((b) => readBrandId(b) !== null)
          .reduce((sum, b) => sum + stockQtyOf(b), 0);
        stock += Math.max(0, stockQtyOf(r) - brandedSum);
      }
    } else if (readBrandId(r) === null) {
      stock += stockQtyOf(r);
    }
  });

  if (!hasNestedBrandData && stock === 0) {
    const unbrandedRows = matchingRows.filter((r) => readBrandId(r) === null);
    stock = unbrandedRows.reduce((sum, r) => sum + stockQtyOf(r), 0);
  }

  return { stock, row: matchingRows[0] || null };
};

const brandStockInFlight = new Map();

/**
 * Available stock of one item for one brand in the source scope.
 * brandId number -> /current-stock/list?brandId=N; null (Without Brand) -> /current-stock/brand-wise?brandId=0.
 * When Without Brand returns 0/empty from /brand-wise, falls back to unbranded stock on /current-stock/list.
 */
export const fetchItemBrandStock = ({
  itemId,
  brandId,
  organizationId,
  subOutletId,
  subLocationId,
  itemType = 'RAW_MATERIAL',
}) => {
  const key = `${itemType}|${Number(organizationId) || 0}|${Number(subOutletId) || 0}|${
    Number(subLocationId) || 0
  }|${Number(itemId) || 0}|${brandId === null ? 'none' : Number(brandId) || 0}`;

  if (brandStockInFlight.has(key)) return brandStockInFlight.get(key);

  const withoutBrand = brandId === null;
  const scopeParams = {
    itemIds: [Number(itemId)],
    itemType,
    organizationId: Number(organizationId),
    ...(subOutletId ? { subOutletId: Number(subOutletId) } : {}),
    ...(subLocationId ? { subLocationId: Number(subLocationId) } : {}),
  };

  const request = (
    withoutBrand
      ? getCurrentStockBrandWise({ ...scopeParams, itemId: Number(itemId), brandId: 0 })
      : getCurrentStockListGet({ ...scopeParams, brandId: Number(brandId) })
  )
    .then(async (res) => {
      const parsed = extractBrandWiseStockRows(res, itemId, brandId);
      if (withoutBrand && parsed.stock <= 0) {
        try {
          const listRes = await getCurrentStockListGet(scopeParams);
          const listFallback = resolveUnbrandedStockFromList(listRes, itemId);
          if (listFallback && listFallback.stock > 0) {
            return listFallback;
          }
        } catch {
          // Keep parsed result from brand-wise endpoint if list fallback fails
        }
      }
      return parsed;
    })
    .finally(() => brandStockInFlight.delete(key));

  brandStockInFlight.set(key, request);
  return request;
};
