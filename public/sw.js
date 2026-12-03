/* No private page/API caching: account transitions cannot expose prior content. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{let data;try{data=event.data.json();}catch{return;}event.waitUntil(self.registration.showNotification('POINT',{body:data.body||'새 소식을 확인해 보세요.',icon:'/icon',tag:data.jobId,data:{url:data.url,jobId:data.jobId}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const data=event.notification.data||{};const target=new URL(data.url||'/',self.location.origin);if(target.origin!==self.location.origin)return;if(data.jobId){target.searchParams.set('push',data.jobId);await fetch('/api/character/push/click',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobId:data.jobId})}).catch(()=>{});}await self.clients.openWindow(target.href);})());});
