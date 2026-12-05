/**
 * FJK - FUNCIONARIOS (antigo Registro de Ponto) — banco de dados na nuvem (Google Planilhas)
 * ------------------------------------------------------------------
 * Mesma sistemática dos outros sistemas FJK: o app grava no aparelho e
 * manda para cá quando tem internet. Vale sempre a alteração mais nova.
 *
 * Pastas no Google Drive (criadas sozinhas):
 *   FJK - FUNCIONARIOS
 *     ├ CODIGOS DO SISTEMA
 *     ├ BACKUP BANCO DE DADOS
 *     └ ARQUIVOS
 * Backup automático (todo dia de madrugada) e manual (botão no app):
 * guarda os 20 automáticos e os 20 manuais mais novos.
 *
 * COMO PUBLICAR (uma vez só):
 *  1. script.google.com → Novo projeto → nome "FJK - FUNCIONARIOS"
 *  2. Cole este arquivo inteiro → Salvar
 *  3. Rode a função "instalar" uma vez (autorize)
 *  4. Implantar → Nova implantação → App da Web · Executar como: Eu · Qualquer pessoa
 *  5. Copie o link /exec e cole no app: Gestão → Configurações → Nuvem
 */
const PASTA = 'FJK - FUNCIONARIOS';
const SITE = 'https://fjk-agropecuaria.github.io/ponto/';
const ARQS_CODIGO = ['index.html', 'app.js', 'estilo.css', 'sw.js', 'manifest.json', 'versao.json'];
const ABAS = { funcs: 'Funcionários', pontos: 'Pontos', feriados: 'Feriados', aparelhos: 'Aparelhos', cfg: 'Configurações', cad: 'Fazendas e setores', edicoes: 'Edições', vales: 'Vales' };
const SITN = { '': '', falta: 'Falta', folga: 'Folga', atestado: 'Atestado', ferias: 'Férias', feriado: 'Feriado' };

