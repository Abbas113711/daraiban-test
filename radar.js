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
      if (live && value > h.cost)
        line(
          card,
          "مرز بررسی حفاظت سود " +
            fmt(Math.max(h.cost / h.qty, matches[0].stop / 10)),
        );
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

document.querySelector("#alerts").onclick = async function () {
  try {
    const registration = await navigator.serviceWorker.ready;
    const manager = registration.pushManager;
    const existing = await manager.getSubscription();
    if (existing) {
      const removed = await fetch("./api/v26/push", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: existing.endpoint }),
      });
      if (removed.ok && (await existing.unsubscribe()))
        this.textContent = "اشتراک آزمایشی حذف شد";
      return;
    }
    const response = await fetch("./api/v26/push");
    if (!response.ok) throw Error();
    const { key } = await response.json();
    const sub = await manager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    const result = await fetch("./api/v26/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    if (!result.ok) {
      await sub.unsubscribe();
      throw Error();
    }
    this.textContent = "حذف اشتراک آزمایشی";
  } catch {
    this.textContent = "آزمون اعلان در دسترس نیست";
  }
};
