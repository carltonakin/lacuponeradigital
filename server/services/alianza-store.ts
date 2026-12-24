import {readAlianzaBusinessProfile} from '../alianza.js';
import {query,transaction,type Db} from '../db.js';
import {assert,id} from '../util.js';
import {isAccountCodeRole} from '../auth.js';

type InventoryStore = {id:string;name:string;slug:string;status:string};

export async function findAlianzaStore(userId:string,db?:Db) {
  const [store]=await query<InventoryStore>(`
    SELECT TOP(1) id,name,slug,status FROM Vendors WHERE ownerId=@user
    ORDER BY CASE WHEN id=@user AND JSON_VALUE(data,'$.source')='alianza_app' THEN 0 ELSE 1 END,createdAt,id
  `,{user:userId},db);
  return store??null;
}

export async function activateAlianzaStore(userId:string,email:string) {
  const existing=await findAlianzaStore(userId);
  if (existing) return {store:existing,missing:[]};

  const profile=await readAlianzaBusinessProfile(email);
  assert(profile,'Your Alianza account no longer qualifies for vendor access.',403);
  const missing=[...(profile.businessName?[]:['business_name']),...(profile.bio?[]:['bio'])];
  if (missing.length) return {store:null,missing};

  const name=profile.businessName.slice(0,120);
  const about=profile.bio.slice(0,5000);
  const prefix=name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,27).replace(/-$/,'') || 'store';
  const slug=`${prefix}-${userId.replaceAll('-','')}`;

  return transaction(async tx=>{
    const [user]=await query('SELECT role,status FROM Users WITH(UPDLOCK,HOLDLOCK) WHERE id=@user AND email=@email',{user:userId,email},tx);
    assert(isAccountCodeRole(user?.role) && user.status==='active','This account no longer has vendor access.',403);
    const provisioned=await findAlianzaStore(userId,tx);
    if (provisioned) return {store:provisioned,missing:[]};
    const [other]=await query('SELECT TOP(1) id FROM Vendors WITH(UPDLOCK,HOLDLOCK) WHERE ownerId=@user OR id=@user',{user:userId},tx);
    assert(!other,'This account already has a store. Contact support to connect it to inventory.',409);

    const [store]=await query<InventoryStore>(`
      INSERT INTO Vendors(id,ownerId,name,slug,status,description,data)
      OUTPUT inserted.id,inserted.name,inserted.slug,inserted.status
      VALUES(@user,@user,@name,@slug,'approved',@description,@data)
    `,{user:userId,name,slug,description:about.slice(0,2000),data:{source:'alianza_app'}},tx);
    await query("INSERT INTO VendorMembers(vendorId,userId,role) VALUES(@user,@user,'owner')",{user:userId},tx);
    await query('INSERT INTO StoreThemes(vendorId,draft,published) VALUES(@user,@theme,@theme)',{user:userId,theme:{name,about}},tx);
    await query(`
      INSERT INTO VendorApplications(id,vendorId,state,feedback)
      VALUES(@id,@user,'approved','Automatically approved through verified Alianza enrollment.')
    `,{id:id(),user:userId},tx);
    return {store,missing:[]};
  });
}