const CAMPN = { ent: 'Entrada', almI: 'Almoço início', almF: 'Almoço fim', sai: 'Saída', sit: 'Situação', obs: 'Observação' };
const TIPN = { alterou: 'Alterou', apagou: 'Apagou', atraso: 'Lançou depois do dia' };
function vEd(k, v) { return !v ? '' : v === '-' ? 'sem almoço' : k === 'sit' ? (SITN[v] || v) : v; }
function br(k) { if (!k) return ''; const p = String(k).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : k; }
/* colunas legíveis de cada aba (o registro completo fica na coluna "json") */
const COLS = {
  funcs: [['Nome', 'nome'], ['Fazenda', 'fazenda'], ['Setor', 'setor'], ['Situação', r => r.ativo === false ? 'Inativo' : 'Ativo'], ['Salário líquido', r => r.sal || ''], ['Tipo', r => r.ponto === false ? 'Salário fixo' : 'Registro de ponto'], ['Pagamento', r => r.tipoPag === 'diaria' ? 'Diária' : 'Mensal'], ['Jornada', r => jorFunc_(r)], ['INSS', r => r.descINSS === true ? 'Sim' : 'Não']],
  pontos: [['Data', r => br(r.data)], ['Funcionário', r => r._nome || r.func], ['Entrada', 'ent'], ['Almoço início', 'almI'], ['Almoço fim', 'almF'], ['Saída', 'sai'], ['Situação', r => SITN[r.sit || ''] || ''], ['Obs', 'obs'], ['Lançado por', 'por']],
  feriados: [['Data', r => br(r.data)], ['Feriado', 'nome']],
  aparelhos: [['Responsável', 'nome'], ['Tipo', 'tipo'], ['Primeiro acesso', r => br(r.primeiro)], ['Último acesso', r => br(r.ultimo)]],
  cad: [['Tipo', r => r.tipo === 'fazenda' ? 'Fazenda' : r.tipo === 'setor' ? 'Setor' : r.tipo === 'conf' ? 'Dia em branco conferido' : r.tipo === 'jornada' ? 'Jornada' : 'Acesso do aparelho'], ['Nome', r => r.tipo === 'conf' ? br(r.data) + ' · ' + (r._nome || r.func) + ' · por ' + (r.por || '') : (r.nome || '')], ['Fazendas liberadas', r => r.tipo === 'perm' ? (r.fazendas ? r.fazendas.join(', ') : 'todas') : ''],
    ['Horário', r => r.tipo === 'jornada' ? jorHor_(r) : ''], ['Jornada do local', r => r.tipo !== 'fazenda' ? '' : r.jorId ? jorNome_(r.jorId) : r.jor ? 'Própria' : 'Padrão'],
    ['Ponto/Fixo', r => r.tipo === 'fazenda' && r.ponto ? (r.ponto === 'reg' ? 'Registro de ponto' : 'Salário fixo') : ''], ['Pagamento', r => r.tipo === 'fazenda' && (r.pag || r.ponto === 'diaria') ? (r.pag === 'diaria' || r.ponto === 'diaria' ? 'Diária' : 'Mensal') : '']],
  edicoes: [['Editado em', r => r.quando ? Utilities.formatDate(new Date(r.quando), 'America/Belem', 'dd/MM/yyyy HH:mm') : ''], ['Aparelho', 'disp'], ['Tipo do aparelho', 'dtipo'], ['Perfil', 'perfil'], ['Funcionário', 'nome'], ['Dia', r => br(r.data)],
    ['Campo', r => CAMPN[r.campo] || r.campo], ['Tipo', r => TIPN[r.tipo] || r.tipo], ['Antes', r => vEd(r.campo, r.antes)], ['Depois', r => vEd(r.campo, r.depois)]],
  vales: [['Data', r => br(r.data)], ['Funcionário', r => r._nome || r.func], ['Valor', r => r.valor || 0], ['Pagamento', r => r.forma === 'dinheiro' ? 'Dinheiro' : 'Pix'], ['Observação', 'obs'], ['Lançado por', 'por']],
  cfg: [['Entrada', 'ent'], ['Almoço início', 'almI'], ['Almoço fim', 'almF'], ['Saída', 'sai'], ['Saída sábado', 'saiSab']]
};
/* colunas legíveis de jornada (Cadastros › Jornadas, local e funcionário) */
var CADMAP_ = null;
function cadMap_(ss, extra) { const m = {}; const sh = ss.getSheetByName(ABAS.cad); if (sh && sh.getLastRow() > 1) sh.getRange(2, 4, sh.getLastRow() - 1, 1).getValues().forEach(l => { try { const r = JSON.parse(l[0]); if (r && r.id) m[r.id] = r; } catch (x) { } }); (extra || []).forEach(r => { if (r && r.id) m[r.id] = r; }); return m; }
function chaveFz_(n) { return String(n || '').replace(/^Fazenda\s+/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase(); }
function jorNome_(id) { const c = CADMAP_ && CADMAP_[id]; return c && !c.del && c.tipo === 'jornada' ? c.nome : ''; }
function jorHor_(c) { if (c.esc) return 'Escala ' + c.esc.ent + ' às ' + c.esc.sai; const j = c.jor; return j ? j.ent + '–' + j.almI + ' · ' + j.almF + '–' + j.sai + ' · sáb. até ' + j.saiSab : ''; }
function localDe_(nome) { if (!CADMAP_) return null; const k = chaveFz_(nome); for (const id in CADMAP_) { const c = CADMAP_[id]; if (c && !c.del && c.tipo === 'fazenda' && chaveFz_(c.nome) === k) return c; } return null; }
function jorFunc_(f) { if (f.ponto === false) return 'Salário fixo'; if (f.jorId && jorNome_(f.jorId)) return jorNome_(f.jorId); if (f.escala && f.escala.ent) return 'Escala ' + f.escala.ent + '–' + f.escala.sai; const l = localDe_(f.fazenda); if (l && l.jorId && jorNome_(l.jorId)) return jorNome_(l.jorId); return l && l.jor ? 'Própria do local' : 'Padrão'; }
/* rode uma vez (ou ?acao=refazColunas): refaz as colunas legíveis de Funcionários e Fazendas e setores a partir do registro completo */
function refazColunas() { const ss = planilha(); CADMAP_ = cadMap_(ss); ['funcs', 'cad'].forEach(t => { const sh = aba(ss, t), n = sh.getLastRow() - 1; if (n < 1) return; const L = sh.getRange(2, 1, n, 4).getValues(); const out = L.map(l => { let r = null; try { r = JSON.parse(l[3]); } catch (x) { } return r ? linhaDe(t, r, l[2]).slice(4) : COLS[t].map(() => ''); }); sh.getRange(2, 5, n, COLS[t].length).setValues(out); }); return 'ok'; }
function saida(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function pasta(nome, mae) {
  const it = mae ? mae.getFoldersByName(nome) : DriveApp.getFoldersByName(nome);
  return it.hasNext() ? it.next() : (mae ? mae.createFolder(nome) : DriveApp.createFolder(nome));
}
function pastas() {
  const raiz = pasta(PASTA);
  return { raiz: raiz, cod: pasta('CODIGOS DO SISTEMA', raiz), bk: pasta('BACKUP BANCO DE DADOS', raiz), arq: pasta('ARQUIVOS', raiz) };
}
function planilha() {
  const pr = PropertiesService.getScriptProperties();
  const id = pr.getProperty('planilhaId');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { } }
  const ss = SpreadsheetApp.create('FJK - FUNCIONARIOS - Banco de dados');
  DriveApp.getFileById(ss.getId()).moveTo(pastas().raiz);
  pr.setProperty('planilhaId', ss.getId());
  return ss;
}
function aba(ss, tab) {
  const nome = ABAS[tab];
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    const cab = ['id', 'alterado', 'recebido', 'json'].concat(COLS[tab].map(c => c[0]));
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#4b555d').setFontColor('#ffffff').setHorizontalAlignment('center');
    sh.setFrozenRows(1);
    sh.hideColumns(1, 4);
    const padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
    if (padrao && ss.getSheets().length > 1) ss.deleteSheet(padrao);
  }
  const cab = ['id', 'alterado', 'recebido', 'json'].concat(COLS[tab].map(c => c[0]));
  if (sh.getLastColumn() < cab.length) sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#4b555d').setFontColor('#ffffff').setHorizontalAlignment('center');
  return sh;
}
function linhaDe(tab, r, rec) {
  return [r.id, r.alt || '', rec, JSON.stringify(r)].concat(COLS[tab].map(c => {
    if (r.del) return c === COLS[tab][0] ? '(excluído)' : '';
    const v = typeof c[1] === 'function' ? c[1](r) : r[c[1]];
    return v == null ? '' : v;
  }));
}
/* índice id → linha (lido uma vez por chamada) */
function indice(sh) {
  const m = {};
  if (sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach((l, i) => m[l[0]] = { lin: i + 2, alt: String(l[1] || '') });
  return m;
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const acao = p.acao || 'listar';
  try {
    if (acao === 'ping') return saida({ ok: true });
    if (acao === 'refazColunas') { refazColunas(); return saida({ ok: true, refeito: true }); }
    if (acao === 'backup') { backup('MANUAL'); return saida({ ok: true }); }
    if (acao === 'foto') { const it = pastaFotos().getFilesByName(String(p.id || '') + '.jpg'); if (!it.hasNext()) return saida({ ok: false, erro: 'foto não encontrada' }); return saida({ ok: true, img: 'data:image/jpeg;base64,' + Utilities.base64Encode(it.next().getBlob().getBytes()) }); }
    if (acao === 'listar') {
      /* nada gravado desde a última busca do aparelho: responde na hora, sem abrir a planilha */
      const ug = PropertiesService.getScriptProperties().getProperty('ULT_GRAV');
      if (p.desde && ug && ug < p.desde) return saida({ ok: true, dados: {}, ate: p.desde, nada: true });
      const ss = planilha(), desde = p.desde || '', dados = {};
      const ate = new Date().toISOString();
      Object.keys(ABAS).forEach(t => {
        const sh = ss.getSheetByName(ABAS[t]);
        if (!sh || sh.getLastRow() < 2) { dados[t] = []; return; }
        dados[t] = sh.getRange(2, 3, sh.getLastRow() - 1, 2).getValues()
          .filter(l => !desde || String(l[0]) > desde)
          .map(l => { try { return JSON.parse(l[1]); } catch (x) { return null; } }).filter(Boolean);
      });
      // margem de 2 min para não perder o que chegou durante a leitura
      return saida({ ok: true, dados: dados, ate: new Date(Date.parse(ate) - 120000).toISOString() });
    }
    return saida({ ok: false, erro: 'ação desconhecida' });
  } catch (err) { return saida({ ok: false, erro: String(err) }); }
}

/* fotos do ponto pessoal (selfie de cada batida): ARQUIVOS/FOTOS PONTO PESSOAL */
function pastaFotos() { return pasta('FOTOS PONTO PESSOAL', pastas().arq); }
function salvarFoto(op) {
  const id = String(op.id || '').replace(/[^\w.-]/g, ''), m = String(op.img || '').match(/^data:image\/\w+;base64,(.+)$/);
  if (!id || !m) return saida({ ok: false, erro: 'foto inválida' });
  const pf = pastaFotos();
  if (!pf.getFilesByName(id + '.jpg').hasNext()) pf.createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', id + '.jpg'));
  return saida({ ok: true });
}
function doPost(e) {
  let op0 = null; try { op0 = JSON.parse(e.postData.contents); } catch (x) { }
  if (op0 && op0.acao === 'foto') { try { return salvarFoto(op0); } catch (err) { return saida({ ok: false, erro: String(err) }); } }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const op = JSON.parse(e.postData.contents);
    const ss = planilha();
    const ops = op.acao === 'lote' ? op.ops : [op];
    const rec = new Date().toISOString();
    PropertiesService.getScriptProperties().setProperty('ULT_GRAV', rec); // marca que houve gravação (a busca dos aparelhos usa)
    const porTab = {};
    ops.forEach(o => { if (ABAS[o.tab]) (porTab[o.tab] = porTab[o.tab] || []).push(o.dados); });
    if (porTab.funcs || porTab.cad) CADMAP_ = cadMap_(ss, porTab.cad);
    let nomes = null;
    Object.keys(porTab).forEach(t => {
      const sh = aba(ss, t), idx = indice(sh), novas = [];
      if ((t === 'pontos' || t === 'vales') && !nomes) { nomes = {}; const sf = ss.getSheetByName(ABAS.funcs); if (sf && sf.getLastRow() > 1) sf.getRange(2, 4, sf.getLastRow() - 1, 1).getValues().forEach(l => { try { const f = JSON.parse(l[0]); nomes[f.id] = f.nome; } catch (x) { } }); porTab.funcs && porTab.funcs.forEach(f => nomes[f.id] = f.nome); }
      porTab[t].forEach(r => {
        if (!r || !r.id) return;
        if (t === 'pontos' || t === 'vales') r._nome = nomes[r.func] || '';
        const a = idx[r.id];
        if (a && String(r.alt || '') < a.alt) return; // já existe uma alteração mais nova
        const v = linhaDe(t, r, rec);
        delete r._nome;
        v[3] = JSON.stringify(r);
        /* mesmo registro novo mais de uma vez no mesmo envio: atualiza a linha que ainda vai ser criada (antes dava erro e travava a fila do aparelho) */
        if (a && a.lin === -1) { novas[a.nova] = v; a.alt = String(r.alt || ''); }
        else if (a) { sh.getRange(a.lin, 1, 1, v.length).setValues([v]); a.alt = String(r.alt || ''); }
        else { novas.push(v); idx[r.id] = { lin: -1, nova: novas.length - 1, alt: String(r.alt || '') }; }
      });
      if (novas.length) sh.getRange(sh.getLastRow() + 1, 1, novas.length, novas[0].length).setValues(novas);
    });
    return saida({ ok: true });
  } catch (err) {
    return saida({ ok: false, erro: String(err) });
  } finally { lock.releaseLock(); }
}

