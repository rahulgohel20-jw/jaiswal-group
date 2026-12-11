import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import SearchableSelect from '@/utils/SearchableSelect';
import { getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  createBrandMapping,
  getAllSubOutletsByOrganization,
} from '@/services/apiServices';
import BrandMultiSelect from './BrandMultiSelect';

const extractArray = (res) => {
  if (!res) return [];
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res)) return res;
  return [];
};

const FieldError = ({ message }) =>
  message ? <p className="text-[11px] text-red-500 mt-1">{message}</p> : null;

const LockedField = ({ label, value }) => (
  <div>
    <label className="text-xs font-semibold text-gray-700 block mb-1.5">{label}</label>
    <div className="h-10 w-full border border-gray-200 rounded-lg px-3.5 flex items-center bg-gray-50 text-sm text-gray-700 truncate">
      {value || '—'}
    </div>
  </div>
);

/**
 * Add / Edit modal for Brand & Unit Mapping.
 *
 * - mode "add": pick Unit (+ optional Sub Unit) and brands.
 * - mode "edit": Unit / Sub Unit of the row are locked; already-assigned
 *   brands are shown read-only and only additional brands can be selected.
 *   The backend only exposes a create endpoint (POST /brand-mapping/create),
 *   so removal stays in the "Assigned Brands" view / row chips.
 */
