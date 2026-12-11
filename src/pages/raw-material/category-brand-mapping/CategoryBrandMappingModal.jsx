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
import { getApiErrorMessage, notify } from '@/utils/toast';
import { assignBrandsToCategories } from '@/services/apiServices';
import BrandMultiSelectDropdown from './BrandMultiSelectDropdown';

/**
 * Add / Edit modal for Category -> Brand mappings.
 *
 * The backend only exposes POST /rawmaterialcategorybrand/assign, which ADDS
 * brands to categories. So:
 *  - Add:  pick a category + one or more brands, sent as-is (unchanged payload).
 *  - Edit: category is locked and the already-mapped brands are shown
 *          pre-selected but locked; the user can add more brands. Only the
 *          newly added brand ids are sent to the same assign API.
 *          Removing a brand stays on the listing (brand chip "x" / row delete),
 *          which uses the existing delete flow with confirmation.
 *
 * Props:
 *  - open, onClose
 *  - mapping: null for Add, or a grouped row { category: {id,name}, brands: [{id,name,mappingId}] } for Edit
 *  - categories / brands: [{ id, name }]
 *  - categoriesLoading / brandsLoading
 *  - existingMappings: grouped rows (used to hint when a category already has mappings in Add mode)
 *  - onSaved: called after a successful save (parent refreshes the listing)
 */
