(() => {
 'use strict';
 const user=()=>typeof usuarioLogado==='undefined'?null:usuarioLogado;
 const key=()=>JSON.stringify([user()?.id,user()?.role,user()?.adminId]);
 const validPack=a=>!!(a?.ativo&&!a.ehDistribuidor&&['pro','pro_plus','supreme'].includes(a.packAtual)
  &&a.licenca?.ativa&&a.licenca.dataExpiracao>Date.now()&&a.licenca.plano&&!ehPlanoDemo(a.licenca.plano));
 const tenant=()=>user()?.role==='admin'?user().id:user()?.adminId;
 const superAdmin=()=>user()?.role==='superadmin';
 function createAccess(name){
 const commercial=name==='CRM 360';
 const eligible=a=>validPack(a)&&(!commercial||!!(a.crmPlano&&a.crmExpiracao>Date.now()));
 const candidate=()=>!!user()?.id&&(commercial?['admin','subadmin','vendedor']:['admin','subadmin','encarregado']).includes(user().role)
  &&!!tenant()&&eligible(adminDoUtilizador());
 const slug=name.toLowerCase().replace(' ','');
 let identity='',ids=new Set(),lastCheck=0,serial=0,pending=null,state='loading',saving=false;
 const enabled=id=>identity===key()&&state==='ready'&&ids.has(id);
 const allowed=()=>candidate()&&enabled(tenant())&&Date.now()-lastCheck<90000;
 function notify(){
  document.dispatchEvent(new Event('tg:'+slug+'-access'));
 }
 async function refresh(force=false){
  const current=key();
  if(identity!==current){
   identity=current;ids.clear();pending=null;serial++;lastCheck=0;state='loading';notify()
  }
  if(!superAdmin()&&!candidate()){
   if(ids.size||pending){ids.clear();serial++;pending=null;lastCheck=0;notify()}
   return false
  }
  if(pending)return pending;
  if(!force&&Date.now()-lastCheck<45000)return allowed();
  const ticket=++serial;
  pending=(async()=>{
   try{
    let request=supa.from('tg_'+slug).select('admin_id');
    if(!superAdmin())request=request.eq('admin_id',tenant());
    const {data,error}=await request;
    if(error||!Array.isArray(data))throw Error();
    if(ticket!==serial||current!==key())return false;
    ids=new Set(data.map(row=>row.admin_id));state='ready'
   }catch{
    if(ticket!==serial||current!==key())return false;
    ids.clear();state='error'
   }finally{
    if(ticket===serial){lastCheck=Date.now();pending=null;notify()}
   }
   return allowed()
  })();
  return pending
 }
 async function toggle(admin,turnOn){
  if(!superAdmin()||saving||state!=='ready'||identity!==key()||!admin||turnOn===enabled(admin.id))return;
  if(turnOn&&!eligible(admin))return;
  if(!confirm((turnOn?'Ativar':'Desativar')+' o '+name+' para '+(admin.empresa||admin.nome)+'?'))return;
  saving=true;notify();
  try{
   const table=supa.from('tg_'+slug);
   const request=turnOn?table.insert({admin_id:admin.id}):table.delete().eq('admin_id',admin.id);
   const {error,data}=await request.select('admin_id');
   if(error||data?.[0]?.admin_id!==admin.id)throw Error()
  }catch{alert('Não foi possível confirmar a alteração do '+name+'. Verifica a ficha da empresa.')}
  finally{
   if(pending)await pending;
   saving=false;await refresh(true)
  }
 }
 const api={eligible,allowed,enabled,refresh,toggle,get state(){return saving?'saving':state}};
 document.addEventListener('tg:interface-updated',()=>refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true)});
 setInterval(()=>{if(!document.hidden)refresh()},30000);
 refresh();
 return api
 }
 window.TGFireAccess=createAccess('FireTrack');
 window.TGSecureAccess=createAccess('SecureTrack');
 window.TGRenewAccess=createAccess('RenewTrack');
 window.TGFixAccess=createAccess('FixTrack');
 window.TGCRM360Access=createAccess('CRM 360');
 window.TGPlanAccess=createAccess('PlanTrack');
})();
