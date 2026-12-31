'use strict';
/* =====================================================================
   FJK · FUNCIONÁRIOS (antigo Registro de Ponto)
   Mesma base dos apps FJK (Tratos): funciona sem internet (grava no
   aparelho) e envia para a nuvem (Google Script) quando há sinal.
   Regras de horas:
   - Seg a sex: 07:00–11:00 e 13:00–17:00 (8 h). Sábado: 07:00–11:00 (4 h).
     Domingo e feriado: sem jornada (tudo o que trabalhar é hora extra).
   - Almoço em branco = almoço normal (11:00–13:00, só a parte que cai
     dentro do horário trabalhado). Almoço preenchido = desconta o real.
   - Horas trabalhadas = saída − entrada − almoço. Extra = trabalhadas − jornada.
   ===================================================================== */
const VERSAO='328';
/* estilo sempre na versão do app (evita o celular ficar com o estilo antigo guardado) */
try{const l=document.querySelector('link[href^="estilo.css"]');if(l&&l.getAttribute('href')!=='estilo.css?v='+VERSAO)l.href='estilo.css?v='+VERSAO}catch(e){}
const DIAS_VER=40; // Registro: vê até 40 dias para trás (só consulta); edita só hoje e ontem
const API_PADRAO='https://script.google.com/macros/s/AKfycbxqztzpkB5elnbyC1eS3zevUwUXsE469HbypF5OVuuOYdycwmsaBNLgzb9P_YyihCwR/exec'; // link do Google Script (/exec) — colado em Gestão › Configurações
const K={db:'rp_db',fila:'rp_fila',disp:'rp_disp',api:'rp_api',sync:'rp_sync',ult:'rp_ult'};
const TABS=['funcs','pontos','feriados','aparelhos','cfg','cad','edicoes','vales'];
const SEM=['dom','seg','ter','qua','qui','sex','sáb'];
const SEMX=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const SITS=[['','Normal'],['falta','Falta'],['folgaE','Folga'],['folga','Folga (sem descontar)'],['folgab','Folga (banco de horas)'],['atestado','Atestado'],['ferias','Férias'],['feriado','Feriado']];
const SITN=Object.fromEntries(SITS);SITN.trab='Dia completo';SITN.meio='Meio dia';SITN.folgaD='Folga descontada (falta na semana)'; // diária (salário fechado)
const CFG_PADRAO={id:'cfg',ent:'07:00',almI:'11:00',almF:'13:00',sai:'17:00',saiSab:'11:00',sReg:'0000',sGest:'1010',sEdit:'2020',alt:'2000-01-01T00:00:00.000Z'};
const TOUCH=window.matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
/* armazenamento próprio (IndexedDB), separado dos outros sistemas FJK do mesmo endereço; carregado antes do app (index.html) */
const KV=window.__KV||{};
const ler=(k,d)=>{const v=KV[k];return v===undefined||v===null?d:v};
const gravar=(k,v)=>{KV[k]=v;window.__kvGravar(k,v);if(k===K.disp)dispBackup(v)};
/* v272: a identificação do aparelho também fica guardada num cookie e no localStorage: se o navegador apagar os dados do app
   (falta de espaço, limpeza automática), o aparelho continua o mesmo e não pede liberação de novo */
const DISP_CK='fjkPontoDisp';
function dispBackup(v){try{if(v){const t=encodeURIComponent(JSON.stringify(v));document.cookie=`${DISP_CK}=${t};max-age=34560000;path=/;SameSite=Lax;Secure`;localStorage.setItem(DISP_CK,JSON.stringify(v))}
  else{document.cookie=`${DISP_CK}=;max-age=0;path=/`;localStorage.removeItem(DISP_CK)}}catch(e){}}
function dispRecupera(){try{const m=document.cookie.match(new RegExp('(?:^|; )'+DISP_CK+'=([^;]*)'));if(m&&m[1]){const v=JSON.parse(decodeURIComponent(m[1]));if(v&&v.id)return v}}catch(e){}
  try{const v=JSON.parse(localStorage.getItem(DISP_CK)||'null');if(v&&v.id)return v}catch(e){}return null}
const agora=()=>new Date().toISOString();
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
let toastT;function toast(t,ms){const el=$('toast');el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>el.hidden=true,ms||2600)}

/* ---------- datas e horas ---------- */
const pad=n=>String(n).padStart(2,'0');
const brl=n=>(Number(n)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const rs=n=>'R$ '+brl(n);
const chave=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const hoje=()=>chave(new Date());
const dt=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const somaDias=(k,n)=>{const d=dt(k);d.setDate(d.getDate()+n);return chave(d)};
const dB=k=>k?k.slice(8,10)+'/'+k.slice(5,7)+'/'+k.slice(0,4):'';
const dow=k=>dt(k).getDay();
const mesDe=k=>k.slice(0,7);
const diasDoMes=m=>{const [y,mm]=m.split('-').map(Number),n=new Date(y,mm,0).getDate(),r=[];for(let i=1;i<=n;i++)r.push(`${m}-${pad(i)}`);return r};
const mesTxt=m=>`${m.slice(5,7)}/${m.slice(0,4)}`;
const mesNome=m=>`${MESES[Number(m.slice(5,7))-1]}/${m.slice(0,4)}`;
const somaMes=(m,n)=>{const [y,mm]=m.split('-').map(Number),d=new Date(y,mm-1+n,1);return `${d.getFullYear()}-${pad(d.getMonth()+1)}`};
const min=h=>{if(!h)return null;const [a,b]=h.split(':').map(Number);return a*60+(b||0)};
const hm=m=>{if(m==null||isNaN(m))return '';const s=m<0?'-':'',a=Math.abs(Math.round(m));return `${s}${Math.floor(a/60)}:${pad(a%60)}`};
const hmS=m=>m==null||isNaN(m)?'':m>0?'+'+hm(m):m<0?hm(m):'0:00';
const clsS=m=>m>0?'pos':m<0?'neg':'';

/* ---------- banco local ---------- */
let db=ler(K.db,null);
if(!db||typeof db!=='object')db={};
TABS.forEach(t=>{if(!db[t]||typeof db[t]!=='object')db[t]={}});
let fila=ler(K.fila,[]);
let disp=ler(K.disp,null);if(!disp){disp=dispRecupera();if(disp)gravar(K.disp,disp)}else dispBackup(disp);
const vivos=t=>Object.values(db[t]).filter(r=>!r.del);
const cfg=()=>Object.assign({},CFG_PADRAO,db.cfg.cfg||{});
/* v192: jornada própria do local (Cadastros › Locais); sem jornada própria vale a das Configurações */
const JOR_K=['ent','almI','almF','sai','saiSab'];
/* v292: escala 5x2 (desde 16/12/2026) — não há mais horário diferente no sábado; o campo some das telas (o valor antigo fica guardado para os dias anteriores) */
const JOR_KV=['ent','almI','almF','sai'];
/* v236: Cadastros › Jornadas: jornadas com nome (cad tipo 'jornada'); o local ou o funcionário escolhe uma (jorId). Mudou a jornada, muda em todos que usam */
const jornadas=()=>Object.values(db.cad||{}).filter(x=>x&&!x.del&&x.tipo==='jornada'&&(x.jor||x.esc)).sort((a,b)=>(a.esc?1:0)-(b.esc?1:0)||String(a.nome).localeCompare(String(b.nome),'pt'));
const jornadasN=()=>jornadas().filter(x=>x.jor),jornadasE=()=>jornadas().filter(x=>x.esc);
const escJor=id=>{const c=id&&db.cad&&db.cad[id];return c&&!c.del&&c.tipo==='jornada'&&c.esc?c.esc:null};
/* v288: jornada com vigência — c.hist guarda os horários antigos ({ate:'AAAA-MM-DD', jor}); cada dia usa o horário que valia nele */
const jorDe=(id,dia)=>{const c=id&&db.cad&&db.cad[id];if(!(c&&!c.del&&c.tipo==='jornada'&&c.jor))return null;
  if(dia&&Array.isArray(c.hist)&&c.hist.length){const h=c.hist.slice().sort((a,b)=>a.ate<b.ate?-1:1).find(x=>dia<=x.ate);if(h&&h.jor)return h.jor}return c.jor};
/* v239: ponto padrão do local (registrar pontos ou salário fixo/diária): vem marcado no funcionário novo daquele local */
/* v246: padrão do local: Ponto (registro de ponto ou salário fixo) e Pagamento (mensal ou diária). Diária pode ser com registro de ponto ou fixa */
const pontoCadLocal=nome=>{const k=chaveFz(nome||'');const c=Object.values(db.cad||{}).find(x=>x&&!x.del&&x.tipo==='fazenda'&&chaveFz(x.nome)===k&&(x.ponto||x.pag));
  if(!c)return {pt:'reg',pg:'mensal'};return {pt:c.ponto==='fixo'||c.ponto==='diaria'?'fixo':'reg',pg:c.pag==='diaria'||c.ponto==='diaria'?'diaria':'mensal'}};
const aplicaPontoLocal=(f,nome)=>{const p=pontoCadLocal(nome);f.ponto=p.pt==='reg';f.tipoPag=p.pg==='diaria'?'diaria':'mensal'};
const ptChips=(pt,pg)=>`<div class="quadro"><span class="rot">Ponto/Fixo padrão deste local</span><div class="ptTres pt2"><button data-x="pt" data-m="reg" class="${pt!=='fixo'?'sel':''}">🕐 Registro de ponto</button><button data-x="pt" data-m="fixo" class="${pt==='fixo'?'sel':''}">💼 Salário fixo</button></div>
  <span class="rot" style="margin-top:8px">Pagamento</span><div class="ptTres pt2"><button data-x="pg" data-m="mensal" class="${pg!=='diaria'?'sel':''}">💵 Mensal</button><button data-x="pg" data-m="diaria" class="${pg==='diaria'?'sel':''}">📅 Diária</button></div>
  <p class="note" style="margin:4px 0 0">Funcionário novo cadastrado neste local já vem assim (pode trocar no cadastro dele).${pt==='fixo'?' Salário fixo não usa jornada.':''}</p></div>`;
const jorPadNome=()=>String(cfg().jorNome||'Padrão do sistema').toUpperCase();
const jorTxt=j=>j?`${j.ent}–${j.almI} · ${j.almF}–${j.sai}`:'';
const jorLocal=(nome,dia)=>{const k=chaveFz(nome||'');const c=Object.values(db.cad||{}).find(x=>x&&!x.del&&x.tipo==='fazenda'&&chaveFz(x.nome)===k&&(x.jor||x.jorId));return c?(jorDe(c.jorId,dia)||c.jor||null):null};
const cfgF=(fid,dia)=>{const c=cfg(),f=fid&&db.funcs[fid];if(!f)return c;const j=jorDe(f.jorId,dia)||jorLocal(fz(f),dia);if(!j)return c;JOR_K.forEach(k=>{if(j[k])c[k]=j[k]});return c};
/* fazendas liberadas para este aparelho (Gestão › Configurações › Aparelhos); sem registro = todas */
const permDe=id=>{const p=db.cad['perm-'+id];return p&&!p.del&&Array.isArray(p.fazendas)?p.fazendas:null};
const permitidas=()=>disp?permDe(disp.id):null;
/* compara fazendas pelo nome curto, sem "Fazenda", acentos e maiúsculas: "Fazenda Paraíso" = "PARAISO" (renomear não tira o acesso) */
const chaveFz=n=>String(n||'').replace(/^Fazenda\s+/i,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const liberada=nome=>{const p=permitidas();return !p||p.some(x=>chaveFz(x)===chaveFz(nome))};
/* acesso por usuário (Gestão › Configurações › Usuários): aparelho novo entra sem acesso a nada até ser liberado */
const ANTES_LIBERACAO='2026-11-29T18:40:00Z'; // aparelhos que já usavam o app antes da liberação por usuário continuam com o acesso que tinham
const acessoDe=id=>{const p=db.cad['perm-'+id],ap=db.aparelhos[id];if(p&&!p.del&&p.inativo)return {reg:false,gest:false,ver:false,pess:[],inativo:true};
  if(!p||p.del||(ap&&ap.del))return {reg:false,gest:false,ver:false,pess:[]}; // v204: só tem acesso o aparelho cadastrado e liberado em Usuários
  return {reg:p.reg!==undefined?!!p.reg:true,gest:p.gest!==undefined?!!p.gest:!p.soReg,ver:!!p.ver,pess:Array.isArray(p.pess)?p.pess:[]}};
const acesso=()=>disp?acessoDe(disp.id):{reg:false,gest:false,ver:false,pess:[]};
const soRegistro=()=>!acesso().gest;
/* v267: mesmo aparelho identificado de novo (ex.: abriu pelo app instalado em vez do navegador): outro cadastro liberado com o mesmo nome e as mesmas informações do aparelho */
const gemeoAp=id=>{const a=db.aparelhos[id];if(!a)return null;const i=a.info||{},n=String(a.nome||'').trim().toUpperCase(),pd=pendentes();
  return vivos('aparelhos').find(x=>x.id!==id&&String(x.nome||'').trim().toUpperCase()===n&&!pd.includes(x)&&!acessoDe(x.id).inativo&&(x.info&&i.tela?x.info.tela===i.tela&&x.info.plat===i.plat&&x.info.dpr===i.dpr:x.ua===a.ua))||null};
const pendentes=()=>vivos('aparelhos').filter(x=>{const c=acessoDe(x.id);return !c.inativo&&!c.reg&&!c.gest&&!c.ver&&!c.pess.length});
/* v127: aparelho liberado só para o ponto pessoal: abre direto na tela de bater o ponto, sem menu */
const codAp=id=>String(id||'').replace(/[^a-z0-9]/gi,'').slice(-6).toUpperCase(); // código do aparelho (gerado no 1º acesso; muda se o app for reinstalado ou os dados apagados)
const soPessoal=()=>{if(!disp)return false;const c=acesso();return !c.reg&&!c.gest&&!c.ver&&c.pess.length>0};
function aplicaSoPessoal(){const s=soPessoal();document.body.classList.toggle('soPess',s);try{if(s)localStorage.setItem('fjkSoPess','1');else if(disp)localStorage.removeItem('fjkSoPess')}catch(e){}if(!s&&disp)document.documentElement.classList.remove('iniPess');if(!s||tela==='pess')document.documentElement.classList.remove('carregando');else setTimeout(()=>document.documentElement.classList.remove('carregando'),300);if(s&&tela!=='pess'&&!document.querySelector('.fundo,.senhaFundo')){perfil='pess';setTimeout(()=>{if(soPessoal()&&tela!=='pess'){perfil='pess';ir('pess')}},0)}}
function aplicaSoRegistro(){setTimeout(aplicaSoPessoal,0);const c=acesso(),r=document.querySelector('[data-entrar="reg"]'),g=document.querySelector('[data-entrar="gest"]'),pe=document.querySelector('[data-entrar="pess"]'),vb=document.querySelector('[data-entrar="ver"]'),d=$('iniDisp');if(vb)vb.hidden=!(disp&&acesso().ver);if(pe)pe.hidden=!(disp&&c.pess.length);if(!disp)return;
  /* v204: perdeu o acesso (aparelho excluído, recusado ou sem liberação): sai da tela na hora e volta ao início */
  if(tela!=='inicio'&&perfil&&((perfil==='reg'&&!c.reg)||(perfil==='gest'&&!c.gest)||(perfil==='ver'&&!c.ver)||(perfil==='pess'&&!c.pess.length&&!c.gest))){perfil=null;setTimeout(()=>ir('inicio'),0)}
  if(r)r.hidden=!c.reg;if(g)g.hidden=!c.gest;let s=$('semAcesso');
  if(!c.reg&&!c.gest&&!c.ver&&!c.pess.length){if(!s&&d){s=document.createElement('div');s.id='semAcesso';s.className='semAcesso';d.before(s)}const apx=db.aparelhos[disp.id],apag=!apx||apx.del,bSol=`<button class="btSolNovo" data-a2="solNovo">📨 Solicitar acesso de novo</button>`;
    if(s)s.innerHTML=c.inativo?`<b>🚫 Acesso recusado</b><span>Este aparelho (${esc(disp.nome)} · ${esc(disp.tipo||'')} · cód. ${codAp(disp.id)}) está inativo e não tem acesso a nada. Se precisar, envie a solicitação de novo.</span><button data-a2="verAcesso"><svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Verificar de novo</button>${bSol}`:apag?`<b>🔒 Solicitação apagada</b><span>A solicitação de acesso deste aparelho (${esc(disp.nome)} · ${esc(disp.tipo||'')}) foi apagada antes de ser aceita. Envie de novo para o responsável liberar em Gestão › Configurações › Usuários.</span>${bSol}<button data-a2="verAcesso"><svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Verificar de novo</button>`:`<b>🔒 Aguardando liberação do acesso</b><span>Este aparelho (${esc(disp.nome)} · ${esc(disp.tipo||'')}) ainda não foi liberado. Peça ao responsável para liberar em Gestão › Configurações › Usuários.</span><button data-a2="verAcesso"><svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Verificar de novo</button>${bSol}`}
  else if(s)s.remove()}
/* v173: aparelho com solicitação apagada ou recusada (ou ainda não aceita) pode enviar o pedido de acesso de novo */
function solicitarDeNovo(){if(!disp)return;let nome=disp.nome||'',tipo=disp.tipo||'';
  janela(`<h3>Solicitar acesso de novo</h3><p class="note">Confira o nome do responsável e o tipo do aparelho e envie. O aparelho volta a aparecer em Gestão › Configurações › Usuários, aguardando liberação.</p>
    <div><span class="rot">Nome do responsável</span><button class="campo" data-tec="1" id="sNome">${nome?esc(nome):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div><span class="rot">Tipo do aparelho</span><div class="chips" id="sTipo">${['Celular','Tablet','Computador'].map(t=>`<button data-t="${t}" class="${t===tipo?'sel':''}">${t}</button>`).join('')}</div></div>
    <div class="jBtns"><button data-j="c" id="sCanc">Cancelar</button><button class="primary" id="sOk">📨 Enviar solicitação</button></div>`,(j,fechar)=>{
    const n=j.querySelector('#sNome'),pin=v=>{nome=v;n.innerHTML=v?esc(v):'<span class="vazio">Toque para digitar</span>'};
    n.onclick=()=>abrirTec({tipo:'abc',tit:'Nome do responsável',valor:nome,alvo:n,ao:pin,ok:pin});
    j.querySelector('#sTipo').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;tipo=b.dataset.t;j.querySelectorAll('#sTipo button').forEach(x=>x.classList.toggle('sel',x===b))};
    j.querySelector('#sCanc').onclick=fechar;
    j.querySelector('#sOk').onclick=async()=>{if(!nome.trim()){toast('Informe o nome do responsável');return}if(!tipo){toast('Escolha o tipo do aparelho');return}
      disp=Object.assign({},disp,{nome:nome.trim(),tipo});gravar(K.disp,disp);
      salvarReg('aparelhos',Object.assign({},db.aparelhos[disp.id]||{},{id:disp.id,nome:disp.nome,tipo,ua:navigator.userAgent.slice(0,180),ultimo:agora(),primeiro:agora(),pedido:agora(),del:false}));
      const p=db.cad['perm-'+disp.id];if(p&&(p.inativo||p.del))salvarReg('cad',{id:'perm-'+disp.id,tipo:'perm',disp:disp.id,fazendas:[],reg:false,gest:false,avisar:false,pess:[],inativo:false,del:false});
      fechar();mostraDisp();toast('Solicitação enviada. Aguarde a liberação.');try{await enviarFila();await sincronizar(true)}catch(e){}aplicaSoRegistro()};
  })}
document.addEventListener('click',e=>{if(e.target.closest('[data-a2=solNovo]'))solicitarDeNovo()});
document.addEventListener('click',async e=>{if(!e.target.closest('[data-a2=verAcesso]'))return;await sincronizar(true);aplicaSoRegistro();if(!acesso().reg&&!acesso().gest&&!acesso().pess.length)toast('Ainda não liberado')});
const funcs=()=>vivos('funcs').filter(f=>liberada(f.fazenda||'Sem fazenda')).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
const ativos=()=>funcs().filter(f=>f.ativo!==false);
/* marca ponto (padrão) ou salário fechado: sem ponto, sem horas e sem falta; na folha mensal entra só o salário fixo */
const marcaPonto=f=>!!f&&f.ponto!==false;
/* salário fechado: no Registro marca só o dia (Dia completo / Meio dia / Faltou); falta desconta o dia na folha mensal */
/* "marcar trabalhado automaticamente" (cadastro do funcionário; padrão ligado na Fazenda JK e na Jurema): dia sem lançamento conta como trabalhado —
   segunda a sexta dia completo, sábado meio dia; domingo e feriado não. Vale a partir de 01/11/2026 (ou do mês em que foi ligado). */
const AUTO_INI0='2026-11-01';
const autoLig=f=>!!f&&(f.autoTrab!=null?f.autoTrab===true:/\bJK\b|JUREMA/i.test(String(f.fazenda||'').normalize('NFD').replace(/[\u0300-\u036f]/g,''))); // v307: padrão ligado na Fazenda JK e na Jurema
const autoTrab=f=>!marcaPonto(f)&&autoLig(f);
function sitAuto(f,d){if(!autoTrab(f)||d>hoje()||d<(f.autoIni||AUTO_INI0)||(f.saida&&d>f.saida)||feriado(d))return '';
  if(e52(d)){const w=dow(d);return w!==0&&w!==6?'trab':folgaDesc(f,d)?'folgaD':'folga'} // v301: a partir de 21/12 sábado e domingo = folga (dia inteiro)
  if(dow(d)===0)return '';return dow(d)===6?'meio':'trab'}
/* v301: semana (segunda a domingo) com falta perde 1 folga remunerada: o domingo (ou o sábado, se o domingo for feriado) vira "folga descontada".
   Para não descontar, toque no dia e escolha "Folga (sem descontar)". */
function folgaDesc(f,d){if(!descFolgaDe(f)||diarista(f))return false;const ini=somaDias(d,-((dow(d)+6)%7));let fal=false;for(let i=0;i<7;i++){const p=ponto(somaDias(ini,i),f.id);if(p&&p.sit==='falta'){fal=true;break}}
  if(!fal)return false;const dom=somaDias(ini,6),sab=somaDias(ini,5);return d===(feriado(dom)?(feriado(sab)?'':sab):dom)}
/* v302: no cadastro de cada funcionário: falta na semana desconta só o dia ou o dia + 1 folga remunerada (DSR).
   Sem escolha: salário fixo automático desconta; quem bate ponto segue a regra geral das Configurações. */
const MES_REGRA_NOVA='2026-12',FB_FIM='2027-01-01'; // v323: 'falta vai para o banco de horas' vale até 31/12/2026
 // v304: a escolha do cadastro vale só para as semanas a partir de 21/12/2026; antes disso segue a regra antiga
const descFolgaDe=f=>!!f&&!escDe(f.id)&&!diarista(f)&&(f.descFolga!=null?f.descFolga===true:true) /* v313: padrão desconta o dia + 1 folga remunerada (DSR), a partir de 21/12 */;
/* v318: salário fixo na escala 5x2 (a partir de 21/12) conta por semana (segunda a domingo), igual a quem bate ponto:
   5 dias de trabalho e 2 folgas, em qualquer dia da semana. Faltou = falta; dia sem trabalho além das 2 folgas = falta;
   semana com falta desconta também 1 folga remunerada (DSR), conforme o cadastro. Trabalhou mais de 5 dias = dia a mais.
   A semana entra na folha do mês do domingo dela (a semana que vira o mês entra no mês seguinte). */
function semanas52(f,mes){const R={faltas:0,dsr:0,extra:0,sem:[]};const DM=diasDoMes(mes),hj=hoje(),ini=mes+'-01';
  DM.filter(d=>dow(d)===0&&e52(d)).forEach(dom=>{const seg=somaDias(dom,-6);let n=0,tb=0,fm=0,fut=false;
    for(let d=seg;d<=dom;d=somaDias(d,1)){if(f.saida&&d>f.saida)continue;if((f.criado||'')>d)continue;if(feriado(d)){if(d<=hj){const v=valDia(sitFixo(f,d));if(v>0)R.extra+=v}continue} /* v320: feriado não conta falta; trabalhou no feriado = dia a mais */n++;if(d>hj){fut=true;continue}const s=sitFixo(f,d);tb+=valDia(s);if(s==='falta')fm++}
    const E=Math.max(0,n-2),falt=fm+(fut?0:Math.max(0,E-tb-fm)),ex=Math.max(0,tb-E),ds=falt>0&&descFolgaDe(f)?1:0;
    R.faltas+=falt;R.dsr+=ds;R.extra+=ex;R.sem.push({seg,dom,tb,falt,ds,ex})});return R}
const prevDia=d=>dow(d)===0||feriado(d)?0:e52(d)?(dow(d)===6?0:1):dow(d)===6?0.5:1; // v301: dias previstos (5x2: sábado e domingo folga)
function sitFixo(f,d){const p=ponto(d,f.id);return p&&p.sit?p.sit:sitAuto(f,d)}
/* valor do dia para diarista; desconto para salário mensal fixo (meio dia de segunda a sexta desconta meio dia; sábado meio dia é o normal) */
const valDia=s=>s==='trab'?1:s==='meio'?0.5:0;
const descDia=(s,d)=>s==='falta'||s==='folgaD'?1:s==='meio'&&dow(d)!==6?0.5:0;
const nDia=v=>String(Math.round(v*10)/10).replace('.',',');
const fz=f=>f.fazenda||'Sem fazenda',st=f=>f.setor||'Sem setor';
const fzC=f=>fz(f).replace(/^Fazenda\s+/i,'');
const nomeFz=f=>f.nome+(f.fazenda?' - '+fzC(f).toUpperCase():''); // listas de funcionários: CÉLIO - PARAÍSO // nome curto (Paraíso) nas tabelas: a coluna já diz Fazenda
const cadNomes=t=>vivos('cad').filter(c=>c.tipo===t).map(c=>c.nome);
const todasFazendas=()=>[...new Set(cadNomes('fazenda').concat(vivos('funcs').map(fz)))].sort((a,b)=>ordFz(a,b));
const ordPt=(a,b)=>a.localeCompare(b,'pt-BR');
/* ordem das fazendas nos filtros: Paraíso, JK, Jurema e depois as demais em ordem alfabética */
const rankFz=n=>{const t=String(n).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return /engenharia/.test(t)?99:/paraiso/.test(t)?0:/\bjk\b/.test(t)?1:/jurema/.test(t)?2:9};/* v182: FJK ENGENHARIA sempre no final */
const ordFz=(a,b)=>rankFz(a)-rankFz(b)||ordPt(a,b);
const fazendas=()=>[...new Set(cadNomes('fazenda').concat(funcs().map(fz)))].filter(liberada).sort(ordFz);
const setores=()=>[...new Set(cadNomes('setor').concat(funcs().map(st)))].sort(ordPt);
/* v203: filtros encadeados Local ⇄ Setor: cada um mostra só o que existe nos funcionários do outro */
/* v210: cabeçalho das tabelas: o local em destaque em cima (todos, até 3 nomes ou a quantidade) */
const locTxt=S=>{const T=fazendas();if(!S||S.size>=T.length)return 'Todos os locais';const L=T.filter(x=>S.has(x));return L.length<=3?L.map(x=>String(x).replace(/^Fazenda\s+/i,'')).join(' · '):L.length+' locais'};
const locTit=S=>esc(locTxt(S));
const setoresEm=FZ=>{const S=new Set(funcs().filter(f=>!FZ||FZ.has(fz(f))).map(st));const L=setores().filter(x=>S.has(x));return L.length?L:setores()};
const locaisEm=SE=>{const S=new Set(funcs().filter(f=>!SE||SE.has(st(f))).map(fz));const L=fazendas().filter(x=>S.has(x));return L.length?L:fazendas()};
const ops=l=>l.map(x=>[x,x]);
/* conjunto de um filtro: opções novas entram marcadas (todos os filtros abrem com tudo marcado) */
function filtroSet(obj,k,lista){if(!obj[k])obj[k]=new Set(lista);const v=obj[k+'_v']||new Set();lista.forEach(x=>{if(!v.has(x))obj[k].add(x)});obj[k+'_v']=new Set(lista);return obj[k]}
const ponto=(dia,fid)=>{const p=db.pontos[dia+'|'+fid];return p&&!p.del?p:null};
const feriado=dia=>{const f=db.feriados[dia];return f&&!f.del?f:null};
/* v201: horário apagado no Registro de pontos apaga também a batida pessoal daquele horário (foto, localização e observação); dia apagado apaga todas */
function limpaBat(r){if(!r)return r;if(r.del){if(r.bat)r.bat={};return r}if(r.bat===null||(r.bat&&typeof r.bat!=='object'))delete r.bat;if(!r.bat)return r;const b=Object.assign({},r.bat);let obs=r.obs||'',mud=false;
  ['ent','almI','almF','sai'].forEach(k=>{if(b[k]&&(!r[k]||r[k]==='-')){if(b[k].obs)obs=obs.split(' · ').filter(x=>x!==PP_ETN[k]+': '+b[k].obs).join(' · ');delete b[k];mud=true}});
  if(mud){r.bat=b;r.obs=obs}return r}
/* v212: cada campo guarda a hora em que foi alterado (altK). Quando dois aparelhos mexem no mesmo registro quase juntos,
   junta os dois campo a campo (vale o mais novo de cada campo), em vez de um apagar o que o outro fez */
const NAO_K=new Set(['id','alt','por','altK']);
function chavesRec(r){const o={};if(!r)return o;Object.keys(r).forEach(k=>{if(NAO_K.has(k))return;if(k==='bat'&&(!r.bat||typeof r.bat!=='object'))return; /* v224: bat vazio (null) não conta como campo: evitava juntar errado e sumir a batida */if(k==='bat'&&r.bat&&typeof r.bat==='object'){Object.keys(r.bat).forEach(b=>o['bat.'+b]=JSON.stringify(r.bat[b]))}else o[k]=JSON.stringify(r[k])});return o}
/* v256: registro sem altK só tem data para os campos que ele tem; campo que ele não tem perde para quem tem (antes um registro local sem a entrada apagava a entrada batida em outro aparelho) */
const stK=(r,k)=>{if(!r)return '';if(r.altK)return r.altK[k]||'';return k in chavesRec(r)?String(r.alt||''):''};
function carimbar(tab,r){const old=db[tab][r.id],t=r.alt,A=chavesRec(old),N=chavesRec(r);
  const K=Object.assign({},old&&old.altK?old.altK:{});if(old&&!old.altK)Object.keys(A).forEach(k=>K[k]=String(old.alt||''));
  if(r.altK&&r.altK!==(old&&old.altK))Object.keys(r.altK).forEach(k=>{if(!K[k]||r.altK[k]>K[k])K[k]=r.altK[k]});
  new Set([...Object.keys(A),...Object.keys(N)]).forEach(k=>{if(A[k]!==N[k])K[k]=t});r.altK=K}
function juntarRec(a,b){const A=chavesRec(a),B=chavesRec(b),m=JSON.parse(JSON.stringify(b)),K={};let usouA=false;
  new Set([...Object.keys(A),...Object.keys(B)]).forEach(k=>{const ta=stK(a,k),tb=stK(b,k);K[k]=ta>tb?ta:tb;if(ta>tb&&A[k]!==B[k]){usouA=true;
    const v=A[k]===undefined?undefined:JSON.parse(A[k]);if(k.startsWith('bat.')){const bk=k.slice(4);if(!m.bat||typeof m.bat!=='object')m.bat={};if(v===undefined)delete m.bat[bk];else m.bat[bk]=v}else{if(v===undefined)delete m[k];else m[k]=v}}});
  m.altK=K;if(String(a.alt||'')>String(m.alt||''))m.alt=a.alt;
  if(m.del&&Object.keys(K).some(k=>k!=='del'&&k!=='bat'&&K[k]>(K.del||'')))m.del=false; // lançou algo depois de apagarem o dia: volta a valer
  return {m,usouA}}
/* v220: no Visualizar nada é gravado (só o registro do próprio aparelho) */
let _avVer=0;const bloqVer=tab=>{if(perfil!=='ver'||tab==='aparelhos')return false;if(Date.now()-_avVer>3000){_avVer=Date.now();toast('Somente visualização: não é possível alterar')}return true};
function salvarReg(tab,r){if(bloqVer(tab))return r;if(tab==='pontos')try{limpaBat(r)}catch(e){}r.alt=agora();if(disp)r.por=disp.nome;try{carimbar(tab,r)}catch(e){}registrarLog(tab,[r],r.alt);db[tab][r.id]=r;gravar(K.db,db);fila.push({tab,dados:r});gravar(K.fila,fila);enviarFila()}
function salvarVarios(tab,rs){if(bloqVer(tab))return rs;if(tab==='pontos')try{rs.forEach(limpaBat)}catch(e){}const a=agora();registrarLog(tab,rs,a);rs.forEach(r=>{r.alt=a;if(disp)r.por=disp.nome;try{carimbar(tab,r)}catch(e){}db[tab][r.id]=r;fila.push({tab,dados:r})});gravar(K.db,db);gravar(K.fila,fila);enviarFila()}
/* ---------- registro de edições (Gestão › Conferência › Edições) ----------
   grava cada campo que já estava lançado e foi alterado ou apagado, e todo lançamento feito num dia que já passou */
const CAMPOS_ED=[['ent','Entrada'],['almI','Almoço início'],['almF','Almoço fim'],['sai','Saída'],['sit','Situação'],['obs','Observação']];
const CAMPN=Object.fromEntries(CAMPOS_ED);
const TIPOED=[['alterou','Alterou'],['apagou','Apagou'],['atraso','Lançou depois']],TIPON=Object.fromEntries(TIPOED);
function edicoesDe(novo){const ant=db.pontos[novo.id],a=ant&&!ant.del?ant:{},n=novo.del?{}:novo,passado=novo.data<hoje(),L=[];
  CAMPOS_ED.forEach(([k])=>{const x=a[k]||'',y=n[k]||'';if(x===y||(!x&&!passado))return;L.push({campo:k,antes:x,depois:y,tipo:!x?'atraso':!y?'apagou':'alterou'})});
  return L.map(e=>Object.assign(e,{data:novo.data,func:novo.func}))}
function registrarEd(L,quando){L.forEach(e=>{const f=db.funcs[e.func]||{};
  const r=Object.assign(e,{id:uid()+e.campo,quando,alt:quando,nome:f.nome||'',disp:disp?disp.nome:'',dtipo:disp?disp.tipo:'',dispId:disp?disp.id:'',perfil:perfil==='gest'?'Gestão':'Registro'});
  db.edicoes[r.id]=r;fila.push({tab:'edicoes',dados:r})})}
/* ---------- log de usuários (Gestão › Conferência › Log de usuários): tudo o que cada aparelho lançou, alterou ou excluiu ---------- */
const LOGCAT=[['ponto','Ponto'],['vale','Vale'],['folha','Folha mensal'],['func','Funcionário'],['cad','Cadastros'],['conf','Conferência'],['acesso','Usuários'],['cfg','Configurações']],LOGCATN=Object.fromEntries(LOGCAT);
const LOGAC=[['lancou','Lançou'],['alterou','Alterou'],['excluiu','Excluiu']],LOGACN=Object.fromEntries(LOGAC);
const dCurta=d=>d?`${SEM[dow(d)]} ${dB(d).slice(0,5)}`:'';
function descLog(tab,r,ant){const novo=!ant||ant.del;let ac=r.del?'excluiu':novo?'lancou':'alterou';const x=r.del?ant||r:r;
  if(tab==='pontos'){const p=r.del?{}:r,a0=novo?{}:ant,hv=v=>v==='-'?'sem almoço':v;
    /* v188: o log mostra só o que foi feito naquela operação: horário lançado, alterado (antes → depois) ou apagado; a observação só junto do horário que a tem.
       Só preencher horário que estava vazio = Lançou (não Alterou) */
    const HK=['ent','almI','almF','sai'],mudK=r.del?[]:HK.filter(k=>(a0[k]||'')!==(r[k]||''));
    if(!r.del&&!novo&&mudK.length&&mudK.every(k=>!a0[k])&&(a0.sit||'')===(r.sit||''))ac='lancou';
    const ps=[];if(!r.del&&(a0.sit||'')!==(r.sit||''))ps.push(r.sit?'situação: '+(SITN[r.sit]||r.sit):'tirou a situação '+(SITN[a0.sit]||a0.sit));
    const NM={ent:'entrada',almI:'saída pro almoço',almF:'volta do almoço',sai:'saída final'};
    mudK.forEach(k=>{const n=NM[k]||k,o=a0[k]||'',v=r[k]||'',ob=p.bat&&p.bat[k]&&p.bat[k].obs,bateu=p.bat&&p.bat[k]&&!(a0.bat&&a0.bat[k]);
      ps.push((!o?(bateu?`Bateu ponto de ${n} ${hv(v)}`:v==='-'?'Lançou sem almoço':`Lançou ${n} ${hv(v)}`):!v?`Apagou ${n} (era ${hv(o)})`:`Alterou ${n} de ${hv(o)} para ${hv(v)}`)+(ob?` · obs.: ${ob}`:''))});
    if(!r.del&&!ps.length&&(r.obs||'')!==(a0.obs||'')&&r.obs)ps.push('obs.: '+r.obs);
    return {cat:'ponto',acao:ac,func:x.func,data:x.data,mud:[],desc:r.del?'Apagou o ponto do dia':ps.join(' · ')||'Atualizou foto/localização/conferência do ponto'}}
  if(tab==='vales')return {cat:'vale',acao:ac,func:x.func,data:x.data,desc:`Vale ${rs(x.valor||0)} · ${FORMAN[x.forma||'pix']}${x.obs?' · '+x.obs:''}`};
  if(tab==='funcs'){const m=[];if(!r.del&&ant&&!ant.del){if(ant.nome!==r.nome)m.push(`nome ${ant.nome} → ${r.nome}`);if(fz(ant)!==fz(r))m.push(`local → ${fz(r)}`);if(st(ant)!==st(r))m.push(`setor → ${st(r)}`);if((ant.sal||0)!==(r.sal||0))m.push(`salário ${rs(ant.sal||0)} → ${rs(r.sal||0)}`);if((ant.diaria||0)!==(r.diaria||0))m.push(`diária → ${rs(r.diaria||0)}`);if((ant.ativo!==false)!==(r.ativo!==false))m.push(r.ativo===false?'inativado':'reativado');if((ant.ponto!==false)!==(r.ponto!==false))m.push(r.ponto===false?'passou para salário fixo/diária':'passou a registrar pontos');if(autoLig(ant)!==autoLig(r))m.push(autoLig(r)?'marcar trabalhado automaticamente':'lançar dias manualmente')}
    return {cat:'func',acao:ac,func:x.id,desc:r.del?'Excluiu o funcionário e seus dados':novo?`Cadastro: ${fz(r)} · ${st(r)}`:(m.join(' · ')||'Cadastro alterado')}}
  if(tab==='feriados')return {cat:'cad',acao:ac,data:x.data||x.id,desc:`Feriado ${dB(x.data||x.id)}${x.nome?' – '+x.nome:''}`};
  if(tab==='cfg')return {cat:'cfg',acao:'alterou',desc:'Configurações do sistema (horários, senhas ou regras)'};
  if(tab==='cad'){const t=x.tipo||'';
    if(t==='fazenda'||t==='setor')return {cat:'cad',acao:ac,desc:`${t==='fazenda'?'Local':'Setor'} ${x.nome||''}`};
    if(t==='perm'){const ap=db.aparelhos[x.disp]||{};return {cat:'acesso',acao:ac,desc:`Acesso do aparelho ${ap.nome||''}${ap.tipo?' ('+ap.tipo+')':''}: ${r.reg?'Registro':''}${r.reg&&r.gest?' e ':''}${r.gest?'Gestão':''}${!r.reg&&!r.gest?'sem acesso':''}${r.avisar?' · aviso ligado':''}`}}
    if(t==='acerto'){const pg=!r.del&&pagoDe(r);return {cat:'folha',acao:ac,func:x.func,desc:`Folha de ${mesNome(x.mes)}${pg?` · pago ${rs(r.valorPago||0)} (${FORMAN[r.forma||'pix']}) em ${dB(r.dataPag||'')}`:' · pendente'}${r.obs?' · obs.: '+r.obs:''}`}}
    if(String(x.id||'').startsWith('conf-')){const [d,f]=String(x.id).slice(5).split('|');return {cat:'conf',acao:r.del?'excluiu':'lancou',func:f,data:d,desc:r.del?'Desfez o OK de conferido':'Marcou como conferido'}}
    return {cat:'cad',acao:ac,desc:x.nome||x.id||''}}
  return null}
function registrarLog(tab,rs,quando){if(['aparelhos','edicoes'].includes(tab)||!rs.length)return;
  const L=rs.map(r=>descLog(tab,r,db[tab]&&db[tab][r.id])).filter(Boolean);if(!L.length)return;
  const base={log:true,quando,alt:quando,disp:disp?disp.nome:'',dtipo:disp?disp.tipo:'',dispId:disp?disp.id:'',perfil:perfil==='gest'?'Gestão':'Registro'};
  L.forEach(e=>{const f=db.funcs[e.func]||{};const r=Object.assign({},base,e,{id:uid()+'L',nome:f.nome||'',campo:LOGCATN[e.cat]||e.cat,tipo:LOGACN[e.acao]||e.acao,antes:'',depois:e.desc+((e.mud||[]).length?' | '+e.mud.map(m=>`${CAMPN[m.campo]}: ${vEd(m.campo,m.antes)} → ${vEd(m.campo,m.depois)}`).join('; '):'')});db.edicoes[r.id]=r;fila.push({tab:'edicoes',dados:r})})}
function excluirReg(tab,id){const r=Object.assign({},db[tab][id]||{id},{del:true});salvarReg(tab,r)}

/* feriados nacionais (e do Pará) já cadastrados; a Gestão pode alterar */
function cadIniciais(){let m=false;const jr=db.cad['faz-jurema'];if(jr&&jr.alt==='2000-01-01T00:00:00.000Z'){delete db.cad['faz-jurema'];m=true} // criada por engano na v39/v40 (a Jurema já existe cadastrada)
  [['faz-jk','Fazenda JK'],['faz-paraiso','Fazenda Paraíso']].forEach(([id,n])=>{if(!db.cad[id]){db.cad[id]={id,tipo:'fazenda',nome:n,alt:'2000-01-01T00:00:00.000Z'};m=true}});if(m)gravar(K.db,db)}
function feriadosIniciais(){
  const F={'2026-11-02':'Finados','2026-11-15':'Proclamação da República','2026-11-20':'Consciência Negra','2026-12-25':'Natal',
    '2027-01-01':'Confraternização Universal','2027-03-26':'Sexta-feira Santa','2027-04-21':'Tiradentes','2027-05-01':'Dia do Trabalho','2027-08-15':'Adesão do Pará',
    '2027-09-07':'Independência','2027-10-12':'Nossa Senhora Aparecida','2027-11-02':'Finados','2027-11-15':'Proclamação da República','2027-11-20':'Consciência Negra','2027-12-25':'Natal'};
  let mud=false;Object.entries(F).forEach(([d,n])=>{if(!db.feriados[d]){db.feriados[d]={id:d,data:d,nome:n,alt:'2000-01-01T00:00:00.000Z'};mud=true}});
  if(mud)gravar(K.db,db);
}

/* ---------- cálculo das horas ---------- */
/* v203: escala 12x36 (ex.: vigia 18:00 às 06:00, dia sim, dia não): só entrada e saída, sem almoço; no dia de folga da escala não tem jornada (não é falta) */
const escDe=fid=>{const f=fid&&db.funcs[fid];if(!f)return null;const ej=escJor(f.jorId);if(ej)return Object.assign({tipo:'12x36'},f.escala||{},{ent:ej.ent,sai:ej.sai});return f.escala&&f.escala.ent&&f.escala.sai?f.escala:null};
const escDur=E=>{let d=min(E.sai)-min(E.ent);if(d<=0)d+=1440;return d};
const escTrab=(E,dia)=>{const n=Math.round((new Date(dia+'T12:00:00')-new Date((E.ini||dia)+'T12:00:00'))/864e5);return ((n%2)+2)%2===0};
/* dia de trabalho "aberto" do ponto pessoal: na escala noturna, a saída da madrugada fecha o dia anterior */
const ppDiaAtivo=fid=>{const d=hoje();if(!escDe(fid))return d;const o=somaDias(d,-1),po=ponto(o,fid);return po&&po.ent&&!po.sai&&new Date().getHours()<14?o:d};
/* v289: a partir de 16/12/2026 todos trabalham na escala 5x2 (42h/semana): todo dia é dia normal com a jornada de segunda a sexta
   (sem sábado meio expediente nem domingo especial); dia sem ponto = folga da escala (não vira falta). Feriado continua sem jornada. */
const X52='2026-12-21',e52=d=>!!d&&d>=X52; // v297: a escala começa na segunda 21/12/2026 (semana inteira)
/* v297: na escala 5x2 cada semana (segunda a domingo) tem 2 folgas; os dias sem ponto contam como folga até completar 2 na semana
   (contando também folgas lançadas); a partir do 3º dia sem ponto vira falta. A semana que vira o mês conta os dias dos dois meses. */
const fimSemFixo=f=>!!f&&(!!f.faltaBanco||/ENGENHARIA/i.test(f.fazenda||''));
function folgaN(fid,dia){const ini=somaDias(dia,-((dow(dia)+6)%7));let n=0;
  for(let d=ini;d<=dia;d=somaDias(d,1)){if(feriado(d))continue;const p=db.pontos[d+'|'+fid];const v=!p||p.del||(!p.ent&&!p.sai&&(!p.sit||p.sit==='folgaE'));
    if(v||(p&&!p.del&&(p.sit==='folga'||p.sit==='folgab')))n++}
  return n} // v313: número da folga na semana (1ª, 2ª; a partir da 3ª é falta)
const folga52=(fid,dia)=>folgaN(fid,dia)<=2;
function jornada(dia,c){
  c=c||cfg();const d=e52(dia)?1:dow(dia);
  if(d===0||feriado(dia))return 0;
  if(d===6){const s=min(c.saiSab);return s<=min(c.almF)?Math.max(0,s-min(c.ent)):(min(c.almI)-min(c.ent))+(s-min(c.almF))}
  return (min(c.almI)-min(c.ent))+(min(c.sai)-min(c.almF));
}
const especial=dia=>(!e52(dia)&&dow(dia)===0)||!!feriado(dia);
function tipoDia(dia,cc){const f=feriado(dia),d=e52(dia)?-1:dow(dia);
  if(f)return {esp:true,txt:`🎉 Feriado · ${f.nome} — sem jornada: todas as horas trabalhadas são extras`};
  if(d===0)return {esp:true,txt:'Domingo — sem jornada: todas as horas trabalhadas são extras'};
  const c=cc||cfg();if(d===6)return {esp:false,txt:`Sábado · jornada ${hm(jornada(dia,c))} (${c.ent} às ${c.saiSab})`};
  return {esp:false,txt:`${SEMX[dow(dia)]}${d<0?' · escala 5x2':''} · jornada ${hm(jornada(dia,c))} (${c.ent}–${c.almI} e ${c.almF}–${c.sai})`};}
/* v266: jornada do aviso do dia = a dos funcionários listados (local/funcionário); se forem diferentes, não mostra uma só */
function tipoDiaLista(dia,L){const t0=tipoDia(dia);if(t0.esp)return t0;
  const cs=L.filter(f=>f.ponto!==false&&!escDe(f.id)).map(f=>cfgF(f.id,dia)),u={};cs.forEach(c=>{u[JOR_K.map(k=>c[k]).join('|')]=c});const ks=Object.keys(u);
  if(ks.length===1)return tipoDia(dia,u[ks[0]]);
  return {esp:false,txt:`${dow(dia)===6?'Sábado':SEXX(dia)}${ks.length?' · jornadas diferentes conforme o local/funcionário':''}`};}
const SEXX=dia=>SEMX[dow(dia)];
/* almoço normal só aparece quando o horário trabalhado passa por todo o almoço (saída até o fim do almoço ou entrada depois do início = sem almoço, inclusive no sábado) */
/* v233: a partir das 15h, quem bateu a entrada e não lançou o almoço fica com o almoço padrão (só falta a saída). Não é gravado:
   se chegar depois uma batida de almoço feita sem sinal, vale a batida */
const HORA_ALM_PAD=15;
const almPassou=p=>{const d=(p&&p.data)||hoje();return d<hoje()||(d===hoje()&&new Date().getHours()>=HORA_ALM_PAD)};
function almPad(p){if(!p||!p.ent||p.sit||p.almI||p.almF||escDe(p.func))return false;const c=cfgF(p.func,p.data),e=min(p.ent);if(!p.sai)return almPassou(p)&&e<min(c.almI);let s=min(p.sai);if(s<=e)s+=1440;return s>min(c.almF)&&e<min(c.almI)} // v207: só mostra o almoço padrão quando o dia passa por todo o horário de almoço
/* grava um horário: limpar um campo apaga só ele; limpar o almoço (mesmo o automático) marca "sem almoço" */
function poeHora(p,k,v){const alm=k==='almI'||k==='almF',o=k==='almI'?'almF':'almI';
  if(alm&&v==='-'){p.almI='-';p.almF='-';return}                 // botão "Sem almoço"
  if(alm&&!v){p[k]='';if(p[o]==='-')p[o]='';return}               // Limpar: volta ao automático (almoço padrão)
  if(alm&&p[o]==='-')p[o]='';p[k]=v}
/* v289: subtotal da semana (segunda a domingo) em Pontos do mês: horas trabalhadas, dias e saldo */
function foSemana(t,dia,i,n,fid){if(dow(dia)!==0&&i!==n-1)return '';const ini=somaDias(dia,-((dow(dia)+6)%7)),fim=somaDias(ini,6);let tr=0,sd=0,nd=0,mt=0;
  /* v298: a semana é sempre de segunda a domingo inteira, mesmo virando o mês (soma os dias do mês anterior e do seguinte) */
  for(let d=ini;d<=fim;d=somaDias(d,1)){if(d>hoje())break;const r=fid?calc(ponto(d,fid),d,fid):((t.linhas.find(x=>x.dia===d)||{}).r);if(!r)continue;
    if(e52(d))mt+=r.jor||0;if(r.vazio)continue;if(r.trab){tr+=r.trab;nd++}if(r.saldo)sd+=r.saldo}
  const vira=mesDe(ini)!==mesDe(fim);
  return `<tr class="semTot"><td colspan="8">Semana ${dB(ini).slice(0,5)}–${dB(fim).slice(0,5)}${vira?' (semana inteira, inclui o outro mês)':''}: <b>${hm(tr)}</b> trabalhadas em ${nd} dia(s)${e52(dia)&&mt?` · meta ${hm(mt)}`:''} · saldo <b class="${sd<0?'neg':sd>0?'pos':''}">${hmS(sd)}</b></td></tr>`}
/* resultado de um funcionário num dia */
function calc(p,dia,fid){
  const c=cfgF(fid||(p&&p.func),dia||(p&&p.data)),E=escDe(fid||(p&&p.func));let jor=E?0:jornada(dia,c),esp=E?false:especial(dia);
  /* v324/v325: FJK Engenharia: folga fixa no sábado e no domingo (trabalho no fim de semana = hora extra). Dia de semana sem ponto: até 31/12/2026 horas descontadas do banco; a partir de 01/01/2027 falta (desconta o dia + DSR) */
  const fjkV=!E&&!!fid&&fimSemFixo(db.funcs[fid])&&e52(dia),fimSem=dow(dia)===0||dow(dia)===6;if(fjkV&&fimSem){jor=0;esp=false}
  const r={jor,esp,trab:0,alm:0,saldo:null,heU:0,heE:0,menos:0,vazio:false,inc:false,falta:false,abono:false};
  if(!p||(!p.ent&&!p.sai&&(!p.sit||p.sit==='folgaE'))){r.vazio=true;if(p&&p.sit==='folgaE')r.folgaM=true;if(fjkV){if(fimSem&&!feriado(dia))r.folgaN=dow(dia)===6?1:2;return r}if(e52(dia)&&!E&&fid&&!feriado(dia)&&!diarista(db.funcs[fid]||{})){const n=folgaN(fid,dia); /* v320: feriado não é folga nem falta */ /* v318: diarista não tem folga da escala: dia sem ponto é falta */if(n<=2){r.jor=0;r.folgaN=n}else{r.folgaExtra=true;r.folgaX=n}}return r} // 5x2: dia sem ponto = folga (até 2 na semana)
  if(p.sit==='feriado'){jor=0;esp=true;r.jor=0;r.esp=true}
  if(p.sit==='falta'){r.falta=true;return r} // falta desconta 1 dia inteiro do salário (no acerto), não horas
  if(p.sit==='folgab'&&!(p.ent&&p.sai)){r.abono=true;r.folgaB=true;r.menos=jor;r.saldo=-jor;return r} // folga tirada do banco de horas: debita a jornada do dia
  if(['folga','atestado','ferias'].includes(p.sit)&&!(p.ent&&p.sai)){r.abono=true;r.saldo=0;r.jor=0;return r}
  if(!p.ent||!p.sai){r.inc=true;return r}
  const e=min(p.ent);let s=min(p.sai);if(s<=e)s+=1440;
  let ai,af;
  if(E||p.almI==='-'||p.almF==='-'){ai=af=0} // sem almoço (limpou o almoço) ou escala 12x36
  else if(p.almI||p.almF){ai=p.almI?min(p.almI):min(c.almI);af=p.almF?min(p.almF):min(c.almF);if(af<ai)af+=1440}
  else if(s<=min(c.almF)||e>=min(c.almI)){ai=af=0} // v207: saiu até o fim do almoço ou entrou depois do início (inclusive sábado): sem almoço
  else{ai=min(c.almI);af=min(c.almF)}
  r.alm=Math.max(0,Math.min(af,s)-Math.max(ai,e));
  // almoço preenchido fora do horário trabalhado (ex.: saída 11:00 e almoço 12:00–13:00): pede para conferir
  if((p.almI||p.almF)&&p.almI!=='-'&&p.almF!=='-'&&(s<af||e>ai||af<=ai))r.conf=true; // "sem almoço" (-) não precisa conferir
  r.trab=s-e-r.alm;if(E){if(feriado(dia)){r.jor=0;r.saldo=r.trab;r.heE=r.trab;return r} /* v322: vigia que trabalha no feriado: horas extras */r.jor=r.trab;r.saldo=0;return r} // v206: escala/vigia: sem dia fixo; vale o total de horas trabalhadas no mês
  r.saldo=r.trab-jor;
  if(r.saldo>0){if(esp)r.heE=r.saldo;else r.heU=r.saldo}else r.menos=-r.saldo;
  return r;
}
/* resumo do mês de um funcionário */
/* início do controle do funcionário: data do cadastro ou o primeiro registro, o que vier antes */
function inicioFunc(fid){const f=db.funcs[fid]||{};if(f.iniFix)return f.iniFix; // v306: início fixo da folha (ignora lançamentos anteriores)
  let i=f.criado||'9999';for(const p of Object.values(db.pontos))if(p.func===fid&&!p.del&&p.data<i)i=p.data;return i}
/* dia útil passado com tudo em branco (sem entrada, saída, almoço e situação) conta como falta (Configurações › Horários) */
const HORA_FALTA=18; // às 18h do próprio dia
const faltaAuto=(dia,fid)=>cfg().brancoFalta!==false&&(escDe(fid)?(dia<somaDias(hoje(),-1)||(dia===somaDias(hoje(),-1)&&new Date().getHours()>=12)):(dia<hoje()||(dia===hoje()&&new Date().getHours()>=HORA_FALTA)));
function resumoMes(fid,mes){
  const sA=new Set(),sB=new Set(),sBf=new Set(),marcaSem=(d,k)=>{if(k==='nao')return;sem.add(somaDias(d,-dow(d)));const w=somaDias(d,-((dow(d)+6)%7));if(!e52(d))sA.add(w);else(k==='forte'?sBf:sB).add(w)}; // v316: k='forte' (falta lançada que desconta DSR), 'nao' (falta sem descontar DSR), vazio = falta automática (segue o cadastro) // v304: semanas com falta antes e a partir de 21/12
  const t={dias:0,faltas:0,dsr:0,abono:0,semReg:0,inc:0,jor:0,trab:0,heU:0,heE:0,menos:0,saldo:0,linhas:[]};const hj=hoje(),ini=inicioFunc(fid),saiu=(db.funcs[fid]||{}).saida||'', /* v317: depois da saída nada conta */sem=new Set(),fB0=!!(db.funcs[fid]&&db.funcs[fid].faltaBanco);t.ini=ini; // v149: fB = falta vira folga do banco de horas
  diasDoMes(mes).forEach(dia=>{const p=ponto(dia,fid),r=calc(p,dia,fid);t.linhas.push({dia,p,r});
    r.antes=(dia<ini||(saiu&&dia>saiu))&&r.vazio;if(dia>hj||r.antes)return;
    t.jor+=r.vazio?0:r.jor;
    if(r.vazio){if(r.jor>0){if(faltaAuto(dia,fid)){if(fB0&&dia<FB_FIM){ /* v323: falta no banco de horas só até 31/12/2026 (inclusive a 3ª folga da semana); a partir de 01/01/2027 desconta o dia + DSR */t.abono++;t.menos+=r.jor;t.saldo-=r.jor;r.autoF=true;r.faltaB=true}else{t.faltas++;r.autoF=true;marcaSem(dia)}}else t.semReg++}return}
    if(r.inc){t.inc++;return}
    if(r.falta&&fB0&&dia<FB_FIM){r.faltaB=true;t.abono++;t.menos+=r.jor;t.saldo-=r.jor;return}
    if(r.falta){t.faltas++;marcaSem(dia,p&&p.semDSR?'nao':'forte')}else if(r.abono)t.abono++;else t.dias++;
    t.trab+=r.trab;t.heU+=r.heU;t.heE+=r.heE;t.he=t.heU+t.heE;t.menos+=r.menos;t.saldo+=r.saldo||0;});
  t.dsr=escDe(fid)?0:sem.size;t.dsrA=escDe(fid)?0:sA.size;t.dsrB=escDe(fid)?0:new Set([...sB,...sBf]).size;t.dsrBf=escDe(fid)?0:sBf.size;t.ferPerd=0;diasDoMes(mes).forEach(d=>{if(d>hj||escDe(fid)||dow(d)===0||!feriado(d)||!sem.has(somaDias(d,-dow(d))))return;const p=ponto(d,fid);if(!(p&&p.ent&&p.sai))t.ferPerd++}); // Lei 605/49: falta sem justificativa tira o descanso semanal remunerado daquela semana (1 por semana)
  return t;
}

/* ---------- nuvem ---------- */
let online=null,enviando=false,sincronizando=false;
const apiUrl=()=>ler(K.api,'')||API_PADRAO;
function statusNuvem(){const el=$('nuvem');if(!el)return;
  if(!apiUrl()){el.textContent='Nuvem: não ligada';el.style.color='#b26a00';return}
  if(fila.length){el.textContent=`Nuvem: ${fila.length} aguardando envio`;el.style.color='#b26a00';return}
  el.textContent=online===false?'sem internet':'Nuvem ok ✓';el.style.color=online===false?'#c62828':'#2e7d32';}
/* ao concluir a edição: envia na hora como ficou (vale o último toque de cada dia) e avisa se algo ficou pendente */
async function concluirEnvio(){await enviarFila();if(fila.length)aviso('Alterações aguardando envio',`${fila.length} alteração(ões) ficaram salvas neste aparelho e serão enviadas assim que houver internet.`)}
async function enviarFila(){
  if(!apiUrl()||enviando||!fila.length){statusNuvem();return}
  enviando=true;statusNuvem();
  /* junta alterações do mesmo registro (fica só a mais nova): o servidor não aceitava o mesmo registro novo duas vezes no mesmo envio */
  {const ult={};fila.forEach((x,i)=>{const k=x.tab+'|'+(x.dados&&x.dados.id);if(!ult[k]||String(x.dados.alt||'')>=String(fila[ult[k]].dados.alt||''))ult[k]=i});
   const f2=fila.filter((x,i)=>ult[x.tab+'|'+(x.dados&&x.dados.id)]===i);if(f2.length!==fila.length){fila.splice(0,fila.length,...f2);gravar(K.fila,fila)}}
  try{while(fila.length){const lote=fila.slice(0,60);
      const r=await fetch(apiUrl(),{method:'POST',body:JSON.stringify({acao:'lote',ops:lote,disp:disp&&disp.nome})});
      const j=await r.json();if(!j.ok)throw new Error(j.erro||'erro');
      fila.splice(0,lote.length);gravar(K.fila,fila);online=true;}}
  catch(e){online=false}
  enviando=false;statusNuvem();
}
async function sincronizar(manual){
  if(!apiUrl()){statusNuvem();return}
  if(sincronizando)return;sincronizando=true;const bt=$('btnAtualizar'),g0=Date.now();bt.classList.add('girando');   /* v328: gira também na atualização automática */
  try{await enviarFila();enviarFotos();
    /* v180: o <svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> (manual), versão nova do app ou aparelho sem pontos guardados baixam TUDO da nuvem de novo (recupera o que faltar neste aparelho) */
    let desde=ler(K.sync,'');if(manual||!Object.keys(db.pontos||{}).length||ler('rp_syncV','')!==VERSAO)desde='';
    const r=await fetch(apiUrl()+'?acao=listar&desde='+encodeURIComponent(desde),{cache:'no-store'});const j=await r.json();
    if(!j.ok)throw new Error(j.erro);
    let mud=false;
    const reenv=[];TABS.forEach(t=>(j.dados[t]||[]).forEach(x=>{const a=db[t][x.id];
      if(!a){db[t][x.id]=x;mud=true;return}
      if(String(x.alt||'')>String(a.alt||'')){const J=juntarRec(a,x);db[t][x.id]=J.m;mud=true;if(J.usouA&&!fila.some(f=>f.tab===t&&f.dados.id===x.id))reenv.push([t,J.m])} // v212: junta campo a campo
      else if(x.altK&&String(x.alt||'')<String(a.alt||'')){const J=juntarRec(x,a);if(J.usouA){db[t][x.id]=J.m;mud=true;if(!fila.some(f=>f.tab===t&&f.dados.id===x.id))reenv.push([t,J.m])}}}));
    // o que ainda está na fila deste aparelho continua valendo
    fila.forEach(f=>{const a=db[f.tab][f.dados.id];if(!a)db[f.tab][f.dados.id]=f.dados;else if(String(f.dados.alt)>=String(a.alt||''))db[f.tab][f.dados.id]=juntarRec(a,f.dados).m});
    if(reenv.length){const ag=agora();reenv.forEach(([t,r])=>{r.alt=ag;db[t][r.id]=r;fila.push({tab:t,dados:r})});gravar(K.fila,fila);setTimeout(enviarFila,500)} // v212: devolve à nuvem o registro juntado
    if(disp){const ap=db.aparelhos[disp.id];if(ap&&ap.del){disp=null;gravar(K.disp,null);if(!ocupado())identificar(()=>{})}else if(ap&&!ap.del&&(ap.nome!==disp.nome||ap.tipo!==disp.tipo)){disp=Object.assign({},disp,{nome:ap.nome,tipo:ap.tipo});gravar(K.disp,disp);mostraDisp()}}
    gravar(K.db,db);gravar(K.sync,j.ate||'');gravar('rp_syncV',VERSAO);gravar(K.ult,agora());online=true;
    if(mud){if(!ocupadoP())render();else RENDER_PEND=true}aplicaSoRegistro(); // v204: sempre reaplica o acesso (aparelho sem liberação não vê o menu)
  }catch(e){online=false;if(manual)toast('Sem conexão com a nuvem')}
  sincronizando=false;setTimeout(()=>{if(!sincronizando)bt.classList.remove('girando');},Math.max(0,700-(Date.now()-g0)));statusNuvem();mostraHoje();
}
function mostraHoje(){const u=ler(K.ult,''),d=u?new Date(u):null;
  $('hoje').textContent=d?`Atualizado ${pad(d.getDate())}/${pad(d.getMonth()+1)} às ${pad(d.getHours())}:${pad(d.getMinutes())} – v${VERSAO}`:`v${VERSAO}`}

/* ---------- navegação (barra com o caminho; clicar volta para a tela anterior) ---------- */
const TELAS={
  reg:{tit:'Registro de Ponto',ic:'🗓️',pai:'inicio'},
  gest:{tit:'Gestão',ic:'📊',pai:'inicio'},
  ver:{tit:'Visualizar',ic:'👁️',pai:'inicio'},
  gdia:{tit:'Pontos do dia',ic:'📅',pai:'gest'},
  gfolha:{tit:'Pontos do mês',ic:'🗓',pai:'gest'},
  grel:{tit:'Horas/dias extras do mês',ic:'📈',pai:'gest'},
  gcad:{tit:'Cadastros',ic:'🗂',pai:'gest'},
  gfaz:{tit:'Locais',ic:'🏡',pai:'gcad'},
  gset:{tit:'Setores',ic:'🏷',pai:'gcad'},
  gfunc:{tit:'Funcionários',ic:'👥',pai:'gcad'},
  gfer:{tit:'Feriados',ic:'🎉',pai:'gcad'},
  gjor:{tit:'Jornadas',ic:'🕐',pai:'gcad'},
  gcfg:{tit:'Configurações',ic:'⚙️',pai:'gest'},
  gconf:{tit:'Conferência',ic:'🔎',pai:'gest'},
  gusu:{tit:'Usuários',ic:'👤',pai:'gcfg'},
  ghor:{tit:'Faltas',ic:'🚫',pai:'gcfg'},
  gjpad:{tit:'Jornada padrão',ic:'🕐',pai:'gjor'},
  gsen:{tit:'Senhas',ic:'🔑',pai:'gcfg'},
  gbak:{tit:'Backup e nuvem',ic:'💾',pai:'gcfg'},
  gvales:{tit:'Vales',ic:'💵',pai:'gest'},
  gacerto:{tit:'Folha mensal',ic:'🧾',pai:'gest'},
  glog:{tit:'Log de usuários',ic:'📜',pai:'gconf'},
  gedit:{tit:'Edições',ic:'✏️',pai:'gconf'},
  gfaltas:{tit:'Faltas e dias em branco',ic:'🚫',pai:'gconf'},
};
let tela='inicio',perfil=null,edLib=false;
/* v220: no Visualizar, Pontos do mês e Pontos pessoais ficam dentro do Visualizar (só ver, sem alterar nada) */
const VER_TELAS=['gdia','gfolha','grel','gpess'];
function paiDe(x){if(perfil==='ver'&&VER_TELAS.includes(x))return 'ver';return TELAS[x]?TELAS[x].pai:'inicio'}
function caminho(t){const c=[];let x=t;while(x&&x!=='inicio'){c.unshift(x);x=paiDe(x)}return c}
/* voltar para a tela de onde se veio (ex.: Acerto › Pontos do mês › voltar = Acerto da pessoa) */
let VOLTA=null;
function irVoltando(para,reabrir){VOLTA={para,t:tela,reabrir};ir(para)}
function ir(t){
  if(VOLTA&&VOLTA.para!==t)VOLTA=null;fecharTudo();const ant=tela;tela=t;if(TELAS[t]&&ant===paiDe(t))zerarFiltros(t);document.body.classList.toggle('naInicio',t==='inicio');if(t==='inicio')document.body.classList.remove('soVer');else document.body.classList.toggle('soVer',perfil==='ver');
  const bar=$('barra');bar.hidden=t==='inicio';
  if(t!=='inicio')$('barraTxt').textContent='☰ '+caminho(t).map(x=>`${TELAS[x].ic} ${TELAS[x].tit}`).join(' › ');
  if(t==='inicio'){perfil=null;mostraDisp()}
  if(ENTRAR[t])ENTRAR[t]();
  render();window.scrollTo(0,0);
}
function voltar(){if(tela==='inicio')return;if(VOLTA&&VOLTA.para===tela){const v=VOLTA;VOLTA=null;ir(v.t);if(v.reabrir)v.reabrir();return}ir(paiDe(tela))}
$('barra').onclick=voltar;$('btnVoltarIni').onclick=voltar;
/* filtros: ao sair da tela, voltam a mostrar tudo; a ordem escolhida fica guardada no aparelho */
/* funcionários da fazenda/setor filtrados (filtros encadeados) */
const diaFOps=()=>funcs().filter(f=>(!D.fazendas||D.fazendas.has(fz(f)))&&(!D.setores||D.setores.has(st(f)))).map(f=>[f.id,nomeFz(f)]);
/* v217: ao entrar numa tela pelo menu, todos os filtros dela voltam ao estado original (a ordem das colunas fica guardada) */
const ESTADO_INI={reg:[()=>D,()=>({dia:hoje(),ent:'',sai:''})],gdia:[()=>D,()=>({dia:hoje(),ent:'',sai:''})],gfolha:[()=>FO,()=>({mes:mesDe(hoje()),fid:null})],grel:[()=>RE,()=>({mes:mesDe(hoje())})],
  gedit:[()=>ED,()=>({mes:mesDe(hoje()),dia:hoje()})],glog:[()=>LG,()=>({mes:mesDe(hoje()),dia:hoje()})],gfaltas:[()=>FA,()=>({mes:mesDe(hoje()),dia:''})],gvales:[()=>VA,()=>({mes:mesDe(hoje())})],
  gacerto:[()=>AC,()=>({mes:mesDe(hoje()),modo:'lista'})],gfunc:[()=>FU,()=>({status:new Set(['ativo']),ed:false})],gfer:[()=>FE,()=>({ano:hoje().slice(0,4)})],gusu:[()=>UF,()=>({})],
  gpess:[()=>PP,()=>({mes:mesDe(hoje()),dia:hoje(),st:'todos',obs:''})]};
const FICA={ord:1,fid:1};
function zerarFiltros(t){try{const E=ESTADO_INI[t];if(E){const X=E[0](),guarda={};Object.keys(X).forEach(k=>{if(FICA[k]&&!(t==='gfolha'&&k==='fid'))guarda[k]=X[k];delete X[k]});Object.assign(X,guarda,E[1]())}}catch(e){console.error(e)}if(t==='gusu'){UF.tipos=null;UF.sits=null;UF.noms=null;UF.ed=false}if(t==='gpess'){PP.funcs=null;PP.st='todos';['fazendas','setores','fn'].forEach(k=>{PP[k]=null;PP[k+'_v']=null})}if(t==='gvales'){['fazendas','setores','funcs','formas'].forEach(k=>{VA[k]=null;VA[k+'_v']=null})}if(t==='gacerto'){['fazendas','setores','funcs','sits'].forEach(k=>{AC[k]=null;AC[k+'_v']=null})}if(t==='reg'||t==='gdia'){D.fazendas=null;D.setores=null;D.funcs=null}if(t==='gfolha'){FO.fazendas=null;FO.setores=null;FO.fid=null}if(t==='grel'){RE.fazendas=null;RE.setores=null;RE.funcs=null}if(t==='gfunc'){FU.ed=false;FU.funcs=null;FU.funcs_v=null;FU.fazendas=null;FU.setores=null;FU.status=new Set(['ativo'])}if(t==='gedit'){['fazendas','setores','funcs','aps','tipos','prazos'].forEach(k=>{ED[k]=null;ED[k+'_v']=null})}if(t==='gpess'){PP.mes=mesDe(hoje());PP.dia=hoje()}if(t==='gedit'){ED.mes=mesDe(hoje());ED.dia=hoje()}if(t==='glog'){LG.mes=mesDe(hoje());LG.dia=hoje()}if(t==='gfaltas'){FA.mes=mesDe(hoje());FA.dia='';['fazendas','setores','funcs','sits','confs'].forEach(k=>{FA[k]=null;FA[k+'_v']=null})}}
function guardaOrdem(){try{const o=JSON.stringify({D:D.ord,RE:RE.ord,FU:FU.ord});if(o!==guardaOrdem.u){guardaOrdem.u=o;gravar('rp_ordem',JSON.parse(o))}}catch(e){}}
/* títulos das tabelas presos logo abaixo da barra do menu ao rolar (só nas tabelas que cabem na largura da tela) */
function fixaTitulos(){try{const b=$('barra');if(b&&!b.hidden){const t=parseFloat(getComputedStyle(b).top)||6;document.documentElement.style.setProperty('--barH',(t+b.offsetHeight+5)+'px')}
  document.querySelectorAll('#tela .tablebox').forEach(x=>{const tb=x.querySelector('table');x.classList.toggle('stk',!!tb&&tb.scrollWidth<=x.clientWidth+16)})}catch(e){}}
window.addEventListener('resize',()=>fixaTitulos());
/* v148: no computador os filtros ficam em 2 colunas, um embaixo do outro (1ª coluna: os primeiros; 2ª: o resto) */
/* v155: todo botão Cancelar fica vermelho */
new MutationObserver(()=>{document.querySelectorAll('button:not(.btCancV)').forEach(b=>{if(/^\s*(✕\s*)?(cancelar|fechar)\s*$/i.test(b.textContent))b.classList.add('btCancV')})}).observe(document.body,{childList:true,subtree:true});
function ajFiltros(){document.querySelectorAll('.filtros').forEach(f=>{const n=[...f.children].filter(x=>!x.hidden&&getComputedStyle(x).display!=='none').length,c=f.dataset.cols?Number(f.dataset.cols):n>4&&f.clientWidth>=900?3:2;f.style.setProperty('--fc',c);f.style.setProperty('--fr',Math.max(1,Math.ceil(n/c)))})} // v151: com mais de 4 filtros, até 3 colunas
window.addEventListener('resize',()=>{clearTimeout(ajFiltros.t);ajFiltros.t=setTimeout(ajFiltros,150)});
function render(){setTimeout(fixaTitulos,0);setTimeout(ajFiltros,0);setTimeout(()=>confereTrava(false),0);guardaOrdem();aplicaSoRegistro();if(tela!=='inicio'&&disp&&((perfil==='gest'&&!acesso().gest)||(perfil==='reg'&&!acesso().reg)||(perfil==='ver'&&!acesso().ver)||(perfil==='pess'&&!acesso().pess.length))){perfil=null;setTimeout(()=>ir('inicio'));return}const el=$('tela');el.innerHTML=tela==='inicio'?'':(RENDER[tela]?RENDER[tela]():'');statusNuvem()}
const ENTRAR={},RENDER={};
/* v133: tudo que se digita no app fica em LETRA MAIÚSCULA */
document.addEventListener('input',e=>{const t=e.target;if(!t||!(t.tagName==='TEXTAREA'||(t.tagName==='INPUT'&&/^(text|search|)$/i.test(t.type||''))))return;const v=t.value,u=v.toLocaleUpperCase('pt-BR');if(v===u)return;let s=null,f=null;try{s=t.selectionStart;f=t.selectionEnd}catch(x){}t.value=u;try{if(s!=null)t.setSelectionRange(s,f)}catch(x){}},true);
/* v118: ocupado = janela/teclado/lista aberta, campo em edição, ou mexeu no app nos últimos 2 minutos (aí espera para atualizar a versão ou redesenhar a tela) */
var ULT_MEXEU=0;['pointerdown','keydown','input'].forEach(ev=>document.addEventListener(ev,()=>{ULT_MEXEU=Date.now()},true));
/* v270: dado novo chegou com a tela ocupada: desenha assim que liberar (antes ficava a tela velha, ex.: "Bater entrada" já batida em outro aparelho);
   no ponto pessoal só janela/teclado aberto conta como ocupado */
let RENDER_PEND=false;
/* v275: correção pontual pedida pela Gestão — 10/12/2026, Marcos Vinicius: a batida das 12:16 entrou como saída final, mas era a saída para o almoço */
function corrigeMarcos1012(){try{const id='2026-12-10|mx89bv0m3m9zy',p=db.pontos[id];
  if(!p||p.del||p.almI||p.sai!=='12:16'||!p.bat||!p.bat.sai)return;
  const q=JSON.parse(JSON.stringify(p));q.almI=q.sai;delete q.sai;q.bat.almI=Object.assign({},q.bat.sai,{conf:true,confPor:'GESTÃO (ajuste: era saída do almoço)',confEm:agora()});delete q.bat.sai;
  q.obs=((q.obs?q.obs+' | ':'')+'12:16 BATIDO COMO SAÍDA FINAL POR ENGANO; AJUSTADO PARA SAÍDA DO ALMOÇO').trim();
  salvarReg('pontos',q);if(!ocupadoP())render();else RENDER_PEND=true}catch(e){}}
setInterval(corrigeMarcos1012,5000);
/* v281: pedido da Gestão (11/12/2026) — 4 funcionários passam para o setor ESCRITÓRIO */
function setorEscritorio1112(){try{if(perfil==='ver')return;const nrm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
  const S=vivos('cad').filter(c=>c.tipo==='setor'&&nrm(c.nome)==='ESCRITORIO'),seu=S.find(c=>c.id!=='setor-escritorio'),meu=db.cad['setor-escritorio'];
  /* v282: usa o setor ESCRITÓRIO já criado pela Gestão; se o app criou outro igual, apaga o do app */
  const nome=seu?seu.nome:'ESCRITÓRIO',IDS=['mx89bv0mzuvsc','mx89bv0msr916','mx89bv0mzkgfr','mx89bv0m3m9zy'];
  if(seu&&meu&&!meu.del)salvarReg('cad',Object.assign({},meu,{del:true}));
  const F=vivos('funcs').filter(f=>IDS.includes(f.id)&&((f.setor||'')==='GERAL'||(seu&&nrm(f.setor)==='ESCRITORIO'&&f.setor!==nome)));
  if(!F.length)return;if(!seu&&!meu&&!S.length)salvarReg('cad',{id:'setor-escritorio',tipo:'setor',nome});
  F.forEach(f=>salvarReg('funcs',Object.assign({},f,{setor:nome})));if(!ocupadoP())render();else RENDER_PEND=true}catch(e){}}
setInterval(setorEscritorio1112,7000);
/* v299: a escala 5x2 passou a começar em 21/12/2026 — os horários novos das jornadas (18:24 / 17:24) valem a partir de 21/12; até 20/12 vale o horário antigo */
function jorVig2112(){try{if(perfil==='ver')return;['mx9kxav9k1a02','mx9l80r8qccwo'].forEach(id=>{const c=db.cad[id];if(!c||c.del||!Array.isArray(c.hist))return;
  if(!c.hist.some(h=>h.ate==='2026-12-15'))return;salvarReg('cad',Object.assign({},c,{hist:c.hist.map(h=>h.ate==='2026-12-15'?Object.assign({},h,{ate:'2026-12-20'}):h)}))})}catch(e){}}
setInterval(jorVig2112,8000);
/* v305: pedido em 20/12/2026 — folhas até outubro/2026 do funcionário mx63hjdac2c9fd ficam quitadas (salário pago, horas extras no banco de horas); novembro segue em aberto */
function quitaAte1020(){try{if(perfil!=='gest'||!db.funcs)return;const fid='mx63hjdac2c9fd';let f=db.funcs[fid];if(!f)return;let m=mesDe(inicioFunc(fid));
  if(!f.bancoIniMes){f=Object.assign({},f,{bancoIniMes:m,bancoIni:0});salvarReg('funcs',f)} // horas extras acumulam no banco de horas
  while(m<='2026-10'){const r0=acRec(m,fid);if(!pagoDe(r0)){const x0=acertoDe(f,m);if(x0){const R=Object.assign({id:'acerto-'+m+'|'+fid,tipo:'acerto',mes:m,func:fid,salModo:'total',dataPag:'',forma:'pix',obs:''},r0||{},{horas:'banco',pagoSt:true,valorPago:null});
      R.obs=R.obs||'SALÁRIO PAGO · HORAS EXTRAS NO BANCO PARA ACERTAR';R.descDSR=false;const x=aplicaRec(acertoDe(f,m),R);R.valorPago=Math.round(x.receber*100)/100>0?Math.round(x.receber*100)/100:null;if(x.inss||x.irrf){R.inssV=x.inss;R.irrfV=x.irrf;R.inssBase=x.inssBase}
      if(!R.valorPago)R.pagoSt=true;salvarReg('cad',R)}}m=somaMes(m,1)}}catch(e){console.error(e)}}
setInterval(quitaAte1020,9000);
/* v311: pedido em 22/12/2026 — novembro/2026 do funcionário mx63hjdac2c9fd sem pontos: lança o horário padrão da época
   (segunda a sexta 08:00–12:00 e 14:00–18:00; sábado 08:00–12:00; domingo e feriado sem lançamento). Só preenche dias vazios. */
function pontoNov1222(){try{if(perfil!=='gest'||!db.funcs)return;const fid='mx63hjdac2c9fd';if(!db.funcs[fid])return;
  for(let d='2026-11-01';d<='2026-11-30';d=somaDias(d,1)){const w=dow(d);if(w===0||feriado(d))continue;const id=d+'|'+fid,p0=db.pontos[id];if(p0&&!p0.del)continue;
    const p={id,data:d,func:fid,ent:'08:00',sai:w===6?'12:00':'18:00',obs:'HORÁRIO PADRÃO LANÇADO PELO ADMINISTRADOR (NOVEMBRO SEM REGISTRO)'};if(w!==6){p.almI='12:00';p.almF='14:00'}salvarReg('pontos',p)}}catch(e){console.error(e)}}
setInterval(pontoNov1222,10000);
/* v306: pedido em 20/12/2026 — a folha do funcionário mx1ppcmo8d93k começa só em dezembro/2026 (sai da folha de novembro) */
function iniDez1220(){try{if(perfil!=='gest')return;const f=db.funcs['mx1ppcmo8d93k'];if(!f||f.iniFix)return;salvarReg('funcs',Object.assign({},f,{iniFix:'2026-12-01',criado:'2026-12-01'}))}catch(e){}}
setInterval(iniDez1220,9500);

const ocupadoJan=()=>!!document.querySelector('.teclado,.fundo,.senhaFundo,.lista,.txInline input,.txIn')||document.documentElement.classList.contains('txOn');
const ocupadoP=()=>tela==='pess'?ocupadoJan():ocupado();
setInterval(()=>{if(RENDER_PEND&&!ocupadoP()){RENDER_PEND=false;render()}},1500);
const ocupado=()=>{if(document.querySelector('.teclado,.fundo,.senhaFundo,.lista,.txInline input,.txIn'))return true;const ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return true;if(document.documentElement.classList.contains('txOn'))return true;return Date.now()-ULT_MEXEU<120000};

/* ---------- janelas (quadro no padrão do sistema) ---------- */
/* trava a tela de trás de verdade (no iPhone só overflow:hidden não basta: arrastar movia a página por baixo e a janela/botões saíam do lugar) */
function travarTela(){const b=document.body;if(b.classList.contains('travado'))return;const y=window.scrollY||0;b.dataset.travY=y;b.style.top=(-y)+'px';b.classList.add('travado')}
/* v118: se a tela ficou travada sem nenhuma janela aberta (janela fechada por outro caminho), destrava sozinho */
function confereTrava(rolar){const b=document.body;if(!b.classList.contains('travado')||document.querySelector('.fundo,.senhaFundo'))return;if(rolar)destravarTela();else{b.classList.remove('travado');b.style.top=''}}
document.addEventListener('touchstart',()=>confereTrava(true),{capture:true,passive:true});document.addEventListener('pointerdown',()=>confereTrava(true),true);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)confereTrava(true)});
function destravarTela(){const b=document.body;if(!b.classList.contains('travado'))return;const y=Number(b.dataset.travY||0);b.classList.remove('travado');b.style.top='';window.scrollTo(0,y)}
function janela(html,montar,obrig){
  const f=document.createElement('div');f.className='fundo';f.innerHTML=`<div class="janela"><button class="jFechar" aria-label="Fechar">✕</button>${html}</div>`;
  document.body.appendChild(f);travarTela();
  const fechar=()=>{f.remove();fecharTec();if(!document.querySelector('.fundo'))destravarTela()};
  f.querySelector('.jFechar').onclick=fechar;if(obrig)f.querySelector('.jFechar').remove();
  let desceuFundo=false;f.addEventListener('pointerdown',e=>{desceuFundo=e.target===f&&!toqueFora});
  /* arrastar fora da janela não rola nada; dentro dela rola só a janela */
  f.addEventListener('touchmove',e=>{if(!e.target.closest('.janela'))e.preventDefault()},{passive:false});
  f.addEventListener('click',e=>{if(e.target===f&&desceuFundo&&!obrig)fechar();desceuFundo=false});
  if(montar)montar(f.querySelector('.janela'),fechar);return fechar;
}
function perguntar(tit,txt,sim,cor,ok){janela(`<h3>${esc(tit)}</h3>${txt?`<p class="note">${txt}</p>`:''}<div class="jBtns"><button data-j="n" class="btCancelar">Cancelar</button><button data-j="s" class="${cor==='#c62828'?'vermelho':'verde'}" style="background:${cor};border-color:${cor};color:#fff">${sim}</button></div>`,
  (j,fechar)=>{j.querySelector('[data-j=n]').onclick=fechar;j.querySelector('[data-j=s]').onclick=()=>{fechar();ok()}})}
const confirmarExcluir=(txt,ok)=>perguntar('Confirmar exclusão',txt,'Excluir','#c62828',ok);
/* v194: observação do funcionário nas tabelas vira só o triângulo ⚠️; tocar mostra o texto (impressão/PDF/Excel continuam com o texto escrito) */
const obsIc=t=>`<button class="obsI" data-a="verObs" data-t="${esc(t)}" title="Ver observação">⚠️</button>`;
document.addEventListener('click',e=>{const b=e.target.closest('[data-a="verObs"]');if(!b)return;e.preventDefault();e.stopPropagation();aviso('Observação','<b>OBS:</b> '+esc(b.dataset.t||''))},true);
function aviso(tit,txt){janela(`<h3>${esc(tit)}</h3><p class="note">${txt}</p><div class="jBtns"><button class="primary" data-j="ok">OK</button></div>`,(j,f)=>j.querySelector('[data-j=ok]').onclick=f)}
function fecharTudo(){document.querySelectorAll('.fundo,.lista').forEach(x=>x.remove());fecharTec();destravarTela()}

/* ---------- teclado próprio (celular/tablet); no computador, teclado do computador ---------- */
let TEC=null;
function fecharTec(adiar){if(TEC){if(TEC.modo==='txt'){const i=TEC.el.querySelector('.txIn');TEC.el.remove();if(adiar)setTimeout(()=>{if(!TEC||TEC.modo!=='txt')document.documentElement.classList.remove('txOn')},450);else document.documentElement.classList.remove('txOn');if(TEC.alvo)TEC.alvo.classList.remove('ativo');TEC=null;if(i)i.blur();return}TEC.el.remove();if(TEC.wr){TEC.wr.remove();if(TEC.alvo)TEC.alvo.style.display=''}if(TEC.alvo)TEC.alvo.classList.remove('ativo');TEC=null;
  // fechando por um toque fora: a tela só volta ao lugar depois do toque (senão o toque cai em outro lugar)
  if(adiar)setTimeout(()=>{if(!TEC)document.body.classList.remove('comteclado')},450);else document.body.classList.remove('comteclado')}}
const fmtHora=b=>{if(!b)return '';if(b.length<=2)return b+':00';const h=b.slice(0,b.length-2),m=b.slice(-2);return h+':'+m};
function horaValida(b){if(!b)return '';const t=fmtHora(b),[h,m]=t.split(':').map(Number);if(h>23||m>59)return null;return pad(h)+':'+pad(m)}
/* op: {tipo:'hora'|'num'|'abc', tit, valor, ok(v), ao(v) (enquanto digita), voltar(), alvo, rapidos:[...] } */
/* deixa o campo que está sendo digitado sempre visível: dentro da janela (que encolhe com o teclado) ou na tela */
function mostrarAlvo(alvo,tec){if(!alvo||!document.body.contains(alvo))return;const r=alvo.getBoundingClientRect(),jn=alvo.closest('.janela');
  const vv=window.visualViewport,baixoTela=Math.min(tec&&tec.isConnected&&!tec.classList.contains('tecTexto')?tec.getBoundingClientRect().top:innerHeight,vv?vv.offsetTop+vv.height:innerHeight);
  let topo,baixo;if(jn){const jr=jn.getBoundingClientRect();topo=jr.top+44;baixo=Math.min(jr.bottom,baixoTela)-10}else{topo=(tec&&tec.classList.contains('tecTexto')?tec.getBoundingClientRect().bottom:90)+8;baixo=baixoTela-10}
  if(tec&&tec.classList.contains('tecTexto')&&jn){const tb=tec.getBoundingClientRect().bottom+8;if(tb>topo)topo=tb}
  if(r.top>=topo&&r.bottom<=baixo)return;const d=r.top-(topo+Math.max(0,(baixo-topo-r.height)/2));(jn||window).scrollBy({top:d,behavior:'auto'})}
function abrirTec(op){
  if(TEC&&TEC.modo==='num'&&TEC.alvo&&TEC.alvoHTML!=null)TEC.alvo.innerHTML=TEC.alvoHTML; // trocou de campo sem OK: volta o valor anterior
  fecharTec();
  if(op.tipo==='abc'&&(TOUCH||(op.alvo&&document.body.contains(op.alvo))))return abrirTexto(op); // v156: no computador também digita no próprio campo
  const el=document.createElement('div');el.className='teclado';document.body.appendChild(el);document.body.classList.add('comteclado');
  TEC={el,op,buf:op.tipo==='hora'?'':op.moeda?(TOUCH?(op.valor?String(Math.round(op.valor*100)):''):(op.valor?brl(op.valor):'')):(op.valor||''),limpo:false,modo:op.tipo==='abc'?'abc':'num',ac:false,alvo:op.alvo,alvoHTML:op.alvo?op.alvo.innerHTML:null};
  if(op.alvo){op.alvo.classList.add('ativo');mostrarAlvo(op.alvo,el);setTimeout(()=>mostrarAlvo(op.alvo,el),250)}
  desenhaTec();
}
/* campos de letras no celular/tablet: teclado do próprio aparelho (padrão Gestão Geral).
   O quadro do campo fica preso no topo da área visível, acima do teclado do aparelho, sem a tela pular. */
/* campo de letras com o teclado do aparelho: escreve direto no próprio campo, sem abrir outro quadro */
function abrirTextoNoCampo(op){const al=op.alvo,i=document.createElement('input');i.type='text';i.className=(al.className||'')+' txInline';i.value=op.valor||'';
  ['autocomplete','autocorrect'].forEach(k=>i.setAttribute(k,'off'));i.setAttribute('autocapitalize','characters');i.setAttribute('spellcheck','false');i.setAttribute('enterkeyhint','done');
  if(al.style.cssText)i.style.cssText=al.style.cssText;const aw=al.offsetWidth,ph=((al.querySelector('.vazio')||{}).textContent||'').trim();if(ph)i.placeholder=ph;al.style.display='none';const wr=document.createElement('div');wr.className='txWrap txIn'+(aw&&aw<150?' txFora':'');if(aw)wr.style.width=aw+'px';wr.appendChild(i);
  wr.insertAdjacentHTML('beforeend','<button type="button" class="txX" aria-label="Cancelar">✕</button><button type="button" class="txOk" aria-label="OK">✓</button>');al.after(wr);let fim=false;
  const orig=op.valor||'';wr.querySelectorAll('button').forEach(x=>x.addEventListener('pointerdown',ev=>ev.preventDefault()));
  wr.querySelector('.txOk').onclick=ev=>{ev.stopPropagation();i.blur()};
  wr.querySelector('.txX').onclick=ev=>{ev.stopPropagation();i.value=orig;if(op.ao)op.ao(orig);fim=true;wr.remove();al.style.display=''};
  i.focus();try{const n=i.value.length;i.setSelectionRange(n,n)}catch(e){}
  i.oninput=()=>{if(op.ao)op.ao(i.value)};
  const conclui=()=>{if(fim)return;fim=true;const v=i.value;wr.remove();al.style.display='';al.innerHTML=v?esc(v):`<span class="vazio">${esc(ph||'Digitar')}</span>`;if(op.ao)op.ao(v);else if(op.ok)setTimeout(()=>op.ok(v),250)};
  i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur()}if(e.key==='Escape'){fim=true;wr.remove();al.style.display=''}};
  i.onblur=()=>setTimeout(conclui,0);
  [300,700].forEach(t=>setTimeout(()=>{if(!fim)mostrarAlvo(i,null)},t))}
function abrirTexto(op){
  if(op.alvo&&document.body.contains(op.alvo))return abrirTextoNoCampo(op); // v158: sempre no próprio campo
  const el=document.createElement('div');el.className='teclado tecTexto';
  el.innerHTML=`<div class="tecTopo"><span>${esc(op.tit)}</span></div><input type="text" class="txIn" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" value="${esc(op.valor||'')}">
    <div class="tecAcoes"><button class="tecCan" data-k="can">✕ Cancelar</button><button class="tecVol" data-k="limpar">Limpar</button><button class="tecOk" data-k="ok">✓ OK</button></div>`;
  document.body.appendChild(el);document.documentElement.classList.add('txOn');
  TEC={el,op,buf:op.valor||'',limpo:false,modo:'txt',alvo:op.alvo,alvoHTML:op.alvo?op.alvo.innerHTML:null};if(op.alvo){op.alvo.classList.add('ativo');[80,350,700].forEach(t=>setTimeout(()=>{if(TEC&&TEC.el===el)mostrarAlvo(op.alvo,el)},t))}
  const i=el.querySelector('.txIn');posTexto();
  i.focus({preventScroll:true});try{const n=i.value.length;i.setSelectionRange(n,n)}catch(e){}  // foco no mesmo toque: o teclado do aparelho abre na hora
  i.oninput=()=>{TEC.buf=i.value;if(op.ao)op.ao(TEC.buf);if(TEC.alvo&&document.body.contains(TEC.alvo))TEC.alvo.innerHTML=TEC.buf?esc(TEC.buf):'<span class="vazio">Digitar</span>'};
  i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tecOk()}};
}
function posTexto(){const vv=window.visualViewport,h=document.documentElement;h.style.setProperty('--vvt',(vv?vv.offsetTop:0)+'px');h.style.setProperty('--vvh',(vv?vv.height:innerHeight)+'px')}
if(window.visualViewport){visualViewport.addEventListener('resize',()=>{if(TEC&&TEC.modo==='txt'&&TEC.alvo)setTimeout(()=>{if(TEC&&TEC.alvo)mostrarAlvo(TEC.alvo,TEC.el)},60)});visualViewport.addEventListener('resize',posTexto);visualViewport.addEventListener('scroll',posTexto)}
/* fechou o teclado do aparelho pela tecla dele: guarda o que foi digitado */
document.addEventListener('focusout',e=>{if(!TEC||TEC.modo!=='txt'||e.target!==TEC.el.querySelector('.txIn'))return;setTimeout(()=>{if(TEC&&TEC.modo==='txt'&&!TEC.el.contains(document.activeElement)&&!toqueTx)tecOk(true)},250)});
let toqueTx=false;document.addEventListener('pointerdown',e=>{toqueTx=!!(TEC&&TEC.modo==='txt'&&e.target.closest('.tecTexto'));setTimeout(()=>toqueTx=false,400)},true);
let resTec=360;
function alturaTec(){if(!TEC)return;const h=TEC.el.offsetHeight;document.documentElement.style.setProperty('--tecH',h+'px');
  // espaço reservado para o teclado: só aumenta (assim a janela não fica pulando)
  if(h>resTec){resTec=h;document.documentElement.style.setProperty('--resTec',h+'px');gravar('rp_resTec',h)}}
function mostra(){const o=TEC.op;if(o.moeda)return 'R$ '+brl(Number(TEC.buf||0)/100);if(o.tipo==='hora')return TEC.buf?fmtHora(TEC.buf):(!TEC.limpo&&o.valor)?o.valor:'--:--';return TEC.buf||' '}
function desenhaTec(){
  const {el,op}=TEC;el.classList.remove('tecLet');const vz=!TEC.buf&&(op.tipo!=='hora'||TEC.limpo||!op.valor);
  if(!TOUCH&&TEC.alvo&&document.body.contains(TEC.alvo)){ // v156: computador digita direto no próprio campo, com ✕ e ✓ ao lado
    const al=TEC.alvo,aw=al.offsetWidth,ph=((al.querySelector('.vazio')||{}).textContent||'').trim();el.style.display='none';document.body.classList.remove('comteclado');if(op.tipo==='hora')TEC.buf=(op.valor||'').replace(/\D/g,'');
    const i=document.createElement('input');i.type='text';i.className=(al.className||'').replace(/\bativo\b/,'')+' txInline';i.value=op.tipo==='hora'?(op.valor||''):TEC.buf;if(op.tipo==='hora')i.placeholder='07:00';
    if(ph&&!i.placeholder)i.placeholder=ph;al.style.display='none';const wr=document.createElement('div');wr.className='txWrap txIn'+(aw&&aw<150?' txFora':'');if(aw)wr.style.width=aw+'px';wr.appendChild(i);wr.insertAdjacentHTML('beforeend','<button type="button" class="txX" aria-label="Cancelar">✕</button><button type="button" class="txOk" aria-label="OK">✓</button>');al.after(wr);TEC.wr=wr;
    if(op.tipo==='hora'&&op.rapidos){wr.insertAdjacentHTML('beforeend',`<div class="txRap">${op.rapidos.map(r=>`<button type="button" data-r="${r}">${r}</button>`).join('')}${op.semAlm?'<button type="button" data-r="-" class="tecSemAlm">🚫 Sem almoço</button>':''}</div>`);wr.querySelectorAll('[data-r]').forEach(x=>x.onclick=ev=>{ev.stopPropagation();if(!(TEC&&TEC.wr===wr))return;if(x.dataset.r==='-'){const f=op.ok;fecharTec();if(f)f('-');return}TEC.buf=x.dataset.r.replace(':','');tecOk()})} // v157: horários rápidos logo abaixo do campo
    wr.querySelectorAll('button').forEach(x=>x.addEventListener('pointerdown',ev=>ev.preventDefault()));
    wr.querySelector('.txOk').onclick=ev=>{ev.stopPropagation();if(TEC&&TEC.wr===wr)tecOk()};wr.querySelector('.txX').onclick=ev=>{ev.stopPropagation();if(TEC&&TEC.wr===wr)tecCancelar()};
    i.oninput=()=>{TEC.buf=op.tipo==='hora'?i.value.replace(/\D/g,'').slice(0,4):i.value;if(op.ao)op.ao(TEC.buf)};
    i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tecOk()}if(e.key==='Escape')tecCancelar()};
    i.onblur=()=>setTimeout(()=>{if(TEC&&TEC.wr===wr&&!wr.contains(document.activeElement)){if(!tecOk())tecCancelar()}},120);
    setTimeout(()=>{i.focus();i.select()},30);return}
  if(!TOUCH){ // computador: digita no teclado do computador
    el.innerHTML=`<div class="tecTopo"><span>${esc(op.tit)}</span></div><div class="tecPc"><input type="text" id="tecPc" value="${esc(op.tipo==='hora'?(op.valor||''):TEC.buf)}" placeholder="${op.tipo==='hora'?'07:00':''}"><button class="verde" data-k="ok">OK</button><button data-k="can">Cancelar</button></div>
      ${op.tipo==='hora'&&op.rapidos?`<div class="tecRap" style="margin-top:6px">${op.rapidos.map(r=>`<button data-k="r" data-v="${r}">${r}</button>`).join('')}${op.semAlm?'<button data-k="semAlm" class="tecSemAlm">🚫 Sem almoço</button>':''}</div>`:''}`;
    const i=el.querySelector('#tecPc');if(op.tipo==='hora')TEC.buf=(op.valor||'').replace(/\D/g,'');setTimeout(()=>{i.focus();i.select()},30);
    i.oninput=()=>{TEC.buf=op.tipo==='hora'?i.value.replace(/\D/g,'').slice(0,4):i.value;if(op.ao)op.ao(TEC.buf)};
    i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tecOk()}if(e.key==='Escape')tecCancelar()};
    return;
  }
  // o valor digitado aparece no próprio campo (não em cima do teclado)
  const noCampo=TEC.modo==='num'&&TEC.alvo&&document.body.contains(TEC.alvo);
  if(noCampo)TEC.alvo.innerHTML=`<b class="tecNoCampo ${vz?'vz':''}">${esc(mostra())}</b>`;
  const topo=`<div class="tecTopo"><span>${esc(op.tit)}</span>${noCampo?'':`<b class="${vz?'vz':''}">${esc(mostra())}</b>`}</div>`;
  const acoes=`<div class="tecAcoes"><button class="tecCan" data-k="can">✕ Cancelar</button><button class="tecVol" data-k="volta">↰ Voltar</button><button class="tecOk" data-k="ok">✓ OK</button></div>`;
  if(TEC.modo==='num'){
    el.innerHTML=topo+(op.tipo==='hora'&&op.rapidos?`<div class="tecRap">${op.rapidos.map(r=>`<button data-k="r" data-v="${r}">${r}</button>`).join('')}${op.semAlm?'<button data-k="semAlm" class="tecSemAlm">🚫 Sem almoço</button>':''}</div>`:'')+
      `<div class="tecGrade">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-k="d" data-v="${n}">${n}</button>`).join('')}
      <button class="tecSec" data-k="limpar">Limpar</button><button data-k="d" data-v="0">0</button><button class="tecSec" data-k="del"><svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button>
      ${op.tipo!=='hora'&&!op.moeda?`<button class="tecSec" data-k="abc" style="grid-column:1/-1">ABC · letras</button>`:''}</div>`+acoes;alturaTec();return;
  }else{
    // letras: mesmo teclado do sistema Gestão Geral (padrão iPhone)
    const K=(arr)=>arr.map(l=>`<button data-k="c" data-v="${esc(l)}"${l==='C'?' data-lp="Ç"':''}>${esc(l)}</button>`).join('');
    const pg=TEC.pg||'L';let ls;
    if(pg==='L')ls=`<div class="kr">${K(['Q','W','E','R','T','Y','U','I','O','P'])}</div><div class="kr r2">${K(['A','S','D','F','G','H','J','K','L'])}</div><div class="kr"><button class="kc kw" data-k="pgA">⇧</button>${K(['Z','X','C','V','B','N','M'])}<button class="kc kw" data-k="del"><svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button></div><div class="kr"><button class="kc kx" data-k="n123">123</button><button class="ksp" data-k="c" data-v=" ">espaço</button><button class="kc kx" data-k="ok">↵</button></div>`;
    else if(pg==='A')ls=`<div class="kr">${K(['Á','À','Â','Ã','É','Ê','Í','Ó','Ô','Õ'])}</div><div class="kr r2">${K(['Ú','Ü','Ç','%','*','+','=','#','_'])}</div><div class="kr"><button class="kc kw on" data-k="pgL">⇧</button>${K(['[',']','{','}','<','>','|'])}<button class="kc kw" data-k="del"><svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button></div><div class="kr"><button class="kc kx" data-k="n123">123</button><button class="ksp" data-k="c" data-v=" ">espaço</button><button class="kc kx" data-k="ok">↵</button></div>`;
    else ls=`<div class="kr">${K(['1','2','3','4','5','6','7','8','9','0'])}</div><div class="kr">${K(['-','/',':',';','(',')','$','&','@','"'])}</div><div class="kr r3s"><button class="kc kw" data-k="pgA">#+=</button>${K(['.',',','?','!',"'"])}<button class="kc kw" data-k="del"><svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button></div><div class="kr"><button class="kc kx" data-k="pgL">ABC</button><button class="ksp" data-k="c" data-v=" ">espaço</button><button class="kc kx" data-k="ok">↵</button></div>`;
    el.classList.add('tecLet');
    el.innerHTML=topo+`<div class="tnL">${ls}</div>`+acoes;
  }
  alturaTec();
}
function tecTecla(b){
  const k=b.dataset.k,op=TEC.op;
  if(TEC.modo==='txt'){const i=TEC.el.querySelector('.txIn');if(k==='ok')return tecOk();if(k==='can')return tecCancelar();if(k==='limpar'){i.value='';TEC.buf='';if(op.ao)op.ao('');i.focus()}return}
  if(k==='d'){if(op.tipo==='hora'){if(TEC.buf.length>=4)return;TEC.buf+=b.dataset.v}else TEC.buf+=b.dataset.v}
  else if(k==='c'){TEC.buf+=b.dataset.v}
  else if(k==='del'){if(!TEC.buf&&op.tipo==='hora')TEC.limpo=true;TEC.buf=TEC.buf.slice(0,-1)}
  else if(k==='limpar'){TEC.buf='';TEC.limpo=true}
  else if(k==='abc'){if(TOUCH){const o=Object.assign({},op,{tipo:'abc',valor:TEC.buf});fecharTec();abrirTexto(o);return}TEC.modo='abc';TEC.pg='L'}else if(k==='num'){TEC.modo='num'}else if(k==='pgA'){TEC.pg=TEC.pg==='A'?'L':'A'}else if(k==='pgL'){TEC.pg='L'}else if(k==='n123'){if(op.tipo==='num')TEC.modo='num';else TEC.pg='S'}
  else if(k==='r'){TEC.buf=b.dataset.v.replace(':','');return tecOk()}
  else if(k==='semAlm'){const f=op.ok;fecharTec();if(f)f('-');return}
  else if(k==='ok')return tecOk();else if(k==='can')return tecCancelar();
  else if(k==='volta'){const v=op.voltar;if(v){if(!tecOk(true))return;v()}else tecCancelar();return}
  if(op.ao)op.ao(TEC.buf);desenhaTec();
}
function tecOk(adiar){
  const op=TEC.op;let v=TEC.buf;
  if(op.tipo==='hora'){if(!v&&!TEC.limpo&&TOUCH)v=(op.valor||'').replace(':','');v=horaValida(v.replace(/\D/g,''));if(v===null){toast('Hora inválida');return false}}
  else if(op.moeda){v=TOUCH?Number(v.replace(/\D/g,''))/100:Number(String(v).replace(/[^\d,.-]/g,'').replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.'));if(isNaN(v)){toast('Valor inválido');return false}v=Math.round(v*100)/100}
  else v=v.trim();
  if(op.validar){const er=op.validar(v);if(er){toast(er,3500);return false}}
  const f=op.ok;fecharTec(adiar);if(f)f(v);return true;
}
function tecCancelar(){const f=TEC.op.cancelar,al=TEC.alvo,h=TEC.alvoHTML;fecharTec();if(al&&h!=null)al.innerHTML=h;if(f)f()}
document.addEventListener('click',e=>{const b=e.target.closest('.teclado button');if(b){e.preventDefault();if(b._lp){b._lp=false;return}tecTecla(b)}});
let lpT=null;document.addEventListener('pointerdown',e=>{const b=e.target.closest('.teclado button[data-lp]');clearTimeout(lpT);if(!b)return;lpT=setTimeout(()=>{if(!TEC)return;b._lp=true;TEC.buf+=b.dataset.lp;if(TEC.op.ao)TEC.op.ao(TEC.buf);desenhaTec()},450)});document.addEventListener('pointerup',()=>clearTimeout(lpT));
/* toque fora do teclado (outro campo, botão, tela): guarda o que foi digitado e segue para onde tocou */
let toqueFora=false;
document.addEventListener('pointerdown',e=>{if(!TEC)return;if(e.target.closest('.teclado')||(TEC.wr&&e.target.closest('.txWrap'))||(TEC.modo!=='txt'&&e.target.closest('.lista')))return;
  if(!tecOk(true)){e.preventDefault();e.stopPropagation();return}toqueFora=true;setTimeout(()=>toqueFora=false,1500)},true);
/* se a tela foi redesenhada ao guardar, o toque vai para o que está agora naquele ponto */
document.addEventListener('click',e=>{if(!toqueFora)return;toqueFora=false;if(e.target.isConnected)return;
  const el=document.elementFromPoint(e.clientX,e.clientY);e.stopPropagation();e.preventDefault();if(el)el.click()},true);

/* ---------- caixa de seleção (abre abaixo do campo; sem espaço, acima) ---------- */
/* op: {alvo (elemento .fCaixa), ops:[[valor,texto]], sel:Set|valor, multi, muda(sel)} */
function abrirLista(op){
  const ja=op.alvo.querySelector('.lista');document.querySelectorAll('.lista:not(.fixa)').forEach(x=>x.remove());if(ja)return; // tocar de novo fecha
  fecharTec();
  const l=document.createElement('div');l.className='lista';op.alvo.appendChild(l);
  let busca='',mexeu=false;let orig=op.multi?[...op.sel]:null;
  l._estado=()=>({mexeu,orig});l._poeEstado=e=>{if(!e)return;mexeu=!!e.mexeu;if(e.orig)orig=e.orig}; // v319: ao redesenhar a tela a lista reabre mantendo o que já foi marcado/desmarcado // v312: ✕ ao lado de Desmarcar todos desfaz o que foi mudado
  /* v156: ✓ da busca aplica: na lista de marcar vários fica só o que foi encontrado; na de um só, se achou um, escolhe; e fecha a lista para ver o resultado */
  const aplicaBusca=()=>{const q=nrmL(busca);if(op.multi&&mexeu){l.remove();return} /* v306: marcou/desmarcou depois de procurar: o ✓ só fecha e mantém o que foi marcado */if(q){const vis=op.ops.filter(o=>nrmL(o[1]).includes(q)).map(o=>o[0]);if(op.multi){if(vis.length){sel.clear();vis.forEach(v=>sel.add(v));l.remove();op.muda(sel);return}}else if(vis.length===1){l.remove();op.muda(vis[0]);return}}l.remove()};
  const sel=op.multi?new Set(op.sel):op.sel;const nrmL=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  l.innerHTML=`${op.ops.length>6?`<div class="lsBuscaBox"><input type="text" class="lsBusca" data-ls="buscaIn" placeholder="🔍 Digite para procurar" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done"><button class="lsX" data-ls="bX" aria-label="Limpar">✕</button><button class="lsOk" data-ls="bOk" aria-label="OK">✓</button></div>`:''}
    ${op.multi?`<div class="lsTodos">${op.ops.length>1?`<button class="on" data-ls="todos">Marcar todos</button><button class="off" data-ls="nenhum">Desmarcar todos</button>`:''}${op.ops.length>6?'':`<span class="lsFim"><button class="lsX" data-ls="fX" aria-label="Cancelar">✕</button><button class="lsOk" data-ls="fOk" aria-label="OK">✓</button></span>`}</div>`:''}<div class="lsOps"></div>`;
  /* v185: a lista nunca sai da tela (o ✓ e o ✕ da busca sempre visíveis): se passar da borda, encosta dentro da tela */
  const fitL=()=>{if(!l.isConnected)return;['left','right'].forEach(k=>l.style.removeProperty(k));l.style.setProperty('max-width','calc(100vw - 16px)','important');const vw=document.documentElement.clientWidth,q=l.getBoundingClientRect();
    if(q.right>vw-8){l.style.setProperty('left',(l.offsetLeft-(q.right-(vw-8)))+'px','important');l.style.setProperty('right','auto','important')}const q2=l.getBoundingClientRect();if(q2.left<8){l.style.setProperty('left',(l.offsetLeft+(8-q2.left))+'px','important');l.style.setProperty('right','auto','important')}};
  const des=()=>{const q=nrmL(busca);const os=op.ops.filter(o=>!q||nrmL(o[1]).includes(q));
    l.querySelector('.lsOps').innerHTML=os.map(o=>{const s=op.multi?sel.has(o[0]):sel===o[0];return `<button class="lsOp ${s?'sel':''}" data-ls="op" data-v="${esc(o[0])}">${op.multi?`<span class="ck">${s?'✓':''}</span>`:''}${esc(o[1])}</button>`}).join('')||'<p class="note" style="padding:6px">Nada encontrado</p>';fitL()};
  {const bi=l.querySelector('[data-ls=buscaIn]');if(bi){bi.oninput=()=>{busca=bi.value;mexeu=false;des()};bi.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();aplicaBusca()}};
    l.querySelectorAll('.lsX,.lsOk').forEach(x=>x.addEventListener('pointerdown',ev=>ev.preventDefault()));l.addEventListener('mousedown',ev=>{if(document.activeElement===bi&&ev.target.closest('.lsOp,.lsTodos button'))ev.preventDefault()})}}
  des();
  const r=op.alvo.getBoundingClientRect(),abaixo=window.innerHeight-r.bottom,acima=r.top;
  const naJan=!!op.alvo.closest('.janela');l.classList.add(!naJan&&abaixo<260&&acima>abaixo?'cima':'baixo');if(naJan)setTimeout(()=>l.scrollIntoView({block:'nearest',behavior:'smooth'}),30);if(r.left+250>window.innerWidth-8)l.classList.add('dir');fitL();
  l.addEventListener('click',e=>{e.stopPropagation();const b=e.target.closest('[data-ls]');if(!b)return;const k=b.dataset.ls;
    if(k==='buscaIn')return;
    if(k==='bX'){const bi=l.querySelector('[data-ls=buscaIn]');bi.value='';busca='';des();bi.blur();return}
    if(k==='bOk'){aplicaBusca();return}
    if(k==='fOk'){l.remove();return}
    if(k==='fX'){sel.clear();orig.forEach(v=>sel.add(v));l.remove();op.muda(sel);return}
    if(k==='todos'){op.ops.forEach(o=>sel.add(o[0]));mexeu=true;op.muda(sel);des();return}
    if(k==='nenhum'){sel.clear();mexeu=true;op.muda(sel);des();return}
    if(k==='op'){const v=b.dataset.v;if(op.multi){sel.has(v)?sel.delete(v):sel.add(v);mexeu=true;op.muda(sel);des()}else{l.remove();op.muda(v)}}});
}
document.addEventListener('pointerdown',e=>{if(e.target.closest('.lista')||e.target.closest('.teclado')||e.target.closest('.fCaixa'))return;document.querySelectorAll('.lista:not(.fixa)').forEach(x=>x.remove())},true);
/* filtro no padrão Tratos: nome, setas ◀ ▶ e caixa */
function filtroHtml(id,rot,txt,tag){return `<div class="fLin"><span class="fLbl">${rot}</span><button class="gSeta" data-a="fSeta" data-f="${id}" data-n="-1">◀</button><div class="fCaixa" data-f="${id}"><button class="campo" data-a="fAbrir" data-f="${id}"><span>${txt}</span>${tag?`<i>${tag}</i>`:''}</button></div><button class="gSeta" data-a="fSeta" data-f="${id}" data-n="1">▶</button></div>`}
/* texto de um filtro de várias opções */
/* filtro com tudo marcado mostra "Todos" (pedido em 02/12/2026) */
function txtMulti(sel,ops,nome){const n=ops.filter(o=>sel.has(o[0])).length;if(n===ops.length)return 'Todos';if(!n)return 'Nenhum';if(n===1){const o=ops.find(o=>sel.has(o[0])),fu=db.funcs[o[0]];return fu&&fu.nome?esc(fu.nome):o[1]} /* v208: funcionário selecionado mostra só o nome na caixa */return `${nome} (${n}/${ops.length})`} /* ex.: Local (2/4) */
/* setas num filtro de várias opções: passa para uma opção de cada vez (no fim, volta a todas) */
function setaMulti(sel,ops,n){const vs=ops.map(o=>o[0]);let i=sel.size===1?vs.indexOf([...sel][0]):-1;i+=n;sel.clear();if(i<0||i>=vs.length){vs.forEach(v=>sel.add(v));if(i<-1)return}else sel.add(vs[i])}
/* filtro de data: ◀ caixa ▶ */
function navData(id,dia,rot,minD,maxD){const hj=hoje(),tag=dia===hj?'Hoje':dia===somaDias(hj,-1)?'Ontem':'';
  return `${dia!==hj?`<div class="volHoje"><button data-a="dHoje">↺ Voltar para hoje</button></div>`:''}<div class="fLin"><span class="fLbl">${rot||'Data'}</span><button class="gSeta" data-a="dPasso" data-n="-1" ${minD&&dia<=minD?'disabled':''}>◀</button><div class="fCaixa"><label class="campo dataBox"><span>${tag?`<b style="background:var(--lima);border-radius:99px;padding:1px 8px;font-size:.85rem">${tag}</b>`:SEM[dow(dia)]} ${dB(dia).slice(0,6)+dB(dia).slice(8)}</span><input type="date" data-a="dEsc" value="${dia}" ${minD?`min="${minD}"`:''} ${maxD?`max="${maxD}"`:''}></label></div><button class="gSeta" data-a="dPasso" data-n="1" ${maxD&&dia>=maxD?'disabled':''}>▶</button></div>`}
function navMes(mes){return `<div class="fLin"><span class="fLbl">Mês</span><button class="gSeta" data-a="mPasso" data-n="-1">◀</button><div class="fCaixa fMesCx">${mes!==mesDe(hoje())?`<button class="volHojeP" data-a="mHoje">↺ Mês atual</button>`:''}<div class="campo" style="justify-content:center"><span>${mesNome(mes)}</span></div></div><button class="gSeta" data-a="mPasso" data-n="1">▶</button></div>`}
const botoesExp=()=>`<div class="compart"><button class="verde" data-a="exp" data-v="pdf">📄 PDF</button><button class="verde" data-a="exp" data-v="img">🖼 Foto</button><button class="xls" data-a="exp" data-v="xls"><span class="icoX">X</span>Excel</button></div>`;
const th=(t,k,ord,c)=>`<th class="${c||''} ${ord&&ord.k===k?'ord':''}" data-a="ord" data-k="${k}"><span class="sa">${ord&&ord.k===k?(ord.d>0?'▲':'▼'):'⇅'}</span>${t}</th>`;
function ordenar(ord,k){if(ord.k===k)ord.d=-ord.d;else{ord.k=k;ord.d=1}}

/* ---------- senha (teclado numérico) ---------- */
/* senha no padrão Tratos: fundo escuro e teclado numérico preso embaixo (título, bolinhas, 1-9, Cancelar, 0, <svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg>, Entrar) */
function pedirSenha(tit,senha){return new Promise(res=>{fecharTec();let v='';
  const fu=document.createElement('div');fu.className='senhaFundo';const t=document.createElement('div');t.className='teclado tecSenha';
  t.innerHTML=`<div class="tecTopo"><span>${esc(tit)}</span><b class="sVal"></b></div><div class="tecGrade">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-s="${n}">${n}</button>`).join('')}<button class="tecSec" data-s="c">Cancelar</button><button data-s="0">0</button><button class="tecSec" data-s="x"><svg class="icBs" viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button></div><div class="tecAcoes1"><button class="tecOk" data-s="ok">Entrar</button></div>`;
  document.body.append(fu,t);travarTela();
  const fim=r=>{fu.remove();t.remove();document.removeEventListener('keydown',kd);if(!document.querySelector('.fundo'))destravarTela();res(r)};
  const mostrar=()=>t.querySelector('.sVal').textContent=v?'●'.repeat(v.length)+'○'.repeat(Math.max(0,senha.length-v.length)):'—';mostrar();
  const testa=()=>{if(v===senha)fim(true);else if(v.length>=senha.length){toast('Senha incorreta');v='';mostrar()}};
  t.addEventListener('pointerdown',e=>e.preventDefault());
  t.addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;e.stopPropagation();const s=b.dataset.s;
    if(s==='c'){fim(false);return}if(s==='x')v=v.slice(0,-1);else if(s==='ok'){testa();return}else if(v.length<8)v+=s;mostrar();if(v.length===senha.length)testa()});
  fu.addEventListener('click',()=>fim(false));
  const kd=e=>{if(/^\d$/.test(e.key)){e.preventDefault();t.querySelector(`[data-s="${e.key}"]`).click()}else if(e.key==='Backspace')t.querySelector('[data-s=x]').click();else if(e.key==='Enter')t.querySelector('[data-s=ok]').click();else if(e.key==='Escape')fim(false)};
  document.addEventListener('keydown',kd);
})}
/* senha de edição vale por 1 hora neste aparelho (mesmo fechando o app) */
const ED_VALE=60*60000;
async function liberarEdicao(){if(perfil==='ver'){bloqVer('x');return false}const t=Number(ler('rp_edLib',0))||0;if(Date.now()-t<ED_VALE)return true;if(await pedirSenha('Senha para editar',cfg().sEdit)){gravar('rp_edLib',Date.now());return true}return false}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-entrar]');if(!b)return;const m=b.dataset.entrar;
  if(!disp){identificar(()=>{});return}
  if(m==='pess'){if(!acesso().pess.length){aviso('Sem acesso','Este aparelho não tem funcionário liberado para o ponto pessoal.');return}perfil='pess';ir('pess');return}
  if(m==='ver'){if(!acesso().ver){aviso('Sem acesso','Este aparelho não tem acesso ao Visualizar.');return}perfil='ver';ir('ver');return}
  if(m==='gest'&&!acesso().gest){aviso('Sem acesso','Este aparelho não tem acesso à Gestão.');return}
  if(m==='reg'&&!acesso().reg){aviso('Sem acesso','Este aparelho não tem acesso ao Registro de Ponto.');return}
  if(m==='reg'&&await senhaTurno('reg','Senha do Registro de Ponto',cfg().sReg)){perfil='reg';ir('reg')}
  if(m==='gest'&&await senhaTurno('gest','Senha da Gestão',cfg().sGest)){perfil='gest';ir('gest')}});
/* senha por turno (igual ao Tratos): neste aparelho pede 1 vez de manhã (até 11:59) e 1 vez à tarde; cada parte tem a sua senha */
const turnoAtual=()=>hoje()+(new Date().getHours()<12?'M':'T');
async function senhaTurno(k,tit,senha){let ok=false;ok=ler('rp_ok_'+k,'')===turnoAtual()+'|'+senha;
  if(ok)return true;if(!await pedirSenha(tit,senha))return false;gravar('rp_ok_'+k,turnoAtual()+'|'+senha);return true}

/* ---------- identificação do aparelho (primeiro acesso) ---------- */
function tipoDetectado(){const ua=navigator.userAgent;if(/iPad/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||(/Android/.test(ua)&&!/Mobile/.test(ua)))return 'Tablet';if(/Android|iPhone|iPod|Mobile/.test(ua))return 'Celular';return 'Computador'}
function identificar(depois){
  let nome=disp?disp.nome:'',tipo=disp?disp.tipo:'';const obrig=!disp;
  janela(`<h3>Identificação do aparelho</h3><p class="note">Primeiro acesso neste aparelho. Informe o nome do responsável e o tipo do aparelho para liberar o aplicativo. Isso é perguntado só uma vez; todo registro feito aqui fica com esse nome.</p><p class="note">Abra o aplicativo sempre do mesmo jeito (pelo ícone na tela de início). Abrindo por outro caminho (link do WhatsApp, outro navegador, aba anônima), o celular é tratado como outro aparelho.</p>
    <div><span class="rot">Nome do responsável</span><button class="campo" data-tec="1" id="iNome">${nome?esc(nome):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div><span class="rot">Tipo do aparelho</span><div class="chips" id="iTipo">${['Celular','Tablet','Computador'].map(t=>`<button data-t="${t}" class="${t===tipo?'sel':''}">${t}</button>`).join('')}</div></div>
    <div class="jBtns"><button class="primary" id="iOk">Salvar</button></div>`,(j,fechar)=>{
    const n=j.querySelector('#iNome');
    n.onclick=()=>abrirTec({tipo:'abc',tit:'Nome do responsável',valor:nome,alvo:n,ao:v=>{nome=v;n.innerHTML=v?esc(v):'<span class="vazio">Toque para digitar</span>'},ok:v=>{nome=v;n.innerHTML=v?esc(v):'<span class="vazio">Toque para digitar</span>'}});
    j.querySelector('#iTipo').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;tipo=b.dataset.t;j.querySelectorAll('#iTipo button').forEach(x=>x.classList.toggle('sel',x===b))};
    j.querySelector('#iOk').onclick=()=>{if(!nome.trim()){toast('Informe o nome do responsável');return}if(!tipo){toast('Escolha o tipo do aparelho');return}
      salvaIdent()};
    const salvaIdent=()=>{
      const novo=!disp;disp={id:disp?disp.id:uid(),nome:nome.trim(),tipo};gravar(K.disp,disp);
      const a=Object.assign({},db.aparelhos[disp.id]||{},{id:disp.id,nome:disp.nome,tipo,ua:navigator.userAgent.slice(0,180),ultimo:agora()});if(novo||!a.primeiro)a.primeiro=agora();
      salvarReg('aparelhos',a);fechar();mostraDisp();depois&&depois();};
  },obrig);
}
/* v272: aparelho que perdeu a identificação (o navegador apagou os dados) e já estava liberado: mesmo nome, mesmo tipo e
   as mesmas informações do aparelho (tela, densidade, sistema e navegador) → volta a ser o mesmo cadastro, sem nova liberação */
function fpLocal(){const i=infoAparelho()||{};return {tela:i.tela||'',dpr:String(window.devicePixelRatio||1),plat:navigator.platform||'',ua:String(navigator.userAgent||'').slice(0,180).replace(/[\d._]+/g,'#')}}
function apReconhecido(nome,tipo){const n=String(nome||'').trim().toUpperCase(),f=fpLocal();if(!f.tela)return null;
  const c=vivos('aparelhos').filter(x=>{const i=x.info||{},p=db.cad['perm-'+x.id];
    return String(x.nome||'').trim().toUpperCase()===n&&x.tipo===tipo&&p&&!p.del&&!p.inativo&&!pendentes().includes(x)&&i.tela===f.tela&&String(i.dpr||'')===f.dpr&&(i.plat||'')===f.plat&&String(i.ua||x.ua||'').slice(0,180).replace(/[\d._]+/g,'#')===f.ua});
  c.sort((a,b)=>String(b.ultimo||'').localeCompare(String(a.ultimo||'')));return c[0]||null}
function mostraDisp(){$('iniDisp').innerHTML=disp?`Aparelho: <b>${esc(disp.nome)}</b> · ${esc(disp.tipo)} · cód. <b>${codAp(disp.id)}</b>`:'';aplicaSoRegistro()}
function marcaAcesso(){if(!disp)return;const a=db.aparelhos[disp.id];if(a&&a.del)return;const u=a&&a.ultimo;let inf=null;try{inf=infoAparelho();delete inf.net;delete inf.id;delete inf.nome;inf.idioma=navigator.language||'';try{inf.fuso=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}inf.dpr=window.devicePixelRatio||1;inf.mem=navigator.deviceMemory||'';inf.cpu=navigator.hardwareConcurrency||'';inf.plat=navigator.platform||''}catch(e){}
  const mudouInf=inf&&JSON.stringify(Object.assign({},inf,{v:''}))!==JSON.stringify(Object.assign({},(a&&a.info)||{},{v:''}));if(!u||u.slice(0,10)!==agora().slice(0,10)||mudouInf){const r=Object.assign({},a||{id:disp.id,nome:disp.nome,tipo:disp.tipo,primeiro:agora()},{ultimo:agora()});if(inf)r.info=inf;salvarReg('aparelhos',r)}}

/* =====================================================================
   REGISTRO DO DIA (lista de todos os funcionários do dia)
   ===================================================================== */
const D={dia:hoje(),setores:null,ord:{k:'nome',d:1},ent:'',sai:''};
/* hoje: sempre liberado. Dias anteriores ficam bloqueados até tocar em Editar.
   Registro de Ponto: vê até 2 dias atrás e edita só até ontem. Gestão: edita qualquer dia (antes de ontem pede a senha de edição). */
function podeLiberar(dia){return perfil==='gest'||dia>=somaDias(hoje(),-1)}
function podeEditarDia(dia){return dia>=hoje()||(D.edit===dia&&podeLiberar(dia))}
ENTRAR.reg=()=>{D.dia=D.irDia||hoje();D.irDia=null;D.edit=null;preencherPadrao()};
ENTRAR.gdia=()=>{D.edit=null;preencherPadrao()};
function preencherPadrao(){const c=cfg(),u=ler('rp_ultPre',{}),d=e52(D.dia)?1:dow(D.dia),k=d===6?'sab':d===0?'dom':'sem';
  D.ent=(u[k]&&u[k].ent)||(d===0?'':c.ent);D.sai=(u[k]&&u[k].sai)||(d===0?'':d===6?c.saiSab:c.sai)}
function listaDia(){
  const FZ=filtroSet(D,'fazendas',fazendas()),SE=filtroSet(D,'setores',setores()),FN=filtroSet(D,'funcs',funcs().map(f=>f.id)),ok=f=>FZ.has(fz(f))&&SE.has(st(f))&&FN.has(f.id);
  let L=ativos().filter(ok);
  // quem saiu da lista (inativo) mas tem registro no dia continua aparecendo
  funcs().filter(f=>f.ativo===false&&ponto(D.dia,f.id)&&ok(f)).forEach(f=>L.push(f));
  const o=D.ord;const v=f=>{const p=ponto(D.dia,f.id)||{};if(o.k==='nome')return f.nome;if(o.k==='setor')return fz(f)+'\u0000'+st(f)+'\u0000'+f.nome;if(o.k==='extra'){const r=calc(p.id?p:null,D.dia,f.id);return r.saldo==null?-1e9:r.saldo}return p[o.k]||'99:99'};
  return L.sort((a,b)=>{const x=v(a),y=v(b);return (typeof x==='number'?x-y:String(x).localeCompare(String(y),'pt-BR'))*o.d});
}
function telaDia(){
  const dia=D.dia,reg=perfil==='reg',L=listaDia(),td=tipoDiaLista(dia,L),edit=podeEditarDia(dia);
  let tot={lanc:0,sem:0,he:0,menos:0,falta:0,conf:0};
  const linhas=[],linhasF=[];let grp=null,grpF=null;const curto=nomesCurtos(L);
  L.forEach((f,i)=>{const p=ponto(dia,f.id);
    if(!marcaPonto(f)){const s=sitFixo(f,dia),au=s&&!(p&&p.sit);if(s)tot.lanc++;else tot.sem++;if(s==='falta')tot.falta++;
      const gk=fz(f)+' › '+st(f);if(D.ord.k==='setor'&&gk!==grpF){grpF=gk;linhasF.push(`<tr class="grp"><td colspan="2">${esc(gk)} · ${L.filter(x=>!marcaPonto(x)&&fz(x)+' › '+st(x)===gk).length}</td></tr>`)}
      linhasF.push(`<tr class="${s?'lnOk':'semReg lnPend'}"><td class="nm" data-a="func" data-f="${f.id}">${esc(curto[f.id])}${D.ord.k!=='setor'?`<small>${esc(st(f))}</small>`:''}${au?'<small>automático</small>':''}${p&&p.obs?obsIc(p.obs):''}</td>
        <td class="tdDia"><div class="diaria${au?' auto':''}"><button class="dTrab ${s==='trab'?'sel':''}" data-a="diaria" data-v="trab" data-f="${f.id}">✓ Dia completo</button><button class="dMeio ${s==='meio'?'sel':''}" data-a="diaria" data-v="meio" data-f="${f.id}">½ Meio dia</button><button class="dFalta ${s==='falta'?'sel':''}" data-a="diaria" data-v="falta" data-f="${f.id}">✕ Faltou</button>${e52(dia)&&autoTrab(f)||s==='folga'||s==='folgaD'?`<button class="dFolga ${s==='folga'?'sel':s==='folgaD'?'selD':''}" data-a="diaria" data-v="folga" data-f="${f.id}">${s==='folgaD'?'✕ Folga descontada':'Folga'}</button>`:''}</div></td></tr>`);return}
    const r=calc(p,dia,f.id);
    const autoF=r.vazio&&r.jor>0&&faltaAuto(D.dia,f.id)&&D.dia>=inicioFunc(f.id),fN=r.vazio&&r.folgaN&&(D.dia<hoje()||r.folgaM)&&D.dia>=inicioFunc(f.id)?r.folgaN:0,ferV=r.vazio&&!!feriado(D.dia)&&D.dia>=inicioFunc(f.id); // v322: feriado sem ponto aparece como FERIADO
    if(r.vazio&&!fN&&!ferV)tot.sem++;else if(!r.vazio)tot.lanc++;if(r.conf)tot.conf++;if(r.falta||autoF)tot.falta++;tot.he+=r.heU+r.heE;tot.menos+=r.menos;
    const gk=fz(f)+' › '+st(f);if(D.ord.k==='setor'&&gk!==grp){grp=gk;linhas.push(`<tr class="grp"><td colspan="6">${esc(gk)} · ${L.filter(x=>marcaPonto(x)&&fz(x)+' › '+st(x)===gk).length}</td></tr>`)}
    const c=cfgF(f.id,dia),cel=(k)=>{const v=p&&p[k];let cls='hc',txt=v==='-'?'sem':v||'—';if(v==='-')cls='hc pad';
      if(!v){cls+=' vz';if((k==='almI'||k==='almF')&&almPad(p)){cls='hc pad';txt=k==='almI'?c.almI:c.almF}}
      return `<td><button class="${cls}" data-tec="1" data-a="hora" data-f="${f.id}" data-k="${k}" data-i="${i}">${txt}</button></td>`};
    const sit=p&&p.sit&&p.sit!=='folgaE'&&!(p.ent&&p.sai);
    linhas.push(`<tr class="${r.vazio&&!fN&&!ferV?'semReg ':''}${(r.vazio&&!fN&&!ferV)||r.inc||r.conf?'lnPend':'lnOk'}"><td class="nm" data-a="func" data-f="${f.id}">${esc(curto[f.id])}${D.ord.k!=='setor'?`<small>${esc(st(f))}</small>`:''}${p&&p.obs?obsIc(p.obs):''}${f.ativo===false?'<small>(inativo)</small>':''}</td>
      ${sit?`<td colspan="4"><span class="sitTag sit-${p.sit}" data-a="func" data-f="${f.id}">${p.sit==='falta'?(diarista(f)?'FALTA':p.semDSR?'FALTA (SEM DESCONTAR DSR)':'FALTA (DESCONTA DSR)'):SITN[p.sit].toUpperCase()}</span></td>`:autoF?`<td colspan="4"><button class="sitTag sit-falta" style="width:100%;border:0" data-tec="1" data-a="hora" data-f="${f.id}" data-k="ent" data-i="${i}" title="Falta automática (nenhuma batida no dia). Toque para lançar a entrada">${r.folgaExtra?`FALTA (${r.folgaX||3}ª FOLGA)`:'FALTA'}</button></td>`:ferV?`<td colspan="4"><button class="sitTag sit-feriado" style="width:100%;border:0" data-tec="1" data-a="hora" data-f="${f.id}" data-k="ent" data-i="${i}" title="Feriado: sem jornada. Se trabalhar, toque para lançar a entrada; todas as horas são extras">🎉 FERIADO</button></td>`:fN?`<td colspan="4"><button class="sitTag sit-folga" style="width:100%;border:0" data-tec="1" data-a="hora" data-f="${f.id}" data-k="ent" data-i="${i}" title="Dia sem ponto: conta como folga da semana (escala 5x2). Toque para lançar a entrada">🌴 ${fN}ª FOLGA DA SEMANA</button></td>`:cel('ent')+cel('almI')+cel('almF')+cel('sai')}
      <td class="c ${clsS(r.saldo)}">${r.saldo==null?(r.inc?'<small style="color:var(--warn)">falta saída</small>':autoF?(f.faltaBanco&&D.dia<FB_FIM?`<span class="neg" title="Descontado do banco de horas">${hmS(-r.jor)}</span>`:(r.folgaExtra&&descFolgaDe(f)?'<small class="neg" style="white-space:normal;line-height:1.1;display:inline-block"><b>−1 dia<br>+ DSR</b></small>':'<small class="neg"><b>−1 dia</b></small>')):ferV?'':fN?'<small style="color:#546e7a"><b>folga</b></small>':r.falta?(f.faltaBanco&&D.dia<FB_FIM?`<span class="neg" title="Descontado do banco de horas">${hmS(-r.jor)}</span>`:'<small class="neg">−1 dia</small>'):''):r.conf?`<span class="conf" data-a="func" data-f="${f.id}">⚠ ${hmS(r.saldo)}</span>`:hmS(r.saldo)}</td></tr>`)});
  const minD=reg?somaDias(hoje(),-DIAS_VER):null,maxD=hoje();
  return `<section class="panel">
    <div class="filtros">${navData('d',dia,'Data',minD,maxD)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(D.fazendas,ops(locaisEm(D.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(D.setores,ops(setoresEm(D.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(D.funcs,diaFOps(),'Funcionário'))}</div>
    ${reg?'':botoesExp()}
    <div class="diaTipo ${td.esp?'esp':''}">${esc(td.txt)}</div>
    ${dia<hoje()&&podeLiberar(dia)?(edit?`<button class="verde" data-a="edFim">🔒 Concluir edição</button>`:`<button class="amarelo" data-a="edDia">✏️ Editar este dia</button>`):''}
    ${!ativos().length?`<div class="vazioMsg">Nenhum funcionário cadastrado. Toque em ＋ Novo funcionário.</div>`:''}
    <div class="linNovo"><button class="verde" data-a="novoF">＋ Novo funcionário</button><div class="ordem"><span>Ordem</span><div><button class="${D.ord.k!=='setor'?'sel':''}" data-a="ordN">Nome</button><button class="${D.ord.k==='setor'?'sel':''}" data-a="ordS">Setor</button></div></div></div>
    ${edit&&L.length?`<div class="quadro"><span class="rot">Preencher os campos que estão em branco</span>
      <div class="preencher"><div><span class="rot">Entrada</span><button class="campo" data-tec="1" data-a="pre" data-k="ent" style="justify-content:center">${D.ent||'<span class="vazio">--:--</span>'}</button></div>
      <div><span class="rot">Saída</span><button class="campo" data-tec="1" data-a="pre" data-k="sai" style="justify-content:center">${D.sai||'<span class="vazio">--:--</span>'}</button></div>
      <div class="btsDia"><button class="verde" data-a="aplicar">✓ Aplicar em branco</button><button class="vermelho" data-a="limparTodos">🗑 Limpar o dia</button></div></div></div>`:''}
    ${dia<hoje()&&!edit&&!podeLiberar(dia)?`<p class="note" style="color:var(--warn)">🔒 Somente consulta. Este dia só pode ser alterado pela Gestão.</p>`:''}
    ${L.length?`${linhas.length?`${linhasF.length?'<div class="tabTit">Registro de ponto (por hora)</div>':''}<div class="tablebox ${edit?"":"travadoDia"}"><table class="tDia"><colgroup><col class="cN"><col class="cH"><col class="cH"><col class="cH"><col class="cH"><col class="cE"></colgroup>
      <thead><tr>${th('Nome',D.ord.k==='setor'?'setor':'nome',D.ord)}<th class="c">Entrada</th><th class="c">Alm. início</th><th class="c">Alm. fim</th><th class="c">Saída</th><th class="c">Extra</th></tr></thead>
      <tbody>${linhas.join('')}</tbody></table></div>`:''}
      ${linhasF.length?`<div class="tabTit">Salário fixo / diária</div><div class="tablebox ${edit?"":"travadoDia"}"><table class="tDia tFixo"><colgroup><col class="cN"><col></colgroup>
      <thead><tr>${th('Nome',D.ord.k==='setor'?'setor':'nome',D.ord)}<th class="c">Situação do dia</th></tr></thead>
      <tbody>${linhasF.join('')}</tbody></table></div>`:''}
      <div class="resumo"><div><small>Lançados</small><b>${tot.lanc} de ${L.length}</b></div><div><small>Sem lançamento</small><b class="${tot.sem?'neg':''}">${tot.sem}</b></div><div><small>Faltas</small><b>${tot.falta}</b></div>${tot.conf?`<div><small>Para conferir</small><b style="color:var(--warn)">⚠ ${tot.conf}</b></div>`:''}<div><small>Horas extras</small><b class="pos">${hm(tot.he)}</b></div><div><small>Horas a menos</small><b class="${tot.menos?'neg':''}">${hm(tot.menos)}</b></div></div>`:''}
  </section>`;
}
RENDER.reg=telaDia;RENDER.gdia=telaDia;
/* ações da tela do dia */
async function acaoDia(a,b){
  const dia=D.dia;
  if(a==='dHoje'){D.dia=hoje();D.edit=null;preencherPadrao();render();return}
  if(a==='dPasso'){const n=somaDias(dia,Number(b.dataset.n));if(n>hoje())return;if(perfil==='reg'&&n<somaDias(hoje(),-DIAS_VER)){toast(`No Registro dá para ver só os últimos ${DIAS_VER} dias. Datas anteriores: pela Gestão.`,4500);return}D.dia=n;D.edit=null;preencherPadrao();render();return}
  if(a==='fAbrir'||a==='fSeta'){const k=b.dataset.f==='fazenda'?'fazendas':b.dataset.f==='func'?'funcs':'setores',O=k==='funcs'?diaFOps():ops(k==='fazendas'?locaisEm(D.setores):setoresEm(D.fazendas));
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:D[k],multi:true,muda:s=>{D[k]=s;renderManter()}});else{setaMulti(D[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){if(b.dataset.k==='nome'||b.dataset.k==='setor')ordenar(D.ord,b.dataset.k);render();return}
  if(a==='ordS'){D.ord={k:'setor',d:1};render();return}if(a==='ordN'){D.ord={k:'nome',d:1};render();return}
  if(a==='exp'){if(perfil!=='reg')exportarDia(b.dataset.v);return}
  if(perfil==='ver')return; // v279: Visualizar — Pontos do dia só para consultar (filtros e exportar)
  if(a==='novoF'){formFunc(null);return}
  if(a==='edDia'){if(perfil==='gest'&&dia<somaDias(hoje(),-1)&&!await liberarEdicao())return;D.edit=dia;render();return}
  if(a==='edFim'){D.edit=null;render();concluirEnvio();return}
  if(!podeEditarDia(dia)){if(a==='func'){verFuncDia(b.dataset.f,dia);return}if(podeLiberar(dia))toast('Toque em ✏️ Editar este dia para alterar');else toast('Somente consulta: este dia só pode ser alterado pela Gestão');return}
  if(a==='pre'){const k=b.dataset.k;abrirTec({tipo:'hora',tit:k==='ent'?'Entrada de todos':'Saída de todos',valor:D[k],alvo:b,rapidos:rapidos(k),validar:v=>validaOrdem({ent:k==='ent'?'':D.ent,sai:k==='sai'?'':D.sai},k,v),ok:v=>{D[k]=v;render()}});return}
  if(a==='aplicar'){
    if(!D.ent&&!D.sai){toast('Informe a entrada ou a saída');return}
    const L=listaDia().filter(f=>f.ativo!==false&&marcaPonto(f)),rs=[];
    let pulou=0;L.forEach(f=>{const p=Object.assign({id:dia+'|'+f.id,data:dia,func:f.id},ponto(dia,f.id)||{});delete p.del;if(p.sit)return;let m=false;
      if(D.ent&&!p.ent){if(validaOrdem(p,'ent',D.ent))pulou++;else{p.ent=D.ent;m=true}}if(D.sai&&!p.sai){if(validaOrdem(p,'sai',D.sai))pulou++;else{p.sai=D.sai;m=true}}if(m)rs.push(p)});
    if(!rs.length){toast(pulou?'Nenhum preenchido: os horários ficariam fora de ordem':'Todos já estão preenchidos');return}
    salvarVarios('pontos',rs);const u=ler('rp_ultPre',{}),d=dow(dia);u[d===6?'sab':d===0?'dom':'sem']={ent:D.ent,sai:D.sai};gravar('rp_ultPre',u);
    render();toast(`${rs.length} funcionário(s) preenchido(s)`+(pulou?` · ${pulou} horário(s) não lançado(s) por ficar fora de ordem`:''),pulou?4500:2600);return}
  if(a==='limparTodos'){const L=listaDia(),ids=L.map(f=>dia+'|'+f.id).filter(id=>db.pontos[id]&&!db.pontos[id].del);
    if(!ids.length){toast('Não há lançamentos neste dia');return}
    perguntar('Limpar todos os lançamentos?',`Serão apagados os horários, situações e observações de <b>${ids.length} funcionário(s)</b> em ${SEMX[dow(dia)]} ${dB(dia)}${L.length<ativos().length?' (somente os que estão no filtro)':''}. Esta ação não pode ser desfeita.`,'Limpar todos','#c62828',
      ()=>{salvarVarios('pontos',ids.map(id=>Object.assign({},db.pontos[id],{del:true})));render();toast(`${ids.length} lançamento(s) apagado(s)`)});return}
  if(a==='hora'){editarHora(b);return}
  if(a==='diaria'){if(!podeEditarDia(dia)){toast('Este dia não pode ser alterado');return}const fid=b.dataset.f,v=b.dataset.v,p=Object.assign({id:dia+'|'+fid,data:dia,func:fid},ponto(dia,fid)||{});delete p.del;
    let nv=p.sit===v?'':v;if(nv&&nv===sitAuto(db.funcs[fid],dia))nv='';if(v==='folga'&&sitFixo(db.funcs[fid],dia)==='folgaD')nv='folga';if((p.sit||'')===nv&&!p.ent&&!p.sai)return;
    p.sit=nv;delete p.ent;delete p.sai;delete p.almI;delete p.almF;if(!p.sit&&!p.obs)p.del=true;salvarReg('pontos',p);render();return}
  if(a==='func'){editarFuncDia(b.dataset.f,dia);return}
}
const rapidos=(k,fid)=>fid&&escDe(fid)&&(k==='ent'||k==='sai')?(k==='ent'?['06:00','07:00','18:00','19:00']:['05:00','06:00','07:00','18:00']):k==='ent'?['06:00','07:00','08:00','09:00']:k==='almI'?['10:00','11:00','12:00','13:00']:k==='almF'?['12:00','13:00','14:00','15:00']:['11:00','17:00','17:24','18:00']; // v315: saída 11:00, 17:00, 17:24 e 18:00
const COLK=['ent','almI','almF','sai'],COLN={ent:'Entrada',almI:'Almoço início',almF:'Almoço fim',sai:'Saída'};
/* ordem dos horários: entrada < almoço início < almoço fim < saída (cada um depois dos anteriores e antes dos seguintes) */
function validaOrdem(p,k,v){if(!v)return '';const i=COLK.indexOf(k),m=min(v);
  /* v286: vigia/escala — a saída pode ser na madrugada do dia seguinte (fica no dia da entrada) */
  if(p&&escDe(p.func)&&(k==='sai'||k==='ent')&&!(p.almI&&p.almI!=='-')&&!(p.almF&&p.almF!=='-'))return '';
  for(let j=0;j<i;j++){const x=p[COLK[j]];if(x&&x!=='-'&&m<=min(x))return `${COLN[k]} (${v}) tem que ser depois de ${COLN[COLK[j]]} (${x})`}
  for(let j=i+1;j<COLK.length;j++){const x=p[COLK[j]];if(x&&x!=='-'&&m>=min(x))return `${COLN[k]} (${v}) tem que ser antes de ${COLN[COLK[j]]} (${x})`}
  return ''}
function editarHora(b){
  const fid=b.dataset.f,k=b.dataset.k,dia=b.dataset.d||D.dia,f=db.funcs[fid];const p0=ponto(dia,fid)||{};
  abrirTec({tipo:'hora',tit:`${f.nome.split(' ')[0]} · ${COLN[k]}`,valor:p0[k]&&p0[k]!=='-'?p0[k]:'',alvo:b,rapidos:rapidos(k,f.id),semAlm:k==='almI'||k==='almF',validar:v=>validaOrdem(ponto(dia,fid)||{},k,v),
    ok:v=>{const p=Object.assign({id:dia+'|'+fid,data:dia,func:fid},ponto(dia,fid)||{});delete p.del;
      if((p[k]||'')===v&&!(v===''&&almPad(p)&&(k==='almI'||k==='almF')))return;poeHora(p,k,v);if(v&&v!=='-'&&p.sit&&p.sit!=='feriado')p.sit='';
      if(!p.ent&&!p.sai&&(!p.almI||p.almI==='-')&&(!p.almF||p.almF==='-')&&!p.sit&&!p.obs)p.del=true;
      salvarReg('pontos',p);render();},
    voltar:()=>{const ant=anteriorCampo(b);if(ant)ant.click()}});
}
/* Voltar: campo anterior (na mesma linha; no começo da linha, última coluna da linha de cima) */
function anteriorCampo(b){const bs=[...document.querySelectorAll('button.hc[data-a=hora]')];const i=bs.findIndex(x=>x.dataset.f===b.dataset.f&&x.dataset.k===b.dataset.k);return i>0?bs[i-1]:null}
function verFuncDia(fid,dia){const f=db.funcs[fid],p=ponto(dia,fid)||{},r=calc(ponto(dia,fid),dia,fid);
  janela(`<h3>${esc(f.nome)}</h3><p class="note">${esc(fz(f))} · ${esc(st(f))} · ${SEMX[dow(dia)]} ${dB(dia)}</p>
    ${p.sit?`<div class="diaTipo">${SITN[p.sit]}</div>`:''}<div class="g4">${COLK.map(k=>`<div><span class="rot" style="font-size:.66rem">${COLN[k]}</span><div class="campo" style="justify-content:center;padding:6px;cursor:default">${p[k]||'—'}</div></div>`).join('')}</div>
    ${p.obs?`<p class="note">📝 ${esc(p.obs)}</p>`:''}
    <div class="calcBox"><div><small>Jornada</small><b>${hm(r.jor)}</b></div><div><small>Trabalhadas</small><b>${r.vazio||r.inc?'—':hm(r.trab)}</b></div><div><small>${r.saldo<0?'A menos':'Extra'}</small><b class="${clsS(r.saldo)}">${r.saldo==null?'—':hmS(r.saldo)}</b></div></div>
    <p class="note">🔒 Somente consulta.</p>`)}
function editarFuncDia(fid,dia){
  const f=db.funcs[fid],p=Object.assign({id:dia+'|'+fid,data:dia,func:fid},ponto(dia,fid)||{});delete p.del;
  /* v229: dia sem ponto que já virou falta (depois das 18h; vigias/escala ficam de fora) abre com a falta já marcada, no padrão do cadastro (falta ou banco de horas) */
  try{const r0=calc(p,dia,fid);if(!p.sit&&!(p.almI&&p.almI!=='-')&&!(p.almF&&p.almF!=='-')&&r0.vazio&&r0.jor>0&&!escDe(fid)&&dia>=inicioFunc(fid)&&faltaAuto(dia,fid))p.sit='falta'}catch(e){}
  const sitAt=()=>p.sit==='falta'&&p.semDSR?'faltaS':(p.sit||''),sitBt=([k,t])=>`<button data-s="${k}" class="${sitAt()===k?'sel':''}">${t}</button>`,SITL1=['','atestado','feriado','ferias'],SITL2=[...(diarista(f)?['falta']:['falta','faltaS']),...(e52(dia)&&!escDe(fid)&&!diarista(f)?['folgaE']:[]),'folga','folgab'],
    SITJ=[['falta',diarista(f)?'Falta':'Falta (desconta DSR)'],['faltaS','Falta (sem descontar DSR)'],['folgaE','Folga (escala 5x2)'],...SITS.filter(x=>!['falta','folgaE'].includes(x[0]))];
  const html=()=>{const r=calc(p,dia,fid);return `<h3>${esc(f.nome)}</h3><p class="note">${esc(fz(f))} · ${esc(st(f))} · ${SEMX[dow(dia)]} ${dB(dia)}</p>
    <div class="quadro"><span class="rot">Situação do dia</span><div id="jSit" class="sitGrade"><div class="sitL1">${SITL1.map(k=>sitBt(SITJ.find(x=>x[0]===k))).join('')}</div><div class="sitL2">${SITL2.map(k=>sitBt(SITJ.find(x=>x[0]===k))).join('')}</div>${p.sit==='folgaE'?`<p class="note">Conta como folga da semana (1ª ou 2ª, conforme os dias sem ponto de segunda a domingo); a partir da 3ª vira falta.</p>`:''}</div></div>
    <div class="quadro"><span class="rot">Horários</span><div class="g4 gHor">${COLK.map(k=>{const v=p[k],pad=(k==='almI'||k==='almF')&&!v&&almPad(p);return `<div><span class="rot">${{ent:'Entrada',almI:'Alm. início',almF:'Alm. fim',sai:'Saída'}[k]}</span><button class="campo ${pad?'hPad':''}" style="justify-content:center;padding:6px" data-tec="1" data-jk="${k}">${v==='-'?'sem':v?v:pad?(k==='almI'?cfg().almI:cfg().almF):'<span class="vazio">--:--</span>'}</button></div>`}).join('')}</div>
      <p class="note">Almoço em branco = almoço normal (${cfgF(fid,dia).almI} às ${cfgF(fid,dia).almF}).</p></div>
    <div><span class="rot">Observação</span><button class="campo" data-tec="1" id="jObs">${p.obs?esc(p.obs):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div class="calcBox"><div><small>Jornada</small><b>${hm(r.jor)}</b></div><div><small>Trabalhadas</small><b>${r.vazio||r.inc?'—':hm(r.trab)}</b></div><div><small>${r.saldo<0?'A menos':'Extra'}</small><b class="${clsS(r.saldo)}">${r.saldo==null?'—':hmS(r.saldo)}</b></div></div>
    ${r.conf?`<p class="note" style="color:var(--warn);font-weight:700">⚠ O almoço está fora do horário trabalhado (entrada ${p.ent} · saída ${p.sai}). Confira a saída ou o almoço.</p>`:''}
    ${p.por?`<p class="note">Último lançamento: ${esc(p.por)}${p.alt?' · '+dB(p.alt.slice(0,10)):''}</p>`:''}
    <div class="jBtns"><button data-j="c">Cancelar</button><button class="primary" data-j="s">Salvar</button><button class="vermelho" data-j="x">Excluir</button></div>`};
  janela(html(),(j,fechar)=>{
    const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar;j.scrollTop=sc};
    j.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.classList.contains('jFechar'))return;
      if(b.dataset.s!=null){const v=b.dataset.s;p.sit=v==='faltaS'?'falta':v;if(v==='faltaS')p.semDSR=true;else delete p.semDSR;if(['falta','folga','folgaE','atestado','ferias'].includes(p.sit)){delete p.ent;delete p.sai;delete p.almI;delete p.almF}redes();return}
      if(b.dataset.jk){const k=b.dataset.jk;abrirTec({tipo:'hora',tit:COLN[k],valor:p[k]&&p[k]!=='-'?p[k]:'',alvo:b,rapidos:rapidos(k),semAlm:k==='almI'||k==='almF',validar:v=>validaOrdem(p,k,v),ok:v=>{poeHora(p,k,v);if(v&&v!=='-'&&p.sit&&p.sit!=='feriado'){p.sit='';delete p.semDSR}redes()}});return}
      if(b.id==='jObs'){abrirTec({tipo:'abc',tit:'Observação',valor:p.obs||'',alvo:b,ao:v=>{p.obs=v},ok:v=>{p.obs=v;redes()}});return}
      if(b.dataset.j==='c'){fechar();return}
      if(b.dataset.j==='s'){if(!p.ent&&!p.sai&&!p.sit&&!p.obs&&!p.almI&&!p.almF)p.del=true;salvarReg('pontos',p);fechar();render();return}
      if(b.dataset.j==='x'){confirmarExcluir(`Excluir o registro de ${f.nome} em ${dB(dia)}?`,()=>{if(db.pontos[p.id])excluirReg('pontos',p.id);fechar();render()});return}
    });
  });
}

/* =====================================================================
   GESTÃO
   ===================================================================== */
RENDER.gest=()=>`<div class="gTiles">
  <button data-ir="gdia" style="--c:#5c6770"><span class="gIc">📅</span><span>Pontos do dia</span></button>
  <button data-ir="gpess" style="--c:#6a4fa3"><span class="gIc">⏱️</span><span>Pontos pessoais${(()=>{try{const n=vivos('pontos').filter(p=>ppTem(p)&&(p.bat.sol||[]).some(s=>!s.ok)).length;return n?` <b class="ppBadge">${n}</b>`:''}catch(e){return ''}})()}</span></button>
  <button data-ir="gfolha" style="--c:#2c4f7c"><span class="gIc">🗓</span><span>Pontos do mês</span></button>
  <button data-ir="grel" style="--c:#1f8f4e"><span class="gIc">📈</span><span>Horas/dias extras do mês</span></button>
  <button data-ir="gacerto" style="--c:#2e7d32"><span class="gIc">🧾</span><span>Folha mensal</span></button>
  <button data-ir="gvales" style="--c:#0e7c86"><span class="gIc">💵</span><span>Vales</span></button>
  <button data-ir="gcad" style="--c:#7b5e3b"><span class="gIc">🗂</span><span>Cadastros</span></button>
  <button data-ir="gconf" style="--c:#b3261e"><span class="gIc">🔎</span><span>Conferência</span></button>
  <button data-ir="gcfg" style="--c:#3b444b"><span class="gIc">⚙️</span><span>Configurações</span></button></div>`;
RENDER.ver=()=>`<div class="gTiles">
  <button data-ir="gdia" style="--c:#5c6770"><span class="gIc">📅</span><span>Pontos do dia</span></button>
  <button data-ir="gpess" style="--c:#6a4fa3"><span class="gIc">⏱️</span><span>Pontos pessoais</span></button>
  <button data-ir="gfolha" style="--c:#2c4f7c"><span class="gIc">🗓</span><span>Pontos do mês</span></button>
  <button data-ir="grel" style="--c:#1f8f4e"><span class="gIc">📈</span><span>Horas/dias extras do mês</span></button></div>
  <p class="note" style="text-align:center;margin-top:10px">Somente visualização: dá para usar os filtros e exportar, mas nada pode ser alterado.</p>`;
RENDER.gcad=()=>`<div class="gTiles">
  <button data-ir="gfaz" style="--c:#2e7d32"><span class="gIc">🏡</span><span>Locais</span></button>
  <button data-ir="gset" style="--c:#c25e00"><span class="gIc">🏷</span><span>Setores</span></button>
  <button data-ir="gfunc" style="--c:#7b5e3b"><span class="gIc">👥</span><span>Funcionários</span></button>
  <button data-ir="gjor" style="--c:#1565c0"><span class="gIc">🕐</span><span>Jornadas</span></button>
  <button data-ir="gfer" style="--c:#6a4fa3"><span class="gIc">🎉</span><span>Feriados</span></button></div>`;
RENDER.gconf=()=>`<div class="gTiles">
  <button data-ir="glog" style="--c:#1565c0"><span class="gIc">📜</span><span>Log de usuários</span></button>
  <button data-ir="gfaltas" style="--c:#b3261e"><span class="gIc">🚫</span><span>Faltas e dias em branco</span></button></div>`;

/* primeiro nome; se dois tiverem o mesmo, acrescenta o sobrenome */
/* nome nas tabelas: sempre os 2 primeiros nomes (sem "da", "de", "dos"...), para não confundir pessoas com o mesmo primeiro nome */
function nomesCurtos(L){const r={},PART=/^(D[AEO]S?|E)$/i;L.forEach(f=>{if(!f)return;const s=f.nome.trim().split(/\s+/),n=s.filter((w,i)=>i===0||!PART.test(w));r[f.id]=n.slice(0,2).join(' ')});return r}
/* ---------- Folha do mês (um funcionário) ---------- */
const FO={mes:mesDe(hoje()),fid:null};
ENTRAR.gfolha=()=>{if(FO.fid&&FO.fid!=='__todos'&&!db.funcs[FO.fid])FO.fid=null}; // abre sem funcionário: escolher em "Selecione"
/* "Todos": folha de todos os funcionários ativos do filtro, um abaixo do outro; PDF/Foto/Excel trazem todos */
const TODOS_F='__todos';
const folhaTodos=()=>{const S=foSel(),B=opsFuncsBase(),tudo=B.every(o=>S.has(o[0]));return funcs().filter(f=>(f.ativo!==false||!tudo)&&S.has(f.id)&&FO.fazendas.has(fz(f))&&FO.setores.has(st(f)))};
/* v193: filtro Funcionário com seleção de vários (um só = folha dele com edição; vários = folhas de todos os marcados) */
const foSel=()=>filtroSet(FO,'fns',opsFuncsBase().map(o=>o[0]));
function foSync(){const B=opsFuncsBase().map(o=>o[0]),S=foSel(),sel=B.filter(i=>S.has(i));FO.fid=sel.length===1?sel[0]:sel.length?TODOS_F:null}
function foUm(fid){FO.fid=fid;FO.fns=new Set([fid]);FO.fns_v=new Set(funcs().map(f=>f.id))}
function opsFuncs(){const L=opsFuncsBase();return L.length>1?[[TODOS_F,'Todos'],...L]:L}
function opsFuncsBase(){filtroSet(FO,'fazendas',fazendas());filtroSet(FO,'setores',setores());return funcs().filter(f=>FO.fazendas.has(fz(f))&&FO.setores.has(st(f))).map(f=>[f.id,nomeFz(f)+(f.ativo===false?' (inativo)':'')])}
RENDER.gfolha=()=>{
  if(!FO._rec)foSync();
  const fo=opsFuncs();if(FO.fid&&!fo.some(x=>x[0]===FO.fid))FO.fid=null;if(!FO.fid&&fo.length>1)FO.fid=TODOS_F; // abre já em Todos
  if(FO.fid===TODOS_F){const L=folhaTodos(),filtT=`${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(FO.fazendas,ops(locaisEm(FO.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(FO.setores,ops(setoresEm(FO.fazendas)),'Setor'))}`;
    FO._rec=true;const partes=L.map(f=>{FO.fid=f.id;const h=RENDER.gfolha(),i=h.indexOf('<div><div class="relCab">'),j=h.lastIndexOf('<p class="note">');return i<0?'':h.slice(i,j>i?j:h.lastIndexOf('</section>'))});FO._rec=false;FO.fid=TODOS_F;
    return `<section class="panel"><div class="filtros">${navMes(FO.mes)}${filtT}${filtroHtml('func','Funcionário',txtMulti(foSel(),opsFuncsBase(),'Funcionário'))}</div>${botoesExp()}
      ${partes.map(h=>`<div class="folhaTodos">${h.replace(/data-a="fDia"/g,'')}</div>`).join('')}</section>`}
  const f=FO.fid?db.funcs[FO.fid]:null;const filtF=`${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(FO.fazendas,ops(locaisEm(FO.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(FO.setores,ops(setoresEm(FO.fazendas)),'Setor'))}`;
  if(!f)return `<section class="panel"><div class="filtros">${navMes(FO.mes)}${filtF}${fo.length?filtroHtml('func','Funcionário',txtMulti(foSel(),opsFuncsBase(),'Funcionário')):''}</div><div class="vazioMsg">${fo.length?'Selecione o funcionário para ver os pontos do mês.':'Nenhum funcionário neste filtro.'}</div></section>`;
  if(!marcaPonto(f)){const F=resumoFixo(f,FO.mes);
    const edF=FO.edFx===f.id+'|'+FO.mes;
    return `<section class="panel"><div class="filtros">${navMes(FO.mes)}${filtF}${filtroHtml('func','Funcionário',txtMulti(foSel(),opsFuncsBase(),'Funcionário'))}</div>${botoesExp()}
    ${edF?`<button class="verde" data-a="fxFim">🔒 Concluir edição</button>`:`<button class="amarelo" data-a="fxEd">✏️ Editar os dias</button>`}
    <div><div class="relCab">${esc(nomeComp(f))}<small>${f.cpf?'CPF '+esc(f.cpf)+' · ':''}Folha de ponto · ${mesPer(FO.mes)} · ${esc(fz(f))} · ${esc(st(f))} · ${diarista(f)?'Diarista':'Salário fixo'}</small></div>
    <div class="tablebox"><table class="tFolha"><thead><tr><th class="c">Dia</th><th class="c">Situação</th><th>Obs.</th></tr></thead><tbody>
    ${F.linhas.map(x=>`<tr style="${especial(x.dia)?'background:#f6f3fb':''}"><td class="c"><b>${x.dia.slice(8)}</b> <small>${SEM[dow(x.dia)]}</small>${edF?`<button class="fEdQ" data-a="fDiaQ" data-d="${x.dia}" aria-label="Editar o dia">✏️</button>`:''}</td><td class="c">${(()=>{const et=x.s?`<span class="sitFx sf-${x.s}${x.au?' sfAuto':''}">${x.s==='trab'?'✓ ':x.s==='meio'?'½ ':x.s==='folga'?'':'✕ '}${x.s==='folga'?'Folga':SITN[x.s]}</span>`:'';
      /* em edição: só o quadro da situação troca o dia (toque no resto da linha não altera nada) */
      return edF?`<button type="button" class="sitBox" data-a="fDia" data-d="${x.dia}">${et||'<span class="vazio">—</span>'}</button>`:et})()}</td><td class="obs">${x.obs}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="resumo"><div><small>Dias completos</small><b class="pos">${F.t.comp}</b></div><div><small>Meios dias</small><b>${F.t.meio}</b></div><div><small>Faltas</small><b class="${F.t.falta?'neg':''}">${F.t.falta}</b></div><div><small>Sem lançamento</small><b class="${F.t.sem?'neg':''}">${F.t.sem}</b></div><div><small>Total de dias trabalhados</small><b>${nDia(F.t.dias)}</b></div></div>
    <p class="note">Meio dia conta ½ dia.${autoTrab(f)?' Dias em cor clara foram marcados automaticamente.':''} ${edF?'Toque no dia para trocar: Dia completo → Meio dia → Faltou. Em ✏️ abre o quadro do dia.':'Toque em ✏️ Editar os dias para alterar.'}</p></section>`}
  const t=resumoMes(f.id,FO.mes),edH=FO.edFx===f.id+'|'+FO.mes;
  return `<section class="panel"><div class="filtros">${navMes(FO.mes)}${filtF}${filtroHtml('func','Funcionário',txtMulti(foSel(),opsFuncsBase(),'Funcionário'))}</div>${botoesExp()}
    ${edH?`<button class="verde" data-a="fxFim">🔒 Concluir edição</button>`:`<button class="amarelo" data-a="fxEd">✏️ Editar os dias</button>`}
    <div><div class="relCab">${esc(nomeComp(f))}<small>${f.cpf?'CPF '+esc(f.cpf)+' · ':''}Folha de ponto · ${mesPer(FO.mes)} · ${esc(fz(f))} · ${esc(st(f))}</small></div>
    <div class="tablebox"><table class="tFolha"><thead><tr><th class="c">Dia</th><th class="c">Entrada</th><th class="c">Alm.<br>início</th><th class="c">Alm.<br>fim</th><th class="c">Saída</th><th class="c">Trab.</th><th class="c">Extra</th><th>Obs.</th></tr></thead><tbody>
    ${t.linhas.map(({dia,p,r},iL,aL)=>{const c=cfgF(f.id,dia),sit=p&&p.sit,fut=dia>hoje();const al=(k,d)=>p&&p[k]?p[k]:(almPad(p)?`<span style="color:#9aa4ab;font-style:italic">${d}</span>`:'');
      const obs=[feriado(dia)?'Feriado: '+feriado(dia).nome:'',sit?SITN[sit]:'',p&&p.obs?obsIc(p.obs):'',!fut&&!r.antes&&r.vazio&&e52(dia)&&!escDe(f.id)&&!feriado(dia)&&!r.jor?`<span style="color:#546e7a">🌴 ${r.folgaN||''}ª folga da semana (escala 5x2)</span>`:!fut&&!r.antes&&r.vazio&&r.jor>0?(r.autoF?`<span class="neg"><b>Falta</b> ${r.folgaExtra?`(${r.folgaX||3}ª folga da semana)`:'(dia em branco)'}${r.faltaB?' · banco de horas':''}</span>`:'<span class="neg">sem lançamento</span>'):'',r.inc?'<span style="color:var(--warn)">falta horário</span>':'',r.conf?'<span style="color:var(--warn)">⚠ conferir almoço/saída</span>':''].filter(Boolean).join(' · ');
      const hb=(k,txt)=>edH&&!fut?`<button class="hc fHc${p&&p[k]?'':' vz'}" data-tec="1" data-a="fHora" data-f="${f.id}" data-k="${k}" data-d="${dia}">${txt||'—'}</button>`:txt;
      const cf=!fut&&(r.conf||r.inc);return `<tr class="${cf?'lnConf':''}" ${edH?'':`data-a="fDia" data-d="${dia}"`} style="${edH?'':'cursor:pointer;'}${especial(dia)&&!cf?'background:#f6f3fb':''}"><td class="c"><b>${dia.slice(8)}</b> <small>${SEM[dow(dia)]}</small>${edH&&!fut?`<button class="fEdQ" data-a="fDiaQ" data-d="${dia}" aria-label="Editar o dia">✏️</button>`:''}</td><td class="c">${hb('ent',p&&p.ent||'')}</td><td class="c">${hb('almI',al('almI',c.almI))}</td><td class="c">${hb('almF',al('almF',c.almF))}</td><td class="c">${hb('sai',p&&p.sai||'')}</td><td class="c">${r.vazio||r.inc||r.abono?'':hm(r.trab)}</td><td class="c ${clsS(r.saldo)}">${r.faltaB?`<span class="neg">${hmS(-r.jor)}</span><small class="neg" style="display:block;line-height:1">banco</small>`:r.falta||r.autoF?'<span class="neg">−1 dia</span>':r.saldo==null||r.abono?'':hmS(r.saldo)}</td><td class="obs">${obs}</td></tr>`+foSemana(t,dia,iL,aL.length,f.id)}).join('')}
    </tbody></table></div></div>
    ${quadroTotais(t)}
    <p class="note">${edH?'Toque no horário para alterar ou em ✏️ para abrir o dia completo (situação, horários e observação).':'Toque em ✏️ Editar os dias para alterar.'}</p></section>`;
};
/* folha do mês de quem é salário fixo/diária: situação de cada dia */
function resumoFixo(f,mes){const t={comp:0,meio:0,falta:0,sem:0,dias:0},ini=f.criado||'';
  const linhas=diasDoMes(mes).map(dia=>{const p=ponto(dia,f.id),s=sitFixo(f,dia),au=!!s&&!(p&&p.sit),fut=dia>hoje();
    if(s==='trab')t.comp++;else if(s==='meio')t.meio++;else if(s==='falta'||s==='folgaD')t.falta++;else if(s==='folga');else if(!fut&&dia>=ini&&dow(dia)!==0&&!feriado(dia))t.sem++;t.dias+=valDia(s);
    const obsT=[feriado(dia)?'Feriado: '+feriado(dia).nome:'',s==='folgaD'?'desconta 1 dia (falta na semana)':'',p&&p.sit==='folga'&&e52(dia)?'sem descontar':'',au?'automático':'',p&&p.obs||'',!s&&!fut&&dia>=ini&&dow(dia)!==0&&!feriado(dia)?'sem lançamento':''].filter(Boolean);
    return {dia,p,s,au,obsTxt:obsT.join(' · '),obs:obsT.map(o=>o==='sem lançamento'?'<span class="neg">sem lançamento</span>':esc(o)).join(' · ')}});
  return {t,linhas}}
function escolherDiaFixo(f,dia){const s=sitFixo(f,dia),au=sitAuto(f,dia),p0=ponto(dia,f.id);
  janela(`<h3>${esc(f.nome)} · ${SEMX[dow(dia)]} ${dB(dia)}</h3><div class="diaria escDia"><button class="dTrab ${s==='trab'?'sel':''}" data-q="trab">✓ Dia completo</button><button class="dMeio ${s==='meio'?'sel':''}" data-q="meio">½ Meio dia</button><button class="dFalta ${s==='falta'?'sel':''}" data-q="falta">✕ Faltou</button></div>
    ${e52(dia)&&autoTrab(f)||s==='folga'||s==='folgaD'?`<div class="diaria escDia"><button class="dFolga ${s==='folga'?'sel':''}" data-q="${au==='folgaD'?'folgaSD':'folga'}">Folga (sem descontar)</button>${au==='folgaD'||s==='folgaD'?`<button class="dFalta ${s==='folgaD'?'sel':''}" data-q="folgaD">✕ Folga descontada</button>`:''}</div>
    ${s==='folgaD'?'<p class="note">Houve falta nesta semana, por isso esta folga desconta 1 dia. Para não descontar, toque em "Folga (sem descontar)".</p>':''}`:''}
    ${p0&&p0.sit?`<p class="note">${au?'Limpar volta para o automático ('+SITN[au]+').':'Limpar deixa o dia sem lançamento.'}</p>`:''}<div class="jBtns">${p0&&p0.sit?'<button class="vermelho" data-q="">Limpar</button>':''}<button data-q="c">Cancelar</button></div>`,
    (j,fechar)=>j.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(!b)return;const v=b.dataset.q;if(v==='c'){fechar();return}
      const p=Object.assign({id:dia+'|'+f.id,data:dia,func:f.id},p0||{});delete p.del;p.sit=v==='folgaSD'?'folga':v===au?'':v;delete p.ent;delete p.sai;delete p.almI;delete p.almF;if(!p.sit&&!p.obs)p.del=true;salvarReg('pontos',p);fechar();render()}))}
const quadroTotais=t=>`<div class="resumo"><div><small>Dias trabalhados</small><b>${t.dias}</b></div><div><small>Faltas</small><b class="${t.faltas?'neg':''}">${t.faltas}</b></div><div><small>Sem lançamento</small><b class="${t.semReg?'neg':''}">${t.semReg}</b></div>
  <div><small>Horas trabalhadas</small><b>${hm(t.trab)}</b></div><div><small>Horas extras</small><b class="pos">${hm(t.heU+t.heE)}</b></div>
  <div><small>Horas a menos</small><b class="${t.menos?'neg':''}">${hm(t.menos)}</b></div><div><small>Saldo do mês</small><b class="${clsS(t.saldo)}">${hmS(t.saldo)}</b></div></div>`;
async function acaoFolha(a,b){
  if(a==='mPasso'){FO.mes=somaMes(FO.mes,Number(b.dataset.n));render();return}
  if((a==='fAbrir'||a==='fSeta')&&b.dataset.f!=='func'){const k=b.dataset.f==='fazenda'?'fazendas':'setores',O=ops(k==='fazendas'?locaisEm(FO.setores):setoresEm(FO.fazendas));
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:FO[k],multi:true,muda:s=>{FO[k]=s;renderManter()}});else{setaMulti(FO[k],O,Number(b.dataset.n));render()}return}
  if(a==='fAbrir'){abrirLista({alvo:b.closest('.fCaixa'),ops:opsFuncsBase(),sel:foSel(),multi:true,muda:s=>{FO.fns=s;foSync();renderManter()}});return}
  if(a==='fSeta'){setaMulti(foSel(),opsFuncsBase(),Number(b.dataset.n));foSync();render();return}
  if(a==='exp'){exportarFolha(b.dataset.v);return}
  if(a==='fxEd'){if(!await liberarEdicao())return;FO.edFx=FO.fid+'|'+FO.mes;render();return}
  if(a==='fxFim'){FO.edFx=null;render();concluirEnvio();return}
  if(a==='fDiaQ'||a==='fHora'){if(FO.edFx!==FO.fid+'|'+FO.mes){toast('Toque em ✏️ Editar os dias para alterar');return}const f=db.funcs[FO.fid];
    if(a==='fHora'){editarHora(b);return}if(!marcaPonto(f)){escolherDiaFixo(f,b.dataset.d);return}if(b.dataset.d>hoje())return;editarFuncDia(FO.fid,b.dataset.d);return}
  if(a==='fDia'){const f=db.funcs[FO.fid];if(!marcaPonto(f)){if(FO.edFx!==f.id+'|'+FO.mes){toast('Toque em ✏️ Editar os dias para alterar');return}const y=window.scrollY;trocaDiaFixo(f,b.dataset.d);render();window.scrollTo(0,y);return}if(b.dataset.d>hoje())return;if(FO.edFx!==FO.fid+'|'+FO.mes){toast('Toque em ✏️ Editar os dias para alterar');return}editarFuncDia(FO.fid,b.dataset.d);return}
}

/* ---------- Horas extras do mês (todos) ---------- */
const RE={mes:mesDe(hoje()),setores:null,funcs:null,ord:{k:'nome',d:1}};
ENTRAR.grel=()=>{filtroSet(RE,'fazendas',fazendas());filtroSet(RE,'setores',setores());filtroSet(RE,'funcs',funcs().map(f=>f.id))};
const relFiltro=f=>RE.fazendas.has(fz(f))&&RE.setores.has(st(f));
const relFOps=()=>funcs().filter(relFiltro).map(f=>[f.id,nomeFz(f)]);
/* salário fixo/diária: dias previstos (seg–sex 1, sábado ½, sem domingo e feriado, até hoje) × dias trabalhados */
function diasFixo(f,mes){const ini=autoTrab(f)?(f.autoIni||AUTO_INI0):inicioFunc(f.id),t={prev:0,dias:0,comp:0,meio:0,faltas:0,mais:0,menos:0,saldo:0};
  diasDoMes(mes).forEach(d=>{const s=sitFixo(f,d),pv=d<=hoje()&&d>=ini?prevDia(d):0,v=valDia(s);
    t.prev+=pv;t.dias+=v;if(s==='trab')t.comp++;if(s==='meio')t.meio++;if(s==='falta')t.faltas++;const df=v-pv;if(df>0)t.mais+=df;else t.menos-=df});
  t.saldo=t.dias-t.prev;return t}
const totF=LF=>{const T={prev:0,dias:0,faltas:0,mais:0,menos:0,saldo:0};LF.forEach(({t})=>Object.keys(T).forEach(k=>T[k]+=t[k]));return T};
const sD=v=>v>0?'+'+nDia(v):v<0?'−'+nDia(-v):'0';
function linhasRelF(){ENTRAR.grel();const L=funcs().filter(f=>!marcaPonto(f)&&relFiltro(f)&&RE.funcs.has(f.id)).map(f=>({f,t:diasFixo(f,RE.mes)})).filter(x=>x.f.ativo!==false||x.t.dias||x.t.faltas);
  const o=RE.ord,v=x=>o.k==='setor'?st(x.f)+x.f.nome:o.k==='fazenda'?fz(x.f)+st(x.f)+x.f.nome:typeof x.t[o.k]==='number'?x.t[o.k]:x.f.nome;
  return L.sort((a,b)=>{const p=v(a),q=v(b);return (typeof p==='number'&&typeof q==='number'?p-q:String(p).localeCompare(String(q),'pt-BR'))*o.d})}
function linhasRel(){
  ENTRAR.grel();const L=funcs().filter(f=>marcaPonto(f)&&relFiltro(f)&&RE.funcs.has(f.id)).map(f=>({f,t:resumoMes(f.id,RE.mes)}))
    .filter(x=>x.f.ativo!==false||x.t.dias);
  const o=RE.ord,v=x=>o.k==='nome'?x.f.nome:o.k==='setor'?st(x.f)+x.f.nome:o.k==='fazenda'?fz(x.f)+st(x.f)+x.f.nome:x.t[o.k];
  return L.sort((a,b)=>{const p=v(a),q=v(b);return (typeof p==='number'?p-q:String(p).localeCompare(String(q),'pt-BR'))*o.d});
}
RENDER.grel=()=>{
  ENTRAR.grel();const fOps=relFOps();
  const L=linhasRel(),T={dias:0,faltas:0,trab:0,heU:0,heE:0,menos:0,saldo:0,semReg:0};L.forEach(({t})=>Object.keys(T).forEach(k=>T[k]+=t[k]));
  const LF=linhasRelF(),TF=totF(LF);
  return `<section class="panel"><div class="filtros">${navMes(RE.mes)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(RE.fazendas,ops(locaisEm(RE.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(RE.setores,ops(setoresEm(RE.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(RE.funcs,fOps,'Todos'))}</div>${botoesExp()}
   ${L.length?`<div><div class="relCab">${locTit(RE.fazendas)}<small>Horas extras · ${mesNome(RE.mes)}${RE.mes===mesDe(hoje())?' · até hoje':''}</small></div><div class="tablebox"><table><thead><tr>${th('Nome','nome',RE.ord)}${th('Local','fazenda',RE.ord)}${th('Setor','setor',RE.ord)}${th('Dias','dias',RE.ord,'c')}${th('Faltas','faltas',RE.ord,'c')}${th('Sem lanç.','semReg',RE.ord,'c')}${th('Trabalhadas','trab',RE.ord,'c')}${th('Horas extras','he',RE.ord,'c')}${th('A menos','menos',RE.ord,'c')}${th('Saldo','saldo',RE.ord,'c')}</tr></thead><tbody>
    ${L.map(({f,t})=>`<tr data-a="rFunc" data-f="${f.id}" style="cursor:pointer"><td><b>${esc(f.nome)}</b></td><td>${esc(fzC(f))}</td><td>${esc(st(f))}</td><td class="c">${t.dias}</td><td class="c ${t.faltas?'neg':''}">${t.faltas}</td><td class="c ${t.semReg?'neg':''}">${t.semReg}</td><td class="c">${hm(t.trab)}</td><td class="c pos">${hm(t.heU+t.heE)}</td><td class="c ${t.menos?'neg':''}">${hm(t.menos)}</td><td class="c ${clsS(t.saldo)}">${hmS(t.saldo)}</td></tr>`).join('')}
    <tr class="tot"><td>TOTAL</td><td></td><td></td><td class="c">${T.dias}</td><td class="c">${T.faltas}</td><td class="c">${T.semReg}</td><td class="c">${hm(T.trab)}</td><td class="c">${hm(T.heU+T.heE)}</td><td class="c">${hm(T.menos)}</td><td class="c">${hmS(T.saldo)}</td></tr></tbody></table></div></div>
    `:''}
   ${LF.length?`<div><div class="relCab">${locTit(RE.fazendas)}<small>Dias · salário fixo e diária · ${mesNome(RE.mes)}${RE.mes===mesDe(hoje())?' · até hoje':''}</small></div><div class="tablebox"><table><thead><tr>${th('Nome','nome',RE.ord)}${th('Local','fazenda',RE.ord)}${th('Setor','setor',RE.ord)}${th('Previstos','prev',RE.ord,'c')}${th('Trabalhados','dias',RE.ord,'c')}${th('Faltas','faltas',RE.ord,'c')}${th('A mais','mais',RE.ord,'c')}${th('A menos','menos',RE.ord,'c')}${th('Saldo','saldo',RE.ord,'c')}</tr></thead><tbody>
    ${LF.map(({f,t})=>`<tr data-a="rFunc" data-f="${f.id}" style="cursor:pointer"><td><b>${esc(f.nome)}</b><small style="display:block">${diarista(f)?'diarista':'salário fixo'}</small></td><td>${esc(fzC(f))}</td><td>${esc(st(f))}</td><td class="c">${nDia(t.prev)}</td><td class="c">${nDia(t.dias)}</td><td class="c ${t.faltas?'neg':''}">${t.faltas}</td><td class="c ${t.mais?'pos':''}">${t.mais?'+'+nDia(t.mais):'0'}</td><td class="c ${t.menos?'neg':''}">${t.menos?'−'+nDia(t.menos):'0'}</td><td class="c ${clsS(t.saldo)}"><b>${sD(t.saldo)}</b></td></tr>`).join('')}
    <tr class="tot"><td>TOTAL</td><td></td><td></td><td class="c">${nDia(TF.prev)}</td><td class="c">${nDia(TF.dias)}</td><td class="c">${TF.faltas}</td><td class="c">${TF.mais?'+'+nDia(TF.mais):'0'}</td><td class="c">${TF.menos?'−'+nDia(TF.menos):'0'}</td><td class="c">${sD(TF.saldo)}</td></tr></tbody></table></div></div>
    `:''}
   ${!L.length&&!LF.length?'<div class="vazioMsg">Nada neste filtro.</div>':''}</section>`;
};
function acaoRel(a,b){
  if(a==='mPasso'){RE.mes=somaMes(RE.mes,Number(b.dataset.n));render();return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k=id==='fazenda'?'fazendas':id==='setor'?'setores':'funcs',O=k==='fazendas'?ops(locaisEm(RE.setores)):k==='setores'?ops(setoresEm(RE.fazendas)):relFOps();
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:RE[k],multi:true,muda:s=>{RE[k]=s;renderManter()}});else{setaMulti(RE[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(RE.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarRel(b.dataset.v);return}
  if(a==='rFunc'){foUm(b.dataset.f);FO.mes=RE.mes;irVoltando('gfolha')}
}

/* =====================================================================
   CONFERÊNCIA
   ===================================================================== */
const vEd=(k,v)=>!v?'—':v==='-'?'sem almoço':k==='sit'?(SITN[v]||v):v;
const quandoTxt=iso=>{const d=new Date(iso);return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${String(d.getFullYear()).slice(2)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const prazoEd=e=>Math.max(0,Math.round((dt(chave(new Date(e.quando)))-dt(e.data))/864e5));
const prazoTxt=n=>n===0?'no mesmo dia':n===1?'no dia seguinte':`${n} dias depois`;
const PRAZOS=[['0','No mesmo dia'],['1','No dia seguinte'],['2','2 dias ou mais depois']];
const prazoK=e=>String(Math.min(2,prazoEd(e)));
/* ---------- Edições ---------- */
const ED={mes:mesDe(hoje()),ord:{k:'quando',d:-1}};
/* v216: Mês com opção Todos e Dia (todos os dias do mês até hoje), em Edições e Log de usuários; Faltas abre no mês atual com Dia em Todos */
const diaOpsM=(mes,ate)=>mes?[['','Todos'],...diasDoMes(mes).filter(d=>d<=ate).reverse().map(d=>[d,`${SEM[dow(d)]} ${dB(d)}`])]:[['','Todos']];
const mesOpsT=L=>[['','Todos'],...[...new Set(L.concat([mesDe(hoje())]))].sort().reverse().map(m=>[m,mesNome(m)])];
const perX=X=>X.dia?`${SEMX[dow(X.dia)]} ${dB(X.dia)}`:X.mes?mesNome(X.mes):'Todos os meses';
const arqX=X=>X.dia?dB(X.dia).replace(/\//g,'-'):X.mes?mesTxt(X.mes).replace('/','-'):'todos os meses';
function navMesT(X){return `<div class="fLin"><span class="fLbl">Mês</span><button class="gSeta" data-a="mPasso" data-n="-1">◀</button><div class="fCaixa fMesCx">${X.mes!==mesDe(hoje())?`<button class="volHojeP" data-a="mHoje">↺ Mês atual</button>`:''}<button class="campo" data-a="mAbrirT" style="justify-content:center"><span>${X.mes?mesNome(X.mes):'Todos'}</span></button></div><button class="gSeta" data-a="mPasso" data-n="1">▶</button></div>`}
const diaFiltroT=X=>X.mes?filtroHtml('dia','Dia',X.dia?(diaOpsM(X.mes,hoje()).find(o=>o[0]===X.dia)||['',dB(X.dia)])[1]:'Todos'):'';
function setaDiaT(X,O,a,b){if(a==='fAbrir'){abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:X.dia||'',muda:v=>{X.dia=v;render()}});return}
  let i=O.findIndex(o=>o[0]===(X.dia||''))-Number(b.dataset.n);if(i<0)i=O.length-1;if(i>=O.length)i=0;X.dia=O[i][0];render()}
const edMes=()=>vivos('edicoes').filter(e=>!e.log&&(!ED.mes||mesDe(chave(new Date(e.quando)))===ED.mes)&&(!ED.dia||chave(new Date(e.quando))===ED.dia)&&db.funcs[e.func]&&liberada(fz(db.funcs[e.func])));
const edAps=()=>[...new Set(edMes().map(e=>e.disp||'(sem nome)'))].sort(ordPt);
const edFOps=()=>funcs().filter(f=>ED.fazendas.has(fz(f))&&ED.setores.has(st(f))).map(f=>[f.id,nomeFz(f)]);
ENTRAR.gedit=()=>{filtroSet(ED,'fazendas',fazendas());filtroSet(ED,'setores',setores());filtroSet(ED,'funcs',funcs().map(f=>f.id));filtroSet(ED,'aps',edAps());filtroSet(ED,'tipos',TIPOED.map(x=>x[0]));filtroSet(ED,'prazos',PRAZOS.map(x=>x[0]))};
function linhasEd(){ENTRAR.gedit();
  const L=edMes().filter(e=>{const f=db.funcs[e.func];return ED.fazendas.has(fz(f))&&ED.setores.has(st(f))&&ED.funcs.has(f.id)&&ED.aps.has(e.disp||'(sem nome)')&&ED.tipos.has(e.tipo)&&ED.prazos.has(prazoK(e))});
  const o=ED.ord,v=e=>o.k==='quando'?e.quando:o.k==='nome'?db.funcs[e.func].nome+e.quando:o.k==='dia'?e.data+e.quando:o.k==='disp'?(e.disp||'')+e.quando:e.quando;
  return L.sort((a,b)=>String(v(a)).localeCompare(String(v(b)),'pt-BR')*o.d)}
RENDER.gedit=()=>{
  ENTRAR.gedit();const L=linhasEd(),ap=edAps().map(x=>[x,x]),curto=nomesCurtos(L.map(e=>db.funcs[e.func]).filter((f,i,a)=>a.indexOf(f)===i));
  const nAt=L.filter(e=>prazoEd(e)>0).length;
  return `<section class="panel"><div class="filtros">${navMesT(ED)}${diaFiltroT(ED)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(ED.fazendas,ops(locaisEm(ED.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(ED.setores,ops(setoresEm(ED.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(ED.funcs,edFOps(),'Funcionário'))}${filtroHtml('aps','Aparelho',ap.length?txtMulti(ED.aps,ap,'Aparelho'):'Todos')}${filtroHtml('tipos','Tipo',txtMulti(ED.tipos,TIPOED,'Tipo'))}${filtroHtml('prazos','Quando',txtMulti(ED.prazos,PRAZOS,'Quando'))}</div>${botoesExp()}
    ${L.length?`<div><div class="relCab">${locTit(ED.fazendas)}<small>Edições · ${perX(ED)} · ${L.length} alteração(ões)${nAt?` · ${nAt} feita(s) em dia posterior`:''}</small></div><div class="tablebox"><table class="tEd"><thead><tr>${th('Editado em','quando',ED.ord)}${th('Nome · dia','nome',ED.ord)}<th>Alteração</th></tr></thead><tbody>
      ${L.map(e=>{const n=prazoEd(e);return `<tr data-a="edVer" data-f="${e.func}" data-d="${e.data}" style="cursor:pointer" class="${n>0?'edAtr':''}"><td><b>${quandoTxt(e.quando)}</b><small>📱 ${esc(e.disp||'—')}${e.dtipo?' · '+esc(e.dtipo):''}</small><small>${esc(e.perfil||'')}</small></td><td><b>${esc(curto[e.func]||db.funcs[e.func].nome)}</b><small>${SEM[dow(e.data)]} ${dB(e.data).slice(0,5)}</small><small class="${n>0?'neg':''}">${prazoTxt(n)}</small></td><td><b>${CAMPN[e.campo]||e.campo}</b><small>${TIPON[e.tipo]||''}</small><span class="edAntes">${esc(vEd(e.campo,e.antes))}</span> → <b>${esc(vEd(e.campo,e.depois))}</b></td></tr>`}).join('')}
    </tbody></table></div></div>
    <p class="note">Aparece aqui todo horário, situação ou observação que já estava lançado e foi alterado ou apagado, e todo lançamento feito depois do dia (linhas em vermelho claro). Toque numa linha para ver como o dia ficou.</p>`:'<div class="vazioMsg">Nenhuma edição neste filtro.</div>'}</section>`;
};
function acaoEd(a,b){
  if(a==='mPasso'){ED.mes=ED.mes?somaMes(ED.mes,Number(b.dataset.n)):mesDe(hoje());ED.dia='';['aps'].forEach(k=>{ED[k]=null;ED[k+'_v']=null});render();return}
  if(a==='mAbrirT'){abrirLista({alvo:b.closest('.fCaixa'),ops:mesOpsT(vivos('edicoes').filter(e=>!e.log).map(e=>mesDe(chave(new Date(e.quando))))),sel:ED.mes||'',muda:v=>{ED.mes=v;ED.dia='';render()}});return}
  if((a==='fAbrir'||a==='fSeta')&&b.dataset.f==='dia'){setaDiaT(ED,diaOpsM(ED.mes,hoje()),a,b);return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'funcs'}[id]||id;
    const O=k==='fazendas'?ops(locaisEm(ED.setores)):k==='setores'?ops(setoresEm(ED.fazendas)):k==='funcs'?edFOps():k==='aps'?edAps().map(x=>[x,x]):k==='tipos'?TIPOED:PRAZOS;
    if(!O.length){toast('Nenhum aparelho com edição neste mês');return}
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:ED[k],multi:true,muda:s=>{ED[k]=s;renderManter()}});else{setaMulti(ED[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(ED.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarEd(b.dataset.v);return}
  if(a==='edVer'){verFuncDia(b.dataset.f,b.dataset.d);return}
}
function exportarEd(tipo){const L=linhasEd();if(!L.length){toast('Nada neste filtro');return}const nome=`Edicoes ponto ${arqX(ED)}`;
  const lin=e=>[quandoTxt(e.quando),(e.disp||'—')+(e.dtipo?' ('+e.dtipo+')':''),db.funcs[e.func].nome,`${dB(e.data)} · ${prazoTxt(prazoEd(e))}`,`${CAMPN[e.campo]||e.campo} · ${TIPON[e.tipo]||''}`,vEd(e.campo,e.antes),vEd(e.campo,e.depois)];
  if(tipo==='xls')return gExcel(nome,[['Edições',['Editado em','Aparelho','Tipo do aparelho','Perfil','Funcionário','Dia','Quando','Campo','Tipo','Antes','Depois'],
    L.map(e=>[{v:quandoTxt(e.quando),s:5},{v:e.disp||''},{v:e.dtipo||''},{v:e.perfil||''},{v:db.funcs[e.func].nome},{v:dB(e.data),s:5},{v:prazoTxt(prazoEd(e))},{v:CAMPN[e.campo]||e.campo},{v:TIPON[e.tipo]||''},{v:vEd(e.campo,e.antes),s:5},{v:vEd(e.campo,e.depois),s:5}]),[16,20,12,10,28,12,16,15,14,12,12]]]);
  enviarImg(`${locTxt(ED.fazendas)}\nEdições · ${ED.dia||!ED.mes?perX(ED):mesPer(ED.mes)}`,[{cab:`${L.length} alteração(ões)`,cols:[['Editado em',190,'c'],['Aparelho',230,'l'],['Funcionário',260,'l'],['Dia',300,'l'],['Campo',250,'l'],['Antes',130,'c'],['Depois',130,'c']],linhas:L.map(lin),cores:L.map(e=>[null,null,null,prazoEd(e)>0?'#c62828':null,null,'#8a949b',null])}],nome,tipo==='pdf')}

/* ---------- Log de usuários (inclui as antigas Edições) ---------- */
const LOGINI='2026-12-01T03:00:00.000Z'; // antes disso só existiam as Edições (campo a campo)
const LG={mes:mesDe(hoje()),dia:'',ord:{k:'quando',d:-1}};
/* edições antigas convertidas para linhas do log */
const edParaLog=e=>({id:e.id,quando:e.quando,disp:e.disp,dtipo:e.dtipo,perfil:e.perfil,cat:'ponto',acao:e.tipo==='apagou'?'excluiu':e.tipo==='atraso'?'lancou':'alterou',func:e.func,data:e.data,nome:e.nome,mud:[{campo:e.campo,antes:e.antes,depois:e.depois,tipo:e.tipo}],desc:'',velho:true});
function lgTodos(){return vivos('edicoes').map(e=>e.log?e:(e.quando<LOGINI?edParaLog(e):null)).filter(Boolean)}
const lgDiaQ=e=>chave(new Date(e.quando));
const lgPrazo=e=>e.cat==='ponto'&&e.data?Math.max(0,Math.round((dt(lgDiaQ(e))-dt(e.data))/864e5)):0;
const lgMes=()=>lgTodos().filter(e=>(!LG.mes||mesDe(lgDiaQ(e))===LG.mes)&&(!e.func||!db.funcs[e.func]||liberada(fz(db.funcs[e.func]))));
const lgAps=()=>[...new Set(lgMes().map(e=>e.disp||'(sem nome)'))].sort(ordPt);
const lgDiaOps=()=>[['','Todos'],...[...new Set(lgMes().map(lgDiaQ))].sort().reverse().map(d=>[d,`${SEM[dow(d)]} ${d.slice(8)}/${d.slice(5,7)}`])];
const lgFOps=()=>funcs().filter(f=>LG.fazendas.has(fz(f))&&LG.setores.has(st(f))).map(f=>[f.id,nomeFz(f)]);
const LGPERF=[['Registro','Registro'],['Gestão','Gestão']];
ENTRAR.glog=()=>{filtroSet(LG,'fazendas',fazendas());filtroSet(LG,'setores',setores());filtroSet(LG,'funcs',funcs().map(f=>f.id));filtroSet(LG,'aps',lgAps());filtroSet(LG,'cats',LOGCAT.map(x=>x[0]));filtroSet(LG,'acs',LOGAC.map(x=>x[0]));filtroSet(LG,'perfs',LGPERF.map(x=>x[0]));filtroSet(LG,'prazos',PRAZOS.map(x=>x[0]))};
function linhasLog(){ENTRAR.glog();
  const todosF=LG.fazendas.size>=fazendas().length&&LG.setores.size>=setores().length&&LG.funcs.size>=funcs().length;
  const L=lgMes().filter(e=>{if(LG.dia&&lgDiaQ(e)!==LG.dia)return false;
    if(e.func&&db.funcs[e.func]){const f=db.funcs[e.func];if(!(LG.fazendas.has(fz(f))&&LG.setores.has(st(f))&&LG.funcs.has(f.id)))return false}else if(!todosF)return false;
    return LG.aps.has(e.disp||'(sem nome)')&&LG.cats.has(e.cat)&&LG.acs.has(e.acao)&&LG.perfs.has(e.perfil||'Registro')&&LG.prazos.has(String(Math.min(2,lgPrazo(e))))});
  const o=LG.ord,v=e=>o.k==='disp'?(e.disp||'')+e.quando:o.k==='cat'?(LOGCATN[e.cat]||'')+e.quando:o.k==='nome'?(e.nome||'')+e.quando:o.k==='dia'?(e.data||'')+e.quando:e.quando;
  return L.sort((a,b)=>String(v(a)).localeCompare(String(v(b)),'pt-BR')*o.d)}
const LGCOR={lancou:'#2e7d32',alterou:'#c25e00',excluiu:'#c62828'};
const mudHtml=e=>(e.mud||[]).filter(m=>m.antes||e.velho).map(m=>`<small class="lgMud"><b>${esc(CAMPN[m.campo]||m.campo)}</b> ${m.antes?`<s>${esc(vEd(m.campo,m.antes))}</s> → `:''}${esc(vEd(m.campo,m.depois))}</small>`).join('');
RENDER.glog=()=>{ENTRAR.glog();const L=linhasLog(),ap=lgAps().map(x=>[x,x]),nAp=new Set(L.map(e=>e.disp)).size,nAt=L.filter(e=>lgPrazo(e)>0).length,curto=nomesCurtos(L.map(e=>db.funcs[e.func]).filter((f,i,a)=>f&&a.indexOf(f)===i));
  const per=perX(LG);
  return `<section class="panel"><div class="filtros">${navMesT(LG)}${diaFiltroT(LG)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(LG.fazendas,ops(locaisEm(LG.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(LG.setores,ops(setoresEm(LG.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(LG.funcs,lgFOps(),'Funcionário'))}${filtroHtml('aps','Aparelho',ap.length?txtMulti(LG.aps,ap,'Aparelho'):'Todos')}${filtroHtml('perfs','Tela',txtMulti(LG.perfs,LGPERF,'Tela'))}${filtroHtml('cats','O quê',txtMulti(LG.cats,LOGCAT,'O quê'))}${filtroHtml('acs','Ação',txtMulti(LG.acs,LOGAC,'Ação'))}${filtroHtml('prazos','Quando',txtMulti(LG.prazos,PRAZOS,'Quando'))}</div>
    ${botoesExp()}
    ${L.length?`<div><div class="relCab">${locTit(LG.fazendas)}<small>Log de usuários · ${per} · ${L.length} registro(s) · ${nAp} aparelho(s)${nAt?` · ${nAt} ponto(s) lançado(s) em dia posterior`:''}</small></div><div class="tablebox"><table class="tEd tLog"><thead><tr>${th('Quando · quem','quando',LG.ord)}${th('O quê','cat',LG.ord)}<th>Detalhe</th></tr></thead><tbody>
      ${L.map(e=>{const n=lgPrazo(e);return `<tr ${e.cat==='ponto'&&e.func&&e.data&&db.funcs[e.func]?`data-a="lgVer" data-f="${e.func}" data-d="${e.data}" style="cursor:pointer"`:''} class="${n>0?'edAtr':''}"><td><b>${quandoTxt(e.quando)}</b><small>📱 ${esc(e.disp||'—')}${e.dtipo?' · '+esc(e.dtipo):''}</small><small>${esc(e.perfil||'')}</small></td>
        <td><b>${esc(LOGCATN[e.cat]||e.cat)}</b><small style="color:${LGCOR[e.acao]||'#5c6770'};font-weight:800">${esc(LOGACN[e.acao]||e.acao)}</small></td>
        <td>${e.nome?`<b>${esc(curto[e.func]||e.nome)}</b>`:''}${e.data?`<small>${dCurta(e.data)}${e.cat==='ponto'?` · <span class="${n>0?'neg':''}">${prazoTxt(n)}</span>`:''}</small>`:''}${e.desc?`<small class="lgDesc">${esc(e.desc)}</small>`:''}${mudHtml(e)}</td></tr>`}).join('')}
    </tbody></table></div></div>
    <p class="note">Mostra tudo o que cada aparelho lançou, alterou ou excluiu: pontos (com o antes → depois de cada horário), vales, folha mensal, funcionários, cadastros, conferência, usuários e configurações. Linhas em vermelho claro: ponto lançado ou alterado depois do dia. Até 30/11/2026 só ficavam gravadas as alterações de ponto. Toque num ponto para ver como o dia ficou.</p>`:'<div class="vazioMsg">Nenhum registro neste filtro.</div>'}</section>`};
function acaoLog(a,b){
  if(a==='mPasso'){LG.mes=LG.mes?somaMes(LG.mes,Number(b.dataset.n)):mesDe(hoje());LG.dia='';LG.aps=null;LG.aps_v=null;render();return}
  if(a==='mAbrirT'){abrirLista({alvo:b.closest('.fCaixa'),ops:mesOpsT(lgTodos().map(e=>mesDe(lgDiaQ(e)))),sel:LG.mes||'',muda:v=>{LG.mes=v;LG.dia='';LG.aps=null;LG.aps_v=null;render()}});return}
  if((a==='fAbrir'||a==='fSeta')&&b.dataset.f==='dia'){setaDiaT(LG,diaOpsM(LG.mes,hoje()),a,b);return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'funcs'}[id]||id;
    const O=k==='fazendas'?ops(locaisEm(LG.setores)):k==='setores'?ops(setoresEm(LG.fazendas)):k==='funcs'?lgFOps():k==='aps'?lgAps().map(x=>[x,x]):k==='cats'?LOGCAT:k==='acs'?LOGAC:k==='prazos'?PRAZOS:LGPERF;
    if(!O.length){toast('Nenhum aparelho com registro neste mês');return}
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:LG[k],multi:true,muda:s=>{LG[k]=s;renderManter()}});else{setaMulti(LG[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(LG.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarLog(b.dataset.v);return}
  if(a==='lgVer'){verFuncDia(b.dataset.f,b.dataset.d);return}
}
const mudTxt=e=>(e.mud||[]).map(m=>`${CAMPN[m.campo]||m.campo}: ${m.antes?vEd(m.campo,m.antes)+' → ':''}${vEd(m.campo,m.depois)}`).join('; ');
function exportarLog(tipo){const L=linhasLog();if(!L.length){toast('Nada neste filtro');return}const nome=`Log de usuarios ${arqX(LG)}`;
  if(tipo==='xls')return gExcel(nome,[['Log',['Quando','Aparelho','Tipo do aparelho','Tela','O quê','Ação','Funcionário','Dia do ponto','Prazo','Detalhe','Alterações (antes → depois)'],
    L.map(e=>[{v:quandoTxt(e.quando),s:5},{v:e.disp||''},{v:e.dtipo||''},{v:e.perfil||''},{v:LOGCATN[e.cat]||e.cat},{v:LOGACN[e.acao]||e.acao},{v:e.nome||''},{v:e.data?dB(e.data):'',s:5},{v:e.cat==='ponto'&&e.data?prazoTxt(lgPrazo(e)):''},{v:e.desc||''},{v:mudTxt(e)}]),[16,20,12,10,14,10,26,12,16,50,50]]]);
  enviarImg(`${locTxt(LG.fazendas)}\nLog de usuários · ${LG.dia||!LG.mes?perX(LG):mesPer(LG.mes)}`,[{cab:`${L.length} registro(s)`,cols:[['Quando',190,'c'],['Aparelho',210,'l'],['O quê',160,'l'],['Ação',110,'l'],['Funcionário · dia',260,'l'],['Detalhe',600,'l']],
    linhas:L.map(e=>[quandoTxt(e.quando),(e.disp||'—')+(e.dtipo?' ('+e.dtipo+')':''),LOGCATN[e.cat]||e.cat,LOGACN[e.acao]||e.acao,(e.nome||'')+(e.data?' · '+dCurta(e.data)+(e.cat==='ponto'?' · '+prazoTxt(lgPrazo(e)):''):''),[e.desc,mudTxt(e)].filter(Boolean).join(' | ')]),cores:L.map(e=>[null,null,null,LGCOR[e.acao]||null,lgPrazo(e)>0?'#c62828':null,null])}],nome,tipo==='pdf')}

/* ---------- Faltas e dias em branco (com OK de conferido) ---------- */
const SITFC={falta:'Faltas',atestado:'Atest.',ferias:'Férias',folga:'Folgas',branco:'Branco'};
const SITF=[['falta','Falta'],['atestado','Atestado'],['ferias','Férias'],['folga','Folga (sem descontar)'],['branco','Em branco']],SITFN=Object.fromEntries(SITF);
const FA={mes:mesDe(hoje()),dia:'',ord:{k:'nome',d:1}};
const CONFS=[['pend','Pendentes'],['ok','Conferidos']];
const confDia=(dia,fid)=>{const c=db.cad['conf-'+dia+'|'+fid];return c&&!c.del?c:null};
const confTxt=c=>{const d=new Date(c.alt);return `${c.por||''} · ${pad(d.getDate())}/${pad(d.getMonth()+1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const faDiaOps=()=>[['','Todos'],...diasDoMes(FA.mes).filter(d=>d<hoje()).reverse().map(d=>[d,`${SEM[dow(d)]} ${dB(d)}`])];
const faFOps=()=>funcs().filter(f=>FA.fazendas.has(fz(f))&&FA.setores.has(st(f))).map(f=>[f.id,nomeFz(f)]);
ENTRAR.gfaltas=()=>{filtroSet(FA,'fazendas',fazendas());filtroSet(FA,'setores',setores());filtroSet(FA,'funcs',funcs().map(f=>f.id));filtroSet(FA,'sits',SITF.map(x=>x[0]));filtroSet(FA,'confs',CONFS.map(x=>x[0]))};
/* em branco = dia útil (segunda a sábado, fora domingo e feriado), já passado, sem situação e sem entrada ou sem saída; almoço não conta */
function linhasFa(){ENTRAR.gfaltas();const hj=hoje(),R=[];
  funcs().filter(f=>marcaPonto(f)&&FA.fazendas.has(fz(f))&&FA.setores.has(st(f))&&FA.funcs.has(f.id)).forEach(f=>{const ini=inicioFunc(f.id);
    diasDoMes(FA.mes).forEach(dia=>{if(dia>hj)return;const p=ponto(dia,f.id);let k=null;
      if(FA.dia&&dia!==FA.dia)return;
      if(p&&p.sit){if(p.sit!=='feriado'&&!(p.ent&&p.sai))k=p.sit}
      else if(f.ativo!==false&&dia>=ini&&!e52(dia)&&(!escDe(f.id)&&dow(dia)!==0&&!feriado(dia))&&(!p||!p.ent||!p.sai))k=(!p||(!p.ent&&!p.sai&&!(p.almI&&p.almI!=='-')&&!(p.almF&&p.almF!=='-')))&&faltaAuto(dia,f.id)?'falta':'branco';
      if(dia===hj&&k==='branco')k=null;const c=k&&confDia(dia,f.id);if(k&&FA.sits.has(k)&&FA.confs.has(c?'ok':'pend'))R.push({f,dia,k,p,c})})});
  return R.sort((a,b)=>a.dia.localeCompare(b.dia)||ordPt(a.f.nome,b.f.nome))}
function resumoFa(R){const m={};R.forEach(x=>{const t=m[x.f.id]=m[x.f.id]||{f:x.f,falta:0,atestado:0,ferias:0,folga:0,branco:0,tot:0};t[x.k]++;t.tot++});
  const L=Object.values(m),o=FA.ord,v=t=>o.k==='nome'?t.f.nome:o.k==='setor'?st(t.f)+t.f.nome:t[o.k];
  return L.sort((a,b)=>{const p=v(a),q=v(b);return (typeof p==='number'?p-q||ordPt(a.f.nome,b.f.nome):ordPt(String(p),String(q)))*o.d})}
const faltaObs=x=>x.k==='falta'&&!(x.p&&x.p.sit)?'automática (dia todo em branco)':x.k==='branco'?(!x.p||(!x.p.ent&&!x.p.sai)?'sem entrada e saída':!x.p.ent?'sem entrada':'sem saída'):(x.p&&x.p.obs||'');
RENDER.gfaltas=()=>{
  ENTRAR.gfaltas();const R=linhasFa(),S=resumoFa(R),T={falta:0,atestado:0,ferias:0,folga:0,branco:0,tot:0};S.forEach(t=>Object.keys(T).forEach(k=>T[k]+=t[k]));
  const vis=SITF.filter(([k])=>FA.sits.has(k)),curto=nomesCurtos(S.map(t=>t.f)),pend=R.filter(x=>!x.c).length,pendBr=R.filter(x=>!x.c&&x.k==='branco').length;
  const per=FA.dia?`${SEMX[dow(FA.dia)]} ${dB(FA.dia)}`:mesNome(FA.mes),diaTxt=FA.dia?faDiaOps().find(o=>o[0]===FA.dia)[1]:'Todos';
  return `<section class="panel"><div class="filtros">${navMes(FA.mes)}${filtroHtml('dia','Dia',diaTxt)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(FA.fazendas,ops(locaisEm(FA.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(FA.setores,ops(setoresEm(FA.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(FA.funcs,faFOps(),'Funcionário'))}${filtroHtml('sits','Situação',txtMulti(FA.sits,SITF,'Situação'))}${filtroHtml('confs','Conferido',txtMulti(FA.confs,CONFS,'Conferido'))}</div>${botoesExp()}
    ${pendBr?`<div class="alertaBr">⚠ ${pendBr} dia(s) útil(eis) em branco (sem entrada ou sem saída) ainda sem conferir.</div>`:''}
    ${S.length?`<div><div class="relCab">${locTit(FA.fazendas)}<small>Faltas e dias em branco · ${per} · ${R.length} ocorrência(s) · ${R.length-pend} conferida(s)${!FA.dia&&FA.mes===mesDe(hoje())?' · até ontem':''}</small></div>
    <div class="tablebox"><table class="tFa tRes"><thead><tr>${th('Nome','nome',FA.ord)}${vis.map(([k,t])=>th(`<i class="pt sit-${k}"></i>${SITFC[k]}`,k,FA.ord,'c')).join('')}${vis.length>1?th('Total','tot',FA.ord,'c'):''}</tr></thead><tbody>
      ${S.map(t=>`<tr data-a="faDias" data-f="${t.f.id}" style="cursor:pointer"><td><b>${esc(curto[t.f.id])}</b><small>${esc(st(t.f))}</small></td>${vis.map(([k])=>`<td class="c">${t[k]?`<span class="nPill sit-${k}">${t[k]}</span>`:'<span class="nZero">–</span>'}</td>`).join('')}${vis.length>1?`<td class="c cTot"><b>${t.tot}</b></td>`:''}</tr>`).join('')}
      <tr class="tot"><td>TOTAL</td>${vis.map(([k])=>`<td class="c">${T[k]}</td>`).join('')}${vis.length>1?`<td class="c">${T.tot}</td>`:''}</tr></tbody></table></div></div>
    <div><div class="relCab">Dia a dia<small>${R.length} ocorrência(s) · toque no quadradinho para dar OK</small></div><div class="tablebox"><table class="tFa tBr"><thead><tr><th class="c">OK</th><th class="c">Dia</th><th>Nome</th><th class="c">Situação</th></tr></thead><tbody>
      ${R.map(x=>`<tr class="${x.c?'brOk':''}"><td class="c"><button class="ckBr ${x.c?'on':''}" data-a="faOk" data-f="${x.f.id}" data-d="${x.dia}" aria-label="Conferido">${x.c?'✓':''}</button></td><td class="c" data-a="faFunc" data-f="${x.f.id}"><b>${x.dia.slice(8)}/${x.dia.slice(5,7)}</b><small>${SEM[dow(x.dia)]}</small></td><td data-a="faFunc" data-f="${x.f.id}"><b>${esc(curto[x.f.id])}</b>${faltaObs(x)?`<small class="${x.k==='branco'?'neg':''}">${esc(faltaObs(x))}</small>`:''}${x.c?`<small style="color:#2e7d32">✓ ${esc(confTxt(x.c))}</small>`:''}</td><td class="c" data-a="faFunc" data-f="${x.f.id}"><span class="sitTag sit-${x.k}" style="padding:3px 6px">${SITFN[x.k].toUpperCase()}</span></td></tr>`).join('')}
    </tbody></table></div></div>
    <p class="note">Em branco = dia útil (segunda a sábado, fora domingo e feriado) sem entrada ou sem saída; almoço em branco não conta. O quadradinho marca como conferido (fica verde); toque de novo para desfazer. Toque num funcionário do resumo para ver os dias e o motivo; no dia a dia, o nome abre os pontos do mês.</p>`:'<div class="vazioMsg">Nada neste filtro.</div>'}</section>`;
};
function acaoFa(a,b){
  if(a==='mPasso'){FA.mes=somaMes(FA.mes,Number(b.dataset.n));FA.dia='';render();return}
  if((a==='fAbrir'||a==='fSeta')&&b.dataset.f==='dia'){setaDiaT(FA,faDiaOps(),a,b);return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'funcs'}[id]||id;
    const O=k==='fazendas'?ops(locaisEm(FA.setores)):k==='setores'?ops(setoresEm(FA.fazendas)):k==='funcs'?faFOps():k==='confs'?CONFS:SITF;
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:FA[k],multi:true,muda:s=>{FA[k]=s;renderManter()}});else{setaMulti(FA[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(FA.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarFa(b.dataset.v);return}
  if(a==='faOk'){const d=b.dataset.d,f=b.dataset.f,id='conf-'+d+'|'+f;if(confDia(d,f))excluirReg('cad',id);else salvarReg('cad',{id,tipo:'conf',data:d,func:f});const y=window.scrollY;render();window.scrollTo(0,y);return}
  if(a==='faDias'){verFaltasDe(b.dataset.f);return}
  if(a==='faFunc'){foUm(b.dataset.f);FO.mes=FA.mes;FO.fazendas=null;FO.setores=null;irVoltando('gfolha')}
}
/* dias de um funcionário (faltas, atestados, férias, folgas e em branco), com o motivo (observação) e o OK de conferido */
function verFaltasDe(fid){const f=db.funcs[fid];
  const html=()=>{const R=linhasFa().filter(x=>x.f.id===fid);
    return `<h3>${esc(f.nome)}</h3><p class="note">${esc(fzC(f))} · ${esc(st(f))} · ${FA.dia?dB(FA.dia):mesNome(FA.mes)} · ${R.length} dia(s)</p>
    ${R.length?`<div class="tablebox"><table class="tFa tBr"><thead><tr><th class="c">OK</th><th class="c">Dia</th><th class="c">Situação</th><th>Motivo / obs.</th></tr></thead><tbody>
    ${R.map(x=>`<tr class="${x.c?'brOk':''}"><td class="c"><button class="ckBr ${x.c?'on':''}" data-v="ok" data-d="${x.dia}">${x.c?'✓':''}</button></td><td class="c"><b>${x.dia.slice(8)}/${x.dia.slice(5,7)}</b><small>${SEMX[dow(x.dia)]}</small></td><td class="c"><span class="sitTag sit-${x.k}" style="padding:3px 6px">${SITFN[x.k].toUpperCase()}</span></td><td>${faltaObs(x)?esc(faltaObs(x)):'<span style="color:#9aa4ab">sem observação</span>'}${x.c?`<small style="color:#2e7d32">✓ ${esc(confTxt(x.c))}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="vazioMsg">Nenhum dia neste filtro.</div>'}
    <div class="jBtns"><button data-v="folha">🗓 Ver pontos do mês</button></div>`};
  janela(html(),(j,fechar)=>{const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar;j.scrollTop=sc};
    j.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;
      if(b.dataset.v==='ok'){const d=b.dataset.d,id='conf-'+d+'|'+fid;if(confDia(d,fid))excluirReg('cad',id);else salvarReg('cad',{id,tipo:'conf',data:d,func:fid});redes();render();return}
      if(b.dataset.v==='folha'){fechar();foUm(fid);FO.mes=FA.mes;FO.fazendas=null;FO.setores=null;irVoltando('gfolha',()=>verFaltasDe(fid))}})})}
function exportarFa(tipo){const R=linhasFa(),S=resumoFa(R);if(!R.length){toast('Nada neste filtro');return}const per=FA.dia?dB(FA.dia):mesTxt(FA.mes);const nome=`Faltas e em branco ${per.replace(/\//g,'-')}`;
  const vis=SITF.filter(([k])=>FA.sits.has(k)),T={tot:0};vis.forEach(([k])=>T[k]=0);S.forEach(t=>{vis.forEach(([k])=>T[k]+=t[k]);T.tot+=t.tot});
  if(tipo==='xls')return gExcel(nome,[['Resumo',['Nome','Local','Setor',...vis.map(x=>x[1]),'Total'],[...S.map(t=>[{v:t.f.nome},{v:fzC(t.f)},{v:st(t.f)},...vis.map(([k])=>({v:t[k],s:4})),{v:t.tot,s:4}]),[{v:'TOTAL',s:9},{v:'',s:9},{v:'',s:9},...vis.map(([k])=>({v:T[k],s:7})),{v:T.tot,s:7}]],[30,18,18,...vis.map(()=>11),10]],
    ['Dia a dia',['Dia','Funcionário','Local','Setor','Situação','Obs.','Conferido','Conferido por'],R.map(x=>[{v:dB(x.dia)+' '+SEM[dow(x.dia)],s:5},{v:x.f.nome},{v:fzC(x.f)},{v:st(x.f)},{v:SITFN[x.k],s:5},{v:faltaObs(x)},{v:x.c?'Sim':'Não',s:5},{v:x.c?confTxt(x.c):''}]),[16,30,18,18,12,24,11,28]]]);
  const res={cab:'Resumo por funcionário',cols:[['Nome',300,'l'],['Setor',190,'l'],...vis.map(x=>[x[1],120,'c']),['Total',100,'c']],linhas:S.map(t=>[t.f.nome,st(t.f),...vis.map(([k])=>t[k]?String(t[k]):''),String(t.tot)]),
    cores:S.map(t=>[null,null,...vis.map(([k])=>t[k]&&(k==='falta'||k==='branco')?'#c62828':null),null]),total:['TOTAL','',...vis.map(([k])=>String(T[k])),String(T.tot)]};
  const det={cab:'Dia a dia',cols:[['Dia',150,'c'],['Funcionário',280,'l'],['Situação',160,'c'],['Obs.',240,'l'],['Conferido',260,'l']],linhas:R.map(x=>[`${dB(x.dia).slice(0,5)} ${SEM[dow(x.dia)]}`,x.f.nome,SITFN[x.k],faltaObs(x),x.c?'✓ '+confTxt(x.c):'']),cores:R.map(x=>[null,null,x.k==='falta'||x.k==='branco'?'#c62828':null,null,'#2e7d32'])};
  enviarImg(`${locTxt(FA.fazendas)}\nFaltas e dias em branco · ${FA.dia?dB(FA.dia):mesPer(FA.mes)}`,tipo==='img'&&!FA.dia?[res]:[res,det],nome,tipo==='pdf')}

/* =====================================================================
   VALES (adiantamentos) e ACERTO MENSAL
   ===================================================================== */
const FORMAS=[['pix','Pix'],['dinheiro','Dinheiro']],FORMAN=Object.fromEntries(FORMAS);
const VA={mes:mesDe(hoje()),ord:{k:'data',d:-1}};
const vaFOps=()=>funcs().filter(f=>VA.fazendas.has(fz(f))&&VA.setores.has(st(f))).map(f=>[f.id,nomeFz(f)]);
ENTRAR.gvales=()=>{filtroSet(VA,'fazendas',fazendas());filtroSet(VA,'setores',setores());filtroSet(VA,'funcs',funcs().map(f=>f.id));filtroSet(VA,'formas',FORMAS.map(x=>x[0]))};
/* v218: em qual acerto (folha mensal) cada vale é descontado. v.parc=[{mes,valor}]; sem parc (vales antigos) = no mês da data do vale */
const parcVale=v=>Array.isArray(v.parc)&&v.parc.length?v.parc:[{mes:mesDe(v.data),valor:v.valor||0}];
const valesDe=(fid,mes)=>{const R=[];vivos('vales').forEach(v=>{if(v.func!==fid)return;const P=parcVale(v);P.forEach((p,i)=>{if(p.mes===mes)R.push(Object.assign({},v,{valor:p.valor,parcTxt:P.length>1?`parcela ${i+1}/${P.length}`:(p.mes!==mesDe(v.data)?'descontado em '+mesNome(p.mes):'')}))})});return R};
/* acerto pendente: o mês anterior ao vale se ainda não foi pago; senão o mês do vale (ou o próximo ainda não pago) */
function mesPendente(fid,data){const m=mesDe(data),ini=mesDe(inicioFunc(fid)||data);for(let k=-1;k<=12;k++){const x=somaMes(m,k);if(x<ini)continue;if(!pagoDe(acRec(x,fid)))return x}return m}
function dividirVale(valor,mes0,n){const c=Math.round(valor*100),b=Math.floor(c/n),P=[];for(let i=0;i<n;i++)P.push({mes:somaMes(mes0,i),valor:(b+(i<c-b*n?1:0))/100});return P}
function linhasVa(){ENTRAR.gvales();
  const L=vivos('vales').filter(v=>{const f=db.funcs[v.func];return f&&mesDe(v.data)===VA.mes&&liberada(fz(f))&&VA.fazendas.has(fz(f))&&VA.setores.has(st(f))&&VA.funcs.has(f.id)&&VA.formas.has(v.forma||'pix')});
  const o=VA.ord,k=v=>o.k==='nome'?db.funcs[v.func].nome+v.data:o.k==='valor'?v.valor:o.k==='forma'?(v.forma||'')+v.data:v.data+(v.alt||'');
  return L.sort((a,b)=>{const p=k(a),q=k(b);return (typeof p==='number'?p-q:String(p).localeCompare(String(q),'pt-BR'))*o.d})}
RENDER.gvales=()=>{
  ENTRAR.gvales();const L=linhasVa(),tot=L.reduce((s,v)=>s+(v.valor||0),0),curto=nomesCurtos([...new Set(L.map(v=>db.funcs[v.func]))]);
  const porF=FORMAS.map(([k,t])=>[t,L.filter(v=>(v.forma||'pix')===k).reduce((s,v)=>s+(v.valor||0),0)]);
  return `<section class="panel"><div class="filtros">${navMes(VA.mes)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(VA.fazendas,ops(locaisEm(VA.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(VA.setores,ops(setoresEm(VA.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(VA.funcs,vaFOps(),'Funcionário'))}${filtroHtml('formas','Pagamento',txtMulti(VA.formas,FORMAS,'Pagamento'))}</div>${botoesExp()}
    <button class="verde" data-a="novoVale">＋ Novo vale</button>
    ${L.length?`<div><div class="relCab">${locTit(VA.fazendas)}<small>Vales · ${mesNome(VA.mes)} · ${L.length} vale(s) · ${porF.map(([t,v])=>`${t} ${rs(v)}`).join(' · ')}</small></div><div class="tablebox"><table class="tFa tVale"><thead><tr>${th('Data','data',VA.ord,'c')}${th('Nome','nome',VA.ord)}${th('Valor R$','valor',VA.ord,'c')}${th('Pagto.','forma',VA.ord,'c')}</tr></thead><tbody>
      ${L.map(v=>`<tr data-a="edVale" data-id="${v.id}" style="cursor:pointer"><td class="c" style="white-space:nowrap"><b>${dB(v.data).slice(0,5)}</b> <span class="semC">${SEM[dow(v.data)]}</span></td><td><b>${esc(curto[v.func])}</b>${v.obs?`<small>📝 ${esc(v.obs)}</small>`:''}${(()=>{const P=parcVale(v);return P.length>1?`<small>÷ ${P.length}x: ${P.map(p=>mesTxt(p.mes)).join(', ')}</small>`:P[0].mes!==mesDe(v.data)?`<small>↪ Desconta em ${mesNome(P[0].mes)}</small>`:''})()}</td><td class="c"><b>${brl(v.valor)}</b></td><td class="c"><span class="tagPg pg-${v.forma||'pix'}">${FORMAN[v.forma||'pix']}</span></td></tr>`).join('')}
      <tr class="tot"><td>TOTAL</td><td></td><td class="c">${brl(tot)}</td><td></td></tr></tbody></table></div></div>
      <p class="note">Toque num vale para editar ou excluir (pede a senha de edição). Cada vale é descontado na Folha mensal do acerto pendente (ou no mês/parcelas escolhidos no vale).</p>`:'<div class="vazioMsg">Nenhum vale neste filtro.</div>'}</section>`;
};
function formVale(id){
  const u=ler('rp_ultVale',{}),v=Object.assign({id:uid(),data:hoje(),func:'',valor:0,forma:u.forma||'pix',obs:''},id?db.vales[id]:{});
  const ORDF=['JK','PARAISO','JUREMA'],kF=n=>(ORDF.indexOf(fzC({fazenda:n}).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))+1)||99,FZS=fazendas().filter(n=>n!=='Sem fazenda').sort((x,y)=>kF(x)-kF(y)||ordPt(x,y));let faz=id&&db.funcs[v.func]?fz(db.funcs[v.func]):(FZS.includes(u.faz)?u.faz:(FZS.length===1?FZS[0]:''));
  const html=()=>{const f=db.funcs[v.func];return `<h3>${id?'Editar vale':'Novo vale'}</h3><div class="jCompacta">
    <div class="g2"><div><span class="rot">Data</span><label class="campo dataBox" style="justify-content:center"><span>${SEM[dow(v.data)]} ${dB(v.data)}</span><input type="date" data-j="data" value="${v.data}" max="${hoje()}"></label></div>
    <div><span class="rot">Valor</span><button class="campo" data-tec="1" data-j="valor" style="justify-content:center">${v.valor?`<b>${rs(v.valor)}</b>`:'<span class="vazio">R$ 0,00</span>'}</button></div></div>
    ${FZS.length>1?`<div><span class="rot">Local</span><div class="chips chFaz">${FZS.map(n=>`<button data-j="faz" data-v="${esc(n)}" class="${faz===n?'sel':''}">${esc(fzC({fazenda:n}).toUpperCase().replace(/\s+ENGENHARIA$/,''))}</button>`).join('')}</div></div>`:''}
    <div><span class="rot">Funcionário</span><div class="fCaixa" data-f="jFunc"><button class="campo" data-j="func">${f?esc(f.nome):'<span class="vazio">Escolha</span>'}<span>▾</span></button></div></div>
    <div><span class="rot">Pagamento</span><div class="chips">${FORMAS.map(([k,t])=>`<button data-j="forma" data-v="${k}" class="${v.forma===k?'sel':''}">${k==='pix'?'⚡ ':'💵 '}${t}</button>`).join('')}</div></div>
    <div><span class="rot">Observação</span><button class="campo" data-tec="1" data-j="obs">${v.obs?esc(v.obs):'<span class="vazio">Toque para digitar</span>'}</button></div>
    ${descHtml()}
    <div class="jBtns"><button data-j="c">Cancelar</button><button class="primary" data-j="s">Salvar</button>${id?'<button class="vermelho" data-j="x">Excluir</button>':''}</div></div>`};
  /* v218: descontar no acerto pendente (padrão), em outro mês à frente ou dividido em parcelas */
  let dm=v.parc&&v.parc.length>1?'div':(v.parc&&v.parc.length===1&&v.func&&v.parc[0].mes!==mesPendente(v.func,v.data)?'outro':'pend'),mes0=v.parc&&v.parc.length?v.parc[0].mes:'',nP=v.parc&&v.parc.length>1?v.parc.length:2;
  const pend=()=>v.func?mesPendente(v.func,v.data):mesDe(v.data);
  const parcAtual=()=>dm==='pend'?[{mes:pend(),valor:v.valor||0}]:dm==='outro'?[{mes:mes0||pend(),valor:v.valor||0}]:dividirVale(v.valor||0,mes0||pend(),nP);
  const descHtml=()=>{const P=parcAtual();return `<div class="quadro"><span class="rot">Descontar no acerto</span><div class="chips"><button data-j="dm" data-v="pend" class="${dm==='pend'?'sel':''}">Acerto pendente</button><button data-j="dm" data-v="outro" class="${dm==='outro'?'sel':''}">Outro mês</button><button data-j="dm" data-v="div" class="${dm==='div'?'sel':''}">Dividir em parcelas</button></div>
    ${dm!=='pend'?`<div class="fLin"><span class="fLbl">${dm==='div'?'1º mês':'Mês'}</span><button class="gSeta" data-j="m0" data-n="-1">◀</button><div class="fCaixa"><div class="campo" style="justify-content:center"><span>${mesNome(mes0||pend())}</span></div></div><button class="gSeta" data-j="m0" data-n="1">▶</button></div>`:''}
    ${dm==='div'?`<div class="fLin"><span class="fLbl">Parcelas</span><button class="gSeta" data-j="np" data-n="-1">◀</button><div class="fCaixa"><div class="campo" style="justify-content:center"><span>${nP}x</span></div></div><button class="gSeta" data-j="np" data-n="1">▶</button></div>`:''}
    <p class="note" style="margin:6px 0 0">${P.map((p,i)=>`${P.length>1?(i+1)+'ª: ':''}<b>${mesNome(p.mes)}</b>${v.valor?' · '+rs(p.valor):''}`).join('<br>')}${dm==='pend'&&!v.func?'<br>Escolha o funcionário para ver o acerto pendente.':''}</p></div>`};
  janela(html(),(j,fechar)=>{
    const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar};
    j.addEventListener('change',e=>{const i=e.target.closest('[data-j=data]');if(i&&i.value){v.data=i.value>hoje()?hoje():i.value;redes()}});
    j.addEventListener('click',e=>{const b=e.target.closest('[data-j]');if(!b||e.target.closest('.lista'))return;const k=b.dataset.j;
      if(k==='valor'){abrirTec({tipo:'num',moeda:true,tit:'Valor do vale (R$)',valor:v.valor||0,alvo:b,ok:x=>{v.valor=x;redes()}});return}
      if(k==='faz'){faz=faz===b.dataset.v?'':b.dataset.v;if(faz&&v.func&&db.funcs[v.func]&&fz(db.funcs[v.func])!==faz)v.func='';redes();return}
      if(k==='func'){const L=ativos().filter(f=>!faz||fz(f)===faz);if(!L.length){toast('Nenhum funcionário neste local');return}abrirLista({alvo:b.closest('.fCaixa'),ops:L.map(f=>[f.id,nomeFz(f)]),sel:v.func,muda:x=>{v.func=x;redes()}});return}
      if(k==='forma'){v.forma=b.dataset.v;redes();return}
      if(k==='dm'){dm=b.dataset.v;if(dm!=='pend'&&!mes0)mes0=pend();redes();return}
      if(k==='m0'){mes0=somaMes(mes0||pend(),Number(b.dataset.n));redes();return}
      if(k==='np'){nP=Math.max(2,Math.min(12,nP+Number(b.dataset.n)));redes();return}
      if(k==='obs'){abrirTec({tipo:'abc',tit:'Observação',valor:v.obs||'',alvo:b,ao:x=>{v.obs=x},ok:x=>{v.obs=x;redes()}});return}
      if(k==='c'){fechar();return}
      if(k==='s'){if(!v.func){toast('Escolha o funcionário');return}if(!(v.valor>0)){toast('Informe o valor');return}
        v.parc=parcAtual();salvarReg('vales',v);gravar('rp_ultVale',{data:v.data,forma:v.forma,faz});if(VA.funcs)VA.funcs.add(v.func);VA.mes=mesDe(v.data);fechar();render();return}
      if(k==='x'){confirmarExcluir(`Excluir o vale de ${esc(db.funcs[v.func]?db.funcs[v.func].nome:'')} (${rs(v.valor)} em ${dB(v.data)})?`,()=>{excluirReg('vales',v.id);fechar();render()})}
    });
  });
}
async function acaoVa(a,b){
  if(a==='mPasso'){VA.mes=somaMes(VA.mes,Number(b.dataset.n));render();return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'funcs'}[id]||id;
    const O=k==='fazendas'?ops(locaisEm(VA.setores)):k==='setores'?ops(setoresEm(VA.fazendas)):k==='funcs'?vaFOps():FORMAS;
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:VA[k],multi:true,muda:s=>{VA[k]=s;renderManter()}});else{setaMulti(VA[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(VA.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarVa(b.dataset.v);return}
  if(a==='novoVale'){formVale(null);return}
  if(a==='edVale'){if(!await liberarEdicao())return;formVale(b.dataset.id)}
}
function exportarVa(tipo){const L=linhasVa();if(!L.length){toast('Nada neste filtro');return}const nome=`Vales ${mesTxt(VA.mes).replace('/','-')}`,tot=L.reduce((s,v)=>s+(v.valor||0),0);
  if(tipo==='xls')return gExcel(nome,[['Vales',['Data','Funcionário','Local','Setor','Valor','Pagamento','Observação','Lançado por'],[...L.map(v=>{const f=db.funcs[v.func];return [{v:dB(v.data),s:5},{v:f.nome},{v:fzC(f)},{v:st(f)},{v:v.valor,s:20},{v:FORMAN[v.forma||'pix'],s:5},{v:v.obs||''},{v:v.por||''}]}),[{v:'TOTAL',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:tot,s:20},{v:'',s:9},{v:'',s:9},{v:'',s:9}]],[12,30,18,18,14,12,30,18]]]);
  enviarImg(`${locTxt(VA.fazendas)}\nVales · ${mesPer(VA.mes)}`,[{cab:`${L.length} vale(s)`,cols:[['Data',150,'c'],['Funcionário',300,'l'],['Valor',170,'c'],['Pagamento',150,'c'],['Observação',300,'l']],linhas:L.map(v=>[dB(v.data),db.funcs[v.func].nome,rs(v.valor),FORMAN[v.forma||'pix'],v.obs||'']),total:['TOTAL','',rs(tot),'','']}],nome,tipo==='pdf')}

/* ---------- Folha mensal ----------
   valor da hora = salário líquido ÷ 220 h (jornada legal de 44 h por semana)
   salário do mês = salário ÷ 30 × dias pagos (30 − faltas − dias antes do início do controle)
   horas extras pagas sem acréscimo (valor da hora × horas) · menos os vales do mês */
const HORAS_MES=220;
/* v291: escala 5x2 de 42 h/semana — a partir de dezembro/2026 a hora vale salário ÷ 210 h (antes 220 h, 44 h/semana) */
const horasMes=mes=>(mes||'')>='2026-12'?210:220;
const AC={mes:mesDe(hoje()),ord:{k:'nome',d:1},modo:'lista'};
const acFOps=()=>funcs().filter(f=>AC.fazendas.has(fz(f))&&AC.setores.has(st(f))).map(f=>[f.id,nomeFz(f)]);
ENTRAR.gacerto=()=>{filtroSet(AC,'sits',AC_SITS.map(o=>o[0]));filtroSet(AC,'fazendas',fazendas());filtroSet(AC,'setores',setores());filtroSet(AC,'funcs',funcs().map(f=>f.id))};
const acRec=(mes,fid)=>{const r=db.cad['acerto-'+mes+'|'+fid];return r&&!r.del?r:null};
/* saldo do banco de horas que vem dos meses anteriores (meses em que as horas foram guardadas no banco, total ou o resto do pagamento parcial) */
/* v293: saldo inicial do banco de horas (trazido do sistema antigo): f.bancoIni (minutos) no começo do mês f.bancoIniMes */
function bancoAnt(f,mes){const bi=f.bancoIniMes;let m=mesDe(inicioFunc(f.id)),B=0,n=0;if(bi&&mes>=bi){m=bi;B=f.bancoIni||0}while(m<mes&&n<36){const x=acertoBase(f,m);const s=(x?x.heMes:0)+B,r=acRec(m,f.id);B=x?horasDest(s,r||{},x.vh,f.bancoIniMes?'banco':'').bancoNovo:0;m=somaMes(m,1);n++}return B}
/* desconto do descanso semanal (DSR) e do feriado da semana da falta: opção em Configurações › Horários (padrão desmarcado).
   Acerto já fechado (pago) mantém a regra com que foi fechado; mês em aberto segue a configuração atual. */
const regraDSR=(rec,f)=>rec&&pagoDe(rec)?(rec.descDSR!=null?rec.descDSR:true):f?descFolgaDe(f):cfg().descDSR===true;
/* diarista: recebe o valor da diária por dia trabalhado (no lugar do salário mensal) */
const diarista=f=>!!f&&f.tipoPag==='diaria';
function acertoDiarista(f,mes){const DM=diasDoMes(mes),ult=DM.slice(-1)[0];if((f.criado||'')>ult)return null;const vd=f.diaria||0,mp=marcaPonto(f);let n=0,fal=0;
  DM.forEach(d=>{if(!mp){const s=sitFixo(f,d);if(s==='falta')fal++;else n+=valDia(s);return}const p=ponto(d,f.id);if(!p)return;if(p.sit==='falta'){fal++;return}if(p.ent&&p.sai)n++});
  const t0=mp?resumoMes(f.id,mes):null,t=t0?Object.assign({},t0,{faltas:fal,menos:0}):{faltas:fal,dsr:0,ferPerd:0,heU:0,heE:0,menos:0,dias:n,ini:mes+'-01'};
  return {f,mes,t,sal:vd,vh:vd/8,antes:0,desc:0,dias:n,usaDSR:false,dsr:0,ferPerd:0,salMes:vd*n,heMes:mp?t.heU+t.heE:0,fechado:!mp,diarista:true}}
function acertoBase(f,mes){if(diarista(f))return acertoDiarista(f,mes);if(!marcaPonto(f)){const DM=diasDoMes(mes),ult=DM.slice(-1)[0];if((f.criado||'')>ult)return null;const sal=f.sal||0,DV=DM.filter(d=>!e52(d)),W=semanas52(f,mes);let fal=DV.reduce((a,d)=>a+descDia(sitFixo(f,d),d),0)+W.faltas;const dsrF=W.dsr;
    const t={faltas:fal,dsr:dsrF,ferPerd:0,heU:0,heE:0,menos:0,dias:0,ini:mes+'-01'},depF=f.saida&&f.saida<ult?Math.max(0,30-Math.min(30,+f.saida.slice(8))):0,base=Math.max(0,30-fal-dsrF-depF);
    /* dia a mais (domingo, feriado, sábado completo): paga salário ÷ 30 por dia (meio dia = ½); na escala 5x2 (a partir de 21/12) conta por semana */
    const extra=DV.reduce((a,d)=>a+Math.max(0,valDia(sitFixo(f,d))-prevDia(d)),0)+W.extra,dias=base+extra;
    return {f,mes,t,sal,vh:sal/horasMes(mes),antes:0,desc:fal+dsrF,extraD:extra,dias,usaDSR:dsrF>0,dsr:dsrF,ferPerd:0,salMes:sal/30*dias,heMes:0,fechado:true}}
  const t=resumoMes(f.id,mes),sal=f.sal||0,vh=sal/horasMes(mes),ini=t.ini,d1=mes+'-01',ult=diasDoMes(mes).slice(-1)[0];
  if(ini>ult)return null;
  const rec=acRec(mes,f.id),pg0=rec&&pagoDe(rec),velha=cfg().descDSR===true,usa=pg0?regraDSR(rec):velha||(descFolgaDe(f)?t.dsrB:t.dsrBf)>0,dsrN=pg0?(usa?t.dsr:0):(velha?t.dsrA:0)+(descFolgaDe(f)?t.dsrB:(t.dsrBf||0)),fpN=(pg0?usa:velha)?(t.ferPerd||0):0,dsrD=dsrN+fpN,desc=t.faltas+dsrD,antes=ini>d1?Math.min(30,Math.round((dt(ini)-dt(d1))/864e5)):0,depois=f.saida&&f.saida<ult?Math.max(0,30-Math.min(30,+f.saida.slice(8))):0,dias=Math.max(0,30-antes-depois-desc);
  return {f,mes,t,sal,vh,antes,desc,dias,usaDSR:usa,dsr:dsrN,ferPerd:fpN,salMes:sal/30*dias,heMes:t.heU+t.heE-t.menos}}
/* destino das horas: pagar total, pagar parcial (o resto fica no banco) ou guardar tudo no banco */
function horasDest(he,R,vh,pad){const d=['parcial','banco','pagar'].includes(R.horas)?R.horas:(pad||'pagar');
  if(!he)return {destino:d,valHE:0,bancoNovo:0};
  if(d==='banco')return {destino:d,valHE:0,bancoNovo:he};
  if(d==='parcial'){const sg=he<0?-1:1,v=Math.min(Math.abs(R.heValor||0),Math.abs(he)/60*vh),hp=vh?v/vh*60:0;return {destino:d,valHE:sg*v,bancoNovo:Math.round(he-sg*hp)}}
  return {destino:d,valHE:he/60*vh,bancoNovo:0}}
/* pago: situação "Pago" marcada (valor pago em branco = total líquido) ou valor pago digitado (registros antigos) */
const pagoDe=r=>!!r&&(r.pagoSt===true||(r.pagoSt==null&&r.valorPago!=null&&r.valorPago>0));
/* calcula o acerto conforme as escolhas (salário total/parcial, horas, pagamento) */
/* v165: vários adicionais e vários descontos (descrição + valor) */
const listaAd=R=>Array.isArray(R.adics)?R.adics:(R.grat>0?[{d:R.gratObs||'',v:R.grat}]:[]);
const listaDe=R=>Array.isArray(R.descs)?R.descs:((R.outDesc>0||R.outDescObs)?[{d:R.outDescObs||'',v:R.outDesc||0}]:[]);
const somaL=L=>Math.round(L.reduce((s,o)=>s+(o.v>0?o.v:0),0)*100)/100;
const acLinhas=(L,p,cl,sn)=>L.map((o,i)=>`<div class="acLin acGrat"><button class="campo acOutT" data-tec="1" data-j="${p}D" data-i="${i}">${o.d?esc(o.d):'<span class="vazio">Descrição</span>'}</button><button class="campo" data-tec="1" data-j="${p}V" data-i="${i}">${o.v>0?`<b class="${cl}">${sn} ${rs(o.v)}</b>`:'<span class="vazio">Valor</span>'}</button>${L.length>1?`<button class="acX" data-j="${p}X" data-i="${i}" aria-label="Tirar">✕</button>`:''}</div>`).join('');
/* v183: INSS e IRRF do funcionário registrado (marcado "Desconta INSS"). Tabelas de 2026: INSS Portaria Interministerial MPS/MF nº 13/2026;
   IRRF Lei 15.191/2025 + redutor da Lei 15.270/2025 (até R$ 5.000 zera; de R$ 5.000,01 a R$ 7.350 reduz). Base = salário do mês. Folha paga guarda os valores do fechamento. */
const INSS_T=[[1621.00,.075],[2902.84,.09],[4354.27,.12],[8475.55,.14]];
const inssCalc=b=>{let r=0,a=0;for(const [l,p] of INSS_T){if(b<=a)break;r+=(Math.min(b,l)-a)*p;a=l}return Math.round(r*100+1e-6)/100};
const irrfCalc=(br,inss)=>{const base=br-Math.max(inss,607.20),T=[[2428.80,0,0],[2826.65,.075,182.16],[3751.05,.15,394.16],[4664.68,.225,675.49],[1e12,.275,908.73]],t=T.find(o=>base<=o[0]);let ir=Math.max(0,base*t[1]-t[2]);if(br<=5000)ir=0;else if(br<=7350)ir=Math.max(0,ir-(978.62-0.133145*br));return Math.round(ir*100)/100};
const descInss=f=>!!f&&f.descINSS===true;
function impostosDe(x,R){if(pagoDe(R)&&R.inssV!=null)return {inss:R.inssV||0,irrf:0,inssBase:R.inssBase||x.salMes};if(!descInss(x.f))return {inss:0,irrf:0,inssBase:0};const b=Math.round(x.salMes*100)/100,i=inssCalc(b);return {inss:i,irrf:0,inssBase:b}} /* v184: IRRF não é descontado na folha (pedido em 03/12/2026) */
const inssPct=x=>x.inssBase?(x.inss/x.inssBase*100).toFixed(2).replace('.',','):'0';
function aplicaRec(x,R){x.rec=R;x.salModo=R.salModo==='parcial'?'parcial':'total';x.salPag=x.salModo==='parcial'?Math.min(R.salValor||0,x.salMes):x.salMes;x.salResto=Math.round((x.salMes-x.salPag)*100)/100;
  Object.assign(x,horasDest(x.he,R,x.vh,x.f.bancoIniMes?'banco':''));x.grat=somaL(listaAd(R));x.outDesc=somaL(listaDe(R));Object.assign(x,impostosDe(x,R));x.receber=x.salPag+x.valHE+x.grat-x.vales-x.outDesc-x.inss-x.irrf+x.saldoAnt;x.pago=pagoDe(R);x.valorPagoEf=x.pago?(R.valorPago>0?R.valorPago:Math.round(x.receber*100)/100):0;
  x.difPag=x.pago&&R.difDest!=='nao'?Math.round((x.receber-x.valorPagoEf)*100)/100:0;x.passaProx=Math.round((x.pago?x.salResto+x.difPag:x.receber+x.salResto)*100)/100;/* folha não paga: o saldo todo passa para a folha do mês seguinte */return x}
/* o que passa do mês anterior: folha não paga (saldo todo), ou salário pago em parte + diferença do pagamento (pagou menos = crédito; pagou mais = adiantamento) */
function saldoAntDe(f,mes){const p=somaMes(mes,-1);if(p<mesDe(inicioFunc(f.id)))return 0;const x=acertoDe(f,p);return x?x.passaProx:0}
function acertoDe(f,mes){if(f&&f.iniFix&&mes<mesDe(f.iniFix))return null;if(f&&f.saida&&mes>mesDe(f.saida))return null;const x=acertoBase(f,mes);if(!x)return null;
  x.bancoAnt=bancoAnt(f,mes);x.he=x.heMes+x.bancoAnt;x.vales=valesDe(f.id,mes).reduce((s,v)=>s+(v.valor||0),0);x.saldoAnt=saldoAntDe(f,mes);
  return aplicaRec(x,acRec(mes,f.id)||{})}
const AC_SITS=[['apagar','À pagar'],['pago','Pago'],['pend','Pendente']];
function linhasAc(){ENTRAR.gacerto();const L=funcs().filter(f=>AC.fazendas.has(fz(f))&&AC.setores.has(st(f))&&AC.funcs.has(f.id)).map(f=>acertoDe(f,AC.mes)).filter(x=>x&&(x.f.ativo!==false||x.t.dias||x.vales||(x.f.saida&&mesDe(x.f.saida)===AC.mes))).map(x=>{x.totalB=Math.round((x.receber+x.vales)*100)/100;x.inssT=Math.round((x.inss+x.irrf)*100)/100;x.aPagar=x.pago?0:x.receber;x.pagoV=x.pago?x.valorPagoEf:0;x.pend=x.pago?Math.max(0,Math.round((x.receber-x.valorPagoEf)*100)/100):0;x.sitP=!x.pago?'apagar':x.pend>0?'pend':'pago';return x}).filter(x=>AC.sits.has(x.sitP)); // v166: colunas A pagar / Pago / Pendente e filtro de situação
  const o=AC.ord,v=x=>o.k==='nome'?x.f.nome:o.k==='setor'?st(x.f)+x.f.nome:x[o.k];
  return L.sort((a,b)=>{const p=v(a),q=v(b);return (typeof p==='number'?p-q:ordPt(String(p),String(q)))*o.d})}
RENDER.gacerto=()=>{
  ENTRAR.gacerto();const L=linhasAc(),T={salMes:0,valHE:0,vales:0,receber:0};L.forEach(x=>Object.keys(T).forEach(k=>T[k]+=x[k]));const semSal=L.filter(x=>!x.sal).length,br=L.reduce((s,x)=>s+x.t.semReg,0),curto=nomesCurtos(L.map(x=>x.f));
  return `<section class="panel"><div class="filtros" data-cols="2">${navMes(AC.mes)}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(AC.fazendas,ops(locaisEm(AC.setores)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(AC.setores,ops(setoresEm(AC.fazendas)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(AC.funcs,acFOps(),'Todos'))}${filtroHtml('sit','Situação',txtMulti(AC.sits,AC_SITS,'Situação'))}</div>
    <div class="chips modoAc"><button data-a="acModo" data-v="lista" class="${AC.modo!=='indiv'?'sel':''}">📋 Listagem total</button><button data-a="acModo" data-v="indiv" class="${AC.modo==='indiv'?'sel':''}">🧾 Folhas individuais</button></div>
    ${botoesExp()}
    ${semSal?`<div class="alertaBr">⚠ ${semSal} funcionário(s) sem salário cadastrado (Gestão › Funcionários).</div>`:''}
    ${br?`<div class="alertaBr">⚠ ${br} dia(s) útil(eis) em branco no mês: não são descontados. Confira em Conferência.</div>`:''}
    ${L.length&&AC.modo==='indiv'?(setTimeout(acPintaFolhas,0),`<div class="acIndiv">${L.map(x=>`<div class="acFolhaImg" data-a="acVer" data-f="${x.f.id}" data-ff="${x.f.id}"><span class="note">Gerando a folha de ${esc(x.f.nome)}…</span></div>`).join('')}</div>`):L.length?`<div><div class="relCab">${locTit(AC.fazendas)}<small>Folha mensal · ${mesPer(AC.mes)}${AC.mes===mesDe(hoje())?' · mês em andamento (horas até hoje)':''}</small></div><div class="tablebox"><table class="tFa tFolhaM"><thead><tr>${th('Nome','nome',AC.ord)}${th('Salário','salMes',AC.ord,'c')}${th('H. Extras','valHE',AC.ord,'c')}${th('Adic.','grat',AC.ord,'c')}${th('Desc.','outDesc',AC.ord,'c')}${th('INSS','inssT',AC.ord,'c')}${th('Total','totalB',AC.ord,'c')}${th('Vales','vales',AC.ord,'c')}${th('À pagar','aPagar',AC.ord,'c')}${th('Pago','pagoV',AC.ord,'c')}${th('Pendente','pend',AC.ord,'c')}</tr></thead><tbody>
      ${L.map(x=>`<tr data-a="acVer" data-f="${x.f.id}" style="cursor:pointer"><td title="${esc(x.f.nome)}"><b>${esc(String(curto[x.f.id]||'').slice(0,15))}</b><small>${esc(String(st(x.f)||'').slice(0,15))}</small></td><td class="c">${x.sal?brl(x.salMes):'<span class="neg">sem salário</span>'}<small>${nDia(x.dias)} dia(s)</small></td><td class="c ${x.valHE<0?'neg':'pos'}">${brl(x.valHE)}<small>${hmS(x.he)} h</small></td><td class="c pos">${x.grat?brl(x.grat):''}</td><td class="c neg">${x.outDesc?brl(x.outDesc):''}</td><td class="c neg">${x.inss?brl(x.inss)+`<small>${inssPct(x)}%</small>`:''}${x.irrf?`<small>IRRF ${brl(x.irrf)}</small>`:''}</td><td class="c"><b>${brl(x.totalB)}</b>${x.saldoAnt?`<small class="${x.saldoAnt<0?'neg':''}">${x.saldoAnt>0?'+':'−'} ant. ${brl(Math.abs(x.saldoAnt))}</small>`:''}${Math.abs(x.salPag-x.salMes)>0.005?`<small>salário pago ${brl(x.salPag)}</small>`:''}</td><td class="c ${x.vales?'neg':''}">${x.vales?brl(x.vales):''}</td><td class="c">${!x.pago?`<b class="${x.receber<0?'neg':''}">${brl(x.receber)}</b>`:''}${x.destino==='banco'&&x.he?`<small>🏦 ${hmS(x.he)} h</small>`:''}${x.rec.obs?'<small>📝</small>':''}</td><td class="c">${x.pago?`<b style="color:#2e7d32">${brl(x.pagoV)}</b>`:''}</td><td class="c">${x.pend?`<b class="neg">${brl(x.pend)}</b>`:''}</td></tr>`).join('')}
      <tr class="tot"><td>TOTAL</td><td class="c">${brl(T.salMes)}</td><td class="c">${brl(T.valHE)}</td><td class="c">${brl(L.reduce((s,x)=>s+x.grat,0))}</td><td class="c">${brl(L.reduce((s,x)=>s+x.outDesc,0))}</td><td class="c">${brl(L.reduce((s,x)=>s+x.inssT,0))}</td><td class="c">${brl(L.reduce((s,x)=>s+x.totalB,0))}</td><td class="c">${brl(T.vales)}</td><td class="c">${brl(L.reduce((s,x)=>s+x.aPagar,0))}</td><td class="c">${brl(L.reduce((s,x)=>s+x.pagoV,0))}</td><td class="c">${brl(L.reduce((s,x)=>s+x.pend,0))}</td></tr></tbody></table></div></div>
      `:'<div class="vazioMsg">Nenhum funcionário neste filtro.</div>'}</section>`;
};
/* v209: Folhas individuais na tela, iguais às impressas (a mesma imagem do PDF) */
function acPintaFolhas(){const M={};linhasAc().forEach(x=>M[x.f.id]=x);document.querySelectorAll('.acFolhaImg[data-ff]').forEach(el=>{const x=M[el.dataset.ff];el.removeAttribute('data-ff');if(!x)return;
  try{const P=paginarSecoes(secoesAcerto(x)),tit=titFolhaPag(x.f,AC.mes);el.innerHTML='';P.forEach((p,k)=>{const c=gImagem(P.length>1?`${tit} · pág. ${k+1}/${P.length}`:tit,p),im=document.createElement('img');im.src=c.toDataURL('image/png');im.alt='Folha de '+x.f.nome;el.appendChild(im)})}
  catch(e){console.error(e);el.innerHTML='<span class="neg">Não foi possível gerar a folha.</span>'}})}
/* dias do mês do salário fixo/diária: toque no dia troca Dia completo → Meio dia → Faltou → sem lançamento (ou automático) */
function gradeDias(f,mes,ed){const DM=diasDoMes(mes),c0=dow(DM[0]),cel=[];for(let i=0;i<c0;i++)cel.push('<span></span>');
  let tc=0,tm=0,tf=0;
  DM.forEach(d=>{const s=sitFixo(f,d),p=ponto(d,f.id),au=s&&!(p&&p.sit);if(s==='trab')tc++;if(s==='meio')tm++;if(s==='falta'||s==='folgaD')tf++;
    cel.push(`<button type="button" class="gd gd-${s||'nada'}${au?' gdAuto':''}${feriado(d)?' gdFer':''}" ${ed?`data-j="gDia" data-d="${d}"`:'disabled'}><b>${+d.slice(8)}</b><small>${s==='trab'?'✓':s==='meio'?'½':s==='falta'?'✕':s==='folga'?'F':s==='folgaD'?'F✕':'—'}</small></button>`)});
  return `<div class="quadro"><span class="rot">Dias do mês</span><div class="gdSem">${['D','S','T','Q','Q','S','S'].map(x=>`<span>${x}</span>`).join('')}</div><div class="gdGrade">${cel.join('')}</div>
    <p class="note" style="margin:4px 0 0">✓ Dia completo: ${tc} · ½ Meio dia: ${tm} · ✕ Faltou: ${tf}${DM.some(d=>e52(d))&&autoTrab(f)?' · F folga · F✕ folga descontada':''}${autoTrab(f)?' · dias em cor clara são automáticos':''}${ed?'. Toque no dia para alterar.':''}</p></div>`}
function trocaDiaFixo(f,d){const au=sitAuto(f,d),ord=e52(d)&&autoTrab(f)?['trab','meio','falta','folga']:au?['trab','meio','falta']:['trab','meio','falta',''],cur=sitFixo(f,d);let nv=ord[(ord.indexOf(cur==='folgaD'?'falta':cur)+1)%ord.length];if(nv===au)nv='';
  const p=Object.assign({id:d+'|'+f.id,data:d,func:f.id},ponto(d,f.id)||{});delete p.del;p.sit=nv;delete p.ent;delete p.sai;delete p.almI;delete p.almF;if(!p.sit&&!p.obs)p.del=true;salvarReg('pontos',p)}
function verAcerto(fid){const f=db.funcs[fid];if(!acertoDe(f,AC.mes))return;const r0=acRec(AC.mes,fid);
  const R=Object.assign({id:'acerto-'+AC.mes+'|'+fid,tipo:'acerto',mes:AC.mes,func:fid,horas:(db.funcs[fid]&&db.funcs[fid].bancoIniMes)?'banco':'pagar',salModo:'total',dataPag:hoje(),forma:'pix',valorPago:null,obs:''},r0||{});
  R.adics=listaAd(R).map(o=>({d:o.d||'',v:o.v||0}));R.descs=listaDe(R).map(o=>({d:o.d||'',v:o.v||0}));if(!R.adics.length)R.adics.push({d:'',v:0});if(!R.descs.length)R.descs.push({d:'',v:0});
  const calcR=()=>aplicaRec(acertoDe(f,AC.mes),R),ch=(j,val,t)=>`<button data-j="${j}" data-v="${val}" class="${(j==='horas'?(R.horas||((db.funcs[fid]&&db.funcs[fid].bancoIniMes)?'banco':'pagar')):(R.salModo||'total'))===val?'sel':''}">${t}</button>`;
  const html=()=>{const x=calcR();
    const V=valesDe(fid,AC.mes).sort((a,b)=>a.data.localeCompare(b.data)),li=(t,v,c)=>`<div class="acLin"><span>${t}</span><b class="${c||''}">${v}</b></div>`,pago=pagoDe(R),vPag=x.valorPagoEf,dif=pago?Math.round((x.receber-vPag)*100)/100:0,totMes=x.salPag-x.inss+x.valHE+x.grat+Math.max(0,x.saldoAnt),totDesc=x.vales+x.outDesc+x.irrf+Math.max(0,-x.saldoAnt);
    return `<div class="acJan"><h3>${esc(f.nome)}</h3><p class="note">${esc(fzC(f))} · ${esc(st(f))} · Folha de ${mesNome(AC.mes)}${x.fechado?' · <b>salário fixo/diária</b>':''}</p>
    ${x.saldoAnt?(()=>{const pm=somaMes(AC.mes,-1),pr=acRec(pm,fid),pp=pagoDe(pr);return `<div class="quadro acAnt">${li(pp?(x.saldoAnt>0?`Crédito da folha de ${mesNome(pm)} (pago a menos)`:`Adiantamento da folha de ${mesNome(pm)} (pago a mais)`):`Saldo pendente da folha de ${mesNome(pm)} (não paga)`,(x.saldoAnt>0?'+ ':'− ')+rs(Math.abs(x.saldoAnt)),x.saldoAnt>0?'pos':'neg')}<p class="note" style="margin:0">${x.saldoAnt>0?'Já está somado no total do mês abaixo.':'Já está nos descontos abaixo.'}</p></div>`})():''}
    <div class="quadro">${x.diarista?li('Valor da diária',x.sal?rs(x.sal):'<span class="neg">não cadastrado</span>')+li('Dias trabalhados',nDia(x.dias))+(x.fechado?'':li('Valor da hora extra (diária ÷ 8 h)',rs(x.vh))):li(x.inss?'Salário bruto':'Salário líquido',x.sal?rs(x.sal):'<span class="neg">não cadastrado</span>')+(x.inss?li(`Desconto INSS (${inssPct(x)}%)`,'− '+rs(x.inss),'neg'):'')}
    ${x.t.faltas?li(x.fechado&&!x.diarista?'Faltas (meio dia conta ½)':'Faltas',nDia(x.t.faltas),'neg'):''}${x.extraD?li(`Dias a mais (domingo, feriado, sábado completo): ${nDia(x.extraD)} × ${rs(x.sal/30)}`,'+ '+rs(x.sal/30*x.extraD),'pos'):''}${x.dsr?li('Descanso semanal perdido (semanas com falta)',String(x.dsr),'neg'):''}${x.ferPerd?li('Feriado perdido (na semana da falta)',String(x.ferPerd),'neg'):''}${x.antes?li('Dias antes do início do controle',String(x.antes)):''}${x.desc?li(`Desconto: ${nDia(x.desc)} dia(s) × ${rs(x.sal/30)}`,'− '+rs(x.sal/30*x.desc),'neg'):''}${x.diarista||(x.fechado&&!x.t.faltas)?'':li('Dias pagos (de 30)',nDia(x.dias))}${li(x.diarista?`Total das diárias (${nDia(x.dias)} × ${rs(x.sal)})`:'Salário do mês',rs(x.salMes-x.inss))}${x.diarista||x.fechado?'':li('Valor da hora (÷ '+horasMes(x.mes)+' h)',rs(x.vh))}
      <div class="chips chHoras">${ch('salModo','total','💵 Pagar total')}${ch('salModo','parcial','✂ Pagar parcial')}</div>
      ${x.salModo==='parcial'?`<div class="g2"><div><span class="rot">Valor do salário a pagar</span><button class="campo" data-tec="1" data-j="salValor" style="justify-content:center">${R.salValor?`<b>${rs(x.salPag)}</b>`:'<span class="vazio">Digitar</span>'}</button></div><div><span class="rot">Restante (crédito no mês seguinte)</span><div class="campo" style="justify-content:center"><b class="pos">${rs(x.salResto)}</b></div></div></div>`:''}</div>
    ${x.fechado?'':`<div class="quadro"><span class="rot">Horas</span>${li('Horas extras',hm(x.t.heU+x.t.heE)+' h')}${li('Horas a menos (inclui folga do banco)','− '+hm(x.t.menos)+' h',x.t.menos?'neg':'')}${li('Saldo do mês',hmS(x.heMes)+' h',x.heMes<0?'neg':'pos')}${x.bancoAnt?li('Banco de horas dos meses anteriores',hmS(x.bancoAnt)+' h',x.bancoAnt<0?'neg':'pos'):''}${li('Saldo total',hmS(x.he)+' h',x.he<0?'neg':'pos')}
      ${x.he?`<div class="chips chH3">${ch('horas','pagar',x.he<0?'💵 Descontar total':'💵 Pagar total')}${ch('horas','parcial',x.he<0?'✂ Descontar parcial':'✂ Pagar parcial')}${ch('horas','banco','🏦 Banco de horas')}</div>
      ${x.destino==='parcial'?`<div class="g2"><div><span class="rot">Valor ${x.he<0?'a descontar':'a pagar'}</span><button class="campo" data-tec="1" data-j="heValor" style="justify-content:center">${R.heValor?`<b>${rs(Math.abs(x.valHE))}</b>`:'<span class="vazio">Digitar</span>'}</button></div><div><span class="rot">Restante no banco</span><div class="campo" style="justify-content:center"><b class="${x.bancoNovo<0?'neg':'pos'}">${hmS(x.bancoNovo)} h</b></div></div></div>`:''}
      ${x.destino==='banco'?li('Fica no banco de horas para o próximo mês',hmS(x.bancoNovo)+' h',x.bancoNovo<0?'neg':'pos'):li(`Valor das horas ${x.he<0?'descontado':'a pagar'} (sem acréscimo)`,rs(x.valHE),x.valHE<0?'neg':'pos')}`:''}</div>`}
    <div class="quadro"><span class="rot">Total do mês</span>${li(x.inss?'Salário (já com desconto do INSS)':'Salário',rs(x.salPag-x.inss))}${x.valHE?li('Horas',(x.valHE<0?'− ':'+ ')+rs(Math.abs(x.valHE)),x.valHE<0?'neg':'pos'):''}<div class="acLst"><span class="acLstT">Adicionais</span>${acLinhas(R.adics,'ad','pos','+')}<button class="acMais" data-j="adMais">＋ Adicional</button></div>${x.saldoAnt>0?li('Saldo da folha anterior',`+ ${rs(x.saldoAnt)}`,'pos'):''}
      <div class="acLin acSub"><span>Total do mês</span><b>${rs(totMes)}</b></div></div>
    <div class="quadro"><span class="rot">Descontos</span>${x.irrf?li('IRRF','− '+rs(x.irrf),'neg'):''}${V.map(v=>li(`${dB(v.data).slice(0,5)} – Vale – ${FORMAN[v.forma||'pix']}${v.obs?' · '+esc(v.obs):''}${v.parcTxt?' · '+v.parcTxt:''}`,'− '+rs(v.valor),'neg')).join('')}${x.saldoAnt<0?li('Saldo da folha anterior (adiantamento)','− '+rs(-x.saldoAnt),'neg'):''}<div class="acLst"><span class="acLstT">Outros descontos</span>${acLinhas(R.descs,'de','neg','−')}<button class="acMais" data-j="deMais">＋ Desconto</button></div>
      <div class="acLin acSub"><span>Total de descontos</span><b class="${totDesc?'neg':''}">${totDesc?'− ':''}${rs(totDesc)}</b></div></div>
    <div class="acTot"><span>Total líquido</span><b>${rs(x.receber)}</b></div>
    <div class="quadro"><span class="rot">Pagamento</span><div class="chips chHoras chPag"><button data-j="pago" data-v="1" class="pgSim ${pago?'sel':''}">✓ Pagar</button><button data-j="pago" data-v="0" class="pgNao ${pago?'':'sel'}">⏳ Pendente</button></div>
      ${pago?`<div class="g2"><div><span class="rot">Valor pago</span><button class="campo" data-tec="1" data-j="valorPago" style="justify-content:center"><b>${rs(vPag)}</b></button></div>
      <div><span class="rot">Data do pagamento</span><label class="campo dataBox" style="justify-content:center"><span>${dB(R.dataPag)}</span><input type="date" data-j="dataPag" value="${R.dataPag}"></label></div></div>
      <div class="chips chHoras">${FORMAS.map(([k,t])=>`<button data-j="forma" data-v="${k}" class="${R.forma===k?'sel':''}">${k==='pix'?'⚡ ':'💵 '}${t}</button>`).join('')}</div>
      ${dif?li(dif>0?'Pago a menos':'Pago a mais',rs(Math.abs(dif)),dif>0?'neg':'pos')+`<div class="chips chHoras"><button data-j="difDest" data-v="nao" class="${R.difDest==='nao'?'sel':''}">${dif>0?'✂ Fica como desconto':'✕ Não descontar'}</button><button data-j="difDest" data-v="sim" class="${R.difDest==='sim'?'sel':''}">${dif>0?'⏭ Pendente para o próximo mês':'⏭ Descontar no próximo mês'}</button></div>`:li('Folha quitada','✓','pos')}`:''}
      <div><span class="rot">Observação</span><button class="campo" data-tec="1" data-j="obs">${R.obs?esc(R.obs):'<span class="vazio">Digitar</span>'}</button></div></div>
    ${x.fechado?gradeDias(f,AC.mes,perfil==='gest'&&!pagoDe(r0||{})):''}
    <div class="acBts4">${x.fechado?'':'<button data-j="folha">🗓 Pontos do mês</button>'}<button class="azul" data-j="foto">🖼 Foto da folha</button><button class="verm" data-j="c">Cancelar</button><button class="verd" data-j="s">Salvar acerto</button></div></div>`};
  const difR=()=>{const x=calcR();return x.pago?Math.round((x.receber-x.valorPagoEf)*100)/100:0};
  let redes=()=>{},salvar=()=>{};
  /* pagou valor diferente do "A receber": pergunta se a diferença passa para o mês seguinte */
  const perguntaDif=depois=>{const d=difR();if(!d){depois&&depois();return}
    janela(`<h3>${d>0?'Pagamento menor que o total líquido':'Pagamento maior que o total líquido'}</h3><p class="note">${d>0?`Foi pago ${rs(Math.abs(d))} a menos que o total líquido. A diferença fica como desconto ou fica pendente para o próximo mês (crédito do funcionário)?`:`Foi pago ${rs(Math.abs(d))} a mais que o total líquido. Deseja descontar ${rs(Math.abs(d))} no próximo mês, como adiantamento?`}</p><div class="jBtns"><button data-q="nao">${d>0?'Fica como desconto':'Não descontar'}</button><button data-q="sim" class="primary">${d>0?'Pendente p/ próximo mês':'Descontar no próximo mês'}</button></div>`,
      (q,fq)=>q.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(!b)return;R.difDest=b.dataset.q;fq();redes();depois&&depois()}))};
  janela(html(),(j,fechar)=>{salvar=()=>{delete R.pago;R.adics=R.adics.filter(o=>o.v>0||o.d);R.descs=R.descs.filter(o=>o.v>0||o.d);R.grat=somaL(R.adics);R.outDesc=somaL(R.descs);R.outDescObs=R.descs.map(o=>o.d).filter(Boolean).join(' · ');if(pagoDe(R)){if(R.descDSR==null)R.descDSR=cfg().descDSR===true||(R.mes>=MES_REGRA_NOVA&&descFolgaDe(db.funcs[R.func]))}else delete R.descDSR;delete R.inssV;delete R.irrfV;delete R.inssBase;if(pagoDe(R)){const xi=calcR();if(xi.inss||xi.irrf){R.inssV=xi.inss;R.irrfV=xi.irrf;R.inssBase=xi.inssBase}}salvarReg('cad',R);fechar();render()};redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar;j.scrollTop=sc};
    j.addEventListener('change',e=>{const i=e.target.closest('[data-j=dataPag]');if(i&&i.value){R.dataPag=i.value;redes()}});
    j.addEventListener('click',e=>{const b=e.target.closest('[data-j]');if(!b)return;const k=b.dataset.j;
      if(k==='horas'){R.horas=b.dataset.v;redes();return}
      if(k==='pago'){R.pagoSt=b.dataset.v==='1';if(!R.pagoSt){R.valorPago=null;delete R.difDest}redes();return}
      if(k==='forma'){R.forma=b.dataset.v;redes();return}
      if(k==='salModo'){R.salModo=b.dataset.v;redes();return}
      if(k==='salValor'){const x=calcR();abrirTec({tipo:'num',moeda:true,tit:'Salário a pagar (R$)',valor:R.salValor||0,alvo:b,ok:v=>{R.salValor=Math.min(v,Math.round(x.salMes*100)/100);redes()}});return}
      if(k==='heValor'){const x=calcR();abrirTec({tipo:'num',moeda:true,tit:x.he<0?'Valor a descontar das horas (R$)':'Valor das horas a pagar (R$)',valor:R.heValor||0,alvo:b,ok:v=>{R.heValor=v;redes()}});return}
      if(k==='difDest'){R.difDest=b.dataset.v;redes();return}
      if(k==='valorPago'){const x=calcR();abrirTec({tipo:'num',moeda:true,tit:'Valor pago (R$)',valor:x.valorPagoEf,alvo:b,ok:v=>{R.valorPago=v>0?v:null;R.pagoSt=true;delete R.difDest;redes();setTimeout(()=>perguntaDif(),350)}});return}
      if(k==='obs'){abrirTec({tipo:'abc',tit:'Observação da folha',valor:R.obs||'',alvo:b,ao:v=>{R.obs=v},ok:v=>{R.obs=v;redes()}});return}
      if(/^(ad|de)(D|V|X|Mais)$/.test(k)){const L=k.startsWith('ad')?R.adics:R.descs,op=k.slice(2),i=Number(b.dataset.i),nm=k.startsWith('ad')?'Adicional':'Desconto';
        if(op==='Mais'){L.push({d:'',v:0});redes();return}
        if(op==='X'){L.splice(i,1);if(!L.length)L.push({d:'',v:0});redes();return}
        if(op==='D'){abrirTec({tipo:'abc',tit:'Descrição',valor:L[i].d||'',alvo:b,ao:v=>{L[i].d=v},ok:v=>{L[i].d=v;redes()}});return}
        if(op==='V'){abrirTec({tipo:'num',moeda:true,tit:nm+' (R$)',valor:L[i].v||0,alvo:b,ok:v=>{L[i].v=v>0?v:0;redes()}});return}}
      if(k==='gDia'){trocaDiaFixo(f,b.dataset.d);redes();return}
      if(k==='foto'){fotoAcerto(calcR());return}
      if(k==='folha'){fechar();foUm(fid);FO.mes=AC.mes;FO.fazendas=null;FO.setores=null;irVoltando('gfolha',()=>verAcerto(fid));return}
      if(k==='c'){janela(`<h3>Cancelar a folha?</h3><p class="note">Deseja realmente cancelar? O que foi alterado nesta folha <b>não será salvo</b>.</p><div class="jBtns"><button data-q="n">Não, voltar</button><button class="vermelho" data-q="s">Sim, cancelar</button></div>`,(q,fq)=>q.addEventListener('click',ev=>{const t=ev.target.closest('[data-q]');if(!t)return;fq();if(t.dataset.q==='s')fechar()}));return}
      if(k==='s'){if(pagoDe(R)&&!R.difDest&&difR()){perguntaDif(salvar);return}salvar()}
    })})}
/* foto do acerto (recibo): salário, horas, descontos, total líquido e pagamento */
/* mês por extenso com o período: Dezembro/2026 (01/12/2026 a 31/12/2026) */
const mesPer=m=>{const D=diasDoMes(m);return `${mesNome(m)} (${dB(D[0])} a ${dB(D[D.length-1])})`};
const nomeComp=f=>(f.nomeCompleto||'').trim()||f.nome;
/* v177: CPF do funcionário (opcional): guarda formatado 000.000.000-00, confere os dígitos e não deixa repetir */
const soDig=v=>String(v||'').replace(/\D/g,''),cpfFmt=v=>{const d=soDig(v);return d.length===11?d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4'):d};
const cpfOk=d=>{if(!/^\d{11}$/.test(d)||/^(\d)\1{10}$/.test(d))return false;const dv=n=>{let s=0;for(let i=0;i<n;i++)s+=+d[i]*(n+1-i);const r=s*10%11;return r===10?0:r};return dv(9)===+d[9]&&dv(10)===+d[10]};
const cpfErro=(v,fid)=>{const d=soDig(v);if(!d)return '';if(!cpfOk(d))return 'CPF inválido. Confira os números.';const o=vivos('funcs').find(x=>x.id!==fid&&soDig(x.cpf)===d);return o?'Este CPF já está cadastrado para '+o.nome+'.':''};
const cpfTec=(f,b,ok)=>abrirTec({tipo:'num',tit:`CPF · ${f.nome||'funcionário'}`,valor:soDig(f.cpf),alvo:b,validar:v=>cpfErro(v,f.id),ok:v=>ok(soDig(v)?cpfFmt(v):'')});
/* v179: documentos individuais (folha de ponto e de pagamento): no cabeçalho o nome completo e o CPF em destaque, sem "Funcionários · FJK" */
const titDoc=(f,tipo,mes)=>`§${nomeComp(f)}\n${f.cpf?'CPF '+f.cpf:''}\n${tipo}\n${mesPer(mes)}`; // § = cabeçalho de documento: nome e CPF à esquerda, tipo e datas à direita
const titFolhaPag=(f,mes)=>titDoc(f,'Folha de pagamento',mes);
function fotoAcerto(x){const f=x.f;enviarImg(titFolhaPag(f,x.mes),secoesAcerto(x),`Folha ${f.nome} ${mesNome(x.mes)}`)}
/* acerto (recibo) de um funcionário: salário, horas, descontos, total líquido, pagamento e assinatura */
function secoesAcerto(x,comNome){const f=x.f,R=x.rec||{},V=valesDe(f.id,x.mes).sort((a,b)=>a.data.localeCompare(b.data)),cols=[['',470,'l'],['',230,'r']],VERM='#c62828',VERDE='#2e7d32';
  const s1=[],c1=[],ad=(L,C,t,v,cor)=>{L.push([t,v]);C.push([null,cor||null])};
  ad(s1,c1,x.inss?'Salário bruto':'Salário líquido',rs(x.sal));if(x.inss)ad(s1,c1,`Desconto INSS (${inssPct(x)}%)`,'− '+rs(x.inss),VERM);if(x.fechado)ad(s1,c1,'Salário fixo/diária (sem horas)','');
  if(x.t.faltas)ad(s1,c1,`Faltas: ${x.t.faltas}${x.dsr?` · DSR: ${x.dsr}`:''}${x.ferPerd?` · feriado: ${x.ferPerd}`:''} · dias pagos ${x.dias}/30`,x.desc?'− '+rs(x.sal/30*x.desc):'',x.desc?VERM:null);
  if(x.extraD)ad(s1,c1,`Dias a mais (domingo, feriado, sábado completo): ${nDia(x.extraD)} × ${rs(x.sal/30)}`,'+ '+rs(x.sal/30*x.extraD),VERDE);
  if(x.antes)ad(s1,c1,`Antes do início do controle: ${x.antes} dia(s) · dias pagos ${x.dias}/30`,'− '+rs(x.sal/30*x.antes),VERM);
  ad(s1,c1,'Salário do mês'+(x.salModo==='parcial'?` (pago parcial; resta ${rs(x.salResto)} de crédito)`:''),rs(x.salPag-x.inss));
  if(x.he)ad(s1,c1,`Horas: saldo ${hmS(x.he)} h · ${x.destino==='banco'?'guardado no banco':x.destino==='parcial'?'parcial, banco '+hmS(x.bancoNovo)+' h':x.he<0?'descontado':'pago'}`,x.valHE?(x.valHE<0?'− ':'+ ')+rs(Math.abs(x.valHE)):'',x.valHE<0?VERM:VERDE);
  listaAd(R).filter(o=>o.v>0).forEach(o=>ad(s1,c1,'Adicional'+(o.d?' – '+o.d:''),'+ '+rs(o.v),VERDE));
  if(x.saldoAnt>0)ad(s1,c1,'Saldo da folha anterior','+ '+rs(x.saldoAnt),VERDE);
  const totMes=x.salPag-x.inss+x.valHE+x.grat+Math.max(0,x.saldoAnt);
  const s2=[],c2=[];if(x.irrf)ad(s2,c2,'IRRF','− '+rs(x.irrf),VERM);V.forEach(v=>ad(s2,c2,`${dB(v.data).slice(0,5)} – Vale – ${FORMAN[v.forma||'pix']}${v.obs?' · '+v.obs:''}${v.parcTxt?' · '+v.parcTxt:''}`,'− '+rs(v.valor),VERM));listaDe(R).filter(o=>o.v>0).forEach(o=>ad(s2,c2,'Desconto'+(o.d?' – '+o.d:''),'− '+rs(o.v),VERM));if(x.saldoAnt<0)ad(s2,c2,'Adiantamento do mês anterior','− '+rs(-x.saldoAnt),VERM);if(!s2.length)ad(s2,c2,'Sem descontos','R$ 0,00');
  const totDesc=x.vales+x.outDesc+x.irrf+Math.max(0,-x.saldoAnt);
  const s3=[],c3=[];
  if(x.pago){ad(s3,c3,`Pago em ${dB(R.dataPag||hoje())} – ${FORMAN[R.forma||'pix']}`,rs(x.valorPagoEf),VERDE);const d=Math.round((x.receber-x.valorPagoEf)*100)/100;
    if(d)ad(s3,c3,d>0?(R.difDest==='nao'?'Pago a menos – ficou como desconto':'Pago a menos – crédito para o mês seguinte'):(R.difDest==='nao'?'Pago a mais – não descontado':'Pago a mais – adiantamento no mês seguinte'),rs(Math.abs(d)),d>0?VERM:VERDE)}
  else ad(s3,c3,'Situação','Pendente');
  if(R.obs)ad(s3,c3,'Obs.: '+R.obs,'');
  return [
    {cab:`${comNome?nomeComp(f)+' · ':''}${fzC(f)} · ${st(f)}`,cols,linhas:s1,cores:c1,total:['TOTAL DO MÊS',rs(totMes)]},
    {cab:'Descontos',cols,linhas:s2,cores:c2,total:['TOTAL LÍQUIDO',rs(x.receber)]},
    {cab:'Pagamento',cols,linhas:s3,cores:c3},assinSec(f)]}
function acaoAc(a,b){
  if(a==='acModo'){AC.modo=b.dataset.v;render();return}
  if(a==='mPasso'){AC.mes=somaMes(AC.mes,Number(b.dataset.n));render();return}
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'funcs',sit:'sits'}[id];
    const O=k==='fazendas'?ops(locaisEm(AC.setores)):k==='setores'?ops(setoresEm(AC.fazendas)):k==='sits'?AC_SITS:acFOps();
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:AC[k],multi:true,muda:s=>{AC[k]=s;renderManter()}});else{setaMulti(AC[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(AC.ord,b.dataset.k);render();return}
  if(a==='exp'){exportarAc(b.dataset.v);return}
  if(a==='acVer')verAcerto(b.dataset.f);
}
function exportarAc(tipo){const L=linhasAc();if(!L.length){toast('Nada neste filtro');return}const nome=`Folha mensal ${mesTxt(AC.mes).replace('/','-')}`;
  if(AC.modo==='indiv'&&tipo!=='xls'){const nI=`Folhas individuais ${mesTxt(AC.mes).replace('/','-')}`;
    if(tipo==='pdf')return pdfVarias(L.map(x=>({tit:titFolhaPag(x.f,AC.mes),sec:secoesAcerto(x)})),nI);
    return enviarImg(`${locTxt(AC.fazendas)}\nFolhas individuais · ${mesPer(AC.mes)}`,[].concat(...L.map(x=>secoesAcerto(x,true))),nI,false)}
  const T={salMes:0,valHE:0,vales:0,receber:0};L.forEach(x=>Object.keys(T).forEach(k=>T[k]+=x[k]));
  if(tipo==='xls')return gExcel(nome,[['Folha',['Nome','Local','Setor','Salário líquido','Valor da hora','Faltas','DSR/feriado perdido','Dias pagos','Salário do mês','Horas extras (h)','Horas a menos (h)','H. Extras (R$)','Adic.','Desc.','INSS','Total','Vales','À pagar','Horas','Pagamento','Observação'],
    [...L.map(x=>[{v:x.f.nome},{v:fzC(x.f)},{v:st(x.f)},{v:x.sal,s:20},{v:x.vh,s:20},{v:x.t.faltas,s:4},{v:x.dsr+x.ferPerd,s:4},{v:x.dias,s:4},{v:x.salMes,s:20},{v:(x.t.heU+x.t.heE)/1440,s:16},{v:x.t.menos/1440,s:16},{v:x.valHE,s:20},{v:x.grat,s:20},{v:x.outDesc,s:20},{v:x.inss,s:20},{v:x.totalB,s:20},{v:x.vales,s:20},{v:x.receber,s:20},{v:x.destino==='banco'?'Banco de horas ('+hmS(x.he)+')':x.destino==='parcial'?'Parcial · banco '+hmS(x.bancoNovo):'Em dinheiro'},{v:x.pago?`Pago ${dB(x.rec.dataPag||'')} ${FORMAN[x.rec.forma||'pix']} ${brl(x.valorPagoEf)}${x.difPag?(x.difPag>0?' · crédito ':' · adiantamento ')+brl(Math.abs(x.difPag)):''}`:'Pendente'},{v:x.rec.obs||''}]),
     [{v:'TOTAL',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:T.salMes,s:20},{v:'',s:9},{v:'',s:9},{v:T.valHE,s:20},{v:L.reduce((s,x)=>s+x.grat,0),s:20},{v:L.reduce((s,x)=>s+x.outDesc,0),s:20},{v:L.reduce((s,x)=>s+x.inss,0),s:20},{v:L.reduce((s,x)=>s+x.totalB,0),s:20},{v:T.vales,s:20},{v:T.receber,s:20},{v:'',s:9},{v:'',s:9},{v:'',s:9}]],[28,16,16,14,12,8,10,10,14,12,14,14,12,14,12,14,12,14,22,30,30]]]);
  enviarImg(`${locTxt(AC.fazendas)}\nFolha mensal · ${mesPer(AC.mes)}`,[{cab:`Valores em R$ · hora = salário ÷ ${horasMes(AC.mes)} h · falta = 1 dia (+ 1 folga remunerada da semana para quem está assim no cadastro) · horas sem acréscimo`,cols:[['Nome',280,'l'],['Salário líq.',150,'c'],['Faltas',90,'c'],['DSR',80,'c'],['Dias pagos',110,'c'],['Salário mês',150,'c'],['Saldo (h)',120,'c'],['H. Extras',150,'c'],['Adic.',130,'c'],['Desc.',130,'c'],['INSS',130,'c'],['Total',150,'c'],['Vales',130,'c'],['À pagar',160,'c']],
    linhas:L.map(x=>[x.f.nome,brl(x.sal),String(x.t.faltas),String(x.dsr+x.ferPerd),String(x.dias),brl(x.salMes),hmS(x.he),brl(x.valHE),x.grat?brl(x.grat):'',x.outDesc?brl(x.outDesc):'',x.inssT?brl(x.inssT):'',brl(x.totalB),x.vales?brl(x.vales):'',brl(x.receber)]),
    cores:L.map(x=>[null,x.sal?null:'#c62828',x.t.faltas?'#c62828':null,x.dsr+x.ferPerd?'#c62828':null,null,null,null,x.valHE<0?'#c62828':'#2e7d32','#2e7d32','#c62828','#c62828',null,x.vales?'#c62828':null,null]),total:['TOTAL','','','','',brl(T.salMes),'',brl(T.valHE),brl(L.reduce((s,x)=>s+x.grat,0)),brl(L.reduce((s,x)=>s+x.outDesc,0)),brl(L.reduce((s,x)=>s+x.inssT,0)),brl(L.reduce((s,x)=>s+x.totalB,0)),brl(T.vales),brl(T.receber)]}],nome,tipo==='pdf')}
/* redesenha sem fechar a lista aberta (filtros que aplicam sozinhos) */
/* v185: ao marcar/desmarcar com texto na busca, a lista reabre com a mesma busca (continua mostrando só o que foi procurado) e o teclado continua aberto */
function renderManter(){const ab=document.querySelector('.lista');const f=ab&&ab.closest('.fCaixa')&&ab.closest('.fCaixa').dataset.f;const sc=ab&&ab.querySelector('.lsOps')&&ab.querySelector('.lsOps').scrollTop;
  const bi=ab&&ab.querySelector('.lsBusca'),q=bi?bi.value:'',foc=!!bi&&document.activeElement===bi,est=ab&&ab._estado?ab._estado():null;
  render();if(f){const b=document.querySelector(`.fCaixa[data-f="${f}"] [data-a=fAbrir]`);if(b){b.click();const l2=document.querySelector('.lista');if(l2){const b2=l2.querySelector('.lsBusca');if(b2&&q){b2.value=q;b2.dispatchEvent(new Event('input'))}if(l2._poeEstado)l2._poeEstado(est);if(b2&&foc){try{b2.focus({preventScroll:true})}catch(e){}}const n=l2.querySelector('.lsOps');if(n)n.scrollTop=sc||0}}}}

/* ---------- Funcionários ---------- */
const FU={setores:null,status:new Set(['ativo']),ord:{k:'nome',d:1},ed:false};
RENDER.gfunc=()=>{
  const FZ=filtroSet(FU,'fazendas',fazendas()),SE=filtroSet(FU,'setores',setores());
  const stOps=[['ativo','Ativos'],['inativo','Inativos']];
  const L0=funcs().filter(f=>FZ.has(fz(f))&&SE.has(st(f))&&FU.status.has(f.ativo===false?'inativo':'ativo')),fOps=L0.slice().sort((a,b)=>ordPt(a.nome,b.nome)).map(f=>[f.id,f.nome]),FN=filtroSet(FU,'funcs',fOps.map(o=>o[0]));FU._fOps=fOps; // v152: filtro de funcionário (encadeado)
  const L=L0.filter(f=>FN.has(f.id));
  const o=FU.ord,v=f=>o.k==='tipo'?(diarista(f)?'1':'0')+f.nome:o.k==='setor'?st(f)+f.nome:o.k==='fazenda'?fz(f)+st(f)+f.nome:o.k==='ponto'?(f.ponto===false?'1':'0')+f.nome:o.k==='jor'?jorFuncNome(f)+f.nome:o.k==='avis'?(f.avisar===false?'1':'0')+f.nome:o.k==='fb'?(f.faltaBanco?'1':'0')+f.nome:o.k==='ativo'?(f.ativo===false?'1':'0')+f.nome:o.k==='cpf'?(f.cpf?'0'+f.cpf:'1')+f.nome:o.k==='inss'?(descInss(f)?'0':'1')+f.nome:f.nome;L.sort((a,b)=>(o.k==='sal'?(a.sal||0)-(b.sal||0)||ordPt(a.nome,b.nome):ordPt(v(a),v(b)))*o.d);const vFz=fazendas().length>1;
  return `<section class="panel"><div class="filtros">${filtroHtml('status','Situação',txtMulti(FU.status,stOps,'Situação'))}${fazendas().length>1?filtroHtml('fazenda','Local',txtMulti(FZ,ops(locaisEm(SE)),'Local')):''}${filtroHtml('setor','Setor',txtMulti(SE,ops(setoresEm(FZ)),'Setor'))}${filtroHtml('func','Funcionário',txtMulti(FN,fOps,'Funcionário'))}</div>
    <div class="btsFunc"><button class="verde fNovo" data-a="novoF">＋ Novo</button>${FU.ed?`<button class="verde uEdBt" data-a="fEdFim">🔒 Concluir edição</button>`:`<button class="amarelo uEdBt" data-a="fEd">✏️ Editar</button>`}</div>
    ${L.length?`<div class="tablebox"><table class="tFa tFunc"><thead><tr>${th('Nome','nome',FU.ord)}${th('CPF','cpf',FU.ord,'c')}${vFz?th('Local','fazenda',FU.ord):''}${th('Setor','setor',FU.ord)}${th('Tipo de pagamento','tipo',FU.ord,'c')}${th('Salário (R$)','sal',FU.ord,'c')}${th('INSS','inss',FU.ord,'c')}${th('Tipo','ponto',FU.ord,'c')}${th('Jornada','jor',FU.ord,'c')}${th('Falta conta','fb',FU.ord,'c')}${th('Aviso','avis',FU.ord,'c')}${th('Situação','ativo',FU.ord,'c')}</tr></thead><tbody>
    ${L.map(f=>{const ed=FU.ed,bt=(k,txt,on,cl)=>ed?`<div class="fCaixa fCxT"><button class="fEdB ${cl||''} ${on===false?'off':on?'on':''}" data-a="fCel" data-k="${k}" data-f="${f.id}">${txt}</button></div>`:txt,
      sal=diarista(f)?(f.diaria?`${brl(f.diaria)}<small>por dia</small>`:'<span style="color:#9aa4ab">—</span>'):f.sal?brl(f.sal):'<span style="color:#9aa4ab">—</span>';
      return `<tr ${ed?'':`data-a="edF" data-f="${f.id}" style="cursor:pointer"`}><td class="${ed?'fNomeEd':''}" ${ed?`data-a="edF" data-f="${f.id}" style="cursor:pointer"`:''}><b>${esc(f.nome)}</b></td>
      <td class="c">${ed?`<button class="campo salEd" data-a="fCel" data-k="cpf" data-f="${f.id}">${f.cpf?esc(f.cpf):'<span class="vazio">000.000.000-00</span>'}</button>`:(f.cpf?esc(f.cpf):'<span style="color:#9aa4ab">—</span>')}</td>
      ${vFz?`<td>${bt('fazenda',esc(fzC(f))||'—',null,'fTx')}</td>`:''}<td>${bt('setor',esc(st(f)),null,'fTx')}</td>
      <td class="c">${bt('tipo',diarista(f)?'📅 Diarista':'💵 Salário mensal',null,'fTx')}</td><td class="c">${ed?`<button class="campo salEd" data-a="fCel" data-k="sal" data-f="${f.id}">${diarista(f)?(f.diaria?brl(f.diaria):'<span class="vazio">0,00</span>'):(f.sal?brl(f.sal):'<span class="vazio">0,00</span>')}</button>`:sal}</td>
      <td class="c"><button class="fEdB fInss ${descInss(f)?'on':'off'}" data-a="fInss" data-f="${f.id}" title="Toque para marcar se desconta INSS">${descInss(f)?'✓ Sim':'✕ Não'}</button></td>
      <td class="c">${bt('ponto',f.ponto===false?'💼 Fixo':'🕐 Ponto',null,'fTx')}</td><td class="c jorC">${jorFuncTxt(f)}</td>
      <td class="c">${bt('fb',f.faltaBanco?'🏦 Banco':'❌ Falta',null,'fTx')}</td>
      <td class="c">${bt('avis',f.avisar===false?'✕':'✓',f.avisar!==false)}</td>
      <td class="c">${bt('ativo',f.ativo===false?(ed?'✕':'<span class="neg">Inativo</span>'):(ed?'✓':'Ativo'),f.ativo!==false)}</td></tr>`}).join('')}</tbody></table></div>
    <p class="note">${L.length} funcionário(s) · salários: <b>${rs(L.filter(f=>f.ativo!==false).reduce((s,f)=>s+(f.sal||0),0))}</b>. ${FU.ed?'Toque em cada campo para alterar; toque no nome para abrir o cadastro completo.':'Toque para editar.'}</p>`:'<div class="vazioMsg">Nenhum funcionário neste filtro.</div>'}</section>`;
};
async function acaoFunc(a,b){
  if(a==='fAbrir'||a==='fSeta'){const id=b.dataset.f,k=id==='fazenda'?'fazendas':id==='setor'?'setores':id==='func'?'funcs':'status',O=k==='fazendas'?ops(locaisEm(FU.setores)):k==='setores'?ops(setoresEm(FU.fazendas)):k==='funcs'?(FU._fOps||[]):[['ativo','Ativos'],['inativo','Inativos']];
    if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:FU[k],multi:true,muda:s=>{FU[k]=s;renderManter()}});else{setaMulti(FU[k],O,Number(b.dataset.n));render()}return}
  if(a==='ord'){ordenar(FU.ord,b.dataset.k);render();return}
  if(a==='novoF'){formFunc(null);return}
  if(a==='fEd'){if(!await liberarEdicao())return;FU.ed=true;render();return}
  if(a==='fEdFim'){FU.ed=false;render();return}
  if(a==='fInss'){const f=db.funcs[b.dataset.f];if(!f)return;salvarReg('funcs',Object.assign({},f,{descINSS:!descInss(f)}));const y=window.scrollY;render();window.scrollTo(0,y);return}
  if(a==='fCel'){const f=db.funcs[b.dataset.f],k=b.dataset.k;if(!f)return;const grava=p=>{salvarReg('funcs',Object.assign({},f,p));const y=window.scrollY;render();window.scrollTo(0,y)};
    if(k==='fazenda'){abrirLista({alvo:b.closest('.fCaixa'),ops:[['','(em branco)'],...ops(fazendas().filter(x=>x!=='Sem fazenda'))],sel:f.fazenda||'',muda:v=>grava({fazenda:v})});return}
    if(k==='setor'){abrirLista({alvo:b.closest('.fCaixa'),ops:[['','(em branco)'],...setores().filter(x=>x!=='Sem setor').map(x=>[x,x])],sel:f.setor||'',muda:v=>grava({setor:v})});return}
    const ESC={tipo:[[['mensal','💵 Salário mensal'],['diaria','📅 Diarista']],diarista(f)?'diaria':'mensal',v=>({tipoPag:v})],ponto:[[['1','🕐 Registrar pontos'],['0','💼 Salário fixo/diária']],f.ponto===false?'0':'1',v=>({ponto:v==='1'})],avis:[[['1','🔔 Avisar'],['0','🔕 Não avisar']],f.avisar===false?'0':'1',v=>({avisar:v==='1'})],fb:[[['0','❌ Falta (desconta o dia)'],['1','🏦 Banco de horas']],f.faltaBanco?'1':'0',v=>({faltaBanco:v==='1'})],ativo:[[['1','Ativo'],['0','Inativo']],f.ativo===false?'0':'1',v=>({ativo:v==='1'})]};
    if(ESC[k]){const [O,sel,pt]=ESC[k];abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel,muda:v=>{if(v!==sel)grava(pt(v))}});return} // v152: abre as opções para escolher
    if(k==='cpf'){cpfTec(f,b,v=>{if(v!==(f.cpf||''))grava({cpf:v})});return}
    if(k==='sal'){const d=diarista(f);abrirTec({tipo:'num',moeda:true,tit:`${f.nome.split(' ')[0]} · ${d?'Valor da diária':'Salário líquido'} (R$)`,valor:(d?f.diaria:f.sal)||0,alvo:b,ok:v=>{if(v!==((d?f.diaria:f.sal)||0))grava(d?{diaria:v}:{sal:v})}});return}
    return}
  if(a==='salF'&&false){const fid=b.dataset.f,f=db.funcs[fid];abrirTec({tipo:'num',moeda:true,tit:`${f.nome.split(' ')[0]} · Salário líquido (R$)`,valor:f.sal||0,alvo:b,ok:v=>{if(v!==(f.sal||0))salvarReg('funcs',Object.assign({},f,{sal:v}));const ids=[...document.querySelectorAll('[data-a=salF]')].map(x=>x.dataset.f),i=ids.indexOf(fid);const y=window.scrollY;render();window.scrollTo(0,y);const nx=ids[i+1]&&document.querySelector(`[data-a=salF][data-f="${ids[i+1]}"]`);if(nx)nx.click()}});return}
  if(a==='edF'){if(!await liberarEdicao())return;formFunc(b.dataset.f)}
}
/* ---------- cadastro de fazendas e setores ---------- */
function novoCad(tipo,depois){const salvaN=n=>{n=(n||'').trim();if(!n)return;
  const ja=vivos('cad').find(c=>c.tipo===tipo&&c.nome.toLowerCase()===n.toLowerCase());if(ja){depois&&depois(ja.nome);return}
  salvarReg('cad',{id:uid(),tipo,nome:n});depois&&depois(n)};
  /* v235: local novo já abre com as mesmas opções do cadastro de local (jornada padrão ou própria) */
  if(tipo==='fazenda'){try{jorMigrarPad()}catch(e){}let nome='',modo=(jorBase()||{}).id||'',pt='reg',pg='mensal';const J=Object.assign({},(({ent,almI,almF,sai,saiSab})=>({ent,almI,almF,sai,saiSab}))(cfg()));
    const JN={ent:'Entrada',almI:'Saída pro almoço',almF:'Volta do almoço',sai:'Saída',saiSab:'Saída no sábado'};
    const html=()=>`<h3>Novo local</h3><div><span class="rot">Nome</span><input type="text" class="campo ncIn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" value="${esc(nome)}"></div>
      ${ptChips(pt,pg)}
      ${pt==='fixo'?'':`<div class="quadro"><span class="rot">Jornada deste local</span>${jorChips(modo,'jm')}
      ${modo==='own'?`<div class="g2">${JOR_KV.map(k=>`<div><span class="rot">${JN[k]}</span><button class="campo" data-tec="1" data-x="jh" data-k="${k}">${J[k]}</button></div>`).join('')}</div>`:modo?`<p class="note">${jorTxt(jorDe(modo))}</p>`:`<p class="note">Escolha a jornada deste local.</p>`}</div>`}
      <div class="jBtns"><button data-x="c">Cancelar</button><button class="primary" data-x="s">Salvar</button></div>`;
    janela(html(),(j,fq)=>{const liga=()=>{const i=j.querySelector('.ncIn');i.oninput=()=>{nome=i.value};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur()}}};
      const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq;liga();j.scrollTop=sc};liga();setTimeout(()=>{const i=j.querySelector('.ncIn');if(i)i.focus()},60);
      j.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;const k=x.dataset.x;
        if(k==='jm'){if(x.dataset.m==='nova'){formJor(null,id=>{if(id&&jorDe(id))modo=id;redes()});return}modo=x.dataset.m;redes();return}
        if(k==='pt'){pt=x.dataset.m;redes();return}if(k==='pg'){pg=x.dataset.m;redes();return}
        if(k==='jh'){const hk=x.dataset.k;abrirTec({tipo:'hora',tit:JN[hk],valor:J[hk],alvo:x,ok:v=>{if(v&&v!=='-'){J[hk]=v;redes()}}});return}
        if(k==='c'){fq();return}
        if(k==='s'){const n=String(nome||'').trim().toUpperCase();if(!n){toast('Informe o nome do local');return}
          if(pt!=='fixo'&&!modo){toast('Escolha a jornada do local');return}
          if(modo==='own'&&!(min(J.ent)<min(J.almI)&&min(J.almI)<min(J.almF)&&min(J.almF)<min(J.sai)&&min(J.saiSab)>min(J.ent))){toast('Confira os horários da jornada (em ordem)');return}
          const ja=vivos('cad').find(c=>c.tipo==='fazenda'&&c.nome.toLowerCase()===n.toLowerCase());if(ja){toast('Já existe um local com esse nome');return}
          const r={id:uid(),tipo:'fazenda',nome:n,ponto:pt,pag:pg};if(modo==='own')r.jor=Object.assign({},J);else if(modo)r.jorId=modo;salvarReg('cad',r);fq();depois&&depois(n)}})});return}
  /* v158: digita no próprio campo da janela */
  janela(`<h3>${tipo==='fazenda'?'Novo local':'Novo setor'}</h3><div><span class="rot">Nome</span><input type="text" class="campo ncIn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done"></div><div class="jBtns"><button data-n="c">Cancelar</button><button class="primary" data-n="s">Salvar</button></div>`,(j,fq)=>{const i=j.querySelector('.ncIn');setTimeout(()=>i.focus(),60);const ok=()=>{const v=i.value;fq();salvaN(v)};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok()}};j.querySelector('[data-n=c]').onclick=fq;j.querySelector('[data-n=s]').onclick=ok})}
/* ---------- Fazendas e Setores (telas no padrão de Funcionários) ---------- */
const CA={fazenda:{ord:{k:'nome',d:1}},setor:{ord:{k:'nome',d:1}}};
const tipoCad=()=>tela==='gfaz'?'fazenda':'setor';
function telaCadT(tipo){const o=CA[tipo].ord,campo=tipo==='fazenda'?fz:st;
  const L=(tipo==='fazenda'?fazendas():setores()).filter(x=>!/^Sem /.test(x)).map(n=>{const fs=funcs().filter(f=>campo(f)===n);return {n,q:fs.filter(f=>f.ativo!==false).length,i:fs.filter(f=>f.ativo===false).length}});
  L.sort((x,y)=>(o.k==='q'?x.q-y.q||ordPt(x.n,y.n):ordPt(x.n,y.n))*o.d);
  return `<section class="panel"><div class="btsFunc"><button class="verde" data-a="cadNovo">＋ Novo</button></div>
    ${L.length?`<div class="tablebox"><table class="tFa"><thead><tr>${th(tipo==='fazenda'?'Local':'Setor','nome',o)}${th('Func.<br>ativos','q',o,'c')}${tipo==='fazenda'?'<th class="c">Jornada</th>':''}</tr></thead><tbody>
    ${L.map(x=>`<tr data-a="cadEd" data-n="${esc(x.n)}" style="cursor:pointer"><td><b>${esc(x.n)}</b></td><td class="c"><button type="button" class="numLk" data-a="verFuncs" data-n="${esc(x.n)}">${x.q}</button>${x.i?` <small>+ ${x.i} inativo(s)</small>`:''}</td>${tipo==='fazenda'?`<td class="c jorC">${pontoCadLocal(x.n).pt==='fixo'?`<b>💼 Salário fixo</b><small>sem jornada · ${pontoCadLocal(x.n).pg==='diaria'?'diária':'mensal'}</small>`:(j=>j?`${(c=>c&&jorDe(c.jorId)?`<small>🕐 ${esc(db.cad[c.jorId].nome)}</small>`:'')(vivos('cad').find(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(x.n)&&c.jorId))}<b>${j.ent}–${j.almI} · ${j.almF}–${j.sai}</b><small>sábado ${j.ent}–${j.saiSab}</small>`:'<span class="note">padrão</span>')(jorLocal(x.n))}</td>`:''}</tr>`).join('')}</tbody></table></div>
    <p class="note">${L.length} ${tipo==='fazenda'?'local(is)':'setor(es)'}. Toque para editar ou excluir (pede a senha de edição).</p>`:'<div class="vazioMsg">Nenhum cadastro.</div>'}</section>`}
/* v252: jornada do funcionário na lista de Funcionários */
const jorFuncNome=f=>{if(f.ponto===false)return '~';const ej=escJor(f.jorId);if(ej)return db.cad[f.jorId].nome;if(f.escala&&f.escala.ent)return 'ESCALA '+f.escala.ent+'–'+f.escala.sai;if(jorDe(f.jorId))return db.cad[f.jorId].nome;
  const c=vivos('cad').find(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(fz(f))&&c.jorId&&jorDe(c.jorId));return c?db.cad[c.jorId].nome:''};
const jorFuncTxt=f=>f.ponto===false?'<span style="color:#8a949c">—</span>':`<span class="jorNm">${esc(jorFuncNome(f)||'—')}</span>`;
/* v250: tocar no número de funcionários abre a lista com nome, local e setor */
function verListaFuncs(tit,L){L=L.slice().sort((a,b)=>ordPt(a.nome,b.nome));
  janela(`<h3>${esc(tit)}</h3><p class="note">${L.length} funcionário(s) ativo(s).</p>${L.length?`<div class="tablebox"><table class="tFa"><thead><tr><th>Nome</th><th>Local</th><th>Setor</th></tr></thead><tbody>${L.map(f=>`<tr><td><b>${esc(f.nome)}</b></td><td>${esc(fz(f))}</td><td>${esc(st(f))}</td></tr>`).join('')}</tbody></table></div>`:''}<div class="jBtns"><button class="btCancV" data-x="c">Fechar</button></div>`,(j,fq)=>{j.querySelector('[data-x=c]').onclick=fq})}
/* ---------- v236: Jornadas ---------- */
const JA={ord:{k:'nome',d:1}};
const jorUso=id=>{const loc=vivos('cad').filter(c=>c.tipo==='fazenda'&&c.jorId===id&&pontoCadLocal(c.nome).pt!=='fixo').map(c=>c.nome),lk=new Set(loc.map(chaveFz));return {loc,fun:funcs().filter(f=>f.ativo!==false&&(f.jorId===id||(!f.jorId&&!f.escala&&lk.has(chaveFz(fz(f))))))}};
/* v239: na 1ª abertura, as jornadas que já existiam viram cadastro: a jornada própria de cada local e as escalas dos vigias */
function jorMigrar(){if(jornadas().length)return false;const ops=[],fun=[];
  vivos('cad').filter(c=>c.tipo==='fazenda'&&c.jor&&!c.jorId).forEach(c=>{const j={id:uid(),tipo:'jornada',nome:String(c.nome).toUpperCase(),jor:Object.assign({},c.jor)};ops.push(j);const q=Object.assign({},c,{jorId:j.id});delete q.jor;ops.push(q)});
  const E={};funcs().filter(f=>f.escala&&f.escala.ent&&f.escala.sai&&!f.jorId).forEach(f=>{const k=f.escala.ent+'|'+f.escala.sai;(E[k]=E[k]||[]).push(f)});
  Object.keys(E).forEach((k,i)=>{const [en,sa]=k.split('|'),j={id:uid(),tipo:'jornada',nome:'VIGIA '+en+'–'+sa,esc:{tipo:'12x36',ent:en,sai:sa}};ops.push(j);E[k].forEach(f=>fun.push(Object.assign({},f,{jorId:j.id})))});
  if(!ops.length&&!fun.length)return false;if(ops.length)salvarVarios('cad',ops);if(fun.length)salvarVarios('funcs',fun);return true}
const jorHor=c=>c.esc?`<b>🌙 ${c.esc.ent} às ${c.esc.sai}</b><small>escala · só entrada e saída</small>`:`<b>${c.jor.ent}–${c.jor.almI} · ${c.jor.almF}–${c.jor.sai}</b><small>todos os dias · escala 5x2</small>`;
RENDER.gjor=()=>{if(!RENDER.gjor._mig){RENDER.gjor._mig=true;try{const a=jorMigrar(),b=jorMigrarPad();if(a||b)setTimeout(render,50)}catch(e){}}
  const o=JA.ord,L=jornadas().map(c=>{const u=jorUso(c.id);return {c,nl:u.loc.length,nf:u.fun.length,loc:u.loc}});
  L.sort((x,y)=>((x.c.esc?1:0)-(y.c.esc?1:0))||(o.k==='nf'?x.nf-y.nf||ordPt(x.c.nome,y.c.nome):o.k==='nl'?x.nl-y.nl||ordPt(x.c.nome,y.c.nome):ordPt(x.c.nome,y.c.nome))*o.d);
  return `<section class="panel"><div class="btsFunc"><button class="verde" data-a="jorNovo">＋ Nova jornada</button></div>
    <div class="tablebox"><table class="tFa"><thead><tr>${th('Jornada','nome',o)}<th class="c">Horário</th>${th('Locais','nl',o,'c')}${th('Func.<br>ativos','nf',o,'c')}</tr></thead><tbody>

    ${L.map(x=>`<tr data-a="jorEd" data-id="${x.c.id}" style="cursor:pointer"><td><b>${esc(x.c.nome)}</b></td><td class="c jorC">${jorHor(x.c)}</td><td class="c">${x.c.esc?'—':x.nl+(x.nl?`<small>${esc(x.loc.join(', '))}</small>`:'')}</td><td class="c"><button type="button" class="numLk" data-a="verFuncsJ" data-id="${x.c.id}">${x.nf}</button></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Toque para editar. Cada local tem a sua jornada (cadastro do local); o funcionário novo já vem com a do local e pode trocar para outra (inclusive escala de vigia). Alterando aqui, muda em todos que usam.</p></section>`};
async function acaoJor(a,b){if(a==='ord'){ordenar(JA.ord,b.dataset.k);render();return}
  if(a==='jorNovo'){formJor(null,()=>render());return}
  if(a==='verFuncsJ'){const c=db.cad[b.dataset.id];verListaFuncs('Jornada '+(c?c.nome:''),jorUso(b.dataset.id).fun);return}
  if(a==='jorPad'){if(!await liberarEdicao())return;formJorPad();return}
  if(a==='jorEd'){if(!await liberarEdicao())return;formJor(b.dataset.id,()=>render())}}
/* v244: jornada padrão editada numa janela com Cancelar e Salvar (só grava ao salvar) */
function formJorPad(){const c=cfg(),JN={ent:'Entrada',almI:'Saída pro almoço',almF:'Volta do almoço',sai:'Saída',saiSab:'Saída no sábado'};let nome=c.jorNome||'';const J={};JOR_K.forEach(k=>J[k]=c[k]);
  const html=()=>`<h3>Jornada padrão</h3><div><span class="rot">Nome</span><input type="text" class="campo ncIn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" placeholder="Padrão do sistema" value="${esc(nome)}"></div>
    <div class="quadro"><span class="rot">Horários</span><div class="g2">${JOR_KV.map(k=>`<div><span class="rot">${JN[k]}</span><button class="campo" data-tec="1" data-x="jh" data-k="${k}">${J[k]}</button></div>`).join('')}</div>
    <p class="note">Vale para os locais e funcionários que usam a jornada padrão. Domingo e feriado sem jornada.</p></div>
    <div class="jBtns"><button data-x="c">Cancelar</button><button class="primary" data-x="s">Salvar</button></div>`;
  janela(html(),(j,fq)=>{const liga=()=>{const i=j.querySelector('.ncIn');i.oninput=()=>{nome=i.value};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur()}}};
    const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq;liga();j.scrollTop=sc};liga();
    j.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;const k=x.dataset.x;
      if(k==='jh'){const hk=x.dataset.k;abrirTec({tipo:'hora',tit:JN[hk],valor:J[hk],alvo:x,ok:v=>{if(v&&v!=='-'){J[hk]=v;redes()}}});return}
      if(k==='c'){fq();return}
      if(k==='s'){if(!(min(J.ent)<min(J.almI)&&min(J.almI)<min(J.almF)&&min(J.almF)<min(J.sai)&&min(J.saiSab)>min(J.ent))){toast('Confira os horários da jornada (em ordem)');return}
        salvarReg('cfg',Object.assign(cfg(),J,{jorNome:String(nome||'').trim().toUpperCase()}));fq();render()}})})}
function formJor(id,depois){const c0=id&&db.cad[id],JN={ent:'Entrada',almI:'Saída pro almoço',almF:'Volta do almoço',sai:'Saída',saiSab:'Saída no sábado'};
  let nome=c0?c0.nome:'',ehEsc=!!(c0&&c0.esc),DESDE=hoje();const J=Object.assign({},(({ent,almI,almF,sai,saiSab})=>({ent,almI,almF,sai,saiSab}))(cfg()),c0&&c0.jor?c0.jor:{}),ES=Object.assign({ent:'18:00',sai:'06:00'},c0&&c0.esc?c0.esc:{});const u=c0?jorUso(id):{loc:[],fun:[]};
  const html=()=>`<h3>${c0?'Editar jornada':'Nova jornada'}</h3><div><span class="rot">Nome</span><input type="text" class="campo ncIn" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" placeholder="${ehEsc?'Ex.: Vigia noite':'Ex.: Viveiro 06–16'}" value="${esc(nome)}"></div>
    ${c0&&(u.loc.length||u.fun.length)?'':`<div class="chips"><button data-x="t0" class="${ehEsc?'':'sel'}">🕐 Jornada com almoço</button><button data-x="t1" class="${ehEsc?'sel':''}">🌙 Escala / vigia (só entrada e saída)</button></div>`}
    <div class="quadro"><span class="rot">Horários</span>${ehEsc?`<div class="g2">${['ent','sai'].map(k=>`<div><span class="rot">${k==='ent'?'Entrada':'Saída'}</span><button class="campo" data-tec="1" data-x="eh" data-k="${k}">${ES[k]}</button></div>`).join('')}</div><p class="note">Escala 12x36: dia sim, dia não. Sem almoço; a saída da madrugada fica no dia da entrada.</p>`:`<div class="g2">${JOR_KV.map(k=>`<div><span class="rot">${JN[k]}</span><button class="campo" data-tec="1" data-x="jh" data-k="${k}">${J[k]}</button></div>`).join('')}</div>`}</div>
    ${c0&&c0.jor&&!ehEsc?`<div class="quadro"><span class="rot">Novo horário vale a partir de</span><label class="campo dataBox" style="justify-content:center"><span>${SEM[dow(DESDE)]} ${dB(DESDE)}</span><input type="date" data-x="desde" value="${DESDE}"></label>
      <p class="note">Os dias antes dessa data continuam calculados com o horário anterior.${(c0.hist||[]).length?` Horários anteriores: ${c0.hist.slice().sort((a,b)=>a.ate<b.ate?-1:1).map(h=>`até ${dB(h.ate)}: ${h.jor.ent}–${h.jor.almI} e ${h.jor.almF}–${h.jor.sai}`).join(' · ')}.`:''}</p></div>`:''}
    ${c0?`<p class="note">Usada em ${u.loc.length} local(is) e ${u.fun.length} funcionário(s).</p>`:''}
    <div class="jBtns">${c0?'<button class="vermelho" data-x="e">Excluir</button>':''}<button data-x="c">Cancelar</button><button class="primary" data-x="s">Salvar</button></div>`;
  janela(html(),(j,fq)=>{const liga=()=>{const i=j.querySelector('.ncIn');i.oninput=()=>{nome=i.value};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur()}}};
    const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq;liga();j.scrollTop=sc};liga();if(!c0)setTimeout(()=>{const i=j.querySelector('.ncIn');if(i)i.focus()},60);
    j.addEventListener('change',e=>{const i=e.target.closest('[data-x=desde]');if(i&&i.value){DESDE=i.value;redes()}});
    j.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;const k=x.dataset.x;
      if(k==='t0'||k==='t1'){ehEsc=k==='t1';redes();return}
      if(k==='jh'){const hk=x.dataset.k;abrirTec({tipo:'hora',tit:JN[hk],valor:J[hk],alvo:x,ok:v=>{if(v&&v!=='-'){J[hk]=v;redes()}}});return}
      if(k==='eh'){const hk=x.dataset.k;abrirTec({tipo:'hora',tit:hk==='ent'?'Entrada':'Saída',valor:ES[hk],alvo:x,ok:v=>{if(v&&v!=='-'){ES[hk]=v;redes()}}});return}
      if(k==='c'){fq();return}
      if(k==='e'){if(u.loc.length||u.fun.length){aviso('Não é possível excluir',`A jornada ${esc(c0.nome)} está em uso (${u.loc.length} local(is) e ${u.fun.length} funcionário(s)). Troque a jornada deles antes de excluir.`);return}
        confirmarExcluir(`Excluir a jornada ${esc(c0.nome)}?`,()=>{excluirReg('cad',id);fq();depois&&depois()});return}
      if(k==='s'){const n=String(nome||'').trim().toUpperCase();if(!n){toast('Informe o nome da jornada');return}
        if(!ehEsc&&!(min(J.ent)<min(J.almI)&&min(J.almI)<min(J.almF)&&min(J.almF)<min(J.sai)&&min(J.saiSab)>min(J.ent))){toast('Confira os horários da jornada (em ordem)');return}
        if(ehEsc&&ES.ent===ES.sai){toast('Confira a entrada e a saída da escala');return}
        if(jornadas().some(x=>x.id!==id&&String(x.nome).toLowerCase()===n.toLowerCase())){toast('Já existe uma jornada com esse nome');return}
        const r=Object.assign({},c0||{id:uid(),tipo:'jornada'},{nome:n});if(ehEsc){r.esc={tipo:'12x36',ent:ES.ent,sai:ES.sai};delete r.jor}else{r.jor=Object.assign({},J);delete r.esc;
          if(c0&&c0.jor&&JOR_K.some(k=>(c0.jor[k]||'')!==(J[k]||''))){const ate=somaDias(DESDE,-1);r.hist=(c0.hist||[]).filter(h=>h.ate<ate).concat([{ate,jor:Object.assign({},c0.jor)}])}}
        salvarReg('cad',r);if(c0&&ehEsc){const fs=funcs().filter(f=>f.jorId===id&&f.escala&&(f.escala.ent!==ES.ent||f.escala.sai!==ES.sai));if(fs.length)salvarVarios('funcs',fs.map(f=>Object.assign({},f,{escala:Object.assign({},f.escala,{ent:ES.ent,sai:ES.sai})})))}
        fq();depois&&depois(r.id)}})})}
/* escolha da jornada no local (padrão / jornada cadastrada / própria) */
const jorChips=(modo,dataX)=>`<div class="chips">${jornadasN().map(c=>`<button data-x="${dataX}" data-m="${c.id}" class="${modo===c.id?'sel':''}">🕐 ${esc(c.nome)}</button>`).join('')}${modo==='own'?`<button data-x="${dataX}" data-m="own" class="sel">Jornada própria</button>`:''}<button data-x="${dataX}" data-m="nova" class="jorNovaBt">＋ Nova jornada</button></div>`;
/* v245: não existe mais "padrão do sistema": a jornada das Configurações vira uma jornada normal do cadastro e todo local tem a sua */
const jorBase=()=>jornadasN().find(c=>c.orig==='cfg')||jornadasN()[0]||null;
function jorMigrarPad(){let base=jornadasN().find(c=>c.orig==='cfg');const semJ=fazendas().filter(n=>!/^Sem /.test(n)&&!jorLocal(n));if(base||!semJ.length&&jornadasN().length)return false;const ops=[];
  if(!base){const c=cfg();base={id:uid(),tipo:'jornada',orig:'cfg',nome:String(c.jorNome||('JORNADA '+c.ent+'–'+c.sai)).toUpperCase(),jor:{ent:c.ent,almI:c.almI,almF:c.almF,sai:c.sai,saiSab:c.saiSab}};ops.push(base)}
  semJ.forEach(n=>{const cs=vivos('cad').filter(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(n));if(cs.length)cs.forEach(c=>ops.push(Object.assign({},c,{jorId:base.id})));else ops.push({id:uid(),tipo:'fazenda',nome:n,jorId:base.id})});
  salvarVarios('cad',ops);return true}
RENDER.gfaz=()=>{if(!RENDER.gfaz._mig){RENDER.gfaz._mig=true;try{if(jorMigrarPad())setTimeout(render,50)}catch(e){}}return telaCadT('fazenda')};RENDER.gset=()=>telaCadT('setor');
async function acaoCad(a,b){const tipo=tipoCad();
  if(a==='ord'){ordenar(CA[tipo].ord,b.dataset.k);render();return}
  if(a==='cadNovo'){novoCad(tipo,()=>render());return}
  if(a==='verFuncs'){const n=b.dataset.n,campo=tipo==='fazenda'?fz:st;verListaFuncs(`${tipo==='fazenda'?'Local':'Setor'} ${n}`,funcs().filter(f=>f.ativo!==false&&campo(f)===n));return}
  if(a==='cadEd'){if(!await liberarEdicao())return;editarCad(tipo,b.dataset.n)}
}
function editarCad(tipo,nome){const campo=tipo==='fazenda'?'fazenda':'setor',usados=funcs().filter(f=>f[campo]===nome),T=tipo==='fazenda'?'local':'setor';let novo=nome;
  const cL=tipo==='fazenda'?vivos('cad').find(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(nome)&&(c.jor||c.jorId)):null,id0=cL&&jorDe(cL.jorId)?cL.jorId:'',j0=cL&&!id0?cL.jor||null:null;
  const cR=tipo==='fazenda'?vivos('cad').find(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(nome)&&c.ponto):null,P0=pontoCadLocal(nome),pt0=P0.pt,pg0=P0.pg;let pt=pt0,pg=pg0;
  if(tipo==='fazenda')try{jorMigrarPad()}catch(e){}
  let modo=id0||(j0?'own':'')||(tipo==='fazenda'?(jorBase()||{}).id||'':''),J=Object.assign({},(({ent,almI,almF,sai,saiSab})=>({ent,almI,almF,sai,saiSab}))(cfg()),j0||{});
  const JN={ent:'Entrada',almI:'Saída pro almoço',almF:'Volta do almoço',sai:'Saída',saiSab:'Saída no sábado'};
  const html=()=>`<h3>Editar ${T}</h3><div><span class="rot">Nome</span><button class="campo" data-tec="1" data-x="nome">${esc(novo)}</button></div>
    <p class="note">${usados.length} funcionário(s) neste${tipo==='fazenda'?' local':' setor'}.</p>
    ${tipo==='fazenda'?ptChips(pt,pg):''}
    ${tipo==='fazenda'&&pt!=='fixo'?`<div class="quadro"><span class="rot">Jornada deste local</span>${jorChips(modo,'jm')}
      ${modo&&modo!=='own'?`<p class="note">${jorTxt(jorDe(modo))}</p>`:modo==='own'?`<div class="g2">${JOR_KV.map(k=>`<div><span class="rot">${JN[k]}</span><button class="campo" data-tec="1" data-x="jh" data-k="${k}">${J[k]}</button></div>`).join('')}</div>`:`<p class="note">Escolha a jornada deste local.</p>`}</div>`:''}
    <div class="jBtns"><button class="vermelho" data-x="e">Excluir</button><button data-x="c">Cancelar</button><button class="primary" data-x="s">Salvar</button></div>`;
  janela(html(),(j,fechar)=>{const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar};
    j.addEventListener('click',e=>{const x=e.target.closest('[data-x]');if(!x)return;const k=x.dataset.x;
      if(k==='nome'){abrirTec({tipo:'abc',tit:'Nome',valor:novo,alvo:x,ao:v=>{novo=v},ok:v=>{novo=(v||'').trim()||nome;redes()}});return}
      if(k==='jm'){if(x.dataset.m==='nova'){formJor(null,id=>{if(id&&jorDe(id))modo=id;redes()});return}modo=x.dataset.m;redes();return}
      if(k==='pt'){pt=x.dataset.m;redes();return}if(k==='pg'){pg=x.dataset.m;redes();return}
      if(k==='jh'){const hk=x.dataset.k;abrirTec({tipo:'hora',tit:JN[hk],valor:J[hk],alvo:x,ok:v=>{if(v&&v!=='-'){J[hk]=v;redes()}}});return}
      if(k==='c'){fechar();return}
      if(k==='s'){const n=(novo||'').trim()||nome;
        if(tipo==='fazenda'){const ok=min(J.ent)<min(J.almI)&&min(J.almI)<min(J.almF)&&min(J.almF)<min(J.sai)&&min(J.saiSab)>min(J.ent);if(modo==='own'&&!ok){toast('Confira os horários da jornada (em ordem)');return}
          const nj=modo==='own'?Object.assign({},J):null,nid=modo&&modo!=='own'?modo:'';if(JSON.stringify(nj)!==JSON.stringify(j0)||nid!==id0||pt!==pt0||pg!==pg0){const cs=vivos('cad').filter(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(nome));
            const ap=q=>{if(nj)q.jor=nj;else delete q.jor;if(nid)q.jorId=nid;else delete q.jorId;q.ponto=pt;q.pag=pg;return q};
            if(cs.length)cs.forEach(c=>salvarReg('cad',ap(Object.assign({},c))));else salvarReg('cad',ap({id:uid(),tipo:'fazenda',nome}))}}
        if(n===nome){fechar();render();return}
        if(vivos('cad').some(c=>c.tipo===tipo&&c.nome.toLowerCase()===n.toLowerCase()&&c.nome!==nome)){toast(`Já existe ${tipo==='fazenda'?'um local':'um setor'} com esse nome`);return}
        vivos('cad').filter(c=>c.tipo===tipo&&c.nome===nome).forEach(c=>salvarReg('cad',Object.assign({},c,{nome:n})));
        if(!vivos('cad').some(c=>c.tipo===tipo&&c.nome===n))salvarReg('cad',{id:uid(),tipo,nome:n});
        if(usados.length)salvarVarios('funcs',usados.map(f=>Object.assign({},f,{[campo]:n})));
        if(tipo==='fazenda'){const ps=vivos('cad').filter(c=>c.tipo==='perm'&&Array.isArray(c.fazendas)&&c.fazendas.some(x=>chaveFz(x)===chaveFz(nome)));if(ps.length)salvarVarios('cad',ps.map(c=>Object.assign({},c,{fazendas:c.fazendas.map(x=>chaveFz(x)===chaveFz(nome)?n:x)})))}
        fechar();render();return}
      if(k==='e'){if(usados.length){aviso('Não é possível excluir',`${esc(nome)} tem ${usados.length} funcionário(s). Altere ${tipo==='fazenda'?'o local':'o setor'} desses funcionários antes de excluir.`);return}
        confirmarExcluir(`Excluir ${esc(nome)}?`,()=>{vivos('cad').filter(c=>c.tipo===tipo&&c.nome===nome).forEach(c=>excluirReg('cad',c.id));fechar();render()})}
    })})}
/* extrato do funcionário: mês a mês, total do mês, descontos, total líquido, pagamento e o que passou para o mês seguinte */
/* extrato do funcionário: período (início e fim) com conta corrente (créditos, débitos e saldo) e a folha de cada mês */
function lancExtrato(f,x){const R=x.rec||{},mes=x.mes,fimM=diasDoMes(mes).slice(-1)[0],dFol=fimM>hoje()?hoje():fimM,L=[],cur=MESES[Number(mes.slice(5,7))-1].slice(0,3)+'/'+mes.slice(2,4);
  const add=(d,t,c,db,info)=>L.push({d,t,c:c||0,db:db||0,info});
  valesDe(f.id,mes).forEach(v=>add(v.data,`Vale – ${FORMAN[v.forma||'pix']}${v.obs?' · '+v.obs:''}`,0,v.valor||0));
  add(dFol,`Salário ${cur}${x.fechado?' (fechado)':''}${x.desc?` · ${x.desc} dia(s) descontado(s)`:''}`,x.salMes,0);
  if(x.valHE>0)add(dFol,`Horas extras ${cur} (${hmS(x.he)} h${x.destino==='parcial'?', parcial':''})`,x.valHE,0);
  if(x.valHE<0)add(dFol,`Horas a menos ${cur} (${hmS(x.he)} h${x.destino==='parcial'?', parcial':''})`,0,-x.valHE);
  if(x.bancoNovo)add(dFol,`Banco de horas ao fim de ${cur}: ${hmS(x.bancoNovo)} h`,0,0,true);
  listaAd(R).filter(o=>o.v>0).forEach(o=>add(dFol,`Adicional ${cur}${o.d?' – '+o.d:''}`,o.v,0));
  listaDe(R).filter(o=>o.v>0).forEach(o=>add(dFol,`Desconto ${cur}${o.d?' – '+o.d:''}`,0,o.v));if(x.inss)add(dFol,`INSS ${cur} (${inssPct(x)}%)`,0,x.inss);if(x.irrf)add(dFol,`IRRF ${cur}`,0,x.irrf);
  if(x.pago){add(R.dataPag||dFol,`Pagamento da folha ${cur} – ${FORMAN[R.forma||'pix']}`,0,x.valorPagoEf);
    const d=Math.round((x.receber-x.valorPagoEf)*100)/100;if(d&&R.difDest==='nao')add(R.dataPag||dFol,d>0?`Diferença da folha ${cur} considerada desconto`:`Pago a mais na folha ${cur} (não descontado)`,d<0?-d:0,d>0?d:0)}
  if(R.obs)add(dFol,'📝 '+R.obs,0,0,true);
  return L.sort((a,b)=>a.d.localeCompare(b.d))}
let EXT={};
function verExtrato(fid){const f=db.funcs[fid];if(!f)return;const iniF=mesDe(inicioFunc(fid)),atual=mesDe(hoje());
  if(EXT.fid!==fid)EXT={fid,ini:[iniF,atual.slice(0,4)+'-01'].sort()[1],fim:atual,ver:'conta'};
  const dados=()=>{const M=[];let m=iniF,n=0,saldo=0,saldoIni=0;while(m<=atual&&n<120){const x=acertoDe(f,m);if(x){const L=lancExtrato(f,x);if(m<EXT.ini)L.forEach(l=>saldoIni+=l.c-l.db);M.push({x,L})}m=somaMes(m,1);n++}
    return {M:M.filter(o=>o.x.mes>=EXT.ini&&o.x.mes<=EXT.fim),saldoIni}};
  const li=(t,v,c)=>`<div class="acLin"><span>${t}</span><b class="${c||''}">${v}</b></div>`;
  const nav=(k,t)=>`<div class="fLin"><span class="fLbl">${t}</span><button class="gSeta" data-q="${k}" data-n="-1">◀</button><div class="fCaixa"><div class="campo" style="justify-content:center"><span>${mesNome(EXT[k])}</span></div></div><button class="gSeta" data-q="${k}" data-n="1">▶</button></div>`;
  const html=()=>{const {M,saldoIni}=dados();let s=saldoIni,tc=0,td=0;const linhas=[];
    if(saldoIni)linhas.push(`<tr class="exSub"><td colspan="3">Saldo anterior</td><td class="c ${saldoIni<0?'neg':'pos'}">${brl(saldoIni)}</td></tr>`);
    M.forEach(({x,L})=>{linhas.push(`<tr class="grp"><td colspan="4">${mesNome(x.mes)} · ${x.pago?'✓ pago':'⏳ pendente'}</td></tr>`);
      L.forEach(l=>{if(l.info){linhas.push(`<tr class="exInfo"><td class="c">${dB(l.d).slice(0,5)}</td><td colspan="3">${esc(l.t)}</td></tr>`);return}s+=l.c-l.db;tc+=l.c;td+=l.db;
        linhas.push(`<tr><td class="c">${dB(l.d).slice(0,5)}</td><td>${esc(l.t)}</td><td class="c ${l.c?'pos':'neg'}">${l.c?'+'+brl(l.c):'−'+brl(l.db)}</td><td class="c ${Math.abs(s)<0.005?'':s<0?'neg':'pos'}">${brl(Math.abs(s)<0.005?0:s)}</td></tr>`)});
      linhas.push(`<tr class="exSub"><td colspan="3">Saldo ao fim de ${mesNome(x.mes)}${Math.abs(s)<0.005?'':s>0?' · a receber':' · adiantado'}</td><td class="c ${Math.abs(s)<0.005?'':s<0?'neg':'pos'}">${brl(Math.abs(s)<0.005?0:s)}</td></tr>`)});
    const ult=M.length?M[M.length-1].x:null;
    const cards=M.slice().reverse().map(({x})=>{const R=x.rec||{},V=valesDe(fid,x.mes),totMes=x.salPag+x.valHE+x.grat+Math.max(0,x.saldoAnt);
      return `<div class="quadro"><div class="acLin"><span class="rot" style="margin:0">${mesNome(x.mes)}</span><b class="${x.pago?'pos':''}">${x.pago?'✓ Pago':'⏳ Pendente'}</b></div>
        ${li('Total do mês',rs(totMes))}${li('Descontos',(x.vales+x.outDesc+Math.max(0,-x.saldoAnt))?'− '+rs(x.vales+x.outDesc+Math.max(0,-x.saldoAnt)):rs(0),'neg')}${li('<b>Total líquido</b>',rs(x.receber))}${x.pago?li(`Pago ${dB(R.dataPag||'').slice(0,5)} – ${FORMAN[R.forma||'pix']}`,rs(x.valorPagoEf),'pos'):''}
        <div class="acBts"><button class="verde" data-q="foto" data-m="${x.mes}">🖼 Foto da folha</button></div></div>`}).join('');
    return `<div class="acJan"><h3>Extrato · ${esc(f.nome)}</h3><p class="note">${esc(fzC(f))} · ${esc(st(f))} · salário líquido ${rs(f.sal||0)}${!marcaPonto(f)?' · salário fixo/diária':''}</p>
      <div class="filtros exFil">${nav('ini','Início')}${nav('fim','Fim')}</div>
      <div class="chips chHoras"><button data-q="ver" data-v="conta" class="${EXT.ver==='conta'?'sel':''}">📒 Conta corrente</button><button data-q="ver" data-v="folhas" class="${EXT.ver==='folhas'?'sel':''}">🧾 Folhas do período</button></div>
      <div class="quadro">${li('Créditos no período','+ '+rs(tc),'pos')}${li('Débitos no período (vales, descontos e pagamentos)','− '+rs(td),'neg')}${li('<b>Saldo atual</b>',rs(s),s<0?'neg':s>0?'pos':'')}${ult&&ult.he?li('Banco de horas (até hoje)',hmS(ult.he)+' h',ult.he<0?'neg':'pos'):''}</div>
      ${EXT.ver==='conta'?(M.length?`<div class="tablebox"><table class="tEx"><thead><tr><th class="c">Data</th><th>Descrição</th><th class="c">Valor</th><th class="c">Saldo</th></tr></thead><tbody>${linhas.join('')}</tbody></table></div>
        <p class="note">Valor + (verde): o que o funcionário tem a receber (salário, horas, adicionais). Valor − (vermelho): vales, descontos e pagamentos. Saldo positivo = a receber pelo funcionário; negativo = adiantado.</p>`:'<div class="vazioMsg">Sem lançamentos no período.</div>'):(cards||'<div class="vazioMsg">Sem folhas no período.</div>')}
      <div class="acBts4 ex"><button class="azul" data-q="fotoEx">🖼 Foto do extrato</button><button class="verd" data-q="c">Fechar</button></div></div>`};
  janela(html(),(j,fq)=>{const redes=()=>{const sc=j.scrollTop;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq;j.scrollTop=sc};
    j.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(!b)return;const q=b.dataset.q;
      if(q==='c'){fq();return}
      if(q==='ini'||q==='fim'){let v=somaMes(EXT[q],Number(b.dataset.n));if(v<iniF)v=iniF;if(v>atual)v=atual;EXT[q]=v;if(EXT.ini>EXT.fim){if(q==='ini')EXT.fim=EXT.ini;else EXT.ini=EXT.fim}redes();return}
      if(q==='ver'){EXT.ver=b.dataset.v;redes();return}
      if(q==='foto'){const x=acertoDe(f,b.dataset.m);if(x)fotoAcerto(x);return}
      if(q==='fotoEx'){const {M,saldoIni}=dados();let s=saldoIni;const lin=[],cor=[],VERM='#c62828',VERDE='#2e7d32';
        if(saldoIni){lin.push(['','Saldo anterior','','',brl(saldoIni)]);cor.push([])}
        M.forEach(({x,L})=>{lin.push(['',`${mesNome(x.mes).toUpperCase()} · ${x.pago?'pago':'pendente'}`,'','','']);cor.push(['','#11253d']);
          L.forEach(l=>{if(l.info){lin.push([dB(l.d).slice(0,5),l.t,'','','']);cor.push(['','#5d6b7a']);return}s+=l.c-l.db;lin.push([dB(l.d).slice(0,5),l.t,l.c?brl(l.c):'',l.db?brl(l.db):'',brl(Math.abs(s)<0.005?0:s)]);cor.push([null,null,VERDE,VERM,s<-0.004?VERM:VERDE])})});
        enviarImg(`Extrato · ${f.nome}`,[{cab:`${mesNome(EXT.ini)} a ${mesNome(EXT.fim)} · ${fzC(f)} · ${st(f)}`,cols:[['Data',90,'c'],['Descrição',430,'l'],['Crédito',140,'c'],['Débito',140,'c'],['Saldo',150,'c']],linhas:lin,cores:cor,total:['','SALDO ATUAL','','',brl(s)]}],`Extrato ${f.nome}`);return}
    })})}
function formFunc(id){
  const ult=ler('rp_ultSetor',''),ultF0=ler('rp_ultFaz',''),ultF=fazendas().find(z=>z===ultF0)||fazendas().find(z=>chaveFz(z)===chaveFz(ultF0))||'';
  const f=Object.assign({id:uid(),nome:'',fazenda:ultF,setor:ult,ativo:true,criado:hoje()},id?db.funcs[id]:{});let ptMan=!!id;if(!id)aplicaPontoLocal(f,f.fazenda);
  const html=()=>`<h3>${id?'Editar funcionário':'Novo funcionário'}</h3>
    <div><span class="rot">Nome</span><button class="campo" data-tec="1" data-j="nome">${f.nome?esc(f.nome):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div><span class="rot">Nome completo (opcional · sai na folha de pagamento)</span><button class="campo" data-tec="1" data-j="nomeC">${f.nomeCompleto?esc(f.nomeCompleto):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div><span class="rot">CPF (opcional)</span><button class="campo" data-tec="1" data-j="cpf">${f.cpf?esc(f.cpf):'<span class="vazio">000.000.000-00</span>'}</button></div>
    <div class="g2"><div><span class="rot">Local</span><div class="fCaixa" data-f="jFaz"><button class="campo" data-j="fazenda">${f.fazenda?esc(f.fazenda):'<span class="vazio">Escolha</span>'}<span>▾</span></button></div></div>
    <div><span class="rot">Setor</span><div class="fCaixa" data-f="jSetor"><button class="campo" data-j="setor">${f.setor?esc(f.setor):'<span class="vazio">Escolha</span>'}<span>▾</span></button></div></div></div>
    ${perfil==='gest'?`<div><span class="rot">Tipo de pagamento</span><div class="chips"><button data-j="tp0" class="${f.tipoPag!=='diaria'?'sel':''}">💵 Salário mensal</button><button data-j="tp1" class="${f.tipoPag==='diaria'?'sel':''}">📅 Diarista</button></div></div>
    <div class="${id?'g2':''}">${f.tipoPag==='diaria'?`<div><span class="rot">Valor da diária</span><button class="campo" data-tec="1" data-j="diaria">${f.diaria?rs(f.diaria):'<span class="vazio">R$ 0,00</span>'}</button></div>`:`<div><span class="rot">${descInss(f)?'Salário bruto (mensal)':'Salário (mensal)'}</span><button class="campo" data-tec="1" data-j="sal">${f.sal?rs(f.sal):'<span class="vazio">R$ 0,00</span>'}</button></div>`}${id?`<div><span class="rot">Folhas e pagamentos</span><button class="campo" data-j="extrato" style="justify-content:center"><b>📄 Extrato</b></button></div>`:''}</div>`:''}
    ${perfil==='gest'?`<div><span class="rot">INSS</span><div class="chips"><button data-j="in1" class="${descInss(f)?'sel':''}">✓ Desconta INSS</button><button data-j="in0" class="${descInss(f)?'':'sel'}">✕ Não desconta</button></div><p class="note" style="margin:4px 0 0">Desconta INSS: na folha mensal entra o desconto do INSS pela tabela do ano, calculado sobre o salário do mês.</p></div>`:''}
    <div><span class="rot">Ponto/Fixo</span><div class="ptTres pt2"><button data-j="pt1" class="${f.ponto!==false?'sel':''}">🕐 Registro de ponto</button><button data-j="pt0" class="${f.ponto===false?'sel':''}">💼 Salário fixo</button></div><p class="note" style="margin:4px 0 0">Salário fixo: no Registro marca só Dia completo, Meio dia ou Faltou; na folha mensal entra o salário fixo (ou as diárias trabalhadas, se for diarista), sem horas e sem jornada.</p></div>
    ${f.ponto!==false?`<div class="quadro"><span class="rot">Jornada de trabalho</span><div class="chips"><button data-j="es0" class="${f.escala||jorDe(f.jorId)||escJor(f.jorId)?'':'sel'}">🏡 Jornada do local</button>${jornadas().map(c=>`<button data-j="jsel" data-id="${c.id}" class="${f.jorId===c.id&&(c.esc||!f.escala)?'sel':''}">${c.esc?'🌙':'🕐'} ${esc(c.nome)}</button>`).join('')}<button data-j="es1" class="${f.escala&&!escJor(f.jorId)?'sel':''}">🌙 Escala / vigia própria</button><button data-j="jnova">＋ Nova jornada</button></div>
      ${!f.escala&&!escJor(f.jorId)?`<p class="note" style="margin:4px 0 0">${jorDe(f.jorId)?jorTxt(jorDe(f.jorId)):'Jornada do local'+(fz(f)?' '+esc(fz(f)):'')+((c=>c&&jorDe(c.jorId)?' ('+esc(db.cad[c.jorId].nome)+')':'')(vivos('cad').find(c=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(fz(f))&&c.jorId)))+': '+jorTxt(jorLocal(fz(f))||cfg())+'. Para este funcionário usar outra, toque na jornada acima.'}</p>`:''}
      ${escJor(f.jorId)?`<p class="note" style="margin:4px 0 0">Escala ${escJor(f.jorId).ent} às ${escJor(f.jorId).sai} (cadastro de Jornadas). Bate só a entrada e a saída, sem almoço.</p>`:''}${f.escala&&!escJor(f.jorId)?`<div class="g2"><div><span class="rot">Entrada</span><button class="campo" data-tec="1" data-j="esH" data-k="ent">${f.escala.ent}</button></div><div><span class="rot">Saída</span><button class="campo" data-tec="1" data-j="esH" data-k="sai">${f.escala.sai}</button></div></div>
      <p class="note" style="margin:4px 0 0">Bate só a entrada e a saída, sem almoço. Não há dia fixo de trabalho (dia sem ponto não é falta): vale o total de horas trabalhadas no mês. A saída da madrugada fica no dia da entrada.</p>`:''}</div>`:''}
    ${f.ponto===false?`<div><span class="rot">Lançamento dos dias</span><div class="chips"><button data-j="au1" class="${autoLig(f)?'sel':''}">✓ Marcar trabalhado automaticamente</button><button data-j="au0" class="${autoLig(f)?'':'sel'}">✋ Lançar manualmente</button></div><p class="note" style="margin:4px 0 0">Automático: todo dia conta como trabalhado (segunda a sexta dia completo, sábado meio dia; domingo e feriado não). No fim do mês, na Folha mensal, altera-se só os dias diferentes.</p></div>`:''}
    <div><span class="rot">Falta conta como</span><div class="chips"><button data-j="fb0" class="${f.faltaBanco?'':'sel'}">❌ Falta (desconta o dia)</button><button data-j="fb1" class="${f.faltaBanco?'sel':''}">🏦 Banco de horas</button></div><p class="note" style="margin:4px 0 0">Banco de horas: até 31/12/2026, cada falta (lançada ou dia em branco, inclusive a 3ª folga da semana) não desconta o salário; tira as horas do dia do banco de horas. A partir de 01/01/2027 a falta desconta o dia (e o DSR, conforme a opção abaixo).</p></div>
    ${!escDe(f.id)?`<div><span class="rot">Falta na semana</span><div class="chips"><button data-j="df0" class="${descFolgaDe(f)?'':'sel'}">❌ Desconta só o dia da falta</button><button data-j="df1" class="${descFolgaDe(f)?'sel':''}">❌❌ Desconta o dia + 1 folga remunerada</button></div><p class="note" style="margin:4px 0 0">Na semana (segunda a domingo) em que houver falta, desconta também 1 dia da folga remunerada. Na escala 5x2, a falta é o 3º dia sem ponto da semana. Vale a partir de 21/12/2026; antes disso nada muda.</p></div>`:''}
    ${f.bancoIniMes?`<div><span class="rot">Saldo inicial do banco de horas</span><p class="note" style="margin:2px 0 0"><b class="${(f.bancoIni||0)<0?'neg':'pos'}">${hmS(f.bancoIni||0)} h</b> em 01/${f.bancoIniMes.slice(5)}/${f.bancoIniMes.slice(0,4)} (trazido do sistema antigo)</p></div>`:''}
    <div><span class="rot">Aviso de ponto pendente</span><div class="chips"><button data-j="av1" class="${f.avisar!==false?'sel':''}">🔔 Avisar</button><button data-j="av0" class="${f.avisar===false?'sel':''}">🔕 Não avisar</button></div><p class="note" style="margin:4px 0 0">Não avisar: este funcionário fica fora dos avisos de ponto não lançado (18h, 19h, 20h e do dia anterior ao abrir o app).</p></div>
    <div><span class="rot">Situação</span><div class="chips"><button data-j="at" class="${f.ativo!==false?'sel':''}">Ativo</button><button data-j="in" class="${f.ativo===false?'sel':''}">Inativo</button></div>${f.ativo===false?`<div class="quadro" style="margin-top:6px"><span class="rot">Saiu do quadro em (último dia trabalhado)</span><label class="campo dataBox" style="justify-content:center"><span>${f.saida?SEM[dow(f.saida)]+' '+dB(f.saida):'Informe a data'}</span><input type="date" id="jSaida" value="${f.saida||''}"></label>
      <p class="note">Depois dessa data ele não aparece mais para bater ponto e não conta falta, folga nem desconto. A folha do mês da saída fica em aberto na Folha mensal para fazer o acerto final.</p></div>`:''}</div>
    <div class="jBtns"><button data-j="c">Cancelar</button><button class="primary" data-j="s">Salvar</button>${id?'<button class="vermelho" data-j="x">Excluir</button>':''}</div>`;
  janela(html(),(j,fechar)=>{
    const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar};
    j.addEventListener('change',e=>{if(e.target.id==='jEscIni'&&e.target.value&&f.escala){f.escala=Object.assign({},f.escala,{ini:e.target.value});redes()}if(e.target.id==='jSaida'&&e.target.value){f.saida=e.target.value;redes()}});
    j.addEventListener('click',e=>{const b=e.target.closest('[data-j]');if(!b||e.target.closest('.lista'))return;const k=b.dataset.j;
      if(k==='cpf'){cpfTec(f,b,v=>{f.cpf=v;redes()});return}
      if(k==='nomeC')abrirTec({tipo:'abc',tit:'Nome completo do funcionário',valor:f.nomeCompleto||'',alvo:b,ao:v=>{f.nomeCompleto=v;b.innerHTML=v?esc(v):'<span class="vazio">Toque para digitar</span>'},ok:v=>{f.nomeCompleto=(v||'').trim().toUpperCase();redes()}});
      if(k==='nome')abrirTec({tipo:'abc',tit:'Nome do funcionário',valor:f.nome,alvo:b,ao:v=>{f.nome=v;b.innerHTML=v?esc(v):'<span class="vazio">Toque para digitar</span>'},ok:v=>{f.nome=v;redes()}});
      if(k==='fazenda'){const O=[['','(em branco)'],...ops(fazendas().filter(s=>s!=='Sem fazenda'))];O.push(['__novo','＋ Novo local…']);
        abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:f.fazenda,muda:v=>{if(v==='__novo'){novoCad('fazenda',n=>{f.fazenda=n;if(!ptMan)aplicaPontoLocal(f,n);redes()});return}f.fazenda=v;if(!ptMan)aplicaPontoLocal(f,v);redes()}})}
      if(k==='setor'){const ops=[['','(em branco)'],...setores().filter(s=>s!=='Sem setor').map(s=>[s,s])];ops.push(['__novo','＋ Novo setor…']);
        abrirLista({alvo:b.closest('.fCaixa'),ops,sel:f.setor,muda:v=>{if(v==='__novo'){novoCad('setor',n=>{f.setor=n;redes()});return}f.setor=v;redes()}})}
      if(k==='tp0'){f.tipoPag='mensal';redes();return}if(k==='tp1'){f.tipoPag='diaria';redes();return}
      if(k==='diaria'){abrirTec({tipo:'num',moeda:true,tit:'Valor da diária (R$)',valor:f.diaria||0,alvo:b,ok:v=>{f.diaria=v;redes()}});return}
      if(k==='sal'){abrirTec({tipo:'num',moeda:true,tit:'Salário líquido (R$)',valor:f.sal||0,alvo:b,ok:v=>{f.sal=v;redes()}});return}
      if(k==='extrato'){verExtrato(f.id);return}
      if(k==='es0'){f.escala=null;delete f.jorId;redes();return}if(k==='es1'){f.escala=f.escala||{tipo:'12x36',ent:'18:00',sai:'06:00'};delete f.jorId;redes();return}
      if(k==='jsel'){const ej=escJor(b.dataset.id);f.jorId=b.dataset.id;f.escala=ej?Object.assign({tipo:'12x36'},f.escala||{},{ent:ej.ent,sai:ej.sai}):null;redes();return}if(k==='jnova'){formJor(null,id=>{if(id){const ej=escJor(id);f.jorId=id;f.escala=ej?Object.assign({tipo:'12x36'},f.escala||{},{ent:ej.ent,sai:ej.sai}):null}redes()});return}
      if(k==='esH'){const hk=b.dataset.k;abrirTec({tipo:'hora',tit:hk==='ent'?'Entrada da escala':'Saída da escala',valor:f.escala[hk],alvo:b,ok:v=>{if(v&&v!=='-'){f.escala=Object.assign({},f.escala,{[hk]:v});redes()}}});return}
      if(k==='in1'){f.descINSS=true;redes();return}if(k==='in0'){f.descINSS=false;redes();return}
      if(k==='pt1'){f.ponto=true;ptMan=true;redes()}if(k==='pt0'){f.ponto=false;ptMan=true;redes()}
      if(k==='au1'){f.autoTrab=true;if(!f.autoIni)f.autoIni=hoje().slice(0,8)+'01';redes()}if(k==='au0'){f.autoTrab=false;redes()}
      if(k==='av1'){f.avisar=true;redes()}if(k==='av0'){f.avisar=false;redes()}if(k==='fb1'){f.faltaBanco=true;redes()}if(k==='df0'){f.descFolga=false;redes()}if(k==='df1'){f.descFolga=true;redes()}if(k==='fb0'){f.faltaBanco=false;redes()}
      if(k==='at'){f.ativo=true;delete f.saida;redes()}if(k==='in'){f.ativo=false;if(!f.saida)f.saida=hoje();redes()}
      if(k==='c')fechar();
      if(k==='s'){f.nome=f.nome.trim();if(!f.nome){toast('Informe o nome');return}
        if(funcs().some(x=>x.id!==f.id&&x.nome.toLowerCase()===f.nome.toLowerCase())){toast('Já existe um funcionário com esse nome');return}
        gravar('rp_ultSetor',f.setor);gravar('rp_ultFaz',f.fazenda);salvarReg('funcs',f);[D,RE,FU].forEach(o=>{if(o.setores)o.setores.add(st(f));if(o.fazendas)o.fazendas.add(fz(f))});if(RE.funcs)RE.funcs.add(f.id);fechar();render()}
      if(k==='x'){const P=vivos('pontos').filter(p=>p.func===f.id),V=vivos('vales').filter(v=>v.func===f.id),C=vivos('cad').filter(c=>c.tipo==='conf'&&c.func===f.id);
        const qt=[P.length?`${P.length} registro(s) de ponto`:'',V.length?`${V.length} vale(s)`:''].filter(Boolean).join(' e ');
        confirmarExcluir(`Excluir <b>${esc(f.nome)}</b>?${qt?` Ele tem ${qt}.`:''} Para só tirar da lista do dia, use "Inativo".`,()=>{
          /* segunda confirmação: apaga o funcionário e todos os dados dele */
          perguntar('Excluir mesmo?',`Esta ação exclui <b>${esc(f.nome)}</b> e <b>todos os dados dele</b>${qt?` (${qt})`:''}: pontos, vales e conferências. Não dá para desfazer.`,'Sim, excluir tudo','#c62828',()=>{
            const ag=agora(),apaga=L=>L.map(r=>Object.assign({},r,{del:true}));
            if(P.length)salvarVarios('pontos',apaga(P));if(V.length)salvarVarios('vales',apaga(V));if(C.length)salvarVarios('cad',apaga(C));
            excluirReg('funcs',f.id);fechar();render()})})}
    });
  });
}

/* ---------- Feriados ---------- */
const FE={ano:hoje().slice(0,4)};
RENDER.gfer=()=>{const L=vivos('feriados').filter(f=>f.data.startsWith(FE.ano)).sort((a,b)=>a.data.localeCompare(b.data));
  return `<section class="panel"><div class="filtros"><div class="fLin"><span class="fLbl">Ano</span><button class="gSeta" data-a="aPasso" data-n="-1">◀</button><div class="fCaixa"><div class="campo" style="justify-content:center">${FE.ano}</div></div><button class="gSeta" data-a="aPasso" data-n="1">▶</button></div></div>
    <button class="verde" data-a="novoFer">＋ Novo feriado</button>
    <p class="note">Em feriado não há jornada: todas as horas trabalhadas contam como extras de domingo/feriado. Vale para todos os funcionários.</p>
    ${L.length?`<div class="tablebox"><table><thead><tr><th class="c">Data</th><th class="c">Dia</th><th>Feriado</th></tr></thead><tbody>${L.map(f=>`<tr data-a="edFer" data-d="${f.data}" style="cursor:pointer"><td class="c"><b>${dB(f.data)}</b></td><td class="c">${SEM[dow(f.data)]}</td><td>${esc(f.nome)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="vazioMsg">Nenhum feriado neste ano.</div>'}</section>`};
async function acaoFer(a,b){
  if(a==='aPasso'){FE.ano=String(Number(FE.ano)+Number(b.dataset.n));render();return}
  if(a==='edFer'&&!await liberarEdicao())return;
  const ed=a==='edFer'?db.feriados[b.dataset.d]:null;const f={data:ed?ed.data:hoje(),nome:ed?ed.nome:''};
  const html=()=>`<h3>${ed?'Editar feriado':'Novo feriado'}</h3>
    <div><span class="rot">Data</span><label class="campo dataBox" style="justify-content:center">${dB(f.data)} (${SEM[dow(f.data)]})<input type="date" id="jData" value="${f.data}" ${ed?'disabled':''}></label></div>
    <div><span class="rot">Nome</span><button class="campo" data-tec="1" data-j="nome">${f.nome?esc(f.nome):'<span class="vazio">Toque para digitar</span>'}</button></div>
    <div class="jBtns"><button data-j="c">Cancelar</button><button class="primary" data-j="s">Salvar</button>${ed?'<button class="vermelho" data-j="x">Excluir</button>':''}</div>`;
  janela(html(),(j,fechar)=>{const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar;liga()};
    const liga=()=>{const d=j.querySelector('#jData');if(d)d.onchange=()=>{if(d.value){f.data=d.value;redes()}}};liga();
    j.addEventListener('click',e=>{const b=e.target.closest('[data-j]');if(!b)return;const k=b.dataset.j;
      if(k==='nome')abrirTec({tipo:'abc',tit:'Nome do feriado',valor:f.nome,alvo:b,ao:v=>f.nome=v,ok:v=>{f.nome=v;redes()}});
      if(k==='c')fechar();
      if(k==='s'){if(!f.nome.trim()){toast('Informe o nome');return}salvarReg('feriados',{id:f.data,data:f.data,nome:f.nome.trim()});FE.ano=f.data.slice(0,4);fechar();render()}
      if(k==='x')confirmarExcluir(`Excluir o feriado de ${dB(f.data)}?`,()=>{excluirReg('feriados',f.data);fechar();render()});});});
}

/* ---------- Configurações ---------- */
RENDER.gcfg=()=>{const np=pendentes().length;return `<div class="gTiles">
  <button data-ir="gusu" style="--c:#2e5e8c"><span class="gIc">👤</span><span>Usuários${np?` <em class="bdg">${np}</em>`:''}</span></button>
  <button data-ir="ghor" style="--c:#b3261e"><span class="gIc">🚫</span><span>Faltas</span></button>
  <button data-ir="gsen" style="--c:#c25e00"><span class="gIc">🔑</span><span>Senhas</span></button>
  <button data-ir="gbak" style="--c:#3b444b"><span class="gIc">💾</span><span>Backup</span></button></div>`};
RENDER.gjpad=()=>{const c=cfg(),hc=(k,t)=>`<div><span class="rot">${t}</span><button class="campo" style="justify-content:center" data-tec="1" data-a="cfgH" data-k="${k}">${c[k]}</button></div>`;
  return `<section class="panel"><h2>Jornada padrão</h2>
    <div><span class="rot">Nome da jornada</span><button class="campo" data-tec="1" data-a="cfgJN">${esc(jorPadNome())}</button></div>
    <div class="g2">${hc('ent','Entrada')}${hc('sai','Saída')}${hc('almI','Almoço início')}${hc('almF','Almoço fim')}</div>
    <p class="note">Jornada: ${hm(jornada(hoje()))} por dia, todos os dias (escala 5x2); feriado sem jornada.</p></section>`};
RENDER.ghor=()=>{const c=cfg();
  return `<section class="panel"><h2>Falta na folha mensal</h2><div class="chips"><button data-a="cfgDSR" data-v="0" class="${c.descDSR!==true?'sel':''}">Só o dia da falta</button><button data-a="cfgDSR" data-v="1" class="${c.descDSR===true?'sel':''}">Dia + DSR e feriado da semana</button></div>
    <p class="note">Só o dia da falta: desconta apenas o dia que faltou (dia completo). Dia + DSR e feriado: desconta também o DSR e o feriado da semana (Lei 605/49). Vale para o mês atual e para os meses com folha ainda não paga; folha já paga fica como foi fechada. Esta é a regra padrão; quando o cadastro do funcionário tem a escolha "Falta na semana", vale a do cadastro.</p></section>
   <section class="panel"><h2>Dia em branco</h2><div class="chips"><button data-a="cfgBF" data-v="1" class="${c.brancoFalta!==false?'sel':''}">Vira falta</button><button data-a="cfgBF" data-v="0" class="${c.brancoFalta===false?'sel':''}">Fica em branco</button></div>
    <p class="note">Vira falta: o dia útil (segunda a sábado, fora feriado) que passar com tudo em branco, sem entrada, saída, almoço nem situação, conta como falta automática na folha, nas horas extras, na folha mensal e na conferência. O dia de hoje vira falta às 18h, se até lá não tiver nada preenchido. Depois disso ainda dá para lançar: pelo Registro de Ponto no mesmo dia ou no dia seguinte, e pela Gestão a qualquer momento; lançando, a falta automática some. Se tiver só a entrada ou só a saída, continua como dia em branco para conferir.</p></section>`};
RENDER.gsen=()=>{const c=cfg();return `<section class="panel"><h2>Senhas</h2><div class="g2">
    <div><span class="rot">Registro de Ponto</span><button class="campo" data-tec="1" data-a="cfgS" data-k="sReg">${esc(c.sReg)}</button></div>
    <div><span class="rot">Gestão (ver)</span><button class="campo" data-tec="1" data-a="cfgS" data-k="sGest">${esc(c.sGest)}</button></div>
    <div><span class="rot">Editar / ajustar</span><button class="campo" data-tec="1" data-a="cfgS" data-k="sEdit">${esc(c.sEdit)}</button></div></div></section>`};
RENDER.gbak=()=>`<section class="panel"><h2>Nuvem (Google Script)</h2>
    <div><span class="rot">Link do Google Script (/exec)</span><button class="campo" data-tec="1" data-a="cfgApi" style="font-size:.8rem;word-break:break-all">${apiUrl()?esc(apiUrl()):'<span class="vazio">Toque para colar o link</span>'}</button></div>
    <p class="note">${fila.length?`${fila.length} registro(s) aguardando envio.`:'Tudo enviado.'}</p>
    <div class="row"><button data-a="sinc"><svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Sincronizar agora</button><button data-a="backup">💾 Backup manual</button></div>
    <p class="note">O backup automático é feito todo dia de madrugada na pasta do Google Drive.</p></section>`;
/* v128: filtros de Usuários (tipo de aparelho e situação) */
const UF={tipos:null,sits:null,noms:null};const UF_SITS=[['lib','Liberado'],['pend','Aguardando liberação'],['inat','Inativo']];const ufSit=x=>acessoDe(x.id).inativo?'inat':pendentes().includes(x)?'pend':'lib';
const ufTipos=()=>[...new Set(vivos('aparelhos').map(x=>x.tipo||'Sem tipo'))].sort();
const ufTxt=(s,ops)=>!s?'Todos':s.size===1?esc((ops.find(o=>s.has(o[0]))||['',''])[1]):s.size+' marcados';
document.addEventListener('click',e=>{const b=e.target.closest('[data-uf]');if(!b||tela!=='gusu'||b.dataset.uf==='ed')return;const k=b.dataset.uf;
  const ops=k==='tipo'?ufTipos().map(t=>[t,t]):k==='nome'?vivos('aparelhos').slice().sort((x,y)=>String(x.nome||'').localeCompare(String(y.nome||''),'pt',{sensitivity:'base'})).map(x=>[x.id,(x.nome||'')+' · '+(x.tipo||'')]):UF_SITS,cur=k==='tipo'?UF.tipos:k==='nome'?UF.noms:UF.sits;
  abrirLista({alvo:b.closest('.fCaixa'),multi:true,ops,sel:cur||new Set(ops.map(o=>o[0])),muda:s=>{const v=s.size===ops.length?null:new Set(s);if(k==='tipo')UF.tipos=v;else if(k==='nome')UF.noms=v;else UF.sits=v;renderManter()}})});
RENDER.gusu=()=>{const ap=vivos('aparelhos').filter(x=>(!UF.noms||UF.noms.has(x.id))&&(!UF.tipos||UF.tipos.has(x.tipo||'Sem tipo'))&&(!UF.sits||UF.sits.has(ufSit(x)))).sort((x,y)=>String(x.nome||'').localeCompare(String(y.nome||''),'pt',{sensitivity:'base'})||String(y.ultimo||'').localeCompare(String(x.ultimo||'')));
  const tOps=ufTipos().map(t=>[t,t]),ed=!!UF.ed,o=UF.ord||{k:'nome',d:1};
  const val=x=>{const c=acessoDe(x.id),pp=db.cad['perm-'+x.id],pv=pp&&!pp.del?pp:null;return {nome:String(x.nome||'').toLowerCase(),ativo:c.inativo?0:1,reg:(pv?(pv.reg!==undefined?!!pv.reg:true):c.reg)?1:0,gest:(pv?(pv.gest!==undefined?!!pv.gest:!pv.soReg):c.gest)?1:0,ver:pv&&pv.ver?1:0,pess:pv&&Array.isArray(pv.pess)?pv.pess.length:0,avis:pv&&pv.avisar?1:0,fixo:pv&&pv.fixo?1:0,ult:String(x.ultimo||'')}[o.k]};
  if(o.k!=='nome'||o.d<0)ap.sort((x,y)=>{const a1=val(x),b1=val(y);return (a1<b1?-1:a1>b1?1:0)*o.d||String(x.nome||'').localeCompare(String(y.nome||''),'pt',{sensitivity:'base'})});
  const thU=(t,k,c)=>`<th class="${c||''} ${o.k===k?'ord':''}" data-uo="${k}" style="cursor:pointer"><span class="sa">${o.k===k?(o.d>0?'▲':'▼'):'⇅'}</span>${t}</th>`;
  const cel=(id,k,on,txt)=>ed?`<td class="c"><button class="uCk ${on?'on':'off'}" data-ue="${k}" data-d="${id}">${on?(txt||'✓'):'✕'}</button></td>`:`<td class="c">${on?`<span class="uOn">${txt||'✓'}</span>`:'<span class="uOff">✕</span>'}</td>`;
  const nOps=vivos('aparelhos').slice().sort((x,y)=>String(x.nome||'').localeCompare(String(y.nome||''),'pt',{sensitivity:'base'})).map(x=>[x.id,(x.nome||'')+' · '+(x.tipo||'')]);
  return `<section class="panel"><div class="filtros">${filtroHtml('nome','Nome',ufTxt(UF.noms,nOps))}${filtroHtml('tipo','Tipo de aparelho',ufTxt(UF.tipos,tOps))}${filtroHtml('sit','Situação',ufTxt(UF.sits,UF_SITS))}</div>
    ${ed?`<button class="verde uEdBt" data-uf="ed">🔒 Concluir edição</button>`:`<button class="amarelo uEdBt" data-uf="ed">✏️ Editar</button>`}
    ${ap.length?`<div class="tablebox"><table class="tFa tUsu"><thead><tr>${thU('Usuário','nome')}${thU('Ativo','ativo','c')}${thU('🗓️<br>Registro','reg','c')}${thU('📊<br>Gestão','gest','c')}${thU('👁️<br>Visualizar','ver','c')}${thU('⏱️<br>Pessoal','pess','c')}${thU('🔔<br>Aviso','avis','c')}${thU('📍<br>Fixo sem GPS','fixo','c')}${thU('🕓<br>Últ. uso','ult','c')}</tr></thead><tbody>
    ${ap.map(x=>{const c=acessoDe(x.id),pp=db.cad['perm-'+x.id],pv=pp&&!pp.del?pp:null,pend=!c.inativo&&!c.reg&&!c.gest&&!c.ver&&!c.pess.length,
      reg=pv?(pv.reg!==undefined?!!pv.reg:true):c.reg,gest=pv?(pv.gest!==undefined?!!pv.gest:!pv.soReg):c.gest,nP=pv&&Array.isArray(pv.pess)?pv.pess.length:0,nFz=String(pv&&Array.isArray(pv.fazendas)?pv.fazendas.length:todasFazendas().length);
      return `<tr class="${pend?'lnPend uPendL':''}" style="${c.inativo?'opacity:.6':''}"><td class="uNome" data-a="perm" data-d="${x.id}"><b><span class="fjkOn" data-on="${esc(x.id)}" data-sis="funcionarios"></span>${esc(x.nome)}</b><small>${esc(x.tipo||'')}${disp&&x.id===disp.id?' · este':''}</small>${pend?`<small class="neg">Aguardando liberação</small>${gemeoAp(x.id)?'<small class="pos">Mesmo aparelho já liberado: toque para copiar</small>':''}`:''}</td>
        ${cel(x.id,'ativo',!c.inativo)}${cel(x.id,'reg',reg,nFz)}${cel(x.id,'gest',gest,nFz)}${cel(x.id,'ver',!!(pv&&pv.ver),nFz)}<td class="c">${ed?`<button class="uCk uPess ${nP?'on':'off'}" data-ue="pess" data-d="${x.id}">${nP||'✕'}</button>`:nP?`<span class="uOn">${nP}</span>`:'<span class="uOff">✕</span>'}</td>${cel(x.id,'avis',!!(pv&&pv.avisar),nFz)}${cel(x.id,'fixo',!!(pv&&pv.fixo))}<td class="c uUlt">${(u=>u&&!isNaN(u)?`${pad(u.getDate())}/${pad(u.getMonth()+1)}/${String(u.getFullYear()).slice(2)}<small>${pad(u.getHours())}:${pad(u.getMinutes())}</small>`:'—')(x.ultimo?new Date(x.ultimo):null)}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="note">Nenhum aparelho com esses filtros.</p>'}
    <p class="note">${ed?'Toque nos quadrados para marcar. O número é a quantidade de locais (Registro, Gestão e Aviso) ou de funcionários (Pessoal); toque nele para ver ou alterar (desmarcando todos e salvando, tira o acesso). Toque no nome para abrir o cadastro completo. 📍 Fixo sem GPS: aparelho que fica no local (ex.: tablet do escritório) e não tem GPS; o ponto é registrado sem pedir a localização e sem aviso para conferir.':'Toque no nome para abrir o cadastro completo do aparelho.'}</p>
    <button data-a="meuDisp">✏️ Alterar a identificação deste aparelho</button></section>`};
/* v131: edição rápida em Usuários (quadrados de marcar em cada aparelho) */
function salvaPermRapida(id,k){const pp=db.cad['perm-'+id],pv=pp&&!pp.del?pp:null,c=acessoDe(id);
  const r=Object.assign({id:'perm-'+id,tipo:'perm',disp:id,fazendas:null},pv||{},{reg:pv?(pv.reg!==undefined?!!pv.reg:true):c.reg,gest:pv?(pv.gest!==undefined?!!pv.gest:!pv.soReg):c.gest});delete r.del;delete r.soReg;
  if(k==='reg')r.reg=!r.reg;if(k==='gest')r.gest=!r.gest;if(k==='avis')r.avisar=!r.avisar;if(k==='ver')r.ver=!r.ver;if(k==='ativo')r.inativo=!r.inativo;if(k==='fixo')r.fixo=!r.fixo;
  if(disp&&id===disp.id&&k==='gest'&&!r.gest){aviso('Não permitido','Não dá para tirar a Gestão deste próprio aparelho por aqui (você perderia o acesso).');return}
  if(disp&&id===disp.id&&k==='ativo'&&r.inativo){aviso('Não permitido','Não dá para inativar este próprio aparelho.');return}
  const grava=()=>{salvarReg('cad',r);aplicaSoRegistro();const y=window.scrollY;render();window.scrollTo(0,y)};
  // v141: ao ligar Registro ou Gestão, abre as fazendas para marcar; no Aviso, só abre se o aparelho ainda não tem fazenda
  const semFz=!pv||(Array.isArray(r.fazendas)&&!r.fazendas.length);
  if(((k==='reg'&&r.reg)||(k==='gest'&&r.gest)||(k==='ver'&&r.ver)||(k==='avis'&&r.avisar&&semFz))){escolherFazendasAp(id,pv?r.fazendas:[],{reg:'🗓️ Registro de Ponto',gest:'📊 Gestão',ver:'👁️ Visualizar',avis:'🔔 Aviso'}[k],fz=>{r.fazendas=fz;grava()});return}
  grava()}
function escolherFazendasAp(id,atual,oque,ok,tirar){const ap=db.aparelhos[id]||{},todas=todasFazendas(),sel=new Set(atual===null||atual===undefined?todas:todas.filter(n=>atual.some(x=>chaveFz(x)===chaveFz(n))));
  const html=()=>`<h3>Locais liberados</h3><p class="note" style="margin:0 0 6px">${esc(ap.nome||'')} · ${esc(oque)}: marque os locais que este aparelho vê e lança.</p>
    ${todas.length>1?`<div class="lsTodos"><button class="on" data-z="todos">Marcar todos</button><button class="off" data-z="nenhum">Desmarcar todos</button></div>`:''}
    <div class="lista fixa" style="position:static;box-shadow:none;border:0;padding:0;max-height:none;min-width:0"><div class="lsOps">${todas.map(n=>`<button class="lsOp ${sel.has(n)?'sel':''}" data-z="op" data-v="${esc(n)}"><span class="ck">${sel.has(n)?'✓':''}</span>${esc(n)}</button>`).join('')}</div></div>
    ${tirar?`<p class="note" style="margin:6px 0 0">Os locais valem para Registro, Gestão, Visualizar e Aviso deste aparelho. Para tirar o acesso, desmarque todos e salve.</p>`:''}<div class="jBtns"><button data-z="c">Cancelar</button><button class="primary" data-z="s">Salvar</button></div>`;
  janela(html(),(j,fq)=>{const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq};
    j.addEventListener('click',e=>{const x=e.target.closest('[data-z]');if(!x)return;const q=x.dataset.z;
      if(q==='todos'){todas.forEach(n=>sel.add(n));redes();return}if(q==='nenhum'){sel.clear();redes();return}
      if(q==='op'){const v=x.dataset.v;sel.has(v)?sel.delete(v):sel.add(v);redes();return}
      if(q==='c'){fq();return}
      if(q==='x'){fq();if(tirar)tirar();return}
      if(q==='s'){if(!sel.size){if(tirar){fq();tirar();return}toast('Marque pelo menos um local');return}fq();ok(sel.size===todas.length?null:[...sel])}})})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-uo]');if(!b||tela!=='gusu')return;const k=b.dataset.uo,o=UF.ord||{k:'nome',d:1};UF.ord={k,d:o.k===k?-o.d:(k==='nome'?1:-1)};render()});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-uf="ed"],[data-ue]');if(!b||tela!=='gusu')return;
  if(b.dataset.uf==='ed'){if(!UF.ed&&!await liberarEdicao())return;UF.ed=!UF.ed;render();return}
  if(b.dataset.ue==='pess'){ppEscolher(b.dataset.d);return}
  const k=b.dataset.ue,id=b.dataset.d;
  if(['reg','gest','ver','avis'].includes(k)&&b.classList.contains('on')){ // v147: marcado abre as fazendas (não desmarca direto)
    const pp=db.cad['perm-'+id],pv=pp&&!pp.del?pp:null;
    escolherFazendasAp(id,pv?pv.fazendas:null,{reg:'🗓️ Registro de Ponto',gest:'📊 Gestão',ver:'👁️ Visualizar',avis:'🔔 Aviso'}[k],fz=>{const r=Object.assign({},db.cad['perm-'+id],{fazendas:fz});delete r.del;salvarReg('cad',r);aplicaSoRegistro();const y=window.scrollY;render();window.scrollTo(0,y)},()=>salvaPermRapida(id,k));return}
  salvaPermRapida(id,k)});
/* só a escolha dos funcionários do ponto pessoal daquele aparelho */
/* v177: ao marcar funcionário na lista do ponto pessoal a lista fica no mesmo lugar (não volta para cima) e mostra em quais outros aparelhos ele já está liberado */
const ppOutros=(fid,exc)=>vivos('cad').filter(p=>p.tipo==='perm'&&p.disp!==exc&&Array.isArray(p.pess)&&p.pess.includes(fid)&&db.aparelhos[p.disp]&&!db.aparelhos[p.disp].del).map(p=>db.aparelhos[p.disp].nome||codAp(p.disp));
const ppEmTxt=(fid,exc)=>{const o=ppOutros(fid,exc);return o.length?`<small class="ppEm">também em: ${esc(o.join(', '))}</small>`:''};
const ppMarca=(j,sel,pess,cnt)=>{j.querySelectorAll(sel).forEach(o=>{const on=pess.has(o.dataset.v);o.classList.toggle('sel',on);const c=o.querySelector('.ck');if(c)c.textContent=on?'✓':''});const n=j.querySelector('.ppCnt');if(n)n.innerHTML=cnt()};
function ppEscolher(id){const ap=db.aparelhos[id];if(!ap)return;const pp=db.cad['perm-'+id],pv=pp&&!pp.del?pp:null,pess=new Set(pv&&Array.isArray(pv.pess)?pv.pess:[]);let busca='';
  const nrm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const html=()=>{const F=ativos().filter(f=>marcaPonto(f)).sort((x,y)=>x.nome.localeCompare(y.nome)),Fv=F.filter(f=>!busca||nrm(nomeFz(f)).includes(nrm(busca)));return `<h3>⏱️ Ponto pessoal · ${esc(ap.nome||'')}</h3><p class="note" style="margin-top:0">Funcionários que batem o próprio ponto neste aparelho (${esc(ap.tipo||'')} · cód. ${codAp(id)}).</p>
    ${F.length>1?`<div class="lsTodos"><button class="on" data-q="todos">Marcar todos</button><button class="off" data-q="nenhum">Desmarcar todos</button></div>`:''}${F.length>6?`<button class="campo" data-tec="1" data-q="busca" style="margin-bottom:6px">${busca?esc(busca):'<span class="vazio">🔎 Procurar funcionário</span>'}</button>`:''}
    <div class="lista fixa" style="position:static;box-shadow:none;border:0;padding:0;max-height:50vh;overflow:auto;min-width:0"><div class="lsOps">${Fv.map(f=>`<button class="lsOp ${pess.has(f.id)?'sel':''}" data-q="f" data-v="${f.id}"><span class="ck">${pess.has(f.id)?'✓':''}</span><span>${esc(nomeFz(f))}${ppEmTxt(f.id,id)}</span></button>`).join('')}</div></div>
    <p class="note ppCnt" style="margin:4px 0 0">${pess.size} marcado(s).</p><div class="jBtns"><button data-q="c">Cancelar</button><button class="primary" data-q="s">Salvar</button></div>`};
  janela(html(),(j,fq)=>{const redes=()=>{const sc=(j.querySelector('.lsOps')||{}).parentElement;const t=sc?sc.scrollTop:0;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq;const s2=j.querySelector('.lsOps');if(s2)s2.parentElement.scrollTop=t};
    j.addEventListener('click',e=>{const x=e.target.closest('[data-q]');if(!x)return;const q=x.dataset.q;
      if(q==='f'){const v=x.dataset.v;pess.has(v)?pess.delete(v):pess.add(v);ppMarca(j,'[data-q=f]',pess,()=>`${pess.size} marcado(s).`);return}
      if(q==='todos'||q==='nenhum'){j.querySelectorAll('[data-q=f]').forEach(o=>{if(o.hidden)return;if(q==='todos')pess.add(o.dataset.v);else pess.delete(o.dataset.v)});ppMarca(j,'[data-q=f]',pess,()=>`${pess.size} marcado(s).`);return}
      if(q==='busca'){const filtra=v=>j.querySelectorAll('[data-q=f]').forEach(o=>{o.hidden=!!v&&!nrm(o.textContent).includes(nrm(v))});abrirTec({tipo:'abc',tit:'Procurar funcionário',valor:busca,alvo:x,ao:v=>{busca=v||'';filtra(busca)},ok:v=>{busca=v||'';redes()}});return}
      if(q==='c'){fq();return}
      if(q==='s'){const c=acessoDe(id),r=Object.assign({id:'perm-'+id,tipo:'perm',disp:id,fazendas:null},pv||{},{reg:pv?(pv.reg!==undefined?!!pv.reg:true):c.reg,gest:pv?(pv.gest!==undefined?!!pv.gest:!pv.soReg):c.gest,pess:[...pess].filter(x=>db.funcs[x]&&marcaPonto(db.funcs[x]))});delete r.del;delete r.soReg;salvarReg('cad',r);fq();aplicaSoRegistro();const y=window.scrollY;render();window.scrollTo(0,y)}})})}
async function acaoCfg(a,b){
  if(!await liberarEdicao())return;const c=cfg();
  if(a==='cfgJN'){abrirTec({tipo:'abc',tit:'Nome da jornada padrão',valor:c.jorNome||'',alvo:b,ok:v=>{v=String(v||'').trim().toUpperCase();salvarReg('cfg',Object.assign(c,{jorNome:v}));render()}});return}
  if(a==='cfgDSR'){salvarReg('cfg',Object.assign(c,{descDSR:b.dataset.v==='1'}));render();return}
  if(a==='cfgBF'){salvarReg('cfg',Object.assign(c,{brancoFalta:b.dataset.v==='1'}));render();return}
  if(a==='cfgH'){const k=b.dataset.k;abrirTec({tipo:'hora',tit:'Horário',valor:c[k],alvo:b,validar:v=>k==='saiSab'?(min(v)<=min(c.ent)?'A saída do sábado tem que ser depois da entrada':''):validaOrdem({ent:c.ent,almI:c.almI,almF:c.almF,sai:c.sai,[k]:''},k,v),ok:v=>{if(!v)return;salvarReg('cfg',Object.assign(c,{[k]:v}));render()}})}
  if(a==='cfgS'){const k=b.dataset.k;abrirTec({tipo:'num',tit:'Nova senha',valor:'',alvo:b,ok:v=>{if(!/^\d{4,8}$/.test(v)){toast('A senha deve ter de 4 a 8 números');return}salvarReg('cfg',Object.assign(c,{[k]:v}));render()}})}
  if(a==='meuDisp')identificar(()=>render());
  if(a==='perm'){const id=b.dataset.d,ap=db.aparelhos[id],todas=todasFazendas(),atual=permDe(id);const pAt0=db.cad['perm-'+id],novoAp=!pAt0||pAt0.del;const sel=new Set(atual?todas.filter(n=>atual.some(x=>chaveFz(x)===chaveFz(n))):novoAp?[]:todas);let nome=ap.nome||'',tipo=ap.tipo||'',ac=acessoDe(id),aReg=ac.reg,aGest=ac.gest,pAt=db.cad['perm-'+id],aAvis=!!(pAt&&!pAt.del&&pAt.avisar),aVer=!!(pAt&&!pAt.del&&pAt.ver),pess=new Set(pAt&&!pAt.del&&Array.isArray(pAt.pess)?pAt.pess:[]),ppBusca='',inat=!!(pAt&&!pAt.del&&pAt.inativo),aPess=pess.size>0;if(inat){const p2=pAt;aReg=p2.reg!==undefined?!!p2.reg:true;aGest=p2.gest!==undefined?!!p2.gest:!p2.soReg};const gem=pendentes().includes(ap)?gemeoAp(id):null;if(gem){const pg=db.cad['perm-'+gem.id],cg=acessoDe(gem.id);aReg=cg.reg;aGest=cg.gest;aVer=cg.ver;aAvis=!!pg.avisar;cg.pess.forEach(v=>pess.add(v));aPess=pess.size>0;const fg=permDe(gem.id);sel.clear();(fg?todas.filter(n=>fg.some(x=>chaveFz(x)===chaveFz(n))):todas).forEach(n=>sel.add(n))}
    const html=()=>`<h3>Usuário</h3>${gem?`<p class="note" style="background:#fff4cc;padding:6px 8px;border-radius:8px">📱 Parece o mesmo aparelho de <b>${esc(gem.nome)}</b> que já está liberado (mesmo nome e mesmas informações do aparelho). As liberações dele já foram copiadas abaixo: confira e toque em Salvar. Depois, se quiser, exclua o cadastro antigo.</p>`:''}
      <div><span class="rot">Nome do responsável</span><button class="campo" data-tec="1" data-p="nome">${nome?esc(nome):'<span class="vazio">Toque para digitar</span>'}</button></div>
      <div><span class="rot">Tipo do aparelho</span><div class="chips chipsP">${['Celular','Tablet','Computador'].map(t=>`<button data-p="tipo" data-v="${t}" class="${t===tipo?'sel':''}">${t}</button>`).join('')}</div></div>
      <div><span class="rot">Situação do aparelho</span><div class="chips chipsP"><button data-p="ativo" data-v="1" class="${inat?'':'sel'}">✓ Ativo</button><button data-p="ativo" data-v="0" class="${inat?'selV':''}">🚫 Inativo</button></div>${inat?'<p class="note neg" style="margin:4px 0 0">Inativo: este aparelho não entra em nada (Registro, Ponto pessoal e Gestão ficam bloqueados).</p>':''}</div>
      <div><span class="rot">Telas liberadas</span><div class="chips"><button data-p="acc" data-v="reg" class="${aReg?'sel':''}">${aReg?'✓ ':''}🗓️ Registro de Ponto</button><button data-p="acc" data-v="pess" class="${aPess?'sel':''}">${aPess?'✓ ':''}⏱️ Registro de ponto pessoal</button><button data-p="acc" data-v="gest" class="${aGest?'sel':''}">${aGest?'✓ ':''}📊 Gestão</button><button data-p="acc" data-v="ver" class="${aVer?'sel':''}">${aVer?'✓ ':''}👁️ Visualizar</button></div></div>
      <div><span class="rot">Aviso de ponto não lançado</span><div class="chips"><button data-p="avis" class="${aAvis?'sel':''}">${aAvis?'✓ ':''}🔔 Avisar às 18h, 19h e 20h</button></div></div>
      ${aPess?`<div class="quadro"><span class="rot">⏱️ Ponto pessoal: funcionários que batem o próprio ponto neste aparelho</span>
      ${(()=>{const F=ativos().slice().sort((x,y)=>x.nome.localeCompare(y.nome)),nrm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),Fv=F.filter(f=>!ppBusca||nrm(nomeFz(f)).includes(nrm(ppBusca)));return `${F.length>1?`<div class="lsTodos"><button class="on" data-p="ppTodos">Marcar todos</button><button class="off" data-p="ppNenhum">Desmarcar todos</button></div>`:''}${F.length>6?`<button class="campo" data-tec="1" data-p="ppBusca" style="margin-bottom:6px">${ppBusca?esc(ppBusca):'<span class="vazio">🔎 Procurar funcionário</span>'}</button>`:''}<div class="lista fixa" style="position:static;box-shadow:none;border:0;padding:0;max-height:220px;overflow:auto;min-width:0"><div class="lsOps">${Fv.map(f=>`<button class="lsOp ${pess.has(f.id)?'sel':''}" data-p="ppF" data-v="${f.id}"><span class="ck">${pess.has(f.id)?'✓':''}</span><span>${esc(nomeFz(f))}${ppEmTxt(f.id,id)}</span></button>`).join('')}</div></div><p class="note ppCnt" style="margin:4px 0 0">${pess.size?`${pess.size} marcado(s): aparece o botão "Registrar ponto pessoal" no menu deste aparelho.`:'Nenhum marcado: o botão "Registrar ponto pessoal" não aparece neste aparelho.'}</p>`})()}</div>`:''}
      ${aReg||aGest||aVer?`<div class="quadro"><span class="rot">Locais liberados (só vê e lança os funcionários dos marcados)</span>${todas.length>1?`<div class="lsTodos"><button class="on" data-p="todos">Marcar todos</button><button class="off" data-p="nenhum">Desmarcar todos</button></div>`:''}
      <div class="lista fixa" style="position:static;box-shadow:none;border:0;padding:0;max-height:none;min-width:0"><div class="lsOps">${todas.map(n=>`<button class="lsOp ${sel.has(n)?'sel':''}" data-p="op" data-v="${esc(n)}"><span class="ck">${sel.has(n)?'✓':''}</span>${esc(n)}</button>`).join('')}</div></div></div>`:''}
      <div class="quadro ppInfoAp"><span class="rot">📱 Informações do aparelho (geradas pelo próprio aparelho)</span>${(()=>{const i=ap.info||{},L=[['Código',codAp(id)],['Sistema',i.so||infoAparelhoUA(ap.ua||'')],['Navegador',i.nav],['Abre como',i.app?(i.app==='instalado'?'App instalado na tela de início':'Navegador'):''],['Tela',i.tela?i.tela+(i.dpr?' (densidade '+i.dpr+')':''):''],['Plataforma',i.plat],['Memória / processador',[i.mem?i.mem+' GB':'',i.cpu?i.cpu+' núcleos':''].filter(Boolean).join(' · ')],['Idioma / fuso',[i.idioma,i.fuso].filter(Boolean).join(' · ')],['Versão do app',i.v?'v'+i.v:''],['1º acesso',ap.primeiro?dB(ap.primeiro.slice(0,10))+' '+new Date(ap.primeiro).toTimeString().slice(0,5):''],['Último acesso',ap.ultimo?dB(ap.ultimo.slice(0,10))+' '+new Date(ap.ultimo).toTimeString().slice(0,5):''],['Identificação técnica',i.ua||ap.ua||'']].filter(l=>l[1]);return `<table class="tInfoAp">${L.map(l=>`<tr><td>${l[0]}</td><td>${esc(l[1])}</td></tr>`).join('')}</table>${!ap.info?'<p class="note" style="margin:4px 0 0">As informações completas aparecem depois que o aparelho abrir o app na versão nova.</p>':''}`})()}</div>
      <div class="jBtns"><button data-p="c">Cancelar</button><button class="primary" data-p="s">Salvar</button><button class="vermelho" data-p="x">Excluir</button></div>
      <p class="note">Excluir serve para tirar aparelho repetido. Se ele for usado de novo, pede a identificação outra vez.</p>`;
    janela(html(),(j,fechar)=>{const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar};
      j.addEventListener('click',e=>{const x=e.target.closest('[data-p]');if(!x)return;const k=x.dataset.p;
        if(k==='nome'){abrirTec({tipo:'abc',tit:'Nome do responsável',valor:nome,alvo:x,ao:v=>nome=v,ok:v=>{nome=v;redes()}});return}
        if(k==='tipo'){tipo=x.dataset.v;redes();return}
        if(k==='ativo'){inat=x.dataset.v==='0';redes();return}
        if(k==='acc'){if(x.dataset.v==='reg')aReg=!aReg;else if(x.dataset.v==='pess')aPess=!aPess;else if(x.dataset.v==='ver')aVer=!aVer;else aGest=!aGest;redes();return}
        if(k==='avis'){aAvis=!aAvis;if(aAvis&&disp&&disp.id===id&&'Notification' in window&&Notification.permission==='default'){try{Notification.requestPermission().then(()=>redes())}catch(e){}}redes();return}
        if(k==='ppF'){const v=x.dataset.v;pess.has(v)?pess.delete(v):pess.add(v);ppMarca(j,'[data-p=ppF]',pess,()=>pess.size?`${pess.size} marcado(s): aparece o botão "Registrar ponto pessoal" no menu deste aparelho.`:'Nenhum marcado: o botão "Registrar ponto pessoal" não aparece neste aparelho.');return}
        if(k==='ppBusca'){const nrm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const filtra=v=>j.querySelectorAll('[data-p=ppF]').forEach(o=>{o.hidden=!!v&&!nrm(o.textContent).includes(nrm(v))});
          abrirTec({tipo:'abc',tit:'Procurar funcionário',valor:ppBusca,alvo:x,ao:v=>{ppBusca=v||'';filtra(ppBusca)},ok:v=>{ppBusca=v||'';redes()}});return}
        if(k==='ppTodos'||k==='ppNenhum'){j.querySelectorAll('[data-p=ppF]').forEach(o=>{if(o.hidden)return;if(k==='ppTodos')pess.add(o.dataset.v);else pess.delete(o.dataset.v)});ppMarca(j,'[data-p=ppF]',pess,()=>pess.size?`${pess.size} marcado(s): aparece o botão "Registrar ponto pessoal" no menu deste aparelho.`:'Nenhum marcado: o botão "Registrar ponto pessoal" não aparece neste aparelho.');return}
        if(k==='todos'){todas.forEach(n=>sel.add(n));redes()}if(k==='nenhum'){sel.clear();redes()}
        if(k==='op'){const v=x.dataset.v;sel.has(v)?sel.delete(v):sel.add(v);redes()}
        if(k==='c')fechar();
        if(k==='x'){confirmarExcluir(`Excluir o aparelho <b>${esc(ap.nome||'')}</b> (${esc(ap.tipo||'')})?${disp&&disp.id===id?' É este aparelho: ele vai pedir a identificação de novo.':''}`,()=>{excluirReg('aparelhos',id);if(db.cad['perm-'+id])excluirReg('cad','perm-'+id);fechar();if(disp&&disp.id===id){disp=null;gravar(K.disp,null);ir('inicio');identificar(()=>{})}else render()});return}
        if(k==='s'){if(!sel.size&&(aReg||aGest||aVer)){toast('Marque pelo menos um local');return}if(!nome.trim()){toast('Informe o nome do responsável');return}
          if(nome.trim()!==ap.nome||tipo!==ap.tipo){salvarReg('aparelhos',Object.assign({},ap,{nome:nome.trim(),tipo}));if(disp&&disp.id===id){disp=Object.assign({},disp,{nome:nome.trim(),tipo});gravar(K.disp,disp)}}
          salvarReg('cad',{id:'perm-'+id,tipo:'perm',disp:id,fazendas:sel.size===todas.length?null:sel.size?[...sel]:[],reg:aReg,gest:aGest,ver:aVer,avisar:aAvis,pess:aPess?[...pess]:[],inativo:inat});fechar();aplicaSoRegistro();render()}})})}
  if(a==='cfgApi'){if(TOUCH&&navigator.clipboard&&navigator.clipboard.readText){try{const t=(await navigator.clipboard.readText()).trim();if(/^https:\/\/script\.google\.com\/.+\/exec$/.test(t)){perguntar('Usar o link copiado?',esc(t),'Usar','#1f8f4e',()=>{gravar(K.api,t);gravar(K.sync,'');render();sincronizar(true)});return}}catch(e){}}
    abrirTec({tipo:'abc',tit:'Link do Google Script',valor:apiUrl(),alvo:b,ok:v=>{gravar(K.api,v.trim());gravar(K.sync,'');render();sincronizar(true)}})}
  if(a==='sinc'){await sincronizar(true);render()}
  if(a==='backup'){if(!apiUrl()){toast('Nuvem não ligada');return}toast('Fazendo backup…',8000);try{const j=await (await fetch(apiUrl()+'?acao=backup',{cache:'no-store'})).json();toast(j.ok?'Backup salvo no Google Drive':'Erro no backup: '+(j.erro||''),4000)}catch(e){toast('Sem conexão com a nuvem')}}
}

/* ---------- cliques ---------- */
document.addEventListener('click',e=>{
  const ir_=e.target.closest('[data-ir]');if(ir_&&!e.target.closest('.janela')){ir(ir_.dataset.ir);return}
  const b=e.target.closest('[data-a]');if(!b||e.target.closest('.janela')||e.target.closest('.lista')||e.target.closest('.teclado'))return;
  const a=b.dataset.a;if(a==='dEsc')return;
  if(a==='mHoje'){const o={glog:LG,gfolha:FO,grel:RE,gedit:ED,gfaltas:FA,gvales:VA,gacerto:AC}[tela];if(o){o.mes=mesDe(hoje());if(o===FA)FA.dia='';if(o===ED){ED.aps=null;ED.aps_v=null}if(o===LG){LG.dia='';LG.aps=null;LG.aps_v=null}render()}return}
  if(tela==='reg'||tela==='gdia')acaoDia(a,b);
  else if(tela==='gfolha')acaoFolha(a,b);
  else if(tela==='grel')acaoRel(a,b);
  else if(tela==='gfunc')acaoFunc(a,b);
  else if(tela==='gusu'&&(a==='fAbrir'||a==='fSeta')){const k=b.dataset.f,K={nome:'noms',tipo:'tipos',sit:'sits'}[k];if(!K)return;   /* v219: filtros de Usuários no padrão (◀ ▶) */
    const O=k==='tipo'?ufTipos().map(t=>[t,t]):k==='nome'?vivos('aparelhos').slice().sort((x,y)=>String(x.nome||'').localeCompare(String(y.nome||''),'pt',{sensitivity:'base'})).map(x=>[x.id,(x.nome||'')+' · '+(x.tipo||'')]):UF_SITS;
    const put=S=>{UF[K]=S.size>=O.length?null:new Set(S)};
    if(a==='fAbrir'){abrirLista({alvo:b.closest('.fCaixa'),multi:true,ops:O,sel:UF[K]||new Set(O.map(o=>o[0])),muda:S=>{put(S);renderManter()}});return}
    const S=UF[K]?new Set(UF[K]):new Set(O.map(o=>o[0]));setaMulti(S,O,Number(b.dataset.n));put(S);render()}
  else if(tela==='gpess'&&(a==='fAbrir'||a==='fSeta')&&b.dataset.f==='dia'){const O=ppDiaOps();if(a==='fAbrir'){abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:PP.dia||'',muda:v=>{PP.dia=v;render()}});return}
    let i=O.findIndex(o=>o[0]===(PP.dia||''))-Number(b.dataset.n);if(i<0)i=O.length-1;if(i>=O.length)i=0;PP.dia=O[i][0];render()}
  else if(tela==='gpess'&&(a==='fAbrir'||a==='fSeta')){const id=b.dataset.f,k={fazenda:'fazendas',setor:'setores',func:'fn'}[id],O=(PP._O||{})[id]||[];if(!k)return;if(a==='fAbrir')abrirLista({alvo:b.closest('.fCaixa'),ops:O,sel:PP[k],multi:true,muda:s=>{PP[k]=s;renderManter()}});else{setaMulti(PP[k],O,Number(b.dataset.n));render()}}
  else if(tela==='gfaz'||tela==='gset')acaoCad(a,b);
  else if(tela==='gjor')acaoJor(a,b);
  else if(tela==='gfer')acaoFer(a,b);
  else if(['gcfg','gusu','ghor','gsen','gbak','gjpad'].includes(tela))acaoCfg(a,b);
  else if(tela==='gedit')acaoEd(a,b);
  else if(tela==='glog')acaoLog(a,b);
  else if(tela==='gvales')acaoVa(a,b);
  else if(tela==='gacerto')acaoAc(a,b);
  else if(tela==='gfaltas')acaoFa(a,b);
});
document.addEventListener('change',e=>{const i=e.target.closest('input[data-a=dEsc]');if(!i||!i.value)return;let v=i.value;if(v>hoje())v=hoje();if(perfil==='reg'&&v<somaDias(hoje(),-DIAS_VER)){v=somaDias(hoje(),-DIAS_VER);toast(`No Registro dá para ver só os últimos ${DIAS_VER} dias (até ${dB(v)}). Datas anteriores: pela Gestão.`,4500)}D.dia=v;D.edit=null;preencherPadrao();render()});

/* =====================================================================
   EXPORTAR (PDF, Foto e Excel — mesmo padrão do Tratos)
   ===================================================================== */
function secoesDia(){const dia=D.dia,L=listaDia(),c=cfg();const por={};
  L.forEach(f=>{const p=ponto(dia,f.id),r=calc(p,dia,f.id);const s=fz(f)+' › '+st(f);(por[s]=por[s]||[]).push({f,p,r})});
  return Object.entries(por).map(([s,ls])=>({cab:s,cols:[['Nome',300,'l'],['Entrada',110,'c'],['Alm. início',120,'c'],['Alm. fim',110,'c'],['Saída',110,'c'],['Trab.',100,'c'],['Extra',100,'c'],['Obs.',220,'l']],
    linhas:ls.map(({f,p,r})=>[f.nome,p&&p.ent||'',p&&p.almI||(almPad(p)?'('+cfgF(f.id,p&&p.data).almI+')':''),p&&p.almF||(almPad(p)?'('+cfgF(f.id,p&&p.data).almF+')':''),p&&p.sai||'',r.vazio||r.inc||r.abono?'':hm(r.trab),r.saldo==null||r.abono?'':hmS(r.saldo),[p&&p.sit?SITN[p.sit]:'',p&&p.obs||'',r.vazio?'sem lançamento':''].filter(Boolean).join(' · ')]),
    cores:ls.map(({r})=>[null,null,null,null,null,null,r.saldo>0?'#2e7d32':r.saldo<0?'#c62828':null,r.vazio?'#c62828':null])}))}
function exportarDia(tipo){const dia=D.dia,S=secoesDia();const tit=`Pontos do dia · ${dB(dia)} (${SEM[dow(dia)]})`,nome=`Ponto ${dB(dia).replace(/\//g,'-')}`;
  if(tipo==='xls'){const L=[];S.forEach(s=>s.linhas.forEach(l=>L.push([{v:s.cab},...l.map((v,i)=>i===0?{v}:hx(v))])));
    return gExcel(nome,[['Dia '+dB(dia).replace(/\//g,'-'),['Local › Setor','Nome','Entrada','Alm. início','Alm. fim','Saída','Trabalhadas','Extra','Obs.'],L,[16,30,10,11,10,10,12,10,30]]])}
  enviarImg(tit,S,nome,tipo==='pdf')}
function linhasFolha(fid,mes){const t=resumoMes(fid,mes);return {t,linhas:t.linhas.map(({dia,p,r})=>{const fut=dia>hoje(),c=cfgF(fid,dia);
  return [`${dia.slice(8)} ${SEM[dow(dia)]}`,p&&p.ent||'',p&&p.almI||(almPad(p)?'('+c.almI+')':''),p&&p.almF||(almPad(p)?'('+c.almF+')':''),p&&p.sai||'',r.vazio||r.inc||r.abono?'':hm(r.trab),r.faltaB?hmS(-r.jor):r.falta||r.autoF?'−1 dia':r.saldo==null||r.abono?'':hmS(r.saldo),
    [feriado(dia)?'Feriado: '+feriado(dia).nome:'',p&&p.sit?SITN[p.sit]:'',r.faltaB?'banco de horas':'',p&&p.obs||'',!fut&&!r.antes&&r.vazio&&e52(dia)&&!escDe(fid)&&!feriado(dia)&&!r.jor?(r.folgaN||'')+'ª folga da semana (escala 5x2)':!fut&&!r.antes&&r.vazio&&r.jor>0?(r.autoF?(r.folgaExtra?`Falta (${r.folgaX||3}ª folga da semana)`:'Falta (dia em branco)'):'sem lançamento'):''].filter(Boolean).join(' · ')]}),
  cores:t.linhas.map(({r})=>[null,null,null,null,null,null,r.faltaB||r.falta||r.autoF?'#c62828':r.saldo>0?'#2e7d32':r.saldo<0?'#c62828':null,null])}}
const COLS_FOLHA=[['Dia',95,'c'],['Entrada',88,'c'],['Alm. início',98,'c'],['Alm. fim',88,'c'],['Saída',85,'c'],['Trab.',78,'c'],['Extra',82,'c'],['Obs.',620,'l']];
/* v196: totais em duas colunas (4 à esquerda, o resto à direita) para o relatório não ficar comprido */
const kvTot=t=>{const K=[['Dias trabalhados',String(t.dias)],['Faltas',String(t.faltas)],['Dias sem lançamento',String(t.semReg)],['Horas trabalhadas',hm(t.trab)],['Horas extras',hm(t.heU+t.heE)],['Horas a menos',hm(t.menos)],['Saldo do mês',hmS(t.saldo)]];
  return {cab:'Totais do mês',kv:true,cols:[['',300,'l'],['',150,'c'],['',300,'l'],['',150,'c']],linhas:K.slice(0,4).map((x,i)=>[...x,...(K[4+i]||['',''])])}};
function secoesFolha(f,mes){if(!marcaPonto(f)){const F=resumoFixo(f,mes),C={trab:'#2e7d32',meio:'#ef6c00',falta:'#c62828'};
    return [{cab:`${f.nome} · ${fz(f)} · ${st(f)} · ${diarista(f)?'diarista':'salário fixo'}`,cols:[['Dia',140,'c'],['Situação',260,'c'],['Obs.',420,'l']],linhas:F.linhas.map(x=>[`${x.dia.slice(8)} ${SEM[dow(x.dia)]}`,x.s?SITN[x.s]:'',x.obsTxt]),cores:F.linhas.map(x=>[null,C[x.s]||null,x.obsTxt.includes('sem lançamento')?'#c62828':null])},
      {cab:'Totais do mês',cols:[['',420,'l'],['',220,'c']],linhas:[['Dias completos',String(F.t.comp)],['Meios dias',String(F.t.meio)],['Faltas',String(F.t.falta)],['Dias sem lançamento',String(F.t.sem)],['Total de dias trabalhados',nDia(F.t.dias)]]},assinSec(f)]}
  const F=linhasFolha(f.id,mes);return [{cab:`${f.nome} · ${fz(f)} · ${st(f)}`,cols:COLS_FOLHA,linhas:F.linhas,cores:F.cores},kvTot(F.t),assinSec(f)]}
const assinSec=f=>({cab:'',cols:[],linhas:[],assin:f.nome});
function exportarFolha(tipo){if(FO.fid===TODOS_F){const L=folhaTodos();if(!L.length){toast('Nada neste filtro');return}const nome=`Folhas de ponto ${mesTxt(FO.mes).replace('/','-')}`;
    if(tipo==='xls'){const usados={};return gExcel(nome,L.map(f=>{const a=abaFolha(f,FO.mes);let n=String(a[0]).replace(/[\\/?*\[\]:]/g,' ').slice(0,28);while(usados[n])n=n.slice(0,26)+'_'+(usados[n]++);usados[n]=1;a[0]=n;return a}))}
    if(tipo==='pdf')return pdfVarias(L.map(f=>({tit:titDoc(f,'Folha de ponto',FO.mes),sec:secoesFolha(f,FO.mes)})),nome);
    return enviarImg(`${locTxt(FO.fazendas)}\nFolhas de ponto · ${mesPer(FO.mes)}`,[].concat(...L.map(f=>secoesFolha(f,FO.mes))),nome,false)}
  const f=db.funcs[FO.fid];if(!f)return;const nome=`Folha de ponto ${f.nome} ${mesTxt(FO.mes).replace('/','-')}`;
  if(tipo==='xls')return gExcel(nome,[abaFolha(f,FO.mes)]);
  enviarImg(titDoc(f,'Folha de ponto',FO.mes),secoesFolha(f,FO.mes),nome,tipo==='pdf')}
function abaFolha(f,mes){if(!marcaPonto(f)){const F=resumoFixo(f,mes),L=F.linhas.map(x=>[{v:`${x.dia.slice(8)} ${SEM[dow(x.dia)]}`},{v:x.s?SITN[x.s]:''},{v:valDia(x.s),s:5},{v:x.obsTxt}]);
    L.push([],[{v:'Dias completos',s:9},{v:F.t.comp,s:7}],[{v:'Meios dias',s:9},{v:F.t.meio,s:7}],[{v:'Faltas',s:9},{v:F.t.falta,s:7}],[{v:'Dias sem lançamento',s:9},{v:F.t.sem,s:7}],[{v:'Total de dias trabalhados',s:9},{v:F.t.dias,s:5}]);
    return [f.nome,['Dia','Situação','Dias','Obs.'],L,[11,16,8,40]]}
  const F=linhasFolha(f.id,mes),t=F.t;
  const L=F.linhas.map(l=>l.map((v,i)=>i===0||i===7?{v}:hx(v)));
  L.push([],[{v:'Dias trabalhados',s:9},{v:t.dias,s:7}],[{v:'Faltas',s:9},{v:t.faltas,s:7}],[{v:'Dias sem lançamento',s:9},{v:t.semReg,s:7}],[{v:'Horas trabalhadas',s:9},{v:t.trab/1440,s:16}],[{v:'Horas extras',s:9},{v:(t.heU+t.heE)/1440,s:16}],[{v:'Horas a menos',s:9},{v:t.menos/1440,s:16}],[{v:'Saldo do mês',s:9},{v:hmS(t.saldo),s:6}]);
  return [f.nome,['Dia','Entrada','Alm. início','Alm. fim','Saída','Trabalhadas','Extra','Obs.'],L,[11,10,11,10,10,12,10,60]]}
function exportarRel(tipo){const L=linhasRel(),LF=linhasRelF();if(!L.length&&!LF.length){toast('Nada neste filtro');return}const nome=`Horas e dias extras ${mesTxt(RE.mes).replace('/','-')}`,TF=totF(LF);
  const resF={cab:`Dias · salário fixo e diária · ${mesNome(RE.mes)}`,cols:[['Nome',280,'l'],['Local',190,'l'],['Setor',170,'l'],['Previstos',110,'c'],['Trabalhados',130,'c'],['Faltas',80,'c'],['A mais',100,'c'],['A menos',100,'c'],['Saldo',100,'c']],
    linhas:LF.map(({f,t})=>[f.nome,fzC(f),st(f),nDia(t.prev),nDia(t.dias),String(t.faltas),t.mais?'+'+nDia(t.mais):'0',t.menos?'−'+nDia(t.menos):'0',sD(t.saldo)]),
    cores:LF.map(({t})=>[null,null,null,null,null,t.faltas?'#c62828':null,t.mais?'#2e7d32':null,t.menos?'#c62828':null,t.saldo>0?'#2e7d32':t.saldo<0?'#c62828':null]),total:['TOTAL','','',nDia(TF.prev),nDia(TF.dias),String(TF.faltas),TF.mais?'+'+nDia(TF.mais):'0',TF.menos?'−'+nDia(TF.menos):'0',sD(TF.saldo)]};
  const cols=[['Nome',280,'l'],['Local',190,'l'],['Setor',170,'l'],['Dias',70,'c'],['Faltas',80,'c'],['Trabalhadas',140,'c'],['Horas extras',150,'c'],['A menos',110,'c'],['Saldo',110,'c']];
  const T={dias:0,faltas:0,trab:0,heU:0,heE:0,menos:0,saldo:0};L.forEach(({t})=>Object.keys(T).forEach(k=>T[k]+=t[k]));
  const res={cab:`Resumo · ${mesNome(RE.mes)}`,cols,linhas:L.map(({f,t})=>[f.nome,fzC(f),st(f),String(t.dias),String(t.faltas),hm(t.trab),hm(t.heU+t.heE),hm(t.menos),hmS(t.saldo)]),
    cores:L.map(({t})=>[null,null,null,null,t.faltas?'#c62828':null,null,'#2e7d32',t.menos?'#c62828':null,t.saldo>0?'#2e7d32':t.saldo<0?'#c62828':null]),total:['TOTAL','','',String(T.dias),String(T.faltas),hm(T.trab),hm(T.heU+T.heE),hm(T.menos),hmS(T.saldo)]};
  if(tipo==='xls'){const R=L.map(({f,t})=>[{v:f.nome},{v:fzC(f)},{v:st(f)},{v:t.dias,s:4},{v:t.faltas,s:4},{v:t.semReg,s:4},{v:t.trab/1440,s:16},{v:(t.heU+t.heE)/1440,s:16},{v:t.menos/1440,s:16},{v:hmS(t.saldo),s:5}]);
    R.push([{v:'TOTAL',s:9},{v:'',s:9},{v:'',s:9},{v:T.dias,s:7},{v:T.faltas,s:7},{v:'',s:9},{v:T.trab/1440,s:18},{v:(T.heU+T.heE)/1440,s:18},{v:T.menos/1440,s:18},{v:hmS(T.saldo),s:6}]);
    const RF=LF.map(({f,t})=>[{v:f.nome},{v:fzC(f)},{v:st(f)},{v:diarista(f)?'Diarista':'Salário fixo'},{v:t.prev,s:5},{v:t.dias,s:5},{v:t.faltas,s:5},{v:t.mais,s:5},{v:t.menos,s:5},{v:t.saldo,s:5}]);
    if(RF.length)RF.push([{v:'TOTAL',s:9},{v:'',s:9},{v:'',s:9},{v:'',s:9},{v:TF.prev,s:9},{v:TF.dias,s:9},{v:TF.faltas,s:9},{v:TF.mais,s:9},{v:TF.menos,s:9},{v:TF.saldo,s:9}]);
    return gExcel(nome,[...(L.length?[['Horas',['Nome','Local','Setor','Dias trabalhados','Faltas','Sem lançamento','Horas trabalhadas','Horas extras','Horas a menos','Saldo do mês'],R,[30,18,18,10,8,10,12,12,12,12]]]:[]),
      ...(RF.length?[['Dias (fixo e diária)',['Nome','Local','Setor','Tipo','Previstos','Trabalhados','Faltas','A mais','A menos','Saldo (dias)'],RF,[30,18,18,14,10,11,8,9,9,11]]]:[]),...L.map(({f})=>abaFolha(f,RE.mes)),...LF.map(({f})=>abaFolha(f,RE.mes))])}
  const secs=[...(L.length?[res]:[]),...(LF.length?[resF]:[])];
  if(tipo==='img')return enviarImg(`${locTxt(RE.fazendas)}\nHoras/dias extras · ${mesPer(RE.mes)}`,secs,nome,false);
  // PDF: resumo + a folha de cada funcionário (uma por página)
  const pags=[{tit:`${locTxt(RE.fazendas)}\nHoras/dias extras · ${mesPer(RE.mes)}`,sec:secs},...L.concat(LF).map(({f})=>({tit:titDoc(f,'Folha de ponto',RE.mes),sec:secoesFolha(f,RE.mes)}))];
  pdfVarias(pags,nome);
}
/* hora "07:00" → fração do dia (Excel); "+1:30" → saldo; vazio → '' */
function hx(v){if(!v)return {v:''};const m=/^([+-]?)(\d+):(\d\d)$/.exec(v);if(!m)return {v};const n=(Number(m[2])*60+Number(m[3]))*(m[1]==='-'?-1:1)/1440;return m[1]?{v,s:5}:{v:n,s:3}}

/* ---------- imagem dos relatórios (mesmo desenho do Tratos) ---------- */
function gImagem(titulo,secoes){const doc=String(titulo).startsWith('§'),pt=String(titulo).replace(/^§/,'').split('\n'),tit1=pt[0],cpf1=doc?(pt[1]||null):(pt.length>2?pt[1]:null),sub1=doc?null:(pt.length>2?pt[2]:pt[1]),HC=doc?110:cpf1?120:90;titulo=tit1;
  const W0=Math.max(560,...secoes.map(s=>s.cols.reduce((a,c)=>a+c[1],0))),M=30,W=M*2+W0,RH=44,F='-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
  /* v195: texto longo em coluna alinhada à esquerda (ex.: Obs.) quebra em linhas com letra legível, em vez de ficar miúdo */
  const mc=document.createElement('canvas').getContext('2d'),FQ=17,LH=22,quebra=(t,w)=>{mc.font=`500 ${FQ}px ${F}`;const ws=String(t).split(/\s+/),L=[];let cur='';ws.forEach(x=>{const tt=cur?cur+' '+x:x;if(mc.measureText(tt).width>w&&cur){L.push(cur);cur=x}else cur=tt});if(cur)L.push(cur);return L};
  const cabe=(t,w,k)=>{mc.font=(k===0?'700 ':'500 ')+FQ+'px '+F;return mc.measureText(String(t)).width<=w};
  secoes.forEach(s=>{if(s.assin)return;s._q=s.linhas.map(l=>l.map((v,k)=>{const cl=s.cols[k];if(!cl||k===0||cl[2]!=='l')return null;const t=String(v??'');return t&&!cabe(t,cl[1]-16,k)?quebra(t,cl[1]-16):null}));
    s._h=s._q.map(q=>Math.max(RH,...q.map(x=>x?x.length*LH+14:0)))});
  let H=HC+30;secoes.forEach(s=>{if(s.assin){H+=150;return}H+=50+(s.cols.some(c=>c[0])?40:6)+s._h.reduce((a,b)=>a+b,0)+(s.total?52:0)+24});H+=20;
  const es=Math.min(2,Math.sqrt(15e6/(W*H)));if(es<0.7){const e=new Error('grande');e.grande=true;throw e}
  const cv=document.createElement('canvas');cv.width=Math.floor(W*es);cv.height=Math.floor(H*es);const c=cv.getContext('2d');c.scale(es,es);
  c.fillStyle='#ffffff';c.fillRect(0,0,W,H);c.fillStyle='#11253d';c.fillRect(0,0,W,HC);c.fillStyle='#a7bc09';c.fillRect(0,HC,W,6);
  c.textBaseline='middle';
  if(doc){/* v180: documento individual: tipo e datas no canto direito */c.textAlign='right';c.font=`700 24px ${F}`;c.fillStyle='#c8dd1e';c.fillText(pt[2]||'',W-M,cpf1?40:42);c.font=`600 16px ${F}`;c.fillStyle='#dfe6ee';c.fillText(pt[3]||'',W-M,cpf1?76:72);
    const rw=Math.max((c.font=`700 24px ${F}`,c.measureText(pt[2]||'').width),(c.font=`600 16px ${F}`,c.measureText(pt[3]||'').width));c.textAlign='left';
    c.fillStyle='#ffffff';let fs=30;c.font=`700 ${fs}px ${F}`;while(c.measureText(titulo).width>W-2*M-rw-24&&fs>16){fs--;c.font=`700 ${fs}px ${F}`}c.fillText(titulo,M,cpf1?40:HC/2);
    if(cpf1){c.font=`700 22px ${F}`;c.fillStyle='#ffffff';c.fillText(cpf1,M,76)}}
  else{c.fillStyle='#ffffff';let fs=30;c.font=`700 ${fs}px ${F}`;while(c.measureText(titulo).width>W-2*M&&fs>18){fs--;c.font=`700 ${fs}px ${F}`}c.fillText(titulo,M,40);
  if(cpf1){c.font=`700 22px ${F}`;c.fillStyle='#ffffff';c.fillText(cpf1,M,74)}
  c.font=`600 16px ${F}`;c.fillStyle='#c8dd1e';c.fillText(sub1!=null?sub1:'Funcionários · FJK',M,cpf1?102:70)}
  let y=HC+30;
  secoes.forEach(s=>{if(s.assin){/* campo para assinatura do funcionário */const lw=Math.min(520,W-2*M-40),x0=(W-lw)/2;y+=80;c.fillStyle='#11253d';c.fillRect(x0,y,lw,2);
      c.textAlign='center';c.font=`600 17px ${F}`;c.fillText('Assinatura do funcionário · '+s.assin,W/2,y+24);c.textAlign='left';y+=70;return}
    const cols=s.cols,px=(k,a)=>{let x=M;for(let i=0;i<k;i++)x+=cols[i][1];const w=cols[k][1];return a==='l'?x+8:a==='c'?x+w/2:x+w-8};const al=a=>a==='l'?'left':a==='c'?'center':'right';
    c.fillStyle='#f3f7dc';c.fillRect(M,y,W-2*M,44);c.fillStyle='#a7bc09';c.fillRect(M,y,6,44);c.fillStyle='#11253d';c.font=`700 22px ${F}`;c.textAlign='left';c.fillText(s.cab,M+16,y+22);y+=50;
    if(cols.some(x=>x[0])){c.font=`700 14px ${F}`;c.fillStyle='#5d6b7a';cols.forEach(([t,w,a],k)=>{c.textAlign=al(a);c.fillText(String(t).toUpperCase(),px(k,a),y+20)});y+=40;c.fillStyle='#dde3ea';c.fillRect(M,y-2,W-2*M,2)}else y+=6;
    s.linhas.forEach((l,i)=>{const rh=s._h[i];if(i%2){c.fillStyle='#f7f9fb';c.fillRect(M,y,W-2*M,rh)}
      l.forEach((v,k)=>{if(!cols[k])return;const a=cols[k][2],ng=k===0||(s.kv&&k===2);c.textAlign=al(a);let f=19;c.font=(ng?'700 ':'500 ')+f+'px '+F;c.fillStyle=(s.cores&&s.cores[i]&&s.cores[i][k])||'#11253d';
        const q=s._q[i][k];if(q){c.font='500 '+FQ+'px '+F;const y0=y+rh/2-(q.length-1)*LH/2;q.forEach((ln,j)=>c.fillText(ln,px(k,a),y0+j*LH));return}
        const t=String(v??'');while(c.measureText(t).width>cols[k][1]-12&&f>11){f--;c.font=(ng?'700 ':'500 ')+f+'px '+F}c.fillText(t,px(k,a),y+rh/2)});
      y+=rh;c.fillStyle='#dde3ea';c.fillRect(M,y-1,W-2*M,1)});
    if(s.total){c.fillStyle='#11253d';c.fillRect(M,y+6,W-2*M,44);s.total.forEach((v,k)=>{if(v==null||v===''||!cols[k])return;c.textAlign=k===0?'left':al(cols[k][2]);c.fillStyle=k===0?'#ffffff':'#c8dd1e';let f=19;c.font=`700 ${f}px ${F}`;while(k>0&&c.measureText(String(v)).width>cols[k][1]-10&&f>10){f--;c.font=`700 ${f}px ${F}`}c.fillText(String(v),k===0?M+12:px(k,cols[k][2]),y+28)});y+=52}
    y+=24});
  return cv;
}
function paginarSecoes(secoes,max=45){const tot=secoes.reduce((a,s)=>a+s.linhas.length,0);if(tot<=max+10)return [secoes];
  const P=[];let cur=[],n=0;const fecha=()=>{if(cur.length){P.push(cur);cur=[];n=0}};
  secoes.forEach(s=>{const L=s.linhas;if(!L.length){cur.push(s);n+=3;return}let i=0;
    while(i<L.length){if(n>=max-3)fecha();const k=Math.min(L.length-i,max-n);cur.push(Object.assign({},s,{cab:i?s.cab+' (continuação)':s.cab,linhas:L.slice(i,i+k),cores:s.cores?s.cores.slice(i,i+k):s.cores,total:i+k>=L.length?s.total:null}));n+=k+3;i+=k}});
  fecha();return P}
const blobDe=(cv,t,q)=>new Promise((ok,no)=>cv.toBlob(b=>b?ok(b):no(new Error('toBlob')),t||'image/png',q));
const nomeArq=s=>s.replace(/[\\/:*?"<>|]/g,'-');
async function enviarImg(titulo,secoes,nome,pdf){if(!secoes.some(s=>s.linhas.length)){toast('Nada para mostrar');return}
  try{if(pdf){const P=paginarSecoes(secoes),cvs=P.map((p,k)=>gImagem(P.length>1?`${titulo} · pág. ${k+1}/${P.length}`:titulo,p));return await compartilharArquivo(montarPdf(cvs),nomeArq(nome)+'.pdf','application/pdf')}
    await compartilharArquivo(await blobDe(gImagem(titulo,secoes)),nomeArq(nome)+'.png','image/png')}
  catch(e){console.error(e);toast(e&&e.grande?'Muitas linhas para uma foto só: use o PDF (sai em páginas)':pdf?'Não consegui gerar o PDF':'Não consegui gerar a imagem')}}
async function pdfVarias(pags,nome){try{toast('Gerando…',6000);const cvs=[];pags.forEach(pg=>{const P=paginarSecoes(pg.sec);P.forEach((p,k)=>cvs.push(gImagem(P.length>1?`${pg.tit} · pág. ${k+1}/${P.length}`:pg.tit,p)))});
  await compartilharArquivo(montarPdf(cvs),nomeArq(nome)+'.pdf','application/pdf');$('toast').hidden=true}catch(e){console.error(e);toast('Não consegui gerar o PDF')}}
function montarPdf(cvs){const enc=new TextEncoder(),partes=[],offs=[];let tam=0;const add=d=>{const b=typeof d==='string'?enc.encode(d):d;partes.push(b);tam+=b.length};
  const obj=(n,txt,bin)=>{offs[n]=tam;add(`${n} 0 obj\n`+txt);if(bin){add(bin);add('\nendstream')}add('\nendobj\n')};
  add('%PDF-1.4\n');const n=cvs.length,kids=cvs.map((c,i)=>3+i*3);
  const imgs=cvs.map(c=>{const u=c.toDataURL('image/jpeg',0.8),b=atob(u.split(',')[1]),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a});
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,`<< /Type /Pages /Count ${n} /Kids [${kids.map(k=>k+' 0 R').join(' ')}] >>`);
  cvs.forEach((c,i)=>{const pg=3+i*3,ct=pg+1,im=pg+2,pw=c.width>c.height?841.89:595.28,ph=(pw*c.height/c.width).toFixed(2),cmd=`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(pg,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    obj(ct,`<< /Length ${cmd.length} >>\nstream\n${cmd}\nendstream`);
    obj(im,`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgs[i].length} >>\nstream\n`,imgs[i])});
  const tot=3+n*3,xref=tam;let s=`xref\n0 ${tot}\n0000000000 65535 f \n`;for(let i=1;i<tot;i++)s+=String(offs[i]).padStart(10,'0')+' 00000 n \n';
  add(s+`trailer\n<< /Size ${tot} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);return new Blob(partes,{type:'application/pdf'})}

/* ---------- Excel (.xlsx gerado no próprio aparelho, sem internet) ---------- */
const XT='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zip(files){const enc=new TextEncoder(),parts=[],central=[];let off=0;
  for(const [name,txt] of files){const nb=enc.encode(name),d=enc.encode(txt),crc=crc32(d),h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(12,0x21,true);h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nb.length,true);
    parts.push(new Uint8Array(h.buffer),nb,d);const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(14,0x21,true);c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+d.length}
  const cs=central.reduce((a,b)=>a+b.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
  return new Blob([...parts,...central,new Uint8Array(e.buffer)],{type:XT})}
const xe=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
function colL(i){let s='';i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s}
function sheetXml(rows,widths){const cols='<cols>'+widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')+'</cols>';
  const body=rows.map((r,ri)=>`<row r="${ri+1}">`+r.map((c,ci)=>{if(c==null)return '';const ref=colL(ci)+(ri+1),st=c.s?` s="${c.s}"`:'';
    if(typeof c.v==='number')return `<c r="${ref}"${st}><v>${c.v}</v></c>`;return `<c r="${ref}"${st} t="inlineStr"><is><t>${xe(c.v)}</t></is></c>`}).join('')+'</row>').join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${body}</sheetData></worksheet>`}
function montarXlsx(ws){
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5"><numFmt numFmtId="173" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="#,##0"/><numFmt numFmtId="172" formatCode="[h]:mm"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4B555D"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3E7EA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="21">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="166" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="172" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="172" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="172" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="172" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="173" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const ct=ws.map((w,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  const nomes=[];ws.forEach(w=>{let n=xe(String(w[0]).replace(/[\\\/?*\[\]:]/g,'-').slice(0,31)),b=n,i=2;while(nomes.includes(n))n=b.slice(0,28)+' '+i++;nomes.push(n)});
  return zip([
    ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ct}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes.map((n,i)=>`<sheet name="${n}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ws.map((w,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${ws.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',styles],...ws.map((w,i)=>[`xl/worksheets/sheet${i+1}.xml`,sheetXml(w[1],w[2])])])}
async function gExcel(nome,abas){try{const ws=abas.map(([n,cab,ls,w])=>[n,[cab.map(t=>({v:t,s:1})),...ls],w||cab.map(()=>14)]);await compartilharArquivo(montarXlsx(ws),nomeArq(nome)+'.xlsx',XT)}catch(e){console.error(e);toast('Não consegui gerar o Excel')}}
/* no celular abre o compartilhar; no computador baixa direto */
function baixar(blob,nome){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=String(nome).normalize('NFD').replace(/[̀-ͯ]/g,'');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),120000)}
async function compartilharArquivo(blob,nome,tipo){
  const f=new File([blob],nome,{type:tipo});let pode=false;try{pode=!!(navigator.canShare&&navigator.canShare({files:[f]}))}catch(e){}
  const movel=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(!movel||!pode){baixar(blob,nome);return}
  try{await navigator.share({files:[f]})}catch(x){if(x&&x.name==='AbortError')return;
    if(x&&x.name==='NotAllowedError'){janela(`<h3>Arquivo pronto</h3><p class="note">${esc(nome)}</p><div class="jBtns"><button class="primary" data-j="a">📤 Abrir</button></div>`,(j,fechar)=>j.querySelector('[data-j=a]').onclick=async()=>{fechar();try{await navigator.share({files:[f]})}catch(e){if(e.name!=='AbortError')baixar(blob,nome)}});return}
    baixar(blob,nome)}}

/* ---------- atualização automática do app ---------- */
async function checarVersao(forcar){try{const v=String((await (await fetch('versao.json?t='+Date.now(),{cache:'no-store'})).json()).versao||'');
  if(!v||v===VERSAO)return 'igual';if(!forcar&&ocupado())return 'ocupado';if(forcar)toast(`Versão nova (v${v}) encontrada. Atualizando o app…`,4000);
  try{const r=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration();if(r)await r.update()}catch(e){}
  location.reload();return 'nova'}catch(e){return 'erro'}}
/* <svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>: confere a versão do app (recarrega se houver nova) e busca os dados; mostra o resultado */
$('btnAtualizar').onclick=async()=>{const bt=$('btnAtualizar');bt.classList.add('girando');
  /* versão e dados ao mesmo tempo (mais rápido); se já havia uma atualização automática em andamento, espera ela terminar */
  const t0=ler(K.ult,'');const [r]=await Promise.all([checarVersao(true),sincronizar(true)]);if(r==='nova')return;for(let i=0;i<40&&sincronizando;i++)await new Promise(ok=>setTimeout(ok,500));
  bt.classList.remove('girando');const okSync=online&&ler(K.ult,'')!==t0;
  toast(!okSync?'Não foi possível buscar os dados agora. Os dados salvos no aparelho continuam valendo; tente de novo em instantes.':r==='igual'?`Dados atualizados. O app já está na versão mais recente (v${VERSAO}).`:'Dados atualizados.',3500)};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){checarVersao();sincronizar()}});
window.addEventListener('online',()=>sincronizar());
setInterval(()=>{if(document.visibilityState==='visible'){sincronizar();checarVersao()}},60000);
/* v257: na tela do Ponto pessoal confere a nuvem a cada 15 s (o que for batido em outro aparelho aparece logo) */
setInterval(()=>{if(document.visibilityState==='visible'&&tela==='pess'&&!ocupado())sincronizar()},15000);
/* aviso de ponto não lançado: 18h, 19h e 20h, só nos aparelhos marcados em Configurações › Usuários */
const HORAS_AVISO=[18,19,20];
const avisaEste=()=>{if(!disp)return false;const p=db.cad['perm-'+disp.id];return !!(p&&!p.del&&p.avisar)};
function faltamLancar(d){d=d||hoje();if(e52(d)||dow(d)===0||feriado(d))return [];
  return ativos().filter(f=>f.avisar!==false&&!escDe(f.id)&&liberada(fz(f))&&(f.criado||'')<=d).filter(f=>{const p=ponto(d,f.id);if(!marcaPonto(f))return !sitFixo(f,d);if(p&&(p.sit||(p.ent&&p.sai)))return false;
    /* v251: dia sem nada marcado que já virou falta automática (18h) não entra no aviso; só quem bateu e falta completar */
    const vaz=!p||(!p.ent&&!p.sai&&!(p.almI&&p.almI!=='-')&&!(p.almF&&p.almF!=='-'));return !(vaz&&faltaAuto(d,f.id))})}
function notificar(tit,txt){try{if(!('Notification' in window)||Notification.permission!=='granted')return false;
  const op={body:txt,icon:'icone-192.png',badge:'icone-192.png',tag:'ponto-aviso',renotify:true};
  if(navigator.serviceWorker&&navigator.serviceWorker.controller)navigator.serviceWorker.ready.then(r=>r.showNotification(tit,op)).catch(()=>{try{new Notification(tit,op)}catch(e){}});else new Notification(tit,op);return true}catch(e){return false}}
function checarAviso(){if(!avisaEste())return;const h=new Date().getHours();if(!HORAS_AVISO.includes(h))return;const k='rp_aviso_'+hoje()+'_'+h;if(ler(k,''))return;
  const L=faltamLancar();if(!L.length)return;gravar(k,'1');const nc=nomesCurtos(L),nomes=L.slice(0,6).map(f=>nc[f.id]).join(', ')+(L.length>6?` e mais ${L.length-6}`:'');
  const txt=`Falta lançar o ponto de ${L.length} funcionário(s) hoje: ${nomes}.`;notificar('Funcionários · ponto pendente',txt);
  if(document.visibilityState==='visible')janela(`<h3>🔔 Ponto pendente</h3><p class="note">${esc(txt)}</p><div class="jBtns"><button data-q="c">Depois</button><button class="primary" data-q="r">Lançar agora</button></div>`,(j,fq)=>j.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(!b)return;fq();if(b.dataset.q==='r'&&acesso().reg){D.irDia=hoje();ir('reg')}}))}
/* ao entrar no app: avisa se ficou funcionário sem ponto no último dia de expediente (dia anterior) */
function diaAnteriorExp(){let d=somaDias(hoje(),-1);for(let i=0;i<4&&(dow(d)===0||feriado(d));i++)d=somaDias(d,-1);return d}
function checarAvisoAnterior(){if(!avisaEste()||Date.now()-(Number(ler('rp_ultAvisoAnt',0))||0)<60*60000)return;if(document.querySelector('.fundo'))return;const d=diaAnteriorExp(),L=faltamLancar(d);if(!L.length)return;gravar('rp_ultAvisoAnt',Date.now());
  const nc=nomesCurtos(L),nomes=L.slice(0,8).map(f=>nc[f.id]).join(', ')+(L.length>8?` e mais ${L.length-8}`:''),qd=`${SEM[dow(d)]} ${dB(d)}`;
  janela(`<h3>🔔 Ponto do dia anterior</h3><p class="note">Ficou faltando registrar o ponto de <b>${L.length} funcionário(s)</b> em ${esc(qd)}: ${esc(nomes)}.</p><div class="jBtns"><button data-q="c">Depois</button><button class="primary" data-q="r">Lançar agora</button></div>`,(j,fq)=>j.addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(!b)return;fq();if(b.dataset.q==='r'&&acesso().reg){D.irDia=d;ir('reg')}}))}
setInterval(checarAviso,30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(checarAvisoAnterior,3000)});setTimeout(checarAvisoAnterior,7000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(checarAviso,2500)});setTimeout(checarAviso,6000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

/* ---------- v120: PONTO PESSOAL (o próprio funcionário bate o ponto: hora real + foto selfie + localização) ---------- */
const PP_ETAPAS=[['ent','Entrada','☀️'],['almI','Saída para o almoço','🍽'],['almF','Volta do almoço','🔙'],['sai','Saída (fim do dia)','🏁']];
const PP_ETN=Object.fromEntries(PP_ETAPAS.map(e=>[e[0],e[1]]));
const PP_ULT={ent:'Você bateu a entrada',almI:'Você saiu para o almoço',almF:'Você voltou do almoço',sai:'Você bateu a saída final'};
const PP={fid:null,mes:null,dia:hoje(),funcs:null,funcs_v:null,st:'todos',obs:''};
/* v202: funcionário de dia completo (fixo, não marca ponto) não bate ponto pessoal nem aparece para liberar */
const ppLiberados=()=>{const c=acesso();return (c.pess||[]).map(id=>db.funcs[id]).filter(f=>f&&!f.del&&f.ativo!==false&&marcaPonto(f))};
const hmAgora=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
/* próxima batida do dia: entrada → (almoço saída → volta) → saída; almoço é opcional (sem bater, fica o almoço padrão 12:00–14:00) */
function ppProximas(p){p=p||{};if(escDe(p.func)){if(!p.ent)return ['ent'];return p.sai?[]:['sai']}if(!p.ent)return ['ent'];if(p.sai)return [];
  /* v234: quem entra depois do início do almoço padrão (ex.: 13h em diante) não tem almoço: só a saída */
  const semAlmAuto=!p.almI&&!p.almF&&min(p.ent)>=min(cfgF(p.func,p.data).almI);
  if(!p.almI||p.almI==='-')return p.almI==='-'||semAlmAuto||(!p.almF&&almPad(p))?['sai']:['almI','sai'];if(!p.almF)return ['almF'];return ['sai']}
/* fotos: ficam guardadas no aparelho até subir para a nuvem (Google Drive) */
const K_FOTOS='rp_fotosFila';
async function enviarFotos(){const q=ler(K_FOTOS,{});const ids=Object.keys(q);if(!ids.length||!apiUrl())return;
  for(const id of ids){try{const r=await fetch(apiUrl(),{method:'POST',body:JSON.stringify({acao:'foto',id,img:q[id]})});const j=await r.json();if(!j.ok)break;const q2=ler(K_FOTOS,{});delete q2[id];gravar(K_FOTOS,q2)}catch(e){break}}}
const FOTO_CACHE={};
/* v232: foto abre na hora: fica guardada no aparelho (IndexedDB) depois da 1ª vez, e as fotos da lista de Pontos pessoais
   já vão sendo baixadas por trás (2 de cada vez), antes de tocar na batida */
const FOTO_IDB=(()=>{let pr=null;const abrir=()=>pr||(pr=new Promise((ok,no)=>{try{const r=indexedDB.open('fjk_ponto_fotos',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}}));
  const tx=(m,f)=>abrir().then(d=>new Promise((ok,no)=>{const t=d.transaction('f',m),q=f(t.objectStore('f'));t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>no(t.error)}));
  return {get:k=>tx('readonly',st=>st.get(k)).catch(()=>null),put:(k,v)=>tx('readwrite',st=>st.put(v,k)).catch(()=>{})}})();
const FOTO_PEND={};
async function pegaFoto(id){if(!id)return null;const q=ler(K_FOTOS,{});if(q[id])return q[id];if(FOTO_CACHE[id])return FOTO_CACHE[id];
  if(FOTO_PEND[id])return FOTO_PEND[id];
  return FOTO_PEND[id]=(async()=>{try{const g=await FOTO_IDB.get(id);if(g){FOTO_CACHE[id]=g;return g}}catch(e){}
    try{const j=await (await fetch(apiUrl()+'?acao=foto&id='+encodeURIComponent(id),{cache:'no-store'})).json();if(j.ok&&j.img){FOTO_CACHE[id]=j.img;FOTO_IDB.put(id,j.img);return j.img}}catch(e){}return null})().finally(()=>{delete FOTO_PEND[id]})}
let FOTO_FILA=[],fotoAtivas=0;
function fotoPrefetch(ids){const novos=ids.filter(id=>id&&!FOTO_CACHE[id]&&!FOTO_FILA.includes(id));FOTO_FILA=novos.concat(FOTO_FILA.filter(id=>!novos.includes(id))).slice(0,80);fotoProx()}
function fotoProx(){while(fotoAtivas<2&&FOTO_FILA.length&&navigator.onLine!==false){const id=FOTO_FILA.shift();if(FOTO_CACHE[id])continue;fotoAtivas++;pegaFoto(id).finally(()=>{fotoAtivas--;fotoProx()})}}
/* reduz a foto (cabe na nuvem e sobe rápido mesmo com internet fraca) */
function reduzFoto(file){return new Promise((ok,no)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const M=640,s=Math.min(1,M/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',0.62))};im.onerror=()=>{URL.revokeObjectURL(u);no(new Error('foto'))};im.src=u})}
function pegaLocal(){return new Promise(ok=>{if(!navigator.geolocation){ok(null);return}let feito=false;const fim=v=>{if(!feito){feito=true;ok(v)}};
  setTimeout(()=>fim(null),24000);const vale=p=>{const id=Math.round((Date.now()-(p.timestamp||Date.now()))/60000);fim(Object.assign({lat:+p.coords.latitude.toFixed(6),lng:+p.coords.longitude.toFixed(6),prec:Math.round(p.coords.accuracy||0)},id>=3?{idade:id}:{}))};
  /* v259: se o GPS preciso falhar (comum no almoço, sem o tempo da foto), tenta de novo com a localização comum do aparelho.
     v310: tablets sem GPS (localização só pelo Wi-Fi) às vezes não respondem; por último usa a última localização que o aparelho
     conseguiu na última hora, gravando há quantos minutos ela foi obtida (aparece no detalhe da batida). */
  const ultima=()=>navigator.geolocation.getCurrentPosition(vale,()=>fim(null),{enableHighAccuracy:false,timeout:3000,maximumAge:3600000});
  navigator.geolocation.getCurrentPosition(vale,()=>navigator.geolocation.getCurrentPosition(vale,ultima,{enableHighAccuracy:false,timeout:10000,maximumAge:120000}),{enableHighAccuracy:true,timeout:9000,maximumAge:0})})}
/* v124: informações do aparelho gravadas em cada batida (qual aparelho, sistema, navegador, tela, internet) */
function infoAparelhoUA(ua){let so='',m;if((m=ua.match(/iPhone OS ([\d_]+)/)))so='iPhone · iOS '+m[1].replace(/_/g,'.');else if((m=ua.match(/iPad.*OS ([\d_]+)/)))so='iPad · iOS '+m[1].replace(/_/g,'.');else if((m=ua.match(/Android ([\d.]+);\s*([^;)]+)/)))so='Android '+m[1]+' · '+m[2].replace(/ Build.*/,'').trim();else if(/Macintosh/.test(ua))so='Mac/iPad';else if(/Windows/.test(ua))so='Windows';return so}
function infoAparelho(){const ua=navigator.userAgent||'';let so='',m;
  if((m=ua.match(/iPhone OS ([\d_]+)/)))so='iPhone · iOS '+m[1].replace(/_/g,'.');else if((m=ua.match(/iPad.*OS ([\d_]+)/)))so='iPad · iOS '+m[1].replace(/_/g,'.');else if((m=ua.match(/Android ([\d.]+);\s*([^;)]+)/)))so='Android '+m[1]+' · '+m[2].replace(/ Build.*/,'').trim();else if(/Mac OS X/.test(ua))so=navigator.maxTouchPoints>1?'iPad':'Mac';else if(/Windows/.test(ua))so='Windows';
  const nav=/CriOS|Chrome/.test(ua)?'Chrome':/FxiOS|Firefox/.test(ua)?'Firefox':/Safari/.test(ua)?'Safari':'';
  return {id:disp?disp.id:'',nome:disp?disp.nome:'',tipo:disp?disp.tipo:'',so,nav,app:(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone?'instalado':'navegador',tela:screen.width+'×'+screen.height,net:navigator.onLine?'com internet':'sem internet',v:VERSAO,ua:ua.slice(0,200)}}
/* bater: abre a câmera (selfie); a hora é a hora real do momento da foto e não pode ser mudada */
let PP_LOC=null;
const PP_FOTO=k=>k==='ent'||k==='sai'; // v138: foto só na entrada e na saída final
/* v143: depois da foto (ou do toque, quando não tem foto) pede a observação; OK sem escrever segue sem observação */
function ppPedeObs(k,hora){return new Promise(ok=>{let feito=false;
  janela(`<h3>${esc(PP_ETN[k])} · ${hora}</h3><div class="ppObsBox"><span class="rot">Observação (opcional)</span><textarea class="campo ppObsB" rows="2" placeholder="Se quiser, escreva aqui"></textarea></div><div class="jBtns"><button class="vermelho ppCanc" data-j="c">✕ Cancelar</button><button class="primary" data-j="ok">✓ Finalizar</button></div>`,(j,fq)=>{
    j.querySelector('[data-j=c]').onclick=()=>{if(feito)return;feito=true;fq();ok(null)};
    j.querySelector('[data-j=ok]').onclick=()=>{if(feito)return;feito=true;const t=(j.querySelector('.ppObsB')||{}).value||'';fq();ok(t)}},true)})}
/* v257: antes de bater, busca na nuvem o que foi batido em outro aparelho (celular, tablet...) para seguir a sequência certa */
async function syncAgora(ms){if(!navigator.onLine||!apiUrl())return;const t0=Date.now();while(sincronizando&&Date.now()-t0<(ms||6000))await new Promise(r=>setTimeout(r,150));
  await Promise.race([sincronizar(),new Promise(r=>setTimeout(r,ms||6000))])}
async function ppBater(fid,k){const f=db.funcs[fid];if(!f)return;
  /* v262: sábado — saída para o almoço pergunta se volta à tarde (se não, já bate a saída final); domingo/feriado — entrada pergunta se vai mesmo trabalhar */
  {const d0=hoje(),fe=feriado(d0),pg=(h)=>new Promise(ok=>janela(h,(j,fq)=>j.querySelectorAll('[data-j]').forEach(x=>x.onclick=()=>{fq();ok(x.dataset.j)}),true));
   if(k==='almI'&&dow(d0)===6&&!fe&&!e52(d0)){const r=await pg(`<h3>🍽 Sábado: sair para o almoço?</h3><p class="note">Hoje é sábado e o expediente vai até o meio-dia.</p><p><b>Você vai voltar para trabalhar à tarde?</b></p>
       <div class="ppSabBtns"><button class="verm" data-j="cancela">✕ Cancelar</button><button class="ppSabSim" data-j="sim">🍽 Sim, vou trabalhar à tarde</button><button class="ppSabNao" data-j="nao">🏁 Não, quero bater a saída final</button></div>`);if(r==='cancela')return;if(r==='nao')k='sai'}
   if(k==='ent'&&((dow(d0)===0&&!e52(d0))||fe)){const r=await pg(`<h3>📅 Hoje não é dia útil</h3><p class="note">Hoje é ${fe?'feriado ('+esc(fe.nome||'')+')':'domingo'}, dia de folga.</p><p><b>Você realmente vai trabalhar hoje?</b></p>
       <div class="jBtns"><button class="vermelho" data-j="nao">✕ Não, cancelar</button><button class="primary" data-j="sim">✓ Sim, vou trabalhar</button></div>`);if(r!=='sim')return}
   /* v274: saída final sem ter batido o almoço (botão errado): confirma, com opção de sair para o almoço */
   if(k==='sai'&&!escDe(fid)){const pa0=ponto(hoje(),fid)||{};if(pa0.ent&&!pa0.almI&&!pa0.almF&&ppProximas(pa0).includes('almI')){const r=await pg(`<h3>🏁 Bater a saída final?</h3><p class="note">Você ainda não bateu a saída para o almoço. A saída final encerra o ponto de hoje.</p><p><b>O que você quer bater agora?</b></p>
       <div class="ppSabBtns"><button class="verm" data-j="cancela">✕ Cancelar</button><button class="ppSabSim" data-j="alm">🍽 Sair para o almoço</button><button class="ppSabNao" data-j="sai">🏁 Saída final (encerrar o dia)</button></div>`);if(r==='cancela')return;if(r==='alm')k='almI'}}}
  if(navigator.onLine){janela(`<div class="ppSalvando"><div class="ppGira">⏳</div><b>Conferindo o ponto…</b><span>Aguarde.</span></div>`,()=>{},true);await syncAgora(6000);fecharTudo();
    const pa=ponto(escDe(fid)?ppDiaAtivo(fid):hoje(),fid)||{};if(!ppProximas(pa).includes(k)){render();aviso('Ponto já batido em outro aparelho',`O ponto de ${esc(f.nome)} foi atualizado com o que foi batido em outro aparelho. Confira a próxima batida na tela.`);return}}
  ppBater2(fid,k)}
const apFixo=()=>{if(!disp)return false;const p=db.cad['perm-'+disp.id];return !!(p&&!p.del&&p.fixo)}; // v308: aparelho fixo no local, sem GPS
function ppBater2(fid,k){const f=db.funcs[fid];if(!f)return;PP_LOC=apFixo()?Promise.resolve({fixo:true,ap:disp.nome||''}):pegaLocal(); // já começa a buscar o local enquanto tira a foto
  const comFoto=PP_FOTO(k);let inp=null;
  const vai=async file=>{
    const quando=new Date(),dia=escDe(fid)?ppDiaAtivo(fid):chave(quando),hora=pad(quando.getHours())+':'+pad(quando.getMinutes());
    const obsP=await ppPedeObs(k,hora);if(obsP===null){PP.obs='';render();return} // cancelou: não bate o ponto
    PP.obs=obsP;
    janela(`<div class="ppSalvando"><div class="ppGira">⏳</div><b>Registrando o ponto…</b><span>Aguarde.</span></div>`,()=>{},true);
    let img=null;if(file){try{img=await reduzFoto(file)}catch(e){}}
    let loc=await PP_LOC;fecharTudo();
    /* v260: só registra depois de conferir o GPS; se não pegou a localização, pede para tentar de novo */
    while(!loc){const r=await new Promise(ok=>janela(`<h3>📍 Localização não encontrada</h3><p class="note">O celular não informou a localização. Confira se a localização (GPS) está ligada e permitida para o app e toque em <b>Tentar de novo</b>.</p><p class="note">Se não conseguir, dá para registrar sem localização: o ponto fica marcado para o administrador conferir.</p>
        <div class="jBtns"><button class="vermelho" data-j="x">✕ Cancelar</button><button data-j="sem">Registrar sem localização</button><button class="primary" data-j="t"><svg class="icRec" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Tentar de novo</button></div>`,(j,fq)=>{j.querySelectorAll('[data-j]').forEach(x=>x.onclick=()=>{fq();ok(x.dataset.j)})},true));
      if(r==='x'){PP.obs='';render();return}if(r==='sem')break;
      janela(`<div class="ppSalvando"><div class="ppGira">📍</div><b>Buscando a localização…</b><span>Aguarde.</span></div>`,()=>{},true);loc=await pegaLocal();fecharTudo()}
    const p=Object.assign({id:dia+'|'+fid,data:dia,func:fid},ponto(dia,fid)||{});delete p.del;
    if(p[k]&&p[k]!=='-'){aviso('Já registrado',`${PP_ETN[k]} de hoje já foi registrada às ${p[k]}.`);render();return}
    const fotoId=img?('pp-'+dia+'-'+fid+'-'+k+'-'+uid()):'';
    if(img){const q=ler(K_FOTOS,{});q[fotoId]=img;gravar(K_FOTOS,q)}
    p[k]=hora;if(p.sit&&p.sit!=='feriado')p.sit='';const obsB=String(PP.obs||'').trim();if(obsB)p.obs=(p.obs?p.obs+' · ':'')+PP_ETN[k]+': '+obsB;PP.obs='';
    p.bat=Object.assign({},p.bat||{});p.bat[k]={t:quando.toISOString(),foto:fotoId,loc:loc||null,ap:disp?disp.nome:'',dev:infoAparelho()};if(obsB)p.bat[k].obs=obsB;
    salvarReg('pontos',p);enviarFila();enviarFotos();render();ppAgendaVolta();
    janela(`<div class="ppOk"><div class="ppOkIc">✅</div><b>${esc(PP_ETN[k])} registrada</b><div class="ppOkH">${hora}</div><span>${esc(f.nome)} · ${SEM[dow(dia)]} ${dB(dia)}</span>${obsB?`<span>📝 ${esc(obsB)}</span>`:''}${comFoto&&!img?'<span class="neg">📷 A foto não foi salva</span>':''}</div><div class="jBtns"><button class="primary" data-j="ok">OK</button></div>`,(j,fq)=>j.querySelector('[data-j=ok]').onclick=fq,true)};
  if(!comFoto){vai(null);return}
  /* v199: abre a câmera frontal (selfie) dentro do app; se o aparelho não deixar, cai no seletor de foto do aparelho */
  ppCamera().then(bl=>{if(bl===null)return;if(bl){vai(bl);return}
    inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.setAttribute('capture','user');inp.style.display='none';document.body.appendChild(inp);
    inp.onchange=()=>{const file=inp.files&&inp.files[0];inp.remove();if(!file)return;vai(file)};
    inp.click()})}
function ppCamera(){return new Promise(res=>{const md=navigator.mediaDevices;if(!md||!md.getUserMedia){res(undefined);return}
  md.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:1280},height:{ideal:960}},audio:false}).then(st=>{
    const fd=document.createElement('div');fd.className='ppCam';fd.innerHTML=`<div class="ppCamTit">📸 Foto do ponto</div><video autoplay playsinline muted></video><div class="ppCamBt"><button class="ppCamX">✕ Cancelar</button><button class="ppCamOk">📸 Tirar foto</button></div>`;document.body.appendChild(fd);
    const v=fd.querySelector('video');v.srcObject=st;v.play().catch(()=>{});let fim=false;
    const acaba=b=>{if(fim)return;fim=true;st.getTracks().forEach(t=>t.stop());fd.remove();res(b)};
    fd.querySelector('.ppCamX').onclick=()=>acaba(null);
    fd.querySelector('.ppCamOk').onclick=()=>{if(!v.videoWidth)return;const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0,c.width,c.height);c.toBlob(b=>acaba(b||undefined),'image/jpeg',0.85)};
  }).catch(()=>res(undefined))})}
/* v197: aparelho com mais de um funcionário: ao tocar no nome pede a senha (3 primeiros números do CPF, se tiver CPF cadastrado);
   botão para voltar à lista; 10 segundos depois de bater o ponto volta sozinho para a lista (v199: era 15) */
function ppPedeSenha(f,ok){const c3=soDig((f&&f.cpf)||'').slice(0,3);if(!f||c3.length<3||ppLiberados().length<2||(disp&&acessoDe(disp.id).gest)){ok();return} // v296: aparelho com acesso à Gestão não pede a senha
  /* v269: senha no padrão do sistema (mesmo teclado das senhas da Gestão) */
  pedirSenha(`🔒 ${f.nome} · 3 primeiros números do CPF`,c3).then(r=>{if(r)ok()})}
function ppAgendaVolta(){clearTimeout(PP.tVolta);if(ppLiberados().length<2)return;PP.tVolta=setTimeout(()=>{if(tela!=='pess'||!PP.fid)return;fecharTudo();PP.fid=null;render()},10000)}
/* tela do ponto pessoal: bem simples, botões grandes */
TELAS.pess={tit:'Ponto pessoal',ic:'⏱️',pai:'inicio'};
TELAS.gpess={tit:'Pontos pessoais',ic:'⏱️',pai:'gest'};
RENDER.pess=()=>{const L=ppLiberados();if(!L.length)return `<section class="panel"><p class="note">Nenhum funcionário liberado para este aparelho.</p></section>`;
  if(!PP.fid||!L.some(f=>f.id===PP.fid))PP.fid=L.length===1?L[0].id:null;
  if(!PP.fid)return `<section class="panel ppTela"><h2 class="ppTit">Quem vai bater o ponto?</h2><div class="ppLista">${L.map(f=>`<button class="ppNome" data-pp="quem" data-f="${f.id}">👤 ${esc(f.nome)}</button>`).join('')}</div></section>`;
  const f=db.funcs[PP.fid],d=ppDiaAtivo(PP.fid),p=ponto(d,f.id)||{},prox=ppProximas(p),po=ponto(somaDias(d,-1),f.id)||{},_v256=(prox[0]==='ent'&&navigator.onLine&&Date.now()-(PP.buscaTudo||0)>90000)?(PP.buscaTudo=Date.now(),setTimeout(()=>sincronizar(true),30)):0,sols=[...((p.bat&&p.bat.sol)||[]).map(s=>Object.assign({dia:'Hoje'},s))]; // v143: só as do dia
  const cel=k=>{const v=p[k]&&p[k]!=='-'?p[k]:'',b=p.bat&&p.bat[k];return `<div class="ppEt ${v?'ok':''}"><span>${PP_ETAPAS.find(e=>e[0]===k)[2]} ${PP_ETN[k]}</span><b>${v||((k==='almI'||k==='almF')&&almPad(p)?'padrão':'—')}</b>${v&&b?'<small>📷📍</small>':''}</div>`};
  return `<section class="panel ppTela">
    ${L.length>1?`<button class="ppVoltaLista" data-pp="trocar">◀ Voltar para a lista de funcionários</button><div class="ppQuem">👤 ${esc(f.nome)}</div>`:`<div class="ppQuem">👤 ${esc(f.nome)}</div>`}
    ${!prox.length&&p.ent?`<div class="ppData">${SEM[dow(d)]} ${dB(d)}</div>`:`<div class="ppRel"><span id="ppRel">${hmAgora()}</span><small>${SEM[dow(d)]} ${dB(d)}</small></div>`}
    ${p.sit&&!p.ent?`<p class="ppAvi">Hoje está lançado como <b>${esc(SITN[p.sit]||p.sit)}</b>.</p>`:''}
    <div class="ppBotoes">${prox.map(k=>`<button class="ppBater ${k==='sai'?'fim':k==='ent'?'ini':'alm'}" data-pp="bater" data-k="${k}">${PP_FOTO(k)?'📸':k==='almI'?'🍽':'🔙'} ${k==='ent'?'BATER ENTRADA':k==='almI'?'SAIR PARA O ALMOÇO':k==='almF'?'VOLTEI DO ALMOÇO':'BATER SAÍDA FINAL'}</button>`).join('')}
    ${!prox.length&&p.ent?`<div class="ppFeito">✅ Ponto de hoje completo</div>`:''}</div>

    ${prox.length?`${prox.includes('almI')&&prox.includes('sai')?`<p class="ppDica">Se não bater o almoço, fica o almoço padrão (12:00 às 14:00).</p>`:''}
    ${(()=>{const u=[...PP_ETAPAS].reverse().find(e=>p[e[0]]&&p[e[0]]!=='-');return u?`<div class="ppUlt">✓ ${PP_ULT[u[0]]} às <b>${p[u[0]]}</b></div>`:''})()}`:''}
    ${sols.length?`<div class="ppSols">${sols.map(s=>`<div class="${s.ok?'ok':''}">📝 <b>${s.dia}${s.k?' · '+esc(PP_ETN[s.k]):''}</b> ${esc(s.txt)}<small>${s.ok?'✓ Ajustado pelo administrador':'Aguardando o administrador'}</small></div>`).join('')}</div>`:''}
    <button class="ppErro" data-pp="erro">📝 Avisar erro ao administrador</button>
  </section>`};
/* v228: mapa da batida na própria tela: arrasta e aproxima/afasta com os dedos (pinça) ou com ➕ ➖; satélite ou mapa.
   Se o mapa não carregar (sem internet para o mapa), volta para o mapa do Google como antes. */
function ppLeaflet(){if(window.L&&window.L.map)return Promise.resolve();if(ppLeaflet.p)return ppLeaflet.p;
  ppLeaflet.p=new Promise((ok,no)=>{const c=document.createElement('link');c.rel='stylesheet';c.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';document.head.appendChild(c);
    const sc=document.createElement('script');sc.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';sc.onload=()=>ok();sc.onerror=()=>{ppLeaflet.p=null;no(new Error('leaflet'))};document.head.appendChild(sc)});return ppLeaflet.p}
function ppMapaIni(el){const lat=+el.dataset.lat,lng=+el.dataset.lng,prec=+el.dataset.prec||0;
  const vGoogle=()=>{if(!el.isConnected)return;const f=document.createElement('iframe');f.className='ppMapa';f.loading='lazy';f.src=el.dataset.gm;f.allowFullscreen=true;el.replaceWith(f)};
  ppLeaflet().then(()=>{if(!el.isConnected)return;const Lf=window.L;
    const sat=Lf.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:21,attribution:'Esri'}),
      rua=Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:21,attribution:'© OpenStreetMap'});
    const m=Lf.map(el,{center:[lat,lng],zoom:17,maxZoom:21,zoomControl:false,layers:[sat],tap:true});
    if(prec>0)Lf.circle([lat,lng],{radius:prec,color:'#1565c0',weight:1,fillOpacity:.12}).addTo(m);
    Lf.circleMarker([lat,lng],{radius:9,color:'#fff',weight:3,fillColor:'#d32f2f',fillOpacity:1}).addTo(m);
    el._m=m;el._camadas={k:sat,m:rua};setTimeout(()=>m.invalidateSize(),250)}).catch(vGoogle)}
document.addEventListener('click',e=>{const im=e.target.closest('[data-ppzoom]');if(!im)return;const f=document.createElement('div');f.className='ppFotoGr';f.innerHTML=`<img src="${im.src}" alt=""><button type="button" class="ppFotoX">✕</button>`;
  f.addEventListener('click',()=>f.remove());document.body.appendChild(f)});
document.addEventListener('click',e=>{const b=e.target.closest('[data-mz],[data-mg]');if(!b)return;const j=b.closest('.janela'),f=j&&j.querySelector('.ppMapa');if(!f)return;
  if(b.dataset.mg){const g=f.classList.toggle('grande');b.textContent=g?'⛶ Diminuir':'⛶ Ampliar';if(f._m)setTimeout(()=>f._m.invalidateSize(),60);return}
  if(f._m){Number(b.dataset.mz)>0?f._m.zoomIn():f._m.zoomOut();return}
  const m=f.src.match(/([?&])z=(\d+)/),z=Math.max(3,Math.min(21,(m?Number(m[2]):17)+Number(b.dataset.mz)));f.src=m?f.src.replace(/([?&])z=\d+/,'$1z='+z):f.src+'&z='+z});
document.addEventListener('click',e=>{const b=e.target.closest('[data-mt]');if(!b)return;const j=b.closest('.janela'),f=j&&j.querySelector('.ppMapa');if(!f)return;
  if(f._m){const c=f._camadas;Object.values(c).forEach(x=>f._m.removeLayer(x));c[b.dataset.mt].addTo(f._m);j.querySelectorAll('[data-mt]').forEach(x=>x.classList.toggle('sel',x===b));return}f.src=f.src.replace(/([?&])t=[a-z]+/,'$1t='+b.dataset.mt);j.querySelectorAll('[data-mt]').forEach(x=>x.classList.toggle('sel',x===b))}); // v160: satélite/mapa
setInterval(()=>{const el=document.getElementById('ppRel');if(el)el.textContent=hmAgora()},5000);
document.addEventListener('input',e=>{const t=e.target;if(!t||!t.classList||!t.classList.contains('ppObsB'))return;PP.obs=t.value;t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px'});
document.addEventListener('click',e=>{const b=e.target.closest('[data-pp]');if(!b||tela!=='pess')return;const k=b.dataset.pp;
  if(k==='quem'){const fid=b.dataset.f;ppPedeSenha(db.funcs[fid],()=>{PP.fid=fid;render();syncAgora(6000)});return}
  if(k==='trocar'){clearTimeout(PP.tVolta);PP.fid=null;render();return}
  if(k==='bater'){ppBater(PP.fid,b.dataset.k);return}
  if(k==='erro'){const fid=PP.fid;let dia=hoje(),et='',txt='';const ont=somaDias(hoje(),-1);
    const html=()=>`<h3>📝 Avisar ao administrador</h3>
      <div><span class="rot">Qual dia</span><div class="chips ppCh">${[[ont,'Ontem'],[hoje(),'Hoje']].map(([d,t])=>`<button data-j="dia" data-v="${d}" class="${dia===d?'sel':''}">${t}<small> ${dB(d).slice(0,5)}</small></button>`).join('')}</div></div>
      <div><span class="rot">Qual ponto</span><div class="chips ppCh ppCh2">${PP_ETAPAS.map(x=>`<button data-j="et" data-v="${x[0]}" class="${et===x[0]?'sel':''}">${x[0]==='almI'?'Saída pro almoço':x[0]==='sai'?'Saída final':x[1]}</button>`).join('')}</div></div>
      <div><span class="rot">Observação</span><textarea class="campo ppObs" rows="4" data-j="txt" placeholder="Ex.: esqueci de bater, cheguei às 7:00">${esc(txt)}</textarea></div>
      <div class="jBtns"><button data-j="c">Cancelar</button><button class="primary" data-j="s">Enviar</button></div>`;
    janela(html(),(j,fq)=>{const redes=()=>{txt=(j.querySelector('.ppObs')||{}).value||txt;j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fq};
      const cresce=t=>{if(!t)return;t.style.height='auto';t.style.height=Math.max(t.scrollHeight+2,0)+'px'};j.addEventListener('input',ev=>{if(ev.target.classList.contains('ppObs')){txt=ev.target.value;cresce(ev.target)}});
      j.addEventListener('click',ev=>{const x=ev.target.closest('[data-j]');if(!x)return;const q=x.dataset.j;
      if(q==='dia'){dia=x.dataset.v;redes();cresce(j.querySelector('.ppObs'));return}if(q==='et'){et=x.dataset.v;redes();cresce(j.querySelector('.ppObs'));return}
      if(q==='c'){fq();return}
      if(q==='s'){if(!et){toast('Marque qual ponto');return}if(!txt.trim()){toast('Escreva a observação');return}const p=Object.assign({id:dia+'|'+fid,data:dia,func:fid},ponto(dia,fid)||{});delete p.del;
        p.bat=Object.assign({},p.bat||{});p.bat.sol=[...(p.bat.sol||[]),{t:agora(),k:et,txt:txt.trim(),ap:disp?disp.nome:'',ok:false}];salvarReg('pontos',p);fq();render();aviso('Enviado','O administrador vai conferir e ajustar o seu ponto.')}})})}
});
/* ---------- Gestão › Pontos pessoais: confere foto e local de cada batida ---------- */
const ppTem=p=>p&&!p.del&&p.bat&&(PP_ETAPAS.some(e=>p.bat[e[0]])||(p.bat.sol||[]).length);
/* v223: em Pontos pessoais aparece também o dia de quem usa o ponto pessoal (aparelho só do ponto pessoal), mesmo com horário lançado à mão */
const ppFuncsPess=()=>{const s=new Set();vivos('cad').forEach(c=>{if(c.tipo!=='perm'||c.inativo)return;const ap=db.aparelhos[c.disp];if(!ap||ap.del)return;const r=c.reg!==undefined?!!c.reg:true,g=c.gest!==undefined?!!c.gest:!c.soReg;if(r||g||c.ver)return;(c.pess||[]).forEach(f=>s.add(f))});return s};
const ppLista=p=>{if(ppTem(p))return true;if(!p||p.del||!PP_ETAPAS.some(e=>p[e[0]]&&p[e[0]]!=='-'))return false;return (ppLista._s||ppFuncsPess()).has(p.func)};
const ppComBat=p=>p.bat?p:Object.assign({},p,{bat:{}});
/* v187: horas extras do dia e batidas que fugiram do padrão (mais de 1 h extra no dia) */
const ppHE=p=>{const r=calc(p,p.data);return (r.heU||0)+(r.heE||0)};
/* v227: dia com horas a menos aparece negativo (vermelho) na coluna H. extras */
const ppMenos=p=>{const r=calc(p,p.data);return r.inc||r.vazio?0:(r.menos||0)};
function ppFora(p){const o={};if(ppHE(p)<=60)return o;const c=cfgF(p.func,p.data),T=10,d=p.data,esp=especial(d)||p.sit==='feriado',sab=dow(d)===6&&!e52(d),v=k=>p[k]&&p[k]!=='-'?min(p[k]):null;
  if(esp){['ent','almI','almF','sai'].forEach(k=>{if(v(k)!=null)o[k]=1});return o}
  if(v('ent')!=null&&v('ent')<min(c.ent)-T)o.ent=1;
  const sp=min(sab?c.saiSab:c.sai);if(v('sai')!=null){let x=v('sai');if(v('ent')!=null&&x<=v('ent'))x+=1440;if(x>sp+T)o.sai=1}
  if(v('almI')!=null&&v('almF')!=null&&(v('almF')-v('almI'))<(min(c.almF)-min(c.almI))-T){o.almI=1;o.almF=1} // almoço mais curto que o padrão
  if(!Object.keys(o).length&&v('sai')!=null)o.sai=1;return o}
/* a conferir: batida com observação ainda não conferida, sem foto/localização, ou que gerou mais de 1 h extra no dia (fora do padrão), ou aviso de erro aberto */
const ppAlvo=(p,k)=>{const b=p.bat[k];if(!b||b.conf)return false;return !!b.obs||(PP_FOTO(k)&&!b.foto)||!b.loc||!!ppFora(p)[k]};
/* v261: hora extra acima de 1h fica amarela na coluna H. extras (não nas batidas) até ser conferida */
const ppHEpend=p=>Object.keys(ppFora(p)).some(k=>p.bat&&p.bat[k]&&!p.bat[k].conf);
/* v283: dia que já passou e ficou sem a saída final também vai para "a conferir" (linha amarela) */
const ppAbPass=p=>!!p&&p.data<hoje()&&!p.sit&&!(p.sai&&p.sai!=='-');
const ppPend=p=>PP_ETAPAS.some(e=>ppAlvo(p,e[0]))||(p.bat.sol||[]).some(s=>!s.ok)||ppAbPass(p);
const ppAviso=p=>(p.bat.sol||[]).some(s=>!s.ok)||PP_ETAPAS.some(e=>p.bat[e[0]]&&p.bat[e[0]].obs);
/* v220: Visualizar: os botões de alterar não funcionam (e ficam escondidos) */
document.addEventListener('click',e=>{if(perfil!=='ver')return;const b=e.target.closest('[data-a="fxEd"],[data-a="fDia"],[data-a="fDiaQ"],[data-a="fHora"],[data-j="ed"],[data-j="apg"],[data-j="ok"],[data-j="d"],[data-pg="sol"]');if(!b)return;e.preventDefault();e.stopPropagation();bloqVer('x')},true);
/* v215: filtro Dia em Pontos pessoais (Todos ou um dia do mês, com ◀ ▶) */
const ppDiaOps=()=>[['','Todos'],...diasDoMes(PP.mes).filter(d=>d<=hoje()).reverse().map(d=>[d,`${SEM[dow(d)]} ${dB(d)}`])];
/* v215: Mês com opção Todos (toque na caixa); abre no mês atual */
const ppMesOps=()=>[['','Todos'],...[...new Set((()=>{ppLista._s=ppFuncsPess();const r=vivos('pontos').filter(ppLista);ppLista._s=null;return r})().map(p=>p.data.slice(0,7)).concat([mesDe(hoje())]))].sort().reverse().map(m=>[m,mesNome(m)])];
const ppNavMes=()=>`<div class="fLin"><span class="fLbl">Mês</span><button class="gSeta" data-a="mPasso" data-n="-1">◀</button><div class="fCaixa fMesCx">${PP.mes!==mesDe(hoje())?`<button class="volHojeP" data-a="mHoje">↺ Mês atual</button>`:''}<button class="campo" data-pg="mAbrir" style="justify-content:center"><span>${PP.mes?mesNome(PP.mes):'Todos'}</span></button></div><button class="gSeta" data-a="mPasso" data-n="1">▶</button></div>`;
RENDER.gpess=()=>{if(PP.mes==null)PP.mes=mesDe(hoje());if(!PP.mes)PP.dia='';if(PP.dia&&!PP.dia.startsWith(PP.mes))PP.dia='';
  ppLista._s=ppFuncsPess();const base=vivos('pontos').filter(p=>ppLista(p)&&p.data.startsWith(PP.mes)&&(!PP.dia||p.data===PP.dia)&&db.funcs[p.func]&&liberada(fz(db.funcs[p.func]))).map(ppComBat);ppLista._s=null;
  /* v159: filtros Mês, Fazenda, Setor e Funcionário (encadeados) */
  const fzs=[...new Set(base.map(p=>fz(db.funcs[p.func])))].sort(ordFz),FZ=filtroSet(PP,'fazendas',fzs),b1=base.filter(p=>FZ.has(fz(db.funcs[p.func])));
  const sts=[...new Set(b1.map(p=>st(db.funcs[p.func])))].sort(ordPt),SE=filtroSet(PP,'setores',sts),b2=b1.filter(p=>SE.has(st(db.funcs[p.func])));
  const fOps=[...new Set(b2.map(p=>p.func))].map(id=>db.funcs[id]).sort((a,b)=>a.nome.localeCompare(b.nome)),FN=filtroSet(PP,'fn',fOps.map(f=>f.id));
  PP._O={fazenda:ops(fzs),setor:ops(sts),func:fOps.map(f=>[f.id,f.nome])};
  const todos=b2.filter(p=>FN.has(p.func));
  let L=todos.slice();if(PP.st==='pend')L=L.filter(ppPend);if(PP.st==='sol')L=L.filter(ppAviso);
  L.sort((a,b)=>b.data.localeCompare(a.data)||db.funcs[a.func].nome.localeCompare(db.funcs[b.func].nome));
  {const ids=[];L.slice(0,40).forEach(p=>PP_ETAPAS.forEach(e=>{const b=p.bat&&p.bat[e[0]];if(b&&b.foto)ids.push(b.foto)}));setTimeout(()=>fotoPrefetch(ids),200)}
  const nc=nomesCurtos(fOps),nPend=todos.filter(ppPend).length,nSol=todos.filter(ppAviso).length;
  const cel=(p,k)=>{const b=p.bat[k],v=p[k]&&p[k]!=='-'?p[k]:'';if(!b)return v?`<td class="c"><button class="ppCel ppMan" title="Lançado à mão (sem batida)" data-pg="ver" data-id="${esc(p.id)}" data-k="${k}"><b>${v}</b><small>✋</small></button></td>`:`<td class="c"><button class="ppCel ppVaz" title="Lançar horário" data-pg="novo" data-f="${esc(p.func)}" data-d="${esc(p.data)}" data-k="${k}">${(k==='almI'||k==='almF')&&almPad(p)?`<b class="ppPad" title="Almoço padrão da jornada">${cfgF(p.func,p.data)[k]||''}</b><small class="ppMais">padrão</small>`:'<span style="color:#8a949c">—</span><small class="ppMais">＋ lançar</small>'}</button></td>`;
    const ed=v&&b.t&&v!==new Date(b.t).toTimeString().slice(0,5),fo=!b.conf&&!!ppFora(p)[k];
    return `<td class="c"><button class="ppCel ${b.conf?'conf':''} ${b.obs&&!b.conf?'temObs':''}" data-pg="ver" data-id="${esc(p.id)}" data-k="${k}"><b class="${ed&&!b.conf?'ppAlt':''}" title="${ed?'Horário alterado':''}">${v||'—'}</b><small>${b.conf?`${PP_FOTO(k)&&b.foto?'📷':''}${b.loc?'📍':''}${b.obs?'⚠️':''} ✓`:`${PP_FOTO(k)?(b.foto?'📷':'⚠📷'):''}${b.loc?'📍':'⚠📍'}${b.obs?'⚠️':''}`}</small></button></td>`};
  return `<section class="panel"><div class="filtros">${ppNavMes()}${PP.mes?filtroHtml('dia','Dia',PP.dia?(ppDiaOps().find(o=>o[0]===PP.dia)||['',''])[1]:'Todos'):''}${filtroHtml('fazenda','Local',txtMulti(FZ,PP._O.fazenda,'Local'))}${filtroHtml('setor','Setor',txtMulti(SE,PP._O.setor,'Setor'))}${filtroHtml('func','Funcionário',txtMulti(FN,PP._O.func,'Funcionário'))}</div>
    <div class="resumo ppResBt"><button data-pg="st" data-v="todos" class="${PP.st==='todos'?'sel':''}"><small>Todos</small><b>${todos.length}</b></button><button data-pg="st" data-v="pend" class="${PP.st==='pend'?'sel':''}"><small>A conferir</small><b style="color:var(--warn)">${nPend}</b></button><button data-pg="st" data-v="sol" class="${PP.st==='sol'?'sel':''}"><small>Avisos</small><b class="${nSol?'neg':''}">${nSol}</b></button></div>
    ${L.length?`<div class="tablebox"><table class="tPess"><thead><tr><th class="c">Dia</th><th>Funcionário</th><th class="c">H.<br>extras</th>${PP_ETAPAS.map(e=>`<th class="c">${e[0]==='ent'?'Entrada':e[0]==='almI'?'Alm.<br>início':e[0]==='almF'?'Alm.<br>fim':'Saída'}</th>`).join('')}<th>Situação</th></tr></thead><tbody>
    ${L.map(p=>{const sol=(p.bat.sol||[]).filter(s=>!s.ok),pend=ppPend(p);return `<tr class="${sol.length?'lnConf':pend?'lnPend':(p.ent&&p.ent!=='-'&&p.sai&&p.sai!=='-')?'lnOk':''}"><td class="c"><b>${p.data.slice(8)}/${p.data.slice(5,7)}</b> <small>${SEM[dow(p.data)]}</small></td><td>${esc(nc[p.func]||db.funcs[p.func].nome)}</td><td class="c">${(h=>h&&ppHEpend(p)?`<button class="ppCel ppHEc temObs" data-pg="he" data-id="${esc(p.id)}"><b>${hm(h)}</b><small>⚠️ conferir</small></button>`:h?`<b class="${h>60?'neg':'pos'}">${hm(h)}</b>`:(m=>m>0?`<b class="neg">-${hm(m)}</b>`:'<span style="color:#8a949c">—</span>')(ppMenos(p)))(ppHE(p))}</td>${PP_ETAPAS.map(e=>cel(p,e[0])).join('')}
      <td>${sol.map(s=>`<div>📝 ${s.k?'<b>'+esc(PP_ETN[s.k])+':</b> ':''}${esc(s.txt)} <button class="ppResolv" data-pg="sol" data-id="${esc(p.id)}" data-t="${esc(s.t)}">Ajustar</button></div>`).join('')}${!sol.length?(pend?`<span style="color:var(--warn)">${ppAbPass(p)?'⚠ em aberto · dia já passou':'⚠ a conferir'}</span>`:!(p.sai&&p.sai!=='-')?'<span class="note">⏳ em aberto</span>':PP_ETAPAS.every(e=>!p.bat[e[0]]||p.bat[e[0]].conf)?'<span class="pos">✓ conferido</span>':'<span class="note">ok</span>'):''}</td></tr>`}).join('')}
    </tbody></table></div>`:`<p class="note">Nenhum ponto pessoal ${PP.st==='pend'?'a conferir ':PP.st==='sol'?'com aviso ou observação ':''}em ${mesNome(PP.mes)}.</p>`}</section>`};
/* v219: horário lançado à mão (sem batida do celular): também abre a janela para editar ou apagar */
function ppManual(id,et){if(perfil==='ver'){bloqVer('x');return}const p=db.pontos[id],f=db.funcs[p.func];
  janela(`<h3>${esc(PP_ETN[et])} · ${esc(f.nome)}</h3><p class="note">${SEM[dow(p.data)]} ${dB(p.data)} · <b>lançado à mão</b> (sem batida no celular: sem foto e sem localização).</p>
    <div class="quadro ppHoraQ"><span class="rot">Horário no ponto · toque para editar</span><button class="campo ppHoraCampo" data-j="ed">${esc(p[et])}</button></div>
    <div class="jBtns ppBts"><button data-j="apg" class="vermelho">🗑 Apagar ponto</button><button data-j="ed" class="amarelo">✏️ Editar ponto</button></div>`,(j,fq)=>{
    j.addEventListener('click',ev=>{const x=ev.target.closest('[data-j]');if(!x)return;
      if(x.dataset.j==='ed'){const atual=(db.pontos[id]||{})[et];abrirTec({tipo:'hora',tit:`${f.nome.split(' ')[0]} · ${COLN[et]} · ${dB(p.data).slice(0,5)}`,valor:atual&&atual!=='-'?atual:'',alvo:j.querySelector('.ppHoraCampo'),rapidos:rapidos(et),semAlm:et==='almI'||et==='almF',validar:v=>validaOrdem(db.pontos[id]||{},et,v),
        ok:v=>{const q=Object.assign({},db.pontos[id]);delete q.del;const confK=ppConfEd(q,et);if((q[et]||'')===v){if(confK){salvarReg('pontos',q);fq();render()}return}poeHora(q,et,v);if(v&&v!=='-'&&q.sit&&q.sit!=='feriado')q.sit='';salvarReg('pontos',q);fq();render()}});return}
      if(x.dataset.j==='apg'){perguntar('Apagar ponto?',`Apagar <b>${esc(PP_ETN[et])}</b> de <b>${esc(f.nome)}</b> em ${dB(p.data)} (${esc(p[et])})? O horário fica livre para o funcionário bater de novo.`,'Sim, apagar','#c62828',()=>{
        const q=Object.assign({},db.pontos[id]);delete q.del;poeHora(q,et,'');salvarReg('pontos',q);fq();render()});return}})})}
/* v271: editar o horário de uma batida já marca a batida como conferida */
function ppConfEd(q,k){if(!q.bat||!q.bat[k]||q.bat[k].conf)return false;q.bat=JSON.parse(JSON.stringify(q.bat));q.bat[k]=Object.assign({},q.bat[k],{conf:true,confPor:disp?disp.nome:'',confEm:agora()});return true}
function ppSalvarBat(id,mud){const p=Object.assign({},db.pontos[id]);p.bat=JSON.parse(JSON.stringify(p.bat||{}));mud(p);salvarReg('pontos',p);render()}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-pg],[data-a="mPasso"],[data-a="mHoje"]');if(!b||tela!=='gpess')return;
  if(b.dataset.a==='mPasso'){PP.mes=PP.mes?somaMes(PP.mes,Number(b.dataset.n)):mesDe(hoje());PP.dia='';render();return}
  if(b.dataset.a==='mHoje'){PP.mes=mesDe(hoje());PP.dia='';render();return}
  const k=b.dataset.pg;
  if(k==='st'){PP.st=b.dataset.v;render();return}
  if(k==='he'){const id=b.dataset.id,p=db.pontos[id];if(!p)return;const f=db.funcs[p.func],c=cfgF(p.func,p.data),fo=ppFora(p),sab=dow(p.data)===6&&!e52(p.data);
    const lin=[fo.ent?`Entrada às <b>${p.ent}</b> (jornada: ${c.ent})`:'',fo.sai?`Saída às <b>${p.sai}</b> (jornada: ${sab?c.saiSab:c.sai})`:'',fo.almI?`Almoço de <b>${p.almI}</b> a <b>${p.almF}</b>, mais curto que o da jornada (${c.almI} a ${c.almF})`:''].filter(Boolean);
    janela(`<h3>Hora extra · ${esc(f.nome)}</h3><p class="note">${SEM[dow(p.data)]} ${dB(p.data)} · <b>${hm(ppHE(p))}</b> de hora extra no dia. As batidas estão certas; confira se a hora a mais foi autorizada.</p><ul style="margin:6px 0 10px 18px;line-height:1.5">${lin.map(x=>`<li>${x}</li>`).join('')}</ul>
      <div class="jBtns"><button class="vermelho" data-j="x">✕ Fechar</button>${perfil==='ver'?'':'<button class="primary" data-j="okhe">✓ Hora extra conferida</button>'}</div>`,(j,fq)=>{j.querySelector('[data-j=x]').onclick=fq;const o=j.querySelector('[data-j=okhe]');if(o)o.onclick=()=>{fq();ppSalvarBat(id,q2=>{Object.keys(ppFora(q2)).forEach(et=>{if(q2.bat[et])q2.bat[et]=Object.assign({},q2.bat[et],{conf:true,confPor:disp?disp.nome:'',confEm:agora()})})})}});return}
  if(k==='mAbrir'){abrirLista({alvo:b.closest('.fCaixa'),ops:ppMesOps(),sel:PP.mes||'',muda:v=>{PP.mes=v;PP.dia='';render()}});return}
  if(k==='fF'){ppLista._s=ppFuncsPess();const ids=[...new Set(vivos('pontos').filter(p=>ppLista(p)&&p.data.startsWith(PP.mes)&&db.funcs[p.func]&&liberada(fz(db.funcs[p.func]))).map(p=>p.func))].sort((a,c)=>db.funcs[a].nome.localeCompare(db.funcs[c].nome));ppLista._s=null;
    abrirLista({alvo:b.closest('.fCaixa'),multi:true,ops:ids.map(id=>[id,db.funcs[id].nome]),sel:PP.funcs||new Set(ids),muda:s=>{PP.funcs=s.size===ids.length?null:new Set(s);renderManter()}});return}
  if(k==='sol'){const id=b.dataset.id,t=b.dataset.t,p=db.pontos[id];if(!p)return;
    perguntar('Aviso do funcionário',`<b>${esc(db.funcs[p.func].nome)}</b> · ${dB(p.data)}<br>${(()=>{const s=(p.bat.sol||[]).find(s=>s.t===t)||{};return (s.k?'<b>'+esc(PP_ETN[s.k])+':</b> ':'')+esc(s.txt||'')})()}<br><br>Ajuste os horários em Pontos do dia (lápis do dia) e depois marque como ajustado.`,'✓ Marcar ajustado','#1f8f4e',()=>ppSalvarBat(id,q=>{q.bat.sol=(q.bat.sol||[]).map(s=>s.t===t?Object.assign({},s,{ok:true,okPor:disp?disp.nome:'',okEm:agora()}):s)}));return}
  if(k==='novo'){if(bloqVer('pontos'))return;editarHora(b);return} // v276: campo vazio — lança o horário aqui mesmo
  if(k==='ver'){const id=b.dataset.id,et=b.dataset.k,p=db.pontos[id],bt=p&&p.bat&&p.bat[et];if(!bt){if(p&&p[et]&&p[et]!=='-')ppManual(id,et);return}const f=db.funcs[p.func],q=new Date(bt.t),l=bt.loc;
    const gmU=t=>`https://maps.google.com/maps?q=${l.lat},${l.lng}&t=${t}&z=17&hl=pt-BR&output=embed`,mapa=l&&l.fixo?`<p class="note">📍 Registrado no aparelho fixo <b>${esc(l.ap||'')}</b> (sem GPS).</p>`:l?`<div class="ppMapa ppMapaL" data-lat="${l.lat}" data-lng="${l.lng}" data-prec="${+l.prec||0}" data-gm="${esc(gmU('k'))}"></div><div class="ppMapaBts"><button data-mt="k" class="sel">🛰️ Satélite</button><button data-mt="m">🗺️ Mapa</button><a href="https://www.google.com/maps?q=${l.lat},${l.lng}" target="_blank" rel="noopener" onclick="event.preventDefault();window.open(this.href,'_blank','noopener')">📍 Google Maps</a></div><small>Precisão aproximada: ${l.prec||'?'} m${l.idade?` · <b style="color:var(--warn)">última localização do aparelho, obtida ${l.idade} min antes da batida</b>`:''}</small>`:'<p class="neg">📍 Sem localização nesta batida.</p>';
    janela(`<h3>${esc(PP_ETN[et])} · ${esc(f.nome)}</h3><p class="note">Batido em ${SEM[dow(p.data)]} ${dB(chave(q))} às <b>${pad(q.getHours())}:${pad(q.getMinutes())}:${pad(q.getSeconds())}</b>${p[et]&&p[et]!==pad(q.getHours())+':'+pad(q.getMinutes())?`<br><span class="neg">Horário no ponto foi ajustado para ${esc(p[et])}.</span>`:''}</p>
      ${bt.obs?`<p class="ppObsTxt"><b>OBS:</b> ${esc(bt.obs)}</p>`:''}<div class="quadro ppHoraQ"><span class="rot">Horário no ponto · toque para editar</span><button class="campo ppHoraCampo" data-j="ed">${p[et]&&p[et]!=='-'?esc(p[et]):'<span class="vazio">—</span>'}</button></div><div class="jBtns ppBts"><button data-j="apg" class="vermelho">🗑 Apagar ponto</button><button data-j="ed" class="amarelo">✏️ Editar ponto</button>${bt.conf?'<button data-j="d" class="btCancelar">Desmarcar conferido</button>':'<button class="primary" data-j="ok">✓ Conferido</button>'}</div><div class="ppFoto" id="ppFoto">${bt.foto?'Carregando a foto…':PP_FOTO(et)?'<span class="neg">📷 Sem foto nesta batida.</span>':'<span class="note">Almoço é registrado sem foto.</span>'}</div>${mapa}
      <div class="ppDev">📱 <b>${esc((bt.dev&&bt.dev.nome)||bt.ap||'—')}</b>${bt.dev&&bt.dev.id?' · cód. <b>'+codAp(bt.dev.id)+'</b>':''}${bt.dev?`${bt.dev.tipo?' · '+esc(bt.dev.tipo):''}${bt.dev.so?' · '+esc(bt.dev.so):''}${bt.dev.nav?' · '+esc(bt.dev.nav):''}${bt.dev.app?' · app '+esc(bt.dev.app):''}<br><small>Tela ${esc(bt.dev.tela||'')} · batido ${esc(bt.dev.net||'')} · v${esc(bt.dev.v||'')}</small>`:''}${(()=>{const pp=bt.dev&&bt.dev.id&&acessoDe(bt.dev.id).pess;return bt.dev&&bt.dev.id&&pp&&!pp.includes(p.func)?'<br><span class="neg">⚠ Aparelho não está mais liberado para este funcionário</span>':''})()}</div>
      ${bt.conf?`<p class="note pos">✓ Conferido por ${esc(bt.confPor||'')}${bt.confEm?' em '+dB(bt.confEm.slice(0,10)):''}</p>`:''}
      `,(j,fq)=>{
      {const mp=j.querySelector('.ppMapaL');if(mp)ppMapaIni(mp);}
      if(bt.foto)pegaFoto(bt.foto).then(img=>{const el=j.querySelector('#ppFoto');if(el)el.innerHTML=img?`<img src="${img}" alt="Foto da batida" data-ppzoom="1"><small class="ppFotoDica">Toque na foto para ampliar</small>`:'<span class="neg">Não foi possível carregar a foto (ainda não chegou na nuvem ou sem internet).</span>'});
      j.addEventListener('click',ev=>{const x=ev.target.closest('[data-j]');if(!x)return;if(x.dataset.j==='c')fq();
        /* v185: editar o horário desta batida direto daqui (grava no ponto do dia, o mesmo do Registro de ponto) */
        if(x.dataset.j==='ed'){const k=et,atual=(db.pontos[id]||{})[k],cpo=j.querySelector('.ppHoraCampo')||x;abrirTec({tipo:'hora',tit:`${f.nome.split(' ')[0]} · ${COLN[k]} · ${dB(p.data).slice(0,5)}`,valor:atual&&atual!=='-'?atual:'',alvo:cpo,rapidos:rapidos(k),semAlm:k==='almI'||k==='almF',validar:v=>validaOrdem(db.pontos[id]||{},k,v),
          ok:v=>{const q=Object.assign({},db.pontos[id]);delete q.del;const confK=ppConfEd(q,k);if((q[k]||'')===v){if(confK){salvarReg('pontos',q);fq();render()}return}poeHora(q,k,v);if(v&&v!=='-'&&q.sit&&q.sit!=='feriado')q.sit='';salvarReg('pontos',q);fq();render()}});return}
        /* v203: apaga só esta batida (horário, foto, local e obs) para lançar de novo; fechar fica no ✕ */
        if(x.dataset.j==='apg'){perguntar('Apagar ponto?',`Apagar <b>${esc(PP_ETN[et])}</b> de <b>${esc(f.nome)}</b> em ${dB(p.data)}${p[et]&&p[et]!=='-'?' ('+esc(p[et])+')':''}? O horário, a foto e a localização desta batida serão apagados para lançar de novo.`,'Sim, apagar','#c62828',()=>{
          const q=Object.assign({},db.pontos[id]);delete q.del;poeHora(q,et,'');salvarReg('pontos',q);fq();render()});return}
        if(x.dataset.j==='ok'){fq();ppSalvarBat(id,q2=>{q2.bat[et]=Object.assign({},q2.bat[et],{conf:true,confPor:disp?disp.nome:'',confEm:agora()})})}
        if(x.dataset.j==='d'){fq();ppSalvarBat(id,q2=>{const o=Object.assign({},q2.bat[et]);delete o.conf;delete o.confPor;delete o.confEm;q2.bat[et]=o})}})});return}
});

/* ---------- início ---------- */
if(TOUCH)document.body.classList.add('toque');{const r=ler('rp_resTec',0);if(r>resTec){resTec=r;document.documentElement.style.setProperty('--resTec',r+'px')}}
cadIniciais();feriadosIniciais();{const o=ler('rp_ordem',null);if(o){if(o.D&&(o.D.k==='nome'||o.D.k==='setor'))D.ord=o.D;if(o.RE)RE.ord=o.RE;if(o.FU)FU.ord=o.FU}guardaOrdem.u=JSON.stringify({D:D.ord,RE:RE.ord,FU:FU.ord})}mostraDisp();mostraHoje();statusNuvem();
if(!disp)identificar();else marcaAcesso();
sincronizar();
/* fazenda GERAL (pedida em 02/12/2026): criada uma vez, com código fixo para não duplicar entre aparelhos */
/* v182: local GERAL passa a se chamar CIDADE (funcionários e permissões acompanham) */
setTimeout(()=>{try{const eh=(c,n)=>c.tipo==='fazenda'&&chaveFz(c.nome)===chaveFz(n);
  const ger=vivos('cad').filter(c=>eh(c,'GERAL'));
  if(ger.length){const temC=vivos('cad').some(c=>eh(c,'CIDADE'));
    ger.forEach((c,i)=>salvarReg('cad',(temC||i)?Object.assign({},c,{del:true}):Object.assign({},c,{nome:'CIDADE'})));
    const us=vivos('funcs').filter(f=>chaveFz(f.fazenda||'')===chaveFz('GERAL'));if(us.length)salvarVarios('funcs',us.map(f=>Object.assign({},f,{fazenda:'CIDADE'})));
    const ps=vivos('cad').filter(c=>c.tipo==='perm'&&Array.isArray(c.fazendas)&&c.fazendas.some(x=>chaveFz(x)===chaveFz('GERAL')));if(ps.length)salvarVarios('cad',ps.map(c=>Object.assign({},c,{fazendas:c.fazendas.map(x=>chaveFz(x)===chaveFz('GERAL')?'CIDADE':x)})));
    render()}
  else if(!db.cad['fz-geral']&&!vivos('cad').some(c=>eh(c,'CIDADE')))salvarReg('cad',{id:'fz-geral',tipo:'fazenda',nome:'CIDADE'})}catch(e){}},8000);

/* v172: calendário próprio do sistema (modelo do iPhone) em todos os campos de data: grade do mês, toque no mês/ano para trocar, opção de digitar a data */
function abrirCalendario(inp){if(!inp||inp.disabled)return;const mn=inp.min||'',mx=inp.max||'',v0=/^\d{4}-\d{2}-\d{2}$/.test(inp.value)?inp.value:hoje();let ano=+v0.slice(0,4),mes=+v0.slice(5,7)-1,modo='dias';
  const pode=d=>(!mn||d>=mn)&&(!mx||d<=mx),p2=n=>String(n).padStart(2,'0');
  const html=()=>{let corpo='';
    if(modo==='dias'){const ini=new Date(ano,mes,1).getDay(),nd=new Date(ano,mes+1,0).getDate();let c='';for(let i=0;i<ini;i++)c+='<span></span>';
      for(let d=1;d<=nd;d++){const k=`${ano}-${p2(mes+1)}-${p2(d)}`;c+=`<button data-c="d" data-v="${k}" class="${k===inp.value?'sel':''} ${k===hoje()?'hj':''}" ${pode(k)?'':'disabled'}>${d}</button>`}
      corpo=`<div class="calSem">${['D','S','T','Q','Q','S','S'].map(x=>`<span>${x}</span>`).join('')}</div><div class="calGrade">${c}</div>`}
    else corpo=`<div class="calMeses">${MESES.map((m,i)=>`<button data-c="m" data-v="${i}" class="${i===mes?'sel':''}">${m.slice(0,3)}</button>`).join('')}</div>`;
    return `<h3>Escolha a data</h3><div class="calCab"><button class="gSeta" data-c="ant">◀</button><button class="calTit" data-c="tit">${modo==='dias'?MESES[mes]+' '+ano:ano} <span>▾</span></button><button class="gSeta" data-c="prox">▶</button></div>${corpo}
      <div class="calDigL"><input class="campo calDig" inputmode="numeric" maxlength="10" placeholder="DIGITE: DD/MM/AAAA"><button class="calOk" data-c="dig">✓</button></div>
      <div class="jBtns"><button data-j="c" data-c="fechar">Cancelar</button>${pode(hoje())?'<button class="primary" data-c="hoje">Hoje</button>':''}</div>`};
  janela(html(),(j,fechar)=>{const redes=()=>{j.innerHTML=`<button class="jFechar" aria-label="Fechar">✕</button>`+html();j.querySelector('.jFechar').onclick=fechar};
    const escolhe=d=>{fechar();inp.value=d;inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}))};
    const digitou=()=>{const t=(j.querySelector('.calDig').value||'').replace(/\D/g,'');if(t.length<8){toast('Digite a data completa: DD/MM/AAAA');return}
      const d=`${t.slice(4,8)}-${t.slice(2,4)}-${t.slice(0,2)}`,o=new Date(d+'T12:00:00');if(isNaN(o)||chave(o)!==d){toast('Data inválida');return}if(!pode(d)){toast('Data fora do permitido');return}escolhe(d)};
    j.addEventListener('input',e=>{const i=e.target.closest('.calDig');if(!i)return;const t=i.value.replace(/\D/g,'').slice(0,8);i.value=t.length>4?t.slice(0,2)+'/'+t.slice(2,4)+'/'+t.slice(4):t.length>2?t.slice(0,2)+'/'+t.slice(2):t});
    j.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('.calDig')){e.preventDefault();digitou()}});
    j.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;const c=b.dataset.c;
      if(c==='ant'){if(modo==='dias'){mes--;if(mes<0){mes=11;ano--}}else ano--;redes()}
      else if(c==='prox'){if(modo==='dias'){mes++;if(mes>11){mes=0;ano++}}else ano++;redes()}
      else if(c==='tit'){modo=modo==='dias'?'meses':'dias';redes()}
      else if(c==='m'){mes=+b.dataset.v;modo='dias';redes()}
      else if(c==='d'){if(pode(b.dataset.v))escolhe(b.dataset.v)}
      else if(c==='hoje')escolhe(hoje());else if(c==='dig')digitou();else if(c==='fechar')fechar()})})}
document.addEventListener('click',e=>{const l=e.target.closest('label.dataBox')||e.target.closest('input[type=date]');if(!l)return;const i=l.matches('input')?l:l.querySelector('input[type=date]');if(!i)return;e.preventDefault();e.stopPropagation();abrirCalendario(i)},true);

/* v237: em toda tabela cuja 1ª coluna é o nome (Nome, Funcionário, Usuário, Local, Setor, Jornada), essa coluna fica fixa ao rolar para o lado */
(function(){const RX=/^(nome|funcion|usu[aá]rio|local|setor|jornada|aparelho)/i,PULA=/\b(tFolhaM|tPess|tRes)\b/;
  const marca=()=>{document.querySelectorAll('table:not(.fixNomeOk)').forEach(t=>{t.classList.add('fixNomeOk');if(PULA.test(t.className))return;const th=t.querySelector('thead th');if(!th)return;
    const tx=(th.textContent||'').replace(/[^A-Za-zÀ-ú]/g,' ').trim();if(RX.test(tx))t.classList.add('fixNome')})};
  let pend=false;new MutationObserver(()=>{if(pend)return;pend=true;requestAnimationFrame(()=>{pend=false;marca()})}).observe(document.body,{childList:true,subtree:true});marca()})();
