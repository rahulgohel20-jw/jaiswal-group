export const formatINR = (val) => {
  const num = Number(val);
  const safe = Number.isFinite(num) ? num : 0;
  const absFormatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
};

export const formatQty = (val, maxDecimals = 3) => {
  const num = Number(val);
  const safe = Number.isFinite(num) ? num : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
};

export const formatPct = (val) => {
  const num = Number(val);
  const safe = Number.isFinite(num) ? num : 0;
  return `${safe.toFixed(2)}%`;
};

export const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '—';
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return clean;
};

export const toInputDate = (dateStr) => {
  if (!dateStr) return '';
  const clean = String(dateStr).split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  return '';
};

export const isApiSuccess = (res) => {
  const body = res?.data;
  if (!body) return false;
  if (body.status !== undefined) {
    return String(body.status).toUpperCase() === 'SUCCESS';
  }
  if (body.success !== undefined) {
    return Boolean(body.success);
  }
  return res.status >= 200 && res.status < 300;
};

export const getApiMessage = (res, err, fallback) => {
  return (
    res?.data?.message ||
    res?.data?.msg ||
    err?.response?.data?.message ||
    err?.response?.data?.msg ||
    err?.message ||
    fallback
  );
};

export const normalizeRmcScreenData = (rawResponse) => {
  const root = rawResponse?.data?.data ?? rawResponse?.data ?? rawResponse ?? {};
  const kpi = root.kpiSummary || {};
  const rmSection = root.rmConsumptionSection || {};
  const dishSection = root.cookedDishSection || {};
  const saleSection = root.saleDetailsSection || {};
  const portionSection = root.portionAverageSection || {};

  return {
    materialCentreId: root.materialCentreId ?? null,
    materialCentreName: root.materialCentreName || '—',
    shiftId: root.shiftId ?? null,
    shiftName: root.shiftName || '-All-',
    productionDate: root.productionDate || '',
    productionPlanId: root.productionPlanId ?? null,
    planCode: root.planCode || (root.productionPlanId ? `PP-${root.productionPlanId}` : '—'),
    kpiSummary: {
      totalProjectedCost: Number(kpi.totalProjectedCost) || 0,
      totalActualCost: Number(kpi.totalActualCost) || 0,
      costVariance: Number(kpi.costVariance) || 0,
      costVariancePct: Number(kpi.costVariancePct) || 0,
      totalWastageCost: Number(kpi.totalWastageCost) || 0,
      totalSalesAmount: Number(kpi.totalSalesAmount) || 0,
      foodCostRatioPct: Number(kpi.foodCostRatioPct) || 0,
    },
    rmConsumptionSection: {
      items: Array.isArray(rmSection.items)
        ? rmSection.items.map((item) => ({
            rawMaterialId: item.rawMaterialId ?? null,
            itemName: item.itemName || '—',
            uom: item.uom || '',
            projectedQty: Number(item.projectedQty) || 0,
            projectedAmt: Number(item.projectedAmt) || 0,
            projectedPct: Number(item.projectedPct) || 0,
            actualQty: Number(item.actualQty) || 0,
            actualAmt: Number(item.actualAmt) || 0,
            actualPct: Number(item.actualPct) || 0,
            wastageQty: Number(item.wastageQty) || 0,
            wastageAmt: Number(item.wastageAmt) || 0,
            wastagePct: Number(item.wastagePct) || 0,
          }))
        : [],
      grandTotal: rmSection.grandTotal
        ? {
            itemName: rmSection.grandTotal.itemName || 'Grand Total',
            projectedQty: Number(rmSection.grandTotal.projectedQty) || 0,
            projectedAmt: Number(rmSection.grandTotal.projectedAmt) || 0,
            projectedPct: Number(rmSection.grandTotal.projectedPct) || 0,
            actualQty: Number(rmSection.grandTotal.actualQty) || 0,
            actualAmt: Number(rmSection.grandTotal.actualAmt) || 0,
            actualPct: Number(rmSection.grandTotal.actualPct) || 0,
            wastageQty: Number(rmSection.grandTotal.wastageQty) || 0,
            wastageAmt: Number(rmSection.grandTotal.wastageAmt) || 0,
            wastagePct: Number(rmSection.grandTotal.wastagePct) || 0,
          }
        : null,
    },
    cookedDishSection: {
      dishes: Array.isArray(dishSection.dishes)
        ? dishSection.dishes.map((dish) => ({
            productionPlanItemId: dish.productionPlanItemId ?? null,
            kitchenMenuItemId: dish.kitchenMenuItemId ?? null,
            dishName: dish.dishName || '—',
            unitName: dish.unitName || '',
            price: Number(dish.price) || 0,
            openingQty: Number(dish.openingQty) || 0,
            projectedQty: Number(dish.projectedQty) || 0,
            productionQty: Number(dish.productionQty) || 0,
            consumeQty: Number(dish.consumeQty) || 0,
            wasteQty: Number(dish.wasteQty) || 0,
            closingQty: Number(dish.closingQty) || 0,
            consumeAmt: Number(dish.consumeAmt) || 0,
            wastageAmt: Number(dish.wastageAmt) || 0,
          }))
        : [],
      totalQtyColumn: dishSection.totalQtyColumn
        ? {
            dishName: dishSection.totalQtyColumn.dishName || 'Total Qty',
            openingQty: Number(dishSection.totalQtyColumn.openingQty) || 0,
            projectedQty: Number(dishSection.totalQtyColumn.projectedQty) || 0,
            productionQty: Number(dishSection.totalQtyColumn.productionQty) || 0,
            consumeQty: Number(dishSection.totalQtyColumn.consumeQty) || 0,
            wasteQty: Number(dishSection.totalQtyColumn.wasteQty) || 0,
            closingQty: Number(dishSection.totalQtyColumn.closingQty) || 0,
            consumeAmt: Number(dishSection.totalQtyColumn.consumeAmt) || 0,
            wastageAmt: Number(dishSection.totalQtyColumn.wastageAmt) || 0,
          }
        : null,
    },
    saleDetailsSection: {
      rows: Array.isArray(saleSection.rows)
        ? saleSection.rows.map((r) => ({
            saleItemName: r.saleItemName || '—',
            qty: Number(r.qty) || 0,
            price: Number(r.price) || 0,
            amount: Number(r.amount) || 0,
          }))
        : [],
      totalQty: Number(saleSection.totalQty) || 0,
      totalAmount: Number(saleSection.totalAmount) || 0,
    },
    portionAverageSection: {
      items: Array.isArray(portionSection.items)
        ? portionSection.items.map((item) => ({
            shiftName: item.shiftName || '—',
            dishName: item.dishName || '—',
            consumeQty: Number(item.consumeQty) || 0,
            saleQty: Number(item.saleQty) || 0,
            portionAvg: Number(item.portionAvg) || 0,
            unitName: item.unitName || '',
          }))
        : [],
    },
  };
};

