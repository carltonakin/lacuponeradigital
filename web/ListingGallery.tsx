import {useRef, useState, type HTMLAttributes} from 'react';
import {ChevronLeft, ChevronRight, Play} from 'lucide-react';
import {localized, mediaPlaceholder, type GalleryMedia} from '../shared/website-model';
import {language, primaryLanguage, t} from './i18n';

export function ListingGallery({items, preferred, name, section}: {
  items: GalleryMedia[]; preferred?: string; name: string; section?: HTMLAttributes<HTMLDivElement>;
}) {
  const variant = items.find(item => item.storageKey === preferred);
  const slides: GalleryMedia[] = preferred && !variant
    ? [{id: preferred, storageKey: preferred, mediaType: 'image', position: -1, isCover: false, altText: {}, caption: {}}, ...items]
    : items;
  const cover = variant || (preferred ? slides[0] : slides.find(item => item.isCover)) || slides[0];
  const [selected, select] = useState(cover?.id);
  const index = Math.max(0, slides.findIndex(item => item.id === selected));
  const item = slides[index];
  const player = useRef<HTMLVideoElement>(null);
  const touch = useRef<{x: number; y: number} | null>(null);
  function show(next: number) {
    if (!slides.length) return;
    player.current?.pause();
    select(slides[(next + slides.length) % slides.length].id);
  }
  const caption = localized(item?.caption, language, primaryLanguage);
  const alt = localized(item?.altText, language, primaryLanguage, name);
  return <div {...section} className="product-gallery" role="region" aria-label={t('Listing gallery')} tabIndex={slides.length > 1 ? 0 : undefined}
    onKeyDown={event => {
      if (event.target !== event.currentTarget) return;
      const destination = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: slides.length - 1}[event.key];
      if (destination !== undefined) {event.preventDefault(); show(destination);}
    }}>
    <div className="detail-photo"
      onTouchStart={event => {
        const target = event.target as HTMLElement;
        const {clientX, clientY} = event.touches[0];
        const video = target.closest('video');
        if (target.closest('button') || video && clientY > video.getBoundingClientRect().bottom - 56) return;
        touch.current = {x: clientX, y: clientY};
      }}
      onTouchEnd={event => {
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(index + (dx > 0 ? -1 : 1));
      }}
      onTouchCancel={() => {touch.current = null;}}>
      {item?.mediaType === 'video'
        ? <video key={item.id} ref={player} src={item.storageKey} poster={item.poster || mediaPlaceholder}
            controls playsInline preload="metadata" aria-label={alt}/>
        : <img src={item?.storageKey || mediaPlaceholder} alt={alt}/>}
      {slides.length > 1 && <div className="gallery-pagination">
        <button type="button" aria-label={t('Previous media')} onClick={() => show(index - 1)}><ChevronLeft size={20}/></button>
        <button type="button" aria-label={t('Next media')} onClick={() => show(index + 1)}><ChevronRight size={20}/></button>
      </div>}
    </div>
    {caption && <p className="gallery-caption">{caption}</p>}
    {slides.length > 1 && <div className="gallery-thumbnails" aria-label={t('Listing gallery')}>
      {slides.map((slide, position) => <button key={slide.id} type="button" aria-pressed={position === index}
        aria-label={t(slide.mediaType === 'video' ? 'Show video {0}' : 'Show photo {0}', position + 1)}
        onClick={() => show(position)}>
        <img src={slide.mediaType === 'video' ? slide.poster || mediaPlaceholder : slide.storageKey} alt="" loading="lazy"/>
        {slide.mediaType === 'video' && <Play className="gallery-video-indicator" size={22} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>;
}