/* ---------- backup: códigos do sistema + banco de dados ---------- */
function backup(tipo) {
  tipo = tipo || 'AUTOMATICO';
  const P = pastas(), ss = planilha();
  const quando = Utilities.formatDate(new Date(), 'America/Belem', 'yyyy-MM-dd HH-mm');
  // banco de dados
  DriveApp.getFileById(ss.getId()).makeCopy('BACKUP ' + tipo + ' ' + quando, P.bk);
  limpar(P.bk, 'BACKUP ' + tipo + ' ', 20);
  // códigos do sistema (o que está publicado no GitHub + este Google Script)
  const sub = P.cod.createFolder('CODIGO ' + tipo + ' ' + quando);
  ARQS_CODIGO.forEach(n => { try { const r = UrlFetchApp.fetch(SITE + n + '?t=' + Date.now(), { muteHttpExceptions: true }); if (r.getResponseCode() === 200) sub.createFile(n, r.getContentText()); } catch (x) { } });
  try { const r = UrlFetchApp.fetch('https://raw.githubusercontent.com/FJK-AGROPECUARIA/ponto/main/Code.gs', { muteHttpExceptions: true }); if (r.getResponseCode() === 200) sub.createFile('Code.gs', r.getContentText()); } catch (x) { }
  limparPastas(P.cod, 'CODIGO ' + tipo + ' ', 20);
}
function limpar(p, prefixo, n) {
  const l = [], it = p.getFiles();
  while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(prefixo) === 0) l.push(f); }
  l.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(n).forEach(f => f.setTrashed(true));
}
function limparPastas(p, prefixo, n) {
  const l = [], it = p.getFolders();
  while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(prefixo) === 0) l.push(f); }
  l.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(n).forEach(f => f.setTrashed(true));
}
function backupAutomatico() { backup('AUTOMATICO'); }
function backupManual() { backup('MANUAL'); }

/* rode uma vez: cria pastas, planilha e o backup automático diário */
function instalar() {
  pastas(); const ss = planilha(); Object.keys(ABAS).forEach(t => aba(ss, t));
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'backupAutomatico').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backupAutomatico').timeBased().everyDays(1).atHour(3).create();
}
