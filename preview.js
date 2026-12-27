/* Preview only: signs the demo's admin in and opens a view */
(async()=>{const q=new URLSearchParams(location.search);const s=ms=>new Promise(r=>setTimeout(r,ms));await s(900);const c=x=>{const e=document.querySelector(x);if(e)e.click();};
if(q.get('as')!=='none'){c('[data-act="demo"][data-v="'+(q.get('as')||'900000001')+'"]');await s(500);}
if(q.get('v')){c('#nav [data-v="'+q.get('v')+'"]');await s(700);}
for(const x of (q.get('do')||'').split('~').filter(Boolean)){c(x);await s(500);}
if(q.get('y'))scrollTo(0,+q.get('y'));if(q.get('to')){const e=document.querySelector(q.get('to'));if(e)scrollTo(0,e.getBoundingClientRect().top+scrollY-8);}})();