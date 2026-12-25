import {useRef, useState} from 'react';
import {Upload} from 'lucide-react';
import {galleryCover, locales, orderedGallery, type GalleryMedia} from '../shared/website-model';
import {csrf,inInventoryFrame} from './api';
import {t} from './i18n';
import {websiteMediaLimits} from './website-view';

export const imageAccept = 'image/jpeg,image/png,image/webp';
const mediaAccept = imageAccept + ',video/mp4,video/webm';
type UploadResult = {path: string; mediaType: GalleryMedia['mediaType']};
type UploadTask = {id: string; file: File; replace?: string; poster?: string; progress: number; error?: string};

export function uploadGalleryFile(path: string, file: File, progress: (value: number) => void, csrfToken=csrf) {
  return new Promise<UploadResult>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api' + path);
    request.setRequestHeader('X-CSRF-Token', csrfToken);
    if (path==='/inventory/listing-media'&&inInventoryFrame()) request.setRequestHeader('X-Inventory-Embed','1');
    request.responseType = 'json';
    request.timeout = 5 * 60 * 1000;
    request.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && request.response?.storageKey) {
        resolve({path: request.response.storageKey, mediaType: request.response.mediaType});
      }
      else reject(new Error(t(request.response?.error || 'Upload failed. Please try again.')));
    };
    request.onerror = request.ontimeout = () => reject(new Error(t('Upload failed. Please try again.')));
    const form = new FormData();
    form.set('file', file);
    request.send(form);
  });
}

