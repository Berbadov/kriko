import { useEffect, useRef, useState } from 'react';
import { CURRENCIES } from '@engine/currency';

import { deleteVaultItem, listVault, loadPhoto, savePhoto, saveVaultItem, vaultId, type VaultItem } from '../storage/vault';
import { Bag } from './Bag';

function VaultPhoto(props: { photoId?: string; updatedAt: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!props.photoId) {
      setUrl('');
      return;
    }
    let alive = true;
    let objectUrl = '';
    void loadPhoto(props.photoId).then((blob) => {
      if (!blob) return;
      const nextUrl = URL.createObjectURL(blob);
      if (!alive) {
        URL.revokeObjectURL(nextUrl);
        return;
      }
      objectUrl = nextUrl;
      setUrl(nextUrl);
    }).catch(() => undefined);
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [props.photoId, props.updatedAt]);
  if (!url) return null;
  return <img src={url} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 10, flex: 'none' }} />;
}

export function VaultView(props: { language: 'en' | 'tr'; defaultCurrency?: string }) {
  const tr = props.language === 'tr';
  const fallbackCurrency = props.defaultCurrency || (tr ? 'TRY' : 'EUR');
  const [items, setItems] = useState<VaultItem[]>([]);
  const [editing, setEditing] = useState<VaultItem | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState(fallbackCurrency);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = () => void listVault().then(setItems);
  useEffect(load, []);

  const reset = () => {
    setEditing(null);
    setName('');
    setNote('');
    setPrice('');
    setCurrency(fallbackCurrency);
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const startEdit = (item: VaultItem) => {
    setEditing(item);
    setName(item.name);
    setNote(item.note);
    setPrice(item.price);
    setCurrency(item.currency || fallbackCurrency);
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const save = async () => {
    setError('');
    if (!name.trim()) {
      setError(tr ? 'Bir ad gerekli.' : 'A name is required.');
      return;
    }
    try {
      const id = editing?.id ?? vaultId();
      let photoId = editing?.photoId;
      if (file) {
        photoId = `photo-${id}`;
        await savePhoto(photoId, file);
      }
      await saveVaultItem({
        id,
        name: name.trim(),
        note: note.trim(),
        price: price.trim(),
        currency,
        ...(photoId ? { photoId } : {}),
        updatedAt: Date.now(),
      });
      reset();
      load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (tr ? 'Kaydedilemedi.' : 'Could not save.'));
    }
  };

  return (
    <main className="screen">
      <div className="spread">
        <h1 className="screen-title">{tr ? 'Eşyaların' : 'Your things'}</h1>
        <span className="faint">{items.length} {tr ? 'eşya' : items.length === 1 ? 'item' : 'items'}</span>
      </div>
      <p className="screen-sub">
        {tr ? 'Aldığın ürünler, fiyatları, fişleri ve notların. Hepsi bu tarayıcıda.' : 'What you bought, its price, receipts and notes. All in this browser.'}
      </p>

      <section className="card stack">
        <span className="label">{editing ? (tr ? 'Düzenle' : 'Edit') : (tr ? 'Ekle' : 'Add')}</span>
        <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder={tr ? 'Ürün adı' : 'Product name'} aria-label={tr ? 'Ürün adı' : 'Product name'} />
        <div className="row">
          <input className="input grow" value={price} onChange={(event) => setPrice(event.target.value)} placeholder={tr ? 'Fiyat' : 'Price'} aria-label={tr ? 'Fiyat' : 'Price'} inputMode="decimal" />
          <select className="select" style={{ width: 96 }} value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label={tr ? 'Para birimi' : 'Currency'}>
            {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </div>
        <label className="field">
          <span>{tr ? 'Fotoğraf (isteğe bağlı)' : 'Photo (optional)'}</span>
          <input ref={fileRef} type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} aria-label={tr ? 'Fotoğraf' : 'Photo'} />
        </label>
        <textarea className="textarea" value={note} onChange={(event) => setNote(event.target.value)} placeholder={tr ? 'Not, garanti bitişi, fiş numarası…' : 'Note, warranty end, receipt number…'} aria-label={tr ? 'Not' : 'Note'} />
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button type="button" className="button" onClick={() => void save()}>{tr ? 'Kaydet' : 'Save'}</button>
          {editing && <button type="button" className="button ghost" onClick={reset}>{tr ? 'Vazgeç' : 'Cancel'}</button>}
        </div>
      </section>

      {!items.length ? (
        <div className="empty empty-bag"><Bag mood="sleep" size={48} />{tr ? 'Henüz bir eşya yok.' : 'Nothing in the vault yet.'}</div>
      ) : (
        <div className="card list">
          {items.map((item) => {
            const amount = item.price ? [item.price, item.currency].filter(Boolean).join(' ') : '';
            const subtitle = [amount, item.note].filter(Boolean).join(' · ');
            return (
              <div className="watch-row" key={item.id}>
                <VaultPhoto photoId={item.photoId} updatedAt={item.updatedAt} />
                <div className="grow stack" style={{ gap: 3 }}>
                  <span className="title">{item.name}</span>
                  {subtitle && <span className="sub">{subtitle}</span>}
                  <span className="faint">{new Date(item.updatedAt).toLocaleDateString(tr ? 'tr-TR' : 'en-GB')}</span>
                </div>
                <div className="watch-actions">
                  <button type="button" className="button ghost small" onClick={() => startEdit(item)}>{tr ? 'Düzenle' : 'Edit'}</button>
                  <button type="button" className="button ghost small" onClick={() => void deleteVaultItem(item).then(load)}>{tr ? 'Sil' : 'Delete'}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
