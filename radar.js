(() => {
  const dialog = document.querySelector("#radar"),
    signals = document.querySelector("#signals");
  const sound = document.querySelector("#sound");
  let timer,
    audio,
    generation = 0;
  const fmt = (x) => x.toLocaleString("fa-IR", { maximumFractionDigits: 2 });
  function line(parent, text, tag = "div") {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function beep() {
    if (!audio) return;
    const tone = audio.createOscillator(),
      gain = audio.createGain();
    gain.gain.value = 0.08;
    tone.connect(gain).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.25);
  }
  sound.onclick = async () => {
    audio ??= new AudioContext();
    await audio.resume();
    beep();
  };

  async function benchmark() {
    const panel = document.querySelector("#benchmark");
    try {
      const response = await fetch("./ai/results.json");
      const report = await response.json();
      panel.replaceChildren();
      line(panel, "فوریهٔ ۲۰۲۰ تا ژوئن ۲۰۲۱ · افت حداقل ۵٪ در پنج مشاهدهٔ بعدی");
      line(
        panel,
        "امتیاز بریر · عدد کمتر بهتر است. این اعداد احتمال افت امروز نیستند.",
      );
      const models = {
        base: "مبنای ثابت",
        conditional: "مبنای وضعیت بازار",
        logistic: "لجستیک",
        similar: "همسایه‌های مشابه",
        xgboost: "XGBoost",
        lightgbm: "LightGBM",
      };
      for (const [key, label] of Object.entries({
        all: "کل",
        bull: "صعودی",
        bear: "نزولی",
        flat: "خنثی",
      })) {
        const group = report.test[key];
        const block = line(panel, "", "details");
        line(block, label + " · " + fmt(group.base.n) + " مشاهده", "summary");
        for (const [model, title] of Object.entries(models))
          line(
            block,
            title +
              "  " +
              group[model].brier.toLocaleString("fa-IR", {
                minimumFractionDigits: 4,
                maximumFractionDigits: 4,
              }),
          );
      }
      line(panel, "آرشیو DeepNet · قیمت‌ها و صف‌ها تأیید رسمی نشده‌اند.");
    } catch {
      panel.textContent = "گزارش در دسترس نیست.";
    }
  }
  benchmark();
  async function recentReport() {
    const el = document.querySelector("#recent");
    try {
      const r = await (await fetch("./ai/recent.json")).json();
      const m = r.test.adapted;
      line(el, "آزمون جدید · ۱۵ نماد تا ۲۹ بهمن ۱۴۰۴", "strong");
      line(el, fmt(r.test.n) + " مشاهده · " + fmt(r.test.events) + " افت", "b");
      line(
        el,
        "مدل حساس‌تر " +
          fmt(m.hits) +
          " افت را یافت، اما " +
          fmt(m.flags - m.hits) +
          " هشدار کاذب داشت. داده‌ها از آرشیو پژوهشی ثانویه‌اند.",
      );
    } catch {
      el.textContent = "گزارش جدید در دسترس نیست.";
    }
  }
  recentReport();
  const scenarios = new Map();
  function scenario(card, h, value) {
    if (!(h.cost > 0 && value > 0)) return;
    const box = line(card, "", "details");
    line(box, "محاسبهٔ افت و حفاظت سود", "summary");
    const state = scenarios.get(h) ?? {
      peak: String(value / h.qty),
      drop: "8",
      fee: "0.5",
    };
    scenarios.set(h, state);
    line(
      box,
      "مقادیر فرضی‌اند. سقف هر سهم را از زمان خرید وارد کنید. تغییرات فقط تا بستن رادار می‌مانند.",
    );
    for (const [key, title] of [
      ["peak", "سقف هر سهم (تومان)"],
      ["drop", "افت از سقف (درصد)"],
      ["fee", "هزینهٔ فروش (درصد)"],
    ]) {
      const label = line(box, title, "label");
      const input = line(label, "", "input");
      input.inputMode = "decimal";
      input.value = state[key];
      input.oninput = () => {
        state[key] = input.value;
        update();
      };
    }
    const out = line(box, "", "div");
    out.setAttribute("aria-live", "polite");
    function update() {
      const number = (s) =>
        s.trim()
          ? Number(
              s
                .replace(/[۰-۹]/g, (x) => "۰۱۲۳۴۵۶۷۸۹".indexOf(x))
                .replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x))
                .replace(/[٬,]/g, "")
                .replace("٫", "."),
            )
          : NaN;
      const r = riskScenario(
        +h.cost,
        +h.qty,
        value,
        number(state.peak),
        number(state.drop),
        number(state.fee),
      );
      out.replaceChildren();
      if (!r) {
        line(
          out,
          "سقف نباید از قیمت فعلی کمتر باشد. درصد باید بین صفر و کمتر از صد باشد.",
        );
        return;
      }
      line(
        out,
        "افت از سقف " +
          fmt(r.drawdown) +
          "٪ · سربه‌سر " +
          fmt(r.breakEven) +
          " تومان",
      );
      line(out, "ارزش خالص سود یا زیان فعلی " + fmt(r.profit) + " تومان");
      line(
        out,
        "قیمت فرضی " +
          fmt(r.floor) +
          " · سود یا زیان خالص " +
          fmt(r.atFloor) +
          " تومان",
      );
      line(
        out,
        r.cushion > 0
          ? "فاصله تا از دست رفتن سود " + fmt(r.cushion) + "٪"
          : "پس از هزینه، سودی باقی نمی‌ماند.",
      );
    }
    update();
  }
  function show(data) {
    signals.replaceChildren();
    const holdings = rows.filter((x) => x.group === "سهام" && x.qty > 0);
    if (!data?.items?.length || !(data.expires > Date.now())) {
      line(signals, "دادهٔ معتبر و تازه در دسترس نیست. پیش‌بینی صادر نشد.", "p");
    } else {
      line(
        signals,
        "پوشش " +
          fmt(data.items.length) +
          " از " +
          fmt(data.total) +
          " نماد · " +
          new Date(data.at).toLocaleString("fa-IR"),
        "p",
      );
      line(
        signals,
        "فراوانی تاریخی رشد و افت حداقل ۳٪ در نمونه‌های مشابه، بدون اطمینان پیش‌بینی تأییدشده.",
      );
      const owned = (x) =>
        holdings.some((h) => normSymbol(h.symbol) === normSymbol(x.symbol));
      data.items.sort((a, b) => Number(owned(b)) - Number(owned(a)));
      for (const x of data.items) {
        const card = line(signals, "", "section");
        line(card, x.symbol + " · " + x.action, "strong");
        line(
          card,
          "قیمت " +
            fmt(x.price / 10) +
            " · میانگین ۲۰ جلسه " +
            fmt(x.ma / 10) +
            " تومان",
        );
        line(
          card,
          "خالص خرید حقیقی " +
            fmt(x.flow) +
            " سهم" +
            (x.pe ? " · P/E " + fmt(x.pe) : ""),
        );
        line(
          card,
          "مرز ریسک (۸٪ زیر سقف ۲۰ جلسه) " + fmt(x.stop / 10) + " تومان",
        );
        for (const r of x.results.filter((r) => r.frequency)) {
          line(
            card,
            fmt(r.horizon) +
              " روز · رشد " +
              fmt(r.frequency.up * 100) +
              "٪ · افت " +
              fmt(r.frequency.down * 100) +
              "٪ · " +
              fmt(r.n) +
              " مشابه",
          );
        }
      }
      timer = setTimeout(refresh, Math.max(1000, data.expires - Date.now()));
    }
    line(signals, "سبد سهام من · تومان", "h3");
    if (!holdings.length) line(signals, "سهمی ثبت نشده است.");
    for (const h of holdings) {
      const card = line(signals, "", "section");
      line(card, h.symbol + " · " + h.account, "strong");
      const matches =
        data?.expires > Date.now()
          ? data.items.filter(
              (x) => normSymbol(h.symbol) === normSymbol(x.symbol),
            )
          : [];
      const live = matches.length === 1 && h.marketEligible === true;
      const value = live ? (matches[0].price * h.qty) / 10 : Number(h.value);
      line(card, (live ? "ارزش روز " : "ارزش ثبت‌شده ") + fmt(value));
      if (h.cost == null) {
        line(card, "بهای خرید نامشخص");
        continue;
      }
      line(
        card,
        "میانگین خرید " +
          fmt(h.cost / h.qty) +
          " · سود و زیان " +
          fmt(value - h.cost),
      );
      scenario(card, h, value);
    }
  }
  async function refresh() {
    clearTimeout(timer);
    timer = null;
    const token = ++generation;
    show(null);
    let data;
    try {
      const res = await fetch("./api/v26", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) data = await res.json();
    } catch {}
    if (!dialog.open || token !== generation) return;
    show(data);
    timer ??= setTimeout(refresh, 300000);
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    scenarios.clear();
    generation++;
    clearTimeout(timer);
    timer = null;
    signals.replaceChildren();
  };
  window.openRadar = () => {
    dialog.showModal();
    refresh();
  };
})();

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
