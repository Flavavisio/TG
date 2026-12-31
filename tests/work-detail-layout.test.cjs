const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const main=fs.readFileSync('app-principal.js','utf8'),nav=fs.readFileSync('tg-navigation.js','utf8');
const native= ['_abrirObraLongaDetalheReal','_verObraMostrar'].map(name=>main.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0]).join('\n');
const nativeOS=['abrirVerOS','_verOsMostrar'].map(name=>main.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0]).join('\n');
const fixture='<div id="cardsGrid"><div class="card-principal" data-card="servicos"></div></div><div id="modalGenericoOverlay" class="modal-overlay"><div class="modal"><div><h3 id="modalGenericoTitulo"></h3><button class="close-modal">×</button></div><form id="modalGenericoForm"><div id="modalGenericoCampos"></div><div id="modalGenericoAcoes" class="modal-actions"><button type="button">Cancelar</button><button type="submit" class="btn-success">Guardar</button></div></form></div></div>';
const data={administradores:[{id:'a'}],obras:[{id:'w',adminId:'a',nome:'Obra teste',clienteId:'c',localId:'l',responsaveisIds:['f'],estado:'ativa',dataInicioPrevista:'2026-12-15',dataFimPrevista:'2026-12-17'}],locais:[{id:'l',adminId:'b',clienteId:'c',nome:'Outro cliente'},{id:'l',adminId:'a',clienteId:'c',nome:'LOJA <30>'}],servicos:[{id:'os',adminId:'a',obraId:'w',funcionarioId:'f',numeroRegisto:'OS-1',clienteId:'c',localId:'l',status:'em andamento',descricao:'Instalar <CCTV>',data:'2026-12-15',hora:'15:06',tiposTrabalho:[],fotos:[]},{id:'foreign',adminId:'b',obraId:'w',funcionarioId:'f',numeroRegisto:'Segredo'}],folhasObra:[{id:'folha1',adminId:'a',obraId:'w',servicoId:'os',funcionarioId:'f',data:'2026-12-15',descricao:'Instalação',horasTrabalhadas:1}],relatoriosEspecialidade:[],obraPontoLonga:[]};
function setup(role='admin'){
 const w=new JSDOM(fixture,{runScripts:'outside-only',url:'https://example.test'}).window;
 w.dados=structuredClone(data);w.usuarioLogado={role,id:role==='admin'?'a':'f',adminId:'a'};w.calls=[];
 const fill=name=>{w.document.getElementById('verObraConteudo').textContent=name;w.calls.push(name);};
 Object.assign(w,{_tenantId:()=> 'a',obrasAvancadoAtivo:()=>true,getDataHoje:()=> '2026-12-16',totalHorasObra:()=>1.25,_formatarTempoTrabalhado:()=> '1 h 15 min',escapeHtmlSimples:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),obterNomeCliente:()=> 'Cliente',_nomesAtribuidosObraColorido:()=> 'Vanda',_moradaCompletaObra:()=> 'Lisboa',_botaoPontoObraHTML:()=> '',_contratosInstalacaoHTML:()=>'<div class="tg-contract-references"><strong>N.º do contrato</strong><ul><li>101010</li></ul></div>',_podeGerirRegisto:()=>role==='admin',_podeFinalizarObra:()=>role==='admin',_obraAutosMedicaoDisponiveis:()=>role==='admin',_itensDisponiveisDevolucaoObra:()=>[],_renderizarDocumentosObra:()=>fill('Documentos'),_renderizarAutosMedicao:()=>fill('Autos'),_renderizarChecklistObra:()=>fill('Checklist'),_renderizarMarcosObra:()=>fill('Marcos'),_abrirCustosObra:(o,c,g)=>{fill('Financeiro');w.calls.push(g)},_fecharModalGenerico:()=>w.calls.push('Fechar'),finalizarObraLonga:id=>w.calls.push('finalizar:'+id),_avatarFuncHTML:()=>'',obterNomeFuncionario:()=> 'Vanda',abrirFolhaDetalhe:id=>w.calls.push('folha:'+id),abrirVerOS:id=>w.calls.push('os:'+id),_verRelatorioEspecialidadeSnapshot:id=>w.calls.push('relatorio:'+id),TGEntityPhotos:{canOpenObra:()=>true,openObra:id=>w.calls.push('fotos:'+id)},TGMateriaisPartilhados:{atualizarPainelObra:()=>fill('Materiais')}});
 Object.assign(w,{_osMapaInfo:()=>null,expressAtivo:()=>false,adminDoUtilizador:()=>({}),TIPOS_ESPECIALIDADE:[],_horasContabilizadasOSPorPessoa:()=>({f:1.25}),renderizarMateriaisDetalheOS:c=>{c.textContent='Materiais OS'},_osBlocoFotosHtml:()=>'<div>Fotografias OS</div>',_osRenderFotos:()=>{},TGPassport:{osButton:()=>'<button type="button" data-pp-os="os">Consultar instalação</button>'}});
 w.eval(native);w.eval(nav);return w;
}
test('ficha mostra dados da instalação, contrato, horas contabilizadas e os separadores nativos',()=>{
 const w=setup();try{
 w._abrirObraLongaDetalheReal('w','resumo');
 const d=w.document,meta=d.querySelector('.tgn-work-meta'),layout=d.querySelector('.tgn-work-layout');
 assert.match(meta.textContent,/LOJA <30>/);assert(!meta.querySelector('img'));assert(!meta.textContent.includes('Outro cliente'));assert.match(meta.textContent,/101010/);
 assert.equal(layout.querySelectorAll('.tgn-work-tabs button').length,11);assert(!d.querySelector('.tgn-work-options'));
 assert.match(d.getElementById('verObraConteudo').textContent,/1 h 15 min/);assert.match(d.getElementById('verObraConteudo').textContent,/Dias planeados3/);
 assert.equal(d.querySelector('[data-tgn-work-tab="resumo"]').getAttribute('aria-pressed'),'true');
 d.querySelector('[data-tgn-work-go="os"]').click();assert.match(d.getElementById('verObraConteudo').textContent,/OS-1/);assert(!d.getElementById('verObraConteudo').textContent.includes('Segredo'));
 d.querySelector('[data-tgn-work-os]').click();assert(w.calls.includes('os:os'));
 for(const [id,label] of [['Materiais','Materiais'],['Documentos','Documentos'],['Financeiro','Financeiro'],['Autos','Autos'],['Marcos','Marcos'],['Checklist','Checklist']]){assert.match(d.getElementById('verObraBtn'+id).getAttribute('onclick'),/_verObraMostrar/);w._verObraMostrar('w',id.toLowerCase());assert(w.calls.includes(label),label);assert.equal(d.getElementById('verObraBtn'+id).getAttribute('aria-pressed'),'true');}
 d.querySelector('[data-tgn-work-photos]').click();assert(w.calls.includes('fotos:w'));assert.equal(d.getElementById('verObraBtnChecklist').getAttribute('aria-pressed'),'true');
 d.querySelector('#modalGenericoAcoes button[type="submit"]').click();assert(w.calls.includes('finalizar:w'));
 }finally{w.close()}
});
test('técnico não ganha Financeiro ou Autos e não finaliza quando não está autorizado',()=>{
 const w=setup('funcionario');try{w._abrirObraLongaDetalheReal('w','resumo');const d=w.document;
 assert(!d.getElementById('verObraBtnFinanceiro'));assert(!d.getElementById('verObraBtnAutos'));assert.equal(d.querySelector('.tgn-work-layout').dataset.readonly,'true');
 d.querySelector('#modalGenericoAcoes button[type="submit"]').click();assert(!w.calls.some(x=>x.startsWith('finalizar:')));
 }finally{w.close()}
});
test('fluxo de finalização com gastos continua a abrir diretamente Financeiro e respeita a confirmação',()=>{
 const w=setup();try{let done=0;w._abrirObraLongaDetalheReal('w','financeiro',()=>++done);const d=w.document;
 assert.equal(d.getElementById('verObraBtnFinanceiro').getAttribute('aria-pressed'),'true');assert(w.calls.includes(true));
 d.querySelector('#modalGenericoAcoes button[type="submit"]').click();assert.equal(done,1);
 }finally{w.close()}
});
test('fotos apenas quando permitidas, reabrir ficha não duplica menus e outros modais não herdam o layout',()=>{
 const w=setup();try{w.TGEntityPhotos.canOpenObra=()=>false;w._abrirObraLongaDetalheReal('w','resumo');const d=w.document;assert.equal(d.querySelector('[data-tgn-work-photos]'),null);
 w._abrirObraLongaDetalheReal('w','resumo');assert.equal(d.querySelectorAll('.tgn-work-layout').length,1);d.getElementById('modalGenericoCampos').innerHTML='<p>Outro formulário</p>';assert(!d.querySelector('.tgn-work-layout'));
 }finally{w.close()}
});
test('versões da ficha coerentes no índice, login e cache',()=>{
 const files=['index.html','login.html','sw.js'];
 for(const file of files)for(const asset of ['tg-navigation.js?v=20261231-securetrack','tg-navigation.css?v=1.1.1-ficha-os','tg-entity-photos.js?v=1.0.1-ficha-obra'])assert(fs.readFileSync(file,'utf8').includes(asset),file+' '+asset);
 const versions=files.map(file=>{const match=fs.readFileSync(file,'utf8').match(/app-principal\.js\?v=([\w.-]+)/);assert(match,file+' app-principal version');return match[1];});
 assert.equal(new Set(versions).size,1,'versão da aplicação deve coincidir no índice, login e cache');
});

