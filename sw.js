// Service Worker — Total Gest PWA
const CACHE = 'totalgest-release-20261231-plantrack';
const ASSETS = ['./tg-fixtrack.js?v=1','./tg-fixtrack.css?v=1','./tg-renewtrack.js?v=1','./tg-renewtrack.css?v=1','./tg-firetrack.css?v=4','./tg-firetrack-access.js?v=5','./tg-firetrack.js?v=4','./tg-cra-contracts.css?v=2.0.0-menu-numeracao', './tg-cra-contracts.js?v=2.0.1-menu-pendencias', './tg-anexos.js?v=20261127-triagem-superadmin', './tg-materiais-partilhados.js?v=20261122-excedentes-os', './tg-materiais-partilhados.css?v=20261122-excedentes-os', './pdf-loader.js?v=20261129-seguranca', './vendor/leaflet-markercluster-1.5.3.js', './vendor/leaflet-markercluster-1.5.3.css', './tg-team-map.css?v=1.0.0', './tg-unsuccessful-visits.js?v=1.2.0-reschedule-notify', './tg-unsuccessful-visits.css?v=1.1.0-native-modals', "./vendor/fontkit-1.1.1.min.js", "./vendor/Vera.ttf", "./vendor/VeraBd.ttf", "./vendor/pdf-lib-1.17.1.min.js", "./tg-electrical-legal.js?v=1.0.0", "./templates/dgeg/relatorio-exploracao-31-2026.pdf", './tg-specialty-catalog.js?v=1.2.0-scie', './tg-specialty-templates.js?v=3.1.5-historico-identificacao', './tg-assist-contracts.js?v=1.3.1-encarregado-assist', './tg-assist-native.js?v=1.8.2-encarregado-assist-os', './tg-assist-native.css?v=1.6.0', './tg-agenda-touch.js?v=1.0.0', './tg-form-focus.css?v=1.3.0-service-search', './tg-form-focus.js?v=1.3.0-service-search', './tg-os-photos.css?v=1.0.0', './tg-os-photos.js?v=1.0.2-max-three', './tg-entity-photos.css?v=1.0.0', './tg-entity-photos.js?v=1.0.1-ficha-obra', './tg-technician.js?v=20261231-plantrack', './tg-os-exit-grid.css?v=1.0.2-work-exit-icons', './tg-os-exit-grid.js?v=1.0.2-work-exit-icons', './tg-technician.css?v=1.10.1-saida-pausa', './tg-navigation.js?v=20261231-plantrack', './tg-live-work-summary.js?v=1.1.0-technicians', './tg-dashboard-live-status.js?v=1.0.0', './tg-navigation.css?v=1.1.1-ficha-os', './tg-supervisor-home.js?v=1.1.0-planeamento-multidia', './tg-supervisor-home.css?v=1.0.0', './tg-push.js?v=1.2.3', './tg-work-sheets.css?v=20261212-estados', './tg-work-sheets.js?v=20261212-estados', './tg-satisfaction.js?v=1.0.2-reports', './tg-satisfaction.css?v=1.0.3', './tg-os-surveys.js?v=1.4.0-observacoes-exportacao', './tg-os-surveys.css?v=1.3.0-observacoes-exportacao', './tg-survey-config.js?v=1.0.0', './tg-survey-config.css?v=1.0.0', './inquerito-satisfacao.html', './tg-employee-day-history.js?v=1.2.1-lunch-gps', './styles.css?v=20261217-encarregado-assist', './tg-assistente.js?v=4.2.1-desktop-only', './tg-assistente.css?v=4.2.1-desktop-only', './tg-smart-engine.js?v=3.1.1-assist', './tg-planner.js?v=1.0.2', './tg-os-planning-ui.js?v=1.0.0', './tg-offline.js', './tg-equipment-reports.js?v=scie-exit-20261111', './tg-contract-maintenance.js?v=1.10.4', './tg-passport.js?v=1.5.0-numero-contrato', './tg-passport.css?v=1.0.2-contratos', './tg-client-history.js?v=specialties-20261030-1', './tg-client-history.css?v=1.0.0', './tg-integrated-modules.js?v=native-assist-20261217', './tg-module-embed.js?v=1.0.0', './tg-integrated-modules.css?v=1.1.0', './tg-pack-features.js?v=1.0.0', './app-principal.js?v=20261231-fixtrack', './tg-superadmin.css?v=1.3.0', './tg-superadmin.js?v=20261231-plantrack', './tg-admin-create.js?v=1.0.0', './tg-admin-create.css?v=1.0.0', './tg-gestao-utilizadores.js?v=1.0.0', './tg-gestao-utilizadores.css?v=1.0.0', './landing-calculadora.js?v=2.2.0-pack-features', './tg-nexus.css?v=1.2.1-neve-natal', './tg-nexus.js?v=1.1.4-neve-natal', './vendor/html2canvas-1.4.1.min.js', './tg-report-delivery.js?v=1.5.2-pdf-paginacao', './tg-reports.css?v=1.0.0', './tg-reports-engine.js?v=1.0.2', './tg-reports-ui.js?v=1.0.0', './responsive-device.css?v=5', './login.html', './access.css', './app-entry.js', './pwa-service-worker.js?v=updates-visible-20261112', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {})));
  // IMPORTANTE: NÃO se chama skipWaiting() aqui de propósito.
  // Antes chamava-se, e isso, combinado com o clients.claim() do activate, fazia a versão nova
  // assumir o controlo de uma página que já estava a meio de carregar a versão antiga — ficava
  // uma "mistura" das duas e a app aparecia em branco no primeiro acesso (só um Ctrl+Shift+R
  // resolvia). Agora a versão nova instala-se e FICA À ESPERA ("waiting") até o utilizador
  // clicar no botão "Atualizar" do aviso — que envia SKIP_WAITING (ver abaixo). Assim nunca há
  // mistura: ou se está na versão antiga inteira, ou se passa à nova inteira de uma vez.
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then(clientsList => {
        // avisa as páginas já abertas que há uma nova versão ativa
        clientsList.forEach(client => client.postMessage({ type: 'SW_UPDATED' }));
      })
  );
});

