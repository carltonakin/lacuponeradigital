import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {clearRecentlyViewed,readRecentlyViewed,recordProductView} from '../web/recently-viewed';

const product = (n: number)=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;

describe('recently viewed products',()=>{
  beforeEach(()=>{
    const items = new Map<string,string>();
    vi.stubGlobal('localStorage',{
      getItem:(key: string)=>items.get(key)??null,
      setItem:(key: string,value: string)=>items.set(key,value),
      removeItem:(key: string)=>items.delete(key)
    });
  });
  afterEach(()=>vi.unstubAllGlobals());

  it('keeps separate histories for guests and each account',()=>{
    recordProductView(product(1));
    recordProductView(product(2),'shopper-one');
    recordProductView(product(3),'shopper-two');
    clearRecentlyViewed('shopper-one');

    expect(readRecentlyViewed()).toEqual([product(1)]);
    expect(readRecentlyViewed('shopper-one')).toEqual([]);
    expect(readRecentlyViewed('shopper-two')).toEqual([product(3)]);
  });

  it('shows the most recent items first without duplicates',()=>{
    for(let i=1;i<=9;i++) recordProductView(product(i));
    recordProductView(product(3));
    recordProductView(product(3));
    recordProductView('invalid');
    expect(readRecentlyViewed()).toEqual([3,9,8,7,6,5,4,2].map(product));
  });

  it('continues when local storage is blocked',()=>{
    const denied=()=>{throw new Error('Storage blocked');};
    vi.stubGlobal('localStorage',{getItem:denied,setItem:denied,removeItem:denied});
    expect(()=>recordProductView(product(1))).not.toThrow();
    expect(()=>clearRecentlyViewed()).not.toThrow();
    expect(readRecentlyViewed()).toEqual([]);
  });
});
