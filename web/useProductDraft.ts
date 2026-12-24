import {useEffect,useRef,useState} from 'react';
import {api} from './api';
import {t} from './i18n';
export function useProductDraft(key:string,value:any,restore:(value:any)=>void,enabled=true){
 const [message,setMessage]=useState(t('Loading saved draft…')),[ready,setReady]=useState(false);const version=useRef<string|null>(null),chain=useRef(Promise.resolve()),stopped=useRef(false);const latest=useRef(value);latest.current=value;
 useEffect(()=>{if(!enabled)return;let active=true;api('/vendor/drafts/'+key).then(r=>{if(!active)return;version.current=r.version;if(r.data)restore(r.data);setReady(true);setMessage(t(r.data?'Saved draft restored.':'Changes will be saved automatically.'));}).catch(()=>{if(active){setMessage(t('Server draft unavailable. A copy is kept on this device.'));}});return()=>{active=false;};},[key,enabled]);
 useEffect(()=>{if(!enabled||!ready||stopped.current)return;setMessage(t('Saving draft…'));const timer=setTimeout(()=>{const data=latest.current;chain.current=chain.current.then(async()=>{if(stopped.current)return;const r=await api('/vendor/drafts/'+key,{version:version.current,data},'PUT');version.current=r.version;setMessage(t('Draft saved to your store. Publication requires Save listing.'));}).catch(e=>{stopped.current=true;setMessage(e.message+' '+t('A copy remains on this device.'));});},700);return()=>clearTimeout(timer);},[value,ready,key,enabled]);
 return {message,clear:async()=>{stopped.current=true;await chain.current;if(version.current)await api('/vendor/drafts/'+key,{version:version.current},'DELETE');}};
}
