export const PURCHASE_REPORT_CATEGORIES = [
  {
    key: 'PR',
    label: 'PR - Indent Reports',
    description: 'Purchase requisition register, pending approvals, PO conversions, and cancellations',
    reports: [
      {
        type: 'PR_REGISTER',
        title: 'PR Register',
        description: 'PR No., Date, Site, Department, Item, Qty & Status',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'PENDING', label: 'Draft / Pending' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ],
      },
      {
        type: 'PENDING_PR_REPORT',
        title: 'Pending PR Report',
        description: 'Requisitions pending approval or in processing',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'PENDING', label: 'Draft / Pending' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
        ],
      },
      {
        type: 'PR_APPROVAL_REPORT',
        title: 'PR Approval Report',
        description: 'Approved, rejected, and pending PRs with approver details',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'PENDING', label: 'Draft / Pending' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
        ],
      },
      {
        type: 'PR_VS_PO_REPORT',
        title: 'PR vs PO Report',
        description: 'Comparison of PR quantity vs PO ordered quantity and balance',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial'],
      },
      {
        type: 'UNCONVERTED_PR_REPORT',
        title: 'Unconverted PR Report',
        description: 'PRs raised where Purchase Order has not yet been generated',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'PENDING', label: 'Draft / Pending' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
          { value: 'APPROVED', label: 'Approved' },
        ],
      },
      {
        type: 'PR_CANCELLATION_REPORT',
        title: 'PR Cancellation Report',
        description: 'Cancelled and rejected PRs with reason and action user',
        filters: ['dateRange', 'outlet', 'subOutlet', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ],
      },
    ],
  },
  {
    key: 'PO',
    label: 'PO Reports',
    description: 'Purchase order register, approvals, delivery status, amendments, and outstanding value',
    reports: [
      {
        type: 'PO_REGISTER',
        title: 'PO Register',
        description: 'PO No., Date, Expected Delivery, Vendor, Site, Amount & Status',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'PENDING', label: 'Draft' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'PARTIALLY_RECEIVED', label: 'Partially Received' },
          { value: 'FULLY_RECEIVED', label: 'Fully Received' },
          { value: 'CLOSED', label: 'Closed' },
          { value: 'REJECTED', label: 'Rejected' },
        ],
      },
      {
        type: 'PENDING_PO_APPROVAL',
        title: 'Pending PO Approval',
        description: 'Purchase orders awaiting approval with pending age in days',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'PENDING', label: 'Draft / Pending' },
          { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
          { value: 'IN_PROGRESS', label: 'In Progress' },
        ],
      },
      {
        type: 'OPEN_PO_REPORT',
        title: 'Open PO Report',
        description: 'Approved / partially received POs not yet fully delivered',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PO_DELIVERY_STATUS',
        title: 'PO Delivery Status',
        description: 'Order delivery summary classified as Pending, Partial, or Complete',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Delivery Status' },
          { value: 'Pending', label: 'Pending' },
          { value: 'Partial', label: 'Partial' },
          { value: 'Complete', label: 'Complete' },
        ],
      },
      {
        type: 'PO_VS_GRN',
        title: 'PO vs GRN',
        description: 'PO ordered quantity vs GRN received, returned, and balance quantity',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PO_RATE_COMPARISON',
        title: 'PO Rate Comparison',
        description: 'Compare PO item rates across different vendors and contracted rates',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PO_AMENDMENT_REPORT',
        title: 'PO Amendment Report',
        description: 'Audit trail of changes made to Purchase Orders',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PO_CANCELLATION_REPORT',
        title: 'PO Cancellation Report',
        description: 'Closed and rejected Purchase Orders with reason and action user',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'CLOSED', label: 'Closed' },
          { value: 'REJECTED', label: 'Rejected' },
        ],
      },
      {
        type: 'PO_OUTSTANDING_REPORT',
        title: 'PO Outstanding Report',
        description: 'Undelivered PO quantities and pending outstanding value',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
    ],
  },
  {
    key: 'RATE',
    label: 'Rate Fixing - Rate Contract Reports',
    description: 'Vendor rate contracts, expiries, rate revisions, and last purchase rates',
    reports: [
      {
        type: 'RATE_CONTRACT_REGISTER',
        title: 'Rate Contract Register',
        description: 'Item, Brand, Vendor, Fixed Rate, Validity & Status',
        filters: ['dateRange', 'outlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'REJECTED', label: 'Rejected' },
        ],
      },
      {
        type: 'RATE_EXPIRY_REPORT',
        title: 'Rate Expiry Report',
        description: 'Approved vendor rate contracts expiring soon',
        filters: ['dateRange', 'outlet', 'vendor', 'category', 'rawMaterial', 'expiringDays'],
      },
      {
        type: 'RATE_REVISION_HISTORY',
        title: 'Rate Revision History',
        description: 'Old rate vs new rate changes and price variance history',
        filters: ['dateRange', 'outlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'ITEM_WISE_LAST_PURCHASE_RATE',
        title: 'Item-wise Last Purchase Rate',
        description: 'Most recent billed purchase rate per raw material item',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'VENDOR_WISE_RATE_LIST',
        title: 'Vendor-wise Rate List',
        description: 'Configured item rates grouped by vendor',
        filters: ['dateRange', 'outlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'REJECTED', label: 'Rejected' },
        ],
      },
    ],
  },
  {
    key: 'GRN',
    label: 'GRN Reports',
    description: 'Goods receipt register, pending GRNs, short/excess, rejections, and direct receipts',
    reports: [
      {
        type: 'GRN_REGISTER',
        title: 'GRN Register',
        description: 'GRN No., Date, PO No.(s), Vendor, Site, Accepted & Return Qty',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial', 'status'],
        statusOptions: [
          { value: 'ALL', label: 'All Status' },
          { value: 'OPEN', label: 'Open' },
          { value: 'CLOSED', label: 'Closed' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ],
      },
      {
        type: 'PENDING_GRN',
        title: 'Pending GRN Report',
        description: 'Approved POs generated where material is not yet fully received',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'GRN_VS_PO_REPORT',
        title: 'GRN vs PO Report',
        description: 'GRN received quantity vs PO ordered quantity and variance',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'SHORT_ITEM_RECEIVED',
        title: 'Short / Excess Receipt',
        description: 'Short or excess material received against closed Purchase Orders',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'REJECTED_MATERIAL_REPORT',
        title: 'Rejected Material Report',
        description: 'Returned / rejected GRN quantities with return status and reason',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PARTIAL_GRN_REPORT',
        title: 'Partial GRN Report',
        description: 'Partially received PO orders and remaining balance quantities',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'GRN_WITHOUT_PO',
        title: 'GRN Without PO',
        description: 'Direct / manual receipts or unlinked GRNs created without PO',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
    ],
  },
  {
    key: 'PURCHASE_ENTRY',
    label: 'Purchase Entry Reports',
    description: 'Purchase register, site/item/vendor/category summaries, and rate analysis',
    reports: [
      {
        type: 'PURCHASE_REGISTER_REPORT',
        title: 'Purchase Register',
        description: 'Date, Invoice No., PO Code, Vendor, GST Type, Amount & Store',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'SITE_WISE_PURCHASE_REPORT',
        title: 'Site-wise Purchase Report',
        description: 'Site and sub-outlet wise total purchase, taxable, and GST summary',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'ITEM_WISE_PURCHASE_REPORT',
        title: 'Item-wise Purchase Report',
        description: 'Item-wise purchased quantity, average rate, GST, and total value',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'VENDOR_WISE_PURCHASE_REPORT',
        title: 'Vendor-wise Purchase Report',
        description: 'Vendor-wise bill count, taxable amount, GST, and total purchase',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'CATEGORY_WISE_PURCHASE',
        title: 'Category-wise Purchase',
        description: 'Category-wise purchase breakdown with % share of total spend',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
      {
        type: 'PURCHASE_RATE_ANALYSIS',
        title: 'Purchase Rate Analysis',
        description: 'Previous vs current purchase rate variance analysis per item',
        filters: ['dateRange', 'outlet', 'subOutlet', 'vendor', 'category', 'rawMaterial'],
      },
    ],
  },
];

export const getReportCategory = (categoryKey) =>
  PURCHASE_REPORT_CATEGORIES.find((c) => c.key === categoryKey) || PURCHASE_REPORT_CATEGORIES[0];

export const findReportMeta = (reportType) => {
  for (const cat of PURCHASE_REPORT_CATEGORIES) {
    const found = cat.reports.find((r) => r.type === reportType);
    if (found) return { ...found, category: cat };
  }
  return null;
};

