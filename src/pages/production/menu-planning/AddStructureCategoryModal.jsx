import React, { useEffect, useMemo, useState } from 'react';
import { FolderPlus, Info, Loader2, X } from 'lucide-react';
import SearchableSelect from '@/utils/SearchableSelect';
import { fetchMenuCategoryList } from '@/utils/finishedFoodCatalog';
import { notify } from '@/utils/toast';

const AddStructureCategoryModal = ({
  isOpen,
  onClose,
  onConfirm,
  shiftLabel = '',
  structureName = '',
  existingSlots = [],
  shiftOptions = [],
  defaultShiftValue = '',
}) => {
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const hasMultipleShifts = Array.isArray(shiftOptions) && shiftOptions.length > 1;

  const currentShiftOpt = useMemo(() => {
    if (!Array.isArray(shiftOptions) || shiftOptions.length === 0) return null;
    if (defaultShiftValue && defaultShiftValue !== 'ALL') {
      const matched = shiftOptions.find(
        (o) => String(o.value) === String(defaultShiftValue)
      );
      if (matched) return matched;
    }
    return shiftOptions[0];
  }, [shiftOptions, defaultShiftValue]);

  const slotsForSelectedShift = useMemo(() => {
    if (!Array.isArray(existingSlots)) return [];
    if (!currentShiftOpt || !hasMultipleShifts) return existingSlots;
    return existingSlots.filter((s) => {
      if (s.shiftValue && currentShiftOpt.value) {
        return String(s.shiftValue) === String(currentShiftOpt.value);
      }
      if (s.mealTypeId && currentShiftOpt.mealTypeId) {
        return Number(s.mealTypeId) === Number(currentShiftOpt.mealTypeId);
      }
      return true;
    });
  }, [existingSlots, currentShiftOpt, hasMultipleShifts]);

  const nextSequence = useMemo(() => {
    const maxSeq = slotsForSelectedShift.reduce((max, s, idx) => {
      const seq = Number(s.sequence ?? s.sequenceOrder ?? idx + 1) || 0;
      return Math.max(max, seq);
    }, 0);
    return Math.max(maxSeq + 1, slotsForSelectedShift.length + 1);
  }, [slotsForSelectedShift]);

  useEffect(() => {
    if (!isOpen) return;

    setSelectedCategoryId('');

    let isMounted = true;
    setLoadingCategories(true);
    fetchMenuCategoryList()
      .then((list) => {
        if (isMounted) setCategories(Array.isArray(list) ? list : []);
      })
      .catch((err) => {
        console.warn('Failed to load kitchen menu categories:', err);
        if (isMounted) setCategories([]);
      })
      .finally(() => {
        if (isMounted) setLoadingCategories(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  const existingCategoryIds = useMemo(() => {
    return new Set(
      slotsForSelectedShift
        .map((s) => Number(s.kitchenMenuCategoryId || s.recipeCategoryId || 0))
        .filter((id) => id > 0)
    );
  }, [slotsForSelectedShift]);

  const categoryOptions = useMemo(() => {
    return (categories || [])
      .filter((c) => {
        const id = Number(c.id || 0);
        return id > 0 && !existingCategoryIds.has(id);
      })
      .map((c) => ({
        value: String(c.id),
        label: c.nameEnglish || c.name || c.categoryName || `Category #${c.id}`,
      }));
  }, [categories, existingCategoryIds]);

  const selectedCategoryObj = useMemo(() => {
    return (categories || []).find(
      (c) => String(c.id) === String(selectedCategoryId)
    );
  }, [categories, selectedCategoryId]);

  const handleCategoryChange = (val) => {
    setSelectedCategoryId(val);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedCategoryId) {
      notify.warning('Please select a category.');
      return;
    }
    const categoryName =
      selectedCategoryObj?.nameEnglish ||
      selectedCategoryObj?.name ||
      selectedCategoryObj?.categoryName ||
      'Category';

    onConfirm({
      kitchenMenuCategoryId: Number(selectedCategoryId),
      categoryName,
      slotName: categoryName,
      sequence: nextSequence,
      shiftValue: currentShiftOpt?.value || '',
      mealTypeId: currentShiftOpt?.mealTypeId ? Number(currentShiftOpt.mealTypeId) : null,
      mealStructureId: currentShiftOpt?.mealStructureId
        ? Number(currentShiftOpt.mealStructureId)
        : null,
      shiftLabel: currentShiftOpt?.label || shiftLabel || '',
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-[#E5E7EB] overflow-hidden animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
              <FolderPlus size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                Add Category to Structure
              </h3>
              <p className="text-xs text-gray-500">
                {currentShiftOpt?.label || shiftLabel
                  ? `Shift: ${currentShiftOpt?.label || shiftLabel}`
                  : 'Add an extra category slot'}
                {structureName ? ` • Structure: ${structureName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Menu Category <span className="text-red-500">*</span>
              </label>
              <SearchableSelect
                options={categoryOptions}
                value={selectedCategoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                disabled={loadingCategories}
                placeholder={
                  loadingCategories
                    ? 'Loading categories...'
                    : categoryOptions.length === 0
                      ? 'All categories already added'
                      : 'Select kitchen menu category...'
                }
                isClearable={true}
                className="h-10! text-xs!"
              />
              {loadingCategories && (
                <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                  <Loader2 size={11} className="animate-spin" /> Loading categories…
                </p>
              )}
            </div>

            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/80 text-[11px] text-[#084E92]">
              <Info size={14} className="shrink-0 mt-0.5" />
              <span>
                This category is added only for this plan and will not affect the master Meal Structure.
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E5E7EB] bg-[#F8FAFC]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-[#C3C6D1] rounded-xl hover:bg-gray-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedCategoryId || loadingCategories}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#084E92] rounded-xl hover:bg-[#063c70] transition disabled:opacity-50 cursor-pointer"
            >
              + Add Category
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddStructureCategoryModal;
