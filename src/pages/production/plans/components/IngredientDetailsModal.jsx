import React, { useState, useEffect } from 'react';
import { X, UtensilsCrossed, Loader2, Package, AlertCircle } from 'lucide-react';
import { getRawMaterialUsage } from '@/services/apiServices';

export const extractUsageList = (data) => {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const candidateKeys = [
    'usages',
    'recipeUsages',
    'rawMaterialUsages',
    'recipeBreakdown',
    'recipeBreakdowns',
    'recipes',
    'breakdown',
    'items',
    'details',
    'content',
  ];
  for (const key of candidateKeys) {
    if (Array.isArray(data[key])) return data[key];
  }
  const looksLikeSingleItem =
    data.recipeName ||
    data.kitchenMenuItemName ||
    data.captainRecipeName ||
    data.menuItemName ||
    data.itemName ||
    data.quantity !== undefined ||
    data.requiredQty !== undefined ||
    data.totalRequiredQty !== undefined ||
    data.usedQty !== undefined ||
    data.totalQty !== undefined;
  return looksLikeSingleItem ? [data] : [];
};

export const normalizeUsageItems = (list = [], ingredient = null) => {
  const hasTargetBudget =
    ingredient?.issueQty !== undefined &&
    ingredient?.issueQty !== null &&
    ingredient?.issueQty !== '';
  let remainingBudget = hasTargetBudget
    ? Math.max(0, Number(ingredient.issueQty) || 0)
    : null;

  return list.map((u, idx) => {
    const recipe =
      u.recipeName ||
      u.kitchenMenuItemName ||
      u.captainRecipeName ||
      u.menuItemName ||
      u.itemName ||
      u.name ||
      `Recipe ${idx + 1}`;
    const qtyVal = Number(
      u.quantity ??
      u.requiredQty ??
      u.totalRequiredQty ??
      u.usedQty ??
      u.totalQty ??
      0
    );
    const unit =
      u.uomSymbol ||
      u.unitSymbol ||
      u.uomName ||
      u.unitName ||
      u.canonicalUomSymbol ||
      u.unit ||
      ingredient?.baseUom ||
      'KG';
    const rateVal = Number(
      u.unitRate ?? u.rate ?? u.estimatedUnitRate ?? ingredient?.rate ?? 0
    );

    let defaultIssueQty;
    if (remainingBudget !== null) {
      const alloc = Math.min(qtyVal, remainingBudget);
      defaultIssueQty = Number(alloc.toFixed(3));
      remainingBudget = Math.max(0, Number((remainingBudget - alloc).toFixed(3)));
    } else {
      const rawIssueQty =
        u.allocatedIssueQty !== undefined && u.allocatedIssueQty !== null
          ? Number(u.allocatedIssueQty)
          : u.issueQty !== undefined && u.issueQty !== null
            ? Number(u.issueQty)
            : qtyVal;
      defaultIssueQty = Number(rawIssueQty.toFixed(3));
    }

    const costVal = Number((defaultIssueQty * rateVal).toFixed(2));

    return {
      usageKey:
        u.usageKey ||
        `${u.id || u.productionPlanItemRawMaterialId || ''}-${u.productionPlanItemId || ''}-${u.kitchenMenuItemId || ''}-${u.captainRecipeId || ''}-${idx}`,
      id: Number(u.id || u.productionPlanItemRawMaterialId || 0),
      productionPlanItemId: Number(u.productionPlanItemId || 0),
      kitchenMenuItemId: Number(u.kitchenMenuItemId || 0),
      captainRecipeId: Number(u.captainRecipeId || 0),
      recipe,
      shift: u.shiftName || u.mealTypeName || '',
      source:
        u.source ||
        u.type ||
        (u.captainRecipeName ? 'Captain Sub-Recipe' : 'Direct Recipe'),
      quantity: Number(qtyVal.toFixed(3)),
      issueQty: defaultIssueQty,
      unit,
      rate: rateVal,
      cost: Number(costVal.toFixed(2)),
    };
  });
};

