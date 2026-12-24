import {readZip} from './workbook.js'
export async function extractDocument(name,buffer){
  if(/\.docx$/i.test(name)){
    const xml=readZip(buffer,32*1024*1024).find(x=>x.name==='word/document.xml')?.data.toString()
    if(!xml)throw Error('缺少 Word 正文')
    return xml.replace(/<\/w:p>/g,'\n').replace(/<w:tab\b[^>]*>/g,'\t').replace(/<[^>]+>/g,'').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')
  }
  if(!/\.pdf$/i.test(name))throw Error('文件类型无效')
  const {getDocument}=await import('../vendor/pdf.min.mjs')
  const task=getDocument({data:new Uint8Array(buffer),isEvalSupported:false,disableFontFace:true,useSystemFonts:false})
  try{
    const doc=await task.promise
    let text=''
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n)
      const data=await page.getTextContent()
      text+=data.items.map(i=>(i.str||'')+(i.hasEOL?'\n':' ')).join('')+'\n'
      if(text.length>500000)throw Error('文档过长')
      page.cleanup()
    }
    return text
  }finally{await task.destroy()}
}