export function ListingMediaEditor({items, onChange, onBusy, uploadPath='/vendor/listing-media', csrfToken, showTranslations=true}: {
  items: GalleryMedia[]; onChange: (items: GalleryMedia[], replaced?: {from: string; to: string}) => void;
  onBusy: (busy: boolean) => void;
  uploadPath?:string;csrfToken?:string;showTranslations?:boolean;
}) {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const current = useRef(items);
  current.current = items;
  const limits = websiteMediaLimits();
  const editLocales = showTranslations ? locales : [locales[0]];
  function update(items: GalleryMedia[], replaced?: {from: string; to: string}) {
    current.current = orderedGallery(items);
    onChange(current.current, replaced);
  }
  async function run(batch: UploadTask[]) {
    if (!batch.length || active.current) return;
    setMessage('');
    if (current.current.length + batch.filter(task => !task.replace && !task.poster).length > limits.count) {
      setMessage(t('Add up to {0} gallery files.', limits.count));
      return;
    }
    active.current = true;
    setBusy(true);
    onBusy(true);
    const ids = new Set(batch.map(task => task.id));
    setTasks(previous => [...previous.filter(task => !ids.has(task.id)), ...batch]);
    const patchTask = (id: string, patch: Partial<UploadTask>) => setTasks(previous => previous.map(task => task.id === id ? {...task, ...patch} : task));
    try {
      for (const task of batch) {
        try {
          const result = await uploadGalleryFile(uploadPath, task.file, progress => patchTask(task.id, {progress}), csrfToken);
          if (task.poster) {
            update(current.current.map(item => item.id === task.poster ? {...item, poster: result.path} : item));
          } else if (task.replace) {
            const existing = current.current.find(item => item.id === task.replace);
            if (existing) update(current.current.map(item => item === existing
              ? {...item, storageKey: result.path, mediaType: result.mediaType, poster: null} : item),
            {from: existing.storageKey, to: result.mediaType === 'image' ? result.path : ''});
          } else {
            update([...current.current, {id: task.id, storageKey: result.path, mediaType: result.mediaType,
              position: current.current.length, isCover: false, altText: {}, caption: {}}]);
          }
          setTasks(previous => previous.filter(other => other.id !== task.id));
        } catch (error) {patchTask(task.id, {error: (error as Error).message});}
      }
    } finally {
      active.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  function queue(files: File[], replace?: string, poster?: string) {
    void run(files.map(file => ({id: crypto.randomUUID(), file, replace, poster, progress: 0})));
  }
  function move(index: number, offset: number) {
    const next = [...items];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    update(next);
  }
  return <div className="listing-media-editor">
    <h3>{t('Photos and videos')}</h3>
    <label className="image-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      queue(Array.from(event.dataTransfer.files));
    }}>
      <Upload size={26}/><strong>{t('Add photos and videos')}</strong>
      <small>{t('Up to {0} files. JPEG, PNG or WebP up to {1} MB. MP4 or WebM up to {2} MB.', limits.count, limits.imageMB, limits.videoMB)}</small>
      <input type="file" multiple accept={mediaAccept} disabled={busy} aria-label={t('Upload listing media')}
        onChange={event => {queue(Array.from(event.target.files || [])); event.target.value = '';}}/>
    </label>
    {message && <p className="error" role="alert">{message}</p>}
    {tasks.length > 0 && <ul className="media-upload-queue" aria-live="polite">{tasks.map(task => <li key={task.id}>
      <span>{task.file.name}</span>
      {task.error ? <><p className="error">{task.error}</p><div className="button-row">
        <button type="button" disabled={busy} className="text-link" onClick={() => void run([{...task, error: undefined, progress: 0}])}>{t('Retry')}</button>
        <button type="button" className="text-link" onClick={() => setTasks(previous => previous.filter(other => other.id !== task.id))}>{t('Remove')}</button>
      </div></> : <progress value={task.progress} max={100} aria-label={task.file.name}/>}
    </li>)}</ul>}
    {items.length > 0 && <ol className="listing-media-list">{items.map((item, index) => <li key={item.id}>
      <img src={galleryCover([item])} alt={t(item.mediaType === 'video' ? 'Video {0}' : 'Listing photo {0}', index + 1)}/>
      <div>
        <strong>{t(item.mediaType === 'video' ? 'Video {0}' : 'Listing photo {0}', index + 1)}{item.isCover && <> · {t('Cover')}</>}</strong>
        <div className="button-row">
          <button type="button" className="text-link" disabled={busy || index === 0} onClick={() => move(index, -1)}>{t('Move up')}</button>
          <button type="button" className="text-link" disabled={busy || index === items.length - 1} onClick={() => move(index, 1)}>{t('Move down')}</button>
          {!item.isCover && <button type="button" className="text-link" disabled={busy}
            onClick={() => update(items.map(other => ({...other, isCover: other.id === item.id})))}>{t('Make cover')}</button>}
          <button type="button" className="text-link" disabled={busy} onClick={() => update(items.filter(other => other.id !== item.id),
            item.mediaType === 'image' ? {from: item.storageKey, to: ''} : undefined)}>{t('Remove')}</button>
        </div>
        <details onToggle={event => {
          if (!event.currentTarget.open) event.currentTarget.querySelector('video')?.pause();
        }}><summary>{t('Media details')}</summary>
          {item.mediaType === 'video' && <video className="listing-media-preview" src={item.storageKey}
            poster={item.poster || undefined} controls playsInline preload="none"
            aria-label={t('Preview video {0}', index + 1)}/>}
          <label className="field"><span>{t('Replace file')}</span><input type="file" disabled={busy} accept={mediaAccept}
            onChange={event => {queue(Array.from(event.target.files || []), item.id); event.target.value = '';}}/></label>
          {item.mediaType === 'video' && <label className="field"><span>{t('Video poster')}</span><input type="file" disabled={busy} accept={imageAccept}
            onChange={event => {queue(Array.from(event.target.files || []), undefined, item.id); event.target.value = '';}}/></label>}
          {editLocales.map(locale => <div className="field-pair" key={locale}>
            {(['altText', 'caption'] as const).map(field => <label className="field" key={field}>
              <span>{t(field === 'altText' ? 'Alternative text' : 'Caption')}{showTranslations && ` (${locale.toUpperCase()})`}</span>
              <input lang={locale} value={item[field][locale] || ''} maxLength={field === 'altText' ? 300 : 500}
                onChange={event => update(items.map(other => other.id === item.id
                  ? {...other, [field]: {...item[field], [locale]: event.target.value}} : other))}/>
            </label>)}
          </div>)}
        </details>
      </div>
    </li>)}</ol>}
  </div>;
}
