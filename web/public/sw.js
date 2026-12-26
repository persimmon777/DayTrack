// Офлайн-режим и быстрый запуск: приложение открывается сразу из сохранённой копии,
// а новая версия скачивается в фоне и показывается при следующем запуске.
const CACHE = 'daytrack-v3'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png']

// При установке сохраняются страница и все файлы, на которые она ссылается (код и стили).
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(SHELL)
    const html = await (await fetch('./index.html', { cache: 'no-store' })).text()
    const assets = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => m[1])
    await cache.addAll(assets)
  })())
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  const url = new URL(request.url)
  // Файлы сборки с хешем в имени не меняются: сначала из сохранённого.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(caches.match(request, { ignoreVary: true, ignoreSearch: true }).then((hit) => hit || fetch(request).then((response) => {
      const copy = response.clone()
      caches.open(CACHE).then((c) => c.put(request, copy))
      return response
    })))
    return
  }
  // Страница и прочее: сразу из сохранённого (запуск не ждёт сеть), а в фоне — свежая версия с сервера.
  // Если сохранённого ещё нет, ждём сеть.
  const refresh = fetch(request, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(CACHE)
      await cache.put(request, response.clone())
      // Файлы новой версии скачиваются заранее, чтобы следующий запуск тоже был мгновенным и работал без сети.
      if (request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
        const html = await response.clone().text()
        const assets = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => new URL(m[1], request.url).href)
        await Promise.all(assets.map((a) => cache.match(a, { ignoreVary: true }).then((hit) => hit || cache.add(a).catch(() => {}))))
      }
    }
    return response
  })
  event.respondWith(
    caches.match(request, { ignoreVary: true, ignoreSearch: request.mode === 'navigate' })
      .then((hit) => hit || (request.mode === 'navigate' ? caches.match('./index.html', { ignoreVary: true }) : undefined))
      .then((hit) => {
        if (hit) { event.waitUntil(refresh.catch(() => {})); return hit }
        return refresh.catch(() => caches.match('./index.html', { ignoreVary: true }))
      })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('./'))))
})
