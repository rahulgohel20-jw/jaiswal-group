import  { useEffect, useState } from 'react';
import { CheckCircle2, Filter, X, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  VENDOR_APPROVAL_STATUS,
  VENDOR_STATUS_FILTER_OPTIONS,
  normalizeVendorStatus,
} from './vendorHelper';

const STATUS_TEXT_STYLES = {
  [VENDOR_APPROVAL_STATUS.PENDING]: {
    label: 'Pending',
    className: 'text-amber-600',
  },
  [VENDOR_APPROVAL_STATUS.APPROVED]: {
    label: 'Approved',
    className: 'text-emerald-600',
  },
  [VENDOR_APPROVAL_STATUS.REJECTED]: {
    label: 'Rejected',
    className: 'text-rose-600',
  },
};

export const VendorStatusBadge = ({ status }) => {
  const key = normalizeVendorStatus(status);
  const style = STATUS_TEXT_STYLES[key] || STATUS_TEXT_STYLES[VENDOR_APPROVAL_STATUS.PENDING];

  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${style.className}`}>
      {style.label}
    </span>
  );
};

export const VendorTruncatedCell = ({
  value,
  widthClass = 'max-w-[180px]',
  className = 'text-xs text-gray-800 font-medium',
}) => (
  <span title={value || '—'} className={`block truncate ${widthClass} ${className}`}>
    {value || '—'}
  </span>
);

export const VendorStatusFilter = ({ value, onChange, options = VENDOR_STATUS_FILTER_OPTIONS }) => (
  <div className="relative min-w-[160px] shrink-0">
    <Filter
      size={14}
      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
    />
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-10 w-full pl-9 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs text-[#101828] font-medium focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]">
        <SelectValue placeholder="All Status" />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);

export const VendorApprovalModal = ({
  isOpen,
  onClose,
  onConfirm,
  vendor,
  targetStatus,
  saving = false,
}) => {
  const isApprove = targetStatus === VENDOR_APPROVAL_STATUS.APPROVED;
  const isReject = targetStatus === VENDOR_APPROVAL_STATUS.REJECTED;
  const vendorName = vendor?.name || vendor?.fullName || vendor?.company || 'this vendor';

  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setRemarks('');
      setRemarksError('');
    }
  }, [isOpen, targetStatus, vendor?.id]);

  const handleClose = () => {
    if (saving) return;
    onClose?.();
  };

  const handleConfirmClick = () => {
    if (isReject && !remarks.trim()) {
      setRemarksError('Remarks are mandatory when rejecting a vendor.');
      return;
    }
    onConfirm?.(remarks.trim());
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-w-md p-0 overflow-hidden rounded-xl border border-gray-100 shadow-xl bg-white"
      >
        <div className="flex items-start justify-between gap-3 p-4 border-b flex-shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isApprove ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
              }`}
            >
              {isApprove ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-semibold leading-none text-gray-900">
                {isApprove ? 'Approve Vendor' : 'Reject Vendor'}
              </DialogTitle>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="p-1 hover:bg-gray-100 rounded transition-colors flex-shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="h-5 w-5 text-gray-500 hover:text-gray-700" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <DialogDescription className="text-sm text-gray-600">
            Are you sure you want to {isApprove ? 'approve' : 'reject'}{' '}
            <span className="font-semibold text-gray-900">"{vendorName}"</span>?
          </DialogDescription>
          <p className="text-xs text-gray-500">
            {isApprove
              ? 'Once approved, this vendor can be used across purchase and inventory workflows.'
              : 'Rejected vendors will remain unavailable for active transactions.'}
          </p>

          {isReject && (
            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-semibold text-gray-700 block">
                Remarks <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={remarks}
                disabled={saving}
                onChange={(e) => {
                  setRemarks(e.target.value);
                  if (remarksError && e.target.value.trim()) {
                    setRemarksError('');
                  }
                }}
                placeholder="Enter reason for rejection..."
                className={`w-full rounded-lg border px-3 py-2 text-xs text-gray-800 placeholder:text-gray-400 outline-none transition resize-y ${
                  remarksError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                    : 'border-[#C3C6D1] focus:border-[#084E92] focus:ring-2 focus:ring-[#084E92]/15'
                }`}
              />
              {remarksError && (
                <p className="text-[11px] font-medium text-rose-600">{remarksError}</p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t bg-gray-50 flex-shrink-0">
          <Button variant="outline" onClick={handleClose} disabled={saving} className="cursor-pointer">
            Cancel
          </Button>
          <Button
            onClick={handleConfirmClick}
            disabled={saving || (isReject && !remarks.trim())}
            className={
              isApprove
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                : 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50'
            }
          >
            {saving
              ? isApprove
                ? 'Approving...'
                : 'Rejecting...'
              : isApprove
                ? 'Approve'
                : 'Reject'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
