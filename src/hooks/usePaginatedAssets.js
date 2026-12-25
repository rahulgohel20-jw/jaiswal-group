import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAllActiveWithSearchPaginated, getAssetById } from '@/services/apiServices';

export const formatAssetOptionLabel = (asset) => {
  if (!asset) return '';
  const code = asset.assetCode || asset.code || '';
  const name = asset.itemName || asset.assetName || asset.name || `Asset #${asset.id}`;
  return code ? `${code} — ${name}` : name;
};

/**
 * Shared hook for paginated + server-searchable asset dropdowns using
 * GET /assets/getallactive-with-search/page (`getAllActiveWithSearchPaginated`).
 */
export function usePaginatedAssets({
  pageSize = 20,
  debounceMs = 350,
  selectedAssetId = '',
} = {}) {
  const [assets, setAssets] = useState([]);
  const [pinnedAsset, setPinnedAsset] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const searchRef = useRef('');
  const searchTimerRef = useRef(null);
  const reqSeqRef = useRef(0);
  const assetCacheRef = useRef(new Map());

  const fetchPage = useCallback(
    async (pageToFetch = 0, query = '', append = false) => {
      if (append && loadingMoreRef.current) return;
      const reqSeq = ++reqSeqRef.current;

      if (append) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const res = await getAllActiveWithSearchPaginated({
          page: pageToFetch,
          size: pageSize,
          search: query.trim() || undefined,
        });

        if (reqSeq !== reqSeqRef.current) return;

        const pageData = res?.data?.data ?? res?.data ?? {};
        const content = Array.isArray(pageData?.content)
          ? pageData.content
          : Array.isArray(pageData)
            ? pageData
            : [];
        const totalPages = Number(pageData?.totalPages ?? 0);
        const isLast =
          pageData?.last !== undefined
            ? Boolean(pageData.last)
            : totalPages > 0
              ? pageToFetch + 1 >= totalPages
              : content.length < pageSize;

        content.forEach((item) => {
          if (item?.id != null) {
            assetCacheRef.current.set(String(item.id), item);
          }
        });

        setAssets((prev) => {
          if (!append) return content;
          const seen = new Set(prev.map((a) => String(a.id)));
          const next = content.filter((a) => !seen.has(String(a.id)));
          return [...prev, ...next];
        });

        pageRef.current = pageToFetch;
        hasMoreRef.current = !isLast;
        setHasMore(!isLast);
      } catch (err) {
        if (reqSeq === reqSeqRef.current) {
          console.error('Failed to load paginated assets:', err);
          if (!append) {
            setAssets([]);
            hasMoreRef.current = false;
            setHasMore(false);
          }
        }
      } finally {
        if (reqSeq === reqSeqRef.current) {
          setLoading(false);
        }
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    },
    [pageSize]
  );

  useEffect(() => {
    fetchPage(0, searchQuery, false);
  }, [fetchPage, searchQuery]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  // Ensure an already-selected asset (e.g. in edit mode) stays resolvable for its label
  useEffect(() => {
    const idStr = selectedAssetId ? String(selectedAssetId).trim() : '';
    if (!idStr || idStr === '0') {
      setPinnedAsset(null);
      return;
    }

    const cached = assetCacheRef.current.get(idStr);
    if (cached) {
      setPinnedAsset(cached);
      return;
    }

    let cancelled = false;
    getAssetById(idStr)
      .then((res) => {
        if (cancelled) return;
        const asset = res?.data?.data ?? res?.data ?? null;
        if (asset && asset.id != null) {
          assetCacheRef.current.set(String(asset.id), asset);
          setPinnedAsset(asset);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [selectedAssetId]);

  const handleSearch = useCallback(
    (term) => {
      const trimmed = (term ?? '').trim();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (trimmed === searchRef.current) return;
      searchTimerRef.current = setTimeout(() => {
        searchRef.current = trimmed;
        setSearchQuery(trimmed);
      }, debounceMs);
    },
    [debounceMs]
  );

  const handleLoadMore = useCallback(() => {
    if (hasMoreRef.current && !loadingMoreRef.current && !loading) {
      fetchPage(pageRef.current + 1, searchRef.current, true);
    }
  }, [fetchPage, loading]);

  const assetOptions = useMemo(() => {
    const list = [];
    const seen = new Set();

    if (
      pinnedAsset &&
      pinnedAsset.id != null &&
      selectedAssetId &&
      String(pinnedAsset.id) === String(selectedAssetId) &&
      !assets.some((a) => String(a.id) === String(pinnedAsset.id))
    ) {
      seen.add(String(pinnedAsset.id));
      list.push({
        value: String(pinnedAsset.id),
        label: formatAssetOptionLabel(pinnedAsset),
      });
    }

    (assets ?? []).forEach((asset) => {
      if (asset?.id == null) return;
      const key = String(asset.id);
      if (seen.has(key)) return;
      seen.add(key);
      list.push({
        value: key,
        label: formatAssetOptionLabel(asset),
      });
    });

    return list;
  }, [assets, pinnedAsset, selectedAssetId]);

  return {
    assets,
    assetOptions,
    loading,
    loadingMore,
    hasMore,
    handleSearch,
    handleLoadMore,
  };
}
