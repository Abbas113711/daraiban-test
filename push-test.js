(() => {
  const status = document.querySelector("#pushStatus");
  const cancel = document.querySelector("#unsubscribe");
  const push = document.querySelector("#alerts");
  let registration, key;
  async function prepare() {
    if (!("serviceWorker" in navigator)) return;
    registration = await navigator.serviceWorker.ready;
    if (!registration.pushManager) return;
    cancel.hidden = !(await registration.pushManager.getSubscription());
    const response = await fetch("./api/v26/push", { cache: "no-store" });
    if (response.ok) key = (await response.json()).key;
  }
  prepare().catch(() => {});
  async function permitted() {
    if (!registration || !("Notification" in window)) {
      status.textContent =
        "از HTTPS و مرورگر سازگار استفاده کنید. در آیفون نسخهٔ نصب‌شده روی صفحهٔ اصلی را باز کنید.";
      return false;
    }
    if ((await Notification.requestPermission()) !== "granted") {
      status.textContent = "مجوز اعلان در تنظیمات دستگاه لازم است.";
      return false;
    }
    return true;
  }
  document.querySelector("#localTest").onclick = async () => {
    try {
      if (!(await permitted())) return;
      await registration.showNotification("دارایی‌بان آزمایشی", {
        body: "آزمون محلی دستگاه، بدون ارسال از سرور",
        icon: "./icon-192.png",
      });
      status.textContent = "درخواست اعلان محلی به دستگاه ارسال شد.";
    } catch {
      status.textContent = "اعلان محلی در این مرورگر در دسترس نیست.";
    }
  };
  const post = (method, sub) =>
    fetch("./api/v26/push", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
  push.onclick = async () => {
    if (!key) {
      status.textContent = "سرویس پوش آماده نیست. اعلان محلی را امتحان کنید.";
      prepare().catch(() => {});
      return;
    }
    push.disabled = true;
    try {
      if (!(await permitted())) return;
      const manager = registration.pushManager;
      const sub =
        (await manager.getSubscription()) ||
        (await manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        }));
      cancel.hidden = false;
      const response = await post("POST", sub);
      if (!response.ok) throw Error();
      status.textContent =
        response.status === 202
          ? "برنامه را ببندید. حدود ۱۲ ثانیه دیگر ارسال آزمایشی انجام می‌شود."
          : "سرویس پوش درخواست را پذیرفت. دریافت را روی گوشی بررسی کنید.";
    } catch {
      status.textContent =
        "ارسال آزمایشی ناموفق بود. مجوزها و تنظیمات سرور را بررسی کنید.";
    } finally {
      push.disabled = false;
    }
  };
  cancel.onclick = async () => {
    try {
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        const response = await post("DELETE", sub);
        await sub.unsubscribe();
        if (!response.ok) throw Error();
      }
      cancel.hidden = true;
      status.textContent = "اشتراک آزمایشی لغو شد.";
    } catch {
      status.textContent = "لغو کامل اشتراک تأیید نشد.";
    }
  };
})();
