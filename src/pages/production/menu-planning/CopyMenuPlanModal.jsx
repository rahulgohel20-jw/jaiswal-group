import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Search,
  Calendar,
  Check,
  Loader2,
  X,
  AlertCircle,
  Clock,
  UtensilsCrossed,
} from 'lucide-react';
import { getAllMenuPlans, getMenuPlanById } from '@/services/apiServices';
import { notify } from '@/utils/toast';

const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return str;
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}.${month}.${year}`;
};

export const CopyMenuPlanModal = ({
  isOpen,
  onClose,
  onSelectPlan,
}) => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSelectedPlanId(null);
      setSearch('');
      return;
    }

    const fetchApprovedPlans = async () => {
      setLoading(true);
      try {
        const res = await getAllMenuPlans({ status: 'APPROVED', page: 0, size: 50 });
        const payload = res?.data?.data ?? res?.data ?? {};
        const rawList = Array.isArray(payload.content)
          ? payload.content
          : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload)
              ? payload
              : [];

        // Filter plans that are approved or published
        const approvedOnly = rawList.filter((p) => {
          const st = String(p.status || '').toUpperCase();
          return st === 'APPROVED' || st === 'PUBLISHED';
        });

        setPlans(approvedOnly.length > 0 ? approvedOnly : rawList);
      } catch (err) {
        console.error('Failed to fetch approved menu plans:', err);
        notify.error(err, 'Failed to load approved menu plans.');
        setPlans([]);
      } finally {
        setLoading(false);
      }
    };

    fetchApprovedPlans();
  }, [isOpen]);

  const filteredPlans = useMemo(() => {
    if (!search.trim()) return plans;
    const q = search.toLowerCase();
    return plans.filter((p) => {
      const code = String(p.planCode || p.id || '').toLowerCase();
      const org = String(p.organizationName || '').toLowerCase();
      const sub = String(p.subOutletName || '').toLowerCase();
      return code.includes(q) || org.includes(q) || sub.includes(q);
    });
  }, [plans, search]);

  const handleApply = async () => {
    if (!selectedPlanId) {
      notify.warning('Please select a menu plan to copy.');
      return;
    }

    setApplying(true);
    try {
      const res = await getMenuPlanById(selectedPlanId);
      const data = res?.data?.data ?? res?.data;
      if (!data) {
        notify.error('Could not fetch selected menu plan details.');
        return;
      }

      onSelectPlan(data);
      onClose();
    } catch (err) {
      console.error('Failed to get plan details:', err);
      notify.error(err, 'Failed to load plan details for copying.');
    } finally {
      setApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-100">
              <Copy size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Copy from Approved Menu Plan
              </h3>
              <p className="text-xs text-slate-500">
                Select an approved menu plan. Configured shifts and demand will be copied.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search */}
        <div className="p-5 pb-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by plan code or unit name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-gray-200 bg-white shadow-2xs hover:border-gray-300 focus:outline-none focus:border-[#084E92] transition"
            />
          </div>
        </div>

        {/* Plans List */}
        <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-2 min-h-48">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 size={20} className="animate-spin text-[#084E92]" />
              <span>Loading approved menu plans...</span>
            </div>
          ) : filteredPlans.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No approved menu plans found matching your search.
            </div>
          ) : (
            filteredPlans.map((plan) => {
              const planId = plan.id;
              const isSelected = selectedPlanId === planId;
              const daysCount =
                plan.totalDays ||
                (plan.days?.length ? plan.days.length : null) ||
                (plan.fromDate && plan.toDate
                  ? Math.ceil(
                      (new Date(plan.toDate).getTime() - new Date(plan.fromDate).getTime()) /
                        (1000 * 3600 * 24)
                    ) + 1
                  : null) ||
                '—';

              const shiftsSummary = Array.isArray(plan.mealStructures)
                ? plan.mealStructures.map((ms) => ms.mealTypeName || ms.mealStructureName).filter(Boolean).join(', ')
                : '';

              return (
                <div
                  key={planId}
                  onClick={() => setSelectedPlanId(planId)}
                  className={`p-3.5 rounded-xl border text-left cursor-pointer transition flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'border-[#084E92] bg-blue-50/50 ring-1 ring-[#084E92]'
                      : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/40'
                  }`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-xs text-slate-900">
                        {plan.planCode || `Plan #${planId}`}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {plan.status || 'APPROVED'}
                      </span>
                      <span className="text-[11px] font-semibold text-[#084E92] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                        {daysCount} Days
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                      <div className="flex items-center gap-1">
                        <Calendar size={12} className="text-slate-400" />
                        <span>
                          {formatDateDot(plan.fromDate)} - {formatDateDot(plan.toDate)}
                        </span>
                      </div>
                      {plan.organizationName && (
                        <div className="flex items-center gap-1 text-slate-600">
                          <span className="text-slate-400">Orig. Unit:</span>
                          <span className="font-medium">{plan.organizationName}</span>
                        </div>
                      )}
                    </div>

                    {shiftsSummary && (
                      <div className="flex items-center gap-1 text-[11px] text-slate-600 truncate">
                        <UtensilsCrossed size={11} className="text-slate-400 shrink-0" />
                        <span className="truncate">{shiftsSummary}</span>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center transition ${
                        isSelected
                          ? 'border-[#084E92] bg-[#084E92] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check size={12} strokeWidth={3} />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!selectedPlanId || applying}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {applying ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Loading Plan Details...</span>
              </>
            ) : (
              <>
                <Copy size={13} />
                <span>Apply & Copy Plan</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CopyMenuPlanModal;
