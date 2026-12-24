import {readFile,unlink} from 'node:fs/promises'
import {atomicWriteFile,sha256Hex} from './workbook-io.js'
import {PluginError} from './errors.js'

export function workbookJournal(settings, readHistory, writeHistory) {
  const pending=settings.historyFile+'.pending'
  const blocked=()=>new PluginError('RECOVERY_REQUIRED','工作簿与历史尚未同步。请保留 pending 文件，检查工作簿版本和历史文件后重试。',409)
  async function recover(){
    let raw
    try{raw=await readFile(pending,'utf8')}catch(e){if(e.code==='ENOENT')return;throw blocked()}
    try{
      const {before,after,entry,workbook}=JSON.parse(raw)
      if(workbook!==settings.workbookPath||!entry?.id)throw blocked()
      const hash=sha256Hex(await readFile(workbook))
      if(hash===after){
        const rows=await readHistory()
        const i=rows.findIndex(row=>row.id===entry.id)
        if(i<0)rows.push(entry)
        else rows[i]=entry
        await writeHistory(rows.slice(-settings.historyLimit))
      }else if(hash!==before)throw blocked()
      await unlink(pending)
    }catch{throw blocked()}
  }
  async function commit(before,bytes,entry){
    await recover()
    const workbook=settings.workbookPath
    const after=sha256Hex(bytes)
    await atomicWriteFile(pending,Buffer.from(JSON.stringify({before,after,entry,workbook})))
    try{await atomicWriteFile(workbook,bytes,{expectedHash:before})}
    catch(error){await unlink(pending);throw error}
    try{await recover()}catch{entry.historyPending=true}
    return entry
  }
  return {recover,commit}
}
