import { useState } from 'react';
import { FileDown, FileText, Loader2, X } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';

const COST_SECTION_OPTIONS = [
  { key: 'showManpowerCost', label: 'Manpower Cost' },
  { key: 'showAssetCost', label: 'Asset Cost' },
  { key: 'showOtherCosts', label: 'Other Costs' },
];

export const ExecutiveCostingPdfModal = ({
  isOpen,
  onClose,
  onGenerate,
  downloading = false,
}) => {
  const [options, setOptions] = useState({
    showManpowerCost: true,
    showAssetCost: true,
    showOtherCosts: true,
  });

  const handleToggle = (key, checked) => {
    setOptions((prev) => ({
      ...prev,
      [key]: Boolean(checked),
    }));
  };

  const handleGenerateClick = async () => {
    await onGenerate({
      showManpowerCost: Boolean(options.showManpowerCost),
      showAssetCost: Boolean(options.showAssetCost),
      showOtherCosts: Boolean(options.showOtherCosts),
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !downloading) {
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="p-0 gap-0 max-w-md rounded-2xl overflow-hidden bg-white border border-gray-100 shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <FileText size={16} />
            </div>
            <h2 className="text-sm font-bold text-gray-900">
              Generate Internal Costing Sheet
            </h2>
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          {COST_SECTION_OPTIONS.map((item) => {
            const isChecked = Boolean(options[item.key]);
            return (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#E7EAF0] bg-gray-50/50 hover:bg-gray-50 transition cursor-pointer"
              >
                <span className="text-xs font-semibold text-gray-800">
                  {item.label}
                </span>
                <Switch
                  checked={isChecked}
                  disabled={downloading}
                  onCheckedChange={(checked) => handleToggle(item.key, checked)}
                  className="data-[state=checked]:bg-[#084E92]"
                />
              </label>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-gray-100 bg-gray-50/40">
          <button
            type="button"
            disabled={downloading}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleGenerateClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#073e77] rounded-xl transition shadow-xs cursor-pointer disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <FileDown size={13} />
            )}
            <span>{downloading ? 'Generating...' : 'Generate PDF'}</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ExecutiveCostingPdfModal;
