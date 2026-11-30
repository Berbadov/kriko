import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

import { loadCompareItems, type CompareItem } from '../compare/store';

export function useCompareItems(): [CompareItem[], (items: CompareItem[]) => void] {
  const [items, setItems] = useState<CompareItem[]>([]);
  useEffect(() => {
    void loadCompareItems().then(setItems);
    const onStorage = (changes: Record<string, unknown>, area: string) => {
      if (area !== 'local' || !changes['kriko.compare.items.v1']) return;
      void loadCompareItems().then(setItems);
    };
    browser.storage.onChanged.addListener(onStorage);
    return () => browser.storage.onChanged.removeListener(onStorage);
  }, []);
  return [items, setItems];
}
