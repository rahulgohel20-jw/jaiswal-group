export const JWO_STATUS = {
  DRAFT: 'DRAFT',
  ISSUED: 'ISSUED',
  IN_REPAIR: 'IN_REPAIR',
  RETURNED_PENDING_INVOICE: 'RETURNED_PENDING_INVOICE',
  COMPLETED: 'COMPLETED',
  NOT_REPAIRABLE: 'NOT_REPAIRABLE',
  CANCELLED: 'CANCELLED',
};

export const JWO_STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ISSUED', label: 'Out for Repair (Issued)' },
  { value: 'IN_REPAIR', label: 'In Repair' },
  { value: 'RETURNED_PENDING_INVOICE', label: 'Returned (Invoice Pending)' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'NOT_REPAIRABLE', label: 'Not Repairable' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const JWO_STATUS_META = {
  DRAFT: {
    label: 'Draft',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    text: 'text-slate-600',
    dot: 'bg-slate-400',
  },
  ISSUED: {
    label: 'Out for Repair',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    text: 'text-amber-600',
    dot: 'bg-amber-500',
  },
  IN_REPAIR: {
    label: 'In Repair',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    text: 'text-blue-600',
    dot: 'bg-blue-500',
  },
  RETURNED_PENDING_INVOICE: {
    label: 'Returned (Bill Pending)',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    text: 'text-indigo-600',
    dot: 'bg-indigo-500',
  },
  COMPLETED: {
    label: 'Completed',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    text: 'text-emerald-600',
    dot: 'bg-emerald-500',
  },
  NOT_REPAIRABLE: {
    label: 'Not Repairable',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    text: 'text-rose-600',
    dot: 'bg-rose-500',
  },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'bg-gray-100 text-gray-500 border-gray-200',
    text: 'text-gray-500',
    dot: 'bg-gray-400',
  },
};

export const getJwoStatusMeta = (status) => {
  const key = String(status || 'DRAFT').toUpperCase();
  return (
    JWO_STATUS_META[key] || {
      label: key.replace(/_/g, ' '),
      badge: 'bg-gray-100 text-gray-700 border-gray-200',
      text: 'text-gray-600',
      dot: 'bg-gray-400',
    }
  );
};

export const openBlobPdf = (blobData, filename = 'document.pdf') => {
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData], { type: 'application/pdf' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
};
