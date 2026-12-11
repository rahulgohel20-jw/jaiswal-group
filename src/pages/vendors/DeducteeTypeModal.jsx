import React, { useEffect, useState } from 'react';
import { Eye, FileText, Loader2, Plus, Save, SquarePen, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { saveDeducteeType, updateDeducteeType } from '@/services/apiServices';
import { getUsernameFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';

const EMPTY_FORM = {
  code: '',
  name: '',
  description: '',
  isActive: true,
};

const DeducteeTypeModal = ({
  isOpen,
  onClose,
  onSaved,
  initialData,
  isViewOnly = false,
  loadingRecord = false,
}) => {
  const isEditMode = Boolean(initialData?.id) && !isViewOnly;
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialData) {
      setForm({
        code: initialData.code ?? '',
        name: initialData.name ?? '',
        description: initialData.description ?? '',
        isActive:
          initialData.isActive !== undefined && initialData.isActive !== null
            ? Boolean(initialData.isActive)
            : initialData.active !== undefined
              ? Boolean(initialData.active)
              : true,
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setErrors({});
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const setField = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Deductee Type name is required';
    return next;
  };

  const handleClose = () => {
    if (saving) return;
    onClose?.();
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (isViewOnly) return;

    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    const payload = {
      id: isEditMode ? Number(initialData.id) : 0,
      code: form.code.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      isActive: Boolean(form.isActive),
      username: getUsernameFromToken() || 'system',
    };

    try {
      setSaving(true);
      let res;
      if (isEditMode) {
        res = await updateDeducteeType(payload);
        notify.success('Deductee type updated successfully');
      } else {
        res = await saveDeducteeType(payload);
        notify.success('Deductee type created successfully');
      }
      const saved = res?.data?.data ?? res?.data;
      await onSaved?.({
        id: saved?.id ?? (isEditMode ? initialData.id : null),
        name: saved?.name ?? saved?.deducteeTypeName ?? payload.name,
        code: saved?.code ?? payload.code,
        data: saved ?? null,
      });
      onClose?.();
    } catch (err) {
      console.error('Failed to save deductee type:', err);
      notify.error(
        getApiErrorMessage(
          err,
          `Failed to ${isEditMode ? 'update' : 'create'} deductee type`
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const title = isViewOnly
    ? 'View Deductee Type'
    : isEditMode
      ? 'Edit Deductee Type'
      : 'Add Deductee Type';

  const subtitle = isViewOnly
    ? 'Deductee type configuration details'
    : isEditMode
      ? 'Update deductee type master record'
      : 'Create a new deductee type for TDS classification';

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[60] p-4"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-auto flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#084E92] flex items-center justify-center text-white shrink-0">
              {isViewOnly ? (
                <Eye size={18} />
              ) : isEditMode ? (
                <SquarePen size={18} />
              ) : (
                <Plus size={18} />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 leading-none">
                {title}
              </h3>
              <p className="text-xs text-gray-500 mt-1.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors text-gray-500 cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 overflow-y-auto flex-1 space-y-4">
            {loadingRecord ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
                <Loader2 size={18} className="animate-spin" />
                Loading deductee type...
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                    Deductee Type Name {!isViewOnly && <span className="text-red-500">*</span>}
                  </label>
                  <Input
                    value={form.name}
                    onChange={(e) => setField('name', e.target.value)}
                    placeholder="e.g. Individual / HUF, Company, Contractor"
                    disabled={isViewOnly || saving}
                    className={errors.name ? 'border-red-400 focus-visible:ring-red-200' : ''}
                  />
                  {errors.name && (
                    <p className="text-xs text-red-500 mt-1">{errors.name}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                      Code
                    </label>
                    <Input
                      value={form.code}
                      onChange={(e) => setField('code', e.target.value)}
                      placeholder="e.g. 194C / IND"
                      disabled={isViewOnly || saving}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                      Status
                    </label>
                    <Select
                      value={form.isActive ? 'active' : 'inactive'}
                      onValueChange={(val) => setField('isActive', val === 'active')}
                      disabled={isViewOnly || saving}
                    >
                      <SelectTrigger className="w-full h-9 border-gray-200">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">
                    Description
                  </label>
                  <Textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => setField('description', e.target.value)}
                    placeholder="Add details or applicability notes..."
                    disabled={isViewOnly || saving}
                    className="resize-none"
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50/70 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={saving}
            >
              {isViewOnly ? 'Close' : 'Cancel'}
            </Button>
            {!isViewOnly && (
              <Button
                type="submit"
                disabled={saving || loadingRecord}
                className="bg-[#084E92] hover:bg-[#063b6f] text-white inline-flex items-center gap-1.5"
              >
                {saving ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : isEditMode ? (
                  <Save size={15} />
                ) : (
                  <FileText size={15} />
                )}
                {saving ? 'Saving...' : isEditMode ? 'Update' : 'Save'}
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default DeducteeTypeModal;
