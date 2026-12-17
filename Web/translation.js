"use strict";
// Work is enqueued by live speech events only. Opening a note, seeking,
// switching the display mode or changing a language never enqueues old text.
const TranslationQueue = (() => {
  function create({ local, remote, show, report, delay = {} }) {
    let running = true,
      ending = false,
      current,
      localDraft,
      remoteDraft,
      utterance = 0;
    let localBusy = false,
      remoteBusy = false;
    let localTimer,
      remoteTimer,
      due = Infinity,
      nextRequest = 0;
    const spoken = [],
      finals = [],
      ready = [];
    const pending = new Set();

    function live(job) {
      return (
        job.final ||
        (current &&
          current.utterance === job.utterance &&
          current.target === job.target &&
          (current === job ||
            current.text.toLowerCase().startsWith(job.text.toLowerCase())))
      );
    }
    function paint(job, value, settled, issue = "") {
      if (!running || !live(job)) return;
      if (value) job.shown = value;
      show(job, value || job.shown || "", settled, issue);
    }
    function finish(job, value, issue = "") {
      if (job.final) pending.delete(job);
      paint(job, value, true, issue);
    }
    function schedule(wait) {
      const when = Math.max(Date.now() + wait, nextRequest);
      if (!running || when >= due || remoteBusy) return;
      clearTimeout(remoteTimer);
      due = when;
      remoteTimer = setTimeout(send, Math.max(0, when - Date.now()));
    }
    async function send() {
      due = Infinity;
      if (!running || remoteBusy) return;
      const first = ready[0] || remoteDraft;
      if (!first) return;
      const batch = [];
      while (
        ready.length &&
        ready[0].target === first.target &&
        batch.length < 10
      )
        batch.push(ready.shift());
      if (remoteDraft && remoteDraft.target === first.target) {
        if (current && current.utterance === remoteDraft.utterance)
          batch.push(current);
        remoteDraft = null;
      }
      if (!batch.length) return;
      remoteBusy = true;
      nextRequest = Date.now() + (delay.gap ?? 1400);
      try {
        const result = await remote({
          source: first.source,
          target: first.target,
          context: first.context,
          lines: batch.map((job, id) => ({
            id,
            text: job.text,
            partial: !job.final,
          })),
        });
        if (!running) return;
        for (const [id, job] of batch.entries()) {
          const translated =
            Array.isArray(result?.lines) &&
            result.lines.find((x) => x?.id === id)?.text;
          if (typeof translated === "string" && translated.trim())
            finish(job, translated.trim().slice(0, 5000));
          else failure(job);
        }
      } catch {
        for (const job of batch) failure(job);
      } finally {
        remoteBusy = false;
        if (ready.length || remoteDraft) schedule(0);
      }
    }
    function failure(job) {
      if (!running) return;
      if (job.final && !job.shown && !job.retried) {
        job.retried = true;
        ready.push(job);
        return;
      }
      if (job.final) {
        finish(job, job.shown, job.shown ? "仅本机初译" : "未能翻译");
        report(
          job.shown
            ? "模型校准暂不可用，保留本机译文。"
            : "翻译暂不可用，已保留原文。",
        );
      }
    }

    // There is at most one in-flight local request. Superseded fragments
    // cost nothing; committed sentences take priority and are never dropped.
    async function pump() {
      if (!running || localBusy) return;
      clearTimeout(localTimer);
      localTimer = null;
      const job = finals.shift() || localDraft;
      if (!job) return;
      if (job === localDraft) localDraft = null;
      localBusy = true;
      let value;
      try {
        value = await local({
          source: job.source,
          target: job.target,
          text: job.text,
        });
      } catch {}
      localBusy = false;
      if (!running) return;
      if (live(job)) {
        const text = typeof value === "string" ? value.trim() : "";
        if (!job.cloud) {
          finish(job, text, text ? "" : "缺少本机翻译");
          if (!text) report("本机翻译暂不可用，可在设置中下载语言包。");
        } else if (job.final) {
          if (text) paint(job, text, false);
          ready.push(job);
          // Batch dictionary corrections. Without a language pack the cloud
          // request supplies the first translation, so send it immediately.
          schedule(
            ending || !text ? (delay.commit ?? 180) : (delay.review ?? 5300),
          );
        } else if (text) {
          paint(job, text, false);
        } else if (job.text.length >= 3) {
          remoteDraft = job;
          schedule(delay.fallback ?? 180);
        }
      }
      if (finals.length) pump();
      else if (localDraft) queueDraft();
    }
    function queueDraft() {
      if (!localBusy && !localTimer)
        localTimer = setTimeout(pump, delay.fragment ?? 205);
    }
    function clearDraft() {
      utterance++;
      current = localDraft = remoteDraft = null;
      clearTimeout(localTimer);
      localTimer = null;
    }
    function push({ index, text, final, source, target, cloud }) {
      if (!running || !text || source === target) return;
      if (!final && current?.text === text && current.target === target) return;
      ending = false;
      // A final result may differ from the last live hypothesis. Never save
      // the latter as a translation of the former.
      const job = {
        index,
        text,
        final,
        source,
        target,
        cloud,
        context: spoken.slice(-3),
        utterance,
      };
      if (final) {
        clearDraft();
        spoken.push(text.slice(-450));
        if (spoken.length > 3) spoken.shift();
        pending.add(job);
        finals.push(job);
        pump();
      } else {
        current = localDraft = job;
        queueDraft();
      }
    }
    return {
      push,
      clearDraft,
      busy: () => !!pending.size,
      end() {
        ending = true;
        clearDraft();
        if (ready.length) schedule(delay.commit ?? 180);
      },
      dispose() {
        running = false;
        clearDraft();
        clearTimeout(remoteTimer);
        pending.clear();
      },
    };
  }
  return { create };
})();
if (typeof module !== "undefined") module.exports = TranslationQueue;
