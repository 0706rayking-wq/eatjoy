const crypto = require('node:crypto')
const root = 'https://firestore.googleapis.com/v1/projects/nangangeatjoycook/databases/(default)/documents/artifacts/kitchen-v16/public/data/'
const fail = (msg='無權操作或面談碼不正確',status=403)=>{throw Object.assign(new Error(msg),{status})}
const mac = data=>crypto.createHmac('sha256',process.env.INTERVIEW_2026_KEY).update(JSON.stringify(data)).digest('base64url')
const same = (a,b)=>typeof a==='string' && crypto.timingSafeEqual(Buffer.from(mac(a)),Buffer.from(mac(b)))
const valid = u=>u && /^09\d{8}$/.test(u.phone) && typeof u.name==='string' && u.name && /^(內場|外場|點心坊)正職人員$|^(內場|外場)主管$/.test(u.role)
const code = (branch,u)=>mac(['access',branch,u.phone,u.name,u.role]).slice(0,16)
const mayReview = (admin,actor,target)=>admin || (actor.role.endsWith('主管') && actor.phone!==target.phone && target.role===actor.role.slice(0,2)+'正職人員')
const strings = (a,n,max)=> {
 if(!Array.isArray(a)||a.length!==n||a.some(x=>typeof x!=='string'||x.length>max))fail('請檢查填寫內容',400)
 return a.map(x=>x.trim())
}
function processForm(data,b,admin,actor){
 const {action,branch}=b
 const id=u=>'p'+u.phone
 const mine=admin?null:data[id(actor)]
 const owns=r=>r&&actor&&r.role===actor.role&&r.name===actor.name&&r.phone===actor.phone
 if(mine&&!owns(mine))fail('人員資料已異動，請聯絡最高權限')
 if(action==='list'){
   const rows=Object.values(data).filter(r=>!['草稿','已退回'].includes(r.state)&&mayReview(admin,actor,r))
   const self=mine?{answers:mine.answers,rev:mine.rev,state:mine.state}:null
   return {self,rows}
 }
 if(action==='issue'&&admin&&valid(b.user))return {code:code(branch,b.user)}
 const personal=['draft','submit'].includes(action)
 const target=personal?actor:b.user
 if(!valid(target))fail()
 const old=data[id(target)]
 if((old?.rev||0)!==b.rev)fail('資料已更新，請重新載入',409)
 const rev=b.rev+1
 if(personal){
   if(old&&!['草稿','已退回'].includes(old.state))fail('已送出，需由主管退回')
   const answers=strings(b.answers,4,110)
   if(action==='submit'&&(!answers[0]||!answers[1]))fail('請完成前兩題',400)
   data[id(target)]={...old,...actor,branch,answers,rev,state:action==='submit'?'已送出':'草稿'}
 }else{
   if(!old||!mayReview(admin,actor,old)||!['已送出','已評核'].includes(old.state))fail()
   if(action==='return') Object.assign(old,{state:'已退回',rev})
   else if(action==='review'){
     const {ratings,notes,result,other,date}=b.review||{}
     if(!Array.isArray(ratings)||ratings.length!==6||ratings.some(i=>!Number.isInteger(i)||i<0||i>4)||!Number.isInteger(result)||result<0||result>5||typeof other!=='string'||other.length>28||typeof date!=='string'||(date&&!/^\d{4}-\d\d-\d\d$/.test(date)))fail('評核內容有誤',400)
     Object.assign(old,{rev,state:'已評核',review:{ratings,notes:strings(notes,3,110),result,other,date}})
   }else fail()
 }
 return null
}
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 try{
  const b=req.body||{}
  const {branch,pass,phone}=b
  if(req.method!=='POST'||!process.env.INTERVIEW_ADMIN_CODE||!process.env.INTERVIEW_2026_KEY||typeof branch!=='string'||!branch||branch.length>100||!pass||!req.headers.authorization?.startsWith('Bearer '))fail()
  const headers={Authorization:req.headers.authorization,'Content-Type':'application/json'}
  const admin=same(pass,process.env.INTERVIEW_ADMIN_CODE)
  let actor=null
  if(!admin){
    if(!/^09\d{8}$/.test(phone))fail()
    const response=await fetch(root+'users/'+phone,{headers})
    if(!response.ok)fail()
    const f=(await response.json()).fields
    const branches=f.branch?.arrayValue?.values?.map(v=>v.stringValue)||[f.branch?.stringValue]
    actor={phone,name:f.name?.stringValue,role:f.role?.stringValue}
    if(!valid(actor)||f.status?.stringValue!=='approved'||!branches.includes(branch)||!same(pass,code(branch,actor)))fail()
  }
  const url=root+'interview2026/'+mac(['branch',branch])
  const key=Buffer.from(mac(['data',branch]),'base64url')
  const r=await fetch(url,{headers})
  if(!r.ok&&r.status!==404)fail('面談儲存服務無法連線',503)
  const doc=r.ok?await r.json():null
  let data={}
  if(doc){
    const raw=Buffer.from(doc.fields.payload.stringValue,'base64')
    const d=crypto.createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
    d.setAuthTag(raw.subarray(12,28))
    data=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]).toString())
  }
  const result=processForm(data,b,admin,actor)
  if(result)return res.json(result)
  const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',key,iv)
  const body=Buffer.concat([c.update(JSON.stringify(data)),c.final()])
  const payload=Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')
  const condition=doc?'updateTime='+encodeURIComponent(doc.updateTime):'exists=false'
  const saved=await fetch(url+'?currentDocument.'+condition,{method:'PATCH',headers,body:JSON.stringify({fields:{payload:{stringValue:payload}}})})
  if(!saved.ok)fail('未儲存，請重新載入後再試',409)
  res.json({ok:true})
 }catch(e){res.status(e.status||500).json({error:e.status?e.message:'面談服務暫時無法使用'})}
}
