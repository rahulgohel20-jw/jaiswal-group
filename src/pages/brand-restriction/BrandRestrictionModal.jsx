import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldBan } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import SearchableSelect from '@/utils/SearchableSelect';
import { getUserIdFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';
import { createBrandMapping } from '@/services/apiServices';
import { BrandRestrictionMultiSelect } from './BrandRestrictionForm';
import { updateBrandRestriction } from './brandRestrictionService';
import { ALL_SUB_OUTLETS_VALUE, buildBrandRestrictionPayload } from './brandRestrictionModel';

const toScopeSubId = (subOutletId) =>
  subOutletId && subOutletId !== ALL_SUB_OUTLETS_VALUE ? Number(subOutletId) : null;

/**
 * Add / Edit a brand restriction for a Unit (and optional Sub Unit).
 *
 * - add:  POST /brand-mapping/create  { outletId, subOutletId, brandId: Long[], createdBy }
 * - edit: PUT  /brand-mapping/update  same body; the scope (unit + sub unit) is fixed and the
 *         selected brands replace the brands restricted for that scope.
 * subOutletId null = the restriction applies to all sub units of the unit.
 *
 * `onSaved({ outletId, subOutletId })` is called after a successful save; the parent closes the modal.
 */
const BrandRestrictionModal = ({
  isOpen,
  mode = 'add',
  initialOutletId = '',
  initialSubOutletId = ALL_SUB_OUTLETS_VALUE,
  initialBrandIds = [],
  outlets = [],
  loadingOutlets = false,
  brands = [],
  loadingBrands = false,
  getSubOutlets,
  fetchScopeRestrictions,
  onClose,
  onSaved,
}) => {
  const isEdit = mode === 'edit';

  const [outletId, setOutletId] = useState('');
  const [subOutletId, setSubOutletId] = useState(ALL_SUB_OUTLETS_VALUE);
  const [brandIds, setBrandIds] = useState([]);
  const [subOutlets, setSubOutlets] = useState([]);
  const [loadingSubOutlets, setLoadingSubOutlets] = useState(false);
  const [scopeRows, setScopeRows] = useState([]);
  const [loadingScope, setLoadingScope] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);

  // Fresh form each time the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setOutletId(initialOutletId ? String(initialOutletId) : '');
    setSubOutletId(initialSubOutletId || ALL_SUB_OUTLETS_VALUE);
    setBrandIds((initialBrandIds || []).map(Number).filter((id) => id > 0));
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Sub units of the chosen unit.
  useEffect(() => {
    if (!isOpen || !outletId || !getSubOutlets) {
      setSubOutlets([]);
      return undefined;
    }
    let active = true;
    setLoadingSubOutlets(true);
    Promise.resolve(getSubOutlets(outletId))
      .then((list) => active && setSubOutlets(Array.isArray(list) ? list : []))
      .catch(() => active && setSubOutlets([]))
      .finally(() => active && setLoadingSubOutlets(false));
    return () => {
      active = false;
    };
  }, [isOpen, outletId, getSubOutlets]);

  // Restrictions that already apply to the chosen scope (used to disable those brands).
  useEffect(() => {
    if (!isOpen || !outletId || !fetchScopeRestrictions) {
      setScopeRows([]);
      return undefined;
    }
    let active = true;
    setLoadingScope(true);
    fetchScopeRestrictions(outletId, subOutletId)
      .then((rows) => active && setScopeRows(Array.isArray(rows) ? rows : []))
      .catch(() => active && setScopeRows([]))
      .finally(() => active && setLoadingScope(false));
    return () => {
      active = false;
    };
  }, [isOpen, outletId, subOutletId, fetchScopeRestrictions]);

  // Brands already restricted for this scope (outlet-wide, or this exact sub unit).
  // In edit mode the scope's own brands stay selectable, since they are what is being edited.
  const restrictedBrandIds = useMemo(() => {
    const scopeSub = toScopeSubId(subOutletId);
    return new Set(
      scopeRows
        .filter((r) => r.subOutletId === null || r.subOutletId === scopeSub)
        .filter((r) => !(isEdit && r.subOutletId === scopeSub))
        .map((r) => Number(r.brandId))
        .filter((id) => id > 0)
    );
  }, [scopeRows, subOutletId, isEdit]);

  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: String(o.id), label: o.name })),
    [outlets]
  );

  const subOutletOptions = useMemo(
    () => [
      { value: ALL_SUB_OUTLETS_VALUE, label: 'All Sub Units' },
      ...subOutlets.map((s) => ({ value: String(s.id), label: s.name })),
    ],
    [subOutlets]
  );

  const outletError = touched && !outletId ? 'Unit is required' : '';
  const brandError = touched && brandIds.length === 0 ? 'Select at least one brand' : '';

  const handleOutletChange = (e) => {
    setOutletId(String(e?.target?.value ?? ''));
    setSubOutletId(ALL_SUB_OUTLETS_VALUE);
    setBrandIds([]);
  };

  const handleSubOutletChange = (e) => {
    setSubOutletId(String(e?.target?.value || ALL_SUB_OUTLETS_VALUE));
    if (!isEdit) setBrandIds([]);
  };

  const handleSave = async () => {
    setTouched(true);
    if (saving || !outletId || brandIds.length === 0) return;

    const payload = buildBrandRestrictionPayload({
      outletId,
      subOutletId,
      brandIds,
      createdBy: getUserIdFromToken(),
    });

    setSaving(true);
    try {
      const res = isEdit
        ? await updateBrandRestriction(payload)
        : await createBrandMapping(payload);
      const body = res?.data || {};
      const msg = body.msg || body.message || '';

      if (body.success === false) {
        if (!isEdit && /already\s*(exists|restricted|mapped)/i.test(msg)) {
          notify.info(msg);
          onSaved?.({ outletId, subOutletId });
          return;
        }
        notify.error(msg || 'Failed to save brand restriction.');
        return;
      }

      notify.success(
        msg || (isEdit ? 'Brand restriction updated successfully.' : 'Brand restriction saved successfully.')
      );
      onSaved?.({ outletId, subOutletId });
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to save brand restriction.');
      if (!isEdit && /already\s*(exists|restricted|mapped)|duplicate/i.test(msg)) {
        notify.info(msg);
        onSaved?.({ outletId, subOutletId });
      } else {
        console.error('Save restriction failed:', err);
        notify.error(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(isOpen)}
      onOpenChange={(open) => {
        if (!open && !saving) onClose?.();
      }}
    >
      <DialogContent className="max-w-lg rounded-2xl p-6 bg-white">
        <DialogTitle className="text-base font-bold text-gray-900">
          {isEdit ? 'Edit Brand Restriction' : 'Add Brand Restriction'}
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-600 mt-1">
          Restricted brands are hidden from brand selection for the chosen unit. Leave Sub Unit as
          &quot;All Sub Units&quot; to apply the restriction to every sub unit.
        </DialogDescription>

        <div className="mt-4 space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-[#1B1B1F] mb-1 block">
              Unit <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              name="restrictionOutletId"
              value={outletId}
              onChange={handleOutletChange}
              options={outletOptions}
              placeholder={loadingOutlets ? 'Loading units...' : 'Select Unit'}
              loading={loadingOutlets}
              disabled={isEdit || saving}
              hasError={Boolean(outletError)}
            />
            {outletError && <p className="text-red-500 text-xs mt-1">{outletError}</p>}
          </div>

          <div>
            <label className="text-xs font-semibold text-[#1B1B1F] mb-1 block">Sub Unit</label>
            <SearchableSelect
              name="restrictionSubOutletId"
              value={subOutletId}
              onChange={handleSubOutletChange}
              options={subOutletOptions}
              placeholder={loadingSubOutlets ? 'Loading sub units...' : 'All Sub Units'}
              loading={loadingSubOutlets}
              disabled={isEdit || saving || !outletId}
              isClearable={false}
            />
          </div>

          <div>
            <BrandRestrictionMultiSelect
              options={brands}
              selectedIds={brandIds}
              restrictedBrandIds={restrictedBrandIds}
              onChange={setBrandIds}
              loading={loadingBrands || loadingScope}
              disabled={saving || !outletId}
            />
            {brandError && <p className="text-red-500 text-xs mt-1">{brandError}</p>}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <Button type="button" variant="outline" onClick={() => onClose?.()} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-[#084E92] hover:bg-[#073e77] text-white cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin mr-1.5" />
                Saving...
              </>
            ) : (
              <>
                <ShieldBan size={14} className="mr-1.5" />
                {isEdit ? 'Update Restriction' : 'Save Restriction'}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BrandRestrictionModal;
