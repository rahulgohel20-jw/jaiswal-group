import { useEffect, useState } from 'react';
import { X, Loader2, FileText, Plus, Trash2 } from 'lucide-react';
import { notify } from '@/utils/toast';
import SearchableSelect from '@/utils/SearchableSelect';
import {
  addOrUpdateTermsCondition,
  getTermsConditionById,
} from '@/services/apiServices';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  extractFeaturesFromRecord,
  extractTermsDetail,
  fetchMasterModuleOptions,
} from './termsConditionUtils';

const createEmptyPoint = () => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  id: 0,
  description: '',
});

const TermsConditionModal = ({
  isOpen,
  onClose,
  onSuccess,
  initialData = null,
  zIndex = 'z-50',
}) => {
  const isEdit = Boolean(initialData?.id);
  const loggedInUserId = Number(getUserIdFromToken()) || 0;
  const { effectiveOutletId, selectedSubOutletId } = useOrgScope();

  const [loading, setLoading] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [loadingModules, setLoadingModules] = useState(false);
  const [moduleOptions, setModuleOptions] = useState([]);
  const [moduleName, setModuleName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [points, setPoints] = useState([createEmptyPoint()]);
  const [recordMeta, setRecordMeta] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const initialModule =
      initialData?.nameEnglish || initialData?.name || initialData?.moduleName || '';

    setErrors({});
    setModuleName(initialModule);
    setIsActive(initialData ? initialData.isActive !== false : true);
    setRecordMeta(initialData || null);

    const initialFeatures = initialData ? extractFeaturesFromRecord(initialData) : [];
    setPoints(
      initialFeatures.length > 0
        ? initialFeatures.map((f, idx) => ({
            key: `init-${f.id || idx}-${Date.now()}`,
            id: f.id || 0,
            description: f.description,
          }))
        : [createEmptyPoint()]
    );

    setLoadingModules(true);
    fetchMasterModuleOptions(initialModule)
      .then((opts) => {
        if (!cancelled) setModuleOptions(opts);
      })
      .finally(() => {
        if (!cancelled) setLoadingModules(false);
      });

    if (initialData?.id) {
      setLoadingDetails(true);
      getTermsConditionById(initialData.id)
        .then((res) => {
          if (cancelled) return;
          const detail = extractTermsDetail(res);
          if (!detail || typeof detail !== 'object') return;
          setRecordMeta(detail);
          const resolvedName =
            detail.nameEnglish || detail.name || detail.moduleName || initialModule;
          if (resolvedName) {
            setModuleName(resolvedName);
            setModuleOptions((prev) => {
              const exists = prev.some(
                (o) => o.value.toLowerCase() === resolvedName.toLowerCase()
              );
              return exists
                ? prev
                : [{ value: resolvedName, label: resolvedName }, ...prev];
            });
          }
          setIsActive(detail.isActive !== false);
          const loadedFeatures = extractFeaturesFromRecord(detail);
          if (loadedFeatures.length > 0) {
            setPoints(
              loadedFeatures.map((f, idx) => ({
                key: `srv-${f.id || idx}-${Date.now()}`,
                id: f.id || 0,
                description: f.description,
              }))
            );
          }
        })
        .catch((err) => {
          console.warn('Could not load terms condition details by id:', err);
        })
        .finally(() => {
          if (!cancelled) setLoadingDetails(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleAddPoint = () => {
    setPoints((prev) => [...prev, createEmptyPoint()]);
    if (errors.points) setErrors((prev) => ({ ...prev, points: '' }));
  };

  const handleRemovePoint = (key) => {
    if (points.length <= 1) return;
    setPoints((prev) => prev.filter((p) => p.key !== key));
  };

  const handlePointChange = (key, value) => {
    setPoints((prev) =>
      prev.map((p) => (p.key === key ? { ...p, description: value } : p))
    );
    if (errors.points) setErrors((prev) => ({ ...prev, points: '' }));
  };

  const validate = () => {
    const nextErrors = {};
    if (!moduleName.trim()) {
      nextErrors.moduleName = 'Please select a module';
    }
    const validPoints = points.filter((p) => p.description.trim() !== '');
    if (validPoints.length === 0) {
      nextErrors.points = 'Please add at least one term & condition';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    const cleanPoints = points
      .map((p) => ({
        ...p,
        description: p.description.trim(),
      }))
      .filter((p) => p.description !== '');

    const sourceMeta = recordMeta || initialData;
    const resolvedOrgId =
      Number(sourceMeta?.orgId || effectiveOutletId || getOrgIdFromToken() || 0) || 0;
    const resolvedSubOutletId =
      Number(sourceMeta?.subOutletId || selectedSubOutletId || 0) || 0;

    const payload = {
      createdBy: isEdit
        ? Number(sourceMeta?.createdBy ?? sourceMeta?.createdById ?? loggedInUserId) || 0
        : loggedInUserId,
      id: isEdit ? Number(initialData.id) : 0,
      isActive: Boolean(isActive),
      nameEnglish: moduleName.trim(),
      nameGujarati: '',
      nameHindi: '',
      orgId: resolvedOrgId,
      subOutletId: resolvedSubOutletId,
      termsAndConditionFeatures: cleanPoints.map((pt) => ({
        ...(pt.id ? { id: Number(pt.id) } : {}),
        description: pt.description,
        description_gujarati: '',
        description_hindi: '',
      })),
      updatedBy: loggedInUserId,
    };

    setLoading(true);
    try {
      await addOrUpdateTermsCondition(payload);
      notify.success(
        isEdit
          ? 'Term & Condition updated successfully'
          : 'Term & Condition added successfully'
      );
      onSuccess?.(payload);
      onClose();
    } catch (err) {
      console.error('Failed to save terms & conditions:', err);
      notify.error(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          'Failed to save term & condition'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 ${zIndex} flex items-center justify-center bg-black/40 backdrop-blur-xs p-4`}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl border border-[#E5E7EB] overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB] bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {isEdit ? 'Edit Term & Condition' : 'Add Term & Condition'}
              </h3>
              <p className="text-xs text-gray-400">
                Configure module-wise terms &amp; condition points
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="text-gray-400 hover:text-gray-600 transition p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-50 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {loadingDetails ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-gray-400">
                <Loader2 size={16} className="animate-spin text-[#084E92]" />
                Loading details...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
                  {/* Module Dropdown */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Module Name <span className="text-red-500">*</span>
                    </label>
                    <SearchableSelect
                      name="moduleName"
                      value={moduleName}
                      disabled={loadingModules}
                      onChange={(e) => {
                        setModuleName(e.target.value);
                        if (errors.moduleName) {
                          setErrors((prev) => ({ ...prev, moduleName: '' }));
                        }
                      }}
                      options={moduleOptions}
                      placeholder={
                        loadingModules ? 'Loading modules...' : 'Select Module'
                      }
                      searchPlaceholder="Search module..."
                    />
                    {errors.moduleName && (
                      <p className="text-[11px] text-red-500 mt-1">
                        {errors.moduleName}
                      </p>
                    )}
                  </div>

                  {/* Active Toggle */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Status
                    </label>
                    <div className="h-10 px-3 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-700">
                        {isActive ? 'Active' : 'Inactive'}
                      </span>
                      <label className="relative inline-flex cursor-pointer items-center">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-10 h-5 bg-gray-300 rounded-full peer peer-checked:bg-[#084E92] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-full" />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Terms & Conditions Points */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gray-700">
                      Add Term &amp; Condition <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleAddPoint}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition shadow-2xs cursor-pointer"
                    >
                      <Plus size={14} />
                      Add Term &amp; Condition
                    </button>
                  </div>

                  <div className="space-y-2.5 bg-[#F8FAFC] border border-[#E5E7EB] rounded-2xl p-3.5">
                    {points.map((point, idx) => (
                      <div
                        key={point.key}
                        className="flex items-start gap-2.5 bg-white border border-gray-200 rounded-xl p-2.5 shadow-2xs"
                      >
                        <span className="w-6 h-6 rounded-full bg-blue-50 text-[#084E92] font-bold text-[11px] flex items-center justify-center shrink-0 mt-1">
                          {idx + 1}
                        </span>
                        <textarea
                          rows={2}
                          value={point.description}
                          onChange={(e) =>
                            handlePointChange(point.key, e.target.value)
                          }
                          placeholder={`Enter term & condition point ${idx + 1}...`}
                          className="flex-1 px-2.5 py-1.5 text-xs text-gray-800 bg-transparent rounded-lg border border-transparent focus:border-[#C3C6D1] focus:bg-white focus:outline-none resize-y min-h-[54px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePoint(point.key)}
                          disabled={points.length <= 1}
                          className="p-1.5 text-red-400 hover:text-red-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed mt-1 shrink-0"
                          title={
                            points.length <= 1
                              ? 'At least one term & condition is required'
                              : 'Remove point'
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {errors.points && (
                    <p className="text-[11px] text-red-500">{errors.points}</p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E5E7EB] bg-[#F8FAFC] shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-[#C3C6D1] rounded-xl hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || loadingDetails}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#084E92] rounded-xl hover:bg-[#00376C] transition disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 size={13} className="animate-spin" />}
              {isEdit ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TermsConditionModal;
