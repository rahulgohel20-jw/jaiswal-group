import { useMemo } from 'react';
import { getAuth } from '@/auth/lib/helpers';

/**
 * Robust boolean coercion handling true/false, 1/0, "true"/"false", "1"/"0".
 */
export const toBool = (val) => {
  if (val === true || val === 1 || val === '1' || val === 'true' || val === 'TRUE') {
    return true;
  }
  return false;
};

/**
 * Normalizes a page title or name without modifying case (trims whitespace).
 */
export const normalizePageName = (name) => {
  if (!name) return '';
  return String(name).trim();
};

/**
 * Known page aliases mapping to handle name variations between backend userRights
 * and frontend menu/page names.
 */
export const PAGE_ALIASES = {
  // Stock Transfer
  'stock transfer request received': ['str received', 'stock transfer request received', 'stock transfer receive', 'str receive', 'transfer receive requests'],
  'str received': ['str received', 'stock transfer request received', 'stock transfer receive', 'str receive', 'transfer receive requests'],
  'stock transfer request': ['stock transfer request', 'stock transfer', 'str request', 'str'],
  'stock transfer': ['stock transfer request', 'stock transfer', 'str request', 'str'],

  // Purchase Order Requests => Generate Purchase Order
  'generate purchase order': ['generate purchase order', 'purchase order requests', 'purchase order request', 'purchase order', 'purchase orders', 'po requests', 'purchase reports'],
  'purchase order requests': ['generate purchase order', 'purchase order requests', 'purchase order request', 'purchase order', 'purchase orders', 'po requests', 'purchase reports'],
  'purchase order request': ['generate purchase order', 'purchase order requests', 'purchase order request', 'purchase order', 'purchase orders', 'po requests', 'purchase reports'],
  'purchase order': ['generate purchase order', 'purchase order requests', 'purchase order request', 'purchase order', 'purchase orders', 'po requests', 'purchase reports'],
  'purchase requisition': ['purchase requisition', 'purchase requisitions', 'purchase reports'],
  'approve purchase order': ['approve purchase order', 'purchase order approval', 'purchase reports'],

  // Purchase Invoice => Purchase Invoice List
  'purchase invoice list': ['purchase invoice list', 'purchase invoice listing', 'purchase invoice', 'purchase invoices', 'invoice listing', 'invoice list', 'purchase invoice report', 'purchase reports'],
  'purchase invoice listing': ['purchase invoice list', 'purchase invoice listing', 'purchase invoice', 'purchase invoices', 'invoice listing', 'invoice list', 'purchase invoice report', 'purchase reports'],
  'purchase invoice report': ['purchase invoice report', 'purchase invoice list', 'purchase invoice listing', 'purchase invoice', 'purchase reports'],
  'purchase invoice': ['purchase invoice list', 'purchase invoice listing', 'purchase invoice', 'purchase invoices', 'invoice listing', 'invoice list', 'purchase reports'],
  'purchase invoices': ['purchase invoice list', 'purchase invoice listing', 'purchase invoice', 'purchase invoices', 'invoice listing', 'invoice list', 'purchase reports'],
  'purchase reports': ['purchase reports', 'purchase invoice list', 'purchase invoice report', 'generate purchase order', 'purchase requisition', 'approve purchase order'],
  'generate purchase invoice': ['generate purchase invoice', 'generate purchase invoices', 'purchase invoice', 'purchase invoice list'],

  // Debit / Credit Note
  'generate credit debit note': ['generate credit debit note', 'debit credit note', 'generate debit note'],
  'debit credit note': ['generate credit debit note', 'debit credit note', 'generate debit note'],
  'debit note report': ['debit note report', 'debit note', 'debit credit note listing'],
  'debit note': ['debit note report', 'debit note', 'debit credit note listing'],

  // Manual Purchase
  'manual purchase': ['manual purchase', 'manual purchases', 'manual purchase list', 'create manual purchase', 'manual purchase view'],
  'manual purchases': ['manual purchase', 'manual purchases', 'manual purchase list', 'create manual purchase', 'manual purchase view'],
  'manual purchase list': ['manual purchase', 'manual purchases', 'manual purchase list', 'create manual purchase', 'manual purchase view'],

  // GRN => GRN List
  'generate grn': ['generate grn', 'generate goods received note', 'create grn'],
  'grn list': ['grn list', 'grn listing', 'grn', 'goods received note', 'goods received notes'],
  'grn listing': ['grn list', 'grn listing', 'grn', 'goods received note', 'goods received notes'],
  'grn': ['grn list', 'grn listing', 'grn', 'goods received note', 'goods received notes'],

  // Other Inventory & Material aliases
  'store indent': ['store indent', 'generate store indent', 'production store indent', 'raw material requirement'],
  'generate store indent': ['store indent', 'generate store indent', 'production store indent', 'raw material requirement'],
  'return and replacement': ['return and replacement', 'return replacement', 'return & replacement'],
  'opening balance stock': ['opening balance stock', 'opb stock', 'opb stock create request'],
  'manual stock adjustment': ['manual stock adjustment', 'manual adjustment', 'manual adjustment screen'],
  'manual adjustment': ['closing stock', 'manual stock adjustment', 'manual adjustment', 'manual adjustment screen'],
  'sub locations': ['sub locations', 'sub location', 'sub-locations', 'sub-location', 'sub location master', 'sublocation', 'sublocations'],
  'sub location': ['sub locations', 'sub location', 'sub-locations', 'sub-location', 'sub location master', 'sublocation', 'sublocations'],

  // Proposal Module
  'man power master': ['man power master', 'man power', 'manpower master', 'manpower'],
  'manpower master': ['man power master', 'man power', 'manpower master', 'manpower'],
  'man power': ['man power master', 'man power', 'manpower master', 'manpower'],
  'manpower': ['man power master', 'man power', 'manpower master', 'manpower'],
  'meal type master': ['meal type master', 'meal type', 'meal types', 'meal types master'],
  'meal type': ['meal type master', 'meal type', 'meal types', 'meal types master'],
  'meal slot master': ['meal slot master', 'meal slot', 'meal slots', 'meal slots master'],
  'meal slot': ['meal slot master', 'meal slot', 'meal slots', 'meal slots master'],
  'meal structure master': ['meal structure master', 'meal structure', 'meal structures', 'meal structures master'],
  'meal structure': ['meal structure master', 'meal structure', 'meal structures', 'meal structures master'],
  'other cost master': ['other cost master', 'other cost', 'other costs master', 'other costs', 'cost type master', 'cost type', 'cost types'],
  'other cost': ['other cost master', 'other cost', 'other costs master', 'other costs', 'cost type master', 'cost type', 'cost types'],
  'cost type master': ['cost type master', 'cost type', 'cost types', 'other cost master', 'other cost'],
  'cost type': ['cost type master', 'cost type', 'cost types', 'other cost master', 'other cost'],
  'segment master': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'segment': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'segments': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'proposal type master': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'proposal type': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'proposal types': ['segment master', 'segment', 'segments', 'proposal type master', 'proposal type', 'proposal types', 'proposal types master'],
  'proposal': ['proposal', 'proposals', 'proposal master', 'proposal listing', 'create proposal', 'edit proposal', 'proposal management'],
  'proposals': ['proposal', 'proposals', 'proposal master', 'proposal listing', 'create proposal', 'edit proposal', 'proposal management'],
  'proposal management': ['proposal', 'proposals', 'proposal master', 'proposal listing', 'create proposal', 'edit proposal', 'proposal management'],
  'proposal approval': ['proposal approval', 'approve proposal', 'proposal approve', 'approve proposals'],
  'approve proposal': ['proposal approval', 'approve proposal', 'proposal approve', 'approve proposals'],
  'terms & conditions master': [
    'terms & conditions master',
    'terms and conditions master',
    'terms & conditions',
    'terms and conditions',
    'terms condition master',
    'user terms & conditions',
    'term & condition master',
  ],
  'terms & conditions': [
    'terms & conditions master',
    'terms and conditions master',
    'terms & conditions',
    'terms and conditions',
    'terms condition master',
    'user terms & conditions',
    'term & condition master',
  ],
  'terms and conditions': [
    'terms & conditions master',
    'terms and conditions master',
    'terms & conditions',
    'terms and conditions',
    'terms condition master',
    'user terms & conditions',
    'term & condition master',
  ],

  // Production Module
  'production plans': ['production plans', 'production plan', 'production plan listing', 'generate production plan', 'production planning', 'plans', 'day wise production plan'],
  'production plan': ['production plans', 'production plan', 'production plan listing', 'generate production plan', 'production planning', 'plans', 'day wise production plan'],
  'production plan listing': ['production plans', 'production plan', 'production plan listing', 'generate production plan', 'production planning', 'plans', 'day wise production plan'],
  'generate production plan': ['production plans', 'production plan', 'production plan listing', 'generate production plan', 'production planning', 'plans', 'day wise production plan'],
  'production execution': ['production execution', 'record production execution', 'execution', 'production execute'],
  'record production execution': ['production execution', 'record production execution', 'execution', 'production execute'],
  'store issues': ['store issues', 'store issue', 'store issue confirmation', 'store issue register'],
  'store issue': ['store issues', 'store issue', 'store issue confirmation', 'store issue register'],
  'food transfers': ['food transfers', 'food transfer', 'food transfer tracker', 'transfer food'],
  'food transfer': ['food transfers', 'food transfer', 'food transfer tracker', 'transfer food'],
  'plate waste': ['plate waste', 'plate waste register', 'plate waste recording', 'plate waste log'],
  'preparation waste': ['preparation waste', 'prep waste', 'kitchen waste'],
  'rmc costing': ['rmc costing', 'rmc data', 'rmc dashboard', 'rmc'],
  'leftover food transfer': ['leftover food transfer', 'leftover transfer', 'leftover food'],
  'view current stock': ['view current stock', 'location stock', 'store & kitchen stock', 'store and kitchen stock', 'store kitchen stock', 'current stock'],
  'location stock': ['view current stock', 'location stock', 'store & kitchen stock', 'store and kitchen stock', 'store kitchen stock', 'current stock'],
  'store & kitchen stock': ['view current stock', 'location stock', 'store & kitchen stock', 'store and kitchen stock', 'store kitchen stock', 'current stock'],

  // Vendors Module
  'deductee type master': ['deductee type master', 'deductee type', 'deductee types'],
  'deductee type': ['deductee type master', 'deductee type', 'deductee types'],
  'vendor approval': ['vendor approval', 'vendor approval list', 'approve vendor', 'approve vendors'],
  'vendor approval list': ['vendor approval', 'vendor approval list', 'approve vendor', 'approve vendors'],
  'approve vendor': ['vendor approval', 'vendor approval list', 'approve vendor', 'approve vendors'],

  // Asset Audit Module
  'asset audit approval': ['asset audit approval', 'approve asset audit', 'audit approval'],
  'approve asset audit': ['asset audit approval', 'approve asset audit', 'audit approval'],
  'asset reports': ['asset reports', 'assets', 'assigned asset', 'unassigned assets', 'asset maintenance', 'asset disposal', 'asset audit event'],

  // Menu Item Module
  'meal items categories': ['meal items categories', 'meal item categories', 'meal items category', 'menu categories', 'menu category', 'kitchen menu category', 'kitchen menu categories'],
  'meal item categories': ['meal items categories', 'meal item categories', 'meal items category', 'menu categories', 'menu category', 'kitchen menu category', 'kitchen menu categories'],
  'menu categories': ['meal items categories', 'meal item categories', 'meal items category', 'menu categories', 'menu category', 'kitchen menu category', 'kitchen menu categories'],
  'menu category': ['meal items categories', 'meal item categories', 'meal items category', 'menu categories', 'menu category', 'kitchen menu category', 'kitchen menu categories'],
  'kitchen menu category': ['meal items categories', 'meal item categories', 'meal items category', 'menu categories', 'menu category', 'kitchen menu category', 'kitchen menu categories'],
};

