import { useState, useMemo, useCallback } from 'react';

/**
 * Manages server-side sortBy and direction state synced with TanStack Table sorting.
 *
 * @param {Object} options
 * @param {string} [options.defaultSortBy='createdAt']
 * @param {'ASC'|'DESC'} [options.defaultDirection='DESC']
 * @param {Record<string, string>} [options.columnToField={}] Maps table column id -> API sortBy field
 */
export function useServerSort({
  defaultSortBy = 'createdAt',
  defaultDirection = 'DESC',
  columnToField = {},
} = {}) {
  const [sortBy, setSortBy] = useState(defaultSortBy);
  const [direction, setDirection] = useState(defaultDirection);

  const fieldToColumn = useMemo(() => {
    const map = {};
    Object.entries(columnToField).forEach(([colId, field]) => {
      map[field] = colId;
    });
    return map;
  }, [columnToField]);

  const sorting = useMemo(() => {
    const colId = fieldToColumn[sortBy];
    if (!colId) return [];
    return [{ id: colId, desc: direction === 'DESC' }];
  }, [fieldToColumn, sortBy, direction]);

  const onSortingChange = useCallback(
    (updater) => {
      const nextSorting = typeof updater === 'function' ? updater(sorting) : updater;
      const active = nextSorting?.[0];
      if (active && columnToField[active.id]) {
        setSortBy(columnToField[active.id]);
        setDirection(active.desc ? 'DESC' : 'ASC');
      } else {
        setSortBy(defaultSortBy);
        setDirection(defaultDirection);
      }
    },
    [sorting, columnToField, defaultSortBy, defaultDirection],
  );

  const handleSortByChange = useCallback(
    (nextSortBy) => {
      setSortBy(nextSortBy || defaultSortBy);
      if (!nextSortBy || nextSortBy === defaultSortBy) {
        setDirection(defaultDirection);
      }
    },
    [defaultSortBy, defaultDirection],
  );

  return {
    sortBy,
    setSortBy: handleSortByChange,
    direction,
    setDirection,
    sorting,
    onSortingChange,
  };
}
