/* 사이트를 https://artdocent.co.kr/orsay-2026 로 옮겨 오프라인 캐시를 더 쓰지 않습니다.
 * 예전에 방문해 설치된 서비스 워커를 대체해, 저장된 캐시를 지우고 스스로 등록을 해제한 뒤 열린 탭을 새로 고칩니다. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("orsay-")) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url).catch(() => {});
    })(),
  );
});
