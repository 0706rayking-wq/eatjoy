(()=>{
const questions=['今年對自己工作表現的整體評價？','目前工作上遇到的困難或需要改善的地方？','對主管、分店或公司有什麼建議？','明年度的工作目標及發展規劃？']
const metrics=['工作態度','出勤與紀律','專業能力','工作效率','團隊合作','責任感與主動性']
const notes=['值得肯定的表現','需要改善的事項','未來期許及發展方向']
const outcomes=['未選擇','維持現職','建議升遷','持續培育','加強輔導','其他']
const empty=()=>({ratings:Array(6).fill(0),notes:['','',''],result:0,other:'',date:''})
const department=r=>r.role.startsWith('點心坊')?'點心坊':r.role.slice(0,2)
async function printForms(rows){
 const w=window.open('','_blank')
 if(!w)throw Error('請允許開啟列印視窗')
 w.document.write('<!doctype html><title>2026 年終面談單</title><style>@page{size:A4;margin:0}body{margin:0}canvas{display:block;width:210mm;height:296.9mm;max-width:100%;break-after:page}canvas:last-child{break-after:auto}@media screen{canvas{height:auto;margin:auto}button{position:fixed;right:12px;top:12px;padding:12px}}@media print{button{display:none}}</style><button onclick="print()">列印</button>')
 w.document.close()
 const img=new Image()
 img.src='/assets/interview-2026.png'
 await img.decode()
 for(const r of rows){
   const canvas=w.document.createElement('canvas')
   canvas.width=2382;canvas.height=3368
   const ctx=canvas.getContext('2d')
   ctx.drawImage(img,0,0,canvas.width,canvas.height)
   ctx.scale(4,4)
   function line(s,x,y,width){
     ctx.font='11px sans-serif'
     ctx.fillText(s||'',x,y,width)
   }
   function answer(s,y){
     const chars=Array.from((s||'').replace(/\s+/g,' '))
     line(chars.slice(0,55).join(''),29,y,536)
     line(chars.slice(55).join(''),29,y+11,536)
   }
   line(r.name,90,81,65);line(window.BranchNames.display(r.branch),229,81,67)
   line(department(r),374,81,63);line(r.role.replace(department(r),''),490,81,65)
   r.answers.forEach((v,i)=>answer(v,[139,181,223,266][i]))
   const a=r.review||empty()
   a.ratings.forEach((v,i)=>{if(v)line('✓',[0,284,358,432,506][v],367+22*i,10)})
   a.notes.forEach((v,i)=>answer(v,[562,604,647][i]))
   if(a.result)line('✓',[0,29,108,186,264,29][a.result],a.result===5?745:725,10)
   if(a.result===5)line(a.other,82,744,265)
   line(a.date,456,805,102)
   w.document.body.append(canvas)
 }
 w.focus();w.print()
}
window.YearInterview=function({branch,user,admin,ticket,bridge,users,auth,BackButton,onBack}){
 const {useState}=React
 const [data,setData]=useState(null),[message,msg]=useState(''),[busy,setBusy]=useState(false)
 const [answers,setAnswers]=useState(['','','','']),[selected,select]=useState(null),[review,setReview]=useState(empty)
 const [filter,filterBy]=useState('全部')
 const [group,setGroup]=useState(null),[day,setDay]=useState(''),[changing,change]=useState(false)
 const panel=React.useRef(null)
 const groups=[[],[]]

 const slots=data?.available||[]
 const days=[...new Set(slots.map(s=>s.slice(0,10)))]
 const date=days.includes(day)?day:days[0]
 function time(s){
   const end=Number(s.slice(11,13))*60+Number(s.slice(14))+30
   return s.slice(11)+'–'+Math.floor(end/60)+':'+String(end%60).padStart(2,'0')
 }
 const when=s=>s.slice(5,10).replace('-','/')+' '+time(s)
 function book(slot){
   if(!confirm(slot?'確認'+(data.slot?'改期至':'預約 ')+when(slot)+'？':'取消 '+when(data.slot)+' 的面談預約？'))return
   run(async()=>{
     try{await api('book',{slot,previous:data.slot||null})}
     catch(e){await load(false);throw e}
     change(false);await load(false);msg(slot?'已預約 '+when(slot):'已取消預約')
   })
 }
 const manager=admin||user?.role?.endsWith('主管')
 const staff=users.filter(u=>u.status==='approved'&&[].concat(u.branch).includes(branch)&&/^(內場|外場|點心坊)正職人員$|^(內場|外場)主管$/.test(u.role)&&(admin||u.role===user?.role?.slice(0,2)+'正職人員'))
 if(manager)for(const u of staff){
   const row=data?.rows.find(r=>r.phone===u.phone)
   groups[row?0:1].push(row||u)
 }
 async function api(action,body={}){
   const token=await auth.currentUser.getIdToken()
   const res=await fetch('/api/interview',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,branch,phone:user?.phone,ticket,bridge,...body})})
   const json=await res.json()
   if(!res.ok)throw Error(json.error||'請重新登入')
   return json
 }
 async function run(fn){
   if(busy)return
   setBusy(true);msg('')
   try{await fn()}catch(e){msg(e.message)}finally{setBusy(false)}
 }
 async function load(reset=true){
   const d=await api('list')
   setData(d)
   if(reset)setAnswers(d.self?.answers||['','','',''])
   select(null)
 }
 React.useEffect(()=>{run(()=>load())},[ticket,bridge])
 const locked=['已送出','已評核'].includes(data?.self?.state)
 const rows=(data?.rows||[]).filter(r=>filter==='全部'||r.state===filter)
 const btn='border rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-50'
 const primary=btn+' bg-brand-red text-white'
 const input='block w-full p-3 border rounded-lg bg-white text-slate-900 mt-1 font-normal'
 const area=(label,value,change,disabled=false)=><label key={label} className="block text-sm">{label}<textarea className={input} rows="3" disabled={disabled} value={value} maxLength={110} onChange={e=>change(e.target.value)}/></label>
 function save(action){
   if(action==='submit'&&!confirm('送出後即鎖定，需主管退回才能修改。確定送出？'))return
   if(action==='return'&&!confirm('退回給本人修改？原評核仍保密。'))return
   run(async()=>{
     if(selected)await api(action,{user:selected,review,rev:selected.rev})
     else await api(action,{answers,rev:data.self?.rev||0})
     await load(!selected);msg(({draft:'草稿已儲存',submit:'已送出並鎖定',return:'已退回',review:'評核已儲存'})[action])
     if(action==='submit')requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'start'}))
   })
 }
 return <div style={{minWidth:0,maxWidth:"100%",boxSizing:"border-box"}} className="p-4 space-y-4 text-left">
 <BackButton title="2026 年終面談" onClick={onBack}/>
 <p>{window.BranchNames.display(branch)} · {admin?'最高權限':user.name+' / '+user.role}</p>
 {message&&<p className="sticky top-16 bg-white text-red-700 p-3 border rounded-lg z-10" role="status">{message}</p>}
 <fieldset style={{minWidth:0,maxWidth:"100%",boxSizing:"border-box",margin:0}} disabled={busy} className="space-y-4 min-w-0">
 {!data?<div>{busy?'正在載入面談單…':<button className={btn} onClick={()=>run(()=>load())}>重新載入</button>}</div>:selected?<>


 <button className={btn} onClick={()=>select(null)}>返回名單</button>
 <h2>{selected.name} · {selected.role}</h2>
 {selected.slot&&<p>預約面談：{when(selected.slot)}</p>}
 {questions.map((q,i)=><div key={q} className="text-sm">{q}<p className="font-normal whitespace-pre-wrap break-all">{selected.answers[i]||'未填'}</p></div>)}
 <h3 className="border-t pt-3">主管工作評核（選填）</h3>
 {metrics.map((m,i)=><label key={m} className="flex items-center justify-between">{m}<select className="p-2 border rounded-lg bg-white text-slate-900" value={review.ratings[i]} onChange={e=>setReview({...review,ratings:review.ratings.map((x,j)=>i===j?+e.target.value:x)})}>{['未評核','優良','良好','普通','待改善'].map((x,j)=><option key={x} value={j}>{x}</option>)}</select></label>)}
 {notes.map((n,i)=>area(n,review.notes[i],v=>setReview({...review,notes:review.notes.map((x,j)=>i===j?v:x)})))}
 <label className="block">面談結論<select className={input} value={review.result} onChange={e=>setReview({...review,result:+e.target.value})}>{outcomes.map((x,j)=><option key={x} value={j}>{x}</option>)}</select></label>
 {review.result===5&&<input className={input} placeholder="其他結論" maxLength={28} value={review.other} onChange={e=>setReview({...review,other:e.target.value})}/>}
 <label className="block">面談日期<input type="date" className={input} value={review.date} onChange={e=>setReview({...review,date:e.target.value})}/></label>
 <div className="flex flex-wrap gap-2"><button className={primary} onClick={()=>save('review')}>儲存評核</button><button className={btn} onClick={()=>run(()=>printForms([{...selected,review}]))}>列印面談單</button><button className={btn} onClick={()=>save('return')}>退回修改</button></div>
 </>:<>
 {admin&&data.cells&&<section className="space-y-2 min-w-0">
 <div className="flex flex-wrap justify-between items-center gap-2"><h2>全分店面談預約總表 · 2027 年 1 月</h2><button className={btn} onClick={()=>run(()=>load(false))}>重新整理</button></div>
 <p className="text-sm">已預約 {data.cells.filter(c=>c.branch).length} 人 · 可預約 {slots.length} 個時段 · 台灣時間</p>
 <div style={{overflow:'auto',maxHeight:'65vh',width:'100%',isolation:'isolate'}}>
 <table style={{borderCollapse:'separate',borderSpacing:3,whiteSpace:'nowrap',width:'100%',fontSize:13}}>
 <thead><tr>{['時段',...data.cells.filter((_,i)=>i%18===0).map(c=>'1/'+Number(c.slot.slice(8,10))+' 週'+'日一二三四五六'[new Date(c.slot.slice(0,10)).getUTCDay()])].map((label,i)=><th key={label} style={{position:'sticky',top:0,left:i?undefined:0,zIndex:i?2:3,background:'#244963',color:'white',padding:9}}>{label}</th>)}</tr></thead>
 <tbody>{data.cells.slice(0,18).map((first,i)=><tr key={first.slot}>
 <th style={{position:'sticky',left:0,zIndex:1,background:'#244963',color:'white',padding:6}}>{time(first.slot)}</th>
 {data.cells.filter((_,j)=>j%18===i).map(c=><td key={c.slot} style={{padding:0}}>
 <button disabled={!!c.branch||c.past} style={{width:'100%',minWidth:92,minHeight:52,padding:5,borderRadius:5,background:c.branch?'#165ba0':c.past?'#485569':c.open?'#d6f6e9':'#232a34',color:!c.branch&&c.open&&!c.past?'#125441':'white',opacity:1}}
 aria-label={when(c.slot)+' '+(c.branch?window.BranchNames.display(c.branch)+c.name:c.past?'已截止':c.open?'關閉時段':'開放時段')}
 onClick={()=>{
   if(!confirm('確定'+(c.open?'關閉':'開放')+'全分店 '+when(c.slot)+'？'))return
   run(async()=>{try{await api('toggle',{slot:c.slot,previous:c.open})}finally{await load(false)}})
 }}>{c.branch?<><small className="block">{window.BranchNames.display(c.branch)}</small>{c.name}</>:c.past?'已截止':c.open?'開放中':'已關閉'}</button>
 </td>)}</tr>)}</tbody></table>
 </div></section>}
 {!admin&&<details open className="space-y-3"><summary className="cursor-pointer">我的自我回顧 · {data.self?.state||'尚未填寫'}</summary>
 {questions.map((q,i)=>area((i+1)+'. '+q+(i<2?'（必填）':'（選填）'),answers[i],v=>setAnswers(answers.map((x,j)=>i===j?v:x)),locked))}
 {!locked&&<div className="flex gap-3"><button className={btn} onClick={()=>save('draft')}>暫存草稿</button><button className={primary} disabled={!answers[0].trim()||!answers[1].trim()} onClick={()=>save('submit')}>送出並鎖定</button></div>}</details>}
 {!admin&&(locked||data.slot)&&<section ref={panel} className="space-y-3 border-y py-4 scroll-mt-28">
 <h3>預約面談 · 2027 年 1 月</h3>
 {data.slot&&<><p>已預約 {when(data.slot)}</p><div className="flex gap-2">{locked&&<button className={btn} onClick={()=>change(!changing)}>{changing?'收起':'改期'}</button>}<button className={btn} onClick={()=>book(null)}>取消預約</button></div></>}
 {locked&&(!data.slot||changing)&&<><div className="flex justify-between items-center text-sm">台灣時間 · 每次 30 分鐘<button className={btn} onClick={()=>run(()=>load(false))}>更新時段</button></div>
 {date?<><select aria-label="面談日期" className={input} value={date} onChange={e=>setDay(e.target.value)}>{days.map(d=><option key={d} value={d}>{d.replaceAll('-','/')}（週{'日一二三四五六'[new Date(d).getUTCDay()]}）</option>)}</select>
 <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{slots.filter(s=>s.startsWith(date)).map(s=><button key={s} className={btn} onClick={()=>book(s)}>{time(s)}</button>)}</div></>:<p>目前沒有可預約時段</p>}</>}
 </section>}

 {manager&&<><div className="flex gap-2 flex-wrap items-center"><select className={btn+' bg-white text-slate-900'} value={filter} onChange={e=>filterBy(e.target.value)}>{['全部','已送出','已評核','未送出'].map(x=><option key={x}>{x}</option>)}</select>
 <button className={btn} disabled={!rows.length} onClick={()=>run(()=>printForms(rows))}>列印 {rows.length} 份</button><button className={btn} onClick={()=>run(()=>load(false))}>重新整理</button></div>
 {filter==='未送出'?staff.filter(u=>!data.rows.some(r=>r.phone===u.phone)).map(u=><p key={u.phone}>{u.name} · {u.role}</p>):rows.length?rows.map(r=><button className={btn+' w-full text-left'} key={r.phone} onClick={()=>{select(r);setReview(r.review||empty());msg('')}}>{r.name} · {r.role} <span className="float-right">{r.state} ›</span>{r.slot&&<span className="block">{when(r.slot)}</span>}</button>):<p>目前沒有符合的面談單</p>}</>}
 {manager&&<section className="space-y-2">
 <div className="grid grid-cols-2 gap-2">{['已填寫','尚未填寫'].map((label,i)=><button key={i} aria-expanded={group===i} className={(group===i?primary:btn)+' text-left'} onClick={()=>setGroup(group===i?null:i)}>{label}<span className="block text-2xl">{groups[i].length} 人</span></button>)}</div>
 <p className="text-xs">以送出為準，草稿及退回待修改不計入已填寫。</p>
 {group!==null&&(groups[group].length?groups[group].map(u=>group===0?<button key={u.phone} className={btn+' w-full text-left'} onClick={()=>{select(u);setReview(u.review||empty());msg('')}}>{u.name} · {u.role}<span className="block text-xs">{u.slot?when(u.slot):'尚未預約'}</span></button>:<p key={u.phone}>{u.name} · {u.role}</p>):<p>無人員</p>)}
 </section>}

 </>}
 </fieldset></div>
}
})()
