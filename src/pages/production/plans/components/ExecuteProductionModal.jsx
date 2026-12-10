import React, { useState } from 'react';
import { Play, Loader2, X } from 'lucide-react';

export const ExecuteProductionModal = ({
  isOpen,
  onClose,
  onConfirm,
  loading = false,
  plan = null,
}) => {
  const [remarks, setRemarks] = useState('');

  if (!isOpen) return null;

  const planCode = plan?.planCode || plan?.productionPlanCode || `PP-${plan?.id || ''}`;
  const planDate = plan?.date || plan?.productionDate ? String(plan.date || plan.productionDate).split('T')[0] : '';
  const outlet = plan?.organizationName || plan?.outlet || '';

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(remarks);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-2xl p-6 space-y-4"
        role="dialog"
        aria-modal="true"
      >
        {/* Header Icon + Title */}
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-200">
              <Play size={18} className="fill-[#084E92]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                Execute Production
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Are you sure you want to execute the production?
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Plan Info Card */}
        {plan && (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Plan Code:</span>
              <span className="font-bold text-[#084E92]">{planCode}</span>
            </div>
            {planDate && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Date:</span>
                <span className="font-semibold text-slate-700">{planDate}</span>
              </div>
            )}
            {outlet && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Outlet:</span>
                <span className="font-semibold text-slate-700">{outlet}</span>
              </div>
            )}
          </div>
        )}

        {/* Remarks Input */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-600 block">
            Remarks (Optional)
          </label>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Enter remarks..."
            disabled={loading}
            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#084E92] focus:outline-none focus:ring-1 focus:ring-[#084E92]/20 transition"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            No, Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleSubmit}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#084E92] text-white hover:bg-[#063c70] transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            {loading ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Executing...</span>
              </>
            ) : (
              <>
                <Play size={13} className="fill-white" />
                <span>Yes, Execute</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExecuteProductionModal;
