import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Layers,
  Loader2,
  Pencil,
  Save,
  ShieldAlert,
  Star,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { getRawMaterialById, setDefaultRawMaterialBrand } from '@/services/apiServices';
import { getUserIdFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';
import {
  deleteRawMaterialBrandMapping,
  getRawMaterialBrandMappingsByRawMaterial,
  updateRawMaterialBrandMapping,
} from './rawMaterialBrandMappingService';
import {
  buildUpdateMappingPayload,
  extractMappingArray,
  normalizeMappedBrand,
} from './rawMaterialBrandMappingModel';

const blurOnWheel = (e) => e.currentTarget.blur();

const hasOverride = (val) => val !== '' && val !== null && val !== undefined;

const MetricTile = ({ label, overrideValue, effectiveValue, suffix = '' }) => {
  const isOverridden = hasOverride(overrideValue);
  const displayVal = isOverridden ? overrideValue : effectiveValue;

  return (
    <div className="bg-gray-50 border border-gray-100 rounded-lg p-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] text-gray-400 uppercase font-semibold truncate">
          {label}
        </span>
        {!isOverridden && hasOverride(effectiveValue) && (
          <span className="text-[9px] font-medium text-slate-400 shrink-0">Default</span>
        )}
      </div>
      <span className="text-xs font-semibold text-gray-800 mt-0.5 block truncate">
        {hasOverride(displayVal) ? `${displayVal}${suffix}` : '—'}
      </span>
    </div>
  );
};

/**
 * Drawer to inspect `brandMappings` from API 5 (/rawmaterial/getbyid),
 * view/edit each brand's Stock Inventory & Taxation via API 6 (/rawmaterialbrandmapping/update),
 * and remove a brand mapping via API 7 (/rawmaterialbrandmapping/delete).
 */
const ManageBrandsDrawer = ({
  isOpen,
  rawMaterial,
  onClose,
  onChanged,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [rawDetail, setRawDetail] = useState(null);
  const [mappedBrands, setMappedBrands] = useState([]);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [settingDefaultId, setSettingDefaultId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const rawMaterialId = rawMaterial?.id;

  const loadDetails = useCallback(async () => {
    if (!rawMaterialId) return;
    setLoading(true);
    setError(null);
    try {
      const [itemRes, mapRes] = await Promise.all([
        getRawMaterialById(rawMaterialId),
        getRawMaterialBrandMappingsByRawMaterial(rawMaterialId).catch(() => null),
      ]);

      const detail = itemRes?.data?.data?.['Raw Material Details']?.[0] || null;
      setRawDetail(detail);

      const fromDetail = Array.isArray(detail?.brandMappings)
        ? detail.brandMappings
        : [];
      const fromMappingEndpoint = extractMappingArray(mapRes);

      const sourceList = fromDetail.length > 0 ? fromDetail : fromMappingEndpoint;
      setMappedBrands(sourceList.map(normalizeMappedBrand));
    } catch (err) {
      console.error('Failed to load raw material brand mappings:', err);
      setError(getApiErrorMessage(err, 'Failed to load mapped brands for this raw material.'));
    } finally {
      setLoading(false);
    }
  }, [rawMaterialId]);

  useEffect(() => {
    if (isOpen && rawMaterialId) {
      setEditingId(null);
      setEditForm(null);
      setDeleteTarget(null);
      loadDetails();
    }
  }, [isOpen, rawMaterialId, loadDetails]);

  const startEdit = (brandRow) => {
    setEditingId(brandRow.id);
    setEditForm({
      ...brandRow,
      minStock: hasOverride(brandRow.minStock) ? String(brandRow.minStock) : '',
      maxStock: hasOverride(brandRow.maxStock) ? String(brandRow.maxStock) : '',
      minOrder: hasOverride(brandRow.minOrder) ? String(brandRow.minOrder) : '',
      hsnCode: brandRow.hsnCode ?? '',
      tax: hasOverride(brandRow.tax) ? String(brandRow.tax) : '',
      cgst: hasOverride(brandRow.cgst) ? String(brandRow.cgst) : '',
      sgst: hasOverride(brandRow.sgst) ? String(brandRow.sgst) : '',
      igst: hasOverride(brandRow.igst) ? String(brandRow.igst) : '',
      cess: hasOverride(brandRow.cess) ? String(brandRow.cess) : '',
      isDefault: Boolean(brandRow.isDefault),
      isActive: brandRow.isActive !== false,
      isCessApplicable:
        brandRow.isCessApplicable !== null
          ? brandRow.isCessApplicable
          : Boolean(brandRow.effectiveIsCessApplicable),
    });
  };

  const applyEffectiveDefaults = () => {
    if (!editForm) return;
    setEditForm((prev) => ({
      ...prev,
      minStock: prev.minStock !== '' ? prev.minStock : String(prev.effectiveMinStock ?? 0),
      maxStock: prev.maxStock !== '' ? prev.maxStock : String(prev.effectiveMaxStock ?? 0),
      minOrder: prev.minOrder !== '' ? prev.minOrder : String(prev.effectiveMinOrder ?? 0),
      hsnCode: prev.hsnCode || prev.effectiveHsnCode || rawDetail?.hsnCode || '',
      tax: prev.tax !== '' ? prev.tax : String(prev.effectiveTax ?? rawDetail?.tax ?? 0),
      cgst: prev.cgst !== '' ? prev.cgst : String(prev.effectiveCgst ?? 0),
      sgst: prev.sgst !== '' ? prev.sgst : String(prev.effectiveSgst ?? 0),
      igst: prev.igst !== '' ? prev.igst : String(prev.effectiveIgst ?? 0),
      cess: prev.cess !== '' ? prev.cess : String(prev.effectiveCess ?? rawDetail?.cess ?? 0),
      isCessApplicable: prev.isCessApplicable,
    }));
  };

  const cancelEdit = () => {
    if (savingEdit) return;
    setEditingId(null);
    setEditForm(null);
  };

  const setField = (key, val) => {
    setEditForm((prev) => ({ ...prev, [key]: val }));
  };

  const validateEdit = () => {
    if (!editForm) return false;
    const numericLabels = {
      minStock: 'Min Stock',
      maxStock: 'Max Stock',
      minOrder: 'Min Order',
      tax: 'Tax (%)',
      cgst: 'CGST (%)',
      sgst: 'SGST (%)',
      igst: 'IGST (%)',
      cess: 'Cess (%)',
    };
    for (const [k, label] of Object.entries(numericLabels)) {
      if (editForm[k] !== '' && editForm[k] !== null && Number(editForm[k]) < 0) {
        notify.warning(`${label} cannot be negative.`);
        return false;
      }
    }
    if (
      editForm.minStock !== '' &&
      editForm.maxStock !== '' &&
      Number(editForm.maxStock) < Number(editForm.minStock)
    ) {
      notify.warning('Max Stock cannot be less than Min Stock.');
      return false;
    }
    return true;
  };

  const handleSaveEdit = async () => {
    if (!editForm || !editForm.id) return;
    if (!validateEdit()) return;

    setSavingEdit(true);
    try {
      const payload = buildUpdateMappingPayload(editForm, getUserIdFromToken());
      const res = await updateRawMaterialBrandMapping(editForm.id, payload);
      if (res?.data?.success === false) {
        notify.error(res?.data?.msg || res?.data?.message || 'Failed to update brand details.');
        return;
      }
      notify.success('Brand Stock Inventory & Taxation updated successfully.');
      setEditingId(null);
      setEditForm(null);
      await loadDetails();
      onChanged?.();
    } catch (err) {
      console.error('Failed to update brand mapping:', err);
      notify.error(err, 'Failed to update brand details.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSetDefault = async (brandRow) => {
    if (!rawMaterialId || !brandRow?.brandId || settingDefaultId) return;
    setSettingDefaultId(brandRow.brandId);
    try {
      const res = await setDefaultRawMaterialBrand(rawMaterialId, brandRow.brandId);
      if (res?.data?.success === false) {
        notify.error(res?.data?.msg || res?.data?.message || 'Failed to set default brand.');
        return;
      }
      notify.success(`"${brandRow.brandName}" set as default brand.`);
      await loadDetails();
      onChanged?.();
    } catch (err) {
      console.error('Failed to set default brand:', err);
      notify.error(err, 'Failed to set default brand.');
    } finally {
      setSettingDefaultId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeleting(true);
    try {
      const res = await deleteRawMaterialBrandMapping(deleteTarget.id, getUserIdFromToken());
      if (res?.data?.success === false) {
        notify.error(res?.data?.msg || res?.data?.message || 'Failed to remove brand mapping.');
        return;
      }
      notify.success(`Removed "${deleteTarget.brandName}" mapping.`);
      setDeleteTarget(null);
      if (editingId === deleteTarget.id) {
        setEditingId(null);
        setEditForm(null);
      }
      await loadDetails();
      onChanged?.();
    } catch (err) {
      console.error('Failed to remove brand mapping:', err);
      notify.error(err, 'Failed to remove brand mapping.');
    } finally {
      setDeleting(false);
    }
  };

  const headerUnit =
    rawDetail?.unit?.symbolEnglish || rawDetail?.unit?.nameEnglish || rawMaterial?.unit || '';
  const headerCategory =
    rawDetail?.rawMaterialCat?.nameEnglish || rawMaterial?.categoryName || '';

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => !open && onClose?.()}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-2xl p-0 flex flex-col bg-white overflow-hidden"
        >
          <SheetHeader className="px-6 py-4 border-b border-gray-100 bg-slate-50/70">
            <div className="flex items-center gap-2.5 pr-6">
              <div className="w-9 h-9 rounded-xl bg-[#EFF4FF] text-[#084E92] flex items-center justify-center shrink-0">
                <Tags size={18} />
              </div>
              <div>
                <SheetTitle className="text-base font-bold text-gray-900">
                  Manage Mapped Brands
                </SheetTitle>
                <SheetDescription className="text-xs text-gray-500 mt-0.5">
                  {rawDetail?.nameEnglish || rawMaterial?.name || 'Raw Material'}
                  {headerCategory ? ` • ${headerCategory}` : ''}
                  {headerUnit ? ` • ${headerUnit}` : ''}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <PageErrorAlert error={error} onRetry={loadDetails} className="mb-2" />

            {rawDetail && !loading && (
              <div className="rounded-xl border border-blue-100 bg-[#EFF4FF]/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#00376C]">
                <span className="font-semibold">Raw Material Master Defaults:</span>
                <div className="flex flex-wrap gap-3 text-gray-700">
                  <span>Min Stock: <strong>{rawDetail.minStock ?? 0}</strong></span>
                  <span>Max Stock: <strong>{rawDetail.maxStock ?? 0}</strong></span>
                  <span>Min Order: <strong>{rawDetail.minOrder ?? 0}</strong></span>
                  <span>HSN: <strong>{rawDetail.hsnCode || '—'}</strong></span>
                  <span>Tax: <strong>{rawDetail.tax ?? 0}%</strong></span>
                </div>
              </div>
            )}

            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
                <Loader2 size={22} className="animate-spin text-[#084E92]" />
                <span>Loading mapped brands...</span>
              </div>
            ) : mappedBrands.length === 0 ? (
              <div className="border border-dashed border-gray-200 rounded-2xl py-12 px-4 text-center space-y-2">
                <Tags size={24} className="mx-auto text-gray-300" />
                <p className="text-sm font-medium text-gray-700">No brands mapped yet</p>
                <p className="text-xs text-gray-400">
                  Select brands from the top filter bar and click Allocate to map brands to this raw material.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {mappedBrands.map((brand) => {
                  const isEditing = editingId === brand.id;
                  const effectiveCessFlag =
                    brand.isCessApplicable !== null
                      ? brand.isCessApplicable
                      : brand.effectiveIsCessApplicable;

                  return (
                    <div
                      key={brand.id || brand.brandId}
                      className="border border-[#E2E8F0] rounded-2xl bg-white shadow-2xs overflow-hidden"
                    >
                      {/* Brand Card Header */}
                      <div className="px-4 py-3 bg-slate-50/70 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-gray-900">
                            {brand.brandName}
                          </span>
                          {brand.isDefault && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Star size={10} />
                              Default
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              brand.isActive
                                ? 'bg-blue-50 text-[#084E92]'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {brand.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!isEditing && !brand.isDefault && brand.brandId > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSetDefault(brand)}
                              disabled={Boolean(settingDefaultId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-xs font-medium text-emerald-700 transition cursor-pointer disabled:opacity-50"
                            >
                              {settingDefaultId === brand.brandId ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Star size={12} />
                              )}
                              <span>Set Default</span>
                            </button>
                          )}
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEdit(brand)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-[#EFF4FF] hover:text-[#084E92] text-xs font-medium text-gray-700 transition cursor-pointer"
                            >
                              <Pencil size={12} />
                              <span>Edit Details</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(brand)}
                            disabled={deleting}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/50 hover:bg-rose-100 text-xs font-medium text-rose-700 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={12} />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>

                      {/* Read-only Card View vs Structured Edit Form */}
                      {!isEditing ? (
                        <div className="p-4 space-y-3.5">
                          {/* Stock Inventory Section */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#00376C]">
                              <Layers size={13} />
                              <span>Stock Inventory</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <MetricTile
                                label="Min Stock"
                                overrideValue={brand.minStock}
                                effectiveValue={brand.effectiveMinStock}
                              />
                              <MetricTile
                                label="Max Stock"
                                overrideValue={brand.maxStock}
                                effectiveValue={brand.effectiveMaxStock}
                              />
                              <MetricTile
                                label="Min Order"
                                overrideValue={brand.minOrder}
                                effectiveValue={brand.effectiveMinOrder}
                              />
                            </div>
                          </div>

                          {/* Taxation Section */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#00376C]">
                              <ShieldAlert size={13} />
                              <span>Taxation &amp; Compliance</span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <MetricTile
                                label="HSN / SAC"
                                overrideValue={brand.hsnCode}
                                effectiveValue={brand.effectiveHsnCode}
                              />
                              <MetricTile
                                label="Tax"
                                overrideValue={brand.tax}
                                effectiveValue={brand.effectiveTax}
                                suffix="%"
                              />
                              <MetricTile
                                label="CGST"
                                overrideValue={brand.cgst}
                                effectiveValue={brand.effectiveCgst}
                                suffix="%"
                              />
                              <MetricTile
                                label="SGST"
                                overrideValue={brand.sgst}
                                effectiveValue={brand.effectiveSgst}
                                suffix="%"
                              />
                              <MetricTile
                                label="IGST"
                                overrideValue={brand.igst}
                                effectiveValue={brand.effectiveIgst}
                                suffix="%"
                              />
                              <div className="bg-gray-50 border border-gray-100 rounded-lg p-2">
                                <span className="text-[10px] text-gray-400 uppercase font-semibold block">
                                  Cess Applicable
                                </span>
                                <span className="text-xs font-semibold text-gray-800 mt-0.5 block">
                                  {effectiveCessFlag ? 'Yes' : 'No'}
                                </span>
                              </div>
                              <MetricTile
                                label="Cess"
                                overrideValue={brand.cess}
                                effectiveValue={brand.effectiveCess}
                                suffix="%"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="p-4 space-y-4 bg-blue-50/20">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100">
                            <div className="flex flex-wrap items-center gap-4 text-xs">
                              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-gray-700">
                                <input
                                  type="checkbox"
                                  checked={editForm.isDefault}
                                  onChange={(e) => setField('isDefault', e.target.checked)}
                                  className="accent-[#084E92]"
                                />
                                Default Brand
                              </label>
                              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-gray-700">
                                <input
                                  type="checkbox"
                                  checked={editForm.isActive}
                                  onChange={(e) => setField('isActive', e.target.checked)}
                                  className="accent-[#084E92]"
                                />
                                Active
                              </label>
                            </div>
                            <button
                              type="button"
                              onClick={applyEffectiveDefaults}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#084E92] hover:underline cursor-pointer bg-transparent border-0"
                            >
                              <Copy size={11} />
                              Prefill Effective Defaults
                            </button>
                          </div>

                          {/* Edit Group 1: Stock Inventory */}
                          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 space-y-2.5">
                            <h4 className="text-xs font-semibold text-[#00376C] flex items-center gap-1.5">
                              <Layers size={13} />
                              Stock Inventory
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  Min Stock
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveMinStock ?? 0}`}
                                  value={editForm.minStock}
                                  onChange={(e) => setField('minStock', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  Max Stock
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveMaxStock ?? 0}`}
                                  value={editForm.maxStock}
                                  onChange={(e) => setField('maxStock', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  Min Order
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveMinOrder ?? 0}`}
                                  value={editForm.minOrder}
                                  onChange={(e) => setField('minOrder', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Edit Group 2: Taxation & Compliance */}
                          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 space-y-2.5">
                            <h4 className="text-xs font-semibold text-[#00376C] flex items-center gap-1.5">
                              <ShieldAlert size={13} />
                              Taxation &amp; Compliance
                            </h4>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  HSN / SAC Code
                                </label>
                                <Input
                                  type="text"
                                  placeholder={editForm.effectiveHsnCode || 'e.g. 0808'}
                                  value={editForm.hsnCode}
                                  onChange={(e) => setField('hsnCode', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  Tax (%)
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveTax ?? 0}`}
                                  value={editForm.tax}
                                  onChange={(e) => setField('tax', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  CGST (%)
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveCgst ?? 0}`}
                                  value={editForm.cgst}
                                  onChange={(e) => setField('cgst', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  SGST (%)
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveSgst ?? 0}`}
                                  value={editForm.sgst}
                                  onChange={(e) => setField('sgst', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  IGST (%)
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={`Default: ${editForm.effectiveIgst ?? 0}`}
                                  value={editForm.igst}
                                  onChange={(e) => setField('igst', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div className="flex flex-col justify-end">
                                <label className="h-8 px-2.5 rounded-md border border-gray-200 bg-gray-50/70 inline-flex items-center justify-between gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                                  <span>Cess Applicable</span>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(editForm.isCessApplicable)}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setField('isCessApplicable', checked);
                                      if (!checked) setField('cess', '0');
                                    }}
                                    className="accent-[#084E92]"
                                  />
                                </label>
                              </div>
                              {editForm.isCessApplicable && (
                                <div>
                                  <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                    Cess (%)
                                  </label>
                                  <Input
                                    type="number"
                                    min="0"
                                    step="any"
                                    onWheel={blurOnWheel}
                                    placeholder={`Default: ${editForm.effectiveCess ?? 0}`}
                                    value={editForm.cess}
                                    onChange={(e) => setField('cess', e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={cancelEdit}
                              disabled={savingEdit}
                            >
                              <X size={13} className="mr-1" />
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={handleSaveEdit}
                              disabled={savingEdit}
                              className="bg-[#084E92] hover:bg-[#073e77] text-white cursor-pointer"
                            >
                              {savingEdit ? (
                                <Loader2 size={13} className="animate-spin mr-1" />
                              ) : (
                                <Save size={13} className="mr-1" />
                              )}
                              {savingEdit ? 'Saving...' : 'Save Changes'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Remove Brand Mapping"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.brandName} from ${rawDetail?.nameEnglish || rawMaterial?.name || 'raw material'}`
            : ''
        }
        saving={deleting}
      />
    </>
  );
};

export default ManageBrandsDrawer;
