window.__ModuleLoader__.load({
  id: '@local/dsh-translate-excel',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    // DSH_LINKS_BEGIN
const linkId='translate-excel'
const linkNames={'data-space':'资料空间','translate-excel':'翻译与词汇','code-atlas':'代码全貌解读','side-chat':'侧边聊天','video-to-text':'视频转文字','school-mail':'同济邮箱','github-workbench':'GitHub 工作台','project-memory':'记忆与隐私'}
const linkActions={'data-space':'选择空间保存资料','translate-excel':'翻译正文、字幕与复习生词','code-atlas':'本地阅读代码与调用关系','side-chat':'在当前对话打开讨论草稿','video-to-text':'转写、字幕与课程笔记','school-mail':'收件箱、待办与日程','github-workbench':'仓库、分支与文件','project-memory':'检查共享范围与恢复状态'}
let linkHub
function makeLinkHub(){
  const plugins=new Map(),listeners=new Set()
  let packet,timer,dialog
  function broadcast(){for(const fn of listeners)fn()}
  function clear(){clearTimeout(timer);packet=null;broadcast()}
  function navigate(id){
    const go=plugins.get(id)
    if(!go)throw Error('请先安装并启用'+linkNames[id])
    go()
  }
  function send(source,target,item){
    if(packet?.busy)throw Error('正在接收上一份资料，请稍后再试')
    if(!plugins.has(target))throw Error('请先安装并启用'+linkNames[target])
    if(!item||!item.name||(!item.file&&!item.text?.trim()&&!item.files?.length))throw Error('没有可转交的内容')
    const bytes=item.file?.size??new Blob([item.text||JSON.stringify(item.files)]).size
    if(bytes>12*1024*1024)throw Error('一次最多转交 12 MB，请缩小范围')
    if(!window.confirm([linkNames[source]+' → '+linkNames[target],item.name+' · '+Math.ceil(bytes/1024)+' KB',item.text?.slice(0,180)||'',packet?'将替换尚未接收的内容。':'','仅在当前窗口暂存 2 分钟，目标页确认后才会使用。继续？'].filter(Boolean).join('\n')))return false
    clear()
    packet={source,target,item,until:Date.now()+120000}
    timer=setTimeout(clear,120000)
    broadcast()
    try{navigate(target)}catch(e){clear();throw e}
    return true
  }
  function palette(){
    if(dialog?.open){dialog.close();return}
    const node=(tag,text,css)=>{const el=document.createElement(tag);if(text)el.textContent=text;el.style.cssText=css||'';return el}
    dialog=node('dialog','','margin:auto;width:min(500px,92vw);box-sizing:border-box;overflow:auto;max-height:80vh;border:1px solid var(--dsw-alias-border-l1,#8885);border-radius:17px;padding:18px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 18px 64px #0003;font:14px/1.5 system-ui')
    dialog.setAttribute('aria-label','插件工作台')
    const box=dialog
    const pending=node('div')
    function renderPending(){
      pending.replaceChildren()
      const p=packet
      if(!p)return
      const line=node('div','待接收 · '+linkNames[p.target]+' · '+p.item.name.slice(0,72),'margin:8px 0;font-size:13px;overflow-wrap:anywhere')
      const resume=node('button','打开目标页','background:transparent;border:0;cursor:pointer;color:inherit')
      resume.onclick=()=>{box.close();if(packet===p)navigate(p.target)}
      const discard=node('button','丢弃','background:transparent;border:0;cursor:pointer;color:inherit')
      discard.onclick=()=>{if(packet===p&&!p.busy)clear()}
      line.append(resume,discard);pending.append(line)
    }
    listeners.add(renderPending)
    renderPending()
    box.onclose=()=>{listeners.delete(renderPending);box.remove()}
    const header=node('div','','display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px')
    const close=node('button','×','cursor:pointer;color:inherit;background:transparent;border:0;font-size:20px;line-height:1;border-radius:7px;width:28px;height:28px')
    close.setAttribute('aria-label','关闭')
    close.onclick=()=>box.close()
    header.append(node('strong','插件工作台','font-size:17px;font-weight:600'),close)
    const input=node('input','','box-sizing:border-box;width:100%;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1,#8886);border-radius:9px;background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit')
    input.placeholder='搜索插件或操作'
    input.setAttribute('aria-label',input.placeholder)
    const list=node('div','','margin:12px -4px 0;max-height:52vh;overflow:auto;padding:2px 4px')
    const icons={
      'data-space':'M3 6h7l2 2h9v12H3z M3 11h18',
      'video-to-text':'M4 4h16v16H4z M10 8l6 4-6 4z',
      'code-atlas':'M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 4l-4 16',
      'project-memory':'M4 7l8-4 8 4-8 4z M4 12l8 4 8-4 M4 17l8 4 8-4',
      'side-chat':'M4 4h16v13h-9l-6 4v-4H4z M8 9h8 M8 13h5',
      'school-mail':'M3 5h18v14H3z M3 6l9 7 9-7',
      'github-workbench':'M6 8v8 M6 16c0-6 12-2 12-8 M3.5 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0 M15.5 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0 M3.5 18.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
      'translate-excel':'M3 6h12 M9 3v3 M6 9l6 7 M13 6Q11 14 3 17 M13 21l4-11 4 11 M15 17h4'
    }
    let current
    function choose(button){
      if(current){current.style.background='transparent';current.lastChild.style.opacity='0'}
      current=button
      if(button){button.style.background='var(--dsw-alias-bg-layer-2,#8882)';button.lastChild.style.opacity='.7'}
    }
    function render(){
      list.replaceChildren()
      for(const [id,name] of Object.entries(linkNames)){
        const active=plugins.has(id)
        if(!(id+name+linkActions[id]).toLowerCase().includes(input.value.trim().toLowerCase()))continue
        const b=node('button','','display:flex;align-items:center;text-align:left;gap:12px;width:100%;padding:9px 12px;border:0;border-radius:9px;background:transparent;color:inherit;cursor:pointer;font:inherit')
        const template=document.createElement('template')
        template.innerHTML='<svg></svg>'
        const svg=template.content.firstChild
        for(const [key,value] of Object.entries({width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.6,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':true}))svg.setAttribute(key,value)
        const path=document.createElementNS(svg.namespaceURI,'path')
        path.setAttribute('d',icons[id]);svg.append(path)
        const copy=node('span','','flex:1;display:flex;gap:2px 12px;flex-wrap:wrap;align-items:center;justify-content:space-between')
        copy.append(node('span',name,'font-weight:500'),node('span',active?linkActions[id]:'未启用','font-size:12px;color:var(--dsw-alias-label-secondary)'))
        const arrow=node('span','↵','opacity:0')
        arrow.setAttribute('aria-hidden','true')
        b.append(svg,copy,arrow)
        b.disabled=!active
        if(!active){b.style.opacity='.45';b.style.cursor='default'}
        else b.onmouseenter=b.onfocus=()=>choose(b)
        b.onclick=()=>{box.close();try{navigate(id)}catch(e){window.alert(e.message)}}
        list.append(b)
      }
      choose(list.querySelector('button:enabled'))
      if(!list.childElementCount)list.append(node('p','没有匹配的操作','text-align:center;padding:18px;color:var(--dsw-alias-label-secondary)'))
    }
    input.oninput=render
    input.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='Enter'){e.preventDefault();current?.click();return}
      if(!['ArrowUp','ArrowDown'].includes(e.key))return
      const items=Array.from(list.querySelectorAll('button:enabled'))
      if(!items.length)return
      e.preventDefault()
      choose(items[(items.indexOf(current)+(e.key==='ArrowUp'?-1:1)+items.length)%items.length])
      current.scrollIntoView({block:'nearest'})
    }
    render()
    box.append(header,input,pending,list,node('small','↑ ↓ 选择　↵ 打开　Esc 关闭','display:block;color:var(--dsw-alias-label-secondary);border-top:1px solid var(--dsw-alias-border-l1);margin-top:10px;padding-top:10px;font-size:12px'))
    const host=document.querySelector('[data-dsh-workbench]')
    if(!host){listeners.delete(renderPending);return}
    host.append(box);box.showModal();input.focus()
  }
  const keyboard=e=>{
    if(e.defaultPrevented||e.repeat||e.isComposing||!(e.metaKey||e.ctrlKey)||!e.shiftKey||e.altKey||e.code!=='KeyK')return
    e.preventDefault();palette()
  }
  return {plugins,listeners,palette,send,clear,peek(id){return packet?.target===id&&packet.until>Date.now()?packet:null},
    register(id,go){
      if(!plugins.size)window.addEventListener('keydown',keyboard)
      plugins.set(id,go);broadcast()
      return ()=>{
        if(plugins.get(id)!==go)return
        plugins.delete(id)
        if(packet?.target===id||packet?.source===id)clear()
        if(!plugins.size){window.removeEventListener('keydown',keyboard);dialog?.close()}
        broadcast()
      }
    }}
}
function registerLinks(ctx){
  if(typeof window==='undefined'||typeof window.addEventListener!=='function'||typeof document==='undefined')return
  linkHub=window[Symbol.for('dsh.local.link.v1')]??=makeLinkHub()
  ctx.slots.inject('shell.overlay',()=>ctx.slots.register({name:'shell.overlay',id:'workbench-'+linkId,order:190},()=>h('div',{'data-dsh-workbench':linkId,style:{display:'contents'}})))
  ctx.effect(()=>linkHub.register(linkId,()=>{
    const layout=ctx.get?.('layout')||ctx.layout
    if(!layout?.selectPanel)throw Error('当前 DSH 不支持切换面板，请通过左栏打开')
    layout.selectPanel(linkId==='side-chat'?null:linkId==='code-atlas'?'code-atlas-0b9e4e01':linkId)
    if(linkId==='side-chat'){
      const right=ctx.get?.('sidebarRight')
      if(right?.openTab)setTimeout(()=>right.openTab('side-chat'),160)
      else window.alert('请在当前主对话的右侧边栏打开「侧边聊天」。')
    }
  }),'插件工作台')
}
const linkStyle={border:'1px solid var(--dsw-alias-border-l1,#8885)',background:'transparent',borderRadius:7,padding:'5px 9px',color:'inherit',font:'inherit',fontSize:12,cursor:'pointer',margin:2}
function linkOut(target,label,read){
  if(!linkHub?.plugins.has(target))return null
  return h('button',{type:'button',style:linkStyle,onClick:async e=>{
    const b=e.currentTarget;b.disabled=true
    try{linkHub.send(linkId,target,await read())}catch(err){window.alert(err.message)}finally{b.disabled=false}
  }},label)
}
function LinkInbox({accept,caption,disabled}){
  const [,tick]=React.useState(0)
  const refresh=()=>tick(x=>x+1)
  const [error,note]=React.useState(''),[busy,setBusy]=React.useState(false)
  React.useEffect(()=>{if(!linkHub)return;linkHub.listeners.add(refresh);refresh();return ()=>linkHub.listeners.delete(refresh)},[])
  const p=linkHub?.peek(linkId)
  React.useEffect(()=>{note('')},[p])
  if(!p)return null
  return h('section',{'aria-label':'待接收资料',style:{flexShrink:0,padding:'8px 12px',fontSize:13,overflowWrap:'anywhere',borderBottom:'1px solid var(--dsw-alias-border-l1,#8885)'}},
    h('strong',null,'来自'+linkNames[p.source]+' · '),p.item.name.slice(0,96),
    h('button',{type:'button',style:linkStyle,disabled:disabled||busy,onClick:async()=>{
      if(linkHub.peek(linkId)!==p||p.busy)return
      p.busy=true;setBusy(true);note('')
      try{await accept(p.item);if(linkHub.peek(linkId)===p)linkHub.clear()}
      catch(e){note(e.message)}finally{setBusy(false);p.busy=false}
    }},caption),h('button',{type:'button',disabled:busy,style:linkStyle,onClick:()=>{if(linkHub.peek(linkId)===p)linkHub.clear()}},'丢弃'),
    error?h('div',{role:'alert'},error):null)
}
// DSH_LINKS_END
function ResourcePanel(){
  const [data,show]=React.useState(null),[note,tell]=React.useState(''),[busy,wait]=React.useState(false)
  const [options,edit]=React.useState({})
  async function request(body){
    wait(true)
    try{
      const result=await (await fetch('/api/plugin-check/dsh-translate-excel?manage=1',{cache:'no-store',...(body?{method:'POST',headers:{'content-type':'application/json','x-dsh-local':'1'},body:JSON.stringify(body)}:{})})).json()
      if(!result.ok)throw Error(result.message)
      show(result);edit(result.settings);tell(result.message||'')
    }catch(e){tell(e.message)}finally{wait(false)}
  }
  const button=(text,body)=>h('button',{type:'button',disabled:busy,style:{cursor:'pointer',border:'1px solid var(--dsw-alias-border-l1)',background:'transparent',color:'inherit',borderRadius:7,padding:'5px 9px',margin:3},onClick:()=>request(body)},text)
  const line=(title,r)=>h('p',null,title+' · 输入 '+r.input+' / 输出 '+r.output+' / 估算 '+r.estimated+' · 缓存 '+r.hits+' 次')
  const numeric=(k,label)=>h('label',{key:k,style:{display:'flex',justifyContent:'space-between',marginBlock:6}},label,h('input',{style:{width:100},type:'number',min:0,value:options[k]??0,onChange:e=>edit({...options,[k]:Number(e.target.value)})}))
  const toggle=(k,label)=>h('label',{style:{display:'block'}},h('input',{type:'checkbox',checked:!!options[k],onChange:e=>edit({...options,[k]:e.target.checked})}),label)
  const model=['dsh-code-atlas','dsh-school-mail','dsh-translate-excel','dsh-video-to-text'].includes('dsh-translate-excel')
  return h('details',{onToggle:e=>{if(e.target.open&&!data)request()},style:{fontSize:13,marginBlock:12}},
    h('summary',{style:{cursor:'pointer',fontWeight:600}},'用量与本机备份'),
    h('div',{role:'status'},busy?'处理中…':note),
    data?h('div',null,
      h('p',null,'DSH 进程内存 '+data.rss+' MB'+(model||'dsh-translate-excel'==='dsh-data-space'?' · 软上限 '+data.memory.mb+' MB':'')),
      model?h('div',null,h('strong',null,'AI 用量 · tokens / UTC'),
        data.broken?h('div',{role:'alert'},'用量记录损坏，已暂停新调用'):null,
        line('今日',data.today),line('本月',data.month),
        data.last?h('p',null,'上次预计输入 '+data.last.input+' · 输出上限 '+data.last.max+(data.last.blocked?' · 预算不足':' · 合计 '+data.last.spent)):null,
        h('small',null,'预算按预计输入和最大输出预留。未报告用量时按字符估算。0 表示不限。'),
        numeric('task','单次任务'),numeric('day','每天'),numeric('month','每月'),
        toggle('economy','低成本模式 · 每次输出最多 2048'),
        toggle('cache','本机内存复用相同请求 · 最长 5 分钟')):null,
      model||'dsh-translate-excel'==='dsh-data-space'?numeric('memory','内存软上限 MB · 0 自动'):null,
      'dsh-translate-excel'==='dsh-video-to-text'?h('small',null,'设为 1024 MB 或更低启用单任务、单线程模式。'):null,
      model||'dsh-translate-excel'==='dsh-data-space'?button('保存设置',{action:'settings',settings:options}):null,button('刷新'),
      data.backups?h('div',null,h('p',null,'每天自动备份 · 保留最近 7 份'),button('立即备份',{action:'backup'}),
        data.backups.map(id=>h('div',{key:id},new Date(Number(id.slice(0,13))).toLocaleString(),button('校验',{action:'verify',id})))):h('small',null,'不备份 GitHub 账号凭据或仓库源码。')):null)
}
function EnvironmentCheck() {
      const dialog = React.useRef(null)
      const [report,setReport] = React.useState(null)
      const [busy,setBusy] = React.useState(false)
      const zh = typeof document === 'undefined' || (document.documentElement.lang || navigator.language || 'zh').startsWith('zh')
      const tr = (a,b) => zh ? a : b
      const title = tr('环境检查','Environment check')
      const labels = {
        storage:tr('DSH 数据目录可写','Writable DSH home'), model:tr('模型服务接口','Model service'),
        sessions:tr('对话服务','Session service'),credentials:tr('凭据服务','Credential service'),
        platform:tr('自动安装平台支持','Runtime platform support'),engine:tr('记忆引擎','Memory engine'),
        video:tr('解码和 OCR','Video decoding and OCR'),speech:tr('语音模块路径','Speech module path'),
        template:tr('Excel 模板','Excel template'),
      }
      const fixes = {
        storage:tr('检查 DSH 数据目录的写入权限。','Check write access to DSH home.'),
        model:tr('在 DSH 设置中启用模型服务。','Enable model services in DSH.'),
        sessions:tr('重新打开主对话。','Reopen the main conversation.'),
        credentials:tr('请在桌面版启用凭据服务。','Enable the desktop credential service.'),
        reveal:tr('请使用系统文件管理器手动打开路径。','Open the path in a file manager.'),
        git:tr('安装 Git 并重启 DSH。没有 Git 时可用 tar 下载源码快照。','Install Git and restart DSH. With tar, a source snapshot is still available.'),
        tar:tr('安装 tar 以使用归档下载。Git 克隆仍可单独使用。','Install tar for archive downloads. Git can clone independently.'),
        platform:tr('请使用支持的系统和处理器。','Use a supported OS and processor.'),
        engine:tr('检查独立引擎是否已启用且为 0.8.9，或重新安装内置版。','Check standalone engine 0.8.9 or reinstall the bundled version.'),
        video:tr('等待自检结束。若失败，在视频页重试安装。','Wait for validation, then retry on the video page if needed.'),
        speech:tr('检查 DSH 安装包中的 sherpa-onnx-node。','Check sherpa-onnx-node in the DSH installation.'),
        template:tr('重新安装插件，已有词汇表请保留。','Reinstall the plugin and keep existing workbooks.'),
      }
      async function check(){
        setBusy(true)
        try {
          const r=await fetch('/api/plugin-check/dsh-translate-excel',{cache:'no-store',signal:AbortSignal.timeout(7000)})
          if (!r.ok) throw Error()
          const data=await r.json()
          if (!Array.isArray(data.checks)) throw Error()
          setReport(data)
        }catch{setReport(false)}finally{setBusy(false)}
      }
      const btn={display:'inline-flex',alignItems:'center',justifyContent:'center',gap:6,padding:'6px 10px',border:'1px solid var(--dsw-alias-border-l1)',borderRadius:8,background:'var(--dsw-alias-bg-base)',color:'var(--dsw-alias-label-primary)',font:'inherit',fontSize:13,cursor:'pointer'}
      const muted={color:'var(--dsw-alias-label-secondary)',fontSize:12,lineHeight:1.65,overflowWrap:'anywhere'}
      return h(React.Fragment,null,
        h('span',{className:'panel-utils'},linkHub?h('button',{type:'button',title:'插件工作台','aria-label':'插件工作台',onClick:()=>linkHub.palette(),style:{...btn,padding:6,width:30,height:30,border:0,color:muted.color}},h('svg',{width:17,height:17,viewBox:'0 0 20 20',fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true},...[2,11].flatMap(x=>[2,11].map(y=>h('rect',{key:x+'-'+y,x,y,width:6,height:6,rx:1.5}))))):null,
        h('button',{type:'button',title,'aria-label':title,'aria-haspopup':'dialog',style:{...btn,width:30,height:30,padding:0,flex:'none',border:0,color:muted.color},onClick:()=>{dialog.current.showModal();void check()}},
          h('svg',{width:17,height:17,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round','aria-hidden':true},h('circle',{cx:12,cy:12,r:9}),h('path',{d:'M12 11v5M12 7.5v.2'}))),
        ),
    h('dialog',{ref:dialog,'aria-label':title,className:'panel-health',style:{background:'var(--dsw-alias-bg-base)',color:'var(--dsw-alias-label-primary)',margin:'auto',width:'min(390px,92vw)',maxHeight:'85vh',padding:22,borderRadius:16,border:'1px solid var(--dsw-alias-border-l1)',boxShadow:'0 12px 48px color-mix(in srgb,var(--dsw-alias-label-primary) 13%,transparent)',textAlign:'left',fontSize:14,lineHeight:1.6,overflow:'auto',whiteSpace:'normal'}},
          h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between'}},h('strong',{style:{fontSize:17}},title),h('button',{type:'button',style:btn,onClick:()=>dialog.current.close()},tr('关闭','Close'))),
          h('div',{'aria-live':'polite',style:{margin:'12px 0'}},busy?tr('检查中…','Checking…'):report===false?tr('无法读取状态，请重启 DSH 后重试。','Restart DSH and try again.'):report?h(React.Fragment,null,
            h('p',{style:{...muted,marginBottom:14}},report.id+' '+report.version+' · '+report.system+' '+report.arch+' · Node '+report.node),
            report.checks.map(item=>h('div',{key:item.label,style:{borderTop:'1px solid var(--dsw-alias-border-l1)',padding:'10px 0'}},
              h('div',{style:{display:'flex',justifyContent:'space-between',gap:12}},labels[item.label]||item.label,h('span',{style:{color:item.ok?'var(--dsw-alias-state-success-primary)':'var(--dsw-alias-state-warn-primary)'}},item.ok?tr('通过','OK'):tr('待处理','Check'))),
              !item.ok?h('div',{style:muted},fixes[item.help]):null)),
            h('p',{style:muted},tr('仅检查本机组件与路径。账号、模型调用和网络连接未测试。','Local components and paths only. Accounts, inference and network access are untested.'))):null),
          h(ResourcePanel),h('button',{type:'button',disabled:busy,onClick:check,style:btn},tr('重新检查','Check again'))))
    }
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const API = '/api/translate-excel'
    const NS = 'translateExcel.ui'
    const PANEL_ID = 'translate-excel'
    const RIGHTBAR_TAB_ID = '@local/dsh-translate-excel/rightbar'
    const RIGHTBAR_KIND = 'translate-excel'

    const STRINGS = {
      zh: {
        panel: '翻译',
        rightbarDescription: '中英互译 · AI 校对 · Excel 词汇记录',
        pageTitle: '翻译',
        directionPill: '中 ⇄ EN',
        subtitle: '自动识别中英文，重点词汇写入 Excel。',
        workbookFallback: '项目词汇表',
        workbookConnected: '已连接',
        workbookError: '读取失败',
        refreshWorkbook: '刷新词汇表状态',
        openWorkbook: '在 Excel 中打开',
        openingWorkbook: '正在打开 Excel…',
        openWorkbookFailed: '无法打开 Excel',
        chooseLocation: '保存位置',
        locationDialogTitle: '选择词汇表保存位置',
        locationDialogSubtitle: '后续翻译和补齐音标都会写入这里选择的词汇表。',
        locationCurrentFile: '当前文件',
        locationFolderLabel: '保存文件夹',
        locationFolderPlaceholder: '选择文件夹，或输入完整路径',
        locationChooseFolder: '选择文件夹…',
        locationChoosingFolder: '正在选择…',
        locationFileNameLabel: '文件名',
        locationFileNameHint: '保存为 .xlsx；省略扩展名时会自动补上',
        locationCopyNote: '保存时会复制当前词汇表到新位置，之后的翻译写入新文件；原文件会保留作备份。',
        locationConflictNote: '目标位置已有同名文件。不会覆盖它：可以使用那里已有的词汇表并保留其中内容，或更改名称、位置。',
        locationSave: '保存到这个位置',
        locationSaving: '正在保存…',
        locationCancel: '取消',
        locationUseExisting: '使用已有词汇表',
        locationEditAgain: '更改名称或位置',
        locationClose: '关闭保存位置对话框',
        locationSavedNew: '词汇表已保存到新位置，原文件保留作备份。后续翻译会写入新文件。',
        locationUsedExisting: '已切换到已有词汇表，后续翻译会写入该文件。',
        locationUnchanged: '保存位置没有变化。',
        locationSavedTo: '当前词汇表：',
        locationPickerUnavailable: '当前环境无法打开文件夹选择器，请直接输入文件夹的完整路径。',
        locationPickFailed: '无法打开文件夹选择器，请直接输入文件夹的完整路径。',
        locationDismiss: '知道了',
        loadingState: '正在读取词汇表和翻译记录…',
        stateErrorTitle: '暂时无法读取词汇表',
        retry: '重试',
        loadingButton: '连接中',
        emptyTitle: '输入原文，开始翻译',
        emptySubtitle: '支持中英互译。输入问题时仅翻译原文，译文会逐步显示。',
        examplesTitle: '用示例试译',
        exampleZhLabel: '中文 → English',
        exampleZhText: '量子纠缠是量子信息科学的核心资源。',
        exampleEnLabel: 'English → 中文',
        exampleEnText: 'The new method significantly improves the accuracy of numerical calculations.',
        rulesNote: '单词记入「词汇」，短语与复合词记入「短语」；每条英文词条同时写入美式 IPA 音标，已有词条累加出现次数。',
        vocabSheet: '词汇',
        phraseSheet: '短语',
        conversationLabel: '翻译记录',
        resultEn: '英文译文',
        resultZh: '中文译文',
        copy: '复制译文',
        copied: '已复制',
        copyFailed: '复制失败',
        savedTo: '已写入 Excel',
        noRecords: '本次没有可记录的词汇',
        newTag: '新增',
        updatedTag: '更新',
        liveBadge: '实时',
        streamingLabel: '正在实时生成译文…',
        streamingStatus: '译文正在流式生成，先显示已到达的内容',
        vocabularyPending: '译文已显示 · 正在提取并写入 Excel 词汇…',
        savingExcel: '译文已显示 · 正在写入 Excel 词汇…',
        vocabNotSaved: '译文已显示，但词汇暂未写入 Excel',
        retryVocab: '重试写入词汇',
        retryingVocab: '正在重试写入词汇…',
        backfillPhonetics: '补齐缺失音标',
        backfilling: '正在补齐音标',
        backfillFailed: '补齐音标没有完成',
        proofreadToggle: 'AI 校对',
        proofreadHintOn: 'AI 校对已开启：译文完成后自动检查准确性、语法、术语与表达。',
        proofreadHintOff: '开启 AI 校对：译文完成后自动检查并修订。',
        proofreadingPending: '译文已显示 · AI 正在校对准确性、语法、术语与表达…',
        proofreadingShort: '校对中',
        proofreadPassed: 'AI 校对通过',
        proofreadRevised: 'AI 已校对并修订译文',
        proofreadFailed: 'AI 校对未完成，已保留初译',
        proofreadApplied: '当前显示的是校对后的译文，后续词汇也按此版本提取。',
        proofreadOriginal: '查看 AI 初译',
        proofreadOriginalSnippet: '原文',
        proofreadChangeCount: '处修订',
        modelLabel: '选择翻译与校对模型',
        modelsEmpty: '暂无可用模型',
        translateFailed: '这次翻译没有完成',
        inputLabel: '输入要翻译的中文或英文',
        placeholder: '输入中文或英文，自动翻译并记录词汇…',
        autoDetect: '自动识别 中 / EN',
        send: '翻译',
        sending: '翻译中',
        keyboardHint: 'Enter 发送 · Shift+Enter 换行',
        footerNote: '翻译、AI 校对和词汇提取均使用所选模型；输入会发送给对应的模型服务。',
        'error.EMPTY_INPUT': '请输入要翻译的中文或英文。',
        'error.INPUT_TOO_LONG': '内容超过长度限制，请分段后重试。',
        'error.UNSUPPORTED_LANGUAGE': '未检测到中文或英文，请输入完整的句子。',
        'error.WORKBOOK_MISSING': '找不到项目词汇表，请检查插件配置。',
        'error.WORKBOOK_INVALID': '词汇表格式与预期不一致，暂时无法写入。',
        'error.WORKBOOK_READ_FAILED': '无法读取词汇表，请确认文件可访问。',
        'error.WORKBOOK_WRITE_FAILED': '无法写入词汇表，请关闭占用该文件的 Excel 窗口并确认目录可写后重试。',
        'error.WORKBOOK_CHANGED': '词汇表刚刚被其它程序修改，本次未写入，请重新发送翻译。',
        'error.WORKBOOK_OPEN_FAILED': '无法打开 Excel，请确认系统已安装可打开 .xlsx 文件的应用。',
        'error.INVALID_WORKBOOK_NAME': '请输入有效的 .xlsx 文件名，不要包含路径分隔符或特殊字符。',
        'error.INVALID_SAVE_LOCATION': '保存文件夹不存在或不可用，请重新选择。',
        'error.CONFIG_UNAVAILABLE': '当前 DSH 环境无法保存词汇表位置，请检查插件配置。',
        'error.WORKBOOK_DESTINATION_EXISTS': '目标位置已有同名文件，请确认要如何使用它。',
        'error.WORKBOOK_DESTINATION_INVALID': '目标位置已有同名文件，但它不是可用的翻译词汇表，请更换文件名或保存位置。',
        'error.WORKBOOK_DESTINATION_MISSING': '目标位置的词汇表已不存在，请重新选择保存位置。',
        'error.WORKBOOK_COPY_FAILED': '无法将词汇表复制到所选位置，请确认文件夹可写并且有足够空间。',
        'error.LOCATION_SAVE_FAILED': '无法保存新的词汇表位置。请检查 DSH 插件配置后重试。',
        'error.MODEL_UNAVAILABLE': '所选模型当前不可用，请重新选择模型。',
        'error.MODEL_TIMEOUT': '翻译超时，请稍后重试。',
        'error.MODEL_FAILED': '翻译模型调用失败，请稍后重试。',
        'error.MODEL_BAD_OUTPUT': '模型没有返回可用的结果，请重试。',
        'error.MODEL_TRUNCATED': '译文或词汇过多而被截断，请缩短原文后重试。',
        'error.NETWORK_ERROR': '无法连接本地翻译服务，请确认 DSH 正在运行。',
        'error.INVALID_STREAM': '翻译响应流意外中断，请重试。',
        'error.REQUEST_CANCELLED': '请求已取消。',
        'error.PLUGIN_DISPOSED': '翻译插件已停用，请重新打开翻译页面。',
        'error.HISTORY_UNAVAILABLE': '无法读取翻译历史，暂时不能重试写入词汇。',
        'error.RETRY_NOT_FOUND': '找不到这条翻译记录，可能已被清理。',
        'error.INTERNAL': '插件内部错误，请重试。',
        'error.UNKNOWN': '操作失败，请稍后重试。',
        'proofreadError.MODEL_TIMEOUT': 'AI 校对超时，已保留初译并继续后续处理。',
        'proofreadError.MODEL_FAILED': 'AI 校对模型暂时不可用，已保留初译并继续后续处理。',
        'proofreadError.MODEL_BAD_OUTPUT': 'AI 校对返回的格式无效，已保留初译并继续后续处理。',
        'proofreadError.MODEL_TRUNCATED': 'AI 校对输出被截断，已保留初译并继续后续处理。',
        'proofreadError.MODEL_UNAVAILABLE': '校对模型当前不可用，已保留初译并继续后续处理。',
        'proofreadError.INTERNAL': 'AI 校对遇到内部错误，已保留初译并继续后续处理。',
        'proofreadError.UNKNOWN': 'AI 校对未完成，已保留初译并继续后续处理。',
      },
      en: {
        panel: 'Translate',
        rightbarDescription: 'Chinese ↔ English · AI proofreading · Excel vocabulary',
        pageTitle: 'Translate',
        directionPill: '中 ⇄ EN',
        subtitle: 'Translation only · automatic language detection · vocabulary saved to Excel',
        workbookFallback: 'Project vocabulary',
        workbookConnected: 'Connected',
        workbookError: 'Unavailable',
        refreshWorkbook: 'Refresh workbook status',
        openWorkbook: 'Open in Excel',
        openingWorkbook: 'Opening Excel…',
        openWorkbookFailed: 'Could not open Excel',
        chooseLocation: 'Save location',
        locationDialogTitle: 'Choose a workbook save location',
        locationDialogSubtitle: 'Future translations and IPA backfills will use the workbook at this location.',
        locationCurrentFile: 'Current file',
        locationFolderLabel: 'Save folder',
        locationFolderPlaceholder: 'Choose a folder or enter its full path',
        locationChooseFolder: 'Choose folder…',
        locationChoosingFolder: 'Choosing…',
        locationFileNameLabel: 'File name',
        locationFileNameHint: 'Saved as .xlsx; the extension is added automatically when omitted',
        locationCopyNote: 'Saving copies the current workbook to the new location and sends future translations to the new file. The original stays as a backup.',
        locationConflictNote: 'A file with this name already exists there. It will not be overwritten: you can use that existing workbook and keep its entries, or change the name or location.',
        locationSave: 'Save to this location',
        locationSaving: 'Saving…',
        locationCancel: 'Cancel',
        locationUseExisting: 'Use existing workbook',
        locationEditAgain: 'Change name or location',
        locationClose: 'Close save location dialog',
        locationSavedNew: 'The workbook is saved at the new location and the original was kept as a backup. Future translations will use the new file.',
        locationUsedExisting: 'Now using the existing workbook. Future translations will use that file.',
        locationUnchanged: 'The save location did not change.',
        locationSavedTo: 'Current workbook:',
        locationPickerUnavailable: 'Folder picking is unavailable here. Enter the full folder path instead.',
        locationPickFailed: 'Could not open the folder picker. Enter the full folder path instead.',
        locationDismiss: 'Dismiss',
        loadingState: 'Loading the workbook and translation history…',
        stateErrorTitle: 'Could not read the vocabulary workbook',
        retry: 'Retry',
        loadingButton: 'Connecting',
        emptyTitle: 'Chinese to English. English to Chinese.',
        emptySubtitle: 'Only the text is translated — questions and instructions inside it are never answered or executed. The translation streams in first; key vocabulary is then saved to Excel.',
        examplesTitle: 'Try an example',
        exampleZhLabel: '中文 → English',
        exampleZhText: '量子纠缠是量子信息科学的核心资源。',
        exampleEnLabel: 'English → 中文',
        exampleEnText: 'The new method significantly improves the accuracy of numerical calculations.',
        rulesNote: 'Single words go to 词汇; phrases and compounds go to 短语. Each English entry also gets its American IPA; existing entries get their occurrence count increased.',
        vocabSheet: '词汇',
        phraseSheet: '短语',
        conversationLabel: 'Translation history',
        resultEn: 'English translation',
        resultZh: 'Chinese translation',
        copy: 'Copy',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        savedTo: 'Saved to Excel',
        noRecords: 'No vocabulary was recorded for this translation',
        newTag: 'New',
        updatedTag: 'Updated',
        liveBadge: 'LIVE',
        streamingLabel: 'Streaming translation…',
        streamingStatus: 'Translation is streaming in — showing text as it arrives',
        vocabularyPending: 'Translation shown · extracting and saving vocabulary to Excel…',
        savingExcel: 'Translation shown · writing vocabulary to Excel…',
        vocabNotSaved: 'Translation shown, but vocabulary was not saved to Excel',
        retryVocab: 'Retry vocabulary save',
        retryingVocab: 'Retrying vocabulary save…',
        backfillPhonetics: 'Fill missing IPA',
        backfilling: 'Filling missing IPA',
        backfillFailed: 'Filling missing IPA could not be completed',
        proofreadToggle: 'AI proofread',
        proofreadHintOn: 'AI proofreading is on: translation accuracy, grammar, terminology, and fluency will be checked automatically.',
        proofreadHintOff: 'Turn on AI proofreading to review and revise each translation automatically.',
        proofreadingPending: 'Translation shown · AI is checking accuracy, grammar, terminology, and fluency…',
        proofreadingShort: 'Proofreading',
        proofreadPassed: 'AI proofreading passed',
        proofreadRevised: 'AI proofreading revised the translation',
        proofreadFailed: 'AI proofreading could not finish; the original translation was kept',
        proofreadApplied: 'Showing the proofread translation; vocabulary below is extracted from this version.',
        proofreadOriginal: 'View AI draft',
        proofreadOriginalSnippet: 'Source',
        proofreadChangeCount: 'revisions',
        modelLabel: 'Choose the translation and proofreading model',
        modelsEmpty: 'No models available',
        translateFailed: 'This translation could not be completed',
        inputLabel: 'Enter Chinese or English to translate',
        placeholder: 'Type Chinese or English to translate and record vocabulary…',
        autoDetect: 'Auto detect 中 / EN',
        send: 'Translate',
        sending: 'Translating',
        keyboardHint: 'Enter to send · Shift+Enter for a new line',
        footerNote: 'Translation, AI proofreading, and vocabulary extraction use the selected model; your input is sent to that model service.',
        'error.EMPTY_INPUT': 'Enter Chinese or English to translate.',
        'error.INPUT_TOO_LONG': 'The text is too long. Try a shorter passage.',
        'error.UNSUPPORTED_LANGUAGE': 'No Chinese or English was detected. Enter a complete sentence.',
        'error.WORKBOOK_MISSING': 'The project vocabulary workbook could not be found. Check the plugin configuration.',
        'error.WORKBOOK_INVALID': 'The workbook no longer matches the expected format, so it cannot be updated.',
        'error.WORKBOOK_READ_FAILED': 'The vocabulary workbook could not be read. Check that the file is accessible.',
        'error.WORKBOOK_WRITE_FAILED': 'The workbook could not be saved. Close Excel if it is holding the file, check that the folder is writable, and try again.',
        'error.WORKBOOK_CHANGED': 'The workbook was just changed by another program, so nothing was written. Please send the translation again.',
        'error.WORKBOOK_OPEN_FAILED': 'Could not open Excel. Make sure an application that can open .xlsx files is installed.',
        'error.INVALID_WORKBOOK_NAME': 'Enter a valid .xlsx file name without path separators or special characters.',
        'error.INVALID_SAVE_LOCATION': 'The save folder does not exist or is unavailable. Choose another folder.',
        'error.CONFIG_UNAVAILABLE': 'This DSH environment cannot save the workbook location. Check the plugin configuration.',
        'error.WORKBOOK_DESTINATION_EXISTS': 'A file with this name already exists there. Confirm how you want to use it.',
        'error.WORKBOOK_DESTINATION_INVALID': 'A file with this name already exists there, but it is not a usable translation workbook. Choose another name or location.',
        'error.WORKBOOK_DESTINATION_MISSING': 'The workbook at that location no longer exists. Choose the save location again.',
        'error.WORKBOOK_COPY_FAILED': 'Could not copy the workbook to that location. Check that the folder is writable and has enough free space.',
        'error.LOCATION_SAVE_FAILED': 'Could not save the new workbook location. Check the DSH plugin configuration and try again.',
        'error.MODEL_UNAVAILABLE': 'The selected model is unavailable. Choose another model.',
        'error.MODEL_TIMEOUT': 'The translation timed out. Please try again.',
        'error.MODEL_FAILED': 'The translation model request failed. Please try again.',
        'error.MODEL_BAD_OUTPUT': 'The model did not return a usable result. Please try again.',
        'error.MODEL_TRUNCATED': 'The translation or vocabulary was too long and got cut off. Try a shorter passage.',
        'error.NETWORK_ERROR': 'Could not reach the local translation service. Check that DSH is running.',
        'error.INVALID_STREAM': 'The translation response stream was interrupted. Please try again.',
        'error.REQUEST_CANCELLED': 'The request was cancelled.',
        'error.PLUGIN_DISPOSED': 'The translation plugin was stopped. Reopen the Translate page to try again.',
        'error.HISTORY_UNAVAILABLE': 'Translation history could not be read, so the vocabulary cannot be retried right now.',
        'error.RETRY_NOT_FOUND': 'That translation record could not be found. It may have been cleared.',
        'error.INTERNAL': 'The plugin hit an internal error. Please try again.',
        'error.UNKNOWN': 'The operation failed. Please try again.',
        'proofreadError.MODEL_TIMEOUT': 'AI proofreading timed out. The original translation was kept and processing continues.',
        'proofreadError.MODEL_FAILED': 'The proofreading model is temporarily unavailable. The original translation was kept and processing continues.',
        'proofreadError.MODEL_BAD_OUTPUT': 'AI proofreading returned an invalid format. The original translation was kept and processing continues.',
        'proofreadError.MODEL_TRUNCATED': 'AI proofreading output was truncated. The original translation was kept and processing continues.',
        'proofreadError.MODEL_UNAVAILABLE': 'The proofreading model is unavailable. The original translation was kept and processing continues.',
        'proofreadError.INTERNAL': 'AI proofreading hit an internal error. The original translation was kept and processing continues.',
        'proofreadError.UNKNOWN': 'AI proofreading could not finish. The original translation was kept and processing continues.',
      },
    }

    const MODEL_STORAGE_KEY = 'dsh-translate-excel:v1:selected-model'
    const PROOFREAD_STORAGE_KEY = 'dsh-translate-excel:v1:proofread'
    // Keep these two page preferences in memory. Old versions persisted them
    // in localStorage; move their values out and erase the legacy keys so an
    // uninstall leaves no browser-side plugin data behind.
    const transientSettings = new Map()
    for (const key of [MODEL_STORAGE_KEY, PROOFREAD_STORAGE_KEY]) {
      try {
        const value = window.localStorage.getItem(key)
        if (value !== null) transientSettings.set(key, value)
        window.localStorage.removeItem(key)
      } catch { /* storage can be unavailable in hardened webviews */ }
    }

    function readStoredSetting(key) {
      return transientSettings.has(key) ? transientSettings.get(key) : null
    }

    function writeStoredSetting(key, value) {
      transientSettings.set(key, String(value))
    }

    function listModelOptions(models) {
      const options = []
      const groups = models && Array.isArray(models.groups) ? models.groups : []
      for (const group of groups) {
        if (!group || typeof group.id !== 'string' || !Array.isArray(group.models)) continue
        for (const model of group.models) {
          if (!model || typeof model.id !== 'string') continue
          const providerName = typeof group.name === 'string' && group.name ? group.name : group.id
          const name = typeof model.name === 'string' && model.name ? model.name : model.id
          options.push({
            key: JSON.stringify([group.id, model.id]),
            provider: group.id, model: model.id,
            name, providerName, label: name + ' · ' + providerName,
          })
        }
      }
      return options
    }

    function chooseModelKey(models, preferred) {
      const options = listModelOptions(models)
      if (!options.length) return ''
      if (preferred && options.some(option => option.key === preferred)) return preferred
      const fallback = models && models.default
      if (fallback) {
        const match = options.find(option => option.provider === fallback.provider && option.model === fallback.model)
        if (match) return match.key
      }
      return options[0].key
    }

    function iconBase(size, children, className, strokeWidth) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size || 18, height: size || 18, fill: 'none',
        stroke: 'currentColor', strokeWidth: strokeWidth || 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: false,
        className: className || undefined,
      }, children)
    }

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false,
      },
      h('path', { d: 'M5.3 4.5h7.4a2.2 2.2 0 0 1 2.2 2.2v3.6a2.2 2.2 0 0 1-2.2 2.2H9.3L6 15v-2.5h-.7a2.2 2.2 0 0 1-2.2-2.2V6.7a2.2 2.2 0 0 1 2.2-2.2Z' }),
      h('path', { d: 'M16.3 8.8h1.9a2.3 2.3 0 0 1 2.3 2.3v3.4a2.3 2.3 0 0 1-2.3 2.3h-.6V19l-3.2-2.2h-2.8a2.3 2.3 0 0 1-2.3-2.3v-.7' }),
      h('path', { d: 'M7.2 8.2h4.6m-1.5-1.4 1.6 1.4-1.6 1.4M16.8 13.5h-4.6m1.5-1.4-1.6 1.4 1.6 1.4' }))
    }

    function BrandGlyph({ size = 42 }) {
      return h('svg', { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, focusable: false, style: { display: 'block' } },
        h('rect', { x: 4.5, y: 4.5, width: 19, height: 15, rx: 5, fill: '#2aa69a' }),
        h('path', { d: 'M8.6 17.4 8.6 23.6 14.8 18.5Z', fill: '#209c95' }),
        h('path', { d: 'M31.5 26.8 31.5 32 25.9 28.5Z', fill: '#2d62d5' }),
        h('rect', { x: 12.5, y: 13.6, width: 19.5, height: 15.4, rx: 5, fill: '#2f6bdc', stroke: '#ffffff', strokeWidth: 1.4 }),
        h('path', {
          d: 'M18.2 19.2H27.7M24.9 16.4 27.8 19.2 24.9 22M27.5 23.6H18M20.8 20.8 17.9 23.6 20.8 26.4',
          fill: 'none', stroke: '#ffffff', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        }))
    }

    function RefreshIcon({ size = 16, spinning = false }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M20 11a8.1 8.1 0 0 0-14.7-3.7L4 9' }),
        h('path', { key: 'b', d: 'M4 4v5h5' }),
        h('path', { key: 'c', d: 'M4 13a8.1 8.1 0 0 0 14.7 3.7L20 15' }),
        h('path', { key: 'd', d: 'M20 20v-5h-5' }),
      ], spinning ? 'ta-spin' : undefined, 1.8)
    }

    function SheetIcon({ size = 20 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M6.2 3.5h8.2l3.4 3.4v12.2a1.4 1.4 0 0 1-1.4 1.4H6.2a1.4 1.4 0 0 1-1.4-1.4V4.9a1.4 1.4 0 0 1 1.4-1.4Z' }),
        h('path', { key: 'b', d: 'M14.4 3.5v3.4h3.4M8.3 11h7.4M8.3 14.1h7.4M8.3 17.1h5.4' }),
      ], undefined, 1.65)
    }

    function ArrowUpIcon({ size = 17 }) {
      return iconBase(size, [h('path', { key: 'a', d: 'M12 19V5M6.5 10.5 12 5l5.5 5.5' })], 'ta-send-icon', 2.1)
    }

    function ExternalOpenIcon({ size = 13 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M14 5h5v5M19 5l-8 8' }),
        h('path', { key: 'b', d: 'M11 6H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4' }),
      ], 'ta-open-workbook-mark', 1.8)
    }

    function FolderIcon({ size = 14 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M3.5 7.2V5.8a1.8 1.8 0 0 1 1.8-1.8h4l2 2.2h7.4a1.8 1.8 0 0 1 1.8 1.8v8.2a1.8 1.8 0 0 1-1.8 1.8H5.3a1.8 1.8 0 0 1-1.8-1.8V7.2Z' }),
        h('path', { key: 'b', d: 'M3.5 9.5h17' }),
      ], undefined, 1.7)
    }

    function CloseIcon({ size = 14 }) {
      return iconBase(size, [h('path', { key: 'a', d: 'm6 6 12 12M18 6 6 18' })], undefined, 1.9)
    }

    function ProofreadIcon({ size = 14 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M12 3.2 19 6v5.2c0 4.4-2.8 7.5-7 9.6-4.2-2.1-7-5.2-7-9.6V6l7-2.8Z' }),
        h('path', { key: 'b', d: 'm8.7 11.9 2.2 2.2 4.4-4.5' }),
      ], undefined, 1.8)
    }

    function ChevronDownIcon({ size = 13 }) {
      return iconBase(size, [h('path', { key: 'a', d: 'm6 9 6 6 6-6' })], undefined, 1.9)
    }

    function ArrowRightIcon({ size = 14 }) {
      return iconBase(size, [h('path', { key: 'a', d: 'M4 12h16M14 6l6 6-6 6' })], undefined, 1.9)
    }

    function SwapIcon({ size = 24 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M4 8.5h15M15 4.5l4 4-4 4' }),
        h('path', { key: 'b', d: 'M20 15.5H5M9 11.5l-4 4 4 4' }),
      ], undefined, 1.55)
    }

    function SparkIcon({ size = 13 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'm12 3 1.45 5.55L19 10l-5.55 1.45L12 17l-1.45-5.55L5 10l5.55-1.45L12 3Z' }),
        h('path', { key: 'b', d: 'm19 16 .65 2.35L22 19l-2.35.65L19 22l-.65-2.35L16 19l2.35-.65L19 16Z' }),
      ], undefined, 1.5)
    }

    function CopyIcon({ size = 14 }) {
      return iconBase(size, [
        h('rect', { key: 'a', x: 8, y: 8, width: 11, height: 11, rx: 2 }),
        h('path', { key: 'b', d: 'M16 8V6.5A1.5 1.5 0 0 0 14.5 5h-8A1.5 1.5 0 0 0 5 6.5v8A1.5 1.5 0 0 0 6.5 16H8' }),
      ], undefined, 1.7)
    }

    function CheckIcon({ size = 14, circle = false }) {
      if (circle) {
        return iconBase(size, [
          h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
          h('path', { key: 'b', d: 'm8.2 12.1 2.5 2.5 5.1-5.2' }),
        ], undefined, 1.8)
      }
      return iconBase(size, [h('path', { key: 'a', d: 'm5 12.5 4.2 4.2L19 6.8' })], undefined, 2)
    }

    function AlertIcon({ size = 17 }) {
      return iconBase(size, [
        h('path', { key: 'a', d: 'M10.3 4.5 2.9 17a1.6 1.6 0 0 0 1.4 2.4h15.4a1.6 1.6 0 0 0 1.4-2.4L13.7 4.5a1.95 1.95 0 0 0-3.4 0Z' }),
        h('path', { key: 'b', d: 'M12 9v4.3M12 16.7h.01' }),
      ], undefined, 1.7)
    }

    function InfoIcon({ size = 14 }) {
      return iconBase(size, [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'b', d: 'M12 11v5.2M12 7.8h.01' }),
      ], undefined, 1.8)
    }

    function Spinner({ size = 18 }) {
      return h('svg', {
        className: 'ta-spin', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, focusable: false,
      }, h('circle', { cx: 12, cy: 12, r: 8.5, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, opacity: 0.2 }),
      h('path', { d: 'M20.5 12a8.5 8.5 0 0 0-8.5-8.5', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' }))
    }

    const CSS = `
.ta-root { height:100%; min-height:0; display:flex; flex-direction:column; overflow:hidden; box-sizing:border-box; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:inherit; font-size:14px; line-height:1.6; }
.ta-root *, .ta-root *::before, .ta-root *::after { box-sizing:border-box; }
.ta-root button, .ta-root textarea { font:inherit; }
.ta-root button { color:inherit; }
.ta-root button:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.ta-sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0; }
.ta-header { flex:none; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-base); }
.ta-header-inner { max-width:1040px; margin:0 auto; padding:22px clamp(20px,4vw,42px) 19px; display:flex; align-items:center; justify-content:space-between; gap:16px 24px; flex-wrap:wrap; }
.ta-title-block { display:flex; align-items:center; gap:13px; min-width:0; }
.ta-brand-icon { width:44px; height:44px; flex:none; display:flex; align-items:center; justify-content:center; border-radius:13px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,var(--dsw-alias-border-l1)); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1)); }
.ta-title-line { display:flex; align-items:center; gap:9px; flex-wrap:wrap; }
.ta-title-line h1 { margin:0; font-size:22px; line-height:30px; font-weight:600; letter-spacing:-0.01em; }
.ta-direction-pill { display:inline-flex; align-items:center; height:23px; padding:0 9px; border-radius:999px; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); font-size:11px; line-height:18px; font-weight:600; letter-spacing:0.03em; white-space:nowrap; }
.ta-subtitle { margin:2px 0 0; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:20px; }
.ta-header-actions { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; min-width:0; max-width:100%; }
.ta-root button.ta-location-trigger { flex:none; display:inline-flex; align-items:center; justify-content:center; gap:6px; height:34px; padding:0 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:12px !important; line-height:18px; font-weight:600; white-space:nowrap; cursor:pointer; transition:border-color .15s,color .15s,background .15s; }
.ta-root button.ta-location-trigger:hover:not(:disabled) { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); }
.ta-root button.ta-location-trigger:disabled { opacity:.5; cursor:default; }
.ta-location-trigger svg { flex:none; color:var(--dsw-alias-brand-primary); }
.ta-workbook { display:flex; align-items:center; gap:10px; min-width:0; max-width:100%; padding:7px 7px 7px 11px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); }
.ta-workbook-open { flex:0 1 auto; display:flex; align-items:center; gap:10px; min-width:0; margin:0; padding:0; border:0; border-radius:10px; background:transparent; color:inherit; text-align:left; cursor:pointer; }
.ta-workbook-open:disabled { cursor:default; }
.ta-workbook-open:not(:disabled):hover .ta-workbook-name { color:var(--dsw-alias-brand-primary); text-decoration:underline; text-underline-offset:2px; }
.ta-workbook-open:not(:disabled):hover .ta-workbook-icon { background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent); }
.ta-workbook-open:not(:disabled):hover .ta-workbook-open-mark { color:var(--dsw-alias-brand-primary); opacity:1; }
.ta-workbook-icon { flex:none; display:flex; align-items:center; justify-content:center; width:32px; height:32px; color:var(--dsw-alias-state-success-primary); border-radius:10px; background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent); }
.ta-workbook-info { display:block; min-width:0; }
.ta-workbook-title-row { display:flex; align-items:center; gap:4px; min-width:0; }
.ta-workbook-name { display:block; max-width:290px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; line-height:19px; font-weight:600; }
.ta-workbook-open-mark { flex:none; display:inline-flex; align-items:center; justify-content:center; width:16px; height:19px; color:var(--dsw-alias-label-secondary); opacity:.72; transition:color .15s,opacity .15s; }
.ta-workbook-meta { display:flex; align-items:center; flex-wrap:wrap; gap:2px 6px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:19px; }
.ta-status-dot { flex:none; display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); }
.ta-status-dot.is-ok { background:var(--dsw-alias-state-success-primary); }
.ta-status-dot.is-error { background:var(--dsw-alias-state-error-primary); }
.ta-refresh { flex:none; width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:9px; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; transition:background .15s,color .15s; }
.ta-refresh:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.ta-refresh:disabled { opacity:.48; cursor:default; }
.ta-backfill-button { flex:none; display:inline-flex; align-items:center; gap:5px; height:30px; padding:0 9px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,var(--dsw-alias-border-l1)); border-radius:9px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent); color:var(--dsw-alias-brand-primary); font-size:11.5px !important; line-height:18px; font-weight:600; white-space:nowrap; cursor:pointer; }
.ta-backfill-button:hover:not(:disabled) { background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%,transparent); }
.ta-backfill-button:disabled { opacity:.65; cursor:default; }
.ta-modal-backdrop { position:fixed; inset:0; z-index:10000; display:flex; align-items:center; justify-content:center; padding:20px; background:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent); backdrop-filter:blur(2px); }
.ta-location-dialog { width:min(600px,100%); max-height:calc(100vh - 40px); overflow-y:auto; padding:20px 20px 17px; border:1px solid var(--dsw-alias-border-l2); border-radius:18px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); box-shadow:0 24px 64px color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent); outline:0; animation:ta-enter .16s ease-out both; }
.ta-location-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
.ta-location-heading { display:flex; align-items:flex-start; gap:10px; min-width:0; }
.ta-location-head-icon { flex:none; width:32px; height:32px; display:flex; align-items:center; justify-content:center; border-radius:10px; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); }
.ta-location-heading h2 { margin:0; font-size:17px; line-height:24px; font-weight:600; letter-spacing:-0.01em; }
.ta-location-heading p { margin:3px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:19px; }
.ta-root button.ta-icon-button { flex:none; width:30px; height:30px; display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; border-radius:9px; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; }
.ta-root button.ta-icon-button:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.ta-root button.ta-icon-button:disabled { opacity:.45; cursor:default; }
.ta-location-current { display:flex; flex-direction:column; gap:3px; margin-top:15px; padding:9px 11px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-base); }
.ta-location-current-label { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:17px; font-weight:600; }
.ta-location-current-path { display:block; color:var(--dsw-alias-label-primary); font-family:ui-monospace,"Cascadia Mono",Consolas,monospace; font-size:11.5px; line-height:18px; white-space:normal; overflow-wrap:anywhere; word-break:break-word; }
.ta-location-field { display:flex; flex-direction:column; gap:5px; margin-top:14px; }
.ta-location-label { color:var(--dsw-alias-label-primary); font-size:12px; line-height:18px; font-weight:600; }
.ta-location-folder-row { display:flex; align-items:center; gap:8px; min-width:0; }
.ta-location-folder-row .ta-location-input { flex:1 1 220px; }
.ta-location-input { display:block; width:100%; min-width:0; height:36px; padding:0 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:inherit; font-size:13px !important; line-height:20px; outline:0; transition:border-color .15s,box-shadow .15s; }
.ta-location-input:focus { border-color:var(--dsw-alias-brand-primary); box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent); }
.ta-location-input:disabled { opacity:.65; }
.ta-location-input::placeholder { color:var(--dsw-alias-label-secondary); opacity:.82; }
.ta-location-hint { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:17px; }
.ta-root button.ta-location-secondary, .ta-root button.ta-location-primary { flex:none; display:inline-flex; align-items:center; justify-content:center; gap:6px; height:34px; padding:0 12px; border-radius:10px; font-size:12px !important; line-height:18px; font-weight:600; white-space:nowrap; cursor:pointer; transition:border-color .15s,background .15s,filter .15s; }
.ta-root button.ta-location-secondary { border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); }
.ta-root button.ta-location-secondary:hover:not(:disabled) { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l2)); background:var(--dsw-alias-bg-layer-2); }
.ta-root button.ta-location-primary { border:1px solid transparent; background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.ta-root button.ta-location-primary:hover:not(:disabled) { filter:brightness(1.06); }
.ta-root button.ta-location-secondary:disabled, .ta-root button.ta-location-primary:disabled { opacity:.48; cursor:default; }
.ta-location-error { display:flex; align-items:flex-start; gap:7px; margin-top:13px; padding:9px 11px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 32%,var(--dsw-alias-border-l1)); border-radius:10px; background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,var(--dsw-alias-bg-base)); color:var(--dsw-alias-label-primary); font-size:12px; line-height:19px; }
.ta-location-error > svg { flex:none; margin-top:2px; color:var(--dsw-alias-state-error-primary); }
.ta-location-error > span { flex:1; min-width:0; overflow-wrap:anywhere; }
.ta-location-note { display:flex; align-items:flex-start; gap:7px; margin:14px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:19px; }
.ta-location-note > svg { flex:none; margin-top:2px; color:var(--dsw-alias-brand-primary); }
.ta-location-note > span { flex:1; min-width:0; overflow-wrap:anywhere; }
.ta-location-conflict { display:flex; align-items:flex-start; gap:8px; margin-top:14px; padding:11px 12px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 42%,var(--dsw-alias-border-l1)); border-radius:11px; background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,var(--dsw-alias-bg-base)); color:var(--dsw-alias-label-primary); font-size:12px; line-height:20px; }
.ta-location-conflict-icon { flex:none; display:inline-flex; margin-top:1px; color:var(--dsw-alias-state-warn-primary); }
.ta-location-foot { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-top:17px; padding-top:14px; border-top:1px solid var(--dsw-alias-border-l1); }
.ta-spin { animation:ta-spin .9s linear infinite; }
@keyframes ta-spin { to { transform:rotate(360deg); } }
.ta-body { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-gutter:stable; }
.ta-body-inner { max-width:920px; min-height:100%; margin:0 auto; padding:26px clamp(20px,4vw,42px) 32px; display:flex; flex-direction:column; }
.ta-banner { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:0 0 18px; padding:9px 12px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 32%,var(--dsw-alias-border-l1)); border-radius:10px; background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); font-size:12px; line-height:19px; }
.ta-banner-icon { flex:none; display:inline-flex; color:var(--dsw-alias-state-error-primary); }
.ta-banner-copy { flex:1 1 220px; overflow-wrap:anywhere; }
.ta-banner button { flex:none; height:26px; padding:0 9px; border:1px solid var(--dsw-alias-border-l2); border-radius:7px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-size:12px; cursor:pointer; }
.ta-banner.is-success { border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 34%,var(--dsw-alias-border-l1)); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 6%,var(--dsw-alias-bg-layer-1)); }
.ta-banner.is-success .ta-banner-icon { color:var(--dsw-alias-state-success-primary); }
.ta-messages { display:flex; flex-direction:column; gap:30px; }
.ta-exchange { display:flex; flex-direction:column; gap:13px; min-width:0; animation:ta-enter .22s ease-out both; }
@keyframes ta-enter { from { opacity:0; transform:translateY(5px); } to { opacity:1; transform:translateY(0); } }
.ta-user-row { display:flex; flex-direction:column; align-items:flex-end; gap:5px; min-width:0; }
.ta-user-meta { display:flex; align-items:center; gap:8px; padding-inline:4px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:18px; }
.ta-direction { font-weight:600; letter-spacing:0.02em; }
.ta-user-bubble { max-width:min(84%,690px); padding:11px 16px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,var(--dsw-alias-border-l1)); border-radius:16px 16px 5px 16px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-label-primary); white-space:pre-wrap; overflow-wrap:anywhere; word-break:break-word; font-size:15px; line-height:1.7; }
.ta-assistant-row { display:flex; flex-direction:column; gap:8px; min-width:0; }
.ta-assistant-head { display:flex; align-items:center; gap:7px; min-width:0; padding-inline:3px; font-size:12.5px; line-height:24px; }
.ta-role-icon { flex:none; display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; }
.ta-result-label { color:var(--dsw-alias-label-primary); font-weight:600; }
.ta-result-lang { display:inline-flex; align-items:center; height:19px; padding:0 6px; border-radius:6px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:10.5px; line-height:16px; font-weight:600; }
.ta-copy { margin-left:auto; display:inline-flex; align-items:center; gap:4px; height:28px; padding:0 8px; border:0; border-radius:8px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:12px !important; line-height:18px; cursor:pointer; transition:background .15s,color .15s; }
.ta-copy:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.ta-copy.is-copied { color:var(--dsw-alias-state-success-primary); }
.ta-copy.is-failed { color:var(--dsw-alias-state-error-primary); }
.ta-result-card { min-width:0; padding:19px 22px 18px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px 18px 18px 18px; background:var(--dsw-alias-bg-layer-1); }
.ta-translation { color:var(--dsw-alias-label-primary); font-size:16px; line-height:1.78; white-space:pre-wrap; overflow-wrap:anywhere; word-break:break-word; }
.ta-records-box { margin-top:17px; padding:11px 13px 10px; border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 86%,transparent); border-radius:12px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 3.5%,var(--dsw-alias-bg-base)); }
.ta-saved-line { display:flex; align-items:center; gap:5px 7px; flex-wrap:wrap; margin-bottom:6px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; }
.ta-saved-strong { display:inline-flex; align-items:center; gap:4px; color:var(--dsw-alias-state-success-primary); font-weight:600; }
.ta-saved-file { min-width:0; overflow-wrap:anywhere; }
.ta-record-group + .ta-record-group { margin-top:9px; padding-top:9px; border-top:1px dashed var(--dsw-alias-border-l1); }
.ta-record-heading { display:flex; align-items:center; gap:6px; margin:0 0 3px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; font-weight:600; letter-spacing:0.02em; }
.ta-record-count { display:inline-flex; align-items:center; justify-content:center; min-width:18px; height:18px; padding:0 5px; border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:10.5px; font-weight:500; }
.ta-record-list { list-style:none; display:flex; flex-direction:column; gap:1px; margin:0; padding:0; }
.ta-record-row { display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:2px 12px; padding:4px 0; }
.ta-record-main { flex:1 1 260px; display:flex; align-items:baseline; flex-wrap:wrap; gap:1px 8px; min-width:0; }
.ta-term { color:var(--dsw-alias-label-primary); font-size:13.5px; line-height:22px; font-weight:600; overflow-wrap:anywhere; }
.ta-meaning { color:var(--dsw-alias-label-secondary); font-size:12.5px; line-height:22px; overflow-wrap:anywhere; }
.ta-meaning::before { content:'·'; margin-right:7px; color:var(--dsw-alias-state-idle-primary); }
.ta-phonetic { color:var(--dsw-alias-brand-primary); font-size:12.5px; line-height:22px; overflow-wrap:anywhere; }
.ta-record-stats { flex:none; margin-left:auto; display:inline-flex; align-items:center; gap:5px; white-space:nowrap; font-size:12px; line-height:21px; }
.ta-tag { display:inline-flex; align-items:center; height:20px; padding:0 6px; border-radius:6px; font-size:11px; font-weight:600; line-height:19px; }
.ta-tag.is-new { color:var(--dsw-alias-state-success-primary); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 11%,transparent); }
.ta-tag.is-updated { color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent); }
.ta-delta { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; font-weight:500; }
.ta-records-empty { display:flex; align-items:center; gap:6px; margin-top:15px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; }
.ta-stream-caret { display:inline-block; width:2px; height:1.02em; margin-left:2px; vertical-align:-0.12em; border-radius:1px; background:var(--dsw-alias-brand-primary); animation:ta-caret .9s steps(2,start) infinite; }
@keyframes ta-caret { 0%,45% { opacity:1; } 50%,100% { opacity:.12; } }
.ta-stream-badge { display:inline-flex; align-items:center; gap:5px; height:20px; padding:0 7px; border-radius:999px; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent); font-size:10.5px; font-weight:600; line-height:18px; white-space:nowrap; }
.ta-proofread-pending-badge { margin-left:auto; display:inline-flex; align-items:center; gap:5px; height:20px; padding:0 7px; border-radius:999px; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent); font-size:10.5px; font-weight:600; line-height:18px; white-space:nowrap; }
.ta-stream-dot { width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-brand-primary); animation:ta-pulse 1.15s ease-in-out infinite; }
@keyframes ta-pulse { 0%,100% { opacity:.35; transform:scale(.8); } 50% { opacity:1; transform:scale(1); } }
.ta-stream-status { display:flex; align-items:center; gap:7px; margin-top:12px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; }
.ta-stream-status-icon { flex:none; display:inline-flex; color:var(--dsw-alias-brand-primary); }
.ta-records-progress { display:flex; align-items:center; gap:8px; margin-top:15px; padding:10px 12px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,var(--dsw-alias-border-l1)); border-radius:11px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-base)); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; }
.ta-records-progress-icon { flex:none; display:inline-flex; color:var(--dsw-alias-brand-primary); }
.ta-vocab-warning { display:flex; flex-direction:column; gap:6px; margin-top:16px; padding:12px 14px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,var(--dsw-alias-border-l1)); border-radius:12px; background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 6%,var(--dsw-alias-bg-base)); }
.ta-vocab-warning-head { display:flex; align-items:center; gap:6px; color:var(--dsw-alias-state-warn-primary); font-size:12.5px; line-height:22px; font-weight:600; }
.ta-vocab-warning p { margin:0; color:var(--dsw-alias-label-primary); font-size:12.5px; line-height:1.7; overflow-wrap:anywhere; }
.ta-vocab-warning-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:20px; }
.ta-proofread-note { display:flex; align-items:flex-start; flex-wrap:wrap; gap:4px 7px; margin-top:15px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; }
.ta-proofread-note > svg { flex:none; margin-top:3px; }
.ta-proofread-note.is-passed > svg { color:var(--dsw-alias-state-success-primary); }
.ta-proofread-note.is-failed > svg { color:var(--dsw-alias-state-warn-primary); }
.ta-proofread-note-title { flex:none; color:var(--dsw-alias-label-primary); font-weight:600; }
.ta-proofread-note.is-passed .ta-proofread-note-title { color:var(--dsw-alias-state-success-primary); }
.ta-proofread-note.is-failed .ta-proofread-note-title { color:var(--dsw-alias-state-warn-primary); }
.ta-proofread-note-copy { flex:1 1 180px; min-width:0; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.ta-proofread-card { margin-top:15px; padding:12px 14px 11px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,var(--dsw-alias-border-l1)); border-radius:12px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4.5%,var(--dsw-alias-bg-base)); }
.ta-proofread-head { display:flex; align-items:center; flex-wrap:wrap; gap:6px; color:var(--dsw-alias-brand-primary); font-size:12.5px; line-height:22px; font-weight:600; }
.ta-proofread-head > svg { flex:none; }
.ta-proofread-pill { display:inline-flex; align-items:center; height:19px; padding:0 7px; border-radius:999px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent); color:var(--dsw-alias-brand-primary); font-size:10.5px; line-height:18px; font-weight:600; }
.ta-proofread-summary { margin:5px 0 0; color:var(--dsw-alias-label-primary); font-size:12.5px; line-height:1.7; overflow-wrap:anywhere; }
.ta-proofread-issues { list-style:none; display:flex; flex-direction:column; gap:6px; margin:8px 0 0; padding:0; }
.ta-proofread-issue { padding:7px 9px; border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 86%,transparent); border-radius:9px; background:var(--dsw-alias-bg-base); }
.ta-proofread-change { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 7px; font-size:12.5px; line-height:1.65; overflow-wrap:anywhere; }
.ta-proofread-old { color:var(--dsw-alias-label-secondary); text-decoration:line-through; text-decoration-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,transparent); }
.ta-proofread-arrow { flex:none; color:var(--dsw-alias-label-secondary); }
.ta-proofread-new { color:var(--dsw-alias-label-primary); font-weight:600; }
.ta-proofread-reason { display:block; margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.65; overflow-wrap:anywhere; }
.ta-proofread-foot { margin-top:7px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:18px; }
.ta-proofread-details { margin-top:6px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:19px; }
.ta-proofread-details summary { width:fit-content; color:var(--dsw-alias-brand-primary); cursor:pointer; outline-offset:3px; }
.ta-proofread-original { margin-top:6px; padding:8px 9px; border-left:2px solid var(--dsw-alias-border-l2); border-radius:0 6px 6px 0; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px; line-height:1.7; }
.ta-empty { width:100%; max-width:720px; margin:auto; padding:16px 0 20px; display:flex; flex-direction:column; align-items:center; text-align:center; }
.ta-empty-art { display:flex; align-items:center; justify-content:center; gap:9px; margin-bottom:17px; }
.ta-bubble-zh, .ta-bubble-en { width:62px; height:62px; display:flex; align-items:center; justify-content:center; font-size:24px; line-height:1; font-weight:600; }
.ta-bubble-zh { color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,var(--dsw-alias-bg-layer-1)); border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,var(--dsw-alias-border-l1)); border-radius:21px 21px 7px 21px; }
.ta-bubble-en { color:var(--dsw-alias-state-success-primary); background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,var(--dsw-alias-bg-layer-1)); border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 22%,var(--dsw-alias-border-l1)); border-radius:21px 21px 21px 7px; font-size:20px; letter-spacing:-0.02em; }
.ta-swap-track { display:flex; align-items:center; gap:2px; color:var(--dsw-alias-label-secondary); }
.ta-swap-dot { width:4px; height:4px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); opacity:.65; }
.ta-empty h2 { margin:0; color:var(--dsw-alias-label-primary); font-size:21px; line-height:31px; font-weight:600; letter-spacing:-0.01em; }
.ta-empty-copy { max-width:560px; margin:8px auto 0; color:var(--dsw-alias-label-secondary); font-size:13.5px; line-height:1.75; }
.ta-examples { width:100%; margin-top:23px; text-align:left; }
.ta-examples-label { margin:0 0 8px 2px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:18px; font-weight:600; letter-spacing:0.03em; }
.ta-example-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:11px; }
.ta-example { display:flex; flex-direction:column; align-items:flex-start; gap:6px; width:100%; padding:13px 14px 14px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); text-align:left; cursor:pointer; transition:border-color .15s,background .15s,transform .15s; }
.ta-example:hover { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l1)); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-layer-1)); transform:translateY(-1px); }
.ta-example-top { display:flex; align-items:center; gap:6px; width:100%; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:24px; font-weight:600; }
.ta-lang-dot { display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:8px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); color:var(--dsw-alias-brand-primary); font-size:10.5px; font-weight:700; }
.ta-lang-dot.is-en { background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent); color:var(--dsw-alias-state-success-primary); font-size:9px; }
.ta-example-arrow { margin-left:auto; display:inline-flex; color:var(--dsw-alias-label-secondary); }
.ta-example-text { color:var(--dsw-alias-label-primary); font-size:13.5px; line-height:1.65; }
.ta-rule-note { display:flex; align-items:flex-start; justify-content:center; gap:6px; margin:17px 0 0; padding:0 4px; color:var(--dsw-alias-label-secondary); font-size:11.5px; line-height:1.7; text-align:left; }
.ta-rule-note svg { flex:none; margin-top:2px; }
.ta-center-state { margin:auto; padding:28px 16px; display:flex; flex-direction:column; align-items:center; gap:8px; text-align:center; color:var(--dsw-alias-label-secondary); }
.ta-center-state h2 { margin:3px 0 0; color:var(--dsw-alias-label-primary); font-size:18px; line-height:27px; font-weight:600; }
.ta-center-state p { max-width:520px; margin:0; font-size:13px; line-height:1.75; overflow-wrap:anywhere; }
.ta-state-orb { width:44px; height:44px; display:flex; align-items:center; justify-content:center; border-radius:14px; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,var(--dsw-alias-bg-layer-1)); border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 15%,var(--dsw-alias-border-l1)); }
.ta-state-orb.is-error { color:var(--dsw-alias-state-error-primary); background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--dsw-alias-bg-layer-1)); border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 20%,var(--dsw-alias-border-l1)); }
.ta-primary-button { display:inline-flex; align-items:center; justify-content:center; height:36px; margin-top:6px; padding:0 17px; border:0; border-radius:10px; background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); font-size:13px; font-weight:600; cursor:pointer; }
.ta-loading-card { padding:17px 19px 19px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px 18px 18px 18px; background:var(--dsw-alias-bg-layer-1); }
.ta-loading-top { display:flex; align-items:center; gap:7px; color:var(--dsw-alias-label-secondary); font-size:12.5px; line-height:22px; }
.ta-loading-top strong { color:var(--dsw-alias-label-primary); font-weight:600; }
.ta-loading-spinner { margin-left:auto; display:inline-flex; color:var(--dsw-alias-brand-primary); }
.ta-loading-bars { display:flex; flex-direction:column; gap:8px; margin-top:14px; }
.ta-loading-bar { height:10px; border-radius:6px; background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2) 20%,var(--dsw-alias-border-l1) 45%,var(--dsw-alias-bg-layer-2) 70%); background-size:220% 100%; animation:ta-shimmer 1.45s linear infinite; }
.ta-loading-bar:nth-child(1) { width:95%; }
.ta-loading-bar:nth-child(2) { width:82%; }
.ta-loading-bar:nth-child(3) { width:52%; }
@keyframes ta-shimmer { from { background-position:200% 0; } to { background-position:-200% 0; } }
.ta-error-card { max-width:650px; display:flex; flex-direction:column; gap:8px; padding:14px 16px; border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 34%,var(--dsw-alias-border-l1)); border-radius:6px 16px 16px 16px; background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5.5%,var(--dsw-alias-bg-layer-1)); }
.ta-error-head { display:flex; align-items:center; gap:6px; color:var(--dsw-alias-state-error-primary); font-size:12.5px; line-height:22px; font-weight:600; }
.ta-error-card p { margin:0; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.7; overflow-wrap:anywhere; }
.ta-error-actions { display:flex; align-items:center; gap:9px; margin-top:1px; }
.ta-retry-button { display:inline-flex; align-items:center; justify-content:center; gap:5px; height:31px; padding:0 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:9px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-size:12px; font-weight:600; cursor:pointer; }
.ta-retry-button:hover { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); }
.ta-composer-wrap { flex:none; border-top:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-base); padding:12px clamp(20px,4vw,42px) 13px; }
.ta-composer-inner { max-width:836px; margin:0 auto; }
.ta-composer { padding:11px 11px 8px 16px; border:1px solid var(--dsw-alias-border-l2); border-radius:18px; background:var(--dsw-alias-bg-layer-1); transition:border-color .15s; }
.ta-composer:focus-within { border-color:var(--dsw-alias-brand-primary); }
.ta-textarea { display:block; width:100%; min-height:45px; max-height:180px; resize:none; border:0; outline:0; padding:2px 4px 2px 0; background:transparent; color:var(--dsw-alias-label-primary); font-size:15px !important; line-height:1.65; }
.ta-textarea::placeholder { color:var(--dsw-alias-label-secondary); opacity:.85; }
.ta-textarea:disabled { opacity:.6; cursor:default; }
.ta-composer-bar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:7px 12px; margin-top:5px; }
.ta-composer-info { display:flex; align-items:center; gap:9px; flex-wrap:wrap; min-width:0; }
.ta-auto-badge { display:inline-flex; align-items:center; gap:5px; height:24px; padding:0 8px; border-radius:999px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent); color:var(--dsw-alias-brand-primary); font-size:10.5px; line-height:18px; font-weight:600; }
.ta-key-hint { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:18px; }
.ta-composer-actions { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-left:auto; }
.ta-char-count { color:var(--dsw-alias-label-secondary); font-size:10.5px; line-height:18px; font-variant-numeric:tabular-nums; }
.ta-send { display:inline-flex; align-items:center; justify-content:center; gap:5px; height:35px; padding:0 14px; border:1px solid transparent; border-radius:11px; background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); font-size:12.5px; line-height:20px; font-weight:600; white-space:nowrap; cursor:pointer; transition:opacity .15s,filter .15s; }
.ta-root button.ta-send { color:var(--dsw-alias-bg-base); }
.ta-root .ta-send .ta-send-icon { display:block !important; flex:0 0 auto; width:15px; height:15px; color:var(--dsw-alias-bg-base); stroke:var(--dsw-alias-bg-base); }
.ta-root button.ta-primary-button { color:var(--dsw-alias-bg-base); }
.ta-send:hover:not(:disabled) { filter:brightness(1.06); }
.ta-send:disabled { opacity:.42; cursor:default; }
.ta-proofread-toggle { display:inline-flex; align-items:center; justify-content:center; gap:5px; height:35px; padding:0 10px; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-secondary); font-size:12px !important; line-height:18px; font-weight:600; white-space:nowrap; cursor:pointer; transition:border-color .15s,background .15s,color .15s; }
.ta-proofread-toggle:hover:not(:disabled) { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l2)); color:var(--dsw-alias-label-primary); }
.ta-proofread-toggle.is-active { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l1)); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); color:var(--dsw-alias-brand-primary); }
.ta-proofread-toggle:disabled { opacity:.52; cursor:default; }
.ta-proofread-toggle svg { flex:none; }
.ta-toggle-track { position:relative; flex:none; display:inline-flex; align-items:center; width:25px; height:15px; padding:2px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-bg-layer-2); transition:background .15s,border-color .15s; }
.ta-toggle-thumb { width:9px; height:9px; border-radius:50%; background:var(--dsw-alias-label-secondary); transition:transform .15s,background .15s; }
.ta-proofread-toggle.is-active .ta-toggle-track { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-brand-primary); }
.ta-proofread-toggle.is-active .ta-toggle-thumb { transform:translateX(10px); background:var(--dsw-alias-bg-base); }
.ta-model-picker { position:relative; display:inline-flex; align-items:center; width:240px; max-width:100%; height:35px; min-width:0; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-secondary); transition:border-color .15s; }
.ta-model-picker:hover { border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l2)); }
.ta-model-picker:focus-within { border-color:var(--dsw-alias-brand-primary); outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,transparent); outline-offset:1px; }
.ta-model-icon { position:absolute; left:9px; display:inline-flex; pointer-events:none; color:var(--dsw-alias-brand-primary); }
.ta-model-select { appearance:none; -webkit-appearance:none; width:100%; height:100%; padding:0 26px 0 29px; border:0; border-radius:inherit; outline:0; background:transparent; color:var(--dsw-alias-label-primary); font-family:inherit; font-size:12px !important; line-height:20px; font-weight:600; text-overflow:ellipsis; white-space:nowrap; overflow:hidden; cursor:pointer; }
.ta-model-select:disabled { opacity:.55; cursor:default; }
.ta-model-caret { position:absolute; right:7px; display:inline-flex; pointer-events:none; color:var(--dsw-alias-label-secondary); }
.ta-footnote { margin:8px 2px 0; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:17px; text-align:center; }
@media (max-width:760px) {
  .ta-header-inner { padding-top:18px; padding-bottom:15px; }
  .ta-body-inner { padding-top:22px; padding-bottom:26px; }
  .ta-model-picker { width:220px; }
  .ta-example-grid { grid-template-columns:1fr; }
  .ta-user-bubble { max-width:94%; }
  .ta-result-card { padding:17px 17px 15px; }
  .ta-records-box { padding:10px 11px 9px; }
  .ta-empty h2 { font-size:19px; line-height:28px; }
  .ta-example { padding:12px 13px; }
}
@media (max-width:520px) {
  .ta-header-inner { padding:16px 14px 13px; gap:12px; }
  .ta-brand-icon { width:40px; height:40px; border-radius:12px; }
  .ta-title-line h1 { font-size:20px; }
  .ta-subtitle { font-size:12px; line-height:18px; }
  .ta-header-actions { width:100%; justify-content:flex-start; }
  .ta-workbook { flex:1 1 250px; width:auto; }
  .ta-workbook-name { max-width:220px; }
  .ta-modal-backdrop { padding:12px; }
  .ta-location-dialog { max-height:calc(100vh - 24px); padding:17px 15px 14px; border-radius:16px; }
  .ta-location-folder-row { flex-wrap:wrap; }
  .ta-location-folder-row .ta-location-input { flex-basis:100%; }
  .ta-location-foot button.ta-location-secondary, .ta-location-foot button.ta-location-primary { flex:1 1 auto; }
  .ta-body-inner { padding:20px 14px 24px; }
  .ta-key-hint { display:none; }
  .ta-model-picker { width:165px; }
  .ta-proofread-toggle { padding:0 8px; }
  .ta-composer-wrap { padding:10px 13px 11px; }
  .ta-composer { padding-left:13px; border-radius:16px; }
  .ta-copy span { display:none; }
  .ta-user-bubble { font-size:14px; padding:10px 13px; }
  .ta-translation { font-size:15px; }
  .ta-example-text { font-size:13px; }
  .ta-rule-note { font-size:11px; }
  .ta-result-card { padding:15px 14px 13px; border-radius:5px 15px 15px 15px; }
}
@media (max-width:380px) {
  .ta-composer-actions { gap:6px; }
  .ta-proofread-toggle { padding:0 7px; gap:4px; }
  .ta-toggle-track { width:22px; }
  .ta-toggle-thumb { width:8px; height:8px; }
  .ta-proofread-toggle.is-active .ta-toggle-thumb { transform:translateX(8px); }
  .ta-model-picker { width:110px; }
  .ta-model-select { padding:0 21px 0 25px; font-size:11.5px !important; }
  .ta-model-icon { left:7px; }
  .ta-model-caret { right:5px; }
  .ta-send { padding:0 10px; gap:4px; }
}
@media (prefers-reduced-motion:reduce) {
  .ta-root *, .ta-root *::before, .ta-root *::after { animation:none !important; transition:none !important; scroll-behavior:auto !important; }
}

/* DSH workspace layout. All sizing follows the panel, including rightbar mode. */
.ta-root {container-type:inline-size;container-name:ta; --gutter:clamp(16px,4cqi,44px);font-size:13px;line-height:1.55}
.ta-root .ta-header {padding:24px var(--gutter) 14px;border:0}
.ta-root .ta-header-inner {max-width:1040px;margin-inline:auto;gap:12px;flex-wrap:wrap}
.ta-root .ta-brand-icon {display:none}
.ta-root .ta-title-block h1,.ta-root .ta-title-block h2 {font-size:20px;font-weight:600;line-height:28px;margin:0;letter-spacing:0}
.ta-root .ta-title-block p {font-size:13px;line-height:20px;white-space:normal;margin-top:4px;color:var(--dsw-alias-label-secondary)}
.ta-root .ta-body-inner {width:100%;max-width:calc(1040px + 2 * var(--gutter));margin-inline:auto;padding:12px var(--gutter) 36px}
.ta-root .ta-card {border-radius:12px;box-shadow:none;background:var(--dsw-alias-bg-base)}
.ta-root .ta-btn {font-weight:500;font-size:13px;border-radius:8px;min-height:32px;box-shadow:none}
.ta-root .ta-input {border-radius:8px;font-size:13px}
.ta-root :is(summary,button,a,input,textarea,select):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ta-root summary{cursor:pointer;font-weight:500;color:var(--dsw-alias-label-secondary)}
.ta-root summary:hover{color:var(--dsw-alias-label-primary)}
@container ta (max-width:600px){
 .ta-root .ta-header{padding:16px 16px 8px}
 .ta-root .ta-header-inner{gap:8px;align-items:flex-start}
 .ta-root .ta-title-block{min-width:min(100%,220px)}
 .ta-root .ta-title-block h1,.ta-root .ta-title-block h2{font-size:18px}
 .ta-root .ta-body-inner{padding:10px 16px 24px}
}

.ta-root .ta-header-inner{padding:0}
.ta-root .ta-empty{max-width:760px;align-items:flex-start;text-align:left;padding:20px 0}
.ta-root .ta-empty-art{display:none}
.ta-root .ta-empty h2{font-size:20px;font-weight:600;line-height:28px}
.ta-root .ta-empty-copy{margin:6px 0 0;font-size:13px}
.ta-root .ta-examples{width:100%;margin-top:26px}
.ta-root .ta-example-grid{gap:14px}
.ta-root .ta-example{padding:16px;border-radius:12px;box-shadow:none;min-width:0}
.ta-root .ta-example:hover{transform:none;background:var(--dsw-alias-bg-layer-1)}
.ta-root .ta-example-text{font-size:14px;line-height:1.65;overflow-wrap:anywhere}
.ta-root .ta-rule-note{justify-content:flex-start;padding:0;font-size:12px}
.ta-root .ta-composer-inner{max-width:760px}
.ta-root .ta-composer{border-radius:16px;box-shadow:none;padding:14px}
.ta-root .ta-workbook{box-shadow:none;border-radius:9px}
.ta-root .ta-composer-bar,.ta-root .ta-composer-actions{flex-wrap:wrap}
@container ta (max-width:650px){.ta-root .ta-example-grid{grid-template-columns:1fr}.ta-root .ta-header-actions{width:100%;justify-content:flex-start;flex-wrap:wrap}.ta-root .ta-workbook{min-width:0;max-width:100%}.ta-root .ta-empty{padding:8px 0}.ta-root .ta-key-hint{display:none}.ta-root .ta-composer-actions{gap:6px}.ta-root .ta-composer-wrap{padding:10px 14px}.ta-root .ta-model-picker{min-width:0}}

/* Panel rhythm uses DSH theme tokens throughout. */
.ta-root {
  font-variant-numeric:tabular-nums;
}
.ta-root .panel-utils{display:inline-flex;align-items:center;gap:1px;flex:none;padding:2px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base))}
.ta-root .panel-utils>button{background:transparent!important;border-radius:8px!important}
.ta-root .panel-utils>button:hover{color:var(--dsw-alias-label-primary)!important;background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,var(--dsw-alias-bg-base))!important}
.ta-root .panel-health{width:min(448px,92vw)!important;max-height:85dvh;overflow:auto;line-height:1.55;overflow-wrap:anywhere;font-size:13px}
.ta-root .panel-health::backdrop{background:color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent)}
.ta-root .panel-health>div:first-child{padding-bottom:10px}
.ta-root .panel-health>div[aria-live] p:first-child{background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base));padding:9px 12px;border-radius:8px}
.ta-root .panel-health details{padding-block:8px}
.ta-root .panel-health button:not(:disabled):hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,var(--dsw-alias-bg-base))!important}
.ta-root .panel-health input{max-width:100%;min-width:0}
.ta-root :where(h1,h2,h3){text-wrap:balance;overflow-wrap:anywhere}
.ta-root :where(button,input,textarea,select,a,summary):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ta-root :where(input[type=text],input[type=password],input[type=search],textarea,select):enabled:hover{border-color:var(--dsw-alias-border-l2)}
.ta-root :where(input,textarea,select){accent-color:var(--dsw-alias-label-primary)}
.ta-root summary::marker{color:var(--dsw-alias-label-secondary);font-size:.85em}
@media (prefers-reduced-motion:no-preference){
  .ta-root :where(button,a,input,textarea,select,summary){transition:background-color .14s,border-color .14s,box-shadow .14s,color .14s}
}
.ta-root .ta-tools{box-sizing:border-box;flex:none;width:calc(100% - 2 * var(--gutter));max-width:1040px;margin:2px auto 10px;max-height:40%;overflow:auto;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base));padding:10px 14px}
.ta-root .ta-tools summary{font-size:13px;color:inherit}
.ta-root .ta-tools[open]>summary{padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:12px}
.ta-root .ta-tools textarea{box-sizing:border-box;display:block;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base);font:inherit;color:inherit;resize:vertical;padding:10px 12px;margin-block:8px}
.ta-root .ta-tools input{max-width:100%;color:var(--dsw-alias-label-secondary)}
.ta-root .ta-tools button,.ta-root .ta-tools input::file-selector-button{margin:3px 6px 3px 0;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;min-height:30px;font:inherit;padding:4px 10px;cursor:pointer}
.ta-root .ta-tools button:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,var(--dsw-alias-bg-base))}
.ta-root .ta-example{border-radius:12px;padding:17px;line-height:1.65}
.ta-root .ta-example:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base));transform:none}
.ta-root .ta-example-grid{gap:12px}
.ta-root .ta-example-text{font-size:14px;line-height:1.7}
.ta-root .ta-direction-pill{background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base));font-size:12px;border-radius:7px;padding:3px 8px}
.ta-root .ta-workbook{border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base))}
.ta-root .ta-header-actions{gap:10px}
.ta-root .ta-composer:focus-within{border-color:var(--dsw-alias-border-l2);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,var(--dsw-alias-bg-base))}
@container ta (max-width:600px){.ta-root .ta-tools{width:calc(100% - 32px)}.ta-root .ta-header-actions{flex-wrap:wrap;gap:6px}}

`

    function localizedError(error, t) {
      const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN'
      const mapped = t('error.' + code)
      if (mapped && mapped !== 'error.' + code) return mapped
      if (error && typeof error.message === 'string' && error.message.trim()) return error.message
      return t('error.UNKNOWN')
    }

    function localizedProofreadError(error, t) {
      const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN'
      const mapped = t('proofreadError.' + code)
      if (mapped && mapped !== 'proofreadError.' + code) return mapped
      return t('proofreadError.UNKNOWN')
    }

    function makeRemoteError(info, status) {
      const details = info && typeof info === 'object' ? info : {}
      const error = new Error(details.message || ('HTTP ' + status))
      error.code = details.code || ('HTTP_' + status)
      error.status = status
      return error
    }

    async function requestJson(path, options) {
      let response
      try {
        response = await fetch(path, {
          credentials: 'same-origin',
          cache: 'no-store',
          ...(options || {}),
          headers: {
            accept: 'application/json',
            ...(options && options.body ? { 'content-type': 'application/json' } : {}),
            ...(options && options.headers ? options.headers : {}),
          },
        })
      } catch (cause) {
        const error = new Error('Network request failed')
        error.code = 'NETWORK_ERROR'
        error.cause = cause
        throw error
      }
      let payload
      try { payload = await response.json() } catch { payload = undefined }
      if (!response.ok || !payload || payload.ok === false) {
        const info = payload && payload.error ? payload.error : {}
        throw makeRemoteError(info, response.status)
      }
      return payload
    }

    function snapshotFromState(payload) {
      return {
        workbookName: payload.workbook.name,
        workbookPath: typeof payload.workbook.path === 'string' ? payload.workbook.path : '',
        canRelocate: payload.workbook.canRelocate === true,
        stats: payload.workbook.stats,
        missingPhonetics: payload.workbook.missingPhonetics,
        updatedAt: payload.workbook.updatedAt,
        recoveryRequired:payload.recoveryRequired,
        maxChars: payload.limits.maxTextChars,
        models: payload.models,
        history: payload.history,
      }
    }

    function directoryOfFile(filePath) {
      const value = typeof filePath === 'string' ? filePath : ''
      const cut = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
      if (cut < 0) return ''
      if (cut === 0) return value[0]
      if (cut === 2 && value[1] === ':') return value.slice(0, 3)
      return value.slice(0, cut)
    }

    async function consumeNdjson(response, onEvent) {
      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      if (!contentType.includes('application/x-ndjson') || !response.body || typeof response.body.getReader !== 'function') {
        throw makeRemoteError({ code: 'INVALID_STREAM', message: '' }, response.status)
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const consume = async (line) => {
        if (!line.trim()) return
        let event
        try { event = JSON.parse(line) } catch { throw makeRemoteError({ code: 'INVALID_STREAM', message: '' }, 502) }
        await onEvent(event)
      }
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let newline
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline)
            buffer = buffer.slice(newline + 1)
            await consume(line)
          }
        }
        buffer += decoder.decode()
        if (buffer.trim()) await consume(buffer)
      } catch (error) {
        if (error && typeof error.code === 'string') throw error
        const wrapped = new Error('Translation stream interrupted')
        wrapped.code = error && error.name === 'AbortError' ? 'REQUEST_CANCELLED' : 'NETWORK_ERROR'
        wrapped.cause = error
        throw wrapped
      } finally {
        try { reader.releaseLock() } catch { /* reader already released */ }
      }
    }

    async function postNdjson(path, body, onEvent) {
      let response
      try {
        response = await fetch(path, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/x-ndjson',...(body?.batchId?{'x-dsh-batch':body.batchId}:{}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
      } catch (cause) {
        const error = new Error('Network request failed')
        error.code = 'NETWORK_ERROR'
        error.cause = cause
        throw error
      }
      if (!response.ok) {
        let payload
        try { payload = await response.json() } catch { payload = undefined }
        throw makeRemoteError(payload && payload.error, response.status)
      }
      await consumeNdjson(response, onEvent)
    }

    /** POST /translate and deliver newline-delimited JSON events as they arrive. */
    function streamTranslation(text, options, onEvent) {
      const settings = options || {}
      const body = { text }
      body.batchId=settings.batchId;body.terms=settings.terms||''
      if (settings.proofreading) body.proofreading = true
      if (settings.model && settings.model.provider && settings.model.model) body.model = settings.model
      return postNdjson(API + '/translate', body, onEvent)
    }

    function formatNumber(value, lang) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US') : '—'
    }

    function formatTime(iso, lang) {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const now = new Date()
      const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
      const options = sameDay
        ? { hour: '2-digit', minute: '2-digit' }
        : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      try { return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', options).format(date) }
      catch { return date.toLocaleString() }
    }

    function directionLabel(entry, t) {
      return entry.sourceLang === 'zh' && entry.targetLang === 'en' ? t('exampleZhLabel') : t('exampleEnLabel')
    }

    function detectDirectionForPending(text) {
      const han = (text.match(/\p{Script=Han}/gu) || []).length
      const latin = (text.match(/[A-Za-z]/g) || []).length
      if (han === 0 && latin === 0) return null
      return han > 0 && (latin === 0 || han * 4 >= latin)
        ? { sourceLang: 'zh', targetLang: 'en' }
        : { sourceLang: 'en', targetLang: 'zh' }
    }

    function CopyButton({ text, t }) {
      const [state, setState] = useState('idle')
      const timer = useRef(null)
      useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
      const copy = async () => {
        try {
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable')
          await navigator.clipboard.writeText(text)
          setState('copied')
        } catch {
          setState('failed')
        }
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setState('idle'), 1800)
      }
      const label = state === 'copied' ? t('copied') : state === 'failed' ? t('copyFailed') : t('copy')
      const className = 'ta-copy' + (state === 'copied' ? ' is-copied' : state === 'failed' ? ' is-failed' : '')
      return h(React.Fragment, null,
        h('button', { type: 'button', className, onClick: copy, title: label, 'aria-label': label },
          state === 'copied' ? h(CheckIcon, { size: 14 }) : h(CopyIcon, { size: 14 }),
          h('span', null, label)),
        h('span', { className: 'ta-sr-only', role: 'status', 'aria-live': 'polite' },
          state === 'copied' ? t('copied') : state === 'failed' ? t('copyFailed') : ''))
    }

    function RecordGroups({ entry, lang, t }) {
      const records = Array.isArray(entry.records) ? entry.records : []
      if (!records.length) {
        return h('div', { className: 'ta-records-empty' }, h(InfoIcon, { size: 14 }), h('span', null, t('noRecords')))
      }
      const vocabulary = records.filter(record => record.sheet === 'vocabulary')
      const phrases = records.filter(record => record.sheet === 'phrases')
      return h('div', { className: 'ta-records-box' },
        h('div', { className: 'ta-saved-line' },
          h('span', { className: 'ta-saved-strong' }, h(CheckIcon, { size: 13, circle: true }), t('savedTo')),
          h('span', { className: 'ta-saved-file' }, entry.workbook || '英语词汇表.xlsx')),
        h(RecordList, { kind: 'vocabulary', records: vocabulary, lang, t }),
        h(RecordList, { kind: 'phrases', records: phrases, lang, t }))
    }

    function RecordList({ kind, records, lang, t }) {
      if (!records.length) return null
      const rows = records.map((record, index) => {
        const isNew = record.status === 'new'
        const delta = isNew
          ? '+' + formatNumber(record.after, lang)
          : formatNumber(record.before, lang) + ' → ' + formatNumber(record.after, lang)
        return h('li', { className: 'ta-record-row', key: (record.term || 'record') + ':' + index },
          h('span', { className: 'ta-record-main' },
            h('span', { className: 'ta-term', lang: 'en' }, record.term),
            record.phonetic ? h('span', { className: 'ta-phonetic', lang: 'en' }, record.phonetic) : null,
            h('span', { className: 'ta-meaning', lang: 'zh-CN' }, record.meaning)),
          h('span', { className: 'ta-record-stats' },
            h('span', { className: 'ta-tag ' + (isNew ? 'is-new' : 'is-updated') }, isNew ? t('newTag') : t('updatedTag')),
            h('span', { className: 'ta-delta' }, delta)))
      })
      return h('div', { className: 'ta-record-group' },
        h('div', { className: 'ta-record-heading' },
          h('span', null, kind === 'vocabulary' ? t('vocabSheet') : t('phraseSheet')),
          h('span', { className: 'ta-record-count' }, String(records.length))),
        h('ul', { className: 'ta-record-list' }, rows))
    }

    function UserMessage({ text, meta, lang }) {
      const hasMeta = Boolean(meta && (meta.direction || meta.time))
      return h('div', { className: 'ta-user-row' },
        hasMeta ? h('div', { className: 'ta-user-meta' },
          meta.direction ? h('span', { className: 'ta-direction' }, meta.direction) : null,
          meta.time ? h('span', null, meta.time) : null) : null,
        h('div', { className: 'ta-user-bubble', lang: lang || undefined }, text))
    }

    function ProofreadingNotice({ result, t, targetLang }) {
      if (!result) return null
      const lang = targetLang === 'zh' ? 'zh-CN' : 'en'
      if (result.status === 'failed') {
        return h('div', { className: 'ta-proofread-note is-failed', role: 'status' },
          h(AlertIcon, { size: 14 }),
          h('span', { className: 'ta-proofread-note-title' }, t('proofreadFailed')),
          h('span', { className: 'ta-proofread-note-copy', role: 'alert' }, localizedProofreadError(result.error, t)))
      }
      if (result.status === 'passed') {
        return h('div', { className: 'ta-proofread-note is-passed', role: 'status' },
          h(CheckIcon, { size: 15, circle: true }),
          h('span', { className: 'ta-proofread-note-title' }, t('proofreadPassed')),
          result.summary ? h('span', { className: 'ta-proofread-note-copy', lang: 'zh-CN' }, result.summary) : null)
      }
      const issues = Array.isArray(result.issues) ? result.issues : []
      return h('div', { className: 'ta-proofread-card', role: 'group', 'aria-label': t('proofreadRevised') },
        h('div', { className: 'ta-proofread-head' },
          h(ProofreadIcon, { size: 15 }),
          h('span', null, t('proofreadRevised')),
          issues.length ? h('span', { className: 'ta-proofread-pill' }, issues.length + ' ' + t('proofreadChangeCount')) : null),
        result.summary ? h('p', { className: 'ta-proofread-summary', lang: 'zh-CN' }, result.summary) : null,
        issues.length ? h('ul', { className: 'ta-proofread-issues' },
          issues.map((issue, index) => h('li', { className: 'ta-proofread-issue', key: index },
            h('div', { className: 'ta-proofread-change' },
              issue.draft ? h('span', { className: 'ta-proofread-old', lang }, issue.draft) : null,
              issue.draft && issue.suggestion ? h('span', { className: 'ta-proofread-arrow', 'aria-hidden': true }, '→') : null,
              issue.suggestion ? h('span', { className: 'ta-proofread-new', lang }, issue.suggestion) : null),
            h('span', { className: 'ta-proofread-reason' },
              issue.original ? t('proofreadOriginalSnippet') + ': ' + issue.original + ' · ' : '',
              issue.reason)))) : null,
        h('div', { className: 'ta-proofread-foot' }, t('proofreadApplied')),
        result.originalTranslation && result.originalTranslation !== result.revisedTranslation
          ? h('details', { className: 'ta-proofread-details' },
            h('summary', null, t('proofreadOriginal')),
            h('div', { className: 'ta-proofread-original', lang }, result.originalTranslation))
          : null)
    }

    function VocabWarning({ entry, retry, t }) {
      const retrying = retry.retryingId === entry.id
      const warning = retry.errorId === entry.id && retry.error ? retry.error : entry.vocabError
      return h('div', { className: 'ta-vocab-warning', role: 'group', 'aria-label': t('vocabNotSaved') },
        h('div', { className: 'ta-vocab-warning-head' }, h(AlertIcon, { size: 16 }), h('span', null, t('vocabNotSaved'))),
        h('p', { role: warning ? 'alert' : undefined }, localizedError(warning, t)),
        h('div', { className: 'ta-vocab-warning-actions' },
          h('button', {
            type: 'button', className: 'ta-retry-button', onClick: () => retry.onRetry(entry.id),
            disabled: retrying || retry.busy,
          }, retrying ? h(Spinner, { size: 13 }) : h(RefreshIcon, { size: 13 }), retrying ? t('retryingVocab') : t('retryVocab'))))
    }

    function ConversationEntry({ entry, lang, t, retry }) {
      const vocabFailed = entry.vocabStatus === 'failed'
      return h('article', { className: 'ta-exchange',style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:14} },
        h(UserMessage, {
          text: entry.input,
          lang: entry.targetLang === 'en' ? 'zh-CN' : 'en',
          meta: { direction: directionLabel(entry, t), time: formatTime(entry.createdAt, lang) },
        }),
        h('div', { className: 'ta-assistant-row' },
          h('div', { className: 'ta-assistant-head' },
            h('span', { className: 'ta-role-icon' }, h(BrandGlyph, { size: 24 })),
            h('span', { className: 'ta-result-label' }, entry.targetLang === 'en' ? t('resultEn') : t('resultZh')),
            h('span', { className: 'ta-result-lang' }, entry.targetLang === 'en' ? 'EN' : '中文'),
            h(CopyButton, { text: entry.translation, t })),
          h('div', { className: 'ta-result-card' },
            h('div', { className: 'ta-translation', lang: entry.targetLang === 'zh' ? 'zh-CN' : 'en' }, entry.translation),
            entry.proofreading ? h(ProofreadingNotice, { result: entry.proofreading, t, targetLang: entry.targetLang }) : null,
            vocabFailed
              ? h(VocabWarning, { entry, retry, t })
              : h(RecordGroups, { entry, lang, t }))))
    }

    function StreamingExchange({ stream, t }) {
      const direction = stream.sourceLang
        ? { sourceLang: stream.sourceLang, targetLang: stream.targetLang }
        : detectDirectionForPending(stream.text)
      const label = direction ? (direction.sourceLang === 'zh' ? t('exampleZhLabel') : t('exampleEnLabel')) : null
      const hasText = stream.translation.length > 0
      const targetEn = direction && direction.targetLang === 'en'
      const translating = stream.phase === 'translating'
      const checking = stream.phase === 'proofreading'
      return h('article', { className: 'ta-exchange' + (hasText ? '' : ' ta-exchange-pending'), 'aria-label': translating ? t('streamingLabel') : checking ? t('proofreadingPending') : t('vocabularyPending') },
        h(UserMessage, {
          text: stream.text,
          lang: direction ? (direction.sourceLang === 'zh' ? 'zh-CN' : 'en') : undefined,
          meta: { direction: label },
        }),
        h('div', { className: 'ta-assistant-row' },
          h('div', { className: 'ta-assistant-head' },
            h('span', { className: 'ta-role-icon' }, h(BrandGlyph, { size: 24 })),
            h('span', { className: 'ta-result-label' }, targetEn ? t('resultEn') : t('resultZh')),
            h('span', { className: 'ta-result-lang' }, targetEn ? 'EN' : '中文'),
            translating
              ? h('span', { className: 'ta-stream-badge' }, h('span', { className: 'ta-stream-dot', 'aria-hidden': true }), t('liveBadge'))
              : checking
                ? h('span', { className: 'ta-proofread-pending-badge', role: 'status' }, h(Spinner, { size: 13 }), t('proofreadingShort'))
                : h(CopyButton, { text: stream.translation, t })),
          h('div', { className: 'ta-result-card', 'aria-busy': translating || checking },
            hasText
              ? h(React.Fragment, null,
                h('div', { className: 'ta-translation', lang: targetEn ? 'en' : 'zh-CN' },
                  stream.translation,
                  translating ? h('span', { className: 'ta-stream-caret', 'aria-hidden': true }) : null),
                translating
                  ? h('div', { className: 'ta-stream-status', role: 'status', 'aria-live': 'polite' },
                    h('span', { className: 'ta-stream-status-icon' }, h(Spinner, { size: 14 })),
                    h('span', null, t('streamingStatus')))
                  : h(React.Fragment, null,
                    stream.proofreading ? h(ProofreadingNotice, { result: stream.proofreading, t, targetLang: direction && direction.targetLang }) : null,
                    h('div', { className: 'ta-records-progress', role: 'status', 'aria-live': 'polite' },
                      h('span', { className: 'ta-records-progress-icon' }, h(Spinner, { size: 15 })),
                      h('span', null, checking ? t('proofreadingPending') : stream.phase === 'saving' ? t('savingExcel') : t('vocabularyPending')))))
              : h(React.Fragment, null,
                h('div', { className: 'ta-loading-top', role: 'status', 'aria-live': 'polite' },
                  h('span', null, t('streamingLabel')),
                  h('span', { className: 'ta-loading-spinner' }, h(Spinner, { size: 17 }))),
                h('div', { className: 'ta-loading-bars', 'aria-hidden': true },
                  h('div', { className: 'ta-loading-bar' }),
                  h('div', { className: 'ta-loading-bar' }),
                  h('div', { className: 'ta-loading-bar' }))))))
    }

    function FailedExchange({ failure, t, lang, onRetry }) {
      const direction = detectDirectionForPending(failure.text)
      return h('div', { className: 'ta-exchange' },
        h(UserMessage, {
          text: failure.text,
          lang: direction ? (direction.sourceLang === 'zh' ? 'zh-CN' : 'en') : undefined,
          meta: { direction: direction ? (direction.sourceLang === 'zh' ? t('exampleZhLabel') : t('exampleEnLabel')) : null },
        }),
        h('div', { className: 'ta-error-card', role: 'alert' },
          h('div', { className: 'ta-error-head' }, h(AlertIcon, { size: 16 }), h('span', null, t('translateFailed'))),
          h('p', null, localizedError(failure.error, t)),
          h('div', { className: 'ta-error-actions' },
            h('button', { type: 'button', className: 'ta-retry-button', onClick: onRetry },
              h(RefreshIcon, { size: 13 }), t('retry')))))
    }

    function WorkbookStatus({ snapshot, loading, error, refreshing, busy, backfill, opening, t, lang, onRefresh, onBackfill, onOpen }) {
      const name = snapshot && snapshot.workbookName ? snapshot.workbookName : t('workbookFallback')
      const stats = snapshot && snapshot.stats ? snapshot.stats : null
      const missingPhonetics = snapshot && typeof snapshot.missingPhonetics === 'number' ? snapshot.missingPhonetics : 0
      const filling = backfill && backfill.running
      let meta
      let statusLabel
      if (loading) {
        statusLabel = t('loadingState')
        meta = h(React.Fragment, null,
          h('span', { className: 'ta-status-dot' }), h('span', null, t('loadingState')))
      } else if (error) {
        statusLabel = t('workbookError')
        meta = h(React.Fragment, null,
          h('span', { className: 'ta-status-dot is-error' }), h('span', null, t('workbookError')))
      } else if (stats) {
        statusLabel = t('workbookConnected')
        meta = h(React.Fragment, null,
          h('span', { className: 'ta-status-dot is-ok' }),
          h('span', null, t('workbookConnected') + ' · ' + t('vocabSheet') + ' ' + formatNumber(stats.vocabulary && stats.vocabulary.count, lang) + ' · ' + t('phraseSheet') + ' ' + formatNumber(stats.phrases && stats.phrases.count, lang)))
      } else {
        statusLabel = t('loadingState')
        meta = h(React.Fragment, null, h('span', { className: 'ta-status-dot' }), h('span', null, t('loadingState')))
      }
      const openLabel = opening ? t('openingWorkbook') : t('openWorkbook')
      return h('div', { className: 'ta-workbook', role: 'group', 'aria-label': name + ' — ' + statusLabel },
        h('button', {
          type: 'button', className: 'ta-workbook-open', onClick: onOpen,
          disabled: opening || loading || !snapshot, title: openLabel,
          'aria-label': openLabel + ' ' + name, 'aria-busy': opening || undefined,
        },
          h('span', { className: 'ta-workbook-icon' }, h(SheetIcon, { size: 19 })),
          h('span', { className: 'ta-workbook-info' },
            h('span', { className: 'ta-workbook-title-row' },
              h('span', { className: 'ta-workbook-name', title: name }, name),
              h('span', { className: 'ta-workbook-open-mark', 'aria-hidden': true },
                opening ? h(Spinner, { size: 13 }) : h(ExternalOpenIcon, { size: 13 }))),
            h('span', { className: 'ta-workbook-meta' }, meta))),
        (missingPhonetics > 0 || filling) ? h('button', {
          type: 'button', className: 'ta-backfill-button', onClick: onBackfill,
          disabled: Boolean(busy) || loading || refreshing,
          title: filling ? t('backfilling') + ' ' + backfill.done + '/' + backfill.total : t('backfillPhonetics'),
        }, filling ? h(Spinner, { size: 13 }) : h(SparkIcon, { size: 13 }),
          filling
            ? t('backfilling') + ' ' + backfill.done + '/' + backfill.total
            : t('backfillPhonetics') + ' ' + missingPhonetics) : null,
        h('button', {
          type: 'button', className: 'ta-refresh', title: t('refreshWorkbook'), 'aria-label': t('refreshWorkbook'),
          onClick: onRefresh, disabled: refreshing || loading || Boolean(busy),
        }, h(RefreshIcon, { size: 16, spinning: refreshing })))
    }

    function SaveLocationDialog({
      t, snapshot, folder, fileName, conflict, picking, saving, error,
      onFolderChange, onFileNameChange, onPickFolder, onCancel, onSubmit, onEditAgain,
    }) {
      const dialogRef = useRef(null)
      const folderInputRef = useRef(null)
      const locked = saving || picking

      useEffect(() => {
        const previous = document.activeElement
        const input = folderInputRef.current
        if (input) {
          input.focus()
          try { input.select() } catch { /* selection is an optional nicety */ }
        }
        return () => {
          if (previous && previous.isConnected && typeof previous.focus === 'function') {
            try { previous.focus() } catch { /* the opener may have unmounted */ }
          }
        }
      }, [])

      const onKeyDown = (event) => {
        if (event.key === 'Escape' && !locked) {
          event.preventDefault()
          event.stopPropagation()
          onCancel()
          return
        }
        if (event.key !== 'Tab' || !dialogRef.current) return
        const focusable = Array.from(dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled])'))
          .filter(element => element.tabIndex !== -1)
        if (!focusable.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }

      const currentPath = snapshot.workbookPath || snapshot.workbookName
      return h('div', {
        className: 'ta-modal-backdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget && !locked) onCancel() },
      },
        h('div', {
          ref: dialogRef, className: 'ta-location-dialog', role: 'dialog', 'aria-modal': true,
          'aria-labelledby': 'ta-location-title', 'aria-describedby': 'ta-location-description',
          'aria-busy': saving || undefined, onKeyDown, tabIndex: -1,
        },
          h('div', { className: 'ta-location-head' },
            h('div', { className: 'ta-location-heading' },
              h('span', { className: 'ta-location-head-icon', 'aria-hidden': true }, h(FolderIcon, { size: 18 })),
              h('div', null,
                h('h2', { id: 'ta-location-title' }, t('locationDialogTitle')),
                h('p', { id: 'ta-location-description' }, t('locationDialogSubtitle')))),
            h('button', {
              type: 'button', className: 'ta-icon-button', onClick: onCancel, disabled: locked,
              title: t('locationClose'), 'aria-label': t('locationClose'),
            }, h(CloseIcon, { size: 15 }))),
          h('div', { className: 'ta-location-current' },
            h('span', { className: 'ta-location-current-label' }, t('locationCurrentFile')),
            h('code', { className: 'ta-location-current-path', title: currentPath }, currentPath)),
          h('div', { className: 'ta-location-field' },
            h('label', { className: 'ta-location-label', htmlFor: 'ta-location-folder' }, t('locationFolderLabel')),
            h('div', { className: 'ta-location-folder-row' },
              h('input', {
                ref: folderInputRef, id: 'ta-location-folder', className: 'ta-location-input', type: 'text',
                value: folder, placeholder: t('locationFolderPlaceholder'), spellCheck: false, autoComplete: 'off',
                disabled: locked, onChange: event => onFolderChange(event.target.value),
              }),
              h('button', {
                type: 'button', className: 'ta-location-secondary ta-location-pick', onClick: onPickFolder, disabled: locked,
              }, picking ? h(Spinner, { size: 13 }) : h(FolderIcon, { size: 14 }),
                h('span', null, picking ? t('locationChoosingFolder') : t('locationChooseFolder'))))),
          h('div', { className: 'ta-location-field' },
            h('label', { className: 'ta-location-label', htmlFor: 'ta-location-filename' }, t('locationFileNameLabel')),
            h('input', {
              id: 'ta-location-filename', className: 'ta-location-input', type: 'text', value: fileName,
              placeholder: t('workbookFallback') + '.xlsx', spellCheck: false, autoComplete: 'off',
              disabled: locked, 'aria-describedby': 'ta-location-filename-hint',
              onChange: event => onFileNameChange(event.target.value),
            }),
            h('span', { id: 'ta-location-filename-hint', className: 'ta-location-hint' }, t('locationFileNameHint'))),
          error ? h('div', { className: 'ta-location-error', role: 'alert' },
            h(AlertIcon, { size: 15 }), h('span', null, localizedError(error, t))) : null,
          conflict ? h('div', { className: 'ta-location-conflict', role: 'status' },
            h('span', { className: 'ta-location-conflict-icon' }, h(AlertIcon, { size: 17 })),
            h('span', null, t('locationConflictNote')))
            : h('p', { className: 'ta-location-note' }, h(InfoIcon, { size: 14 }), h('span', null, t('locationCopyNote'))),
          h('div', { className: 'ta-location-foot' },
            conflict
              ? h(React.Fragment, null,
                h('button', {
                  type: 'button', className: 'ta-location-secondary', onClick: onEditAgain, disabled: saving,
                }, t('locationEditAgain')),
                h('button', {
                  type: 'button', className: 'ta-location-primary', onClick: () => onSubmit(true), disabled: saving || picking,
                }, saving ? h(Spinner, { size: 13 }) : h(CheckIcon, { size: 13, circle: true }),
                  h('span', null, saving ? t('locationSaving') : t('locationUseExisting'))))
              : h(React.Fragment, null,
                h('button', {
                  type: 'button', className: 'ta-location-secondary', onClick: onCancel, disabled: locked,
                }, t('locationCancel')),
                h('button', {
                  type: 'button', className: 'ta-location-primary', onClick: () => onSubmit(false),
                  disabled: locked || !folder.trim() || !fileName.trim(),
                }, saving ? h(Spinner, { size: 13 }) : h(FolderIcon, { size: 14 }),
                  h('span', null, saving ? t('locationSaving') : t('locationSave')))))))
    }

    function EmptyState({ t, onUseExample, inputRef }) {
      const useExample = (text) => {
        onUseExample(text)
        if (inputRef && inputRef.current) inputRef.current.focus()
      }
      return h('div', { className: 'ta-empty' },
        h('div', { className: 'ta-empty-art', 'aria-hidden': true },
          h('div', { className: 'ta-bubble-zh' }, '中'),
          h('div', { className: 'ta-swap-track' }, h('span', { className: 'ta-swap-dot' }), h(SwapIcon, { size: 24 }), h('span', { className: 'ta-swap-dot' })),
          h('div', { className: 'ta-bubble-en' }, 'En')),
        h('h2', null, t('emptyTitle')),
        h('p', { className: 'ta-empty-copy' }, t('emptySubtitle')),
        h('div', { className: 'ta-examples' },
          h('div', { className: 'ta-examples-label' }, t('examplesTitle')),
          h('div', { className: 'ta-example-grid' },
            h('button', { type: 'button', className: 'ta-example', onClick: () => useExample(t('exampleZhText')) },
              h('span', { className: 'ta-example-top' },
                h('span', { className: 'ta-lang-dot' }, '中'),
                h('span', null, t('exampleZhLabel')),
                h('span', { className: 'ta-example-arrow' }, h(ArrowRightIcon, { size: 13 }))),
              h('span', { className: 'ta-example-text', lang: 'zh-CN' }, t('exampleZhText'))),
            h('button', { type: 'button', className: 'ta-example', onClick: () => useExample(t('exampleEnText')) },
              h('span', { className: 'ta-example-top' },
                h('span', { className: 'ta-lang-dot is-en' }, 'EN'),
                h('span', null, t('exampleEnLabel')),
                h('span', { className: 'ta-example-arrow' }, h(ArrowRightIcon, { size: 13 }))),
              h('span', { className: 'ta-example-text', lang: 'en' }, t('exampleEnText'))))),
        h('p', { className: 'ta-rule-note' }, h(InfoIcon, { size: 14 }), h('span', null, t('rulesNote'))))
    }

    function makePage(t, getLang, services = {}) {
      return function TranslatePage() {
        const lang = getLang()
        const initialProofreadRef = useRef(readStoredSetting(PROOFREAD_STORAGE_KEY) === '1')
        const [proofreadOn, setProofreadOn] = useState(initialProofreadRef.current)
        const [snapshot, setSnapshot] = useState(null)
        const [loading, setLoading] = useState(true)
        const [loadError, setLoadError] = useState(null)
        const [refreshing, setRefreshing] = useState(false)
        const [input, setInput] = useState('')
        const [streaming, setStreaming] = useState(null)
        const [failure, setFailure] = useState(null)
        const [retry, setRetry] = useState({ retryingId: null, errorId: null, error: null })
        const [backfill, setBackfill] = useState({ running: false, done: 0, total: 0, error: null })
        const [modelKey, setModelKey] = useState('')
        const [openingWorkbook, setOpeningWorkbook] = useState(false)
        const [openWorkbookError, setOpenWorkbookError] = useState(null)
        const [locationOpen, setLocationOpen] = useState(false)
        const [locationFolder, setLocationFolder] = useState('')
        const [locationFileName, setLocationFileName] = useState('')
        const [locationConflict, setLocationConflict] = useState(false)
        const [locationPicking, setLocationPicking] = useState(false)
        const [locationSaving, setLocationSaving] = useState(false)
        const [locationError, setLocationError] = useState(null)
        const [locationNotice, setLocationNotice] = useState(null)
        const textareaRef = useRef(null)
        const scrollerRef = useRef(null)
        const pendingRef = useRef(false)
        const retryingRef = useRef(false)
        const backfillRef = useRef(false)
        const openingWorkbookRef = useRef(false)
        const locationSavingRef = useRef(false)
        const proofreadRef = useRef(initialProofreadRef.current)
        const modelKeyRef = useRef('')
        const modelRouteRef = useRef(null)
        const composingRef = useRef(false)
        const aliveRef = useRef(true)
        const snapshotRef = useRef(null)
        snapshotRef.current = snapshot

        useEffect(() => {
          aliveRef.current = true
          let cancelled = false
          ;(async () => {
            try {
              const payload = await requestJson(API + '/state')
              if (cancelled || !aliveRef.current) return
              setSnapshot(snapshotFromState(payload))
              setLoadError(null)
            } catch (error) {
              if (!cancelled && aliveRef.current) setLoadError(error)
            } finally {
              if (!cancelled && aliveRef.current) setLoading(false)
            }
          })()
          return () => { cancelled = true; aliveRef.current = false; pendingRef.current = false; retryingRef.current = false; backfillRef.current = false; openingWorkbookRef.current = false; locationSavingRef.current = false }
        }, [])

        const refresh = useCallback(async (isInitialRetry) => {
          if (refreshing) return
          if (isInitialRetry) setLoading(true)
          else setRefreshing(true)
          setLoadError(null)
          try {
            const payload = await requestJson(API + '/state')
            setSnapshot(snapshotFromState(payload))
            setLoadError(null)
            setOpenWorkbookError(null)
          } catch (error) {
            setLoadError(error)
          } finally {
            setLoading(false)
            setRefreshing(false)
          }
        }, [refreshing])

        const modelOptions = listModelOptions(snapshot && snapshot.models)
        useEffect(() => {
          if (!snapshot || !snapshot.models) return
          const preferred = modelKeyRef.current || readStoredSetting(MODEL_STORAGE_KEY) || ''
          const next = chooseModelKey(snapshot.models, preferred)
          if (next !== modelKeyRef.current) {
            modelKeyRef.current = next
            setModelKey(next)
          }
          if (next) writeStoredSetting(MODEL_STORAGE_KEY, next)
        }, [snapshot && snapshot.models])
        const selectedModel = modelOptions.find(option => option.key === modelKey) || null
        modelRouteRef.current = selectedModel ? { provider: selectedModel.provider, model: selectedModel.model } : null

        const maxChars = snapshot && snapshot.maxChars ? snapshot.maxChars : 6000

        useEffect(() => {
          const element = textareaRef.current
          if (!element) return
          element.style.height = 'auto'
          const next = Math.min(Math.max(element.scrollHeight, 45), 180)
          element.style.height = next + 'px'
        }, [input])

        const historyCount = snapshot && Array.isArray(snapshot.history) ? snapshot.history.length : 0
        const streamLength = streaming ? streaming.translation.length : 0
        const streamPhase = streaming ? streaming.phase : null
        useEffect(() => {
          const scroller = scrollerRef.current
          if (!scroller) return
          const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
          const streamingText = Boolean(streaming) && streamLength > 0
          const frame = window.requestAnimationFrame(() => {
            scroller.scrollTo({ top: scroller.scrollHeight, behavior: reduceMotion || streamingText ? 'auto' : 'smooth' })
          })
          return () => window.cancelAnimationFrame(frame)
        }, [historyCount, Boolean(streaming), streamLength, streamPhase, failure])

        const sendText = useCallback(async (rawText,fromBatch=false) => {
          const text = String(rawText || '').trim()
          if (!text || pendingRef.current || retryingRef.current || backfillRef.current) return
          const current = snapshotRef.current
          if (!current) return
          if (text.length > (current.maxChars || 6000)) {
            setFailure({ text, error: { code: 'INPUT_TOO_LONG', message: '' } })
            return
          }
          if(!fromBatch&&text.length>2000&&!window.confirm('仅原文估计约 '+Math.ceil(text.length*1.3)+' tokens，翻译、校对和词汇提取另计。继续？'))return
          const guessed = detectDirectionForPending(text)
          const modelAtSend = modelRouteRef.current ? { ...modelRouteRef.current } : null
          const proofreadAtSend = Boolean(proofreadRef.current)
          pendingRef.current = true
          setStreaming({
            text, translation: '', phase: 'translating',
            proofreading: null, proofread: proofreadAtSend, model: modelAtSend,
            sourceLang: guessed ? guessed.sourceLang : undefined,
            targetLang: guessed ? guessed.targetLang : undefined,
          })
          setFailure(null)
          setRetry(previous => ({ ...previous, errorId: null, error: null }))
          if(!fromBatch)setInput('')
          let translated
          let completed = false
          try {
            await streamTranslation(text, { batchId:fromBatch?stop.batchId:null,terms:learning.current.terms,proofreading: proofreadAtSend, model: modelAtSend }, (event) => {
              if (!aliveRef.current) return
              if (event.type === 'start') {
                setStreaming(previous => previous ? { ...previous, sourceLang: event.sourceLang, targetLang: event.targetLang } : previous)
              } else if (event.type === 'translation_delta') {
                setStreaming(previous => previous ? { ...previous, translation: previous.translation + event.text, phase: 'translating' } : previous)
              } else if (event.type === 'translation_done') {
                setStreaming(previous => previous ? { ...previous, translation: event.translation, phase: event.next === 'proofreading' ? 'proofreading' : 'vocabulary' } : previous)
              } else if (event.type === 'proofreading_done') {
                setStreaming(previous => previous ? {
                  ...previous,
                  translation: event.proofreading && event.proofreading.status === 'revised'
                    ? event.proofreading.revisedTranslation : previous.translation,
                  proofreading: event.proofreading || null,
                  phase: 'vocabulary',
                } : previous)
              } else if (event.type === 'phase' && event.phase === 'saving') {
                setStreaming(previous => previous ? { ...previous, phase: 'saving' } : previous)
              } else if (event.type === 'completed') {
                completed = true
                const entry = event.entry
                translated=entry.translation
                setSnapshot(previous => previous ? {
                  ...previous,
                  stats: entry.stats,
                  missingPhonetics: typeof entry.missingPhonetics === 'number' ? entry.missingPhonetics : previous.missingPhonetics,
                  updatedAt: new Date().toISOString(),
                  history: [entry, ...(previous.history || [])],
                } : previous)
                setLoadError(null)
                pendingRef.current = false
                setStreaming(null)
                window.requestAnimationFrame(() => { if (textareaRef.current) textareaRef.current.focus() })
              } else if (event.type === 'error') {
                throw makeRemoteError(event.error, 200)
              }
            })
            if (!completed) throw makeRemoteError({ code: 'INVALID_STREAM', message: '' }, 502)
            return translated
          } catch (error) {
            if (!aliveRef.current) return
            pendingRef.current = false
            setStreaming(null)
            setFailure({ text, error })
            setInput(text)
            window.requestAnimationFrame(() => { if (textareaRef.current) textareaRef.current.focus() })
          }
        }, [])

        const retryFailure = useCallback(() => {
          if (!failure || pendingRef.current || retryingRef.current || backfillRef.current || input !== failure.text) return
          sendText(failure.text)
        }, [failure, input, sendText])

        const retryEntry = useCallback(async (id) => {
          if (!id || pendingRef.current || retryingRef.current || backfillRef.current) return
          retryingRef.current = true
          setRetry({ retryingId: id, errorId: null, error: null })
          try {
            const body = { id, ...(modelRouteRef.current ? { model: modelRouteRef.current } : {}) }
            const payload = await requestJson(API + '/retry-vocabulary', { method: 'POST', body: JSON.stringify(body) })
            if (!aliveRef.current) return
            const updated = payload.entry
            setSnapshot(previous => previous ? {
              ...previous,
              stats: updated.stats,
              missingPhonetics: typeof updated.missingPhonetics === 'number' ? updated.missingPhonetics : previous.missingPhonetics,
              updatedAt: new Date().toISOString(),
              history: (previous.history || []).map(entry => entry.id === id ? updated : entry),
            } : previous)
            setLoadError(null)
            setRetry({ retryingId: null, errorId: null, error: null })
          } catch (error) {
            if (!aliveRef.current) return
            setRetry({ retryingId: null, errorId: id, error })
          } finally {
            retryingRef.current = false
          }
        }, [])

        const backfillMissing = useCallback(async () => {
          if (pendingRef.current || retryingRef.current || backfillRef.current) return
          const current = snapshotRef.current
          if (!current || !(current.missingPhonetics > 0)) return
          if(current.missingPhonetics>20&&!window.confirm('将分批发送 '+current.missingPhonetics+' 项词汇补全音标，可能产生费用。继续？'))return
          backfillRef.current = true
          setBackfill({ running: true, done: 0, total: current.missingPhonetics, error: null })
          let finished = false
          try {
            await postNdjson(API + '/backfill-phonetics', undefined, (event) => {
              if (!aliveRef.current) return
              if (event.type === 'start') {
                setBackfill(previous => ({ ...previous, running: true, done: 0, total: event.total, error: null }))
              } else if (event.type === 'progress') {
                setBackfill(previous => ({ ...previous, done: event.updated, total: event.total }))
              } else if (event.type === 'completed') {
                finished = true
                backfillRef.current = false
                setSnapshot(previous => previous ? {
                  ...previous,
                  stats: event.stats,
                  missingPhonetics: event.remaining,
                  updatedAt: new Date().toISOString(),
                } : previous)
                setBackfill({ running: false, done: event.updated, total: event.total, error: null })
                setLoadError(null)
              } else if (event.type === 'error') {
                throw makeRemoteError(event.error, 200)
              }
            })
            if (!finished) throw makeRemoteError({ code: 'INVALID_STREAM', message: '' }, 502)
          } catch (error) {
            backfillRef.current = false
            if (!aliveRef.current) return
            setBackfill(previous => ({ ...previous, running: false, error }))
          }
        }, [])

        const openWorkbook = useCallback(async () => {
          if (openingWorkbookRef.current || !snapshotRef.current) return
          openingWorkbookRef.current = true
          if (aliveRef.current) setOpeningWorkbook(true)
          setOpenWorkbookError(null)
          try {
            await requestJson(API + '/open-workbook', { method: 'POST', body: '{}' })
          } catch (error) {
            if (aliveRef.current) setOpenWorkbookError(error)
          } finally {
            openingWorkbookRef.current = false
            if (aliveRef.current) setOpeningWorkbook(false)
          }
        }, [])

        const openLocationDialog = useCallback(() => {
          const current = snapshotRef.current
          if (!current || !current.canRelocate) return
          setLocationFolder(directoryOfFile(current.workbookPath))
          setLocationFileName(current.workbookName || '英语词汇表.xlsx')
          setLocationConflict(false)
          setLocationPicking(false)
          setLocationError(null)
          setLocationNotice(null)
          setLocationOpen(true)
        }, [])

        const closeLocationDialog = useCallback(() => {
          if (locationSavingRef.current) return
          setLocationOpen(false)
          setLocationConflict(false)
          setLocationError(null)
          setLocationPicking(false)
        }, [])

        const changeLocationFolder = (value) => {
          setLocationFolder(value)
          if (locationConflict) setLocationConflict(false)
          if (locationError) setLocationError(null)
        }

        const changeLocationFileName = (value) => {
          setLocationFileName(value)
          if (locationConflict) setLocationConflict(false)
          if (locationError) setLocationError(null)
        }

        const pickLocationFolder = async () => {
          if (locationPicking || locationSavingRef.current) return
          setLocationPicking(true)
          setLocationError(null)
          try {
            if (!services || typeof services.pickDirectory !== 'function') throw new Error('Directory picker unavailable')
            const picked = await services.pickDirectory()
            if (!aliveRef.current) return
            if (typeof picked === 'string' && picked.trim()) {
              setLocationFolder(picked)
              setLocationConflict(false)
            }
          } catch {
            if (aliveRef.current) setLocationError(new Error(t('locationPickFailed')))
          } finally {
            if (aliveRef.current) setLocationPicking(false)
          }
        }

        const submitLocation = async (useExisting) => {
          if (locationSavingRef.current) return
          const current = snapshotRef.current
          if (!current || !current.canRelocate) return
          const directory = locationFolder.trim()
          const fileName = locationFileName.trim()
          if (!directory) {
            setLocationConflict(false)
            setLocationError({ code: 'INVALID_SAVE_LOCATION', message: '' })
            return
          }
          if (!fileName) {
            setLocationConflict(false)
            setLocationError({ code: 'INVALID_WORKBOOK_NAME', message: '' })
            return
          }
          locationSavingRef.current = true
          if (aliveRef.current) setLocationSaving(true)
          setLocationError(null)
          const previousPath = current.workbookPath || ''
          const succeeded = (payload) => {
            const mode = payload && typeof payload.mode === 'string' ? payload.mode : (useExisting ? 'usedExisting' : 'copied')
            const next = payload && payload.workbook ? payload.workbook : {}
            const nextPath = typeof next.path === 'string' && next.path ? next.path : previousPath
            const nextName = typeof next.name === 'string' && next.name ? next.name : current.workbookName
            setSnapshot(previous => previous ? {
              ...previous, workbookName: nextName, workbookPath: nextPath, canRelocate: true,
            } : previous)
            setLocationOpen(false)
            setLocationConflict(false)
            setLocationPicking(false)
            setOpenWorkbookError(null)
            setLocationNotice({ mode, path: nextPath })
          }
          try {
            const payload = await requestJson(API + '/workbook-location', {
              method: 'POST',
              body: JSON.stringify({ directory, fileName, useExisting: Boolean(useExisting) }),
            })
            if (!aliveRef.current) return
            succeeded(payload)
            // A saved location restarts the Host plugin. Read its fresh state
            // so statistics and the open-in-Excel target match the new file.
            await refresh(false)
          } catch (error) {
            if (!aliveRef.current) return
            // The config write may have succeeded even if the old Host half
            // was unloaded before its response arrived. In that case /state
            // already points at another workbook, so report the actual result.
            if (error && (error.code === 'NETWORK_ERROR' || error.code === 'INVALID_STREAM')) {
              try {
                const latest = await requestJson(API + '/state')
                if (!aliveRef.current) return
                if (latest.workbook && latest.workbook.path && latest.workbook.path !== previousPath) {
                  setSnapshot(snapshotFromState(latest))
                  setLocationOpen(false)
                  setLocationConflict(false)
                  setLocationPicking(false)
                  setOpenWorkbookError(null)
                  setLocationNotice({ mode: useExisting ? 'usedExisting' : 'copied', path: latest.workbook.path })
                  return
                }
              } catch { /* keep the original error below */ }
            }
            if (!aliveRef.current) return
            if (error && error.code === 'WORKBOOK_DESTINATION_EXISTS') {
              setLocationConflict(true)
              setLocationError(null)
            } else {
              setLocationConflict(false)
              setLocationError(error)
            }
          } finally {
            locationSavingRef.current = false
            if (aliveRef.current) setLocationSaving(false)
          }
        }

        const onToggleProofread = () => {
          setProofreadOn(previous => {
            const next = !previous
            proofreadRef.current = next
            writeStoredSetting(PROOFREAD_STORAGE_KEY, next ? '1' : '0')
            return next
          })
        }
        const onModelChange = (event) => {
          const next = String(event.target.value || '')
          modelKeyRef.current = next
          setModelKey(next)
          writeStoredSetting(MODEL_STORAGE_KEY, next)
        }

        const busy = Boolean(streaming) || Boolean(retry.retryingId) || Boolean(backfill.running)
        const canSubmit = Boolean(snapshot) && !busy && input.trim().length > 0
        const onSubmit = (event) => {
          event.preventDefault()
          if (canSubmit) sendText(input)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !composingRef.current && event.keyCode !== 229) {
            event.preventDefault()
            if (canSubmit) sendText(input)
          }
        }
        const onUseExample = (text) => { setInput(text); setFailure(null) }
        const onDraftChange = (event) => {
          const next = event.target.value
          setInput(next)
          // Once the draft diverges from a failed submission, the old Retry
          // action must not send the stale text or discard the user's edits.
          if (failure && next !== failure.text) setFailure(null)
        }

        const chronological = snapshot && Array.isArray(snapshot.history) ? snapshot.history.slice().reverse() : []
        const showEmpty = Boolean(snapshot) && !loading && !chronological.length && !streaming && !failure
        const retryContext = { ...retry, busy: busy, onRetry: retryEntry }

        const studyBox=useRef(null)
        const [answer,reveal]=useState(false)
        const [draft,edit]=useState(''),[progress,status]=useState(''),[output,result]=useState('')
        const [terms,setTerms]=useState(''),[levels,setLevels]=useState({}),[ready,loaded]=useState(false)
        const learning=useRef({revision:null,tail:Promise.resolve(),terms:'',levels:{}})
        const [legacy,offer]=useState(null)
        function mergeLegacy(){
          const state=learning.current
          const merged=[...new Set([state.terms,legacy.terms].join('\n').split(/\r?\n/).filter(x=>x.trim()))].join('\n')
          if(merged.length>3000){status('合并后超过 3000 字符，旧资料已保留。请先整理现有术语或导出旧记录。');return}
          const conflicts=Object.keys(legacy.levels).filter(k=>Object.hasOwn(state.levels,k)).length
          if(!window.confirm('合并旧术语和复习记录？重复术语行将去重，重复复习记录 '+conflicts+' 条以当前版本为准。保存成功后将清理对应浏览器旧键。'))return
          const next={terms:merged,levels:{...legacy.levels,...state.levels}}
          setTerms(next.terms);setLevels(next.levels);offer(null)
          saveStudy(next,legacy)
        }
        function saveStudy(patch,old){
          const state=learning.current
          Object.assign(state,patch)
          const value={terms:state.terms,levels:state.levels}
          state.tail=state.tail.then(async()=>{
            if(state.blocked)return
            const r=await requestJson(API+'/learning',{method:'POST',body:JSON.stringify({revision:state.revision,value})})
            state.revision=r.revision
            if(old){
              try{
                if(localStorage.getItem('ta.terms')===old.rawTerms&&localStorage.getItem('ta.levels')===old.rawLevels){
                  localStorage.removeItem('ta.terms');localStorage.removeItem('ta.levels')
                  status('旧学习记录已迁入')
                }else status('其他窗口修改了旧记录，已保留原件')
              }catch{status('已保存，浏览器旧记录未清理')}
            }
          }).catch(e=>{state.blocked=true;loaded(false);status('未保存 · '+e.message)})
        }
        useEffect(()=>{
          let alive=true
          requestJson(API+'/learning').then(r=>{
            if(!alive)return
            const state=learning.current
            state.revision=r.revision
            if(r.value)Object.assign(state,r.value)
            try{
              const rawTerms=localStorage.getItem('ta.terms'),rawLevels=localStorage.getItem('ta.levels')
              const old={rawTerms,rawLevels,terms:rawTerms||'',levels:JSON.parse(rawLevels||'{}')}
              if(!old.levels||Array.isArray(old.levels)||typeof old.levels!=='object')throw Error()
              if(old.terms||Object.keys(old.levels).length){
                if(r.value||old.terms.length>3000)offer(old)
                else saveStudy({terms:old.terms,levels:old.levels},old)
              }
            }catch{status('无法读取浏览器旧学习记录，已保留原件')}
            setTerms(state.terms);setLevels(state.levels);loaded(true)
          }).catch(()=>status('学习记录读取失败，已暂停修改'))
          return ()=>{alive=false}
        },[])
        const [running,run]=useState(false),[filename,name]=useState('translation.txt')
        const stop=useRef(false)
        const words=new Map()
        for(const item of chronological)for(const record of item.records||[]){
          words.set(record.term,{...record,source:item.input})
        }
        const cards=[...words.values()].sort((a,b)=>(levels[a.term]?.due||0)-(levels[b.term]?.due||0))
        function download(value,file){
          const a=document.createElement('a')
          a.href=URL.createObjectURL(new Blob([value],{type:'text/plain;charset=utf-8'}))
          a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
        }
        async function loadDocument(file){
          if(!file)return
          try{
            if(file.size>12000000)throw Error('文件限 12 MB')
            const text=/\.(pdf|docx)$/i.test(file.name)?(await requestJson(API+'/document?name='+encodeURIComponent(file.name),{method:'POST',body:file,headers:{'content-type':'application/octet-stream'}})).text:await file.text()
            if(!text.trim())throw Error('未提取到文字，扫描件需要先做 OCR')
            edit(text);name(file.name);result('');status('')
          }catch(e){status(e.message)}
        }
        async function batch(){
          const subtitle=/\.(srt|vtt)$/i.test(filename)
          const units=draft.replace(/\r/g,'').split(/(\n{2,})/)
          const tasks=[]
          const max=snapshot?.maxChars||6000
          for(const u of units){
            if(!u.trim()){tasks.push({fixed:u});continue}
            const match=subtitle?u.match(/^([\s\S]*?-->[^\n]*\n)([\s\S]*)$/):null
            if(subtitle&&!match){tasks.push({fixed:u});continue}
            const text=match?match[2]:u
            for(let i=0;i<text.length;){
              let end=Math.min(text.length,i+max)
              if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--
              tasks.push({prefix:i?'':match?.[1]||'',text:text.slice(i,end)})
              i=end
            }
          }
          const total=tasks.filter(x=>x.text?.trim()).length
          if(!total||!window.confirm('将 '+total+' 段正文及术语发送至所选模型，并按当前设置写入词汇表。可能产生费用，继续？'))return
          run(true);result('');stop.batchId=crypto.randomUUID();stop.current=false
          let out='',n=0
          try{
            for(const x of tasks){
              if(!aliveRef.current||stop.current){status('已停止');return}
              if(x.fixed!==undefined){out+=x.fixed;continue}
              status('正在翻译 '+(++n)+' / '+total)
              const translated=await sendText(x.text,true)
              if(!translated){status('第 '+n+' 段失败，已保留完成内容');return}
              out+=x.prefix+translated
              result(out)
            }
            result(out);status('已完成 '+n+' 段')
          }finally{run(false)}
        }
        const dueCards=cards.filter(c=>(levels[c.term]?.due||0)<=Date.now())
        const card=dueCards[0]
        function rate(i){
          const next={...levels,[card.term]:{label:['生疏','熟悉','掌握'][i],due:Date.now()+[1,3,14][i]*86400000}}
          setLevels(next);saveStudy({levels:next});reveal(false)
        }
        const cmd=(label,onClick)=>h('button',{type:'button',className:'ta-retry-button',onClick},label)
        const tools=h('details',{ref:studyBox,className:'ta-tools'},
          h('summary',null,'批量翻译 · 文档与字幕 · 术语与复习'),
          legacy?h('div',null,'浏览器中还有旧资料 ',cmd('合并旧学习记录',mergeLegacy),cmd('导出旧记录',()=>download(JSON.stringify({terms:legacy.terms,levels:legacy.levels},null,2),'旧学习记录.json'))):null,
          h('input',{type:'file',accept:'.txt,.md,.docx,.pdf,.srt,.vtt',disabled:running,onChange:e=>loadDocument(e.target.files[0])}),
          h('textarea',{style:{width:'100%'},rows:3,placeholder:'按空行分段，或选择文件',value:draft,disabled:running,onChange:e=>edit(e.target.value)}),
          h('textarea',{style:{width:'100%'},placeholder:'术语库，每行一组，例如 workspace = 工作区。翻译时随原文发送。',disabled:!ready,value:terms,maxLength:3000,onChange:e=>{setTerms(e.target.value);saveStudy({terms:e.target.value})}}),
          running?cmd('本段后停止',()=>{stop.current=true}):cmd('批量翻译',batch),progress,
          output?linkOut('data-space','保存译文到资料空间',()=>({name:'译文-'+filename.replace(/\.(pdf|docx)$/i,'.txt'),text:output})):null,
          output?cmd('导出译文',()=>download(output,'translated-'+filename.replace(/\.(docx|pdf)$/i,'.txt'))):null,
          h('div',null,'最近历史中的词汇 · '+cards.length,cmd('导出 Anki TSV',()=>download(cards.map(r=>[r.term,r.meaning,r.source].map(v=>String(v||'').replace(/[\t\n\r]/g,' ')).join('\t')).join('\n'),'Anki.tsv'))),
          ready&&cards.length?h('section',{style:{padding:10,marginBlock:8,border:'1px solid var(--dsw-alias-border-l1)',borderRadius:10}},
            h('strong',null,'今日自测 · '+dueCards.length+' 词待复习'),
            card?h('div',null,h('p',null,card.term),answer?h(React.Fragment,null,h('p',null,card.meaning),h('p',null,card.source),
              ...['生疏 · 1 天','熟悉 · 3 天','掌握 · 14 天'].map((label,i)=>h('button',{key:i,type:'button',className:'ta-retry-button',onClick:()=>rate(i)},label))):cmd('显示释义与原句',()=>reveal(true))):h('p',null,'已完成本轮复习')):null,
          cards.map(r=>h('details',{key:r.term},h('summary',null,r.term+' × '+r.after+' · '+(levels[r.term]?.label||'未复习')+((levels[r.term]?.due||0)<=Date.now()?' · 待复习':'')),r.meaning,h('p',null,r.source),
            ...['生疏','熟悉','掌握'].map((label,i)=>h('button',{key:i,disabled:!ready,onClick:()=>{
              const next={...levels,[r.term]:{label,due:Date.now()+[1,3,14][i]*86400000}}
              setLevels(next);saveStudy({levels:next})
            }},label)))))
        return h('section', { className: 'ta-root', 'aria-labelledby': 'ta-page-title' },
          h(LinkInbox,{caption:'载入批量翻译',disabled:running||busy,accept:item=>{
            if((draft||output)&&!window.confirm('替换当前批量原文与结果？'))throw Error('已保留原稿')
            edit(item.text);name(item.name);result('');status('已载入，请核对后开始翻译')
            studyBox.current.open=true
          }}),
          chronological.some(x=>x.historyUnsaved)?h('p',{role:'alert'},'本次历史未保存，请先复制译文，再检查磁盘与历史文件。'):null,
          snapshot?.recoveryRequired||chronological.some(x=>x.historyPending)?h('p',{role:'alert'},'Excel 已有待核对的写入。请保留历史文件和 .pending 日志，检查磁盘、历史及工作簿后刷新。'):null,
          h('style', null, CSS),
          h('header', { className: 'ta-header' },
            h('div', { className: 'ta-header-inner' },
              h('div', { className: 'ta-title-block' },
                h('span', { className: 'ta-brand-icon' }, h(BrandGlyph, { size: 39 })),
                h('div', null,
                  h('div', { className: 'ta-title-line' },
                    h('h1', { id: 'ta-page-title' }, t('pageTitle')),
                    h('span', { className: 'ta-direction-pill' }, t('directionPill'))),
                  h('p', { className: 'ta-subtitle' }, t('subtitle')))),
              h('div', { className: 'ta-header-actions' }, h(EnvironmentCheck),
                h(WorkbookStatus, {
                  snapshot, loading, error: loadError, refreshing, busy, backfill, opening: openingWorkbook, t, lang,
                  onRefresh: () => { refresh(false) }, onBackfill: backfillMissing, onOpen: openWorkbook,
                }),
                snapshot && snapshot.canRelocate ? h('button', {
                  type: 'button', className: 'ta-location-trigger', onClick: openLocationDialog,
                  disabled: Boolean(busy) || locationSaving,
                  'aria-haspopup': 'dialog', 'aria-expanded': locationOpen,
                  'aria-label': t('chooseLocation') + ' — ' + (snapshot.workbookPath || snapshot.workbookName),
                  title: t('locationSavedTo') + ' ' + (snapshot.workbookPath || snapshot.workbookName),
                }, h(FolderIcon, { size: 14 }), h('span', null, t('chooseLocation'))) : null))),
          tools,
          h('div', { className: 'ta-body', ref: scrollerRef, 'aria-busy': loading || busy },
            h('div', { className: 'ta-body-inner' },
              locationNotice ? h('div', { className: 'ta-banner is-success', role: 'status' },
                h('span', { className: 'ta-banner-icon' }, h(CheckIcon, { size: 15, circle: true })),
                h('span', { className: 'ta-banner-copy' },
                  (locationNotice.mode === 'copied' ? t('locationSavedNew')
                    : locationNotice.mode === 'usedExisting' ? t('locationUsedExisting') : t('locationUnchanged'))
                  + (locationNotice.path ? ' ' + locationNotice.path : '')),
                h('button', { type: 'button', onClick: () => setLocationNotice(null) }, t('locationDismiss'))) : null,
              openWorkbookError ? h('div', { className: 'ta-banner', role: 'alert' },
                h('span', { className: 'ta-banner-icon' }, h(AlertIcon, { size: 15 })),
                h('span', { className: 'ta-banner-copy' }, t('openWorkbookFailed') + ': ' + localizedError(openWorkbookError, t))) : null,
              backfill.error ? h('div', { className: 'ta-banner', role: 'alert' },
                h('span', { className: 'ta-banner-icon' }, h(AlertIcon, { size: 15 })),
                h('span', { className: 'ta-banner-copy' }, t('backfillFailed') + '：' + localizedError(backfill.error, t))) : null,
              loadError && snapshot ? h('div', { className: 'ta-banner', role: 'alert' },
                h('span', { className: 'ta-banner-icon' }, h(AlertIcon, { size: 15 })),
                h('span', { className: 'ta-banner-copy' }, localizedError(loadError, t)),
                h('button', { type: 'button', onClick: () => { refresh(false) }, disabled: refreshing }, refreshing ? t('loadingButton') : t('retry'))) : null,
              loading && !snapshot ? h('div', { className: 'ta-center-state', role: 'status' },
                h('span', { className: 'ta-state-orb' }, h(Spinner, { size: 22 })),
                h('p', null, t('loadingState'))) : null,
              !loading && !snapshot && loadError ? h('div', { className: 'ta-center-state', role: 'alert' },
                h('span', { className: 'ta-state-orb is-error' }, h(AlertIcon, { size: 22 })),
                h('h2', null, t('stateErrorTitle')),
                h('p', null, localizedError(loadError, t)),
                h('button', { type: 'button', className: 'ta-primary-button', onClick: () => { refresh(true) } }, refreshing ? t('loadingButton') : t('retry'))) : null,
              showEmpty ? h(EmptyState, { t, onUseExample, inputRef: textareaRef }) : null,
              chronological.length > 0 || streaming || failure ? h('div', { className: 'ta-messages', role: 'log', 'aria-live': 'polite', 'aria-label': t('conversationLabel') },
                chronological.map(entry => h(ConversationEntry, { key: entry.id || entry.createdAt + ':' + entry.input, entry, lang, t, retry: retryContext })),
                streaming ? h(StreamingExchange, { key: 'streaming', stream: streaming, t }) : null,
                failure ? h(FailedExchange, { key: 'failure', failure, t, lang, onRetry: retryFailure }) : null) : null)),
          h('footer', { className: 'ta-composer-wrap' },
            h('div', { className: 'ta-composer-inner' },
              h('form', { className: 'ta-composer', onSubmit },
                h('label', { className: 'ta-sr-only', htmlFor: 'ta-composer-input' }, t('inputLabel')),
                h('textarea', {
                  id: 'ta-composer-input', ref: textareaRef, className: 'ta-textarea', rows: 1, value: input,
                  placeholder: t('placeholder'), maxLength: maxChars, disabled: Boolean(streaming) || !snapshot,
                  'aria-label': t('inputLabel'), 'aria-describedby': 'ta-composer-hint',
                  onChange: onDraftChange, onKeyDown,
                  onCompositionStart: () => { composingRef.current = true },
                  onCompositionEnd: () => { composingRef.current = false },
                  spellCheck: false,
                }),
                h('div', { className: 'ta-composer-bar' },
                  h('div', { className: 'ta-composer-info' },
                    h('span', { className: 'ta-auto-badge' }, h(SparkIcon, { size: 12 }), t('autoDetect')),
                    h('span', { id: 'ta-composer-hint', className: 'ta-key-hint' }, t('keyboardHint'))),
                  h('div', { className: 'ta-composer-actions' },
                    input.length > Math.floor(maxChars * 0.8) ? h('span', { className: 'ta-char-count' }, input.length + ' / ' + maxChars) : null,
                    h('button', {
                      type: 'button',
                      className: 'ta-proofread-toggle' + (proofreadOn ? ' is-active' : ''),
                      onClick: onToggleProofread, disabled: busy || loading || !snapshot,
                      'aria-pressed': proofreadOn,
                      title: proofreadOn ? t('proofreadHintOn') : t('proofreadHintOff'),
                    }, h('span', { className: 'ta-toggle-track', 'aria-hidden': true },
                      h('span', { className: 'ta-toggle-thumb' })), h('span', null, t('proofreadToggle'))),
                    h('span', {
                      className: 'ta-model-picker',
                      title: selectedModel ? t('modelLabel') + ' · ' + selectedModel.providerName + ' / ' + selectedModel.name : t('modelLabel'),
                    },
                      h('span', { className: 'ta-model-icon' }, h(SparkIcon, { size: 13 })),
                      modelOptions.length
                        ? h('select', {
                          className: 'ta-model-select', 'aria-label': t('modelLabel'), value: selectedModel ? selectedModel.key : modelOptions[0].key,
                          onChange: onModelChange, disabled: busy || loading || !snapshot,
                          title: selectedModel ? selectedModel.providerName + ' / ' + selectedModel.name : undefined,
                        }, snapshot.models.groups.map(group => h('optgroup', { key: group.id, label: group.name },
                          group.models.map(model => h('option', { key: group.id + ':' + model.id, value: JSON.stringify([group.id, model.id]) },
                            model.name + ' · ' + group.name)))))
                        : h('select', { className: 'ta-model-select', 'aria-label': t('modelLabel'), value: '', disabled: true },
                          h('option', { value: '' }, t('modelsEmpty'))),
                      h('span', { className: 'ta-model-caret', 'aria-hidden': true }, h(ChevronDownIcon, { size: 13 }))),
                    h('button', {
                      type: 'submit', className: 'ta-send', disabled: !canSubmit,
                      title: streaming ? t('sending') : retry.retryingId ? t('retryingVocab') : t('send'),
                    },
                      streaming ? h(Spinner, { size: 15 }) : h(ArrowUpIcon, { size: 15 }),
                      h('span', null, streaming ? t('sending') : t('send')))))),
              h('div', { className: 'ta-footnote' }, t('footerNote')))),
          locationOpen && snapshot ? h(SaveLocationDialog, {
            t, snapshot, folder: locationFolder, fileName: locationFileName,
            conflict: locationConflict, picking: locationPicking, saving: locationSaving, error: locationError,
            onFolderChange: changeLocationFolder, onFileNameChange: changeLocationFileName,
            onPickFolder: pickLocationFolder, onCancel: closeLocationDialog,
            onSubmit: submitLocation, onEditAgain: () => { setLocationConflict(false); setLocationError(null) },
          }) : null)
      }
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply(ctx) {
        registerLinks(ctx)
        ctx.effect(() => {
          const stopZh = ctx.locale.register(NS, 'zh', STRINGS.zh)
          const stopEn = ctx.locale.register(NS, 'en', STRINGS.en)
          return () => { stopZh(); stopEn() }
        }, 'translate-excel: UI dictionaries')
        const translate = ctx.locale.bind(NS)
        const getLang = () => ctx.locale.getLocale().active.toLowerCase().startsWith('zh') ? 'zh' : 'en'
        const services = {
          pickDirectory: () => {
            const ui = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : ctx.uiWorkspace
            if (!ui || typeof ui.pickDirectory !== 'function') throw new Error('Directory picker unavailable')
            return ui.pickDirectory()
          },
        }
        const Page = makePage((key) => translate(key), getLang, services)
        function PageWithLocale() {
          const [, force] = React.useReducer(value => value + 1, 0)
          useEffect(() => ctx.locale.subscribe(() => force()), [])
          return h(Page)
        }
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID,
        }, PageWithLocale))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 5,
          label: () => translate('panel'),
        }, PanelIcon))
        // Register a real right-sidebar tab type whose guide entry becomes a
        // start-screen doorway. Picking it replaces the guide with this page.
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: RIGHTBAR_TAB_ID,
          kind: RIGHTBAR_KIND,
          keepMounted: true,
          title: () => translate('panel'),
          guide: [{
            id: 'translate',
            order: 40,
            title: () => translate('panel'),
            description: () => translate('rightbarDescription'),
            icon: PanelIcon,
          }],
        }), 'translate-excel: right sidebar tab type')
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: RIGHTBAR_TAB_ID,
        }, PageWithLocale))
      },
    }
  },
})