const CategoryBrandMappingModal = ({
  open,
  onClose,
  mapping = null,
  categories = [],
  brands = [],
  categoriesLoading = false,
  brandsLoading = false,
  existingMappings = [],
  onSaved,
}) => {
  const isEdit = Boolean(mapping);

  const [categoryId, setCategoryId] = useState('');
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [touched, setTouched] = useState({ category: false, brands: false });
  const [saving, setSaving] = useState(false);

  // Reset the form every time the modal opens (fresh Add, or pre-filled Edit).
  useEffect(() => {
    if (!open) return;
    if (mapping) {
      setCategoryId(String(mapping.category?.id ?? ''));
      setSelectedBrands(
        (mapping.brands || []).map((b) => ({ id: b.id, name: b.name })),
      );
    } else {
      setCategoryId('');
      setSelectedBrands([]);
    }
    setTouched({ category: false, brands: false });
    setSaving(false);
  }, [open, mapping]);

  const lockedBrandIds = useMemo(
    () => (isEdit ? (mapping.brands || []).map((b) => b.id) : []),
    [isEdit, mapping],
  );

  const newBrands = useMemo(() => {
    const locked = new Set(lockedBrandIds.map(String));
    return selectedBrands.filter((b) => !locked.has(String(b.id)));
  }, [selectedBrands, lockedBrandIds]);

  const categoryOptions = useMemo(() => {
    const opts = categories.map((c) => ({ value: String(c.id), label: c.name }));
    // Make sure the locked category is always resolvable in Edit mode.
    if (
      isEdit &&
      mapping?.category?.id != null &&
      !opts.some((o) => o.value === String(mapping.category.id))
    ) {
      opts.unshift({
        value: String(mapping.category.id),
        label: mapping.category.name,
      });
    }
    return opts;
  }, [categories, isEdit, mapping]);

  const selectedCategoryName = useMemo(
    () => categoryOptions.find((o) => o.value === categoryId)?.label || '',
    [categoryOptions, categoryId],
  );

  // Add mode: tell the user if the picked category already has brands mapped.
  const existingForCategory = useMemo(() => {
    if (isEdit || !categoryId) return null;
    return (
      existingMappings.find((m) => String(m.category?.id) === categoryId) ||
      null
    );
  }, [isEdit, categoryId, existingMappings]);

  const categoryError = !categoryId ? 'Please select a category.' : '';
  const brandsError = isEdit
    ? newBrands.length === 0
      ? 'Select at least one new brand to add.'
      : ''
    : selectedBrands.length === 0
      ? 'Please select at least one brand.'
      : '';

  const isValid = !categoryError && !brandsError;
  const showCategoryError = touched.category && Boolean(categoryError);
  const showBrandsError = touched.brands && Boolean(brandsError);

  const handleOpenChange = (next) => {
    if (!next && !saving) onClose?.();
  };

  const handleSave = async () => {
    setTouched({ category: true, brands: true });
    if (!isValid || saving) return;

    const brandsToSend = isEdit ? newBrands : selectedBrands;
    // Send the category id exactly as the API gave it (same as before).
    const resolvedCategoryId = isEdit
      ? mapping.category.id
      : (categories.find((c) => String(c.id) === categoryId)?.id ?? categoryId);

    setSaving(true);
    try {
      const res = await assignBrandsToCategories({
        categoryIds: [resolvedCategoryId],
        brandIds: brandsToSend.map((b) => b.id),
        userId: getUserIdFromToken(),
      });
      const body = res?.data || {};
      if (body.success === false) {
        notify.error(
          body.msg || body.message || 'Failed to save category brand mapping.',
        );
        return;
      }
      notify.success(
        `${brandsToSend.length} brand(s) mapped to "${selectedCategoryName}".`,
      );
      await onSaved?.();
    } catch (err) {
      console.error(err);
      notify.error(
        getApiErrorMessage(err, 'Failed to save category brand mapping.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md rounded-2xl p-6 bg-white">
        <DialogTitle className="text-base font-bold text-gray-900">
          {isEdit ? 'Edit Category Brand Mapping' : 'Add Category Brand Mapping'}
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-600 mt-1">
          {isEdit
            ? 'Add more brands to this category. Already-mapped brands are locked; remove them from the listing.'
            : 'Select a raw material category and the brands to map to it.'}
        </DialogDescription>

        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          noValidate
        >
          {/* Category */}
          <div>
            <label className="text-xs font-semibold text-[#1B1B1F] mb-1 block">
              Category <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              name="categoryId"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(String(e?.target?.value ?? ''));
                setTouched((t) => ({ ...t, category: true }));
              }}
              options={categoryOptions}
              placeholder={
                categoriesLoading ? 'Loading categories...' : 'Select Category...'
              }
              loading={categoriesLoading}
              disabled={isEdit || saving}
              isClearable={!isEdit}
              hasError={showCategoryError}
            />
            {showCategoryError && (
              <p className="text-xs text-red-500 mt-1">{categoryError}</p>
            )}
            {existingForCategory && (
              <p className="text-xs text-gray-500 mt-1">
                This category already has {existingForCategory.brands.length}{' '}
                brand(s) mapped. Selected brands will be added to it.
              </p>
            )}
          </div>

          {/* Brands */}
          <div>
            <label
              htmlFor="category-brand-mapping-brands"
              className="text-xs font-semibold text-[#1B1B1F] mb-1 block"
            >
              Brands <span className="text-rose-500">*</span>
            </label>
            <BrandMultiSelectDropdown
              id="category-brand-mapping-brands"
              placeholder={brandsLoading ? 'Loading brands...' : 'Select Brands...'}
              options={brands}
              selected={selectedBrands}
              onChange={(next) => {
                setSelectedBrands(next);
                setTouched((t) => ({ ...t, brands: true }));
              }}
              loading={brandsLoading}
              lockedIds={lockedBrandIds}
              hasError={showBrandsError}
              disabled={saving}
              onTouched={() => setTouched((t) => ({ ...t, brands: true }))}
            />
            {showBrandsError ? (
              <p className="text-xs text-red-500 mt-1">{brandsError}</p>
            ) : (
              isEdit &&
              newBrands.length > 0 && (
                <p className="text-xs text-gray-500 mt-1">
                  {newBrands.length} new brand(s) will be added.
                </p>
              )
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onClose?.()}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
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
                'Save'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CategoryBrandMappingModal;
