import {z} from 'zod';

export const defaultHomepageBannerSettings={
  autoplay:true,
  loop:true,
  displayDurationSeconds:6,
  transitionDurationMs:800,
  transitionEffect:'fade' as const,
};

export const homepageImage=z.string().max(1000).refine(value=>value.startsWith('/media/')||/^https:\/\/(images\.unsplash\.com|images\.pexels\.com)\//.test(value),'Use an uploaded image or an approved image source.');
const destination=z.string().regex(/^\/(?!\/)[a-zA-Z0-9/?=&_%#.-]*$/).max(500);

export const homepageBannerUpdateSchema=z.object({
  settings:z.object({
    autoplay:z.boolean(),
    loop:z.boolean(),
    displayDurationSeconds:z.number().int().min(2).max(60),
    transitionDurationMs:z.number().int().min(100).max(2000),
    transitionEffect:z.enum(['fade','none']),
  }),
  slides:z.array(z.object({
    id:z.uuid(),
    title:z.string().trim().min(1).max(180),
    image:homepageImage,
    mobileImage:homepageImage.optional().or(z.literal('')),
    alt:z.string().trim().min(1).max(200),
    href:destination,
    active:z.boolean(),
    durationSeconds:z.number().int().min(2).max(60).nullable(),
    zoomEffect:z.enum(['zoom_in','zoom_out','none']),
    zoomScale:z.number().min(1).max(1.25),
    startsAt:z.iso.datetime().nullable(),
    endsAt:z.iso.datetime().nullable(),
  })).max(50),
}).superRefine((value,ctx)=>{
  if(value.settings.transitionDurationMs>=value.settings.displayDurationSeconds*1000)ctx.addIssue({code:'custom',path:['settings','transitionDurationMs'],message:'Transition duration must be shorter than the slide duration.'});
  const ids=new Set<string>();
  value.slides.forEach((slide,index)=>{
    if(ids.has(slide.id))ctx.addIssue({code:'custom',path:['slides',index,'id'],message:'Slide identifiers must be unique.'});
    ids.add(slide.id);
    if(slide.durationSeconds&&value.settings.transitionDurationMs>=slide.durationSeconds*1000)ctx.addIssue({code:'custom',path:['slides',index,'durationSeconds'],message:'Transition duration must be shorter than this slide duration.'});
    if(slide.startsAt&&slide.endsAt&&slide.startsAt>=slide.endsAt)ctx.addIssue({code:'custom',path:['slides',index,'endsAt'],message:'End must follow start.'});
  });
});

export function normalizeHomepageBannerSettings(row:any){
  return row?{
    autoplay:!!row.autoplay,
    loop:!!row.loop,
    displayDurationSeconds:Number(row.displayDurationSeconds),
    transitionDurationMs:Number(row.transitionDurationMs),
    transitionEffect:row.transitionEffect==='none'?'none':'fade',
  }:{...defaultHomepageBannerSettings};
}
