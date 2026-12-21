// Funcionários (Registro de Ponto) — service worker
// v309: funciona offline. Sempre busca a versão mais nova na internet; sem internet (ou sinal muito fraco) usa a cópia guardada no aparelho.
const CACHE='ponto-offline-v1';
const FILES=['./','./index.html','./app.js','./estilo.css','./manifest.json','./icone-192.png','./icone-512.png'];
const chave=u=>{const x=new URL(u);x.search='';return x.href}; // app.js?v=…, estilo.css?v=… guardados sem o ?v

self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.all(FILES.map(f=>fetch(new Request(f,{cache:'reload'})).then(r=>r.ok&&c.put(chave(r.url||new URL(f,self.location).href),r)).catch(()=>{})))));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));

self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==self.location.origin)return;
  if(u.pathname.endsWith('/versao.json'))return; // checagem de versão vai sempre direto na internet
  const k=r.mode==='navigate'?chave(new URL('./',self.location).href):chave(r.url);
  e.respondWith((async()=>{const c=await caches.open(CACHE);
    const rede=fetch(r,{cache:'no-store'}).then(res=>{if(res&&res.ok)c.put(k,res.clone()).catch(()=>{});return res});
    const guardado=await c.match(k);
    if(!guardado)return rede.catch(()=>Response.error());
    // com cópia guardada: espera a internet até 6 s; se não vier, abre a cópia (a busca continua e atualiza a cópia para a próxima vez)
    return Promise.race([rede.catch(()=>guardado),new Promise(ok=>setTimeout(()=>ok(guardado),6000))])})())});

self.addEventListener('notificationclick',e=>{e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l){if('focus' in c)return c.focus()}return self.clients.openWindow('./')}))});
