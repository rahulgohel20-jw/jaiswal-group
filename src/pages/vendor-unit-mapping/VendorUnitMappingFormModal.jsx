import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { getEmailFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import { assignVendorOutletMapping } from '@/services/apiServices';
import { MultiSelectDropdown, SingleSelectDropdown } from './VendorMappingSelects';

const FieldError = ({ message }) =>
  message ? <p className="text-[11px] text-red-500 mt-1">{message}</p> : null;

/**
 * Add / Edit modal for Vendor & Unit Mapping.
 *
 * - mode "add": pick a vendor and one or more units.
 * - mode "edit": the row's vendor is locked; its already-assigned units are
 *   shown read-only and only additional units can be selected.
 *
 * POST /vendor-outlet-mapping/assign only adds mappings, so removing units is
 * still done from the listing chips / "Assigned Units" modal.
 * Units already mapped to the chosen vendor are excluded from the picker in
 * both modes.
 */
const VendorUnitMappingFormModal = ({
  open,
  mode = 'add',
  target,
  onClose,
  onSaved,
  vendors,
  vendorsLoading,
  units,
  unitsLoading,
  mappings,
}) => {
  const isEdit = mode === 'edit' && !!target?.vendor;

  const [selectedVendor, setSelectedVendor] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState([]);
  const [touched, setTouched] = useState({ vendor: false, units: false });
  const [saving, setSaving] = useState(false);

  // Reset the form every time the modal is (re)opened
  useEffect(() => {
    if (!open) return;
    setSelectedVendor(isEdit ? target.vendor : null);
    setSelectedUnits([]);
    setTouched({ vendor: false, units: false });
    setSaving(false);
  }, [open, isEdit, target]);

  const existingUnits = useMemo(() => {
    if (!selectedVendor) return [];
    const row = (mappings || []).find(
      (m) => String(m.vendor?.id ?? m.id) === String(selectedVendor.id)
    );
    return row?.units || [];
  }, [mappings, selectedVendor]);

  const availableUnits = useMemo(() => {
    const assigned = new Set(existingUnits.map((u) => String(u.id)));
    return (units || []).filter((u) => !assigned.has(String(u.id)));
  }, [units, existingUnits]);

  // Drop any picked units that are already mapped to a newly chosen vendor
  useEffect(() => {
    const allowed = new Set(availableUnits.map((u) => String(u.id)));
    setSelectedUnits((prev) => {
      const next = prev.filter((u) => allowed.has(String(u.id)));
      return next.length === prev.length ? prev : next;
    });
  }, [availableUnits]);

  const errors = {
    vendor: !selectedVendor ? 'Vendor is required.' : '',
    units: selectedUnits.length === 0 ? 'Select at least one unit.' : '',
  };
  const isValid = !errors.vendor && !errors.units;

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const handleSave = async () => {
    setTouched({ vendor: true, units: true });
    if (!isValid || saving) return;

    setSaving(true);
    try {
      const res = await assignVendorOutletMapping({
        outletIds: selectedUnits.map((u) => u.id),
        username: getEmailFromToken(),
        vendorId: selectedVendor.id,
      });
      const body = res?.data || {};
      if (body.success === false) {
        notify.error(body.msg || body.message || 'Failed to save mapping.');
        return;
      }

      notify.success(
        body.msg ||
          body.message ||
          (isEdit ? 'Units added to vendor successfully.' : 'Vendor mapping saved successfully.')
      );
      onSaved?.();
    } catch (err) {
      console.error(err);
      notify.error(err, 'Failed to save mapping.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="max-w-lg rounded-2xl p-6 bg-white">
        <DialogTitle className="text-base font-bold text-gray-900">
          {isEdit ? 'Edit Vendor Mapping' : 'Add Vendor Mapping'}
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-600 mt-1">
          {isEdit
            ? 'Assign more units to this vendor. Remove units from the listing.'
            : 'Map a vendor to one or more units for procurement.'}
        </DialogDescription>

        <div className="mt-4 space-y-4">
          {isEdit ? (
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Vendor Name
              </label>
              <div className="h-10 w-full border border-gray-200 rounded-xl px-3.5 flex items-center bg-gray-50 text-sm text-gray-700 truncate">
                {target.vendor?.name || '—'}
              </div>
            </div>
          ) : (
            <div>
              <SingleSelectDropdown
                label="Vendor Name"
                placeholder="Select a vendor"
                options={vendors}
                selected={selectedVendor}
                onChange={(v) => {
                  setSelectedVendor(v);
                  setTouched((t) => ({ ...t, vendor: true }));
                }}
                loading={vendorsLoading}
                disabled={saving}
                hasError={touched.vendor && !!errors.vendor}
                required
              />
              <FieldError message={touched.vendor ? errors.vendor : ''} />
            </div>
          )}

          {selectedVendor && existingUnits.length > 0 && (
            <div>
              <span className="text-xs font-semibold text-gray-700 block mb-1.5">
                Already Assigned ({existingUnits.length})
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                {existingUnits.map((u) => (
                  <span
                    key={u.id}
                    className="bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap"
                  >
                    {u.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <MultiSelectDropdown
              label={isEdit ? 'Add Units' : 'Unit selection'}
              placeholder="Select units"
              options={availableUnits}
              selected={selectedUnits}
              onChange={(next) => {
                setSelectedUnits(next);
                setTouched((t) => ({ ...t, units: true }));
              }}
              loading={unitsLoading}
              disabled={saving}
              hasError={touched.units && !!errors.units}
              emptyText={
                selectedVendor && existingUnits.length > 0
                  ? 'All units are already assigned to this vendor.'
                  : 'No units found.'
              }
              required
            />
            <FieldError message={touched.units ? errors.units : ''} />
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

export default VendorUnitMappingFormModal;