export const IngredientDetailsModal = ({
  isOpen,
  onClose,
  mode = 'view',
  fetchKey = 0,
  ingredient,
  ingredientName = 'Paneer',
  productionPlanId = 0,
  initialUsages = null,
  onUpdateUsageIssueQty,
  onUsagesLoaded,
}) => {
  const isEditable = mode === 'edit';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [usageList, setUsageList] = useState([]);

  const resolvedName =
    ingredient?.ingredient ||
    ingredient?.rawMaterialName ||
    ingredient?.name ||
    ingredientName ||
    'Raw Material';

  const rawMaterialId = Number(
    ingredient?.rawMaterialId ||
    ingredient?.id ||
    0
  );

  useEffect(() => {
    if (!isOpen) {
      setUsageList([]);
      setError(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    const fetchUsage = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getRawMaterialUsage({
          productionPlanId: Number(productionPlanId || 0),
          rawMaterialId: Number(rawMaterialId || 0),
        });

        if (!isMounted) return;

        const data = res?.data?.data ?? res?.data ?? [];
        const list = extractUsageList(data);
        const mapped = normalizeUsageItems(list, ingredient);
        const editedByKey =
          initialUsages && !Array.isArray(initialUsages)
            ? initialUsages.editedByKey
            : null;
        const merged =
          editedByKey && Object.keys(editedByKey).length > 0
            ? mapped.map((row) =>
                Object.prototype.hasOwnProperty.call(editedByKey, row.usageKey)
                  ? { ...row, issueQty: editedByKey[row.usageKey] }
                  : row
              )
            : mapped;
        setUsageList(merged);
        onUsagesLoaded?.(merged);
      } catch (err) {
        console.warn('Failed to load raw material usage:', err);
        if (isMounted) {
          setUsageList([]);
          setError(
            err?.response?.data?.message ||
            err?.response?.data?.msg ||
            err?.message ||
            'Failed to load raw material usage details.'
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchUsage();
    return () => {
      isMounted = false;
    };
  }, [isOpen, fetchKey, rawMaterialId, productionPlanId]);

  const handleIssueQtyEdit = (usageKey, valueStr) => {
    if (!isEditable) return;
    const rawVal = valueStr === '' ? '' : valueStr;
    setUsageList((prev) =>
      prev.map((row) =>
        row.usageKey === usageKey
          ? {
            ...row,
            issueQty: rawVal,
          }
          : row
      )
    );
    onUpdateUsageIssueQty?.(usageKey, valueStr);
  };

  const totalIssueSum = Number(
    usageList.reduce((sum, r) => sum + (Number(r.issueQty) || 0), 0).toFixed(3)
  );
  const totalCostSum = Number(
    usageList
      .reduce((sum, r) => sum + (Number(r.issueQty) || 0) * (Number(r.rate) || 0), 0)
      .toFixed(2)
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl border border-[#E7EAF0] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center">
              <UtensilsCrossed size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                {isEditable ? 'Edit Issue Quantity' : 'Ingredient Details'}
              </h3>
              <p className="text-xs text-gray-500">
                {isEditable
                  ? 'Adjust issue quantities across recipes for this ingredient.'
                  : 'View ingredient requirements and estimated costs across recipes.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Selected Ingredient & Stock Breakdown */}
        <div className="px-5 py-3 bg-slate-50 border-b border-gray-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">Ingredient Name:</span>
              <span className="text-xs font-bold text-gray-900">{resolvedName}</span>
            </div>
            {ingredient?.baseUom && (
              <span className="text-[11px] font-semibold text-gray-500">
                UOM: <strong className="text-gray-800">{ingredient.baseUom}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] font-semibold uppercase text-gray-400">Live Stock</span>
              <span className="text-xs font-bold text-gray-800">
                {ingredient?.liveStockQty ?? 0} {ingredient?.baseUom || ''}
              </span>
            </div>
            <div className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] font-semibold uppercase text-gray-400">Prior Committed</span>
              <span className="text-xs font-bold text-amber-700">
                {ingredient?.priorCommittedQty ?? 0} {ingredient?.baseUom || ''}
              </span>
            </div>
            <div className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] font-semibold uppercase text-gray-400">Available</span>
              <span className="text-xs font-bold text-gray-900">
                {ingredient?.availableStore ?? 0} {ingredient?.baseUom || ''}
              </span>
            </div>
            <div className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] font-semibold uppercase text-gray-400">Pipeline Qty</span>
              <span className="text-xs font-bold text-[#084E92]">
                {ingredient?.pipelineInboundQty ?? 0} {ingredient?.baseUom || ''}
              </span>
            </div>
            <div className="bg-white border border-gray-200/80 rounded-lg px-2.5 py-1.5">
              <span className="block text-[10px] font-semibold uppercase text-gray-400">Shortfall</span>
              <span
                className={`text-xs font-bold ${
                  Number(ingredient?.shortfall || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {ingredient?.shortfall ?? 0} {ingredient?.baseUom || ''}
              </span>
            </div>
          </div>
        </div>

        {/* Table / Body */}
        <div className="p-5 max-h-[360px] overflow-y-auto">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
              <Loader2 size={24} className="animate-spin text-[#084E92]" />
              <span>Fetching raw material usage across recipes...</span>
            </div>
          ) : error ? (
            <div className="py-8 text-center text-rose-600 space-y-1.5">
              <AlertCircle size={28} className="mx-auto text-rose-400" />
              <p className="text-xs font-semibold">Unable to Load Recipe Usages</p>
              <p className="text-[11px] text-rose-500">{error}</p>
            </div>
          ) : usageList.length === 0 ? (
            <div className="py-8 text-center text-gray-500 space-y-1">
              <Package size={28} className="mx-auto text-gray-300" />
              <p className="text-xs font-semibold text-gray-700">No Recipe Usages Found</p>
              <p className="text-[11px] text-gray-400">
                No usages recorded for {resolvedName} in this production plan.
              </p>
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-left text-[10px] font-bold uppercase text-gray-400 tracking-wide whitespace-nowrap">
                  <th className="pb-2.5 pr-3">Recipe / Item</th>
                  <th className="pb-2.5 px-3 text-right">Req. Qty</th>
                  <th className="pb-2.5 px-3 text-center">Issue Qty</th>
                  <th className="pb-2.5 px-3 text-right">Rate (₹)</th>
                  <th className="pb-2.5 pl-3 text-right">Est. Cost (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {usageList.map((alloc, idx) => (
                  <tr key={alloc.usageKey || idx} className="hover:bg-slate-50/50">
                    <td className="py-2.5 pr-3 font-medium text-gray-800">
                      <span>{alloc.recipe}</span>
                      {alloc.shift && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100">
                          {alloc.shift}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-gray-700 font-semibold whitespace-nowrap">
                      {alloc.quantity} {alloc.unit}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isEditable ? (
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={alloc.issueQty ?? ''}
                            onChange={(e) => handleIssueQtyEdit(alloc.usageKey, e.target.value)}
                            className="h-7 w-20 px-2 rounded-lg border border-[#C3C6D1] bg-white text-xs font-semibold text-center text-gray-800 focus:outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]"
                          />
                          <span className="text-[11px] text-gray-500">{alloc.unit}</span>
                        </div>
                      ) : (
                        <span className="font-semibold text-gray-800">
                          {alloc.issueQty ?? 0} {alloc.unit}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-gray-500 whitespace-nowrap">
                      ₹ {alloc.rate}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-bold text-gray-900 whitespace-nowrap">
                      ₹{' '}
                      {Number(
                        ((Number(alloc.issueQty) || 0) * (Number(alloc.rate) || 0)).toFixed(2)
                      ).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-gray-500 flex items-center gap-3 flex-wrap">
            <span>
              Showing all {usageList.length} recipe usages for {resolvedName}
            </span>
            {usageList.length > 0 && (
              <>
                <span className="font-bold text-[#084E92]">
                  Total Issue Qty: {totalIssueSum} {ingredient?.baseUom || ''}
                </span>
                <span className="font-bold text-gray-900">
                  Total Cost: ₹ {totalCostSum.toLocaleString('en-IN')}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default IngredientDetailsModal;
