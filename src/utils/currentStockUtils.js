import { normalizeStockTransferItemType } from '@/services/apiServices';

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
