"use strict";
const LiveCaptions = (() => {
  const languages = {
    auto: "英译中 · 中译英",
    "zh-Hans": "简体中文",
    "zh-Hant": "繁體中文",
    en: "English",
    ja: "日本語",
    ko: "한국어",
    es: "Español",
    fr: "Français",
    de: "Deutsch",
    pt: "Português",
    it: "Italiano",
    ar: "العربية",
    ru: "Русский",
    hi: "हिन्दी",
    nl: "Nederlands",
    th: "ไทย",
    vi: "Tiếng Việt",
    id: "Bahasa Indonesia",
  };
  let prefs, queue, lastIssue, startAt;
  function pair(language = doc.language, selected = prefs.target) {
    const source = language === "zh-zh" ? "zh-Hans" : "en";
    return {
      source,
      target:
        selected === "auto" ? (source === "en" ? "zh-Hans" : "en") : selected,
    };
  }
  function summary(language) {
    const { source, target } = pair(language);
    if (prefs.mode === "source" || source === target) return "字幕只显示原文。";
    return (
      (prefs.mode === "target" ? "字幕译为" : "双语字幕，译文为") +
      languages[target] +
      "。"
    );
  }
  function init(value = {}) {
    prefs = {
      mode: ["source", "target"].includes(value?.mode) ? value.mode : "both",
      target: Object.hasOwn(languages, value?.target) ? value.target : "auto",
    };
    $("captionMode").value = prefs.mode;
    $("lines").dataset.display = prefs.mode;
    $("captionMode").onchange = () => {
      const lines = $("lines"),
        top = lines.getBoundingClientRect().top;
      const previous = [...lines.children].find(
        (el) => el.getBoundingClientRect().bottom > top,
      );
      const y = previous?.getBoundingClientRect().top;
      prefs.mode = $("captionMode").value;
      lines.dataset.display = prefs.mode;
      if (prefs.mode === "source") {
        queue?.clearDraft();
        removeDraft();
        startAt = doc.captions.length;
      }
      if (mode && captionFollow) latestCaption();
      else if (previous)
        lines.scrollTop += previous.getBoundingClientRect().top - y;
      Workspace.preference("captions", prefs).catch(toast);
      if (mode === "record" && prefs.mode === "source")
        toast("已暂停翻译，原文继续记录。");
    };
  }
  function removeDraft() {
    const label = $("provisional")?.querySelector(".words");
    label?.querySelector(".translation")?.remove();
    label?.classList.remove("translated");
  }
  function settings() {
    const field = mk("div", "field translation-field");
    const label = mk("label", "", "字幕译文语言"),
      select = mk("select");
    select.id = "targetLanguage";
    label.htmlFor = select.id;
    for (const [v, name] of Object.entries(languages))
      select.add(new Option(name, v));
    select.value = prefs.target;
    const info = mk("div", "row"),
      status = mk("span", "hint"),
      download = action(
        "下载语言包",
        async () => {
          const chosen = pair(
            mode ? doc.language : $("lang").value,
            select.value,
          );
          download.disabled = select.disabled = true;
          status.textContent = "正在准备系统翻译语言包…";
          try {
            const result = await mac("downloadTranslation", chosen);
            if (result === "installed") {
              lastIssue = null;
              await check();
            } else status.textContent = "未下载语言包，可稍后重试。";
          } catch {
            status.textContent = "未能准备系统语言包，请稍后重试。";
          } finally {
            download.disabled = select.disabled = false;
          }
        },
        "small outline",
      );
    download.id = "downloadTranslation";
    download.hidden = true;
    status.id = "translationStatus";
    status.setAttribute("role", "status");
    info.append(status, download);
    field.append(label, select, info);
    $("lang").parentElement.after(field);
    let request = 0;
    async function check() {
      const ticket = ++request;
      const { source, target } = pair(
        mode ? doc.language : $("lang").value,
        select.value,
      );
      download.hidden = true;
      if (source === target) {
        status.textContent = "译文语言与原文相同，当前只显示一行。";
        return;
      }
      const service = $("service").value;
      status.textContent = "正在检查本机语言包…";
      const result = await mac("translationStatus", { source, target }).catch(
        () => "unsupported",
      );
      if (ticket !== request || !field.isConnected) return;
      download.hidden = result !== "supported";
      const local = service === "local";
      status.textContent =
        (result === "installed"
          ? local
            ? "本机翻译已就绪。"
            : "本机先译，所选模型结合课堂术语校准。"
          : (result === "supported"
              ? "本机缺少语言包，"
              : "本机不支持这组语言，") +
            (local ? "仅本机模式保留原文。" : "由所选模型翻译。")) +
        "只翻译新听到的内容。";
    }
    for (const el of [select, $("lang"), $("service")])
      el.addEventListener("change", check);
    check();
  }
  async function apply() {
    if ($("targetLanguage").value === prefs.target) return;
    prefs.target = $("targetLanguage").value;
    queue?.clearDraft();
    removeDraft();
    lastIssue = null;
    await Workspace.preference("captions", prefs);
  }
  function put(label, text, language, issue = "") {
    let el = label.querySelector(".translation");
    if (!el) {
      el = mk("span", "translation");
      label.append(el);
    }
    el.lang = language;
    el.classList.toggle("unavailable", !text);
    el.textContent = text || issue;
    el.title = (languages[language] || "") + (issue ? " · " + issue : "");
    label.classList.toggle("translated", !!text);
  }
  function restore(label, c) {
    if (c.translation?.text)
      put(label, c.translation.text, c.translation.language);
  }
  function reset() {
    queue?.dispose();
    lastIssue = null;
    startAt = doc.captions.length;
    const lesson = doc;
    queue = TranslationQueue.create({
      local: (args) => mac("translateLocal", args),
      remote: async (data) => {
        if (doc !== lesson || account.provider === "local")
          throw Error("仅本机");
        const b =
          doc.blocks.find((x) => x.id === doc.book?.active) ||
          doc.blocks.at(-1);
        // Explicit allowlist. In particular, do not serialize the note,
        // its margin conversations, file names or the recording.
        const heading = b?.title?.slice(0, 90);
        const terms = (b?.terms || []).slice(-12).map((t) => t.word);
        const topic = (b?.points || [])
          .slice(-3)
          .map((t) => String(t).slice(0, 160));
        return infer(
          "translate",
          { ...data, terminology: { heading, terms, topic } },
          lesson,
        );
      },
      report: (message) => {
        if (lastIssue !== message) toast(message);
        lastIssue = message;
      },
      show: (job, text, settled, issue) => {
        if (doc !== lesson) return;
        const c = job.final ? lesson.captions[job.index] : null;
        if (job.final && c?.text !== job.text) return;
        const row = $(job.final ? "line-" + job.index : "provisional");
        if (!row) return;
        if (c && text) {
          c.translation = { language: job.target, text };
          save();
        }
        put(row.querySelector(".words"), text, job.target, issue);
        if (captionFollow) latestCaption();
      },
    });
  }
  function receive(data) {
    if (mode !== "record" || isDemo() || prefs.mode === "source") return;
    const { source, target } = pair();
    if (source === target) return;
    const index = doc.captions.length - (data.final ? 1 : 0);
    if (index < startAt) return;
    queue.push({
      index,
      source,
      target,
      text: data.text,
      final: data.final,
      cloud: account.provider !== "local",
    });
  }
  function draft(row, data) {
    if (!row.firstChild) {
      const words = mk("div", "words");
      words.append(mk("span", "original"));
      row.append(mk("span", "time"), words);
    }
    row.firstChild.textContent = Core.time(data.start);
    row.querySelector(".original").textContent = data.text;
  }
  return {
    init,
    settings,
    apply,
    receive,
    restore,
    draft,
    reset,
    summary,
    end: () => queue?.end(),
    busy: () => queue?.busy(),
  };
})();
