const assert=require('node:assert/strict')
const handler=require('../api/interview')
process.env.KITCHEN_ADMIN_DIGEST=require('node:crypto').createHash('sha256').update('test-admin').digest('hex')
process.env.INTERVIEW_2026_KEY='test-key'
const people=['內場正職人員','內場主管','外場主管','內場主管','內場計時人員','點心坊正職人員'].map((role,i)=>({name:'測試'+i,role,phone:'090000000'+i}))
const docs={}
global.fetch=async(url,opt)=>{
 const key=url.split('?')[0]
 const u=people.find(p=>key.endsWith('/users/'+p.phone))
 if(u)return Response.json({fields:{...Object.fromEntries(Object.entries({...u,status:'approved',branch:'A'}).map(([k,v])=>[k,{stringValue:v}]))}})
 if(opt.method==='PATCH'){
   assert(!opt.body.includes('私密'))
   docs[key]={...JSON.parse(opt.body),updateTime:'2026-01-01T00:00:00Z'}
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
 assert.equal((await call(1,'list')).rows.length,0)
 await call(0,'submit',{...form,rev:1})
 await call(0,'draft',{...form,rev:2},403)
 await call(1,'submit',form)
 await call(5,'submit',form)
 assert.equal((await call(-1,'list')).rows.length,3)
 assert.equal((await call(3,'list')).rows.length,1)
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
