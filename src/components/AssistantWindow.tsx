"use client";

import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpIcon, ClipboardDocumentIcon, HandThumbDownIcon, HandThumbUpIcon, MicrophoneIcon, StopIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { HandThumbDownIcon as HandThumbDownSolidIcon, HandThumbUpIcon as HandThumbUpSolidIcon } from "@heroicons/react/24/solid";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { useDiscreet } from "@/hooks/useDiscreet";
import { useLocale } from "@/contexts/LocaleContext";
import { useToast } from "@/contexts/ToastContext";
import { accountPaydayRule } from "@/lib/finance/accountPayday";
import { useAccountChoice } from "@/hooks/useAccountChoice";
import { isGuestUser } from "@/lib/guest/session";
import { guestBudgets, guestCategories, guestExpenses, guestOpenings, guestTransactions } from "@/lib/guest/data";
import { forecastBudgetsFromRows } from "@/lib/finance/variableForecast";
import { AssistantChart, AssistantBar } from "@/lib/finance/assistantChart";
import { assistantBlocks, assistantReplyPlainText } from "@/lib/finance/assistantReply";
import type { AssistantFeedback, AssistantMessage } from "@/lib/finance/assistantConversation";
import { operationsFromBank } from "@/lib/finance/spendingAgent";
import { formatMoney, formatMonthLabel, formatShortMonth, formatTransactionDate } from "@/lib/i18n/messages";

import { ASSISTANT_FORECAST_KEY, saveAssistantEvidence } from "@/lib/finance/assistantSource";

type Turn = AssistantMessage & { chart?: AssistantChart | null; source?: string | null; context?: string; forecast?: string; accountId?: string; answerIndex?: number };

type DictationRecognition = {
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type DictationSession = { stop?: () => void; abort?: () => void; cancel?: () => void };

const dictationPauseMs = 1_000;

function startDictationMeter(
  input: Promise<MediaStream>,
  getWaveform: () => HTMLDivElement | null,
  onAudioLevel?: (level: number, time: number) => void,
) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!window.AudioContext || (reduceMotion && !onAudioLevel)) return;

  const context = new AudioContext();
  let frame = 0;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    void context.close().catch(() => undefined);
  };

  void context.resume().catch(stop);
  void input.then((stream) => {
    if (stopped) return;
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let lastSample = -Infinity;
    const draw = (time: number) => {
      if (!stopped) frame = requestAnimationFrame(draw);
      if (time - lastSample < 50) return;
      lastSample = time;
      analyser.getFloatTimeDomainData(samples);
      if (onAudioLevel) {
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        onAudioLevel(Math.sqrt(energy / samples.length), time);
      }
      const bars = reduceMotion ? undefined : getWaveform()?.children;
      if (bars?.length) {
        const samplesPerBar = Math.floor(samples.length / bars.length);
        for (let index = 0; index < bars.length; index += 1) {
          let peak = 0;
          const end = (index + 1) * samplesPerBar;
          for (let sample = index * samplesPerBar; sample < end; sample += 1) {
            peak = Math.max(peak, Math.abs(samples[sample]));
          }
          const level = Math.min(1, 0.1 + Math.max(0, peak - 0.015) * 9);
          (bars[index] as HTMLElement).style.transform = `scaleY(${level})`;
        }
      }
    };
    frame = requestAnimationFrame(draw);
  }).catch(stop);

  return stop;
}

const ASSISTANT_INTRO_KEY = "availo.assistant-intro";

