import fs from 'node:fs/promises'
import path from 'node:path'
import {randomBytes,randomUUID,createCipheriv,createDecipheriv} from 'node:crypto'

export function storage(file,secret){
  let tail=Promise.resolve()
  const serial=task=>{
    const result=tail.then(task)
    tail=result.catch(()=>{})
    return result
  }
  async function read(){
    let buf
    try{buf=await fs.readFile(file)}catch(e){if(e.code==='ENOENT')return {revision:null};throw e}
    if(secret){
      const cipher=createDecipheriv('aes-256-gcm',await secret(false),buf.subarray(0,12))
      cipher.setAuthTag(buf.subarray(12,28))
      buf=Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()])
    }
    const row=JSON.parse(buf)
    if(!row.revision||row.value==null)throw Error('Invalid storage')
    return row
  }
  return {read:()=>serial(read),save:(value,expected)=>serial(async()=>{
    const current=await read()
    if(current.revision!==expected)return {conflict:true}
    const row={revision:randomUUID(),value}
    let buf=Buffer.from(JSON.stringify(row))
    if(secret){
      const iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',await secret(true),iv)
      const data=Buffer.concat([cipher.update(buf),cipher.final()])
      buf=Buffer.concat([iv,cipher.getAuthTag(),data])
    }
    await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700})
    const tmp=file+'.'+randomUUID()+'.tmp'
    try{
      await fs.writeFile(tmp,buf,{mode:0o600,flag:'wx',flush:true})
      await fs.rename(tmp,file)
    }finally{await fs.rm(tmp,{force:true})}
    return row
  }),clear:()=>serial(()=>fs.rm(file,{force:true}))}
}
