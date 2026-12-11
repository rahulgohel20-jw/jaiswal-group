import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import BrandMultiSelect from './BrandMultiSelect';

const MAX_PREVIEW_MATERIALS = 8;

/**
 * Modal form to assign one or more category brands (with an optional default brand)
 * to the raw materials currently selected in the listing table.
 *
 * `onSubmit({ brands, defaultBrandId })` performs the save; the parent closes the
 * modal (via `onOpenChange(false)`) on success and leaves it open on failure.
 */
const AssignBrandsModal = ({
  open,
  onOpenChange,
  categoryName = '',
  selectedMaterials = [],
  brands = [],
  loadingBrands = false,
  brandsError = null,
  saving = false,
  onSubmit,
}) => {
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [defaultBrandId, setDefaultBrandId] = useState('');
  const [touched, setTouched] = useState(false);

  // Fresh form each time the modal opens.
  useEffect(() => {
    if (open) {
      setSelectedBrands([]);
      setDefaultBrandId('');
      setTouched(false);
    }
  }, [open]);

  // Default brand must always be one of the selected brands.
  useEffect(() => {
    if (
      defaultBrandId &&
      !selectedBrands.some((b) => String(b.id) === String(defaultBrandId))
    ) {
      setDefaultBrandId('');
    }
  }, [selectedBrands, defaultBrandId]);

  const brandError =
    touched && selectedBrands.length === 0 ? 'Select at least one brand.' : '';
  const isValid = selectedBrands.length > 0 && selectedMaterials.length > 0;

  const handleClose = () => {
    if (saving) return;
    setSelectedBrands([]);
    setDefaultBrandId('');
    setTouched(false);
    onOpenChange(false);
  };

  const handleSubmit = async () => {
    setTouched(true);
    if (!isValid || saving) return;
    await onSubmit({ brands: selectedBrands, defaultBrandId: defaultBrandId || null });
  };

  const previewMaterials = selectedMaterials.slice(0, MAX_PREVIEW_MATERIALS);
  const remainingCount = selectedMaterials.length - previewMaterials.length;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <DialogContent className="max-w-lg rounded-2xl p-6 bg-white">
        <div>
          <DialogTitle className="text-base font-bold text-gray-900">
            Assign Brands
          </DialogTitle>
          <DialogDescription className="text-sm text-gray-600 mt-1">
            Assign brands to <strong>{selectedMaterials.length}</strong> selected raw
            material{selectedMaterials.length === 1 ? '' : 's'}
            {categoryName ? (
              <>
                {' '}in <strong>{categoryName}</strong>
              </>
            ) : null}
            .
          </DialogDescription>

          <div className="mt-4 space-y-4">
            {/* Selected raw materials */}
            <div>
              <span className="text-xs font-semibold text-[#1B1B1F] block mb-1">
                Selected Raw Materials
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-xl border border-gray-100 bg-gray-50">
                {previewMaterials.map((rm) => (
                  <span
                    key={rm.id}
                    className="px-2 py-0.5 rounded-md bg-white border border-gray-200 text-xs font-medium text-gray-700 capitalize"
                    title={rm.code ? `${rm.name} (${rm.code})` : rm.name}
                  >
                    {rm.name}
                  </span>
                ))}
                {remainingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#EFF4FF] text-[#084E92] text-xs font-semibold">
                    +{remainingCount} more
                  </span>
                )}
              </div>
            </div>

            {/* Brands */}
            <div>
              <BrandMultiSelect
                label="Brands"
                required
                options={brands}
                selected={selectedBrands}
                onChange={(next) => {
                  setSelectedBrands(next);
                  setTouched(true);
                }}
                loading={loadingBrands}
                disabled={saving}
                disabledPlaceholder="Saving..."
              />
              {brandsError ? (
                <p className="mt-1 text-[11px] text-rose-600 flex items-center gap-1">
                  <AlertCircle size={12} /> {brandsError}
                </p>
              ) : brandError ? (
                <p className="mt-1 text-[11px] text-rose-600">{brandError}</p>
              ) : !loadingBrands && brands.length === 0 ? (
                <p className="mt-1 text-[11px] text-amber-600">
                  No brands are mapped to this category yet.
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-gray-500">
                  Only brands mapped to this category are listed.
                </p>
              )}
            </div>

            {/* Default brand */}
            <div>
              <label
                htmlFor="default-brand-select"
                className="text-xs font-semibold text-[#1B1B1F] block mb-1"
              >
                Default Brand <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <select
                id="default-brand-select"
                value={defaultBrandId}
                onChange={(e) => setDefaultBrandId(e.target.value)}
                disabled={saving || selectedBrands.length === 0}
                className="w-full h-10 border border-[#C3C6D1] rounded-xl px-3 text-xs sm:text-sm text-gray-800 bg-white outline-none focus:border-[#084E92] disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
              >
                <option value="">
                  {selectedBrands.length === 0 ? 'Select brands first' : 'No default'}
                </option>
                {selectedBrands.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-gray-500">
                Must be one of the selected brands.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={!isValid || saving}
              className="bg-[#084E92] hover:bg-[#073e77] text-white cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="animate-spin mr-1.5" />
                  Assigning...
                </>
              ) : (
                'Assign'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AssignBrandsModal;