const BrandUnitMappingFormModal = ({
  open,
  mode = 'add',
  target,
  onClose,
  onSaved,
  brands,
  brandsLoading,
  outletOptions,
  outletLocked,
  defaultOutletId,
  orgScopeLoading,
}) => {
  const isEdit = mode === 'edit' && !!target;

  const [outletId, setOutletId] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [subOutlets, setSubOutlets] = useState([]);
  const [subOutletsLoading, setSubOutletsLoading] = useState(false);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [touched, setTouched] = useState({ outlet: false, brands: false });
  const [saving, setSaving] = useState(false);

  // Reset the form every time the modal is (re)opened
  useEffect(() => {
    if (!open) return;
    setSelectedBrands([]);
    setTouched({ outlet: false, brands: false });
    setSaving(false);
    if (isEdit) {
      setOutletId(target.outletId != null ? String(target.outletId) : '');
      setSubOutletId(target.subOutletId != null ? String(target.subOutletId) : '');
    } else {
      // Pre-fill with the unit currently filtered on (or the user's own unit when locked)
      setOutletId(defaultOutletId ? String(defaultOutletId) : '');
      setSubOutletId('');
    }
  }, [open, isEdit, target, outletLocked, defaultOutletId]);

  // Load sub units for the chosen unit (add mode only; edit mode is locked)
  useEffect(() => {
    if (!open || isEdit || !outletId || outletId === '0') {
      setSubOutlets([]);
      return;
    }

    let isMounted = true;
    setSubOutletsLoading(true);
    getAllSubOutletsByOrganization(outletId)
      .then((res) => {
        if (isMounted) setSubOutlets(extractArray(res));
      })
      .catch((err) => {
        console.error('Failed to load sub outlets:', err);
        if (isMounted) setSubOutlets([]);
      })
      .finally(() => {
        if (isMounted) setSubOutletsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, isEdit, outletId]);

  const existingBrandIds = useMemo(
    () => new Set((isEdit ? target.brands || [] : []).map((b) => String(b.id))),
    [isEdit, target]
  );

  const availableBrands = useMemo(
    () => (brands || []).filter((b) => !existingBrandIds.has(String(b.id))),
    [brands, existingBrandIds]
  );

  const subOutletOptions = useMemo(
    () =>
      subOutlets.map((so) => ({
        value: String(so.id),
        label: so.subOutletName || so.name || `Sub Outlet #${so.id}`,
      })),
    [subOutlets]
  );

  const errors = {
    outlet: !outletId ? 'Unit is required.' : '',
    brands: selectedBrands.length === 0 ? 'Select at least one brand.' : '',
  };
  const isValid = !errors.outlet && !errors.brands;

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const handleSave = async () => {
    setTouched({ outlet: true, brands: true });
    if (!isValid || saving) return;

    setSaving(true);
    try {
      const payload = {
        brandId: selectedBrands.map((brand) => Number(brand.id)).filter(Boolean),
        createdBy: getUserIdFromToken() || 0,
        outletId: Number(outletId),
        subOutletId: Number(subOutletId) || '',
      };

      const res = await createBrandMapping(payload);
      const body = res?.data || {};
      if (body.success === false) {
        notify.error(body.msg || body.message || 'Failed to save brand mapping.');
        return;
      }

      notify.success(
        body.msg ||
          body.message ||
          (isEdit ? 'Brands added to mapping successfully.' : 'Brand mapping saved successfully.')
      );
      onSaved?.();
    } catch (err) {
      console.error('Failed to create brand mapping:', err);
      notify.error(err, 'Failed to save brand mapping.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="max-w-lg rounded-2xl p-6 bg-white">
        <DialogTitle className="text-base font-bold text-gray-900">
          {isEdit ? 'Edit Brand Mapping' : 'Add Brand Mapping'}
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-600 mt-1">
          {isEdit
            ? 'Add more raw material brands to this unit. Remove brands from the listing.'
            : 'Map raw material brands to a unit and optional sub unit.'}
        </DialogDescription>

        <div className="mt-4 space-y-4">
          {isEdit ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <LockedField label="Unit" value={target.outletName} />
              <LockedField
                label="Sub Unit"
                value={target.subOutletId ? target.subOutletName : '—'}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Unit <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  name="outletId"
                  value={outletId}
                  disabled={outletLocked || orgScopeLoading || saving}
                  hasError={touched.outlet && !!errors.outlet}
                  onChange={(e) => {
                    setOutletId(e.target.value);
                    setSubOutletId('');
                    setTouched((t) => ({ ...t, outlet: true }));
                  }}
                  options={outletOptions}
                  placeholder="Select Unit"
                  isClearable={!outletLocked}
                />
                <FieldError message={touched.outlet ? errors.outlet : ''} />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Sub Unit
                </label>
                <SearchableSelect
                  name="subOutletId"
                  value={subOutletId}
                  disabled={!outletId || saving}
                  loading={subOutletsLoading}
                  onChange={(e) => setSubOutletId(e.target.value)}
                  options={subOutletOptions}
                  placeholder={
                    !outletId
                      ? 'Select a unit first'
                      : subOutletsLoading
                        ? 'Loading sub units...'
                        : subOutletOptions.length === 0
                          ? 'No sub units'
                          : 'Select Sub Unit'
                  }
                  isClearable
                />
              </div>
            </div>
          )}

          {isEdit && (
            <div>
              <span className="text-xs font-semibold text-gray-700 block mb-1.5">
                Already Assigned ({target.brands?.length || 0})
              </span>
              {target.brands?.length ? (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                  {target.brands.map((b) => (
                    <span
                      key={b.mappingId || b.id}
                      className="bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap"
                    >
                      {b.name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400">No brands assigned yet.</p>
              )}
            </div>
          )}

          <div>
            <BrandMultiSelect
              label={isEdit ? 'Add Raw Material Brands' : 'Raw Material Brands'}
              placeholder="Select brands..."
              options={availableBrands}
              selected={selectedBrands}
              onChange={(next) => {
                setSelectedBrands(next);
                setTouched((t) => ({ ...t, brands: true }));
              }}
              loading={brandsLoading}
              disabled={saving}
              hasError={touched.brands && !!errors.brands}
              emptyText={isEdit ? 'All brands are already assigned.' : 'No brands found.'}
              required
            />
            <FieldError message={touched.brands ? errors.brands : ''} />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <Button type="button" variant="outline" onClick={handleClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={!isValid || saving}
            className="bg-[#084E92] hover:bg-[#073e77] text-white cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin mr-1.5" />
                Saving...
              </>
            ) : isEdit ? (
              'Save Changes'
            ) : (
              'Save Mapping'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BrandUnitMappingFormModal;