test('ver folha nunca finaliza; submissões sem o botão do rodapé são ignoradas',()=>{
 const w=setup();try{w._abrirObraLongaDetalheReal('w','folhas');const d=w.document,form=d.getElementById('modalGenericoForm'),eye=d.querySelector('#verObraConteudo button[onclick*="abrirFolhaDetalhe"]');
 assert(eye);assert.equal(eye.type,'button');eye.click();assert(!w.calls.includes('finalizar:w'));
 form.dispatchEvent(new w.SubmitEvent('submit',{cancelable:true,submitter:eye}));form.dispatchEvent(new w.SubmitEvent('submit',{cancelable:true}));assert(!w.calls.includes('finalizar:w'));
 d.querySelector('#modalGenericoAcoes button[type="submit"]').click();assert(w.calls.includes('finalizar:w'));
 }finally{w.close()}
});

test('ficha OS reutiliza o layout da obra, dados da instalação, resumo e ações existentes',()=>{
 const w=setup();try{w.eval(nativeOS);w.abrirVerOS('os');const d=w.document,c=d.getElementById('verOsConteudo');
 assert.match(d.querySelector('.tgn-work-meta').textContent,/LOJA <30>/);assert(!d.querySelector('.tgn-work-meta').textContent.includes('Outro cliente'));assert.match(d.querySelector('.tgn-work-meta').textContent,/Em curso/);assert.match(c.textContent,/Instalar <CCTV>/);assert(!c.querySelector('CCTV'));assert.match(c.textContent,/1 h 15 min/);assert.equal(d.querySelectorAll('.tgn-work-tabs button').length,6);assert(c.querySelector('[data-pp-os]'));assert(d.querySelector('[data-survey-os-slot]'));
 for(const [tab,id] of [['folhas','Folhas'],['relatorios','Relatorios'],['materiais','Materiais'],['checklist','Checklist'],['fotos','Fotos']]){w._verOsMostrar('os',tab);assert.equal(d.querySelector('#verOsBtn'+id).getAttribute('aria-pressed'),'true');assert.equal(d.querySelector('.tgn-work-layout').dataset.activeTab,tab);}
 w._verOsMostrar('os','folhas');const eye=c.querySelector('button[onclick*="abrirFolhaDetalhe"]');assert.equal(eye.type,'button');d.getElementById('modalGenericoForm').dispatchEvent(new w.SubmitEvent('submit',{submitter:eye,cancelable:true}));assert(!w.calls.includes('Fechar'));
 assert.equal(d.querySelector('#modalGenericoAcoes button[type="button"]').textContent,'Fechar');
 }finally{w.close()}
});
test('Express conserva apenas Resumo, Folhas e Relatórios; técnico não ganha Apagar OS',()=>{
 const w=setup('funcionario');try{w.eval(nativeOS);w.expressAtivo=()=>true;w.abrirVerOS('os');const d=w.document;assert.equal(d.querySelectorAll('.tgn-work-tabs button').length,3);assert(!d.querySelector('#verOsBtnFotos'));assert(!d.querySelector('#verOsBtnMateriais'));assert(!d.querySelector('#verOsBtnChecklist'));assert(!d.querySelector('.tgn-os-danger'));}finally{w.close()}
});
