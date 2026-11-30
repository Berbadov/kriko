import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

import AsyncStorage, { clear } from '../src/storage/async-storage';

describe('AsyncStorage shim', () => {
  beforeEach(async () => {
    await clear();
  });

  it('stores, reads and removes strings', async () => {
    expect(await AsyncStorage.getItem('a')).toBeNull();
    await AsyncStorage.setItem('a', '{"x":1}');
    expect(await AsyncStorage.getItem('a')).toBe('{"x":1}');
    expect(await AsyncStorage.getAllKeys()).toEqual(['a']);
    await AsyncStorage.removeItem('a');
    expect(await AsyncStorage.getItem('a')).toBeNull();
  });

  it('merges JSON objects and keeps the newest value', async () => {
    await AsyncStorage.setItem('shelf', JSON.stringify({ a: 1, b: 2 }));
    await AsyncStorage.mergeItem('shelf', JSON.stringify({ b: 3, c: 4 }));
    expect(JSON.parse((await AsyncStorage.getItem('shelf')) || '{}')).toEqual({ a: 1, b: 3, c: 4 });
  });

  it('reads and removes many keys at once', async () => {
    await AsyncStorage.multiSet([['a', '1'], ['b', '2']]);
    expect(await AsyncStorage.multiGet(['a', 'b', 'c'])).toEqual([['a', '1'], ['b', '2'], ['c', null]]);
    await AsyncStorage.multiRemove(['a', 'b']);
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