function useAssistantFrame() {
  const [frame, setFrame] = useState<{ lift: number; room: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const lift = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      const mobile = window.innerWidth < 1024;
      const reserved = mobile ? (lift > 0 ? 88 : 176) : 96;
      setFrame({ lift, room: Math.max(Math.round(viewport.height - reserved), 240) });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return frame;
}

function useAssistantIntro() {
  const [entrance, setEntrance] = useState<"pending" | "intro" | "ready">("pending");
  useLayoutEffect(() => {
    const seen = window.localStorage.getItem(ASSISTANT_INTRO_KEY) === "1";
    setEntrance(seen ? "ready" : "intro");
  }, []);
  return entrance;
}

const CHAT_MARK = "M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 0 1-.825-.242m9.345-8.334a2.126 2.126 0 0 0-.476-.095 48.64 48.64 0 0 0-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0 0 11.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155";

function loaderIsVisible() {
  return document.querySelector("[data-availo-loading]") != null;
}

function AssistantGlyph({ draw }: { draw: boolean }) {
  const path = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    const line = path.current;
    if (!line) return;
    const length = line.getTotalLength();
    line.style.strokeDasharray = `${length}`;
    line.style.strokeDashoffset = draw ? `${length}` : "0";
    if (!draw) return;
    let animation: Animation | undefined;
    let timer = 0;
    const start = () => {
      if (loaderIsVisible()) {
        timer = window.setTimeout(start, 80);
        return;
      }
      window.localStorage.setItem(ASSISTANT_INTRO_KEY, "1");
      animation = line.animate(
        [{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
        { duration: 1400, easing: "ease-in-out", fill: "forwards" },
      );
    };
    timer = window.setTimeout(start, 80);
    return () => {
      window.clearTimeout(timer);
      animation?.cancel();
    };
  }, [draw]);
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true">
      <path ref={path} d={CHAT_MARK} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function replyText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => (
    part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : <span key={index}>{part}</span>
  ));
}

function chartLabel(label: string, locale: "fr" | "en") {
  return /^\d{4}-\d{2}$/.test(label) ? formatShortMonth(label, locale).replace(".", "") : label;
}

function AssistantHistogram({ bars, locale }: { bars: AssistantBar[]; locale: "fr" | "en" }) {
  const max = Math.max(...bars.map((bar) => bar.cents), 1);
  return (
    <div className="mt-3 flex items-end gap-1.5 border-t border-gray-200 pt-3 dark:border-white/10">
      {bars.map((bar) => (
        <div key={bar.label} className="flex min-w-0 flex-1 flex-col items-center">
          <span className="max-w-full truncate text-[10px] tabular-nums text-gray-500">{formatMoney(bar.cents, locale)}</span>
          <div className="mt-1 w-full rounded-t-md bg-[#6D4AFF]" style={{ height: `${Math.round(Math.max(bar.cents / max, 0.08) * 88)}px` }} />
          <span className="mt-1 max-w-full truncate text-[10px] text-gray-500">{chartLabel(bar.label, locale)}</span>
        </div>
      ))}
    </div>
  );
}

