const assert=require('node:assert/strict')
const handler=require('../api/interview')
process.env.KITCHEN_ADMIN_DIGEST=require('node:crypto').createHash('sha256').update('test-admin').digest('hex')
process.env.INTERVIEW_2026_KEY='test-key'
const people=['內場正職人員','內場主管','外場主管','內場主管','內場計時人員','點心坊正職人員'].map((role,i)=>({name:'測試'+i,role,phone:'090000000'+i}))
const docs={}
Date.now=()=>Date.parse('2027-01-01T10:00:00+08:00')
let version=0
global.fetch=async(url,opt)=>{
 if(url.endsWith('/kitchenBridge')){
   const {session,action}=JSON.parse(opt.body)
   return action==='validate'&&session==='mock-session'?Response.json({account:people[1]}):new Response(null,{status:401})
 }
 const key=url.split('?')[0]
 const u=people.find(p=>key.endsWith('/users/'+p.phone))
 if(u)return Response.json({fields:{...Object.fromEntries(Object.entries({...u,status:'approved',branch:'A'}).map(([k,v])=>[k,{stringValue:v}]))}})
 if(opt.method==='PATCH'){
   assert(!opt.body.includes('私密'))
   const condition=docs[key]?'updateTime='+docs[key].updateTime:'exists=false'
   if(!url.endsWith(condition))return new Response(null,{status:409})
   docs[key]={...JSON.parse(opt.body),updateTime:String(++version)}
 }
 return docs[key]?Response.json(docs[key]):new Response(null,{status:404})
}
const codes=[]
async function call(i,action,body={},expected=200){
 let status=200,result
 await handler({method:'POST',headers:{authorization:'Bearer test'},body:{branch:'A',action,phone:people[i]?.phone,ticket:codes[i],...body}},
 {setHeader(){},status(v){status=v;return this},json(x){result=x}})
 assert.equal(status,expected,JSON.stringify(result))
 return result
}
;(async()=>{
 await call(-1,'adminLogin',{password:'wrong'},403)
 codes[-1]=(await call(-1,'adminLogin',{password:'test-admin'})).ticket
 for(let i=0;i<people.length;i++)codes[i]=(await call(i,'login')).ticket
 await call(0,'list',{ticket:codes[1]},403)
 await call(4,'list',{},403)
 await call(0,'list',{ticket:'fake',admin:true},403)
 const form={answers:['一','二','',''],rev:0}
 await call(0,'submit',{...form,answers:['一','','','']},400)
 await call(0,'draft',form)
 const slot='2027-01-06T16:00', previous=null
 await call(0,'book',{slot,previous},403)
 assert.equal((await call(1,'list')).rows.length,0)
 await call(0,'submit',{...form,rev:1})
 await call(0,'draft',{...form,rev:2},403)
 await call(1,'submit',form)
 await call(5,'submit',form)
 const {available}=await call(0,'list')
 const blocked='2027-01-08T10:00'
 assert.equal((await call(1,'list')).cells,undefined)
 await call(1,'toggle',{slot:blocked,previous:false},403)
 await call(-1,'toggle',{slot:blocked,previous:false})
 assert((await call(0,'list')).available.includes(blocked))
 await call(-1,'toggle',{slot:blocked,previous:false},409)
 await call(-1,'toggle',{slot:blocked,previous:true})
 assert.equal(available.length,117)
 assert.equal(available.at(-1),'2027-01-11T21:20')
 for(const s of ['2027-01-06T15:20','2027-01-08T10:00','2027-01-09T10:00','2027-01-10T10:00'])await call(0,'book',{slot:s,previous},409)
 await Promise.all([call(0,'book',{slot,previous}),call(5,'book',{slot,previous},409)])
 const board=(await call(-1,'list',{branch:'B'})).cells
 assert.equal(board.length,180)
 assert.equal(board.find(c=>c.slot===slot).name,people[0].name)
 assert.equal(board.find(c=>c.slot===slot).branch,'A')
 await call(-1,'toggle',{slot,previous:true},409)
 assert.equal((await call(1,'list')).rows[0].slot,slot)
 assert(!(await call(2,'list')).available.includes(slot))
 await call(5,'book',{slot,previous},409)
 await call(0,'book',{slot:available[0],previous:slot})
 await call(0,'book',{slot:null,previous:available[0]})
 assert.equal((await call(0,'list')).available.length,117)
 assert.equal((await call(-1,'list')).rows.length,3)
 assert.equal((await call(3,'list')).rows.length,1)
 const linked={ticket:null,bridge:'mock-session'}
 assert.equal((await call(1,'list',linked)).rows.length,1)
 await call(1,'list',{...linked,branch:'B'},403)
 await call(2,'list',linked,403)
 await call(1,'list',{...linked,bridge:'expired'},403)
 assert.equal((await call(2,'list')).rows.length,0)
 await call(1,'list',{branch:'B'},403)
 await call(2,'return',{user:people[0],rev:2},403)
 await call(3,'return',{user:people[1],rev:1},403)
 await call(1,'review',{user:people[0],rev:2,review:{notes:['私密','',''],ratings:[0,1,2,3,4,0],date:'',result:0,other:''}})
 assert(!JSON.stringify(await call(0,'list')).includes('私密'))
 await call(1,'return',{user:people[0],rev:3})
 await call(0,'submit',{...form,rev:4})
 assert(!JSON.stringify(await call(0,'list')).includes('私密'))
 assert.equal((await call(1,'list')).rows[0].review.notes[0],'私密')
 console.log('interview checks passed')
})()
