import {useState,type FormEvent} from 'react';
import {api} from './api';
import {t} from './i18n';

export function CodeInput({value,onChange}:{value:string;onChange:(code:string)=>void}) {
  return <input aria-label={t('6-digit sign-in code')} type="text" inputMode="numeric" autoComplete="one-time-code"
    pattern="[0-9]{6}" maxLength={6} value={value} required onChange={event=>onChange(event.target.value.replace(/[^0-9]/g,''))}/>;
}

export function AccountCodeForm({onSignedIn,onPassword}:{onSignedIn:()=>Promise<void>;onPassword:()=>void}) {
  const [email,setEmail]=useState(''),[requestId,setRequestId]=useState(''),[code,setCode]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');

  async function sendCode() {
    setBusy(true);setMessage('');setError('');
    try {
      const result=await api('/auth/code/request',{email});
      setRequestId(result.requestId);setCode('');setMessage(t(result.message));
    } catch (caught) {setError((caught as Error).message);}
    finally {setBusy(false);}
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestId) {await sendCode();return;}
    setBusy(true);setError('');
    try {
      await api('/auth/code/verify',{requestId,code});
      await onSignedIn();
    } catch (caught) {setError((caught as Error).message);}
    finally {setBusy(false);}
  }

  return <>
    {error&&<div className="error" role="alert">{error}</div>}
    {message&&<p className="muted" role="status">{message}</p>}
    <form onSubmit={submit}>
      {requestId
        ? <label className="field"><span>{t('6-digit sign-in code')}</span><CodeInput value={code} onChange={setCode}/></label>
        : <label className="field"><span>{t('Email address')}</span><input type="email" autoComplete="email" required maxLength={254}
          value={email} onChange={event=>setEmail(event.target.value)}/></label>}
      <button className="btn full" disabled={busy||(requestId?code.length!==6:!email)}>
        {t(busy?'One moment…':requestId?'Sign in':'Email me a code')}
      </button>
    </form>
    {requestId&&<div className="button-row">
      <button type="button" className="text-link" disabled={busy} onClick={()=>void sendCode()}>{t('Send another code')}</button>
      <button type="button" className="text-link" disabled={busy} onClick={()=>{setRequestId('');setCode('');setMessage('');setError('');}}>{t('Change email')}</button>
    </div>}
    <button type="button" className="text-link" disabled={busy} onClick={onPassword}>{t('Sign in with a password')}</button>
  </>;
}
