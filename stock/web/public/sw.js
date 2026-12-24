// 앱을 켜면 서버를 기다리지 않고 저장해 둔 대기 화면(launch.html)부터 보여준다. 잔고가 보이는 화면은 저장하지 않는다.
const SHELL = "shell-6";
const FILES = ["/launch.html", "/icon-2-192.png"];

self.addEventListener("install", (event) => event.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  // 주소가 "/" 그대로이거나 알림이 연 "/?s=종목" 일 때만. 대기 화면이 부르는 "/?live" 는 서버로 간다
  const launch = request.mode === "navigate" && url.pathname === "/" && (!url.search || /^\?s=[0-9A-Za-z.]{1,8}$/.test(url.search));
  if (!launch && url.pathname !== "/icon-2-192.png") return;
  const path = launch ? "/launch.html" : url.pathname;
  const fresh = caches.open(SHELL).then(async (cache) => {
    const res = await fetch(path, { cache: "no-cache" });
    if (res.ok && !res.redirected) await cache.put(path, res.clone());
    return res;
  });
  event.waitUntil(fresh.catch(() => {}));
  event.respondWith(caches.match(path).then((saved) => saved || fetch(request)));
});

/** 알림이 휴대폰에 닿았다고 서버에 알린다 (설정 화면의 '받음' 표시) */
async function received(id) {
  if (!id) return;
  try {
    const sub = await self.registration.pushManager.getSubscription();
    await fetch("/api/push/ack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, endpoint: sub && sub.endpoint }) });
  } catch {
    /* 회신은 못 해도 알림은 보인다 */
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title || "주식 알리미", {
        body: data.body || "",
        icon: "/icon-2-192.png",
        data: { url: data.url || "/" },
      }),
      received(data.id),
    ]),
  );
});

/** 알림을 누르면 이미 열려 있는 앱을 앞으로 가져와 그 주소로 옮기고, 없으면 새로 연다 (종목 알림은 /?s=코드 로 그 종목이 펼쳐진다) */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.location.origin));
      if (open && "focus" in open) {
        return open.focus().then((c) => (c && "navigate" in c ? c.navigate(url) : undefined));
      }
      return self.clients.openWindow(url);
    }),
  );
});
