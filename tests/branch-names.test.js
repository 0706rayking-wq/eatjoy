const assert = require('node:assert/strict');
require('../branch-names.js');
const api = globalThis.BranchNames;
function mock(data) {
 const writes=[];
 return {writes, runTransaction:async fn=>{
  const staged=[];
  await fn({get:async()=>({exists:true,data:()=>data}),set:(ref,value,options)=>staged.push({ref,value,options})});
  writes.push(...staged);
 }};
}
(async()=>{
 api.set({old:'新店名'});
 assert.equal(api.display('old'),'新店名');
 assert.equal(api.display('other'),'other');
 const data={list:['old','other'],names:{other:'其他店'},extra:1};
 const db=mock(data);
 await api.renameBranch(db,'branches','old',' 新店名 ');
 assert.deepEqual(data.list,['old','other']);
 assert.deepEqual(db.writes[0],{ref:'branches',value:{names:{other:'其他店',old:'新店名'}},options:{merge:true}});
 for(const name of ['','其他店','other','x'.repeat(41),'a\nb']) await assert.rejects(api.renameBranch(mock(data),'branches','old',name));
 await assert.rejects(api.renameBranch(mock(data),'branches','missing','新名稱'));
 const zones={zones:[{id:'1',name:'湯區',extra:5},{id:'2',name:'菜區'}]};
 const zdb=mock(zones);
 await api.renameZone(zdb,'zones','1','熱湯區');
 assert.deepEqual(zdb.writes[0].value.zones,[{id:'1',name:'熱湯區',extra:5},{id:'2',name:'菜區'}]);
 await assert.rejects(api.renameZone(mock(zones),'zones','1','菜區'));
 await assert.rejects(api.renameZone(mock(zones),'zones','missing','新區'));
 await assert.rejects(api.renameBranch({runTransaction:async()=>{throw Error('offline');}},'branches','old','新店'));
 console.log('Branch and zone rename: stable IDs, merge preservation, validation and failures PASS');
})().catch(error=>{console.error(error);process.exitCode=1;});