/**
 * Helper to safely retrieve user/auth payload containing userRights from any storage key.
 */
export const getStoredAuthOrUser = () => {
  let auth = getAuth();
  if (auth && (auth.userRights || auth.user?.userRights || auth.data?.userRights)) {
    return auth;
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    const keysToTry = ['userData', 'user', 'currentUser', 'authUser', 'authData', 'jaiswal-group-auth'];
    for (const k of keysToTry) {
      try {
        const item = localStorage.getItem(k);
        if (item) {
          const parsed = JSON.parse(item);
          if (parsed && (parsed.userRights || parsed.user?.userRights || parsed.data?.userRights)) {
            return parsed;
          }
        }
      } catch (_) { }
    }
  }

  return auth || null;
};

/**
 * Extracts and maps user rights from stored auth / user payload.
 */
export const getUserPermissions = (userOrAuth) => {
  const auth = userOrAuth || getStoredAuthOrUser() || {};
  const user = auth?.user || auth?.data || auth || {};

  const userTypeStr = String(
    user?.userType ||
    auth?.userType ||
    user?.role ||
    auth?.role ||
    user?.user_type ||
    ''
  ).toUpperCase().trim();

  const isAdmin =
    userTypeStr === 'ADMIN' ||
    userTypeStr === 'SUPER_ADMIN' ||
    userTypeStr === 'SUPERADMIN' ||
    userTypeStr.includes('ADMIN') ||
    user?.is_admin === true ||
    user?.isAdmin === true ||
    auth?.is_admin === true ||
    auth?.isAdmin === true;

  let rawUserRights =
    user?.userRights ||
    auth?.userRights ||
    auth?.data?.userRights ||
    auth?.user?.userRights;

  if (!rawUserRights && typeof window !== 'undefined' && window.localStorage) {
    const rightsKeys = ['userRights', 'rights', 'permissions', 'userData', 'jaiswal-group-auth', 'user'];
    for (const k of rightsKeys) {
      try {
        const item = localStorage.getItem(k);
        if (item) {
          const parsed = JSON.parse(item);
          if (Array.isArray(parsed)) {
            rawUserRights = parsed;
            break;
          } else if (Array.isArray(parsed?.userRights)) {
            rawUserRights = parsed.userRights;
            break;
          } else if (Array.isArray(parsed?.data?.userRights)) {
            rawUserRights = parsed.data.userRights;
            break;
          }
        }
      } catch (_) { }
    }
  }

  // Flatten nested module userRights into a lookup map
  const rightsMap = {};

  if (Array.isArray(rawUserRights)) {
    rawUserRights.forEach((moduleGroup) => {
      const pages = Array.isArray(moduleGroup?.userRights)
        ? moduleGroup.userRights
        : Array.isArray(moduleGroup?.pages)
          ? moduleGroup.pages
          : Array.isArray(moduleGroup?.userRightsPages)
            ? moduleGroup.userRightsPages
            : [];

      pages.forEach((page) => {
        const pageName = page?.pageName || page?.pagename || page?.name || page?.title;
        if (pageName) {
          const rawKey = String(pageName).trim();
          const lowerKey = rawKey.toLowerCase();

          const viewVal = page.view ?? page.isView ?? page.canView ?? page.viewRight ?? page.is_view;
          const addVal = page.add ?? page.isAdd ?? page.canAdd ?? page.addRight ?? page.is_add;
          const editVal = page.edit ?? page.isEdit ?? page.canEdit ?? page.editRight ?? page.is_edit;
          const deleteVal = page.delete ?? page.isDelete ?? page.canDelete ?? page.deleteRight ?? page.is_delete;
          const exportVal = page.export ?? page.isExport ?? page.canExport ?? page.exportRight ?? page.is_export;
          const approveVal = page.approve ?? page.isApprove ?? page.canApprove ?? page.approveRight ?? page.is_approve;

          const rightObj = {
            view: toBool(viewVal),
            add: toBool(addVal),
            edit: toBool(editVal),
            delete: toBool(deleteVal),
            export: toBool(exportVal),
            approve: toBool(approveVal),
            pageName: pageName,
            pageId: page.pageid ?? page.pageId ?? page.id,
            moduleId: moduleGroup.moduleId,
            moduleName: moduleGroup.moduleName,
          };

          const cleanKey = lowerKey.replace(/[\s-_]/g, '');

          rightsMap[rawKey] = rightObj;
          rightsMap[lowerKey] = rightObj;
          if (!rightsMap[cleanKey]) {
            rightsMap[cleanKey] = rightObj;
          }

          // Also populate known aliases into rightsMap so lookups by alias succeed immediately
          const aliases = PAGE_ALIASES[lowerKey] || PAGE_ALIASES[cleanKey];
          if (Array.isArray(aliases)) {
            aliases.forEach((alias) => {
              const aliasLower = String(alias).trim().toLowerCase();
              const aliasClean = aliasLower.replace(/[\s-_]/g, '');
              if (!rightsMap[aliasLower]) {
                rightsMap[aliasLower] = rightObj;
              }
              if (!rightsMap[aliasClean]) {
                rightsMap[aliasClean] = rightObj;
              }
            });
          }
        }
      });
    });
  }

  const getPageRights = (pageName) => {
    if (!pageName) {
      return { view: false, add: false, edit: false, delete: false, export: false, hasAccess: false };
    }

    const rawList = Array.isArray(pageName) ? pageName : [pageName];
    const checkList = [];
    rawList.forEach((item) => {
      if (!item) return;
      checkList.push(item);
      const lower = String(item).trim().toLowerCase();
      const clean = lower.replace(/[\s-_]/g, '');
      const aliases = PAGE_ALIASES[lower] || PAGE_ALIASES[clean];
      if (Array.isArray(aliases)) {
        aliases.forEach((a) => {
          if (!checkList.includes(a)) checkList.push(a);
        });
      }
    });

    for (const name of checkList) {
      const rawKey = String(name).trim();
      const lowerKey = rawKey.toLowerCase();
      const cleanKey = lowerKey.replace(/[\s-_]/g, '');
      const rights = rightsMap[rawKey] || rightsMap[lowerKey] || rightsMap[cleanKey];

      if (rights) {
        return {
          view: toBool(rights.view),
          add: toBool(rights.add),
          edit: toBool(rights.edit),
          delete: toBool(rights.delete),
          export: toBool(rights.export),
          approve: toBool(rights.approve),
          hasAccess: toBool(rights.view),
        };
      }
    }

    // Default permissions for Event Module (standalone app integration)
    const isEventRelated = checkList.some((item) => {
      const lk = String(item).trim().toLowerCase();
      if (lk.includes('asset audit')) return false;
      return (
        lk.includes('event') ||
        lk === 'events' ||
        lk === 'events list' ||
        lk === 'create event' ||
        lk === 'event calendar' ||
        lk === 'calendar' ||
        lk === 'event types' ||
        lk === 'inquiries' ||
        lk === 'event management'
      );
    });

    if (isEventRelated) {
      return { view: true, add: true, edit: true, delete: true, export: true, approve: true, hasAccess: true };
    }

    // If no explicit rights and user is Admin, grant full access
    if (isAdmin) {
      return { view: true, add: true, edit: true, delete: true, export: true, approve: true, hasAccess: true };
    }

    return { view: false, add: false, edit: false, delete: false, export: false, approve: false, hasAccess: false };
  };

  const hasPermission = (pageName, action = 'view') => {
    const rights = getPageRights(pageName);
    return Boolean(rights[action]);
  };

  return {
    isAdmin,
    rightsMap,
    getPageRights,
    hasPermission,
  };
};

