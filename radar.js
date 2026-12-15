"use strict";
(() => {
  const fmt = (n) =>
    Number(n).toLocaleString("fa-IR", { maximumFractionDigits: 2 });
  function line(parent, text, tag = "div") {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const panel = document.createElement("dialog");
  panel.id = "radar";
  panel.dir = "rtl";
  panel.setAttribute("aria-label", "رادار سبد");
  panel.innerHTML = `<header><strong>دیدبان سهم</strong><button id="dismiss26" aria-label="بستن رادار">بستن</button></header>
    <section class="forecast26" aria-label="پیش‌بینی جهت سهم">
      <strong>پیش‌بینی جهت سهم</strong>
      <p id="liveDirection26" role="status"></p>
      <details id="archiveDirection26" open>
        <summary>امتحان مدل با دادهٔ تاریخی</summary>
        <label for="directionSymbol26">نماد</label>
        <select id="directionSymbol26"><option value="">انتخاب نماد</option></select>
        <p id="directionContext26"></p>
        <div id="directionResult26" aria-live="polite"></div>
      </details>
    </section>
    <details id="positionTools26" class="section26"><summary>محاسبهٔ سناریوی سبد</summary><div id="positions26"></div></details>
    <details id="marketTools26" class="section26"><summary>قیمت‌ها و استعلام نماد</summary>
      <div class="toolbar26"><button id="reload26">دریافت قیمت</button><p id="feed26" role="status"></p></div>
      <input type="search" placeholder="جست‌وجوی نماد" aria-label="جست‌وجوی نماد" id="query26">
      <button id="single26">استعلام مستقیم از بورس</button>
      <div id="lookup26" role="status"></div><div id="tape26"></div>
      <details id="manual26"><summary>ورود فایل قیمت</summary>
        <p>فقط فایل JSON بازار را وارد کنید، نه پشتیبان سبد.</p>
        <button id="source26">باز کردن منبع بورس ↗</button>
        <input id="file26" type="file" accept=".json,.txt,application/json,text/plain" aria-label="فایل بازار">
        <textarea id="paste26" rows="2" dir="ltr" maxlength="8388608" placeholder="JSON"></textarea>
        <button id="load26">نمایش دادهٔ دستی</button>
        <div id="import26" role="status"></div>
      </details>
    </details>
    <details id="archive26" class="section26"><summary>نتایج آزمون تاریخی</summary>
    <div id="recent"></div><div id="benchmark"></div></details>`;
  document.body.append(panel);
  const find = (id) => panel.querySelector("#" + id);
  function mountDirection() {
    // Keep existing market tools usable in older cached copies of the app.
    if (typeof Direction26 === "undefined" || typeof D26_DIRECTION_ARTIFACT === "undefined") {
      find("liveDirection26").textContent = "پیش‌بینی در دسترس نیست.";
      return;
    }
    const artifact = D26_DIRECTION_ARTIFACT;
    const status = Direction26.liveStatus();
    if (status.kind === "unavailable")
      find("liveDirection26").textContent = "پیش‌بینی زنده آماده نیست؛ داده و مدل زنده هنوز تأیید نشده‌اند.";
    const select = find("directionSymbol26");
    for (const row of artifact.rows)
      line(select, row.symbol, "option").value = row.symbol;
    const context = find("directionContext26");
    line(context, "روز نمونه: ", "span");
    line(context, artifact.asOf.replaceAll("-", "/").replace(/\d/g, x => fmt(+x)), "bdi").dir = "ltr";
    line(context, " شمسی · نه پیش‌بینی امروز. رشد/افت یعنی تغییر بیش از ۱٪.", "span");
    select.onchange = () => {
      const region = find("directionResult26");
      region.replaceChildren();
      if (!select.value) return;
      const result = Direction26.archive(artifact, select.value);
      if (!result) {
        line(region, "دادهٔ کافی برای این نماد نیست.");
        return;
      }
      for (const row of result.results) {
        const card = line(region, "", "div");
        card.className = "directionRow26";
        line(card, fmt(row.days) + " روز معاملاتی", "strong");
        const values = Direction26.formatPercentages(row.probability);
        const grid = line(card, "", "div");
        grid.className = "directionOdds26";
        for (const [key, label] of [[2,"رشد"],[0,"افت"],[1,"خنثی"]]) {
          const item = line(grid, label, "span");
          line(item, fmt(values[key]) + "٪", "b");
        }
      }
    };
  }
  mountDirection();
  async function benchmark() {
    const panel = document.querySelector("#benchmark");
    try {
      const report = await bridge.report("results");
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
      const r = await bridge.report("recent");
      const m = r.test.adapted;
      line(el, "آزمون تاریخی · ۱۵ نماد تا ۲۹ بهمن ۱۴۰۴", "strong");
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
  function metric(grid, label, value, unit) {
    const cell = line(grid, "", "div");
    line(cell, label, "small");
    const amount = line(cell, fmt(value), "bdi");
    amount.dir = "ltr";
    line(cell, unit, "small").className = "unit26";
  }
  const scenarios = new Map();
  function scenario(card, h, value, holdingKey) {
    if (!(h.cost > 0 && value > 0)) return;
    const box = line(card, "", "details");
    line(box, "اگر قیمت افت کند…", "summary");
    const state = scenarios.get(holdingKey) ?? {
      peak: undefined,
      drop: "8",
      fee: "0.5",
    };
    box.open = state.box?.open ?? false;
    state.box = box;
    scenarios.set(holdingKey, state);
    line(box, "اعداد زیر فرضی‌اند و تا بستن رادار می‌مانند.", "small");
    const fields = line(box, "", "div");
    fields.className = "fields26";
    for (const [key, title] of [
      ["peak", "سقف سهم (تومان)"],
      ["drop", "افت از سقف (٪)"],
      ["fee", "کارمزد فروش (٪)"],
    ]) {
      const label = line(fields, title, "label");
      const input = line(label, "", "input");
      input.inputMode = "decimal";
      input.value = state[key] ?? String(value / h.qty);
      input.oninput = () => {
        state[key] = input.value;
        update();
      };
    }
    const out = line(box, "", "div");
    out.className = "metrics26";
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
        number(state.peak ?? String(value / h.qty)),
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
      metric(out, "قیمت فرضی هر سهم", r.floor, "تومان");
      metric(out, "سود/زیان خالص فرضی", r.atFloor, "تومان");
      metric(out, "سربه‌سر هر سهم", r.breakEven, "تومان");
      metric(out, "سود/زیان خالص فعلی", r.profit, "تومان");
      metric(out, "افت از سقف", r.drawdown, "درصد");
      if (r.cushion > 0) metric(out, "فاصله تا سربه‌سر", r.cushion, "درصد");
    }
    update();
  }
  let feed = [],
    undated = [],
    stamp = 0,
    manual = false,
    busy = false,
    notice = "برای دریافت قیمت امروز لمس کنید";
  const valid = () =>
    feed.length && Date.now() - stamp < 300000 && MarketDay.current(feed[0]);
  const time = () =>
    new Date(stamp).toLocaleTimeString("fa-IR", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      minute: "2-digit",
    });
  const hasList = () =>
    valid() || (undated.length && Date.now() - stamp < 300000);
  function status() {
    const card = document.getElementById("market26");
    if (card) {
      card.querySelector("small").textContent = valid()
        ? fmt(feed.length) +
          (manual ? " نماد · ورود دستی " : " نماد امروز · دریافت ") +
          time()
        : hasList()
          ? "فهرست بدون تاریخ · فقط مشاهده"
          : notice;
      card.classList.toggle("fresh", !!valid() && !manual);
    }
  }
  function tape() {
    const box = find("tape26");
    box.replaceChildren();
    const query = normSymbol(find("query26").value);
    if (!hasList()) return;
    const list = [...(valid() ? feed : []), ...undated].filter((q) =>
      normSymbol(q.lVal18AFC).includes(query),
    );
    if (query)
      list.sort(
        (a, b) =>
          Number(normSymbol(b.lVal18AFC) === query) -
          Number(normSymbol(a.lVal18AFC) === query),
      );
    if (!list.length) line(box, "نماد پیدا نشد.");
    for (const q of list.slice(0, 8)) {
      const row = line(box, "", "section");
      const name = line(row, q.lVal18AFC, "b");
      if (!MarketDay.current(q)) line(name, "بدون تاریخ", "small");
      line(row, fmt(q.pClosing / 10) + " تومان", "span");
      const diff =
        q.priceYesterday > 0 ? (q.pClosing / q.priceYesterday - 1) * 100 : null;
      const tag = line(row, diff == null ? "—" : fmt(diff) + "٪", "b");
      tag.dir = "ltr";
      tag.className = diff > 0 ? "up26" : diff < 0 ? "down26" : "";
    }
  }
  function positions() {
    if (!panel.open) return;
    const box = find("positions26");
    box.replaceChildren();
    const stocks = rows.filter((h) => h.group === "سهام" && +h.qty > 0);
    if (!stocks.length)
      line(
        box,
        "پس از ثبت سهم و بهای خرید، می‌توانید اثر افت و هزینهٔ فروش را ببینید.",
      );
    for (const h of stocks) {
      const item = line(box, "", "article");
      line(item, h.symbol + " · " + h.account, "strong");
      const match =
        valid() && h.marketEligible !== false
          ? feed.filter((q) => normSymbol(q.lVal18AFC) === normSymbol(h.symbol))
          : [];
      const priced = match.length === 1;
      const value = (priced ? match[0].pClosing * h.qty : h.value) / 10;
      line(
        item,
        (priced
          ? manual
            ? "ارزش با دادهٔ دستی "
            : "ارزش با پایانی امروز "
          : "ارزش ثبت‌شده ") +
          fmt(value) +
          " تومان",
      );
      if (!(h.cost > 0)) {
        line(item, "بهای خرید نامشخص");
        continue;
      }
      line(
        item,
        "میانگین خرید " +
          fmt(h.cost / 10 / h.qty) +
          " · سود و زیان " +
          fmt(value - h.cost / 10) +
          " تومان",
      );
      // IDs survive row copies and distinguish the same symbol in different lots.
      const key = h.id == null ? h : JSON.stringify([h.id, h.account, h.symbol]);
      scenario(item, { cost: h.cost / 10, qty: h.qty }, value, key);
    }
  }
  function paint() {
    status();
    find("feed26").textContent = valid()
      ? (manual ? "دادهٔ دستی · منبع تأیید نشده · " : "پایانی بورس · ") +
        MarketDay.label(feed[0].dEven) +
        (manual ? " · ورود " : " · دریافت ") +
        time() +
        " تهران · بدون تغییر سبد"
      : notice;
    if (hasList() && undated.length) {
      const note =
        fmt(undated.length) +
        " ردیف بی‌تاریخ فقط برای مشاهده؛ در سبد و هشدار استفاده نمی‌شوند.";
      find("feed26").textContent = valid()
        ? find("feed26").textContent + " · " + note
        : (manual ? "ورود دستی" : "دریافت از بازار") +
          " · " +
          time() +
          " تهران · " +
          note;
    }
    tape();
    positions();
  }
  async function dated(hit) {
    const { closingPriceInfo: q } = await bridge.quote(
      "ClosingPrice/GetClosingPriceInfo/" + hit.insCode,
    );
    return {
      ...MarketDay.verifiedDetail(q, hit.insCode, hit),
      lVal18AFC: hit.lVal18AFC,
    };
  }
  async function byName(symbol, known) {
    let hits = known.filter(
      (x) => normSymbol(x.lVal18AFC) === normSymbol(symbol),
    );
    if (!hits.length) {
      const result = await bridge.quote(
        "Instrument/GetInstrumentSearch/" + encodeURIComponent(symbol),
      );
      hits = result.instrumentSearch.filter(
        (r) =>
          normSymbol(r.lVal18AFC) === normSymbol(symbol) &&
          /^\d{1,20}$/.test(String(r.insCode)),
      );
    }
    if (hits.length !== 1) throw Error("ambiguous");
    const detail = await dated(hits[0]);
    if (!MarketDay.current(detail)) throw Error("stale");
    return [detail];
  }
  async function resolveHoldings() {
    const held = new Set(
      rows
        .filter(
          (h) =>
            h.marketEligible !== false &&
            +h.qty > 0 &&
            ["سهام", "صندوق سهامی"].includes(h.group),
        )
        .map((h) => normSymbol(h.symbol)),
    );
    const candidates = undated.filter((x) => held.has(normSymbol(x.lVal18AFC)));
    const queue = candidates
      .filter(
        (x) =>
          candidates.filter(
            (y) => normSymbol(y.lVal18AFC) === normSymbol(x.lVal18AFC),
          ).length === 1,
      )
      .slice(0, 12);
    const start = Date.now();
    async function next() {
      while (panel.open && queue.length && Date.now() - start < 12000) {
        const hit = queue.shift();
        try {
          const checked = MarketDay.partition([await dated(hit)]).today;
          if (!checked.length) continue;
          feed.push(checked[0]);
          undated = undated.filter((x) => x.insCode !== hit.insCode);
        } catch {
          /* Keep the explicitly undated observation for read-only inspection. */
        }
      }
    }
    await Promise.all([next(), next()]);
  }
  find("source26").onclick = () => bridge.openFeed();
  find("load26").onclick = async () => {
    if (busy) return;
    const file = find("file26").files[0];
    const hint = find("import26");
    try {
      if (file?.size > 8388608) throw Error("size");
      const text = file ? await file.text() : find("paste26").value;
      const snapshot = MarketDay.snapshot(text);
      if (!snapshot.today.length && !snapshot.undated.length) {
        hint.textContent = "قیمت معتبر امروز تهران پیدا نشد.";
        return;
      }
      if (!panel.open || busy) return;
      manual = true;
      feed = snapshot.today;
      undated = snapshot.undated;
      stamp = Date.now();
      find("query26").value = "";
      find("manual26").open = false;
      hint.textContent = "داده فقط برای مشاهده است. سبد تغییر نکرد.";
      paint();
    } catch (e) {
      hint.textContent =
        e.message === "size"
          ? "فایل خالی یا بیش از ۸ مگابایت است."
          : "قالب این داده با پاسخ بازار سازگار نیست.";
    } finally {
      find("file26").value = "";
      find("paste26").value = "";
    }
  };
  async function refresh(symbol = "") {
    if (busy) return;
    const previousStamp = stamp;
    const known = !manual && hasList() ? [...feed, ...undated] : [];
    stamp = Date.now();
    find("lookup26").textContent = "";
    busy = true;
    manual = false;
    find("single26").disabled = find("reload26").disabled = true;
    feed = [];
    undated = [];
    notice = "در حال بررسی بازار…";
    paint();
    try {
      const data = symbol ? await byName(symbol, known) : await bridge.market();
      const parsed = MarketDay.partition(data);
      feed = parsed.today;
      undated = parsed.undated;
      if (!symbol && undated.length) {
        paint();
        await resolveHoldings();
      }
      stamp = Date.now();
      if (!feed.length) notice = "قیمت امروز موجود نیست. سبد تغییر نکرد.";
    } catch (err) {
      if (symbol && known.length) {
        stamp = previousStamp;
        const previous = MarketDay.partition(known);
        feed = previous.today;
        undated = previous.undated;
      }
      notice =
        err.message === "stale"
          ? "تاریخ معامله مربوط به امروز نیست. سبد تغییر نکرد."
          : err.message === "ambiguous"
            ? "نماد دقیق و یکتا پیدا نشد."
            : err.message === "offline"
              ? "اینترنت دستگاه قطع است."
              : err.message === "identity"
                ? "شناسهٔ نماد تأیید نشد."
                : "قیمت تازه دریافت نشد؛ سبد تغییر نکرد.";
      if (symbol && known.length) find("lookup26").textContent = notice;
    } finally {
      busy = false;
      find("single26").disabled = find("reload26").disabled = false;
      paint();
    }
  }
  find("dismiss26").onclick = () => panel.close();
  find("reload26").onclick = () => refresh();
  find("single26").onclick = () => {
    const symbol = find("query26").value.trim();
    if (!/^[آ-ی۰-۹a-zA-Z0-9‌ ]{2,40}$/.test(symbol)) {
      find("feed26").textContent = "نماد کامل را وارد کنید.";
      return;
    }
    refresh(symbol);
  };
  find("query26").oninput = tape;
  panel.onclose = () => {
    scenarios.clear();
    find("file26").value = "";
    find("paste26").value = "";
    find("positions26").replaceChildren();
    find("query26").value = "";
  };
  const back = window.closePage8;
  window.closePage8 = () => {
    if (panel.open) {
      panel.close();
      return true;
    }
    return back();
  };
  function mount() {
    const hero = document.querySelector("#screen .hero8");
    if (!hero || document.getElementById("market26")) return;
    const card = document.createElement("button");
    card.id = "market26";
    card.innerHTML = `<svg width="35" height="35" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="18" cy="18" r="15"/><circle cx="18" cy="18" r="8"/><path d="M18 18L30 6M3 18h4m22 0h4M18 3v4m0 22v4"/><circle cx="12" cy="13" r="2" fill="currentColor"/></svg><span><b>دیدبان سهم</b><small></small></span><i>‹</i>`;
    card.onclick = () => {
      panel.showModal();
      paint();
      if (!hasList()) refresh();
    };
    hero.after(card);
    status();
  }
  new MutationObserver(mount).observe(document.getElementById("screen"), {
    childList: true,
  });
  mount();
  setInterval(() => {
    if ((undated.length || feed.length) && !hasList()) {
      undated = [];
      feed = [];
      notice = "اعتبار قیمت‌ها تمام شد";
      paint();
    }
    if (
      panel.open &&
      !document.hidden &&
      !busy &&
      !manual &&
      !find("manual26").open &&
      Date.now() - stamp >= 300000 &&
      navigator.onLine
    )
      refresh();
  }, 30000);
})();

(() => {
  const icons = [
    "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
    "M3 6h17v14H3ZM3 6l14-3v3M15 11h5v4h-5Z",
    "M3 12a9 9 0 1 0 3-6L3 9m0-5v5h5m4-2v6l4 2",
    "M4 21V10h3v11ZM11 21V3h3v18ZM18 21V7h3v14Z",
    "M3 18l6-7 4 3 8-10m-7 0h7v7",
    "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8 11l3 3 5-6",
  ];
  function draw() {
    document.querySelectorAll("#nav button span").forEach((el, i) => {
      if (icons[i])
        el.innerHTML =
          '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
          icons[i] +
          '"/></svg>';
    });
  }
  new MutationObserver(draw).observe(document.getElementById("nav"), {
    childList: true,
  });
  draw();
})();
