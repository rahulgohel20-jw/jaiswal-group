export const PROPOSAL_MASTER_ROUTES = [
  '/proposal/man-power-master',
  '/proposal/cost-type-master',
  '/proposal/segment-master',
  '/proposal/proposal-type-master',
  '/proposal/proposal-type',
];

export const PRODUCTION_MASTER_ROUTES = [
  '/production/meal-type-master',
  '/production/meal-structure-master',
  '/production/meal-structure/',
];

export const isProposalMasterPath = (pathname) =>
  PROPOSAL_MASTER_ROUTES.some((prefix) => pathname.startsWith(prefix));

export const isProductionMasterPath = (pathname) =>
  PRODUCTION_MASTER_ROUTES.some((prefix) => pathname.startsWith(prefix));

export const getProposalMasterActivePath = (pathname) => {
  if (pathname.startsWith('/proposal/segment-master') || pathname.startsWith('/proposal/proposal-type')) {
    return '/proposal/segment-master';
  }
  return pathname;
};

export const getProductionMasterActivePath = (pathname) => {
  if (pathname.startsWith('/production/meal-structure/')) {
    return '/production/meal-structure-master';
  }
  return pathname;
};

export const matchProposalMasterPath = (pathname, path) => {
  if (!isProposalMasterPath(pathname)) return null;
  if (path === '/proposal' || path === '/proposals') return false;
  if (
    (pathname.startsWith('/proposal/segment-master') || pathname.startsWith('/proposal/proposal-type')) &&
    path === '/proposal/segment-master'
  ) {
    return true;
  }
  return null;
};

export const matchProductionMasterPath = (pathname, path) => {
  if (!isProductionMasterPath(pathname)) return null;
  if (
    pathname.startsWith('/production/meal-structure/') &&
    path === '/production/meal-structure-master'
  ) {
    return true;
  }
  return null;
};

export const useMenu = (pathname) => {
  const isVendorPriceApproval =
    pathname.startsWith('/material/vendor-price-approval') ||
    pathname.startsWith('/material/vendor-price-association/approve') ||
    pathname.startsWith('/material/vendor-price-association/view');

  const isActive = (path) => {
    const proposalMasterMatch = matchProposalMasterPath(pathname, path);
    if (proposalMasterMatch !== null) {
      return proposalMasterMatch;
    }
    const productionMasterMatch = matchProductionMasterPath(pathname, path);
    if (productionMasterMatch !== null) {
      return productionMasterMatch;
    }
    if (isVendorPriceApproval) {
      if (path === '/material/vendor-price-approval') return true;
      if (path === '/material/vendor-price-association') return false;
    }
    if (pathname.startsWith('/vendors/vendor-approval')) {
      if (path === '/vendors/vendor-approval') return true;
      if (path === '/vendors') return false;
    }
    if (pathname.startsWith('/vendors/deductee-type')) {
      if (path === '/vendors/deductee-type') return true;
      if (path === '/vendors') return false;
    }
    if (path && path === '/') {
      return path === pathname;
    } else {
      return !!path && pathname.startsWith(path);
    }
  };

  const hasActiveChild = (children) => {
    if (!children || !Array.isArray(children)) return false;
    return children.some(
      (child) =>
        (child.path && isActive(child.path)) ||
        (child.children && hasActiveChild(child.children)),
    );
  };

  const isItemActive = (item) => {
    return (
      (item.path ? isActive(item.path) : false) ||
      (item.children ? hasActiveChild(item.children) : false)
    );
  };

  const getCurrentItem = (items) => {
    for (const item of items) {
      if (item.path && isActive(item.path)) {
        if (item.children && item.children.length > 0) {
          const childMatch = getCurrentItem(item.children);
          return childMatch || item;
        }
        return item;
      }
      if (item.children && item.children.length > 0) {
        const childMatch = getCurrentItem(item.children);
        if (childMatch) {
          return childMatch;
        }
      }
    }
    return undefined;
  };

  const getBreadcrumb = (items) => {
    const findBreadcrumb = (nodes, breadcrumb = []) => {
      for (const item of nodes) {
        const currentBreadcrumb = [...breadcrumb, item];

        // Check if this item is active
        if (item.path && isActive(item.path)) {
          return currentBreadcrumb; // Return the breadcrumb up to this point
        }

        // If item has children, recurse and check them
        if (item.children && item.children.length > 0) {
          const childBreadcrumb = findBreadcrumb(
            item.children,
            currentBreadcrumb,
          );
          if (childBreadcrumb.length > currentBreadcrumb.length) {
            return childBreadcrumb; // Return the deeper breadcrumb if found
          }
        }
      }
      return breadcrumb; // Return current breadcrumb if no match found
    };

    const breadcrumb = findBreadcrumb(items);
    return breadcrumb.length > 0 ? breadcrumb : [];
  };

  const getChildren = (items, level) => {
    const hasActiveChildAtLevel = (items) => {
      for (const item of items) {
        if (
          (item.path &&
            (item.path === pathname ||
              (item.path !== '/' &&
                item.path !== '' &&
                pathname.startsWith(item.path)))) ||
          (item.children && hasActiveChildAtLevel(item.children))
        ) {
          return true;
        }
      }
      return false;
    };

    const findChildren = (items, targetLevel, currentLevel = 0) => {
      for (const item of items) {
        if (item.children) {
          if (
            targetLevel === currentLevel &&
            hasActiveChildAtLevel(item.children)
          ) {
            return item.children;
          }
          const children = findChildren(
            item.children,
            targetLevel,
            currentLevel + 1,
          );
          if (children) {
            return children;
          }
        } else if (
          targetLevel === currentLevel &&
          item.path &&
          (item.path === pathname ||
            (item.path !== '/' &&
              item.path !== '' &&
              pathname.startsWith(item.path)))
        ) {
          return items;
        }
      }
      return null;
    };

    return findChildren(items, level);
  };

  return {
    isActive,
    hasActiveChild,
    isItemActive,
    getCurrentItem,
    getBreadcrumb,
    getChildren,
  };
};