const csvEscape = (value) => {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const exportRmcDataToCsv = (rmcData) => {
  if (!rmcData) return;

  const {
    planCode,
    materialCentreName,
    shiftName,
    productionDate,
    kpiSummary,
    rmConsumptionSection,
    cookedDishSection,
    saleDetailsSection,
    portionAverageSection,
  } = rmcData;

  const rows = [
    ['RMC COSTING REPORT'],
    ['Plan Code', planCode],
    ['Material Centre', materialCentreName],
    ['Shift / Meal Type', shiftName],
    ['Production Date', formatDateDisplay(productionDate)],
    [],
    ['KPI SUMMARY'],
    ['Total Projected Cost (INR)', kpiSummary.totalProjectedCost.toFixed(2)],
    ['Total Actual Cost (INR)', kpiSummary.totalActualCost.toFixed(2)],
    ['Cost Variance (INR)', kpiSummary.costVariance.toFixed(2)],
    ['Cost Variance (%)', kpiSummary.costVariancePct.toFixed(2)],
    ['Total Wastage Cost (INR)', kpiSummary.totalWastageCost.toFixed(2)],
    ['Total Sales Amount (INR)', kpiSummary.totalSalesAmount.toFixed(2)],
    ['Food Cost Ratio (%)', kpiSummary.foodCostRatioPct.toFixed(2)],
    [],
    ['RAW MATERIAL CONSUMPTION'],
    [
      'Raw Material',
      'UOM',
      'Projected Qty',
      'Projected Amt (INR)',
      'Projected %',
      'Actual Qty',
      'Actual Amt (INR)',
      'Actual %',
      'Wastage Qty',
      'Wastage Amt (INR)',
      'Wastage %',
    ],
    ...rmConsumptionSection.items.map((i) => [
      i.itemName,
      i.uom,
      i.projectedQty,
      i.projectedAmt.toFixed(2),
      i.projectedPct.toFixed(2),
      i.actualQty,
      i.actualAmt.toFixed(2),
      i.actualPct.toFixed(2),
      i.wastageQty,
      i.wastageAmt.toFixed(2),
      i.wastagePct.toFixed(2),
    ]),
  ];

  if (rmConsumptionSection.grandTotal) {
    const gt = rmConsumptionSection.grandTotal;
    rows.push([
      gt.itemName,
      '',
      gt.projectedQty,
      gt.projectedAmt.toFixed(2),
      gt.projectedPct.toFixed(2),
      gt.actualQty,
      gt.actualAmt.toFixed(2),
      gt.actualPct.toFixed(2),
      gt.wastageQty,
      gt.wastageAmt.toFixed(2),
      gt.wastagePct.toFixed(2),
    ]);
  }

  rows.push(
    [],
    ['COOKED DISH SUMMARY'],
    [
      'Dish Name',
      'Unit',
      'Rate (INR)',
      'Opening Qty',
      'Projected Qty',
      'Production Qty',
      'Consume Qty',
      'Waste Qty',
      'Closing Qty',
      'Consume Amt (INR)',
      'Wastage Amt (INR)',
    ],
    ...cookedDishSection.dishes.map((d) => [
      d.dishName,
      d.unitName,
      d.price.toFixed(2),
      d.openingQty,
      d.projectedQty,
      d.productionQty,
      d.consumeQty,
      d.wasteQty,
      d.closingQty,
      d.consumeAmt.toFixed(2),
      d.wastageAmt.toFixed(2),
    ])
  );

  if (cookedDishSection.totalQtyColumn) {
    const tq = cookedDishSection.totalQtyColumn;
    rows.push([
      tq.dishName,
      '',
      '',
      tq.openingQty,
      tq.projectedQty,
      tq.productionQty,
      tq.consumeQty,
      tq.wasteQty,
      tq.closingQty,
      tq.consumeAmt.toFixed(2),
      tq.wastageAmt.toFixed(2),
    ]);
  }

  rows.push(
    [],
    ['SALE DETAILS'],
    ['Sale Item / Shift', 'Qty', 'Price (INR)', 'Amount (INR)'],
    ...saleDetailsSection.rows.map((s) => [
      s.saleItemName,
      s.qty,
      s.price.toFixed(2),
      s.amount.toFixed(2),
    ]),
    ['Total', saleDetailsSection.totalQty, '', saleDetailsSection.totalAmount.toFixed(2)],
    [],
    ['PORTION AVERAGE'],
    ['Shift', 'Dish Name', 'Consume Qty', 'Sale Qty', 'Portion Avg', 'Unit'],
    ...portionAverageSection.items.map((p) => [
      p.shiftName,
      p.dishName,
      p.consumeQty,
      p.saleQty,
      p.portionAvg,
      p.unitName,
    ])
  );

  const csvContent = '\uFEFF' + rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safePlan = String(planCode || 'RMC').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeDate = String(productionDate || 'all').replace(/[^a-zA-Z0-9_-]/g, '_');
  anchor.href = url;
  anchor.download = `RMC_Costing_${safePlan}_${safeDate}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
};
