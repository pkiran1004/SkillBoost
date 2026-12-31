const assets=['/logo.webp','/icon-192.png','/icon-512.png']
self.addEventListener('install',event=>event.waitUntil(caches.open('brand-v1').then(cache=>cache.addAll(assets))))
self.addEventListener('fetch',event=>{
const u=new URL(event.request.url)
if(u.origin===self.location.origin&&assets.includes(u.pathname))event.respondWith(caches.match(event.request).then(r=>r||fetch(event.request)))
})
