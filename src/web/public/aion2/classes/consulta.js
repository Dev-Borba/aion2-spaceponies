(() => {
  const $ = id => document.getElementById(id);
  const el = (tag,text='') => Object.assign(document.createElement(tag),{textContent:text});
  const region=$('arm-region'), server=$('arm-server'), name=$('arm-name');
  const results=$('arm-results'), profile=$('arm-profile'), status=$('arm-status');
  const go=$('arm-go'), retry=$('arm-retry');
  let revision=0, busy=false;

  function controls() {
    name.disabled=!server.value;
    go.disabled=busy || !server.value || !name.value.trim();
  }
  function clearSearch() {
    revision++; busy=false;
    results.replaceChildren(); profile.replaceChildren(); status.textContent='';
    controls();
  }
  async function get(path,params) {
    const res=await fetch(path+'?'+new URLSearchParams(params),{
      signal:AbortSignal.timeout(25000)
    });
    if (!res.ok) throw new Error('Consulta indisponível');
    return res.json();
  }
  async function loadServers() {
    clearSearch(); const ticket=revision;
    retry.hidden=true; name.value='';
    server.replaceChildren(new Option(region.value?'Carregando…':'Escolha a região primeiro',''));
    server.disabled=true; controls();
    if (!region.value) return;
    try {
      const {servers}=await get('/api/aion2/servidores',{regiao:region.value});
      if (ticket!==revision) return;
      server.replaceChildren(new Option(servers.length?'Escolha o servidor':'Nenhum servidor listado',''));
      for (const s of servers) server.add(new Option(s.name,s.id));
      server.disabled=!servers.length;
    } catch {
      if (ticket!==revision) return;
      server.replaceChildren(new Option('Servidores indisponíveis',''));
      status.textContent='Não foi possível carregar os servidores.'; retry.hidden=false;
    }
  }
  function icon(value) {
    if (!value) return null;
    try {
      const raw=String(value).trim();
      const cdn='https://assets.playnccdn.com';
      const key=/^ICON_[a-z0-9_-]+(?:\.(?:png|webp|jpg))?$/i;
      const path=key.test(raw) ? cdn+'/static-aion2-gamedata/resources/'+raw+(/\./.test(raw)?'':'.png')
        : /^\/?static-aion2-gamedata\//.test(raw) ? cdn+'/'+raw.replace(/^\//,'') : raw;
      const u=new URL(path,'https://aion2.plaync.com');
      if (u.protocol!=='https:' || !/(^|\.)(playnccdn\.com|plaync\.com|nccdn\.net|ncsoft\.com)$/i.test(u.hostname)) return null;
      const img=document.createElement('img');
      img.alt=''; img.loading='lazy'; img.referrerPolicy='no-referrer';
      img.onerror=()=>img.remove(); img.src=u.href; return img;
    } catch { return null; }
  }

  function plain(v){
    return String(v??'').replace(/<br\s*\/?>/gi,' · ').replace(/<[^>]*>/g,'').trim();
  }
  function describe(v){
    if(v==null)return '';
    if(Array.isArray(v))return v.map(describe).filter(Boolean).join(' · ');
    if(typeof v!=='object')return plain(v);
    const parts=Object.entries(v).filter(([k,val])=>
      val!=null && !/icon|image|url/i.test(k))
      .map(([k,val])=>typeof val==='object' ? describe(val) : plain(val));
    return [...new Set(parts.filter(Boolean))].join(' · ');
  }
  function btn(text,fn){
    const b=el('button',text); b.type='button'; b.onclick=fn; return b;
  }
  function effects(title,entries){
    const box=el('section');box.append(el('h4',title));
    const values=Array.isArray(entries)?entries:entries?[entries]:[];
    if(!values.length){box.append(el('p','Nenhum efeito informado.'));return box;}
    const ul=el('ul');ul.className='mb-effects';
    for(const v of values){const t=describe(v);if(t)ul.append(el('li',t));}
    box.append(ul);return box;
  }
  function boardView(data){
    const view=el('div');view.className='mb-board-layout';
    const left=el('div'), scroll=el('div'), grid=el('div'), side=el('aside');
    scroll.className='mb-board-scroll';grid.className='mb-node-grid';
    const coord=v=>v!=null && v!=='' && Number.isInteger(Number(v)) && Math.abs(Number(v))<128;
    const nodes=data.nodes.filter(n=>n && coord(n.row) && coord(n.col));
    const hint=el('p','Selecione um nó para ver seus efeitos.');
    hint.setAttribute('aria-live','polite');
    if(nodes.length){
      const minX=Math.min(...nodes.map(n=>+n.col)),minY=Math.min(...nodes.map(n=>+n.row));
      const maxX=Math.max(...nodes.map(n=>+n.col));
      grid.style.gridTemplateColumns='repeat('+(maxX-minX+1)+', 2.65rem)';
      for(const n of nodes){
        if(n.type==='None')continue;
        const on=[true,1,'1','Y','true'].includes(n.open);
        const label=plain(n.name || n.type || 'Nó');
        const b=btn('',()=>{hint.textContent=label+' · '+(on?'Ativo':'Inativo')+
          (describe(n.effectList)?' · '+describe(n.effectList):'');});
        b.className='mb-node'+(on?' on':'');
        b.style.gridRow=String(+n.row-minY+1);
        b.style.gridColumn=String(+n.col-minX+1);
        b.title=label+' · '+(on?'Ativo':'Inativo');b.setAttribute('aria-label',b.title);
        const img=icon(n.icon), fallback=label.slice(0,4);
        if(img){img.onerror=()=>b.replaceChildren(fallback);b.append(img);}
        else b.textContent=fallback;
        grid.append(b);
      }
      scroll.append(grid);left.append(scroll,hint);
    }else left.append(el('p','A PlayNC não publicou posições para este tabuleiro.'));
    side.append(effects('Atributos ativos deste tabuleiro',data.stats),
                effects('Bônus de habilidades',data.skills));
    view.append(left,side);return view;
  }
  function itemView(item){
    const box=el('div');box.className='mb-item-detail';
    const labels={name:'Nome',grade:'Raridade',gradeName:'Raridade no jogo',categoryName:'Categoria',
      type:'Tipo',level:'Nível do item',equipLevel:'Nível necessário',enchantLevel:'Encantamento',
      exceedLevel:'Transcendência',mainStats:'Atributos principais',subStats:'Atributos adicionais',
      subSkills:'Habilidades adicionais',magicStoneList:'Pedras mágicas',godStoneList:'Pedras divinas',
      classNames:'Classes',raceName:'Raça',setInfo:'Conjunto',equipSkill:'Habilidade do equipamento',
      soulBindRate:'Vínculo de alma',maxEnchantLevel:'Encantamento máximo'};
    const title=k=>labels[k] || k.replace(/([a-z])([A-Z])/g,'$1 $2');
    function show(k,v){
      if(v==null || v==='' || /icon|imageurl/i.test(k))return null;
      if(Array.isArray(v)){
        if(!v.length)return null;
        const group=el('div');group.append(el('strong',title(k)));
        for(const entry of v){const row=show('',entry);if(row)group.append(row);}
        return group;
      }
      if(typeof v==='object'){
        const group=el('div');if(k)group.append(el('strong',title(k)));
        for(const [key,value] of Object.entries(v)){const row=show(key,value);if(row)group.append(row);}
        return group.childElementCount?group:null;
      }
      return el('p',(k?title(k)+': ':'')+plain(v));
    }
    for(const [k,v] of Object.entries(item)){
      const row=show(k,v);if(row)box.append(row);
    }
    return box;
  }
  function detailPicker(group,params){
    const box=el('div'), buttons=el('div'), out=el('div');
    buttons.className='mb-detail-picks';out.className='mb-detail-out';
    const board=group.name==='Daevanion';
    const cache=new Map();let version=0;
    for(const row of group.rows){
      const b=btn('',async()=>{
        const seq=++version;
        for(const peer of buttons.children)peer.setAttribute('aria-pressed',String(peer===b));
        out.replaceChildren(el('p','Consultando a PlayNC…'));
        try{
          let d=cache.get(row);
          if(!d){
            d=await get('/api/aion2/build-publica',{...params,...row.ref,tipo:board?'tabuleiro':'peca'});
            cache.set(row,d);
          }
          if(seq!==version)return;
          out.replaceChildren(el('h4',row.name),board?boardView(d):itemView(d.item));
        }catch{if(seq===version)out.replaceChildren(el('p','Não foi possível carregar. Selecione novamente para tentar.'));}
      });
      const img=icon(row.icon);if(img)b.append(img);
      const t=el('span');t.append(el('strong',row.name),el('small',row.detail||''));
      b.append(t);b.disabled=!row.ref;buttons.append(b);
    }
    box.append(buttons,out);return box;
  }
  function mabelRotation(character,skills){
    const box=el('section');box.className='mb-rotation';
    box.append(el('h3','Minha rotação'),el('p','Sequência pessoal para este personagem · salva neste navegador.'));
    if(!skills.length){box.append(el('p','Nenhuma habilidade disponível neste perfil.'));return box;}
    const key='mabel.rotation.v1:'+character.id, byName=new Map(skills.map(x=>[x.name,x]));
    let order=[];
    try{const v=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(v))order=v.filter(x=>typeof x==='string');}catch{}
    const select=el('select');select.setAttribute('aria-label','Habilidade para adicionar');
    for(const name of byName.keys())select.add(new Option(name,name));
    const list=el('ol'),msg=el('p');msg.setAttribute('role','status');
    function save(){try{localStorage.setItem(key,JSON.stringify(order));msg.textContent='Rotação salva.';}
      catch{msg.textContent='A sequência está visível, mas o navegador não permitiu salvar.';}draw();}
    function draw(){
      list.replaceChildren();
      order.forEach((name,i)=>{
        const row=el('li'),img=icon(byName.get(name)?.icon);
        if(img)row.append(img);
        row.append(el('span',(i+1)+'. '+name));
        const up=btn('↑',()=>{[order[i-1],order[i]]=[order[i],order[i-1]];save();});
        up.disabled=i===0;up.setAttribute('aria-label','Antecipar '+name);
        const del=btn('×',()=>{order.splice(i,1);save();});del.setAttribute('aria-label','Remover '+name);
        row.append(up,del);list.append(row);
      });
    }
    box.append(select,btn('Adicionar à sequência',()=>{order.push(select.value);save();}),list,msg);
    draw();return box;
  }

  async function inspect(c) {
    const ticket=++revision;
    profile.replaceChildren(); status.textContent='Consultando perfil, equipamentos e habilidades…';
    try {
      // A busca da Mabel usa [região, servidor, ID codificado da PlayNC].
      const [regiao,servidor,encodedId]=JSON.parse(c.id);
      const data=await get('/api/aion2/build-publica',{
        regiao,servidor,id:decodeURIComponent(encodedId)
      });
      if (ticket!==revision) return;
      const p=data.profile;
      const heading=el('h3',p.name || c.name); heading.tabIndex=-1;
      const meta=[p.className,p.server || c.server,
        (p.level ?? c.level)!=null?'Nível '+(p.level ?? c.level):'',
        p.power!=null?'Poder de combate: '+p.power:'',
        p.title?'Título: '+p.title:''].filter(Boolean).join(' · ');
      profile.append(el('small','PERFIL PÚBLICO · AION 2'),heading,el('p',meta));
      for (const g of data.groups) {
        const section=el('details'); section.className='arm-section';
        section.open=g.name==='Habilidades' && g.rows.length>0;
        const summary=el('summary',g.name+(g.rows.length?' · '+g.rows.length:''));
        section.append(summary);
        if (g.rows.length && ['Daevanion','Equipamentos','Arcanas'].includes(g.name)) {
          section.append(detailPicker(g,{regiao,servidor,id:decodeURIComponent(encodedId)}));
        } else if (!g.rows.length) section.append(el('p','Sem dados publicados nesta consulta.'));
        else {
          const grid=el('ul');
          for (const item of g.rows) {
            const li=el('li'), text=el('div'), img=icon(item.icon);
            const tile=el('span','◇');
            tile.className='arm-tile'; tile.setAttribute('aria-hidden','true');
            if (img) {
              img.onerror=()=>tile.replaceChildren('◇');
              tile.replaceChildren(img);
            }
            li.append(tile);
            text.append(el('strong',item.name));
            if (item.detail) text.append(el('small',item.detail));
            li.append(text); grid.append(li);
          }
          section.append(grid);
        }
        profile.append(section);
      }
      profile.append(mabelRotation(c,data.groups.find(g=>g.name==='Habilidades')?.rows||[]));
      status.textContent=data.partial?'A PlayNC retornou apenas parte do perfil.':'Configuração pública carregada.';
      heading.focus();
    } catch {
      if (ticket===revision) status.textContent='Não foi possível abrir a build. Clique no personagem para tentar novamente.';
    }
  }
  region.onchange=loadServers; retry.onclick=loadServers;
  server.onchange=()=>{name.value=''; clearSearch(); if(server.value) name.focus();};
  name.oninput=clearSearch;
  $('arm-search').onsubmit=async e=>{
    e.preventDefault(); if(go.disabled)return;
    clearSearch(); const ticket=revision; busy=true; controls();
    status.textContent='Buscando personagens…';
    try {
      const {characters}=await get('/api/aion2/personagens',{
        regiao:region.value,servidor:server.value,nome:name.value.trim()
      });
      if(ticket!==revision)return;
      status.textContent=characters.length?'Selecione o personagem para consultar a build.':'Nenhum personagem encontrado nesse servidor.';
      for(const c of characters){
        const b=el('button',[c.name,c.server,c.level!=null?'Nv. '+c.level:''].filter(Boolean).join(' · '));
        b.type='button'; b.onclick=()=>inspect(c); results.append(b);
      }
    } catch {
      if(ticket===revision)status.textContent='A busca falhou. Tente novamente.';
    } finally {
      if(ticket===revision){busy=false;controls();}
    }
  };
})();