/**
 * Filter menu items recursively based on user rights.
 */
export const filterMenuByPermissions = (menuItems, userOrAuth) => {
  if (!Array.isArray(menuItems)) return [];
  const { isAdmin, hasPermission } = getUserPermissions(userOrAuth);

  if (isAdmin) {
    return menuItems;
  }

  const filterItem = (item) => {
    // If item has children, filter recursively
    if (Array.isArray(item.children) && item.children.length > 0) {
      const visibleChildren = item.children
        .map(filterItem)
        .filter(Boolean);

      // If no visible children left, omit parent category/module
      if (visibleChildren.length === 0) {
        return null;
      }

      return {
        ...item,
        children: visibleChildren,
      };
    }

    // Leaf item — check view permission
    const pageTitle = item.title;
    if (!pageTitle) return null;

    if (hasPermission(pageTitle, 'view')) {
      return item;
    }

    return null;
  };

  return menuItems.map(filterItem).filter(Boolean);
};

/**
 * React hook for checking page-level permissions inside components.
 * 
 * @example
 * const { canAdd, canEdit, canDelete, canView, canApprove } = usePagePermissions('Types');
 */
export const usePagePermissions = (pageName) => {
  const depKey = Array.isArray(pageName) ? pageName.join('|') : String(pageName || '');
  return useMemo(() => {
    const auth = getStoredAuthOrUser();
    const { isAdmin, getPageRights } = getUserPermissions(auth);
    const rights = getPageRights(pageName);

    return {
      canView: Boolean(rights.view),
      canAdd: Boolean(rights.add),
      canEdit: Boolean(rights.edit),
      canDelete: Boolean(rights.delete),
      canExport: Boolean(rights.export),
      canApprove: Boolean(rights.approve),
      hasAccess: Boolean(rights.view),
      isAdmin,
      rights,
    };
  }, [depKey]);
};

/**
 * Helper component for conditional rendering based on permission.
 */
export const Can = ({ page, do: action = 'view', children, fallback = null }) => {
  const { hasPermission } = getUserPermissions();
  if (hasPermission(page, action)) {
    return children;
  }
  return fallback;
};
