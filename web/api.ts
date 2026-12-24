import {numberLocale, t} from './i18n';

export let csrf='';
export function setCsrf(value:string){csrf=value;}
export const inInventoryFrame=()=>window.self!==window.top;
export async function api(path:string,body?:unknown,method?:string,headers:Record<string,string>={}){
 const form=body instanceof FormData;
 const response=await fetch(`/api${path}`,{method:method||(body===undefined?'GET':'POST'),headers:{...(!form?{'Content-Type':'application/json'}:{}),'X-CSRF-Token':csrf,...headers},body:body===undefined?undefined:form?body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw new Error(t(data.error||'Something went wrong. Please try again.'));return data;
}
export const money=(value:string|number,currency='USD')=>new Intl.NumberFormat(numberLocale,{style:'currency',currency}).format(Number(value||0));
export async function downloadOrderFile(path: string, filename: string, headers: Record<string,string>) {
 const response = await fetch(`/api${path}`, {headers});
 if (!response.ok) {
  const error = await response.json().catch(() => null);
  throw new Error(t(error?.error || 'This download is unavailable.'));
 }
 const url = URL.createObjectURL(await response.blob());
 const link = document.createElement('a');
 link.href = url;
 link.download = filename;
 link.click();
 setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function go(path:string){history.pushState({},'',path);window.dispatchEvent(new PopStateEvent('popstate'));window.scrollTo({top:0,behavior:'instant'});}
