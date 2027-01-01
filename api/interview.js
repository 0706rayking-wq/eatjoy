const crypto = require('node:crypto')
const root = 'https://firestore.googleapis.com/v1/projects/nangangeatjoycook/databases/(default)/documents/artifacts/kitchen-v16/public/data/'
const fail = (msg='無權操作或登入已失效，請重新登入廚務系統',status=403)=>{throw Object.assign(new Error(msg),{status})}
const mac = data=>crypto.createHmac('sha256',process.env.INTERVIEW_2026_KEY).update(JSON.stringify(data)).digest('base64url')
const same = (a,b)=>typeof a==='string' && crypto.timingSafeEqual(Buffer.from(mac(a)),Buffer.from(mac(b)))
const valid = u=>u && /^09\d{8}$/.test(u.phone) && typeof u.name==='string' && u.name && /^(內場|外場|點心坊)正職人員$|^(內場|外場)主管$/.test(u.role)
function session(subject){
 const payload=Buffer.from(JSON.stringify([subject,Date.now()+12*3600000])).toString('base64url')
 return payload+'.'+mac(['login',payload])
}
function identity(ticket){
 const [payload,sig]=String(ticket||'').split('.')
 if(!payload||!same(sig,mac(['login',payload])))fail()
 const [subject,expires]=JSON.parse(Buffer.from(payload,'base64url'))
 if(Date.now()>=expires)fail()
 return subject
}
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
  const {branch,phone,action}=b
  if(req.method!=='POST'||!process.env.INTERVIEW_2026_KEY||typeof branch!=='string'||!branch||branch.length>100||!req.headers.authorization?.startsWith('Bearer '))fail()
  const headers={Authorization:req.headers.authorization,'Content-Type':'application/json'}
  if(action==='adminLogin'){
    if(!process.env.KITCHEN_ADMIN_DIGEST||typeof b.password!=='string'||!same(crypto.createHash('sha256').update(b.password.toLowerCase()).digest('hex'),process.env.KITCHEN_ADMIN_DIGEST))fail('驗證碼錯誤')
    return res.json({ticket:session('admin')})
  }
  const login=action==='login'
  let subject
  if(b.bridge){
    const result=await fetch('https://asia-east1-littlebite-manager.cloudfunctions.net/kitchenBridge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'validate',session:b.bridge})})
    if(!result.ok)fail()
    subject=(await result.json()).account?.phone
    if(!/^09\d{8}$/.test(subject))fail()
  }else subject=login?phone:identity(b.ticket)
  const admin=!login&&subject==='admin'
  if(!admin&&subject!==phone)fail()
  let actor=null
  if(!admin){
    if(!/^09\d{8}$/.test(phone))fail()
    const response=await fetch(root+'users/'+phone,{headers})
    if(!response.ok)fail()
    const f=(await response.json()).fields
    const branches=f.branch?.arrayValue?.values?.map(v=>v.stringValue)||[f.branch?.stringValue]
    actor={phone,name:f.name?.stringValue,role:f.role?.stringValue}
    if(f.status?.stringValue!=='approved'||!branches.includes(branch))fail()
    if(login)return res.json({ticket:session(phone)})
    if(!valid(actor))fail()
  }
  const url=root+'interview2026/'+mac(['branch',branch])
  const key=Buffer.from(mac(['data',branch]),'base64url')
  async function read(url,key){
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
  return {data,doc}
  }
  async function write(url,key,{doc,data}){

  const iv=crypto.randomBytes(12), c=crypto.createCipheriv('aes-256-gcm',key,iv)
  const body=Buffer.concat([c.update(JSON.stringify(data)),c.final()])
  const payload=Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')
  const condition=doc?'updateTime='+encodeURIComponent(doc.updateTime):'exists=false'
  const saved=await fetch(url+'?currentDocument.'+condition,{method:'PATCH',headers,body:JSON.stringify({fields:{payload:{stringValue:payload}}})})
  if(!saved.ok)fail('未儲存，請重新載入後再試',409)
  }
  const form=await read(url,key)
  if(action==='toggle'&&!admin)fail()
  if(action==='list'||action==='book'||action==='toggle'){
    const view=processForm(form.data,{...b,action:'list'},admin,actor)
    // A single versioned calendar prevents simultaneous bookings across branches.
    const calendar=root+'interview2026/'+mac(['slots2027'])
    const calendarKey=Buffer.from(mac(['calendar-key2027']),'base64url')
    const record=await read(calendar,calendarKey)
    const bookings=record.data
    const lookup=p=>bookings[p]?.branch===branch?bookings[p].slot:null
    const overrides=bookings.settings||{}
    const people=Object.entries(bookings).filter(([id])=>id!=='settings')
    const taken=new Map(people.map(([id,item])=>[item.slot,item]))
    const cells=[]
    const now=Date.now()
    if(admin&&action==='list'){
      // Older reservations store only the branch and phone key.
      const branches=new Set(people.filter(([,item])=>!item.name).map(([,item])=>item.branch))
      await Promise.all([...branches].map(async store=>{
        const source=store===branch?form:await read(root+'interview2026/'+mac(['branch',store]),Buffer.from(mac(['data',store]),'base64url'))
        for(const [id,item] of people)if(item.branch===store&&!item.name)item.name=source.data['p'+id]?.name||'已預約'
      }))
    }
    const available=[]
    for(let n=2;n<=11;n++){
      const day=String(n).padStart(2,'0')
      for(let t=600;t<=1280;t+=40){
        const slot='2027-01-'+day+'T'+Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
        const open=overrides[slot]??(![8,9,10].includes(n)&&(n!==6||t>=960))
        const past=Date.parse(slot+':00+08:00')<=now
        const item=taken.get(slot)
        if(!item&&open&&!past)available.push(slot)
        if(admin)cells.push({slot,open,past,name:item?.name,branch:item?.branch})
      }
    }
    if(action==='list'){
      for(const row of view.rows)row.slot=lookup(row.phone)
      return res.json({...view,slot:admin?null:lookup(phone),available,cells:admin?cells:undefined})
    }
    if(action==='toggle'){
      const cell=cells.find(x=>x.slot===b.slot)
      if(!cell||cell.past||cell.branch||cell.open!==b.previous)fail('時段不可修改或已更新，請重新確認',409)
      overrides[b.slot]=!cell.open
      bookings.settings=overrides
      await write(calendar,calendarKey,record)
      return res.json({ok:true})
    }
    if(admin||!view.self||!['已送出','已評核'].includes(view.self.state)&&b.slot!==null)fail()
    const current=bookings[phone]
    if(current&&current.branch!==branch)fail('已在其他分店預約，請回原分店調整',400)
    if((current?.slot||null)!==b.previous)fail('預約已更新，請重新確認',409)
    if(b.slot===null&&current)delete bookings[phone]
    else if(available.includes(b.slot))bookings[phone]={branch,name:actor.name,slot:b.slot}
    else fail('時段已被預約或未開放，請重新選擇',409)
    await write(calendar,calendarKey,record)
  }else{
    processForm(form.data,b,admin,actor)
    await write(url,key,form)
  }
  res.json({ok:true})
 }catch(e){res.status(e.status||500).json({error:e.status?e.message:'面談服務暫時無法使用'})}
}