// Quando o utilizador clica em "Atualizar", a página manda esta mensagem — só aí é que a versão
// nova toma o controlo (skipWaiting), de forma limpa e controlada.
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING' || (e.data && e.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

// Only static shell files are eligible for caching. Never cache data/API responses.
const staticPaths = new Set(ASSETS.map(p => new URL(p, self.registration.scope).pathname));
self.addEventListener('fetch', e => {
  const req=e.request;
  if(req.method!=='GET')return;
  const u=new URL(req.url);
  if(u.origin!==self.location.origin || !staticPaths.has(u.pathname) || u.searchParams.has('access_token') || u.searchParams.has('token') || req.headers.has('authorization'))return;
  e.respondWith(fetch(req).then(res=>{
    if(res.ok && res.type==='basic' && !res.headers.has('set-cookie') && !/private|no-store/i.test(res.headers.get('cache-control')||'')){
      const copy=res.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{}));
    }
    return res;
  }).catch(()=>caches.match(req).then(hit=>hit||Response.error())));
});

// ===== Notificações push =====
self.addEventListener('push', e => {
  let dados = {};
  try { dados = e.data ? e.data.json() : {}; } catch (err) { dados = { titulo: 'Total Gest', corpo: e.data ? e.data.text() : '' }; }

  const titulo = dados.titulo || dados.title || 'Total Gest';
  const iconePersonalizado = dados.icone || dados.icon || dados.logo_url || '';
  const opcoes = {
    body: dados.corpo || dados.body || '',
    icon: iconePersonalizado || './icon-192.png',
    badge: './icon-192.png', // o badge (Android, monocromático) mantém-se sempre o do TotalGest
    tag: dados.tag || 'totalgest-notificacao',
    renotify: true,
    data: { url: dados.url || './login.html' },
    vibrate: [120, 60, 120]
  };

  e.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './login.html';

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientsList => {
      for (const client of clientsList) {
        if (client.url.includes(location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
