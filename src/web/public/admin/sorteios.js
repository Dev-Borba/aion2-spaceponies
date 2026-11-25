(() => {
  const rotaAntiga = location.pathname.match(/^(\/dashboard\/servers\/\d+)\/sorteios\/?$/);
  if (rotaAntiga) {
    location.replace(rotaAntiga[1] + location.search + '#mabel-sorteios');
    return;
  }

  const secaoSorteios = document.getElementById('mabel-sorteios');
  const raizSorteios = document.getElementById('mabel-sorteios-host')?.shadowRoot;
  if (!raizSorteios) return;
  const $ = id => raizSorteios.getElementById(id);
const guild = location.pathname.split('/')[3];
const endpoint = '/api/dashboard/sorteios?guild_id=' + guild;
const form = $('novo'), lista = $('sg-lista-padrao'), criar = $('sg-criar');
const publicar = $('sg-publicar'), cancelar = $('sg-cancelar');
const aviso = $('aviso'), busca = $('sg-busca'), itens = $('lista');
const atualizar = $('sg-atualizar'), canal = form.elements.channel;
$('voltar').href = '/dashboard/servers/' + guild;

let canais = new Map(), sorteios = [], csrf = '', enviando = false, versao = 0;
const nomes = {fila:'Na fila',reagir:'Preparando',aberto:'Aberto',resultado:'Apurando',encerrado:'Encerrado'};
const normal = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function el(tag,classe,texto){
  const e=document.createElement(tag);
  if(classe)e.className=classe;
  if(texto!=null)e.textContent=texto;
  return e;
}
function controles(){
  criar.disabled=!csrf || !canais.size || enviando;
  publicar.disabled=!csrf || !canal.value || enviando;
  cancelar.disabled=enviando;
}
function desenhar(){
  const termos=normal(busca.value).split(/\s+/).filter(Boolean);
  const filtrados=sorteios.filter(s=>{
    const texto=normal([s.id,s.prize,canais.get(s.channel_id)?.name,nomes[s.state]||s.state].join(' '));
    return termos.every(t=>texto.includes(t));
  });
  $('sg-total').textContent=termos.length
    ? filtrados.length+' de '+sorteios.length+' sorteios'
    : sorteios.length+' '+(sorteios.length===1?'sorteio':'sorteios');
  itens.replaceChildren();

  for(const s of filtrados){
    const linha=el('article','mabel-panel-list__row');
    const info=el('div','mabel-panel-list__info');
    const nome=el('strong','mabel-panel-list__name',s.prize);
    const ch=canais.get(s.channel_id);
    const badge=el('span','mabel-panel-list__badge',nomes[s.state]||s.state);
    badge.dataset.state=s.state==='aberto'?'published':s.state==='encerrado'?'archived':'draft';
    info.append(nome,el('span','mabel-panel-list__channel',ch?'em #'+ch.name:'Canal indisponível'),badge);

    const detalhe=el('small','sg-detalhe','#'+s.id+
      (s.ends?' · Apuração: '+new Date(s.ends).toLocaleString('pt-BR'):''));
    info.append(detalhe);
    if(s.entrants!=null)info.append(el('small','sg-detalhe',
      s.entrants+' participante(s) · '+(s.vencedores?.length?'Vencedores: '+s.vencedores.join(', '):s.winner?'Vencedor: '+s.winner:'Sem vencedor')));
    if(s.error)info.append(el('small','sg-detalhe',s.error));
    linha.append(info);
    if(s.msg){
      const link=el('a','sg-link','Ver no Discord ↗');
      link.href='https://discord.com/channels/'+guild+'/'+s.channel_id+'/'+s.msg;
      linha.append(link);
    }
    itens.append(linha);
  }
  if(!filtrados.length)itens.append(el('p','mabel-panel-list__empty',termos.length
    ? 'Nenhum sorteio corresponde à busca.'
    : 'Nenhum sorteio neste servidor. Use “Criar sorteio” para publicar o primeiro.'));
}
async function carregar(){
  const ticket=++versao;
  try{
    const r=await fetch(endpoint,{cache:'no-store'}), d=await r.json();
    if(ticket!==versao)return;
    if(!r.ok)throw Error(d.error||'Não foi possível carregar os sorteios.');
    csrf=d.csrf;
    const anterior=canal.value;
    canais=new Map(d.channels.map(c=>[c.id,c]));
    canal.replaceChildren(new Option('Escolha o canal…',''),
      ...d.channels.map(c=>new Option('#'+c.name,c.id)));
    if(canais.has(anterior))canal.value=anterior;
    sorteios=d.rows;
    desenhar();
    if(!canais.size)aviso.textContent='Nenhum canal disponível para publicar neste servidor.';
  }catch(e){
    if(ticket===versao){csrf='';aviso.textContent=e.message;itens.textContent='Lista indisponível. Clique em Atualizar lista.';}
  }finally{if(ticket===versao)controles();}
}

let versaoCargos=0;
function lerRequisitos(){
  const marcados=id=>Array.from($(id).querySelectorAll('input:checked'),i=>i.value);
  return {obrigatorios:marcados('sg-obrigatorios'),bloqueados:marcados('sg-bloqueados'),
    diasConta:form.elements.diasConta.valueAsNumber,
    diasServidor:form.elements.diasServidor.valueAsNumber};
}
async function carregarCargosSorteio(){
  const versao=++versaoCargos;
  const caixas=[$('sg-obrigatorios'),$('sg-bloqueados')];
  const aviso=$('sg-req-aviso'), retry=$('sg-req-recarregar');
  caixas.forEach(c=>c.replaceChildren());retry.hidden=true;
  aviso.textContent='Carregando cargos do servidor…';
  try{
    const r=await fetch('/api/dashboard/resources?guild_id='+encodeURIComponent(guild),
      {credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw Error();
    const d=await r.json();
    if(!Array.isArray(d.roles))throw Error();
    if(versao!==versaoCargos)return;
    const cargos=d.roles.filter(c=>c.id!==guild);
    for(const caixa of caixas){
      for(const cargo of cargos){
        const l=document.createElement('label'),i=document.createElement('input');
        i.type='checkbox';i.value=cargo.id;
        l.append(i,document.createTextNode(cargo.name));caixa.append(l);
      }
      if(!cargos.length)caixa.textContent='Nenhum cargo disponível.';
    }
    aviso.textContent='';
  }catch{
    if(versao!==versaoCargos)return;
    aviso.textContent='Não foi possível listar os cargos. Tente novamente para aplicar um filtro por cargo.';
    retry.hidden=false;
  }
}
$('sg-req-recarregar').onclick=carregarCargosSorteio;
function definirHorarioInicial(){
  const agora=new Date();
  const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  form.elements.termino.min=local(new Date(agora.getTime()+60000));
  form.elements.termino.value=local(new Date(agora.getTime()+3600000));
  $('sg-fuso').textContent='Seu fuso: '+Intl.DateTimeFormat().resolvedOptions().timeZone;
}
function abrir(){
  if(criar.disabled)return;
  form.reset();reiniciarEditor();canal.value='';definirHorarioInicial();void carregarCargosSorteio();previewSorteio();aviso.textContent='';
  lista.hidden=true;form.hidden=false;controles();form.elements.prize.focus();
}
function voltar(){
  form.reset();previewSorteio();form.hidden=true;lista.hidden=false;
  controles();criar.focus();
}
criar.onclick=abrir;
cancelar.onclick=()=>{if(!enviando){aviso.textContent='';voltar();}};
busca.oninput=desenhar;
atualizar.onclick=carregar;
canal.onchange=controles;

form.onsubmit=async e=>{
  e.preventDefault();
  if(enviando || !csrf || !canal.value)return;
  enviando=true;controles();
  try{
    const r=await fetch(endpoint,{method:'POST',
      headers:{'Content-Type':'application/json','x-csrf-token':csrf},
      body:JSON.stringify({channel:canal.value,prize:form.elements.prize.value,
        termino:new Date(form.elements.termino.value).toISOString(),
        ganhadores:Number(form.elements.ganhadores.value),botao:botaoAtual,requisitos:lerRequisitos(),modelos})});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||'Falha ao publicar.');
    busca.value='';enviando=false;voltar();
    aviso.textContent='Sorteio #'+d.id+' na fila de publicação.';
    await carregar();
  }catch(e){aviso.textContent=e.message;}
  finally{enviando=false;controles();}
};
carregar();
setInterval(()=>{if(!document.hidden && !secaoSorteios.hidden && form.hidden && !enviando)carregar();},15000);

const padrao = etapa => ({
  content:'', color:'#006400', author:'Mabel · Sorteios da comunidade',
  authorUrl:'', authorIcon:'', title:etapa==='aberto'?'🎁 Sorteio da Mabel':'🏆 Sorteio encerrado',
  url:'', description:etapa==='aberto'
    ? 'Clique no botão abaixo para participar do sorteio.'
    : 'A apuração do sorteio terminou.',
  thumbnail:'', image:'', footer:'Mabel • Sorteio #{numero}', footerIcon:'',
  timestamp:false,
  fields: etapa==='aberto'
    ? [{name:'🎁 Prêmio',value:'{premio}'},{name:'⏳ Apuração prevista',value:'{encerra_em}'}]
    : [{name:'🎁 Prêmio',value:'{premio}'},{name:'🏆 Vencedor',value:'{vencedor}'},{name:'👥 Participantes',value:'{participantes}'}]
});
let modelos;
const etapaUI=$('sg-modelo');
const atual=()=>modelos[etapaUI.value];
const modeloBotao=()=>({emoji:'🎉',label:'Participar do sorteio',style:1});
let botaoAtual=modeloBotao(), corRascunho=1;
const modalBotao=$('sg-btn-modal');

const sgCustomEmoji=/^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;
let sgPicker=null, sgPickerPromise=null;

async function iniciarSeletorSorteio(){
  if(sgPickerPromise)return sgPickerPromise;
  sgPickerPromise=(async()=>{
    const {createEmojiPicker}=await import('/emoji-picker.js');
    const entrada=$('sg-btn-emoji');
    sgPicker=createEmojiPicker({
      value:entrada.value||null,
      emojis:[],
      onChange(valor){
        entrada.value=valor||'';
        atualizarAmostra();
      }
    });
    $('sg-emoji-picker').replaceChildren(sgPicker.element);
  })().catch(e=>{sgPickerPromise=null;throw e;});
  return sgPickerPromise;
}

let sgCargaEmojis=0;
async function carregarEmojisSorteio(){
  const carga=++sgCargaEmojis;
  try{
    await iniciarSeletorSorteio();
    sgPicker.setValue($('sg-btn-emoji').value||null);
    const r=await fetch('/api/dashboard/tickets/emojis?guild_id='+encodeURIComponent(guild),
      {credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw Error();
    const dados=await r.json();
    if(dados.guild?.id!==guild||!Array.isArray(dados.emojis))throw Error();
    if(carga===sgCargaEmojis)sgPicker.setEmojis(dados.emojis);
  }catch{
    if(carga!==sgCargaEmojis)return;
    sgPicker?.setEmojis([]);
    $('sg-btn-erro').textContent=sgPicker
      ?'Não consegui carregar os emojis deste servidor. Os emojis padrão continuam disponíveis.'
      :'Não consegui abrir o seletor de emojis. Feche a janela e tente novamente.';
  }
}

function pintarBotao(no,b){
  const m=sgCustomEmoji.exec(b.emoji||'');
  if(m){
    const img=document.createElement('img');
    img.alt=':'+m[2]+':';
    img.src='https://cdn.discordapp.com/emojis/'+m[3]+(m[1]?'.gif':'.png');
    img.addEventListener('error',()=>img.replaceWith(document.createTextNode(img.alt+' ')),{once:true});
    no.replaceChildren(img,document.createTextNode(b.label));
  }else{
    no.textContent=[b.emoji,b.label].filter(Boolean).join(' ');
  }
  no.dataset.cor=String(b.style);
}
function mostrarBotao(){
  pintarBotao($('sg-btn-editar'),botaoAtual);
  pintarBotao($('sg-btn-preview'),botaoAtual);
  $('sg-contador-preview').hidden=$('sg-modelo').value!=='aberto';
  $('sg-btn-preview').hidden=$('sg-modelo').value!=='aberto';
}
function lerRascunho(){
  return {emoji:$('sg-btn-emoji').value.trim(),label:$('sg-btn-label').value.trim(),style:corRascunho};
}
function atualizarAmostra(){
  $('sg-btn-erro').textContent='';
  pintarBotao($('sg-btn-amostra'),lerRascunho());
  for(const b of $('sg-btn-estilos').querySelectorAll('button')){
    b.setAttribute('aria-pressed',String(Number(b.dataset.cor)===corRascunho));
  }
}
function editarBotao(){
  $('sg-btn-emoji').value=botaoAtual.emoji;
  $('sg-btn-label').value=botaoAtual.label;
  corRascunho=botaoAtual.style;atualizarAmostra();modalBotao.showModal();void carregarEmojisSorteio();
}
$('sg-btn-editar').onclick=editarBotao;
$('sg-btn-preview').onclick=editarBotao;
$('sg-btn-x').onclick=$('sg-btn-cancelar').onclick=()=>modalBotao.close();
$('sg-btn-limpar').onclick=()=>{$('sg-btn-emoji').value='';sgPicker?.setValue(null);atualizarAmostra();};
$('sg-btn-emoji').oninput=$('sg-btn-label').oninput=atualizarAmostra;
for(const b of $('sg-btn-estilos').querySelectorAll('button')){
  b.onclick=()=>{corRascunho=Number(b.dataset.cor);atualizarAmostra();};
}
$('sg-btn-salvar').onclick=()=>{
  const b=lerRascunho();
  if(!b.label){$('sg-btn-erro').textContent='Escreva a etiqueta do botão.';return;}
  if(b.emoji&&!sgCustomEmoji.test(b.emoji)&&!/^\p{RGI_Emoji}$/v.test(b.emoji)){
    $('sg-btn-erro').textContent='Escolha um único emoji ou deixe o campo vazio.';return;
  }
  botaoAtual=b;mostrarBotao();modalBotao.close();
};
$('sg-modelo').addEventListener('change',mostrarBotao);
mostrarBotao();
function reiniciarEditor(){
  botaoAtual=modeloBotao();
  modelos={aberto:padrao('aberto'),encerrado:padrao('encerrado')};
  etapaUI.value='aberto'; montarEditor(); mostrarBotao();
}
function bloco(t){
  const d=el('details');d.append(el('summary','',t));return d;
}
function entrada(p,obj,k,t,tipo='text',max=2048){
  const l=el('label','',t), i=el(tipo==='area'?'textarea':'input');
  if(tipo!=='area')i.type=tipo;
  if(tipo==='checkbox')i.checked=!!obj[k];else i.value=obj[k]||'';
  if(['text','area','url'].includes(tipo))i.maxLength=max;
  i.oninput=()=>{obj[k]=tipo==='checkbox'?i.checked:i.value;previewSorteio();};
  l.append(i);p.append(l);
}
function acao(t,fn){
  const b=el('button','button button-outline',t);b.type='button';b.onclick=fn;return b;
}
function montarEditor(){
  const obj=atual(), destino=$('sg-editor');
  const msg=bloco('Mensagem'), emb=bloco('Embed'), campos=bloco('Campos da embed'),
    imgs=bloco('Imagens'), rod=bloco('Rodapé');
  entrada(msg,obj,'content','Texto acima da embed','area',2000);
  {
    const grupo=el('div','sg-cores');
    const titulo=el('strong','','Cor da embed');
    const dica=el('small','','Padrão Mabel: #006400');
    const faixa=el('div','sg-cores-faixa');
    const seletor=document.createElement('input');
    seletor.type='color';
    seletor.value=obj.color || '#006400';
    seletor.setAttribute('aria-label','Escolher cor personalizada da embed');
    seletor.title='Escolher cor personalizada';
    const valor=el('code','',seletor.value.toUpperCase());
    seletor.oninput=()=>{
      obj.color=seletor.value.toUpperCase();
      valor.textContent=obj.color;
      previewSorteio();
    };
    faixa.append(seletor);
    faixa.append(valor); grupo.append(titulo,dica,faixa); emb.append(grupo);
  }
  entrada(emb,obj,'author','Nome do autor','text',256);
  entrada(emb,obj,'authorUrl','Link do autor','url');
  entrada(emb,obj,'authorIcon','URL do ícone do autor','url');
  entrada(emb,obj,'title','Título','text',256);
  entrada(emb,obj,'url','Link do título','url');
  entrada(emb,obj,'description','Descrição','area',4096);
  entrada(imgs,obj,'thumbnail','URL da miniatura','url');
  entrada(imgs,obj,'image','URL da imagem grande','url');
  entrada(rod,obj,'footer','Texto do rodapé','text',2048);
  entrada(rod,obj,'footerIcon','URL do ícone do rodapé','url');
  entrada(rod,obj,'timestamp','Mostrar horário da apuração no rodapé','checkbox');
  const linhas=el('div');campos.append(linhas);
  function redesenhar(){
    linhas.replaceChildren();
    obj.fields.forEach((f,n)=>{
      const row=el('div','sg-row');
      entrada(row,f,'name','Nome do campo '+(n+1),'text',256);
      entrada(row,f,'value','Valor','area',1024);
      entrada(row,f,'inline','Exibir lado a lado','checkbox');
      for(const [txt,delta] of [['↑ Subir',-1],['↓ Descer',1]]){
        const btn=acao(txt,()=>{const k=n+delta;[obj.fields[n],obj.fields[k]]=[obj.fields[k],obj.fields[n]];redesenhar();});
        btn.disabled=n+delta<0||n+delta>=obj.fields.length;row.append(btn);
      }
      row.append(acao('Remover',()=>{obj.fields.splice(n,1);redesenhar();}));linhas.append(row);
    });
    const add=acao('+ Adicionar campo',()=>{obj.fields.push({name:'',value:'',inline:false});redesenhar();});
    add.disabled=obj.fields.length>=25;linhas.append(add);previewSorteio();
  }
  for(const secao of [msg,emb,campos,imgs,rod]) secao.classList.add('mabel-embed-group');
  const variaveis=$('sg-variaveis');
  destino.replaceChildren(msg,emb,campos,imgs,rod,variaveis);
  redesenhar();
}
function previewSorteio(){
  if(!modelos)return;
  const o=atual(), card=$('sg-card');
  const dataFim=new Date(form.elements.termino.value);
  const horario=(Number.isNaN(dataFim.getTime())?'Escolha a data':dataFim.toLocaleString('pt-BR'));
  const vars={premio:form.elements.prize.value.trim()||'Seu prêmio',numero:'1',emoji:'🎉',ganhadores:String(form.elements.ganhadores.value||1),
    encerra_em:horario,vencedor:etapaUI.value==='encerrado'?Array.from({length:Math.min(20,Math.max(1,Number(form.elements.ganhadores.value)||1))},(_,i)=>'@Pessoa '+(i+1)).join(', '):'—',
    participantes:etapaUI.value==='encerrado'?'12':'—'};
  const fmt=t=>String(t||'').replace(/\{(\w+)\}/g,(m,k)=>Object.hasOwn(vars,k)?vars[k]:m);
  const urlOk=u=>{try{return ['https:','http:'].includes(new URL(u).protocol);}catch{return false;}};
  function foto(src,cls){
    if(!urlOk(src))return null;
    const i=el('img',cls);i.alt='';i.referrerPolicy='no-referrer';i.src=src;return i;
  }
  function linha(tag,text,icon,link){
    if(!text)return;
    const p=el(tag),i=foto(icon,'sg-icone');if(i)p.append(i);
    if(urlOk(link)){const a=el('a','',fmt(text));a.href=link;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}
    else p.append(document.createTextNode(fmt(text)));card.append(p);
  }
  $('sg-content').textContent=fmt(o.content);card.replaceChildren();card.style.borderLeftColor=o.color;
  const mini=foto(o.thumbnail,'sg-mini');if(mini)card.append(mini);
  linha('strong',o.author,o.authorIcon,o.authorUrl);linha('h3',o.title,'',o.url);
  linha('p',o.description);
  const fs=el('div','sg-fields');
  for(const f of o.fields){const div=el('div',f.inline?'inline':'');div.append(el('strong','',fmt(f.name)),el('div','',fmt(f.value)));fs.append(div);}
  if(fs.children.length)card.append(fs);
  const banner=foto(o.image,'sg-banner');if(banner)card.append(banner);
  linha('small',[o.footer,o.timestamp?horario:''].filter(Boolean).join(' • '),o.footerIcon);
}
etapaUI.onchange=montarEditor;
form.addEventListener('input',previewSorteio);
reiniciarEditor();
})();