function AssistantBars({ bars, locale }: { bars: AssistantBar[]; locale: "fr" | "en" }) {
  const max = Math.max(...bars.map((bar) => bar.cents), 1);
  return (
    <div className="space-y-2">
      {bars.map((bar) => (
        <div key={bar.label}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0 truncate">{bar.label}</span>
            <span className="shrink-0 tabular-nums text-gray-500">{formatMoney(bar.cents, locale)}</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#6D4AFF]" style={{ width: `${Math.max((bar.cents / max) * 100, 4)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function readChart(value: unknown): AssistantChart | null {
  if (!value || typeof value !== "object") return null;
  const chart = value as { type?: unknown; bars?: unknown };
  if ((chart.type !== "histogram" && chart.type !== "bars") || !Array.isArray(chart.bars)) return null;
  const bars = chart.bars.flatMap((bar) => {
    if (!bar || typeof bar !== "object") return [];
    const row = bar as { label?: unknown; cents?: unknown };
    if (typeof row.label !== "string" || typeof row.cents !== "number" || row.cents <= 0) return [];
    return [{ label: row.label, cents: row.cents }];
  });
  return bars.length >= 2 ? { type: chart.type, bars } : null;
}

function AssistantReply({ text, chart, source, context, locale, sourceLabel, detailsLabel, onOpenSource }: {
  text: string;
  chart?: AssistantChart | null;
  source?: string | null;
  context?: string;
  locale: "fr" | "en";
  sourceLabel: string;
  detailsLabel: string;
  onOpenSource: () => void;
}) {
  const blocks = assistantBlocks(text);
  const headline = blocks[0]?.type === "paragraph" ? blocks.shift() : undefined;
  const details = blocks.map((block, index) => {
    if (block.type === "paragraph") return <p key={index}>{replyText(block.text)}</p>;
    const List = block.ordered ? "ol" : "ul";
    return (
      <List key={index} className={`space-y-1 pl-4 ${block.ordered ? "list-decimal" : "list-disc"}`}>
        {block.items.map((item, itemIndex) => <li key={itemIndex}>{replyText(item)}</li>)}
      </List>
    );
  });
  return (
    <div className="space-y-2">
      {headline?.type === "paragraph" ? <p className="text-base font-semibold leading-snug">{replyText(headline.text)}</p> : details}
      {context && <p className="text-xs text-gray-600 dark:text-[#A6ADBE]">{context}</p>}
      {source && (
        <Link href={source} onClick={onOpenSource} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[#A2185C] hover:underline dark:text-[#FF74B1]">
          {sourceLabel} <span aria-hidden="true">›</span>
        </Link>
      )}
      {chart?.type === "histogram" && <AssistantHistogram bars={chart.bars} locale={locale} />}
      {chart?.type === "bars" && <AssistantBars bars={chart.bars} locale={locale} />}
      {headline && details.length > 0 && (
        <details className="border-t border-gray-200 pt-2 dark:border-white/10">
          <summary className="cursor-pointer text-sm font-medium">{detailsLabel}</summary>
          <div className="mt-2 space-y-2 text-gray-700 dark:text-gray-200">{details}</div>
        </details>
      )}
    </div>
  );
}

function AssistantReplyActions({ content, feedback, onRate, discreet }: {
  content: string;
  feedback?: AssistantFeedback;
  onRate: (value: AssistantFeedback) => void;
  discreet: boolean;
}) {
  const { t } = useLocale();
  const { showSuccess, showError } = useToast();
  const copyBlocked = discreet && /\p{N}/u.test(content);
  const actionClass = "grid size-9 place-items-center rounded-lg hover:bg-black/5 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-flow-primary disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-white";
  const inactive = "text-gray-500 dark:text-[#A6ADBE]";
  const copyLabel = t(copyBlocked ? "assistantCopyDiscreet" : "assistantCopy");

  const copy = async () => {
    if (copyBlocked) return;
    try {
      await navigator.clipboard.writeText(assistantReplyPlainText(content));
      showSuccess(t("assistantCopied"));
    } catch {
      showError(t("assistantCopyError"));
    }
  };

  return (
    <div role="group" aria-label={t("assistantReplyActions")} className="mt-1 flex items-center gap-0.5">
      {([
        ["up", "assistantHelpful", HandThumbUpIcon, HandThumbUpSolidIcon],
        ["down", "assistantNotHelpful", HandThumbDownIcon, HandThumbDownSolidIcon],
      ] as const).map(([value, label, OutlineIcon, SolidIcon]) => {
        const selected = feedback === value;
        const Icon = selected ? SolidIcon : OutlineIcon;
        return (
          <button key={value} type="button" aria-label={t(label)} title={t(label)} aria-pressed={selected}
            onClick={() => onRate(value)}
            className={`${actionClass} ${selected ? "bg-[#6D4AFF]/10 text-[#5935D6] dark:text-[#C4B5FD]" : inactive}`}>
            <Icon aria-hidden="true" className="size-4" />
          </button>
        );
      })}
      <button type="button" aria-label={copyLabel} title={copyLabel} disabled={copyBlocked} onClick={copy} className={`${actionClass} ${inactive}`}>
        <ClipboardDocumentIcon aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export function AssistantWindow() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { selectedId, defaultId, selectAccount } = useAccountChoice();
  const { locale, t } = useLocale();
  const { discreet } = useDiscreet();
  const entrance = useAssistantIntro();
  const reduceMotion = useReducedMotion();
  const trace = entrance === "intro" && !reduceMotion;
  const frame = useAssistantFrame();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [requestingMicrophone, setRequestingMicrophone] = useState(false);
  const [needsTranscription, setNeedsTranscription] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const { showError } = useToast();
  const recognition = useRef<DictationSession | null>(null);
  const waveform = useRef<HTMLDivElement>(null);
  const releaseMicrophone = useRef<(() => void) | undefined>(undefined);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const memory = useRef<AssistantMessage[]>([]);
  const userId = user?.id;

  useEffect(() => {
    if (!open || !userId || pathname === "/auth") return;
    return () => {
      const active = recognition.current;
      if (!active) return;
      recognition.current = null;
      releaseMicrophone.current?.();
      releaseMicrophone.current = undefined;
      active.abort?.();
      setRequestingMicrophone(false);
      setDictating(false);
      setTranscribing(false);
    };
  }, [open, userId, pathname]);

  useEffect(() => {
    if (entrance === "intro" && reduceMotion) window.localStorage.setItem(ASSISTANT_INTRO_KEY, "1");
  }, [entrance, reduceMotion]);

  useEffect(() => {
    const openWindow = () => setOpen(true);
    window.addEventListener("availo-open-assistant", openWindow);
    return () => window.removeEventListener("availo-open-assistant", openWindow);
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [turns.length, pending, open]);

  if (pathname === "/auth" || pathname === "/onboarding" || pathname === "/search" || !user) return null;

  async function toggleDictation(useTranscription = false) {
    if (recognition.current) {
      if (requestingMicrophone || transcribing) recognition.current.cancel?.();
      else recognition.current.stop?.();
      return;
    }

    if (!window.isSecureContext) {
      showError(t("assistantDictationSecureContext"));
      return;
    }

    const speech = window as Window & {
      SpeechRecognition?: new () => DictationRecognition;
      webkitSpeechRecognition?: new () => DictationRecognition;
    };
    const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
    const mobileInput = window.matchMedia("(pointer: coarse)").matches;
    const canTranscribe = user && !isGuestUser(user.id) && typeof MediaRecorder !== "undefined"
      && navigator.mediaDevices?.getUserMedia;
    if (useTranscription && !canTranscribe) {
      showError(t("assistantDictationUnsupported"));
      return;
    }
    if (!useTranscription && (!Recognition || (mobileInput && canTranscribe))) {
      if (canTranscribe) setNeedsTranscription(true);
      else showError(t("assistantDictationUnsupported"));
      return;
    }

    const session: DictationSession = {};
    let watchdog: number | undefined;
    const finish = () => {
      if (recognition.current !== session) return;
      window.clearTimeout(watchdog);
      recognition.current = null;
      releaseMicrophone.current?.();
      releaseMicrophone.current = undefined;
      setRequestingMicrophone(false);
      setDictating(false);
      setTranscribing(false);
    };
    session.cancel = () => {
      finish();
      session.abort?.();
    };
    const failOnTimeout = (delay: number, onTimeout?: () => void) => {
      window.clearTimeout(watchdog);
      watchdog = window.setTimeout(() => {
        if (recognition.current !== session) return;
        session.cancel?.();
        if (onTimeout) onTimeout();
        else showError(t("assistantDictationTimeout"));
      }, delay);
    };
    recognition.current = session;
    if (mobileInput) input.current?.blur();
    setRequestingMicrophone(true);
    let stream: MediaStream | undefined;
    let stopMeter: (() => void) | undefined;
    let speechStartedAt: number | undefined;
    let lastSpeechAt: number | undefined;
    const detectPause = (level: number, time: number) => {
      if (!session.stop || recognition.current !== session) return;
      if (level >= 0.02) {
        speechStartedAt ??= time;
        if (lastSpeechAt !== undefined || time - speechStartedAt >= 80) lastSpeechAt = time;
      } else {
        speechStartedAt = undefined;
        if (lastSpeechAt !== undefined && time - lastSpeechAt >= dictationPauseMs) session.stop();
      }
    };
    releaseMicrophone.current = () => {
      window.clearTimeout(watchdog);
      stopMeter?.();
      stream?.getTracks().forEach((track) => track.stop());
    };
    // On touch devices, native dictation manages its own capture to avoid opening the mic twice.
    if (useTranscription || (!mobileInput && navigator.mediaDevices?.getUserMedia)) {
      failOnTimeout(20_000);
      try {
        const audio = navigator.mediaDevices.getUserMedia({ audio: true });
        try {
          stopMeter = startDictationMeter(audio, () => waveform.current, useTranscription ? detectPause : undefined);
        } catch {
          // A browser can provide microphone input without a working level meter.
        }
        stream = await audio;
        if (recognition.current !== session) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        window.clearTimeout(watchdog);
      } catch (error) {
        if (recognition.current !== session) return;
        finish();
        showError(t(error instanceof DOMException && error.name === "NotAllowedError"
          ? "assistantDictationPermission"
          : "assistantDictationError"));
        return;
      }
    }

    const appendTranscript = (transcript: string) => {
      if (recognition.current !== session) return;
      if (transcript) {
        setDraft((current) => current.trimEnd() ? `${current.trimEnd()} ${transcript}` : transcript);
      }
    };
    if (useTranscription && stream) {
      try {
        const format = ["audio/webm", "audio/mp4", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type));
        if (!format) throw new Error("Unsupported recording format");
        const recorder = new MediaRecorder(stream, { mimeType: format, audioBitsPerSecond: 64_000 });
        const controller = new AbortController();
        const chunks: Blob[] = [];
        const deadline = window.setTimeout(() => {
          session.abort?.();
          finish();
          showError(t("assistantDictationLimit"));
        }, 30_000);
        session.abort = () => {
          window.clearTimeout(deadline);
          controller.abort();
          if (recorder.state === "recording") recorder.stop();
        };
        session.stop = () => {
          if (recorder.state !== "recording") return;
          window.clearTimeout(deadline);
          session.stop = undefined;
          setDictating(false);
          setTranscribing(true);
          failOnTimeout(5_000);
          recorder.stop();
        };
        recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
        recorder.onerror = () => {
          if (recognition.current !== session) return;
          session.abort?.();
          finish();
          showError(t("assistantDictationError"));
        };
        recorder.onstop = async () => {
          if (recognition.current !== session || controller.signal.aborted) return;
          window.clearTimeout(deadline);
          releaseMicrophone.current?.();
          releaseMicrophone.current = undefined;
          // A device disconnect can stop recording before the button or silence detector does.
          if (session.stop) {
            finish();
            return;
          }
          try {
            failOnTimeout(30_000);
            const audio = new Blob(chunks, { type: recorder.mimeType || format });
            if (!audio.size) throw new Error("Empty recording");
            const body = new FormData();
            body.set("audio", audio);
            body.set("locale", locale);
            const response = await fetch("/api/assistant/transcribe", {
              method: "POST",
              headers: { "X-Availo-Dictation": "1" },
              body,
              signal: controller.signal,
            });
            const result = await response.json();
            if (!response.ok || typeof result.text !== "string") throw new Error("Transcription failed");
            appendTranscript(result.text);
          } catch {
            if (!controller.signal.aborted) showError(t("assistantDictationError"));
          } finally {
            finish();
          }
        };
        recorder.start();
        setRequestingMicrophone(false);
        setDictating(true);
      } catch {
        session.abort?.();
        finish();
        showError(t("assistantDictationError"));
      }
      return;
    }

    if (!Recognition) {
      finish();
      return;
    }
    const native = new Recognition();
    native.lang = locale === "fr" ? "fr-FR" : "en-GB";
    session.stop = () => {
      failOnTimeout(5_000, offerTranscription);
      native.stop();
    };
    session.abort = () => native.abort();
    native.onresult = ({ resultIndex, results }) => {
      appendTranscript(results[resultIndex]?.[0]?.transcript.trim() ?? "");
    };
    const offerTranscription = () => {
      if (canTranscribe) setNeedsTranscription(true);
      else showError(t("assistantDictationService"));
    };
    native.onerror = ({ error }) => {
      if (recognition.current !== session) return;
      finish();
      if (error === "aborted") return;
      if (error === "not-allowed" || error === "service-not-allowed" || error === "network") offerTranscription();
      else showError(t("assistantDictationError"));
    };
    native.onend = finish;
    native.onstart = () => {
      if (recognition.current !== session) return;
      setRequestingMicrophone(false);
      setDictating(true);
      failOnTimeout(30_000, offerTranscription);
    };
    try {
      failOnTimeout(8_000, offerTranscription);
      native.start();
    } catch {
      finish();
      offerTranscription();
    }
  }

  async function ask(question: string) {
    const content = question.trim();
    if (!content || pending || recognition.current || !user) return;
    const history = [...memory.current, { role: "user" as const, content }];
    memory.current = history;
    setTurns((current) => [...current, { role: "user", content }]);
    setDraft("");
    setPending(true);
    try {
      const guest = isGuestUser(user.id);
      const guestRows = guest ? guestTransactions({ start: "2024-01-01", end: "2099-12-31" }) : [];
      const guestNamed = guest ? guestCategories().map((category) => ({ id: category.id, name: category.name, nameEn: category.name_en, parentId: category.parent_id })) : [];
      const response = await fetch("/api/assistant", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          discreet,
          accountId: selectedId ?? "",
          paydayRule: accountPaydayRule(user.id, selectedId),
          defaultAccountId: defaultId ?? "",
          monthStart: window.localStorage.getItem("availo.month-start") === "calendar" ? "calendar" : "salary",
          source: guest ? "guest" : "account",
          operations: guest ? operationsFromBank(guestRows, guestCategories(), locale) : undefined,
          outlook: guest ? {
            categories: guestNamed,
            charges: guestExpenses(),
            budgets: forecastBudgetsFromRows(guestBudgets().filter((budget) => budget.currency === "EUR")),
            openings: Object.fromEntries(guestOpenings().map((opening) => [opening.month.slice(0, 7), opening.amountCents])),
            transactions: guestRows.map((row) => ({
              date: row.transaction_date,
              amountCents: Number(row.amount_cents),
              kind: row.kind,
              categoryId: row.category_id,
              merchant: `${row.normalized_merchant} ${row.full_label}`,
            })),
          } : undefined,
          messages: history,
        }),
      });
      const payload = await response.json().catch(() => null);
      const answerIndex = response.ok && typeof payload?.reply === "string" ? memory.current.length : undefined;
      const reply = typeof payload?.reply === "string"
        ? payload.reply
        : t(payload?.error === "credit" ? "assistantCredit" : payload?.error === "auth" ? "assistantSignIn" : "assistantUnavailable");
      memory.current = [...memory.current, { role: "assistant", content: reply }];
      const scope = payload?.context;
      const from = typeof scope?.from === "string" ? scope.from : "";
      const to = typeof scope?.to === "string" ? scope.to : "";
      const bounds = [...new Set([from, to])].filter((date) => /^\d{4}-\d{2}(?:-\d{2})?$/.test(date));
      const period = bounds.map((date) => date.length === 7 ? formatMonthLabel(date, locale) : formatTransactionDate(date, locale)).join(" – ");
      const account = typeof scope?.account === "string" ? scope.account : guest && scope ? guestRows[0]?.account_label : "";
      const forecast = typeof payload?.forecast === "string" && /^\d{4}-\d{2}$/.test(payload.forecast) ? payload.forecast : undefined;
      const evidence = payload?.evidence;
      const categoryIds = Array.isArray(scope?.categoryIds)
        ? scope.categoryIds.filter((id: unknown): id is string => typeof id === "string")
        : [];
      const source = forecast ? "/" : evidence && Array.isArray(evidence.ids)
        ? saveAssistantEvidence(user.id, evidence, { from, to, categoryIds })
        : null;
      const context = [payload?.estimate === true ? t("assistantEstimate") : "", period, account].filter(Boolean).join(" · ");
      setTurns((current) => [...current, {
        role: "assistant", content: reply, chart: readChart(payload?.chart), source, context, forecast, accountId: selectedId ?? "", answerIndex,
      }]);
    } catch {
      const reply = t("assistantUnavailable");
      memory.current = [...memory.current, { role: "assistant", content: reply }];
      setTurns((current) => [...current, { role: "assistant", content: reply }]);
    } finally {
      setPending(false);
    }
  }

  function clearChat() {
    memory.current = [];
    setTurns([]);
  }

  function rateReply({ answerIndex }: Turn, rating: AssistantFeedback) {
    if (answerIndex === undefined) return;
    const reply = memory.current[answerIndex];
    if (reply?.role !== "assistant") return;
    const feedback = reply.feedback === rating ? undefined : rating;
    memory.current = memory.current.map((message, index) => index === answerIndex ? { ...message, feedback } : message);
    setTurns((current) => current.map((turn) => turn.answerIndex === answerIndex ? { ...turn, feedback } : turn));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  const suggestions = [t("askThisMonth"), t("askCategories"), t("askCompare")];
  const canClearDraft = Boolean(draft) && !pending && !dictating && !requestingMicrophone && !transcribing;

  return (
    <div className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center lg:left-60 lg:justify-start" style={{ bottom: frame?.lift ?? 0 }}>
      <div className="flex w-full max-w-md justify-end px-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:w-[min(72rem,calc(100vw-15rem))] lg:max-w-none lg:px-8 lg:pb-6" style={frame && frame.lift > 0 ? { paddingBottom: "0.75rem" } : undefined}>
        <div ref={panel} className="flex w-fit flex-col items-end">
        <AnimatePresence>
        {open && (
          <motion.div
            key="assistant-backdrop"
            aria-hidden
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto fixed inset-0 bg-black/30 backdrop-blur-lg"
            onClick={() => setOpen(false)}
          />
        )}
        {open && (
          <motion.section
            key="assistant-dialog"
            role="dialog"
            aria-label={t("assistant")}
            initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            style={{ transformOrigin: "bottom right", height: frame ? `min(32rem, ${frame.room}px)` : undefined }}
            className={`pointer-events-auto relative mb-3 flex h-[min(32rem,calc(100dvh-9rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#17191F] ${pending ? "assistant-replying" : ""}`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-white/10">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("assistant")}</h2>
              <div className="flex items-center gap-1">
                {turns.length > 0 && (
                  <button type="button" onClick={clearChat} disabled={pending} className="rounded-full px-2 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/10">
                    {t("clear")}
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="rounded-full p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10">
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div ref={thread} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <p className="text-sm text-gray-500">{t("assistantIntro")}</p>
              {turns.length === 0 && (
                <div className="flex flex-col items-start gap-2">
                  {suggestions.map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => void ask(suggestion)} className="rounded-full border border-gray-200 px-3 py-2 text-left text-sm text-gray-800 dark:border-white/10 dark:text-gray-100">
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              {turns.map((turn, index) => (
                <div key={`${turn.role}-${index}`} className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${turn.role === "user" ? "ml-auto bg-[#6D4AFF] text-white" : "w-full bg-gray-100 text-gray-900 dark:bg-[#262A35] dark:text-gray-100"}`}>
                  {turn.role === "assistant" ? (
                    <>
                    <AssistantReply
                      text={turn.content}
                      chart={turn.chart}
                      source={turn.source}
                      context={turn.context}
                      locale={locale}
                      sourceLabel={t(turn.forecast ? "openForecast" : "assistantOperations")}
                      detailsLabel={t("assistantDetails")}
                      onOpenSource={() => {
                        if (turn.forecast && user) {
                          if (turn.accountId) selectAccount(turn.accountId);
                          sessionStorage.setItem(ASSISTANT_FORECAST_KEY, JSON.stringify({ userId: user.id, month: turn.forecast }));
                          window.dispatchEvent(new Event(ASSISTANT_FORECAST_KEY));
                        }
                        setOpen(false);
                      }}
                    />
                    {turn.answerIndex !== undefined && (
                      <AssistantReplyActions content={turn.content} feedback={turn.feedback} discreet={discreet}
                        onRate={(value) => rateReply(turn, value)} />
                    )}
                    </>
                  ) : turn.content}
                </div>
              ))}
              {pending && <p className="assistant-thinking text-sm">{t("assistantThinking")}</p>}
            </div>
            {needsTranscription && !dictating && !requestingMicrophone && !transcribing && (
              <div className="border-t border-gray-200 px-4 py-2 text-xs text-gray-600 dark:border-white/10 dark:text-gray-300">
                <p>{t("assistantDictationFallbackNotice", {
                  pause: new Intl.NumberFormat(locale, { style: "unit", unit: "second", unitDisplay: "long" }).format(dictationPauseMs / 1_000),
                })}</p>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void toggleDictation(true)}
                  className="mt-1 min-h-9 font-semibold text-[#5935D6] hover:underline disabled:opacity-40 dark:text-[#C4B5FD]"
                >
                  {t("assistantDictationFallbackStart")}
                </button>
              </div>
            )}
            <form onSubmit={submit} className="flex shrink-0 gap-2 border-t border-gray-200 px-3 py-3 dark:border-white/10">
              <div className="relative min-w-0 flex-1">
                <input
                  ref={input}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  aria-label={t("assistantPlaceholder")}
                  placeholder={dictating ? undefined : t(transcribing ? "assistantDictationTranscribing" : "assistantPlaceholder")}
                  className={`h-full w-full rounded-2xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-900 outline-none dark:border-white/10 dark:bg-[#262A35] dark:text-white ${dictating && draft ? "pr-14" : canClearDraft ? "pr-12" : ""}`}
                  disabled={pending}
                />
                {canClearDraft && (
                  <button
                    type="button"
                    aria-label={t("assistantClearDraft")}
                    onClick={() => {
                      setDraft("");
                      input.current?.focus();
                    }}
                    className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                  >
                    <XMarkIcon aria-hidden="true" className="size-4" />
                  </button>
                )}
                {dictating && (
                  <div
                    ref={waveform}
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-0 flex items-center gap-[3px] text-[#6D4AFF] dark:text-[#C4B5FD] ${draft ? "right-3" : "inset-x-0 justify-center"}`}
                  >
                    {[10, 17, 26, 34, 26, 17, 10].map((height, index) => (
                      <span
                        key={index}
                        className="w-[3px] rounded-full bg-current motion-safe:transition-transform motion-safe:duration-75"
                        style={{ height, transform: "scaleY(0.1)" }}
                      />
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={pending || (needsTranscription && !dictating && !requestingMicrophone && !transcribing)}
                aria-label={t(requestingMicrophone || transcribing ? "assistantDictationCancel" : dictating ? needsTranscription ? "assistantDictationFallbackStop" : "assistantDictationStop" : "assistantDictationStart")}
                aria-pressed={dictating}
                onClick={() => void toggleDictation()}
                className={`flex size-11 shrink-0 self-center items-center justify-center rounded-full disabled:opacity-40 ${dictating ? "bg-[#6D4AFF] text-white" : "text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10"}`}
              >
                {requestingMicrophone || transcribing ? <XMarkIcon aria-hidden="true" className="size-5" /> : dictating ? <StopIcon aria-hidden="true" className="size-5" /> : <MicrophoneIcon aria-hidden="true" className="size-5" />}
              </button>
              <span role="status" className="sr-only">{requestingMicrophone ? t("assistantDictationRequesting") : dictating ? t("assistantDictationListening") : transcribing ? t("assistantDictationTranscribing") : ""}</span>
              <button type="submit" disabled={pending || requestingMicrophone || dictating || transcribing || !draft.trim()} aria-label={t("assistantSend")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white disabled:opacity-40 dark:bg-white dark:text-gray-950">
                <ArrowUpIcon className="h-5 w-5" strokeWidth={2} />
              </button>
            </form>
          </motion.section>
        )}
        </AnimatePresence>
        {entrance !== "pending" && (
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-label={t("assistant")}
          className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full bg-[#6D4AFF] text-white shadow-lg"
        >
          <span className={open ? "invisible" : "flex"}>
            <AssistantGlyph draw={trace} />
          </span>
          {open && <XMarkIcon className="absolute h-6 w-6" />}
        </button>
        )}
        </div>
      </div>
    </div>
  );
}
