export const RAW_MATERIAL_PAGE_SIZE = 20;
export const RAW_MATERIAL_SEARCH_DEBOUNCE_MS = 500;

/**
 * Extracts raw material list items and whether more pages exist from a `/rawmaterial/getall` response.
 */
export const extractRawMaterialPage = (res, page = 1, pageSize = RAW_MATERIAL_PAGE_SIZE) => {
  const responseData = res?.data?.data ?? res?.data ?? {};
  const rawList =
    responseData?.['Raw Material Details'] ??
    responseData?.content ??
    responseData?.list ??
    res?.data?.['Raw Material Details'] ??
    (Array.isArray(responseData) ? responseData : []);
  const items = Array.isArray(rawList) ? rawList : [];

  const totalPages = Number(responseData?.totalPages ?? 0);
  const totalItems = Number(
    responseData?.totalItems ??
    responseData?.totalCount ??
    responseData?.totalElements ??
    0
  );

  let hasMore = false;
  if (totalPages > 0) {
    hasMore = page < totalPages;
  } else if (totalItems > 0) {
    hasMore = page * pageSize < totalItems;
  } else {
    hasMore = items.length >= pageSize;
  }

  return { items, hasMore, totalItems, totalPages };
};

/**
 * Merges a paginated batch of items with previously loaded items, preserving order and avoiding duplicates.
 */
export const mergePaginatedItems = (
  prevItems = [],
  nextItems = [],
  page = 1,
  getKey = (item) => String(item?.id)
) => {
  const seen = new Set();
  if (page <= 1) {
    const deduped = [];
    for (const item of nextItems) {
      const key = getKey(item);
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(item);
      }
    }
    return deduped;
  }

  const merged = [];
  for (const item of prevItems) {
    const key = getKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  for (const item of nextItems) {
    const key = getKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
};
