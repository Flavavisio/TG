/* Teste TG: the same essential employee workspace on phone and PC. All writes use the native flows. */
(function () {
    'use strict';
    const horasMinutos = value => { const hours=Number(value); if(!Number.isFinite(hours)||hours<0)return '0 min'; const total=Math.round(hours*60); const h=Math.floor(total/60),m=total%60; return h ? `${h} h ${String(m).padStart(2,'0')} min` : `${m} min`; };

    if (window.TGTechnician) return;
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const u = () => typeof usuarioLogado === 'undefined' ? null : usuarioLogado;
    const enabled = () => (u()?.role === 'funcionario' || innerWidth <= 900 && u()?.role === 'encarregado')
        && !(typeof expressAtivo==='function' && expressAtivo(adminDoUtilizador()));
    const tenant = () => u()?.adminId;
    const rows = key => (typeof dados === 'undefined' ? [] : dados[key] || []).filter(row => row.adminId === tenant());
    const today = () => getDataHoje();
    const normal = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const done = value => /^(concluid|terminad|cancelad|fechad)/.test(normal(value));
    const onDay = (os,day) => typeof _osDiaPlaneado==='function' ? _osDiaPlaneado(os,day,today()) : os.data===day;
    const assigned = (row, key, fallback) => (Array.isArray(row[key]) && row[key].length ? row[key] : [row[fallback]].filter(Boolean)).includes(u()?.id);
    const permitted = id => {
        const card = [...document.querySelectorAll('#cardsGrid .card-principal[data-card]')].find(el => el.dataset.card === id);
        return !!card && !card.hidden && !card.classList.contains('hidden-card') && !card.classList.contains('card-bloqueado') && card.style.display !== 'none';
    };
    const icon = name => `<i class="fas fa-${name}" aria-hidden="true"></i>`;
    const button = (text, action, job, primary = false) => {
        const blocked=(action==='start'||action==='clock')&&isOnLunch();
        return `<button type="button" class="tgt-button${primary?' tgt-primary':''}${blocked?' tgt-lunch-disabled':''}" data-tgt-action="${action}"${job?` data-tgt-kind="${job.kind}" data-tgt-id="${esc(job.id)}"`:''}${blocked?' disabled aria-disabled="true" title="Em almoço — regressa primeiro do almoço"':''}>${text}</button>`;
    };
    let view = 'home', identity = '', selected = '', weekDay = '', wasEnabled = false, refreshing = false;
    const wizards = new Map();
    let homeRoot = null, lastClockState = '';

    function jobs() {
        if (!enabled() || !tenant() || !_licencaValidaTenant()) return [];
        const list = [];
        for (const [key,kind,permission,people,fallback,pointKey,pointId] of [
            ['servicos','os','servicos','funcionariosIds','funcionarioId','ponto','servicoId'],
            ['obras','obra','obras-longa','responsaveisIds','responsavelId','obraPontoLonga','obraId']
        ]) {
            if (!permitted(permission)) continue;
            rows(key).forEach(row => {
                // An existing personal clock remains reachable after midnight or completion
                // by a colleague. Team members never acquire each other's personal actions.
                const open = kind==='obra' && typeof _obraLongaPontoAberto==='function'
                    ? _obraLongaPontoAberto(row.id)
                    : rows(pointKey).find(p => p[pointId] === row.id && p.funcionarioId === u().id && p.entrada && !p.saida);
                if (!assigned(row,people,fallback)) return;
                const state=kind==='os'?row.status:row.estado;
                if(!open && /cancelad/.test(normal(state)))return;
                const hasDraft = kind==='os' && rows('relatoriosEspecialidade').some(r=>r.servicoId===row.id && r.rascunho && r.tecnicoId===u().id);
                if(kind==='os' && !onDay(row,today()) && !open && !hasDraft)return;
                if(kind==='obra' && !open && (done(state)||row.dataInicioPrevista&&row.dataInicioPrevista>today()))return;
                const client = rows('clientes').find(c => c.id === row.clienteId);
                const date = kind==='os'?(onDay(row,today())?today():row.data):row.dataInicioPrevista;
                list.push({id:row.id,kind,row,open,date:date||'',hour:row.hora||'',client:client?.nome||client?.empresa||'Cliente não indicado',
                    title:kind==='os'?(row.descricao||'Ordem de serviço'):(row.nome||'Obra'),
                    address:row.morada || (client?[client.morada,client.codigoPostal,client.localidade].filter(Boolean).join(', '):'')});
            });
        }
        if (permitted('obras-longa')) {
            const visible = new Set(list.filter(job=>job.kind==='obra').map(job=>job.id));
            for (const open of rows('obraPontoLonga')) {
                if (!open.obraId || visible.has(open.obraId) || open.funcionarioId!==u().id || !open.entrada || open.saida || !open.data || open.data>=today()) continue;
                list.push({id:open.obraId,kind:'obra',row:{},open,recoveryOnly:true,title:'Obra com saída por regularizar',client:''});
                visible.add(open.obraId);
            }
        }
        return list.sort((a,b) => Number(!!b.open)-Number(!!a.open) || (a.date||'9999').localeCompare(b.date||'9999') || (a.hour||'99:99').localeCompare(b.hour||'99:99') || a.title.localeCompare(b.title,'pt'));
    }
    const findJob = el => jobs().find(job => job.id === el.dataset.tgtId && job.kind === el.dataset.tgtKind);
    const label = job => job.kind==='os'?'OS'+(job.row.numeroRegisto?' #'+job.row.numeroRegisto:''):'Obra';
    const personalClock = () => rows('ponto').find(p => p.funcionarioId===u()?.id && !p.servicoId && !p.obraId && p.data===today() && p.entrada && !p.saida);
    // A closed lunch clock is not a general clock-out. Only the dedicated
    // "Regresso de almoço" control can resume attendance.
    function isOnLunch() {
        if(!enabled()||!attendance()||personalClock())return false;
        const records=rows('ponto').filter(p=>p.funcionarioId===u()?.id&&!p.servicoId&&!p.obraId&&p.data===today()&&p.entrada);
        const latest=records[records.length-1];
        return !!(latest?.pausaAlmoco&&latest.saida);
    }
    function denyLunchEntry() {
        const message='Estás em almoço. Seleciona primeiro Regresso de almoço para poderes iniciar ou retomar uma intervenção.';
        if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
    }
    function resumingLunch(job) {
        const pause=typeof _pausaAlmocoPendente==='function'?_pausaAlmocoPendente():null;
        return !!pause && (job.kind==='os'?pause.tipo==='os'&&pause.servicoId===job.id:pause.tipo==='obra'&&pause.obraId===job.id);
    }
    function latestPersonalPoint(job, day=job?.date || today()) {
        if(!job)return null;
        return rows(job.kind==='os'?'ponto':'obraPontoLonga')
            .filter(p=>p.funcionarioId===u()?.id&&p.data===day&&p.entrada
                &&(job.kind==='os'?p.servicoId===job.id:p.obraId===job.id)
                &&!(job.kind==='os'&&window.TGUnsuccessfulVisits?.failedPoint?.(job.row,p.id)))
            .reduce((latest,p)=>!latest||p.entrada>=latest.entrada?p:latest,null);
    }
    function pausedWork(job) {
        if(!job||job.open)return false;
        const point=latestPersonalPoint(job,today());
        return !!(point?.saida && point.motivoSaida==='pausa');
    }
    const express = () => expressAtivo(adminDoUtilizador());
    const attendance = () => pontoAssiduidadeAtivo();
    function mark(name) {
        document.querySelectorAll('#menuInferiorMobile [data-tgt-nav]').forEach(el => {
            el.classList.toggle('ativo',el.dataset.tgtNav===name);
            if (el.dataset.tgtNav===name) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current');
        });
    }
    function menu() {
        const nav=$('menuInferiorMobile');if (!enabled() || !nav) return;
        nav.classList.add('tgt-nav');nav.style.display='grid';document.body.classList.add('tem-menu-inferior');
        const items=[['home','house','Hoje'],['jobs','calendar-week','Trabalhos'],['works','helmet-safety','Obras'],...(u()?.role==='funcionario'?[['fleet','car','Frota']]:[]),['more','user','Perfil']];
        const navKey=items.map(item=>item[0]).join(',');
        nav.style.setProperty('--tgt-nav-columns',String(items.length));
        if (nav.dataset.tgtItems!==navKey || !nav.querySelector('[data-tgt-nav]')) {nav.innerHTML=items.map(([key,ico,text])=>`<button type="button" class="menu-inf-item" data-tgt-nav="${key}"${key==='home'?' id="menuInfHome"':''}>${icon(ico)}<span>${text}</span></button>`).join('');nav.dataset.tgtItems=navKey;}
        document.body.classList.toggle('tgt-profile',view==='more');
        mark(view==='home'?'home':view==='jobs'?'jobs':view==='works'?'works':view==='fleet'?'fleet':view==='records'?'records':['more','group','leave'].includes(view)?'more':'');
    }
    function prepareHome() {
        const grid=$('cardsGrid'),home=$('tgHome'),dia=$('omeudia');
        if(grid)grid.style.display='';if(home)home.style.display='none';
        if (dia && grid && dia.parentElement!==grid)grid.prepend(dia);
        document.body.classList.remove('com-sidebar');
        const groups=$('dashboardGrupos')||document.querySelector('#cardsGrid .dashboard-grupos');if(groups)groups.style.display='none';
    }
    const completed = job => done(job.kind==='os'?job.row.status:job.row.estado) || (job.kind==='os' && typeof _osConcluidaParaFuncionario==='function' && _osConcluidaParaFuncionario(job.row,u()?.id));
    function todayJobs(list=jobs()) {
        return list.filter(job=>job.kind==='os'&&job.date===today())
            .sort((a,b)=>(a.hour||'99:99').localeCompare(b.hour||'99:99')||a.title.localeCompare(b.title,'pt'));
    }
    function jobState(job) {
        if(job.open)return ['live','Em curso'];
        if(completed(job))return ['done','Concluído'];
        if(job.kind==='os' && window.TGUnsuccessfulVisits?.pending(job.row))return ['paused','Por reagendar'];
        const point=latestPersonalPoint(job,job.kind==='obra'?today():job.date);
        if(point?.saida){
            if(point.pausaAlmoco)return ['paused','Almoço'];
            if(point.motivoSaida==='pausa')return ['paused','Em pausa'];
            return ['pending','Saída registada'];
        }
        return ['pending','Por iniciar'];
    }
    function rowHTML(job,action) {
        if (job.recoveryOnly) return button('Regularizar saída da obra','exit',job);
        const [state,text]=jobState(job);
        const context=jobSiteDetails(job);
        return `<button type="button" class="tgt-job tgt-job--${state}" data-tgt-action="${action|| (completed(job)?'details':'choose')}" data-tgt-kind="${job.kind}" data-tgt-id="${esc(job.id)}"><span class="tgt-job-time">${esc(job.hour|| (job.kind==='obra'?'Obra':'Sem hora'))}</span><span><strong>${esc(job.title)}</strong><small>${esc(job.client)} · ${esc(label(job))}</small><small class="tgt-contract">Contrato: ${esc(context.contract)}</small><small class="tgt-installation">Local da instalação: ${esc(context.installation)}</small></span><span class="tgt-job-state">${esc(text)}</span></button>`;
    }
    function jobSiteDetails(job) {
        const row=job.row || {};
        const obra=job.kind==='os' && row.obraId ? rows('obras').find(o=>o.id===row.obraId) : null;
        const clienteId=row.clienteId || obra?.clienteId;
        const client=rows('clientes').find(c=>c.id===clienteId && !c.apagadoSuperAdmin);
        if(!client)return {contract:'—',installation:'—'};
        const localId=row.localId !== undefined ? row.localId : (obra?.clienteId===clienteId ? obra.localId : null);
        const local=localId ? rows('locais').find(l=>l.id===localId && l.clienteId===clienteId && !l.apagadoSuperAdmin) : null;
        const installation=localId ? local?.nome || 'Instalação indisponível' : 'Sede';
        const contratoId=row.contratoId;
        const contracts=contratoId
            ? rows('contratos').filter(c=>c.id===contratoId && c.clienteId===clienteId && !c.apagadoSuperAdmin)
            : typeof _contratosDaInstalacao==='function' ? _contratosDaInstalacao(clienteId,localId) : [];
        return {installation,contract:[...new Set(contracts.map(c=>String(c.numero || '').trim()).filter(Boolean))].join(', ') || '—'};
    }
    function todayListHTML(list,title='OS de hoje',readOnly=false) {
        return `<section class="tgt-today-list" aria-label="${esc(title)}"><div class="tgt-section-head"><h3>${esc(title)}</h3><span>${list.length} ${list.length===1?'serviço':'serviços'}</span></div>${list.length?list.map(job=>rowHTML(job,readOnly?'weekly-details':null)).join(''):'<p class="tgt-message">Sem serviços atribuídos para este dia.</p>'}</section>`;
    }
    function focusHTML(job) {
        if (!job) return `<section class="tgt-empty">${icon('circle-check')}<h3>Sem OS por iniciar</h3><p>Consulta as OS de hoje abaixo ou a agenda da semana em Trabalhos.</p>${button('Ver a agenda da semana','jobs')}</section>`;
        if (job.recoveryOnly) return `<section class="tgt-focus"><h3>${esc(job.title)}</h3><p>${esc(job.open.data)} · ${esc(job.open.entrada)}</p>${button('Regularizar saída da obra','exit',job,true)}</section>`;
        if (job.kind==='os' && !job.open && window.TGUnsuccessfulVisits?.blocked(job.row,u()?.id)) return `<section class="tgt-empty"><h3>Visita sem sucesso registada</h3><p>A administração vai analisar a tentativa e decidir a próxima visita.</p>${button('Ver ordem de serviço','details',job)}</section>`;
        if (completed(job) && !job.open) return `<section class="tgt-empty"><h3>Participação concluída</h3><p>A tua participação nesta OS terminou. O responsável trata da documentação.</p>${button('Ver ordem de serviço','details',job)}</section>`;
        const open=!!job.open, clock=!!personalClock();
        let map=null;
        if (typeof _osMapaInfo==='function')map=_osMapaInfo(job.row.clienteId,job.address,job.row.localId);
        // Keep navigation URLs supplied by the existing location resolver, never arbitrary schemes.
        const mapLink=map && /^https:\/\//i.test(map.url||'')?`<a class="tgt-button" href="${esc(map.url)}" target="_blank" rel="noopener"${job.kind==='os'?` data-tgt-travel="${esc(job.id)}"`:''}>${icon('route')} Navegar</a>`:'';
        const resume=resumingLunch(job),paused=pausedWork(job);
        const [,stateText]=jobState(job);
        const exited=stateText==='Saída registada';
        const status=resume&&!open?'REGRESSAR DO ALMOÇO':stateText==='Por iniciar'?'A SEGUIR':stateText.toLocaleUpperCase('pt-PT');
        const startLabel=open?'Registar saída':resume?'Regressar à intervenção':paused||exited?'Retomar intervenção':attendance()&&!clock?'Picar entrada no dia':'Iniciar intervenção';
        const pendente=open && job.kind==='os' && typeof _entradaOSPendenteSincronizacao==='function'
            && _entradaOSPendenteSincronizacao(job.row,job.open);
        const info=open?'Entrada registada às '+job.open.entrada+(job.open.data!==today()?' · '+job.open.data.split('-').reverse().join('/'):'')
            +(pendente?' · A aguardar sincronização':''):attendance()&&!clock&&!resume?'Regista primeiro a entrada no dia para iniciares a intervenção.':'';
        const context=jobSiteDetails(job);
        return `<section class="tgt-focus" aria-label="Intervenção em destaque"><div class="tgt-focus-head"><span class="tgt-badge">${status}${job.hour?' · '+esc(job.hour):''}</span><span>${esc(label(job))}</span></div><h3>${esc(job.title)}</h3><p class="tgt-client">${esc(job.client)}</p>
            <p class="tgt-client tgt-contract">Contrato: ${esc(context.contract)}</p>
            <p class="tgt-client tgt-installation">Local da instalação: ${esc(context.installation)}</p>
            ${job.address?`<div class="tgt-location">${icon('location-dot')}<span>${esc(job.address)}</span></div>`:''}
            ${job.row.observacoes?`<div class="tgt-access">${icon('circle-info')}<p>${esc(job.row.observacoes)}</p></div>`:''}
            ${info?`<p class="tgt-focus-info">${esc(info)}</p>`:''}
            ${open && typeof _tempoServicoHTML==='function'?_tempoServicoHTML(job.open,job.kind==='obra'?'Em serviço nesta obra há':'Em serviço neste cliente há'):''}
            ${open?`<div class="tgt-tools">${button(icon('camera')+' Fotografias (máx. 3)','photos',job)}${button(icon('boxes-stacked')+' Materiais','materials',job)}${passportTarget(job)?button(icon('id-card')+' Passaporte','passport',job):''}</div>`:''}
            <div class="tgt-focus-actions">${button(startLabel+' '+icon('arrow-right'),open?'exit':'start',job,true)}${paused&&(job.date===today()||job.kind==='obra')?button('Registar saída '+icon('arrow-right'),'paused-exit',job):''}<div class="tgt-detail-actions">${button('Ver '+(job.kind==='os'?'ordem de serviço':'obra'),'details',job)}${mapLink}</div></div></section>`;
    }
    function recordsHTML() {
        if(!permitted('folhas'))return '';
        const count=rows('folhasObra').filter(f=>f.funcionarioId===u().id).length;
        return `<button type="button" class="tgt-record-card" data-tgt-action="sheets">${icon('clipboard-list')}<span><strong>Folhas de obra</strong><small>${u()?.role==='funcionario'?'Por verificar pela empresa':count?count+' '+(count===1?'registo teu':'registos teus'):'Consultar os meus registos'}</small></span>${icon('chevron-right')}</button>`;
    }
    function draftsHTML(list) {
        const draft=rows('relatoriosEspecialidade').find(r=>r.rascunho&&r.tecnicoId===u().id&&list.some(job=>job.kind==='os'&&job.id===r.servicoId));
        const job=draft&&list.find(job=>job.kind==='os'&&job.id===draft.servicoId);
        return job?`<button type="button" class="tgt-draft-card" data-tgt-action="reports" data-tgt-kind="os" data-tgt-id="${esc(job.id)}">${icon('file-pen')}<span><strong>Relatório por terminar</strong><small>${esc(label(job))} · ${esc(draft.tipo||'Relatório')} em rascunho</small></span>${icon('chevron-right')}</button>`:'';
    }

    function avatarHTML() {
        const person = rows('funcionarios').find(p => p.id === u()?.id) || rows('encarregados').find(p => p.id === u()?.id);
        const name = String(person?.nome || u()?.nome || 'Técnico').trim();
        const parts = name.split(/\s+/).filter(Boolean);
        const initials = (Array.from(parts[0] || 'T')[0] + (parts.length > 1 ? [...parts[parts.length - 1]][0] : '')).toLocaleUpperCase('pt-PT');
        const photo = String(person?.foto || '').trim();
        const safe = /^(https?:\/\/|\/[^/])/.test(photo) || /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(photo);
        return `<span class="tgt-avatar" role="img" aria-label="${esc(name)}"><span aria-hidden="true">${esc(initials)}</span>${safe ? `<img data-tgt-avatar src="${esc(photo)}" alt="" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`;
    }
    function renderHome() {
        if (!enabled()) return;
        const dia=$('omeudia');if(!dia)return;
        const list=jobs(),available=todayJobs(list);
        const openWork=list.find(job=>job.kind==='obra'&&job.open);
        const focus=openWork||available.find(job=>job.open)||available.find(job=>job.kind+':'+job.id===selected&&!completed(job))||available.find(job=>!completed(job));
        const oldSession=list.some(job=>job.kind==='os'&&job.open&&job.date!==today());
        const day=new Date(today()+'T12:00:00').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'});
        const general=personalClock();
        const generalRecords=rows('ponto').filter(p=>p.funcionarioId===u()?.id&&!p.servicoId&&!p.obraId&&p.data===today()&&p.entrada);
        const hasGeneralRecord=generalRecords.length>0;
        const lunchTaken=generalRecords.some(p=>p.pausaAlmoco&&p.saida);
        const latestGeneral=generalRecords[generalRecords.length-1];
        const lunchPending=isOnLunch();
        // Production policy: one lunch break per working day, unlike temporary TesteTG mode.
        const lunchBar=hasGeneralRecord&&(lunchPending||general&&!lunchTaken)?`<div class="tgt-clock tgt-lunch"><span>${icon('utensils')}<span><strong>Pausa para almoço</strong><small>${lunchPending?'Em almoço':'A pausa não conta como tempo em serviço'}</small></span></span>${button(lunchPending?'Regresso de almoço':'Sair para almoço','lunch')}</div>`:'';
        const fire=u()?.role==='encarregado'&&window.TGFireAccess?.allowed()?'<button type="button" class="btn btn-outline" data-firetrack>FireTrack · SCIE</button>':'';
        const secure=u()?.role==='encarregado'&&window.TGSecureAccess?.allowed()?'<button type="button" class="btn btn-outline" data-securetrack>SecureTrack · Segurança eletrónica</button>':'';
        const renew=u()?.role==='encarregado'&&window.TGRenewAccess?.allowed()?'<button type="button" class="btn btn-outline" data-renewtrack>RenewTrack · Renovações</button>':'';
        const fix=u()?.role==='encarregado'&&window.TGFixAccess?.allowed()?'<button type="button" class="btn btn-outline" data-fixtrack>FixTrack · Não conformidades</button>':'';
        const plan=u()?.role==='encarregado'&&window.TGPlanAccess?.allowed()?'<button type="button" class="btn btn-outline" data-plantrack>PlanTrack · Plantas</button>':'';
        const team=u()?.role==='encarregado' && window.TGSupervisorHome ? `<details class="tgt-team"><summary>${icon('users')} A minha equipa</summary>${TGSupervisorHome.html(tenant(),today())}</details>`:'';

        const html=`<div class="tgt-home"><header class="tgt-day-head"><p class="tgt-eyebrow">ÁREA DO TÉCNICO</p><h2>O meu dia</h2><p>Hoje · ${esc(day)}</p>${avatarHTML()}</header>${fire}${secure}${renew}${fix}${plan}${attendance()?`<div class="tgt-clock"><span>${icon('fingerprint')}<span><strong>Ponto de hoje</strong><small>${general?'Entrada às '+esc(general.entrada):'Sem entrada registada'}</small></span></span>${general?button('Dar saída','clock'):button('Dar entrada','clock')}${general?button('Ver ponto','point'):''}</div>${lunchBar}`:''}${focusHTML(focus)}${recordsHTML()}${todayListHTML(available)}${draftsHTML(list)}${team}</div>`;
        const finalHTML=oldSession?html.replace('</header>','</header>'+button('Entrada anterior por encerrar · Abrir Trabalhos','jobs')):html;
        if(dia.dataset.tgtHtml!==finalHTML || dia.firstElementChild!==homeRoot){dia.innerHTML=finalHTML;dia.dataset.tgtHtml=finalHTML;}
        homeRoot=dia.firstElementChild;
        dia.style.display=view==='home'&&!document.querySelector('.section-container.active')?'block':'none';
        menu();
    }
    function home() {
        view='home';selected='';_fecharSecaoAbertaMobile();
        if($('painelGrupoMobile'))$('painelGrupoMobile').style.display='none';
        prepareHome();renderHome();mark('home');
        if(typeof _ultimoGrupoMobileAberto!=='undefined')_ultimoGrupoMobileAberto=null;
    }
    function panel(title) {
        _fecharSecaoAbertaMobile();prepareHome();if($('omeudia'))$('omeudia').style.display='none';
        const panel=$('painelGrupoMobile'),content=$('painelGrupoMobileConteudo');if(!panel||!content)return null;
        panel.style.display='block';content.classList.remove('tgn-more');content.classList.add('tgt-panel');
        content.innerHTML=`<div class="tgt-day-head"><p class="tgt-eyebrow">ÁREA DO TÉCNICO</p><h2>${title}</h2></div>`;
        return content;
    }
    function weekDays() {
        const start=new Date(today()+'T12:00:00');start.setDate(start.getDate()-(start.getDay()+6)%7);
        return Array.from({length:7},(_,i)=>{const date=new Date(start);date.setDate(start.getDate()+i);return {date:date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0'),label:['seg','ter','qua','qui','sex','sáb','dom'][i],day:date.getDate()};});
    }
    function weekJobs() {
        if(!enabled()||!tenant()||!_licencaValidaTenant()||!permitted('servicos'))return [];
        const days=weekDays().map(day=>day.date);
        return rows('servicos').filter(os=>assigned(os,'funcionariosIds','funcionarioId')&&!normal(os.status).includes('cancelad')).flatMap(row=>days.filter(day=>onDay(row,day)).map(day=>{
            const client=rows('clientes').find(c=>c.id===row.clienteId),open=rows('ponto').find(p=>p.servicoId===row.id&&p.funcionarioId===u().id&&p.entrada&&!p.saida);
            return {id:row.id,kind:'os',row,date:day,hour:row.hora||'',title:row.descricao||'Ordem de serviço',client:client?.nome||client?.empresa||'Cliente não indicado',open:day===today()?open:null};
        })).sort((a,b)=>a.date.localeCompare(b.date)||(a.hour||'99:99').localeCompare(b.hour||'99:99'));
    }
    function workList() {
        view='jobs';const content=panel('Agenda da semana');if(!content)return;
        const days=weekDays(),list=weekJobs();if(!days.some(day=>day.date===weekDay))weekDay=today();
        content.insertAdjacentHTML('beforeend',`<p class="tgt-week-range">${days[0].date.split('-').reverse().slice(0,2).join('/')} – ${days[6].date.split('-').reverse().slice(0,2).join('/')}</p><nav class="tgt-week-days" role="tablist" aria-label="Dias desta semana">${days.map(day=>`<button type="button" role="tab" id="tgt-day-${day.date}" data-tgt-day="${day.date}" aria-controls="tgt-week-day-content" aria-selected="${day.date===weekDay}" ${day.date===today()?'class="tgt-is-today"':''}><span>${esc(day.label)}</span><strong>${day.day}</strong><small>${list.filter(job=>job.date===day.date).length} OS</small></button>`).join('')}</nav><p class="tgt-week-note">${weekDay===today()?'Hoje: podes abrir a OS e iniciar a intervenção.':'Só consulta. A entrada só está disponível nas OS de hoje.'}</p><div id="tgt-week-day-content" role="tabpanel" aria-labelledby="tgt-day-${weekDay}">${todayListHTML(list.filter(job=>job.date===weekDay),weekDay===today()?'OS de hoje':'OS de '+weekDay.split('-').reverse().slice(0,2).join('/'),weekDay!==today())}</div>`);menu();
        const strip=content.querySelector('.tgt-week-days'),tab=strip.querySelector('[aria-selected="true"]');
        strip.scrollLeft=tab.offsetLeft-strip.offsetLeft-(strip.clientWidth-tab.clientWidth)/2;
        const oldSession=jobs().find(job=>job.kind==='os'&&job.open&&job.date!==today());
        if(oldSession)content.insertAdjacentHTML('beforeend','<h3 class="tgt-pending-title">Entrada anterior por encerrar</h3>'+focusHTML(oldSession));
    }
    function worksList() {
        view='works';const content=panel('Obras ativas');if(!content)return;
        const list=jobs().filter(job=>job.kind==='obra'),focus=list.find(job=>job.open)||list.find(job=>job.kind+':'+job.id===selected);
        if(focus)content.insertAdjacentHTML('beforeend',focusHTML(focus));
        content.insertAdjacentHTML('beforeend',list.length?list.map(job=>rowHTML(job)).join(''):'<p class="tgt-message">Sem obras ativas atribuídas a ti.</p>');menu();
    }
    function leaveBalanceText() {
        const person=rows(u()?.role==='encarregado'?'encarregados':'funcionarios').find(p=>p.id===u()?.id);
        if(!enabled() || !_licencaValidaTenant() || !person || typeof feriasDisponiveis!=='function')return 'Saldo de férias indisponível';
        const balance=Number(feriasDisponiveis(person.id,Number(today().slice(0,4))));
        if(!Number.isFinite(balance))return 'Saldo de férias indisponível';
        const days=Math.max(0,balance);return days.toLocaleString('pt-PT')+(days===1?' dia disponível':' dias disponíveis');
    }
    function updateLeaveBalance() {
        const allowed=enabled() && permitted('pedidos');
        const text=allowed?leaveBalanceText():'';
        document.querySelectorAll('[data-tgt-leave-balance]').forEach(el=>{el.textContent=text;});
        const section=$('secao-pedidos');let summary=$('tgtLeaveBalance');
        if(!allowed){summary?.remove();return;}
        if(section && !summary){summary=document.createElement('p');summary.id='tgtLeaveBalance';summary.className='tgt-leave-summary';const header=section.querySelector('.section-header');if(header)header.after(summary);else section.prepend(summary);}
        if(summary)summary.textContent='Férias · '+today().slice(0,4)+' · '+text;
    }
    function more() {
        view='more';const content=panel('O meu perfil');if(!content)return;
        const actions=document.createElement('div');actions.className='tgt-shortcuts';
        actions.innerHTML=button(icon('user')+' Editar o meu perfil','profile')+(permitted('pedidos')?button(icon('umbrella-beach')+'<span>Férias e faltas<small data-tgt-leave-balance>'+esc(leaveBalanceText())+'</small></span>','leave'):'')+(attendance()&&permitted('ponto')?button(icon('clock')+' O meu registo de ponto','point'):'')+(permitted('folhas')?button(icon('clipboard-list')+' As minhas folhas de obra','sheets'):'');
        if(permitted('ferramentas')){const b=document.createElement('button');b.type='button';b.className='tgt-button';b.dataset.tgtCard='ferramentas';b.textContent='Equipamentos e QR';actions.append(b);}
        content.append(actions);menu();
    }
    let fleetEditor=null;
    function fleetVehicle() {
        if(!enabled() || u()?.role!=='funcionario' || !_licencaValidaTenant() || typeof moduloFrotaAtivo!=='function' || !moduloFrotaAtivo(adminDoUtilizador()))return null;
        const person=rows('funcionarios').find(p=>p.id===u().id);
        return person?.veiculoId ? rows('veiculos').find(v=>v.id===person.veiculoId) || null : null;
    }
    function fleetEditorCurrent(editor) {
        return fleetEditor===editor && editor.owner===JSON.stringify([u()?.id,tenant()]) && fleetVehicle()?.id===editor.vehicleId;
    }
    function fleetRemember(collection,record) {
        const list=dados[collection] || (dados[collection]=[]),index=list.findIndex(row=>row.id===record.id && row.adminId===record.adminId);
        if(index<0)list.push(record);else list[index]=record;
        // Direct confirmed writes must not be re-sent by the general data synchroniser.
        if(typeof _snap!=='undefined' && typeof M!=='undefined' && M[collection]){
            _snap[collection] ||= new Map();_snap[collection].set(record.id,JSON.stringify(M[collection].to(record)));
        }
    }
    function fleetEdit(kind) {
        const vehicle=fleetVehicle();if(!vehicle || !['km','manutencao','inspecao','documento','sinistro'].includes(kind))return;
        const overlay=$('modalGenericoOverlay'),form=$('modalGenericoForm'),fields=$('modalGenericoCampos');if(!overlay || !form || !fields)return;
        const names={km:'Atualizar quilómetros',manutencao:'Registar manutenção',inspecao:'Registar inspeção',documento:'Carregar documento',sinistro:'Comunicar sinistro'};
        const editor={owner:JSON.stringify([u().id,tenant()]),personId:u().id,tenantId:tenant(),vehicleId:vehicle.id,kind,id:gerarId(),created:Date.now(),busy:false,saved:false};fleetEditor=editor;
        const input=(id,label,type,value='',required=false)=>`<div class="form-group"><label for="tgt-fleet-${id}">${label}</label><input id="tgt-fleet-${id}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='number'?'min="0" step="any" inputmode="decimal"':''}></div>`;
        const description='<div class="form-group"><label for="tgt-fleet-description">Descrição</label><textarea id="tgt-fleet-description" rows="3" required></textarea></div>';
        let body='';
        if(kind==='documento')body='<div class="form-group"><label for="tgt-fleet-file">Documento ou fotografia</label><input id="tgt-fleet-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></div>';
        else if(kind==='km')body=input('km','Quilómetros atuais','number',vehicle.km??0,true);
        else if(kind==='sinistro')body=input('date','Data','date',today(),true)+description+input('insurer','Seguradora','text',vehicle.seguroSeguradora||'')+'<div class="form-group"><label for="tgt-fleet-state">Estado</label><select id="tgt-fleet-state"><option value="aberto">Aberto</option><option value="em_processo">Em processo</option><option value="resolvido">Resolvido</option></select></div>';
        else body=input('date','Data','date',today(),true)+input('km','Quilómetros','number',vehicle.km??0)+description+input('cost','Custo (€)','number')+input('next-date',kind==='inspecao'?'Próxima inspeção':'Próxima manutenção (data)','date','',kind==='inspecao')+(kind==='manutencao'?input('next-km','Próxima manutenção (km)','number'):'');
        $('modalGenericoTitulo').textContent=names[kind];
        fields.innerHTML=`<div class="tgt-fleet-form"><p class="tgt-message">${esc(vehicle.matricula)} · ${esc(vehicle.marcaModelo||'')}</p>${body}<p id="tgt-fleet-feedback" role="status" aria-live="polite"></p></div>`;
        const actions=$('modalGenericoAcoes') || form.querySelector('.modal-actions');
        if(actions)actions.innerHTML='<button type="button" class="tgt-button" data-tgt-action="fleet-cancel">Cancelar</button><button type="submit" class="tgt-button tgt-primary">Guardar</button>';
        form.onsubmit=event=>{event.preventDefault();return fleetSave(editor,form);};
        overlay.classList.add('open');
    }
    async function fleetSave(editor,form) {
        if(editor.busy || !fleetEditorCurrent(editor) || !form.reportValidity())return;
        const value=id=>$('tgt-fleet-'+id)?.value || '';
        const numeric=id=>{const raw=value(id);if(raw==='')return null;const n=Number(raw);if(!Number.isFinite(n)||n<0)throw new Error('Indica valores numéricos válidos, iguais ou superiores a zero.');return n;};
        const feedback=message=>{if(fleetEditor===editor && $('tgt-fleet-feedback'))$('tgt-fleet-feedback').textContent=message;};
        const guard=()=>{if(!fleetEditorCurrent(editor))throw new Error('A sessão ou a atribuição da viatura mudou. Volta a abrir a Frota.');};
        const buttons=[...form.querySelectorAll('button')];editor.busy=true;buttons.forEach(b=>b.disabled=true);feedback('A guardar…');
        try {
            guard();
            let record,collection,table,patch;
            const vehicle=fleetVehicle();
            if(editor.kind==='documento'){
                const file=$('tgt-fleet-file')?.files?.[0];if(!file)throw new Error('Seleciona um documento.');
                if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Escolhe um PDF ou uma imagem JPG, PNG ou WebP.');
                const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Não foi possível ler o ficheiro.'));reader.readAsDataURL(file);});guard();
                collection='veiculoDocumentos';table='veiculo_documentos';record={id:editor.id,adminId:editor.tenantId,veiculoId:editor.vehicleId,nome:file.name,ficheiro:encoded,dataCriacao:editor.created};
            }else if(editor.kind==='sinistro'){
                collection='veiculoSinistros';table='veiculo_sinistros';record={id:editor.id,adminId:editor.tenantId,veiculoId:editor.vehicleId,condutorId:editor.personId,data:value('date'),descricao:value('description').trim(),seguradora:value('insurer').trim(),estado:value('state'),dataCriacao:editor.created};
            }else if(editor.kind==='km'){
                const km=numeric('km');if(km===null)throw new Error('Indica os quilómetros atuais.');patch={km,km_data:today()};
            }else{
                collection='veiculoIntervencoes';table='veiculo_intervencoes';const km=numeric('km');
                record={id:editor.id,adminId:editor.tenantId,veiculoId:editor.vehicleId,tipo:editor.kind,data:value('date'),km,descricao:value('description').trim(),custo:numeric('cost'),proximaData:value('next-date')||null,proximaKm:editor.kind==='manutencao'?numeric('next-km'):null,dataCriacao:editor.created};
                patch={};if(km!==null && km>Number(vehicle.km||0)){patch.km=km;patch.km_data=record.data;}
                if(editor.kind==='inspecao')patch.inspecao_validade=record.proximaData;
            }
            // Re-read the persisted assignment before writing, even if the local list is stale.
            const assignment=await supa.from('funcionarios').select('id,admin_id,veiculo_id').eq('id',editor.personId).eq('admin_id',editor.tenantId).single();guard();
            if(assignment.error)throw assignment.error;
            if(assignment.data?.veiculo_id!==editor.vehicleId || assignment.data?.admin_id!==editor.tenantId || assignment.data?.id!==editor.personId)throw new Error('Esta viatura já não te está atribuída. Atualiza a Frota.');
            if(record){
                const payload=M[collection].to(record);
                const result=await supa.from(table).upsert(payload,{onConflict:'id'}).select('*').single();
                if(result.error)throw result.error;
                if(result.data?.id!==editor.id || result.data?.admin_id!==editor.tenantId || result.data?.veiculo_id!==editor.vehicleId)throw new Error('O servidor não confirmou o registo.');
                editor.saved=true;guard();fleetRemember(collection,M[collection].from(result.data));
            }
            if(patch && Object.keys(patch).length){
                guard();const result=await supa.from('veiculos').update(patch).eq('id',editor.vehicleId).eq('admin_id',editor.tenantId).select('*').single();
                if(result.error)throw result.error;
                if(result.data?.id!==editor.vehicleId || result.data?.admin_id!==editor.tenantId)throw new Error('O servidor não confirmou a atualização da viatura.');
                guard();fleetRemember('veiculos',M.veiculos.from(result.data));
            }
            guard();fleetEditor=null;$('modalGenericoOverlay').classList.remove('open');fleet();
            if(typeof _guardarCacheLocal==='function')void Promise.resolve(_guardarCacheLocal()).catch(()=>{});
        }catch(error){feedback((editor.saved?'O registo foi guardado, mas a atualização da viatura não ficou concluída. Podes voltar a guardar sem duplicar. ':'Não foi possível guardar. ')+(error.message||'Verifica a ligação e tenta novamente.'));}
        finally{editor.busy=false;buttons.forEach(b=>b.disabled=false);}
    }
    function fleet() {
        if(!enabled() || u()?.role!=='funcionario')return;
        view='fleet';const content=panel('A minha viatura');if(!content)return;
        if(!_licencaValidaTenant() || typeof moduloFrotaAtivo!=='function' || !moduloFrotaAtivo(adminDoUtilizador())) {
            content.insertAdjacentHTML('beforeend','<p class="tgt-message">A Frota não está disponível na licença da tua empresa.</p>');menu();return;
        }
        const person=rows('funcionarios').find(p=>p.id===u().id);
        const vehicle=person?.veiculoId && rows('veiculos').find(v=>v.id===person.veiculoId);
        if(!vehicle){content.insertAdjacentHTML('beforeend','<p class="tgt-message">Não tens nenhuma viatura atribuída. Contacta o responsável da empresa.</p>');menu();return;}
        const date=value=>{if(!value)return 'Por indicar';if(/^\d{4}-\d{2}-\d{2}/.test(String(value)))return String(value).slice(0,10).split('-').reverse().join('/');const parsed=new Date(value);return Number.isFinite(parsed.getTime())?parsed.toLocaleDateString('pt-PT'):'Por indicar';};
        const number=value=>value==null || value===''?'Por indicar':Number.isFinite(Number(value))?Number(value).toLocaleString('pt-PT'):'Por indicar';
        const detail=(label,value)=>`<div><dt>${esc(label)}</dt><dd>${esc(value || 'Por indicar')}</dd></div>`;
        const section=(title,body)=>`<section class="tgt-fleet-card"><h3>${title}</h3>${body}</section>`;
        const linked=key=>rows(key).filter(row=>row.veiculoId===vehicle.id);
        const documents=linked('veiculoDocumentos'),history=linked('veiculoIntervencoes').sort((a,b)=>String(b.data||'').localeCompare(String(a.data||''))),incidents=linked('veiculoSinistros').sort((a,b)=>String(b.data||'').localeCompare(String(a.data||'')));
        const safeFile=value=>/^(https?:\/\/)/i.test(String(value||'')) || /^data:(?:application\/pdf|image\/(?:png|jpe?g|webp));base64,[a-z0-9+/=\s]+$/i.test(String(value||''))?String(value):'';
        content.insertAdjacentHTML('beforeend',`<div class="tgt-fleet-actions">${[['km','gauge-high','Atualizar km'],['manutencao','screwdriver-wrench','Manutenção'],['inspecao','clipboard-check','Inspeção'],['documento','file-arrow-up','Documento'],['sinistro','car-burst','Sinistro']].map(([kind,ico,label])=>button(icon(ico)+' '+label,'fleet-'+kind)).join('')}</div>`+section(`${icon('car')} ${esc(vehicle.matricula || 'Viatura atribuída')}`,`<p class="tgt-message">${esc(vehicle.marcaModelo || 'Marca / modelo por indicar')}</p><dl class="tgt-fleet-details">${detail('Ano',vehicle.ano)}${detail('Combustível',vehicle.combustivel)}${detail('Quilómetros',number(vehicle.km)+' km')}${detail('Último registo de km',date(vehicle.kmData))}${detail('Inspeção válida até',date(vehicle.inspecaoValidade))}${detail('Seguro válido até',date(vehicle.seguroValidade))}${detail('Seguradora',vehicle.seguroSeguradora)}</dl>${vehicle.observacoes?`<h4>Observações</h4><p class="tgt-note-text">${esc(vehicle.observacoes)}</p>`:''}`)
            +section('Documentos',documents.length?`<ul class="tgt-fleet-list">${documents.map(doc=>{const url=safeFile(doc.ficheiro);return `<li><strong>${esc(doc.nome || 'Documento')}</strong><small>${esc(date(doc.dataCriacao))}</small>${url?`<a class="tgt-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('file-arrow-down')} Abrir documento</a>`:'<small>Ficheiro indisponível</small>'}</li>`;}).join('')}</ul>`:'<p class="tgt-message">Sem documentos registados.</p>')
            +section('Inspeções e manutenções',history.length?`<ul class="tgt-fleet-list">${history.map(item=>`<li><strong>${esc(item.tipo==='inspecao'?'Inspeção':item.tipo==='manutencao'?'Manutenção':item.tipo || 'Intervenção')}</strong><small>${esc(date(item.data))} · ${esc(number(item.km))} km</small><p class="tgt-note-text">${esc(item.descricao || 'Sem descrição')}</p><dl class="tgt-fleet-details">${detail('Custo',item.custo==null?'Por indicar':number(item.custo)+' €')}${detail('Próxima data',date(item.proximaData))}${detail('Próximos quilómetros',item.proximaKm==null?'Por indicar':number(item.proximaKm)+' km')}</dl></li>`).join('')}</ul>`:'<p class="tgt-message">Sem inspeções ou manutenções registadas.</p>')
            +section('Sinistros',incidents.length?`<ul class="tgt-fleet-list">${incidents.map(item=>`<li><strong>${esc(date(item.data))} · ${esc(item.estado || 'Estado por indicar')}</strong><p class="tgt-note-text">${esc(item.descricao || 'Sem descrição')}</p><small>${esc(item.seguradora || 'Seguradora por indicar')}</small></li>`).join('')}</ul>`:'<p class="tgt-message">Sem sinistros registados.</p>'));
        menu();
    }
    function navigate(open) {const result=open();window.scrollTo({top:0,behavior:'auto'});return result;}
    function passportTarget(job) {
        const customerId = job?.row?.clienteId, localId = job?.row?.localId || '';
        if (!customerId || !window.TGPassport?.scope(customerId, localId)) return null;
        return { customerId, localId };
    }
    function openPassport(job) {
        const target = passportTarget(job); if (!target) return;
        $('modalGenericoOverlay')?.classList.remove('open');
        return window.TGPassport.open(target.customerId, target.localId);
    }
    function notes(job) {
        const overlay=$('modalGenericoOverlay'),fields=$('modalGenericoCampos'),form=$('modalGenericoForm');if(!overlay||!fields||!form)return;
        $('modalGenericoTitulo').textContent='Notas · '+label(job);
        fields.innerHTML=`<section class="tgt-notes"><h3>${esc(job.title)}</h3><p class="tgt-message">Observações da ${job.kind==='os'?'ordem de serviço':'obra'}</p><p class="tgt-note-text">${esc(job.row.observacoes||'Sem observações registadas.')}</p><div class="tgt-note-actions">${passportTarget(job)?button(icon('id-card')+' Ver passaporte de instalação','passport',job):'<p class="tgt-message">Passaporte de instalação indisponível neste trabalho.</p>'}${button('Abrir relatórios','reports',job)}</div></section>`;
        form.onsubmit=event=>{event.preventDefault();_fecharModalGenerico();};
        const close=overlay.querySelector('.modal-actions .btn-success');if(close){close.style.display='';close.textContent='Fechar';}
        overlay.classList.add('open');
    }
    function details(job,tab) {
        if(job.kind==='os'){abrirVerOS(job.id);if(tab&&typeof _verOsMostrar==='function')_verOsMostrar(job.id,tab);}
        else abrirObraLongaDetalhe(job.id,tab==='relatorios'?'relatorios':tab==='materiais'?'materiais':'resumo');
    }

    // A wizard groups the existing fields without copying them or replacing native save,
    // cancellation, material consumption, clock rollback or report completion handlers.
    function protectFieldFont(field, wizard) {
        if (!field.matches?.('input,textarea,select') || ['hidden','checkbox','radio','range','color'].includes(field.type)) return;
        if (!wizard.fonts.has(field)) wizard.fonts.set(field, [field.style.getPropertyValue('font-size'), field.style.getPropertyPriority('font-size')]);
        const size = Math.max(16, parseFloat(getComputedStyle(field).fontSize) || 16);
        // Keep the shared focus minimum effective even under a reduced container zoom.
        field.style.setProperty('font-size', 'max(' + size + 'px, var(--tg-form-focus-min, 16px))', 'important');
    }
    function installWizard() {
        if(!enabled())return;
        const form=$('modalForm'),fields=$('modalCampos'),overlay=$('modalOverlay');
        if(!form||!fields||!overlay?.classList.contains('open')||!$('fo_descricao')||wizards.has(form))return;
        const children=[...fields.children];if(!children.length)return;
        const submit=$('modalSubmitBtn');if(!submit)return;
        const wizard={form,fields,submit,submitText:submit.innerHTML,noValidate:form.noValidate,step:0,parts:[],root:null,fonts:new Map()};
        const root=document.createElement('div');root.className='tgt-wizard';
        root.innerHTML='<p class="tgt-eyebrow">FOLHA DE OBRA</p><nav class="tgt-wizard-tabs" aria-label="Etapas da folha"><button type="button" data-tgt-step="0">1 · Trabalho</button><button type="button" data-tgt-step="1">2 · Materiais</button><button type="button" data-tgt-step="2">3 · Rever</button></nav>';
        const pages=[0,1,2].map(i=>{const page=document.createElement('section');page.className='tgt-wizard-page';page.dataset.tgtPage=i;root.append(page);return page;});
        const review=document.createElement('div');review.className='tgt-review';review.setAttribute('aria-live','polite');pages[2].append(review);
        children.forEach(node=>{
            let step=0;
            if(node.id==='fo_assinatura_cont')step=2;
            else if(node.id==='fo_plano_materiais'||node.querySelector('#fo_mat_sim,#fo_materiais'))step=1;
            wizard.parts.push({node,step});pages[step].append(node);
        });
        const actions=document.createElement('div');actions.className='tgt-wizard-actions';actions.innerHTML=button('Voltar','wizard-back')+button('Continuar','wizard-next',null,true);root.append(actions);
        fields.append(root);wizard.root=root;wizard.pages=pages;wizard.review=review;form.noValidate=true;
        root.querySelectorAll('input,textarea,select').forEach(field => protectFieldFont(field, wizard));
        wizards.set(form,wizard);setStep(wizard,0);
    }
    function validate(wizard,step) {
        const invalid=[...wizard.pages[step].querySelectorAll('input,textarea,select')].find(el=>el.willValidate&&!el.validity.valid);
        if(invalid){setStep(wizard,step);invalid.reportValidity();return false;}
        if(step===1&&$('fo_mat_sim')&&!$('fo_mat_sim').classList.contains('ativo')&&!$('fo_mat_nao')?.classList.contains('ativo')){
            setStep(wizard,1);let error=wizard.pages[1].querySelector('.tgt-error');
            if(!error){error=document.createElement('p');error.className='tgt-error';error.setAttribute('role','alert');wizard.pages[1].prepend(error);}
            error.textContent='Indica se usaste materiais: Sim ou Não.';$('fo_mat_sim').focus();return false;
        }
        wizard.pages[step].querySelector('.tgt-error')?.remove();return true;
    }
    function setStep(wizard,step) {
        wizard.step=step;
        wizard.pages.forEach((page,i)=>{page.hidden=i!==step;});
        wizard.root.querySelectorAll('[data-tgt-step]').forEach((b,i)=>{b.setAttribute('aria-current',i===step?'step':'false');});
        wizard.root.querySelector('[data-tgt-action="wizard-back"]').hidden=step===0;
        wizard.root.querySelector('[data-tgt-action="wizard-next"]').hidden=step===2;
        wizard.submit.hidden=step!==2;
        wizard.submit.innerHTML='Confirmar e guardar folha';
        if(step===2){
            const materialRows=[...document.querySelectorAll('#fo_plano_materiais .fo-consumo, #fo_plano_materiais .fo-consumo-extra')].filter(input=>Number(input.value)>0).map(input=>{
                const art=rows('artigos').find(a=>a.id===input.dataset.artigo);
                const name=art?.nome||input.parentElement?.parentElement?.firstElementChild?.textContent||'Material';
                return name+': '+input.value+(art?.unidade?' '+art.unidade:'');
            });
            const resumoMateriais=document.querySelector('[data-tg-material-summary]')?.textContent;
            const notes=$('fo_materiais')?.value?.trim();
            const used=$('fo_mat_sim')?.classList.contains('ativo');
            wizard.review.innerHTML=`<h3>Confirma antes de guardar</h3><dl><dt>Obra / OS</dt><dd>${esc($('fo_obra_desc')?.value)}</dd><dt>Data</dt><dd>${esc($('fo_data')?.value?.split('-').reverse().join('/')||'')}</dd><dt>Trabalho realizado</dt><dd>${esc($('fo_descricao')?.value)}</dd><dt>Horas trabalhadas</dt><dd>${esc(horasMinutos($('fo_horas')?.value||0))}</dd><dt>Materiais</dt><dd>${esc(resumoMateriais || materialRows.join(' · ')|| (used?'Sem quantidades de material indicadas':'Sem materiais'))}${notes?'<br>'+esc(notes):''}</dd></dl><p>A folha só fica guardada depois de confirmares.</p>`;
            // The native "Assinar" button measures the visible canvas before drawing.
            // Never initialize it again here: going back or rotating must retain the ink.
        }
    }
    function removeWizard(wizard) {
        wizard.fonts.forEach(([value, priority], field) => { if (value) field.style.setProperty('font-size', value, priority); else field.style.removeProperty('font-size'); });
        if(wizard.root.parentElement===wizard.fields)wizard.parts.forEach(({node})=>wizard.fields.append(node));wizard.root.remove();
        wizard.submit.hidden=false;wizard.submit.innerHTML=wizard.submitText;wizard.form.noValidate=wizard.noValidate;wizards.delete(wizard.form);
    }
    let pendingExitJob=null, nativePauseLabel=null;
    function updateExitMenu() {
        const overlay=$('modalSimNaoOverlay'),choice=$('modalSimNaoAlmocoBtn');
        if(!choice)return;
        if(!overlay?.classList.contains('open')){
            if(nativePauseLabel===null)return;
            choice.hidden=false;
            choice.innerHTML=nativePauseLabel;
            nativePauseLabel=null;
            overlay?.removeAttribute('data-tgt-work-exit');
            pendingExitJob=null;
            return;
        }
        if(!enabled()||!pendingExitJob)return;
        if(nativePauseLabel===null)nativePauseLabel=choice.innerHTML;
        const canPause=attendance(), isWork=pendingExitJob.kind==='obra';
        overlay.toggleAttribute('data-tgt-work-exit',isWork);
        choice.hidden=!canPause;
        choice.style.display=canPause?'':'none';
        if(canPause)choice.innerHTML=icon('pause')+(isWork?' Pausar obra':' Pausar OS');
    }
    // Cancel the native exit before recording a personal pause. The general
    // attendance clock and the other technicians' sessions keep running.
    document.addEventListener('click',event=>{
        const overlay=$('modalSimNaoOverlay');
        if(!enabled()||!pendingExitJob||!overlay?.classList.contains('open')||!overlay.contains(event.target))return;
        const pause=$('modalSimNaoAlmocoBtn');
        if(pause?.contains(event.target)&&attendance()){
            event.preventDefault();event.stopImmediatePropagation();
            const job=pendingExitJob;
            pendingExitJob=null;
            if(typeof _modalSimNaoResponder==='function')_modalSimNaoResponder(null);
            setTimeout(()=>pauseWork(job),0);
        }else if(event.target.closest('button')){
            pendingExitJob=null;
        }
    },true);
    if($('modalSimNaoOverlay'))new MutationObserver(updateExitMenu)
        .observe($('modalSimNaoOverlay'),{attributes:true,attributeFilter:['class']});
    let pauseBusy=false;
    async function pauseWork(job) {
        if(pauseBusy||!job?.open||!enabled()||!attendance())return;
        const active=job.kind==='os'
            ? rows('ponto').find(p=>p.id===job.open.id&&p.funcionarioId===u()?.id&&p.servicoId===job.id&&!p.saida)
            : rows('obraPontoLonga').find(p=>p.id===job.open.id&&p.funcionarioId===u()?.id&&p.obraId===job.id&&!p.saida);
        if(!active)return;
        pauseBusy=true;
        const oldExit=active.saida,oldReason=active.motivoSaida;
        active.saida=new Date().toTimeString().slice(0,8);
        active.motivoSaida='pausa';
        try {
            await guardarDados(dados);
            renderizarTudo();
            refresh();
        }catch(error){
            active.saida=oldExit;
            if(oldReason===undefined)delete active.motivoSaida;else active.motivoSaida=oldReason;
            const message='Não foi possível confirmar a pausa. Tenta novamente: '+(error?.message||'falha de ligação');
            if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
        }finally{pauseBusy=false;}
    }
    let pausedExitBusy=false;
    async function exitPausedWork(job) {
        if(pausedExitBusy||!enabled()||completed(job)||!pausedWork(job))return;
        if(job.kind==='os'&&job.date!==today())return;
        const point=latestPersonalPoint(job,today());
        if(!point?.saida||point.motivoSaida!=='pausa')return;
        if(!window.confirm('Registar a saída desta intervenção? As horas ficam registadas até ao início da pausa. Podes regressar à intervenção mais tarde.'))return;
        // The pause already closed the working interval. Only its reason changes;
        // never reopen the clock or move the recorded end time to the present.
        pausedExitBusy=true;
        point.motivoSaida='saida';
        try{
            await guardarDados(dados);
            renderizarTudo();
            refresh();
        }catch(error){
            point.motivoSaida='pausa';
            refresh();
            const message='Não foi possível confirmar a saída. Tenta novamente: '+(error?.message||'falha de ligação');
            if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
        }finally{pausedExitBusy=false;}
    }
    function pendingPersonalOS() {
        const relevant=rows('ponto').filter(p=>p.funcionarioId===u()?.id&&p.servicoId&&p.entrada);
        const latest=new Map();
        for(const p of relevant) {
            const key=p.servicoId;
            const stamp=String(p.data||'')+'T'+String(p.entrada||'');
            const old=latest.get(key);
            if(!old||stamp>=old.stamp)latest.set(key,{record:p,stamp});
        }
        return [...latest].filter(([id,item])=>{
            const os=rows('servicos').find(s=>s.id===id);
            if(!os||done(os.status))return false;
            return !item.record.saida||item.record.motivoSaida==='pausa';
        }).map(([id,item])=>{
            const os=rows('servicos').find(s=>s.id===id);
            return 'OS '+(os.numeroRegisto||id);
        });
    }
    function handleGeneralClock() {
        if(!attendance())return;
        if(isOnLunch())return denyLunchEntry();
        if(!personalClock())return picarPonto();
        const pending=pendingPersonalOS();
        if(pending.length) {
            const message='Antes de dar saída de serviço, regressa às seguintes OS e seleciona Terminar por hoje ou Terminar OS: '+pending.join(', ')+'.';
            if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
            return;
        }
        if(typeof abrirSliderConfirmacao!=='function') {
            if(typeof mostrarErro==='function')mostrarErro('A confirmação por arrastar está indisponível.');
            return;
        }
        if(jobs().some(job=>job.open)||(typeof _pausaAlmocoPendente==='function'&&_pausaAlmocoPendente())){
            if(typeof mostrarErro==='function')mostrarErro('Pausa ou termina primeiro a intervenção em curso antes de dares saída do dia.');
            else alert('Pausa ou termina primeiro a intervenção em curso antes de dares saída do dia.');
            return;
        }
        abrirSliderConfirmacao('Dar saída','Confirma a saída do serviço. Arrasta para confirmar.',()=>{
            // Reuse the native end-of-day persistence and its optional mileage flow.
            // Resolve its existing question immediately with "saida"; lunch is separate.
            const pending=picarPonto();
            const popup=$('modalGenericoOverlay');
            if(popup?.classList.contains('open')
                &&popup.querySelector('[onclick*="_responderSaidaOuAlmoco"]')
                &&typeof _responderSaidaOuAlmoco==='function') {
                _responderSaidaOuAlmoco('saida');
            }
            return pending;
        });
    }
    function handleLunch() {
        if(!attendance())return;
        const current=personalClock();
        const generalRecords=rows('ponto').filter(p=>p.funcionarioId===u()?.id&&!p.servicoId&&!p.obraId&&p.data===today()&&p.entrada);
        if(current){
            if(generalRecords.some(p=>p.pausaAlmoco&&p.saida))return;
            if(jobs().some(job=>job.open)||typeof _pausaAlmocoPendente==='function'&&_pausaAlmocoPendente()){
                const message='Pausa primeiro a OS ou obra em curso antes de saíres para almoço.';
                if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
                return;
            }
            if(typeof abrirSliderConfirmacao!=='function') {
                const message='A confirmação por arrastar está indisponível. Não foi registada a saída para almoço.';
                if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
                return;
            }
            // Require a deliberate slide before invoking the native attendance
            // workflow. Re-check the clock and active work at confirmation time.
            return abrirSliderConfirmacao('Sair para almoço','Arrasta para confirmar a saída para almoço.',()=>{
                const stillOpen=personalClock();
                const taken=rows('ponto').some(p=>p.funcionarioId===u()?.id&&!p.servicoId&&!p.obraId&&p.data===today()&&p.pausaAlmoco&&p.saida);
                if(!enabled()||!attendance()||!stillOpen||taken||jobs().some(job=>job.open)
                    ||(typeof _pausaAlmocoPendente==='function'&&_pausaAlmocoPendente())) {
                    const message='Não é possível confirmar o almoço. Atualiza o estado das intervenções e tenta novamente.';
                    if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);
                    return;
                }
                // Native flow remains responsible for persistence and lunch flags.
                const operation=picarPonto();
                const popup=$('modalGenericoOverlay');
                if(popup?.classList.contains('open')&&popup.querySelector('[onclick*="_responderSaidaOuAlmoco"]')&&typeof _responderSaidaOuAlmoco==='function'){
                    _responderSaidaOuAlmoco('almoco');
                }
                return operation;
            });
        }
        const last=generalRecords[generalRecords.length-1];
        if(last?.pausaAlmoco&&last.saida)return picarPonto();
    }
    function updatePointSummaryActions() {
        const point=$('secao-ponto');
        if(!point)return;
        point.querySelectorAll('button').forEach(control=>{
            const label=normal(control.textContent).replace(/\s+/g,' ').trim();
            if(/^(picar|dar) saida$/.test(label)) {
                if(enabled()){control.hidden=true;control.dataset.tgtHiddenClockOut='true';}
                else if(control.dataset.tgtHiddenClockOut==='true'){control.hidden=false;delete control.dataset.tgtHiddenClockOut;}
            }
        });
    }
    function refresh() {
        if(refreshing)return;refreshing=true;
        try {
            const on=enabled(),key=JSON.stringify([u()?.id,u()?.adminId,u()?.role]);
            if(fleetEditor && !fleetEditorCurrent(fleetEditor)){fleetEditor=null;$('modalGenericoOverlay')?.classList.remove('open');}
            if((key!==identity || !on) && view==='fleet'){$('painelGrupoMobileConteudo')?.replaceChildren();if($('painelGrupoMobile'))$('painelGrupoMobile').style.display='none';}
            if(key!==identity){identity=key;view='home';selected='';weekDay='';wizards.forEach(removeWizard);}
            document.body.classList.toggle('tgt-active',on);
            if(on){prepareHome();menu();renderHome();if(view==='jobs')workList();if(view==='works')worksList();if(view==='fleet')fleet();installWizard();}
            else if(wasEnabled){
                document.body.classList.remove('tgt-profile');$('menuInferiorMobile')?.classList.remove('tgt-nav');$('painelGrupoMobileConteudo')?.classList.remove('tgt-panel');
                wizards.forEach(removeWizard);if($('omeudia'))delete $('omeudia').dataset.tgtHtml;
                _montarMenuInferiorMobile();renderizarOMeuDia();
                if(!document.querySelector('.section-container.active')&&view==='home')_mostrarInicioConteudo();
            }
            updateLeaveBalance();updatePointSummaryActions();wasEnabled=on;
        }finally{refreshing=false;}
    }
    // Reconcile from the existing local clock records. No network reads or new picagens.
    // This stays independent of the large dashboard render and of Realtime delivery.
    function reconcileClock(force=false) {
        if(!enabled() || document.hidden)return;
        const personal=key=>rows(key).filter(p=>p.funcionarioId===u().id).map(p=>[p.id,p.servicoId,p.obraId,p.data,p.entrada,p.saida,p.pausaAlmoco,p.motivoSaida]);
        const key=JSON.stringify([u().id,tenant(),u().role,today(),personal('ponto'),personal('obraPontoLonga'),
            rows('servicos').map(s=>[s.id,s.status,s.data,s.funcionariosIds,s.funcionarioId]),
            rows('obras').map(o=>[o.id,o.estado,o.responsaveisIds,o.responsavelId])]);
        if(force || key!==lastClockState || $('omeudia')?.firstElementChild!==homeRoot){
            refresh();lastClockState=key;
        }
    }
    function reconcileClockSafely(force=false) {
        try{reconcileClock(force);}catch(error){console.warn('Atualizar estado da intervenção:',error);}
    }
    function wrap(name,fn) {const original=window[name];if(typeof original==='function')window[name]=function(...args){return fn.call(this,original,args);};}
    wrap('guardarDados',function(original,args){
        const result=original.apply(this,args);
        reconcileClockSafely(true);
        // Preserve the native promise and its rejection for callers that await confirmation.
        if(result && typeof result.then==='function')result.then(()=>reconcileClockSafely(true),()=>reconcileClockSafely(true));
        return result;
    });
    wrap('_ehPerfilMobile',function(original,args){return enabled()||original.apply(this,args);});
    wrap('_layoutUsaSidebarShell',function(original,args){return enabled()?false:original.apply(this,args);});
    // The same guards cover entry actions reached from old cards or a stale modal.
    function entryAllowed(id,kind) {return jobs().some(job=>job.kind===kind&&job.id===id&&!completed(job)&&(kind!=='os'||job.date===today()));}
    function denyOtherDay() {const text='Só podes iniciar os trabalhos atribuídos para hoje que ainda não concluíste.';if(typeof mostrarErro==='function')mostrarErro(text);else alert(text);}
    wrap('picarPontoOS',function(original,args){
        if(enabled()&&args[1]==='entrada'&&isOnLunch())return denyLunchEntry();
        if(enabled()&&args[1]==='entrada'&&!entryAllowed(args[0],'os'))return denyOtherDay();
        return original.apply(this,args);
    });
    wrap('obraLongaPicarEntrada',function(original,args){
        if(enabled()&&isOnLunch())return denyLunchEntry();
        if(enabled()&&!entryAllowed(args[0],'obra'))return denyOtherDay();
        return original.apply(this,args);
    });
    wrap('renderizarOMeuDia',function(original,args){if(enabled())return renderHome();return original.apply(this,args);});
    wrap('renderizarPedidosFunc',function(original,args){const result=original.apply(this,args);updateLeaveBalance();return result;});
    wrap('_mostrarInicioConteudo',function(original,args){if(enabled())return home();return original.apply(this,args);});
    wrap('_montarMenuInferiorMobile',function(original,args){const result=original.apply(this,args);if(enabled()){document.body.classList.add('tgt-active');menu();}return result;});
    wrap('_voltarMeuDia',function(original,args){if(enabled())return home();return original.apply(this,args);});
    wrap('_abrirGrupoMobile',function(original,args){if(enabled()){view='group';prepareHome();}const result=original.apply(this,args);if(enabled())menu();return result;});
    wrap('abrirSecao',function(original,args){if(enabled()&&u()?.role==='funcionario'&&args[0]==='frota')return fleet();if(enabled()&&args[0]==='obras-longa')return worksList();if(enabled()&&['agenda-obras','servicos'].includes(args[0]))return workList();if(enabled())view=args[0]==='folhas'?'records':args[0]==='pedidos'?'leave':'section';const result=original.apply(this,args);if(enabled())menu();updatePointSummaryActions();return result;});
    for(const name of ['criarFolhaDaOS','criarFolhaDaObra'])wrap(name,function(original,args){wizards.forEach(removeWizard);const result=original.apply(this,args);installWizard();return result;});
    wrap('abrirModal',function(original,args){wizards.forEach(removeWizard);return original.apply(this,args);});
    document.addEventListener('submit',event=>{
        const wizard=wizards.get(event.target);if(!wizard)return;
        if(wizard.step<2){event.preventDefault();event.stopImmediatePropagation();if(validate(wizard,wizard.step))setStep(wizard,wizard.step+1);return;}
        for(const i of [0,1,2])if(!validate(wizard,i)){event.preventDefault();event.stopImmediatePropagation();return;}
        // Preserve the original submit handler and its error reporting. Do not mark a job
        // complete or claim a save locally; server confirmation stays with the native flow.
    },true);
    document.addEventListener('click',event=>{
        const control=event.target.closest('[data-tgt-nav],[data-tgt-action],[data-tgt-card],[data-tgt-step],[data-tgt-travel],[data-tgt-day]');
        if(!control||!enabled())return;
        if(control.dataset.tgtAction==='fleet-cancel'){if(!fleetEditor?.busy){fleetEditor=null;$('modalGenericoOverlay')?.classList.remove('open');}return;}
        if(control.dataset.tgtAction?.startsWith('fleet-'))return fleetEdit(control.dataset.tgtAction.slice(6));
        if(control.dataset.tgtDay){if(weekDays().some(day=>day.date===control.dataset.tgtDay)){weekDay=control.dataset.tgtDay;workList();document.querySelector('[data-tgt-day="'+weekDay+'"]')?.focus({preventScroll:true});}return;}
        if(control.dataset.tgtAction==='weekly-details'){const job=weekJobs().find(job=>job.id===control.dataset.tgtId);if(job)return details(job);return;}
        if(control.dataset.tgtTravel){const job=jobs().find(j=>j.kind==='os'&&j.id===control.dataset.tgtTravel);if(job&&typeof _registarKmViagemOS==='function')_registarKmViagemOS(job.id);return;}
        if(control.dataset.tgtNav){switch(control.dataset.tgtNav){case'home':return navigate(home);case'jobs':weekDay=today();return navigate(workList);case'works':return navigate(worksList);case'fleet':return navigate(fleet);case'records':if(permitted('folhas'))return abrirSecao('folhas');return;case'more':return navigate(more);}}
        if(control.dataset.tgtCard){if(permitted(control.dataset.tgtCard))document.querySelector(`#cardsGrid [data-card="${CSS.escape(control.dataset.tgtCard)}"]`)?.click();return;}
        const wizard=wizards.get(control.closest('form'));
        if(control.dataset.tgtStep!==undefined&&wizard){const target=Number(control.dataset.tgtStep);if(target<=wizard.step){setStep(wizard,target);return;}for(let i=wizard.step;i<target;i++)if(!validate(wizard,i))return;setStep(wizard,target);return;}
        switch(control.dataset.tgtAction){
            case'jobs':weekDay=today();return navigate(workList);case'works':return navigate(worksList);case'profile':return abrirEditarPerfil();case'point':if(permitted('ponto'))abrirSecao('ponto');return;
            case'sheets':if(permitted('folhas'))abrirSecao('folhas');return;
            case'leave':if(permitted('pedidos'))return navigate(()=>abrirSecao('pedidos'));return;
            case'clock':return handleGeneralClock();
            case'lunch':return handleLunch();
            case'wizard-back':if(wizard)setStep(wizard,Math.max(0,wizard.step-1));return;
            case'wizard-next':if(wizard&&validate(wizard,wizard.step))setStep(wizard,Math.min(2,wizard.step+1));return;
        }
        const job=findJob(control);if(!job)return;
        if(job.recoveryOnly&&control.dataset.tgtAction!=='exit')return;
        switch(control.dataset.tgtAction){
            case'choose':if(jobs().some(other=>other.open&&(other.id!==job.id||other.kind!==job.kind)))return details(job);selected=job.kind+':'+job.id;if(job.kind==='obra')return navigate(worksList);view='home';_fecharSecaoAbertaMobile();if($('painelGrupoMobile'))$('painelGrupoMobile').style.display='none';prepareHome();renderHome();window.scrollTo({top:0,behavior:'auto'});return;
            case'details':return details(job);
            case'photos':return job.kind==='obra'?(window.TGEntityPhotos?.openObra(job.id)||details(job,'fotos')):(window.TGOSPhotos?.open(job.id)||details(job,'fotos'));
            case'notes':return notes(job);
            case'passport':return openPassport(job);
            case'reports':return details(job,'relatorios');
            case'materials':return details(job,'materiais');
            case'start':if(isOnLunch())return denyLunchEntry();if(completed(job))return;if(express()&&job.kind==='os')return criarFolhaDaOS(job.id);if(job.open)return;
                if(!attendance()&&(jobs().some(other=>other.open&&(other.id!==job.id||other.kind!==job.kind))||pendingPersonalOS().length)){
                    const active=jobs().find(other=>other.open&&(other.id!==job.id||other.kind!==job.kind));
                    const message=active?'Tens '+label(active)+' em execução. Termina por hoje ou termina a intervenção antes de iniciar outra OS.':'Tens OS por regularizar: '+pendingPersonalOS().join(', ')+'. Regressa e seleciona Terminar por hoje ou Terminar OS.';
                    if(typeof mostrarErro==='function')mostrarErro(message);else alert(message);return;
                }
                if(attendance()&&!personalClock()&&!resumingLunch(job))return picarPonto();return job.kind==='os'?picarPontoOS(job.id,'entrada'):obraLongaPicarEntrada(job.id);
            case'paused-exit':return exitPausedWork(job);
            case'exit':if(!job.open||$('modalSimNaoOverlay')?.classList.contains('open'))return;
                if(job.kind==='obra'&&job.open.data<today())return obraLongaPicarSaida(job.id);
                pendingExitJob=job;
                const result=job.kind==='os'?picarPontoOS(job.id,'saida'):obraLongaPicarSaida(job.id);
                updateExitMenu();
                return result;
        }
    });
    // Watch only modal open/close. Native constructors are synchronous, so background
    // renders never reconstruct a wizard or overwrite text, materials or signatures.
    if($('modalOverlay'))new MutationObserver(()=>{
        if(!$('modalOverlay').classList.contains('open'))wizards.forEach(removeWizard);else installWizard();
    }).observe($('modalOverlay'),{attributes:true,attributeFilter:['class']});
    const protectFocusedField = event => {
        if (!enabled()) return;
        const wizard = wizards.get(event.target.form);
        if (wizard) protectFieldFont(event.target, wizard);
    };
    document.addEventListener('pointerdown', protectFocusedField, true);
    document.addEventListener('focusin', protectFocusedField, true);
    document.addEventListener('error', event => {
        if (event.target.matches?.('img[data-tgt-avatar]')) event.target.hidden = true;
    }, true);
    document.addEventListener('tg:firetrack-access',()=>{if(enabled()&&u()?.role==='encarregado'&&view==='home')renderHome()});
    document.addEventListener('tg:securetrack-access',()=>{if(enabled()&&u()?.role==='encarregado'&&view==='home')renderHome()});
    document.addEventListener('tg:renewtrack-access',()=>{if(enabled()&&u()?.role==='encarregado'&&view==='home')renderHome()});
    document.addEventListener('tg:fixtrack-access',()=>{if(enabled()&&u()?.role==='encarregado'&&view==='home')renderHome()});
    document.addEventListener('tg:plantrack-access',()=>{if(enabled()&&u()?.role==='encarregado'&&view==='home')renderHome()});
    document.addEventListener('tg:interface-updated',refresh);
    const pointSummarySection=$('secao-ponto');
    if(pointSummarySection)new MutationObserver(updatePointSummaryActions).observe(pointSummarySection,{childList:true,subtree:true});
    window.addEventListener('focus',()=>reconcileClockSafely(true));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconcileClockSafely(true);});
    setInterval(()=>reconcileClockSafely(),3000);
    let resize;window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(refresh,180);});
    window.TGTechnician={refresh,jobs,todayJobs,weekJobs,enabled};refresh();
}());
