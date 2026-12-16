const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('app-principal.js','utf8');
const names=['picarPontoOS','obraLongaPicarSaida','_reverterSaidaFolha','_cancelarSaidaFolha','fecharModal','_inicioTempoServico','_formatarTempoServico'];
const native=names.map(n=>{const m=src.match(new RegExp('        (?:async )?function '+n+'\\([^]*?\\n        \\}'));assert(m,n);return m[0]}).join('\n');
function setup(tipo, resposta='hoje') {
 const key=tipo==='os'?'servicoId':'obraId', table=tipo==='os'?'ponto':'obraPontoLonga';
 const base={adminId:'a',[key]:'job',data:'2026-12-16',entrada:'07:42:00',saida:null};
 const old={...base,id:'old',funcionarioId:'me',data:'2026-12-15',entrada:'19:48:10',saida:'20:00:00'};
 const sameDay={...base,id:'morning',funcionarioId:'me',entrada:'06:00:00',saida:'06:30:00'};
 const colleague={...base,id:'colleague',funcionarioId:'other',saida:'07:43:00'};
 const working={...base,id:'working',funcionarioId:'third',entrada:'07:40:00'};
 const foreign={...base,id:'foreign',adminId:'b',funcionarioId:'me',saida:'07:45:00'};
 const current={...base,id:'current',funcionarioId:'me'};
 const job={id:'job',adminId:'a',nome:'Obra teste',status:'em andamento',estado:'ativa',funcionariosIds:['me','other','third'],responsaveisIds:['me','other','third'],relatorioResponsavelId:'me'};
 const dados={ponto:[],obraPontoLonga:[],servicos:[job],obras:[job],administradores:[{id:'a'}]};
 dados[table]=[old,sameDay,colleague,working,foreign,current];
 const unrelated=JSON.stringify(dados[table].slice(0,-1));
 const saved=[],alerts=[],sheets=[],closed=[];
 class Clock extends Date{constructor(...a){super(...(a.length?a:['2026-12-16T07:45:00']))}static now(){return new Clock().getTime()}}
 let c;
 c=vm.createContext({dados,Date:Clock,usuarioLogado:{id:'me',adminId:'a',role:'funcionario'},_tenantId:()=> 'a',getDataHoje:()=> '2026-12-16',_gpsPontoAtivo:()=>false,_osConcluidaParaFuncionario:()=>false,
  _obraLongaPontoAberto:()=>current.saida?null:current,_obraLongaRegistarSaida:async()=>{current.saida='07:45:00';return true},
  perguntarSaidaObra:async()=>resposta,guardarDados:async()=>saved.push(JSON.stringify(dados)),renderizarTudo(){},renderizarAgendaObras(){},renderizarPonto(){},alert:m=>alerts.push(m),tgConfirm:async()=>true,
  _folhaOSPendente:null,_folhaObraPendente:null,criarFolhaDaOS:()=>sheets.push('os'),
  criarFolhaDaObra:(obraId,terminou,contexto)=>{c._folhaObraPendente={obraId,terminou,...contexto};sheets.push('obra')},
  _bloquearFechoGravacaoPendente:()=>false,_wsTentarVoltar(){},_novaOSObraId:null,window:{},document:{getElementById:()=>({classList:{remove:()=>closed.push(true)}}),querySelector:()=>null}});
 vm.runInContext(native,c);
 return {c,dados,current,unrelated,table,saved,alerts,sheets,closed,async exit(){await (tipo==='os'?c.picarPontoOS('job','saida'):c.obraLongaPicarSaida('job'))}};
}
for(const tipo of ['os','obra']) {
 for(const resposta of ['hoje',true])test(tipo+' '+resposta+': cancels ONLY the exact current technician point',async()=>{
  const t=setup(tipo,resposta);await t.exit();assert.equal(t.current.saida,'07:45:00');assert.deepEqual(t.sheets,[tipo]);const pending=tipo==='os'?t.c._folhaOSPendente:t.c._folhaObraPendente;assert.equal(pending.pontoId,'current');
  await t.c.fecharModal();assert.equal(t.current.saida,null);assert.equal(JSON.stringify(t.dados[t.table].slice(0,-1)),t.unrelated);
  assert.equal(t.c._formatarTempoServico(t.c._inicioTempoServico(t.current)),'00h 03m 00s');assert.equal(t.closed.length,1);assert(t.saved.length>=1);
 });
 test(tipo+': refuses to reopen a point changed by another operation',async()=>{
  const t=setup(tipo);await t.exit();t.current.saida='07:46:00';await t.c.fecharModal();assert.equal(t.current.saida,'07:46:00');assert.equal(t.closed.length,0);assert(t.alerts.length);assert.equal(JSON.stringify(t.dados[t.table].slice(0,-1)),t.unrelated);
 });
 test(tipo+': declining cancellation leaves the exit intact',async()=>{
  const t=setup(tipo);await t.exit();t.c.tgConfirm=async()=>false;await t.c.fecharModal();assert.equal(t.current.saida,'07:45:00');assert.equal(t.closed.length,0);
 });
 test(tipo+': regular manual sheet closes without changing clocks',async()=>{
  const t=setup(tipo);await t.c.fecharModal();assert.equal(t.closed.length,1);assert.equal(t.saved.length,0);assert.equal(JSON.stringify(t.dados[t.table].slice(0,-1)),t.unrelated);
 });
 test(tipo+': a stale pending point cannot be reverted under another user',async()=>{
  const t=setup(tipo);await t.exit();t.c.usuarioLogado.id='other';await t.c.fecharModal();assert.equal(t.current.saida,'07:45:00');assert.equal(t.closed.length,0);assert.equal(JSON.stringify(t.dados[t.table].slice(0,-1)),t.unrelated);
 });
 test(tipo+': synchronization failure preserves local rollback for retry',async()=>{
  const t=setup(tipo);await t.exit();t.c.guardarDados=async()=>{throw Error('offline')};await t.c.fecharModal();assert.equal(t.current.saida,null);assert(t.alerts.some(x=>x.includes('sincronização')));assert.equal(t.closed.length,1);
 });
}
test('obra flow captures current point context in the real worksheet initializer',()=>assert.match(src,/_folhaObraPendente = typeof terminou === 'boolean' && contextoSaida \? \{ obraId, terminou, \.\.\.contextoSaida \}/));
