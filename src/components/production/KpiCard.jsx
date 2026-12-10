import React from 'react';

/**
 * KpiCard - Metric cards matching the 4-card metric strips in Figma designs.
 */
export const KpiCard = ({ icon: Icon, label, value, subtext, tag, tone = 'default', className = '' }) => {
  const toneMap = {
    default: {
      bg: 'bg-white',
      border: 'border-[#E5E7EB]',
      iconBg: 'bg-blue-50 text-[#084E92]',
      tagBg: 'bg-blue-50 text-[#084E92] border-blue-200'
    },
    emerald: {
      bg: 'bg-white',
      border: 'border-[#E5E7EB]',
      iconBg: 'bg-emerald-50 text-emerald-600',
      tagBg: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    },
    amber: {
      bg: 'bg-white',
      border: 'border-[#E5E7EB]',
      iconBg: 'bg-amber-50 text-amber-600',
      tagBg: 'bg-amber-50 text-amber-700 border-amber-200'
    },
    rose: {
      bg: 'bg-white',
      border: 'border-[#E5E7EB]',
      iconBg: 'bg-rose-50 text-rose-600',
      tagBg: 'bg-rose-50 text-rose-700 border-rose-200'
    }
  };

  const style = toneMap[tone] || toneMap.default;

  return (
    <div className={`p-3.5 rounded-2xl border ${style.border} ${style.bg} shadow-2xs flex items-center justify-between gap-3 ${className}`}>
      {Icon && (
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}>
          <Icon size={18} />
        </div>
      )}
      <div className="flex flex-col items-end text-right min-w-0 ml-auto">
        <span className="text-xs font-semibold text-[#00376C] leading-tight truncate">{label}</span>
        <div className="flex items-baseline justify-end gap-1.5 mt-0.5 flex-wrap">
          <span className="text-sm sm:text-base font-bold text-gray-900">{value}</span>
          {subtext && <span className="text-[11px] text-gray-400 font-normal">{subtext}</span>}
          {tag && (
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${style.tagBg}`}>
              {tag}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default KpiCard;
