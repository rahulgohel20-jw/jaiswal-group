import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  Package,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getUserIdFromToken } from '@/utils/auth';
import { formatRemarks } from '@/utils/textUtils';
import { getApiErrorMessage, notify } from '@/utils/toast';
import { transferProductionPlanLeftover } from '@/services/apiServices';
import {
  normalizeOutletOption,
  normalizeSubLocationOption,
  normalizeSubOutletOption,
} from '@/utils/currentStockUtils';

const roundQty = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

/**
 * Reusable modal for executing Production Plan Leftover Transfers via
 * POST /api/production-plan/leftover/transfer.
 *
 * Supports:
 * - mode="SHIFT_CLOSING" (Option A): sourceShiftClosingId + REUSE leftoverId rows
 * - mode="AVAILABLE_LEFTOVERS" (Option B): FINISHED_FOOD stock rows from /available-leftovers
 */
export const LeftoverTransferModal = ({
  isOpen,
  onClose,
  mode = 'AVAILABLE_LEFTOVERS',
  sourceShiftClosingId = 0,
  sourceContext = {},
  items: initialItems = [],
  onSuccess,
}) => {
  const isShiftClosingMode = mode === 'SHIFT_CLOSING';

  const {
    units: scopeUnits = [],
    subOutlets: scopeSubOutlets = [],
    getSubOutlets,
    getSubLocations,
    getStores,
    getKitchens,
  } = useOrgScope();

  const [fromSubLocationId, setFromSubLocationId] = useState('');
  const [toOrganizationId, setToOrganizationId] = useState('');
  const [toSubOutletId, setToSubOutletId] = useState('');
  const [toSubLocationId, setToSubLocationId] = useState('');
  const [dispatchImmediately, setDispatchImmediately] = useState(true);

  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverContact, setDriverContact] = useState('');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState([]);
  const [openRemarksKeys, setOpenRemarksKeys] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resolvedFromOrgId = useMemo(() => {
    const first = initialItems[0] || {};
    return Number(first.organizationId || sourceContext.organizationId || 0);
  }, [initialItems, sourceContext.organizationId]);

  const resolvedFromSubOutletId = useMemo(() => {
    const first = initialItems[0] || {};
    return Number(first.subOutletId ?? sourceContext.subOutletId ?? 0);
  }, [initialItems, sourceContext.subOutletId]);

  const resolvedFromSubLocationId = useMemo(() => {
    if (isShiftClosingMode) {
      return fromSubLocationId ? Number(fromSubLocationId) : 0;
    }
    const first = initialItems[0] || {};
    return Number(
      first.subLocationId || sourceContext.subLocationId || fromSubLocationId || 0
    );
  }, [isShiftClosingMode, initialItems, sourceContext.subLocationId, fromSubLocationId]);

  // Reset form state whenever modal opens
  useEffect(() => {
    if (!isOpen) return;

    const filteredSource = isShiftClosingMode
      ? (initialItems || []).filter(
          (it) =>
            String(it.disposition || '').toUpperCase() === 'REUSE' &&
            Number(it.closingQty ?? it.closingQuantity ?? 0) > 0
        )
      : (initialItems || []).filter(
          (it) => Number(it.availableQty ?? it.currentStock ?? 0) > 0
        );

    setRows(
      filteredSource.map((it, idx) => {
        const maxQty = isShiftClosingMode
          ? Number(it.closingQty ?? it.closingQuantity ?? 0)
          : Number(it.availableQty ?? it.currentStock ?? 0);
        const leftoverId = Number(it.leftoverId ?? it.sourceLeftoverId ?? it.id ?? 0);

        return {
          localKey:
            it.rowKey ||
            it.localKey ||
            `${leftoverId || it.kitchenMenuItemId || idx}-${it.batchNumber || 'nobatch'}-${idx}`,
          leftoverId,
          kitchenMenuItemId: Number(it.kitchenMenuItemId || it.itemId || 0),
          unitId: Number(it.unitId || it.uomId || 0),
          recipeName: it.recipeName || it.itemName || `Dish #${idx + 1}`,
          recipeCategoryName: it.recipeCategoryName || it.categoryName || '',
          batchNumber: it.batchNumber || '',
          unitSymbol: it.unitSymbol || it.uom || it.uomSymbol || 'kg',
          unitRate:
            it.unitRate !== undefined && it.unitRate !== null
              ? Number(it.unitRate)
              : null,
          maxQty,
          transferQuantity:
            it.transferQty !== undefined && it.transferQty !== ''
              ? String(it.transferQty)
              : String(maxQty),
          remarks: it.remarks || '',
          sourceMealTypeId: Number(
            it.sourceMealTypeId ?? it.originatingMealTypeId ?? it.mealTypeId ?? 0
          ),
          sourceMealTypeName:
            it.sourceMealTypeName ||
            it.originatingMealTypeName ||
            it.mealTypeName ||
            sourceContext.mealTypeName ||
            '',
          sourceProductionPlanId: Number(
            it.sourceProductionPlanId ?? it.productionPlanId ?? 0
          ),
          sourceProductionPlanCode:
            it.sourceProductionPlanCode ||
            it.planCode ||
            sourceContext.planCode ||
            '',
        };
      })
    );

    const defaultFromSubLoc =
      !isShiftClosingMode && (initialItems[0]?.subLocationId || sourceContext.subLocationId)
        ? String(initialItems[0]?.subLocationId || sourceContext.subLocationId)
        : '';

    setFromSubLocationId(defaultFromSubLoc);
    setToOrganizationId(
      resolvedFromOrgId > 0 ? String(resolvedFromOrgId) : ''
    );
    setToSubOutletId('');
    setToSubLocationId('');
    setDispatchImmediately(true);
    setVehicleNumber('');
    setDriverName('');
    setDriverContact('');
    setRemarks('');
    setOpenRemarksKeys({});
    setRowErrors({});
    setFormError('');
  }, [
    isOpen,
    isShiftClosingMode,
    initialItems,
    sourceContext.mealTypeName,
    sourceContext.planCode,
    sourceContext.subLocationId,
    resolvedFromOrgId,
  ]);

  const allOutlets = useMemo(
    () => (scopeUnits || []).map(normalizeOutletOption),
    [scopeUnits]
  );

  const outletMap = useMemo(() => {
    const map = new Map();
    allOutlets.forEach((o) => map.set(String(o.id), o));
    return map;
  }, [allOutlets]);

  const toOutletOptions = useMemo(
    () =>
      allOutlets.map((u) => ({
        value: String(u.id),
        label: u.code ? `${u.name} (${u.code})` : u.name,
      })),
    [allOutlets]
  );

  const buildSubLocationsForScope = useCallback((orgId, subOutletIdVal) => {
    if (!orgId) return [];
    const merged = [];
    const seen = new Set();
    const pushList = (raw) => {
      (Array.isArray(raw) ? raw : []).forEach((item) => {
        const norm = normalizeSubLocationOption(item);
        const key = String(norm.id);
        if (norm.id != null && !seen.has(key)) {
          seen.add(key);
          merged.push(norm);
        }
      });
    };

    if (subOutletIdVal) {
      pushList(getSubLocations(subOutletIdVal));
    } else {
      const subs = (getSubOutlets(orgId) || []).map(normalizeSubOutletOption);
      subs.forEach((s) => pushList(getSubLocations(s.id)));
      pushList(getStores(orgId));
      pushList(getKitchens(orgId));
    }
    return merged;
  }, [getSubLocations, getSubOutlets, getStores, getKitchens]);

  const fromSubLocationOptions = useMemo(() => {
    const list = buildSubLocationsForScope(
      resolvedFromOrgId,
      resolvedFromSubOutletId || undefined
    );
    return list.map((l) => ({
      value: String(l.id),
      label: `${l.name} (${l.locationType})`,
    }));
  }, [resolvedFromOrgId, resolvedFromSubOutletId, buildSubLocationsForScope]);

  const toSubOutlets = useMemo(() => {
    if (!toOrganizationId) return [];
    const raw = getSubOutlets(toOrganizationId);
    const fallback = (scopeSubOutlets || []).filter(
      (s) => String(s.organizationId ?? s.outletId) === String(toOrganizationId)
    );
    return (Array.isArray(raw) && raw.length > 0 ? raw : fallback).map(
      normalizeSubOutletOption
    );
  }, [toOrganizationId, getSubOutlets, scopeSubOutlets]);

  const toSubOutletOptions = useMemo(
    () =>
      toSubOutlets.map((s) => ({
        value: String(s.id),
        label: s.code ? `${s.name} (${s.code})` : s.name,
      })),
    [toSubOutlets]
  );

  const toSubLocationOptions = useMemo(() => {
    if (!toOrganizationId) return [];
    const list = buildSubLocationsForScope(
      toOrganizationId,
      toSubOutletId || undefined
    );
    return list.map((l) => ({
      value: String(l.id),
      label: `${l.name} (${l.locationType})`,
    }));
  }, [toOrganizationId, toSubOutletId, buildSubLocationsForScope]);

  const sourceOrgDisplay = useMemo(() => {
    const matched = resolvedFromOrgId ? outletMap.get(String(resolvedFromOrgId)) : null;
    return (
      sourceContext.organizationName ||
      matched?.name ||
      (resolvedFromOrgId ? `Unit #${resolvedFromOrgId}` : 'Auto from Shift Closing')
    );
  }, [resolvedFromOrgId, outletMap, sourceContext.organizationName]);

  const sourceSubOutletDisplay = useMemo(() => {
    if (sourceContext.subOutletName) return sourceContext.subOutletName;
    if (!resolvedFromSubOutletId) return '—';
    const match = (scopeSubOutlets || []).find(
      (s) => Number(s.id) === resolvedFromSubOutletId
    );
    return match?.subOutletName || match?.name || `Sub-Unit #${resolvedFromSubOutletId}`;
  }, [sourceContext.subOutletName, resolvedFromSubOutletId, scopeSubOutlets]);

  const isSameSourceAndDestination = useMemo(() => {
    const toOrg = Number(toOrganizationId || 0);
    if (!resolvedFromOrgId || !toOrg) return false;
    return (
      resolvedFromOrgId === toOrg &&
      resolvedFromSubOutletId === Number(toSubOutletId || 0) &&
      resolvedFromSubLocationId === Number(toSubLocationId || 0)
    );
  }, [
    resolvedFromOrgId,
    resolvedFromSubOutletId,
    resolvedFromSubLocationId,
    toOrganizationId,
    toSubOutletId,
    toSubLocationId,
  ]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (submitting) return;
    onClose?.();
  };

  const handleRowFieldChange = (localKey, field, val) => {
    setRows((prev) =>
      prev.map((r) => (r.localKey === localKey ? { ...r, [field]: val } : r))
    );
    if (field === 'transferQuantity') {
      setRowErrors((prev) => {
        if (!prev[localKey]) return prev;
        const next = { ...prev };
        delete next[localKey];
        return next;
      });
    }
    if (formError) setFormError('');
  };

  const handleRemoveRow = (localKey) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.localKey !== localKey));
  };

  const toggleItemRemarks = (localKey) => {
    setOpenRemarksKeys((prev) => ({
      ...prev,
      [localKey]: !prev[localKey],
    }));
  };

  const validateAndBuildPayload = () => {
    if (rows.length === 0) {
      setFormError('No eligible leftover items to transfer.');
      return null;
    }

    if (!toOrganizationId) {
      setFormError('Please select a Destination Unit.');
      return null;
    }

    if (isSameSourceAndDestination) {
      setFormError(
        'Source and destination (Unit, Sub-Unit, Sub-Location) must not be identical.'
      );
      return null;
    }

    const nextRowErrors = {};
    for (const r of rows) {
      const qty = Number(r.transferQuantity);
      if (
        r.transferQuantity === '' ||
        !Number.isFinite(qty) ||
        qty <= 0
      ) {
        nextRowErrors[r.localKey] = 'Must be > 0';
      } else if (roundQty(qty) > roundQty(r.maxQty)) {
        nextRowErrors[r.localKey] = `Max ${r.maxQty} ${r.unitSymbol}`;
      }
    }

    if (Object.keys(nextRowErrors).length > 0) {
      setRowErrors(nextRowErrors);
      setFormError('Please fix invalid transfer quantities highlighted below.');
      return null;
    }

    const userId = Number(getUserIdFromToken() || 0) || undefined;
    const payload = {
      toOrganizationId: Number(toOrganizationId),
      toSubOutletId: toSubOutletId ? Number(toSubOutletId) : null,
      toSubLocationId: toSubLocationId ? Number(toSubLocationId) : null,
      dispatchImmediately: Boolean(dispatchImmediately),
      userId,
    };

    if (isShiftClosingMode && Number(sourceShiftClosingId) > 0) {
      payload.sourceShiftClosingId = Number(sourceShiftClosingId);
      payload.fromSubLocationId = fromSubLocationId
        ? Number(fromSubLocationId)
        : null;
    } else {
      payload.fromOrganizationId = resolvedFromOrgId;
      payload.fromSubOutletId = resolvedFromSubOutletId || null;
      payload.fromSubLocationId = resolvedFromSubLocationId || null;
    }

    if (vehicleNumber.trim()) payload.vehicleNumber = vehicleNumber.trim().toUpperCase();
    if (driverName.trim()) payload.driverName = driverName.trim();
    if (driverContact.trim()) payload.driverContact = driverContact.trim();
    if (remarks.trim()) payload.remarks = formatRemarks(remarks.trim());

    payload.items = rows.map((r) => {
      const itemPayload = {
        transferQuantity: roundQty(Number(r.transferQuantity)),
      };

      if (isShiftClosingMode && r.leftoverId > 0) {
        itemPayload.leftoverId = r.leftoverId;
      } else {
        itemPayload.kitchenMenuItemId = r.kitchenMenuItemId;
        if (r.unitId > 0) itemPayload.unitId = r.unitId;
        if (r.batchNumber) itemPayload.batchNumber = r.batchNumber;
        if (r.sourceMealTypeId > 0) {
          itemPayload.originatingMealTypeId = r.sourceMealTypeId;
        }
        if (r.sourceProductionPlanId > 0) {
          itemPayload.sourceProductionPlanId = r.sourceProductionPlanId;
        }
      }

      if (r.remarks && r.remarks.trim()) {
        itemPayload.remarks = formatRemarks(r.remarks.trim());
      }

      return itemPayload;
    });

    return payload;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (submitting) return;

    const payload = validateAndBuildPayload();
    if (!payload) return;

    setSubmitting(true);
    setFormError('');
    try {
      const res = await transferProductionPlanLeftover(payload);
      const created = res?.data?.data ?? res?.data ?? {};
      const code = created?.transferCode || (created?.id ? `STR-#${created.id}` : 'Leftover transfer');
      const statusLabel = created?.status || (dispatchImmediately ? 'CLOSED' : 'APPROVED');

      notify.success(
        `${code} created (${statusLabel})${
          dispatchImmediately
            ? ' — stock updated immediately.'
            : ' — queued for dispatch & receiver confirmation.'
        }`
      );
      await onSuccess?.(created);
      onClose?.();
    } catch (err) {
      console.error('Leftover transfer failed:', err);
      const msg = getApiErrorMessage(err, 'Failed to execute leftover transfer');
      setFormError(msg);
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-[#E2E8F0]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#084E92] text-white flex items-center justify-center shrink-0">
              <ArrowRightLeft size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 leading-none">
                Transfer Leftover Food
              </h3>
              <p className="text-xs text-gray-500 mt-1.5">
                {isShiftClosingMode
                  ? `From Shift Closing${sourceContext.planCode ? ` • ${sourceContext.planCode}` : ''}${sourceContext.mealTypeName ? ` (${sourceContext.mealTypeName})` : ''}`
                  : 'From Available Leftovers Stock (Finished Food)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 overflow-y-auto flex-1 space-y-5">
            {formError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-700">
                <AlertTriangle size={15} className="shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Source & Destination Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Source Info */}
              <div className="rounded-xl border border-gray-200 bg-[#F8FAFC] p-4 space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block">
                  Source (From)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[10.5px] font-semibold text-gray-400 uppercase block">
                      From Unit
                    </span>
                    <span className="font-bold text-gray-900 mt-0.5 block">
                      {sourceOrgDisplay}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-semibold text-gray-400 uppercase block">
                      From Sub-Unit
                    </span>
                    <span className="font-semibold text-gray-800 mt-0.5 block">
                      {sourceSubOutletDisplay}
                    </span>
                  </div>
                </div>
                {isShiftClosingMode ? (
                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                      From Sub-Location <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <SearchableSelect
                      value={fromSubLocationId}
                      onChange={(e) => setFromSubLocationId(e.target.value)}
                      options={fromSubLocationOptions}
                      placeholder={
                        fromSubLocationOptions.length === 0
                          ? 'No sub-locations'
                          : 'Select source sub-location'
                      }
                      isClearable={true}
                    />
                  </div>
                ) : (
                  (sourceContext.subLocationName || resolvedFromSubLocationId > 0) && (
                    <div className="text-xs">
                      <span className="text-[10.5px] font-semibold text-gray-400 uppercase block">
                        From Sub-Location
                      </span>
                      <span className="font-semibold text-gray-800 mt-0.5 block">
                        {sourceContext.subLocationName || `Location #${resolvedFromSubLocationId}`}
                      </span>
                    </div>
                  )
                )}
              </div>

              {/* Destination Selection */}
              <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#084E92] block">
                  Destination (To)
                </span>
                <div>
                  <label className="text-[11px] font-semibold text-gray-700 block mb-1">
                    To Unit <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    value={toOrganizationId}
                    onChange={(e) => {
                      setToOrganizationId(e.target.value);
                      setToSubOutletId('');
                      setToSubLocationId('');
                      if (formError) setFormError('');
                    }}
                    options={toOutletOptions}
                    placeholder="Select destination unit..."
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-700 block mb-1">
                      To Sub-Unit <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <SearchableSelect
                      value={toSubOutletId}
                      onChange={(e) => {
                        setToSubOutletId(e.target.value);
                        setToSubLocationId('');
                        if (formError) setFormError('');
                      }}
                      options={toSubOutletOptions}
                      disabled={!toOrganizationId}
                      placeholder={
                        !toOrganizationId
                          ? 'Select Unit first'
                          : toSubOutletOptions.length === 0
                            ? 'None available'
                            : 'Select sub-unit'
                      }
                      isClearable={true}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-gray-700 block mb-1">
                      To Sub-Location <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <SearchableSelect
                      value={toSubLocationId}
                      onChange={(e) => {
                        setToSubLocationId(e.target.value);
                        if (formError) setFormError('');
                      }}
                      options={toSubLocationOptions}
                      disabled={!toOrganizationId || toSubLocationOptions.length === 0}
                      placeholder={
                        !toOrganizationId
                          ? 'Select Unit first'
                          : toSubLocationOptions.length === 0
                            ? 'None available'
                            : 'Select location'
                      }
                      isClearable={true}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Transfer Execution Mode (dispatchImmediately) */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-600 block">
                Transfer Mode
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                    dispatchImmediately
                      ? 'border-[#084E92] bg-blue-50/50 ring-1 ring-[#084E92]/20'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="dispatchImmediately"
                    checked={dispatchImmediately}
                    onChange={() => setDispatchImmediately(true)}
                    className="mt-0.5 accent-[#084E92] cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-gray-900 block">
                      Immediate Transfer{' '}
                      <span className="text-[10px] font-semibold text-[#084E92] bg-blue-100/80 px-1.5 py-0.5 rounded ml-1">
                        Recommended
                      </span>
                    </span>
                    <span className="text-[11px] text-gray-500 mt-0.5 block">
                      Deducts source and credits destination immediately (Status: CLOSED).
                    </span>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                    !dispatchImmediately
                      ? 'border-[#084E92] bg-blue-50/50 ring-1 ring-[#084E92]/20'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="dispatchImmediately"
                    checked={!dispatchImmediately}
                    onChange={() => setDispatchImmediately(false)}
                    className="mt-0.5 accent-[#084E92] cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-gray-900 block">
                      Create for Inventory Dispatch &amp; Receiver Confirmation
                    </span>
                    <span className="text-[11px] text-gray-500 mt-0.5 block">
                      Queues as APPROVED in Stock Transfers for 2-step dispatch &amp; receive.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* Leftover Items Table */}
            <div className="rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package size={14} className="text-[#084E92]" />
                  <span className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Leftover Dishes to Transfer
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[#084E92]">
                  {rows.length} {rows.length === 1 ? 'Item' : 'Items'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-[10.5px] font-bold uppercase text-gray-500 whitespace-nowrap">
                      <th className="py-2 px-3">Dish / Batch</th>
                      <th className="py-2 px-3">Originating Shift</th>
                      <th className="py-2 px-3 text-right">Available</th>
                      <th className="py-2 px-3 text-right w-40">Transfer Qty *</th>
                      {rows.length > 1 && <th className="py-2 px-2 w-10"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((r) => {
                      const errMsg = rowErrors[r.localKey];
                      const isRemarkOpen = Boolean(openRemarksKeys[r.localKey]);
                      const hasRemark = Boolean(r.remarks && r.remarks.trim());
                      return (
                        <tr key={r.localKey} className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-gray-900">
                                {r.recipeName}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleItemRemarks(r.localKey)}
                                title={
                                  isRemarkOpen
                                    ? 'Hide remarks'
                                    : hasRemark
                                      ? 'Edit remarks'
                                      : 'Add remarks'
                                }
                                className={`p-1 rounded-md transition cursor-pointer shrink-0 ${
                                  isRemarkOpen
                                    ? 'text-[#084E92] bg-blue-50 hover:bg-blue-100 ring-1 ring-blue-200'
                                    : hasRemark
                                      ? 'text-blue-600 hover:text-blue-700 hover:bg-blue-50'
                                      : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                                }`}
                              >
                                <Pencil size={12} className="pointer-events-none" />
                              </button>
                            </div>
                            <div className="text-[10.5px] text-gray-500 flex flex-wrap gap-1.5 mt-0.5">
                              {r.recipeCategoryName && <span>{r.recipeCategoryName}</span>}
                              {r.batchNumber && (
                                <span className="font-mono text-gray-600">
                                  Batch: {r.batchNumber}
                                </span>
                              )}
                              {r.unitRate != null && r.unitRate > 0 && (
                                <span>₹{r.unitRate.toFixed(2)}/{r.unitSymbol}</span>
                              )}
                            </div>
                            {isRemarkOpen ? (
                              <div className="mt-1.5">
                                <input
                                  type="text"
                                  autoFocus
                                  value={r.remarks}
                                  onChange={(e) =>
                                    handleRowFieldChange(
                                      r.localKey,
                                      'remarks',
                                      e.target.value
                                    )
                                  }
                                  onBlur={() =>
                                    handleRowFieldChange(
                                      r.localKey,
                                      'remarks',
                                      formatRemarks(r.remarks || '')
                                    )
                                  }
                                  placeholder="Item remarks..."
                                  className="h-7 w-full max-w-[240px] border border-[#CBD5E1] rounded-md px-2 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                                />
                              </div>
                            ) : hasRemark ? (
                              <p
                                onClick={() => toggleItemRemarks(r.localKey)}
                                title={r.remarks}
                                className="text-[11px] text-gray-500 italic truncate max-w-[260px] mt-0.5 cursor-pointer hover:text-gray-700"
                              >
                                {r.remarks}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {r.sourceMealTypeName || r.sourceProductionPlanCode ? (
                              <span className="text-xs font-semibold text-[#084E92]">
                                {[r.sourceMealTypeName, r.sourceProductionPlanCode]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 whitespace-nowrap">
                            {r.maxQty.toFixed(3)} {r.unitSymbol}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex flex-col items-end">
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max={r.maxQty}
                                  step="any"
                                  value={r.transferQuantity}
                                  onChange={(e) =>
                                    handleRowFieldChange(
                                      r.localKey,
                                      'transferQuantity',
                                      e.target.value
                                    )
                                  }
                                  className={`w-20 h-8 px-2 text-right rounded-lg border text-xs font-bold outline-none ${
                                    errMsg
                                      ? 'border-rose-400 focus:border-rose-500 text-rose-700'
                                      : 'border-gray-200 focus:border-[#084E92] text-gray-900'
                                  }`}
                                />
                                <span className="text-[10.5px] text-gray-500 font-medium">
                                  {r.unitSymbol}
                                </span>
                              </div>
                              {errMsg && (
                                <span className="text-[10px] text-rose-600 font-medium mt-0.5">
                                  {errMsg}
                                </span>
                              )}
                            </div>
                          </td>
                          {rows.length > 1 && (
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(r.localKey)}
                                title="Remove item"
                                className="p-1 text-gray-400 hover:text-rose-600 rounded transition cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Transport & Remarks (matching Create Stock Transfer layout) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Vehicle Number
                </label>
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. GJ-01-AB-1234"
                  className="h-10 w-full border border-[#E2E8F0] rounded-xl px-3 text-xs outline-none bg-white focus:border-[#084E92] uppercase"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Driver Name
                </label>
                <input
                  type="text"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Driver full name"
                  className="h-10 w-full border border-[#E2E8F0] rounded-xl px-3 text-xs outline-none bg-white focus:border-[#084E92]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Driver Contact
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={driverContact}
                  onChange={(e) =>
                    setDriverContact(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="10-digit mobile number"
                  className="h-10 w-full border border-[#E2E8F0] rounded-xl px-3 text-xs outline-none bg-white focus:border-[#084E92]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  onBlur={() => setRemarks((prev) => formatRemarks(prev))}
                  placeholder="Notes or transport reference..."
                  className="h-10 w-full border border-[#E2E8F0] rounded-xl px-3 text-xs outline-none bg-white focus:border-[#084E92]"
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-gray-100 bg-[#F8FAFC] shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition shadow-xs cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Submitting Transfer...
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} />
                  {dispatchImmediately
                    ? 'Confirm Immediate Transfer'
                    : 'Create Approved Transfer'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LeftoverTransferModal;
