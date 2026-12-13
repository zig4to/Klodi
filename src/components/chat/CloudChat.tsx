"use client";

import "./chat.css";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ChatItem, CloudEvent, CloudMigration, CloudRepo, CloudRun, CloudSession, CloudThread, MigrationStatus, RunResult } from "@/lib/types/database.types";
import { esc, md } from "./md";
import { accentFg, iconSvg, inSuite, repoStyle } from "@/lib/suite";

// Pogovor s Claudom za en repozitorij — isti videz in funkcije kot Live Claude
// (zaganjalnik/claude.html), le da Claude teče v GitHub Actions, dogodki pa
// pridejo prek Supabase Realtime.

const ICON: Record<string, string> = {
  send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  Bash: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  Edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  Read: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  Grep: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  TodoWrite: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  branch: '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  plan: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  other: '<circle cx="12" cy="12" r="3"/>',
};
ICON.Write = ICON.Edit;
ICON.MultiEdit = ICON.Edit;
ICON.NotebookEdit = ICON.Edit;
ICON.Glob = ICON.Grep;

const ICO_UP = '<path d="m18 15-6-6-6 6"/>';
const ICO_DOWN = '<path d="m6 9 6 6 6-6"/>';
// Lucide rotate-ccw-square
const ICO_ROTATE = '<path d="M20 9V7a2 2 0 0 0-2-2h-6"/><path d="m15 2-3 3 3 3"/><path d="M20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1"/>';

// Dimenzije predogleda kot v Chrome DevTools (CSS piksli, pokončno)
const DEVICES: { id: string; name: string; w: number; h: number }[] = [
  { id: "se", name: "iPhone SE", w: 375, h: 667 },
  { id: "i12", name: "iPhone 12 Pro", w: 390, h: 844 },
  { id: "i14", name: "iPhone 14 Pro Max", w: 430, h: 932 },
  { id: "px7", name: "Pixel 7", w: 412, h: 915 },
  { id: "s8", name: "Samsung Galaxy S8+", w: 360, h: 740 },
  { id: "ipm", name: "iPad Mini", w: 768, h: 1024 },
  { id: "ipa", name: "iPad Air", w: 820, h: 1180 },
  { id: "ipp", name: "iPad Pro", w: 1024, h: 1366 },
  { id: "lap", name: "Prenosnik", w: 1366, h: 768 },
  { id: "hd", name: "Namizni (1920×1080)", w: 1920, h: 1080 },
];
// Lucide radio — živa seja
const ICO_LIVE = '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>';
const SESSION_COLS = "id,user_id,repo_id,thread_id,status,preview_url,preview_hot,gh_run_id,gh_run_url,commit_sha,commit_url,pr_url,error,last_activity_at,created_at,ended_at";
// Lucide arrow-up-from-line — push (objava žive seje)
const ICO_PUSH = '<path d="m18 9-6-6-6 6"/><path d="M12 3v14"/><path d="M5 21h14"/>';
// Lucide database — migracija baze
const ICO_DB = '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>';
const MIG_COLS = "id,user_id,repo_id,thread_id,run_id,session_id,files,status,commit_sha,pr_url,gh_run_id,gh_run_url,output,error,created_at,finished_at";
const MIG_LABEL: Record<MigrationStatus, string> = {
  pending: "čaka na potrditev", queued: "v vrsti", running: "izvajam …", done: "izvedena", error: "napaka", rejected: "zavrnjena",
};
const MIG_OPEN = (m: CloudMigration) => m.status === "pending" || m.status === "error" || m.status === "queued" || m.status === "running";
const OPEN = (s?: CloudSession | null) => !!s && (s.status === "starting" || s.status === "ready" || s.status === "ending");

function Svg({ p, className = "i", id }: { p: string; className?: string; id?: string }) {
  return <svg className={className} id={id} viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: p }} />;
}

function store(k: string, v?: string): string | null {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch {}
  return null;
}

async function api(path: string, body: unknown, method = "POST") {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Napaka ${r.status}`);
  return d;
}

const ACTIVE = (r?: CloudRun) => !!r && (r.status === "queued" || r.status === "running");

type Props = { repo: CloudRepo; title: string; userId: string };
type Note = { after: string | null; text: string; err?: boolean };

export default function CloudChat({ repo: initialRepo, title, userId }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [repo, setRepo] = useState(initialRepo);
  const [threads, setThreads] = useState<CloudThread[]>([]);
  const [runs, setRuns] = useState<CloudRun[]>([]);
  const [events, setEvents] = useState<Record<string, CloudEvent[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [denied, setDenied] = useState<Record<number, "allowed" | "rejected">>({});
  const [plan, setPlanState] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const [live, setLive] = useState<CloudSession | null>(null);
  const [sso, setSso] = useState<{ key: string; hash: string } | null>(null);
  const [migs, setMigs] = useState<CloudMigration[]>([]);
  const [migBusy, setMigBusy] = useState<string | null>(null);
  const [askEnd, setAskEnd] = useState(false); // potrditev konca žive seje (gumb Živo med tekom)

  const rootRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLElement>(null);
  const pvRef = useRef<HTMLElement>(null);
  const gripRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [deviceId, setDeviceId] = useState("");
  const [rotated, setRotated] = useState(false);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const taRef = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const threadIds = useRef<Set<string>>(new Set());
  const runIds = useRef<Set<string>>(new Set());

  const style = repoStyle(repo);
  const accent = style.accent;
  const accent2 = style.accent2;
  const K = "cc-" + repo.id;

  // ---------- podatki ----------
  const load = useCallback(async () => {
    const { data: th } = await supabase.from("cloud_threads").select("*").eq("repo_id", repo.id)
      .order("created_at", { ascending: false }).limit(10);
    const ts = (th || []).reverse();
    const ids = ts.map((t) => t.id);
    let rs: CloudRun[] = [];
    if (ids.length) {
      const { data } = await supabase.from("cloud_runs")
        .select("id,user_id,thread_id,prompt,plan,status,gh_run_id,gh_run_url,commit_sha,commit_url,pr_url,result,error,session_id,created_at,finished_at")
        .in("thread_id", ids).order("created_at", { ascending: false }).limit(25);
      rs = ((data || []) as CloudRun[]).reverse();
    }
    const { data: ss } = await supabase.from("cloud_sessions").select(SESSION_COLS).eq("repo_id", repo.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    setLive((ss as CloudSession | null) ?? null);
    const { data: ms } = await supabase.from("cloud_migrations").select(MIG_COLS).eq("repo_id", repo.id)
      .order("created_at", { ascending: false }).limit(20);
    setMigs(((ms || []) as CloudMigration[]).reverse());
    const ev: Record<string, CloudEvent[]> = {};
    if (rs.length) {
      const { data } = await supabase.from("cloud_events").select("*").in("run_id", rs.map((r) => r.id))
        .order("seq").limit(5000);
      for (const e of (data || []) as CloudEvent[]) (ev[e.run_id] ||= []).push(e);
    }
    threadIds.current = new Set(ids);
    runIds.current = new Set(rs.map((r) => r.id));
    setThreads(ts);
    setRuns(rs);
    setEvents(ev);
    setLoaded(true);
  }, [supabase, repo.id]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const channel = supabase
      .channel("cc-" + repo.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "cloud_runs", filter: `user_id=eq.${userId}` }, (p) => {
        const r = p.new as CloudRun;
        if (!r?.thread_id || !threadIds.current.has(r.thread_id) || !runIds.current.has(r.id)) {
          if (r?.thread_id) load(); // nov tek ali nov pogovor: preberi znova
          return;
        }
        setRuns((cur) => cur.map((x) => (x.id === r.id ? { ...x, ...r } : x)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cloud_events", filter: `user_id=eq.${userId}` }, (p) => {
        const e = p.new as CloudEvent;
        if (!runIds.current.has(e.run_id)) return;
        setEvents((cur) => {
          const list = cur[e.run_id] || [];
          if (list.some((x) => x.seq === e.seq)) return cur;
          return { ...cur, [e.run_id]: [...list, e].sort((a, b) => a.seq - b.seq) };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "cloud_sessions", filter: `user_id=eq.${userId}` }, (p) => {
        const s = p.new as CloudSession;
        if (s?.repo_id !== repo.id) return;
        setLive((cur) => (!cur || cur.id === s.id || Date.parse(s.created_at) >= Date.parse(cur.created_at) ? { ...cur, ...s } : cur));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "cloud_migrations", filter: `user_id=eq.${userId}` }, (p) => {
        const m = p.new as CloudMigration;
        if (m?.repo_id !== repo.id) return;
        setMigs((cur) => (cur.some((x) => x.id === m.id) ? cur.map((x) => (x.id === m.id ? { ...x, ...m } : x)) : [...cur, m]));
      })
      .subscribe();
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(t);
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [supabase, repo.id, userId, load]);

  const lastRun = runs[runs.length - 1];
  const openThread = threads.length && !threads[threads.length - 1].closed_at ? threads[threads.length - 1] : null;
  const running = ACTIVE(lastRun);
  const liveOpen = OPEN(live) && !!openThread && live!.thread_id === openThread.id;
  const liveStatus = liveOpen ? live!.status : null;
  const liveUrl = liveStatus === "ready" || liveStatus === "ending" ? live!.preview_url || "" : "";

  // rezerva, če Realtime zamudi: med tekom (in med zagonom/koncem žive seje) preveri vsakih 8 s
  const migRunning = migs.some((m) => m.status === "queued" || m.status === "running");
  const polling = running || migRunning || liveStatus === "starting" || liveStatus === "ending";
  useEffect(() => {
    if (!polling) return;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [polling, load]);

  // živa seja teče: ko se konča (20 min brez dela, Končaj drugje), mora UI to izvedeti
  // tudi brez Realtime — preveri vsakih 30 s
  useEffect(() => {
    if (liveStatus !== "ready" || polling) return;
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [liveStatus, polling, load]);

  // živa seja brez hot reloada (statične datoteke): osveži predogled po vsakem odgovoru
  const liveCold = liveStatus === "ready" && !!live?.preview_url && !live.preview_hot;
  const lastLiveDone = lastRun?.session_id && !ACTIVE(lastRun) ? lastRun.id : null;
  useEffect(() => {
    if (!liveCold || !lastLiveDone) return;
    const t = setTimeout(() => setFrameKey((k) => k + 1), 500);
    return () => clearTimeout(t);
  }, [liveCold, lastLiveDone]);

  // Predogled je iframe na drugi strani (vercel.app, github.io, trycloudflare.com):
  // aplikaciji iz zbirke (isti Supabase) podamo prijavo kot hub — #sb_at=…&sb_rt=… —,
  // da se v okvirju prijavi sama. Piškotke v iframu omogočata: v živi seji
  // runnerjev proxy, v objavljenih Next aplikacijah SameSite=None
  // (cookie-options.ts); statične aplikacije imajo sejo v localStorage.
  // Ob vsakem nalaganju okvirja in novem naslovu predogleda NOVA seja z /api/sso —
  // nikoli Klodijeva: deljen refresh token se ob rotaciji v okvirju prekliče
  // (session_not_found), SSO odpove, Klodi pa se ob naslednji osvežitvi odjavi.
  const suiteApp = inSuite(repo.full_name);
  const ssoKey = frameKey + "|" + liveUrl;
  useEffect(() => {
    if (!suiteApp) return;
    let off = false;
    fetch("/api/sso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo_id: repo.id }) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((s: { access_token: string; refresh_token: string } | null) => {
        if (off) return;
        setSso({
          key: ssoKey,
          hash: s ? `#sb_at=${encodeURIComponent(s.access_token)}&sb_rt=${encodeURIComponent(s.refresh_token)}` : "",
        });
      });
    return () => {
      off = true;
    };
  }, [suiteApp, ssoKey, repo.id]);
  const ssoReady = !suiteApp || sso?.key === ssoKey;

  // po objavi v main: predogled osveži, ko deploy verjetno konča
  const lastCommit = lastRun?.commit_sha;
  useEffect(() => {
    if (!lastCommit || !repo.deploy_url) return;
    const a = setTimeout(() => setFrameKey((k) => k + 1), 45_000);
    const b = setTimeout(() => setFrameKey((k) => k + 1), 120_000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [lastCommit, repo.deploy_url]);

  // ---------- drsenje ----------
  useEffect(() => {
    const chat = chatRef.current;
    if (!chat) return;
    if (nearBottom.current) chat.scrollTop = chat.scrollHeight;
  }, [runs, events, notes, loaded]);

  // ---------- nastavitve iz localStorage ----------
  useEffect(() => {
    const t = setTimeout(() => {
      setPlanState(store(K + "-plan") === "1");
      setPrompt(store(K + "-draft") || "");
      setNavHidden(store("cc-nav-hidden") === "1");
      setDeviceId(store("cc-pv-device") || "");
      setRotated(store("cc-pv-rotated") === "1");
    }, 0);
    return () => clearTimeout(t);
  }, [K]);

  function setPlan(on: boolean) {
    setPlanState(on);
    store(K + "-plan", on ? "1" : "0");
  }

  // ---------- predogled: puščica skrije glavo (telefon in računalnik) ----------
  function toggleHide() {
    store("cc-nav-hidden", navHidden ? "0" : "1");
    setNavHidden(!navHidden);
  }

  // ---------- dimenzije predogleda (kot Chrome DevTools) ----------
  const device = DEVICES.find((d) => d.id === deviceId) || null;
  const devW = device ? (rotated ? device.h : device.w) : 0;
  const devH = device ? (rotated ? device.w : device.h) : 0;
  const scale = device && stage.w && stage.h ? Math.min(1, (stage.w - 16) / devW, (stage.h - 16) / devH) : 1;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setStage({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  function pickDevice(id: string) {
    store("cc-pv-device", id);
    setDeviceId(id);
  }
  function rotate() {
    store("cc-pv-rotated", rotated ? "0" : "1");
    setRotated(!rotated);
  }

  // ---------- ročaj (iz claude.html) ----------
  useEffect(() => {
    const root = rootRef.current, pv = pvRef.current, grip = gripRef.current, chat = chatRef.current, form = formRef.current;
    if (!root || !pv || !grip || !chat || !form) return;
    const wide = window.matchMedia("(min-width: 900px)");
    const saved = store("cc-pv");
    if (saved === "min") root.classList.add("chat-min");
    else if (saved) root.style.setProperty("--pv", saved);
    const SNAP = 120;
    const applyWide = () => {
      const w = store("cc-pvw");
      root.style.gridTemplateColumns = wide.matches && w ? `minmax(0, ${w}fr) 16px minmax(340px, 1fr)` : "";
    };
    applyWide();
    wide.addEventListener("change", applyWide);
    const maxPv = (full?: boolean) => {
      const cs = getComputedStyle(chat);
      const pad = full ? 0 : parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      return innerHeight - pv.getBoundingClientRect().top - grip.offsetHeight - form.offsetHeight - pad;
    };
    let drag = false, pvH = 0, raf = 0, last: PointerEvent | null = null, thaw = 0;
    const frame = () => frameRef.current;
    // Med vlečenjem okvir (tuja stran) ostane največje velikosti in se le
    // obreže (.pv-stage overflow: hidden): sicer se ob vsakem premiku na novo
    // postavi in riše — belo utripanje. Velikost se nastavi enkrat ob koncu.
    const freeze = (f: HTMLIFrameElement) => {
      clearTimeout(thaw);
      // samo telefon (navpični drsnik); naprava ima fiksno velikost že sama
      if (wide.matches || f.parentElement?.classList.contains("dev")) return;
      const r = f.getBoundingClientRect();
      f.style.flex = "none";
      f.style.width = r.width + "px";
      f.style.height = Math.max(r.height, innerHeight) + "px";
    };
    const unfreeze = (ms: number) => {
      clearTimeout(thaw);
      thaw = window.setTimeout(() => {
        const f = frame();
        if (f && !f.parentElement?.classList.contains("dev")) { f.style.flex = ""; f.style.width = ""; f.style.height = ""; }
      }, ms);
    };
    const down = (e: PointerEvent) => {
      drag = true;
      grip.classList.add("drag");
      grip.setPointerCapture(e.pointerId);
      const f = frame();
      if (f) { f.style.pointerEvents = "none"; freeze(f); }
      if (!wide.matches) {
        pv.classList.remove("snap");
        pvH = pv.getBoundingClientRect().height;
        if (root.classList.contains("chat-min")) {
          root.style.setProperty("--pv", pvH + "px");
          root.classList.remove("chat-min");
        }
      }
    };
    const move = (ev: PointerEvent) => {
      if (!drag) return;
      last = ev;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const apply = () => {
      raf = 0;
      const e = last;
      if (!drag || !e) return;
      if (wide.matches) {
        const f = Math.min(4, Math.max(0.6, e.clientX / Math.max(1, innerWidth - e.clientX)));
        store("cc-pvw", f.toFixed(2));
        applyWide();
      } else {
        const top = pv.getBoundingClientRect().top;
        pvH = Math.min(maxPv(), Math.max(innerHeight * 0.15, e.clientY - top - grip.offsetHeight / 2));
        root.style.setProperty("--pv", pvH + "px");
      }
    };
    const end = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; apply(); }
      if (drag && !wide.matches) {
        const max = maxPv();
        pv.classList.add("snap");
        if (max - pvH < SNAP) {
          root.classList.add("chat-closing");
          root.style.setProperty("--pv", maxPv(true) + "px");
          setTimeout(() => {
            pv.classList.remove("snap");
            root.classList.remove("chat-closing");
            root.classList.add("chat-min");
          }, 330);
          store("cc-pv", "min");
        } else {
          const pct = ((pvH / root.clientHeight) * 100).toFixed(1) + "%";
          root.style.setProperty("--pv", pct);
          store("cc-pv", pct);
        }
      }
      drag = false;
      grip.classList.remove("drag");
      const f = frame();
      if (f) f.style.pointerEvents = "";
      unfreeze(wide.matches ? 0 : 360); // po animaciji „snap“ (.32 s)
    };
    grip.addEventListener("pointerdown", down);
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(thaw);
      wide.removeEventListener("change", applyWide);
      grip.removeEventListener("pointerdown", down);
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
    };
  }, []);

  // ---------- dejanja ----------
  function note(text: string, err = false) {
    setNotes((n) => [...n, { after: lastRun?.id ?? null, text, err }]);
  }
  async function call(path: string, body: Record<string, unknown> = {}) {
    try {
      const d = await api(path, { repo_id: repo.id, ...body });
      await load();
      return d;
    } catch (e) {
      note((e as Error).message, true);
      throw e;
    }
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (running) {
      call("/api/stop").catch(() => {});
      return;
    }
    const text = prompt.trim();
    if (!text || sending) return;
    setSending(true);
    nearBottom.current = true;
    try {
      await call("/api/run", { prompt: text, plan });
      setPrompt("");
      store(K + "-draft", "");
    } catch {
    } finally {
      setSending(false);
    }
  }

  async function toggleAuto() {
    const on = !repo.auto;
    try {
      await api("/api/repos", { repo_id: repo.id, auto: on }, "PATCH");
      setRepo({ ...repo, auto: on });
      note(on ? "Samodejno vklopljeno: Claude sme vse razen nevarnih ukazov." : "Samodejno izklopljeno: za ukaze bo vprašal.");
    } catch (e) {
      note((e as Error).message, true);
    }
  }

  // Živo: zažene; med zagonom prekliče; med tekom (po potrditvi) konča in objavi brez ponovnega prižiga.
  // Push: objavi in sejo znova prižge.
  async function toggleLive() {
    try {
      if (liveStatus === "ready") {
        nearBottom.current = true;
        setAskEnd(true);
      } else if (liveStatus === "starting") {
        await call("/api/live", { op: "end" });
        note("Živa seja preklicana.");
      } else if (!liveOpen) {
        await call("/api/live", { op: "start" });
        note("Zaganjam živo sejo (1–2 min). Prompte lahko pišeš že zdaj; spremembe se objavijo, ko klikneš Push ali po 20 min brez dela.");
      }
    } catch {}
  }

  const publishTarget = repo.mode === "pr" ? "v pull request" : "v " + repo.default_branch;

  // Konec žive seje z gumbom Živo: objavi kot Push, a brez oznake za ponovni prižig
  async function endLive() {
    setAskEnd(false);
    try {
      await call("/api/live", { op: "end" });
      note("Končujem živo sejo: objavljam spremembe " + publishTarget + ". Seja se ne bo znova prižgala.");
    } catch {}
  }

  // Push: isto kot konec žive seje — job „objavi“ commita in pushne vse spremembe seje
  async function pushLive() {
    try {
      await call("/api/live", { op: "end" });
      store(K + "-relive", String(Date.now()));
      note("Push: objavljam spremembe " + (repo.mode === "pr" ? "v pull request" : "v " + repo.default_branch) + ", nato se živa seja sama znova prižge.");
    } catch {}
  }

  // Po Push (seja objavljena = ended) živo sejo samodejno znova prižgemo — isti pogovor,
  // Claude ohrani kontekst. Ob napaki objave ne (najprej poglej napako).
  const liveEnded = live?.status === "ended" || live?.status === "error" ? live.status : null;
  useEffect(() => {
    const at = Number(store(K + "-relive") || 0);
    if (!loaded || !liveEnded || !at) return;
    store(K + "-relive", "0");
    if (Date.now() - at > 15 * 60_000) return; // star Push (aplikacija je bila zaprta): ne prižigaj
    if (liveEnded !== "ended" || !repo.workflow_installed_at || !repo.secret_name || running) return;
    setTimeout(toggleLive, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, liveEnded]);

  function grow() {
    const t = taRef.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = Math.min(160, t.scrollHeight) + "px";
  }
  useEffect(grow, [prompt]);

  // ---------- izris ----------
  const ready = !!repo.workflow_installed_at && !!repo.secret_name;

  // Odprto s kartice na nadzorni plošči (?zivo=1): živa seja se zažene sama,
  // če še ne teče in Claude ne dela. Parameter odstranimo, da je osvežitev ne zažene znova.
  const autoLive = useRef(false);
  useEffect(() => {
    if (!loaded || autoLive.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("zivo") !== "1") return;
    autoLive.current = true;
    url.searchParams.delete("zivo");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    if (!ready || OPEN(live) || running) return;
    // brez čiščenja: ref prepreči drugi zagon (tudi v StrictMode)
    setTimeout(toggleLive, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  function renderItems(run: CloudRun, live: boolean) {
    const list = events[run.id] || [];
    const out: React.ReactNode[] = [];
    let tools: CloudEvent[] = [];
    const flushTools = (key: string) => {
      if (!tools.length) return;
      out.push(
        <div className="tools" key={"t" + key}>
          {tools.map((t) => {
            const it = t.item as Extract<ChatItem, { k: "tool" }>;
            return (
              <div className="tool" key={t.id}>
                <Svg p={ICON[it.tool] || ICON.other} />
                <b>{it.tool}</b>
                <span>{it.desc || ""}</span>
              </div>
            );
          })}
        </div>,
      );
      tools = [];
    };
    for (const e of list) {
      const it = e.item;
      if (it.k === "tool") {
        tools.push(e);
        continue;
      }
      flushTools(String(e.id));
      if (it.k === "plan") {
        out.push(
          <div className="plan" key={e.id}>
            <div className="plan-h"><Svg p={ICON.plan} />Načrt</div>
            <div dangerouslySetInnerHTML={{ __html: md(it.text) }} />
          </div>,
        );
      } else if (it.k === "text") {
        out.push(<div className="msg-text" key={e.id} dangerouslySetInnerHTML={{ __html: md(it.text) }} />);
      } else if (it.k === "err") {
        out.push(<div className="err" key={e.id}>{it.text}</div>);
      } else if (it.k === "git") {
        out.push(
          <div className="gitmsg" key={e.id}>
            {it.text}
            {it.url && (
              <>
                {" · "}
                <a href={it.url} target="_blank" rel="noopener">odpri na GitHubu</a>
              </>
            )}
          </div>,
        );
      } else if (it.k === "deny") {
        const state = denied[e.id];
        out.push(
          <div className="deny" key={e.id}>
            <b>Claude je želel zagnati ukaz, ki ni dovoljen:</b>
            <code>{it.command || `${it.tool} ${it.desc || ""}`}</code>
            {it.never ? (
              <span className="meta">{/git\s+push/i.test(it.command || "") ? "Push naredi workflow sam po koncu." : "Ta ukaz je vedno prepovedan."}</span>
            ) : state === "rejected" ? (
              <span className="meta">Zavrnjeno</span>
            ) : live && !state ? (
              <div className="row">
                <button
                  type="button"
                  className="go"
                  onClick={() => {
                    setDenied((d) => ({ ...d, [e.id]: "allowed" }));
                    call("/api/allow", { command: it.command, tool: it.tool }).catch(() => {});
                  }}
                >
                  Dovoli
                </button>
                <button type="button" onClick={() => setDenied((d) => ({ ...d, [e.id]: "rejected" }))}>Zavrni</button>
              </div>
            ) : null}
          </div>,
        );
      }
    }
    flushTools("end");
    return out;
  }

  function renderResult(r: RunResult) {
    if (!r) return null;
    const s: string[] = [];
    if (r.ms) s.push((r.ms / 1000).toFixed(r.ms < 10000 ? 1 : 0) + " s");
    if (r.turns) s.push(r.turns + " korakov");
    if (r.cost) s.push("$" + r.cost.toFixed(3));
    return s.length ? <div className="meta">{s.join(" · ")}</div> : null;
  }

  // ---------- migracije baze ----------
  const hasDb = (repo.db_secrets || []).includes("SUPABASE_DB_URL");
  async function migAct(m: CloudMigration, op: "run" | "reject") {
    setMigBusy(m.id);
    try {
      await call("/api/migrate", { migration_id: m.id, op });
      if (op === "run") note("Migracija je v vrsti: izvede jo job „migriraj“ v GitHub Actions (svež stroj, secret SUPABASE_DB_URL).");
    } catch {
    } finally {
      setMigBusy(null);
    }
  }

  function renderMig(m: CloudMigration) {
    const actionable = m.status === "pending" || m.status === "error";
    const big = m.files.some((f) => f.big);
    return (
      <div className={`mig ${m.status}`} key={"m" + m.id}>
        <div className="mig-h">
          <Svg p={ICO_DB} />
          Migracija baze
          <span className="mig-st">{MIG_LABEL[m.status]}</span>
        </div>
        {m.files.map((f) => (
          <details key={f.path} open={actionable && m.files.length === 1 && f.sql.length < 4000}>
            <summary>
              <code>{f.path}</code>
              {f.changed && <span className="meta"> · spremenjena datoteka</span>}
              {f.big && <span className="meta"> · prevelika (&gt; 120 KB)</span>}
            </summary>
            <pre>{f.sql}</pre>
          </details>
        ))}
        {actionable && m.pr_url && (
          <div className="meta">
            Izvede se iz {repo.default_branch}: najprej združi <a href={m.pr_url} target="_blank" rel="noopener">pull request</a>.
          </div>
        )}
        {actionable && !hasDb && (
          <div className="meta">
            V repozitoriju manjka secret SUPABASE_DB_URL —{" "}
            <a href="/nastavitve#baza" onClick={(e) => { e.preventDefault(); router.push("/nastavitve#baza"); }}>Nastavitve</a>.
          </div>
        )}
        {m.error && <div className="err">{m.error}</div>}
        {m.status === "done" && m.output && <pre className="mig-out">{m.output}</pre>}
        {actionable && (
          <div className="row">
            <button type="button" className="go" disabled={!!migBusy || big} onClick={() => migAct(m, "run")}>
              {migBusy === m.id ? "Pošiljam …" : m.status === "error" ? "Poskusi znova" : "Izvedi migracijo"}
            </button>
            <button type="button" disabled={!!migBusy} onClick={() => migAct(m, "reject")}>Zavrni</button>
          </div>
        )}
        {m.gh_run_url && (
          <span className="meta"><a href={m.gh_run_url} target="_blank" rel="noopener">Actions</a></span>
        )}
      </div>
    );
  }

  const notesAfter = (id: string | null) =>
    notes.filter((n) => n.after === id).map((n, i) => (
      <div key={"n" + id + i} className={n.err ? "err" : "meta"} dangerouslySetInnerHTML={{ __html: esc(n.text) }} />
    ));

  function renderChat() {
    if (!loaded) return null;
    const out: React.ReactNode[] = [];
    if (!runs.length) {
      out.push(
        <p className="hint" key="hint">
          {ready
            ? `Napiši, kaj naj Claude spremeni v ${title}. Claude dela v GitHub Actions, spremembe gredo ${repo.mode === "pr" ? "v pull request" : "direktno v " + repo.default_branch}.`
            : "Repozitorij še ni pripravljen: v Nastavitvah dodaj secret CLAUDE_CODE_OAUTH_TOKEN ali ANTHROPIC_API_KEY."}
        </p>,
      );
    }
    out.push(...notesAfter(null));
    let prevThread: string | null = null;
    runs.forEach((run) => {
      if (prevThread && prevThread !== run.thread_id) out.push(<div className="divider" key={"d" + run.id}>Nov pogovor</div>);
      prevThread = run.thread_id;
      const isLast = run === lastRun;
      const live = isLast && !!openThread && run.thread_id === openThread.id && !ACTIVE(run);
      out.push(
        <Fragment key={run.id}>
          <div className="msg-user">
            {run.plan && <span className="tag">Načrt</span>}
            {run.prompt}
          </div>
          {renderItems(run, live)}
          {run.status === "done" && renderResult(run.result)}
          {run.status === "error" && run.error && !(events[run.id] || []).some((e) => e.item.k === "err") && (
            <div className="err">{run.error}</div>
          )}
          {live && run.plan && run.status === "done" && (
            <div className="plan-go">
              <button type="button" className="go" onClick={() => { setPlan(false); call("/api/execute").catch(() => {}); }}>
                <Svg p={ICON.send} />Izvedi načrt
              </button>
              <span className="meta">ali napiši popravke in pošlji znova</span>
            </div>
          )}
          {migs.filter((m) => m.run_id === run.id).map(renderMig)}
          {notesAfter(run.id)}
        </Fragment>,
      );
    });
    // odprte migracije, katerih tek ni med naloženimi (starejši pogovori)
    const shown = new Set(runs.map((r) => r.id));
    out.push(...migs.filter((m) => !(m.run_id && shown.has(m.run_id)) && MIG_OPEN(m)).map(renderMig));
    if (lastRun && !openThread && !ACTIVE(lastRun)) out.push(<div className="divider" key="dnew">Nov pogovor</div>);
    if (liveOpen && live!.error) out.push(<div className="err" key="live-err">{live!.error}</div>);
    if (askEnd && liveStatus === "ready") {
      out.push(
        <div className="mig" key="live-end">
          <div className="mig-h">
            <Svg p={ICO_LIVE} />
            Konec žive seje
          </div>
          <div className="meta">
            Seja se konča, spremembe seje se objavijo {publishTarget}. Predogled v živo se ugasne.
            Novo sejo zaženeš z gumbom Živo.
          </div>
          <div className="row">
            <button type="button" className="go" disabled={running} onClick={endLive}>Končaj in objavi</button>
            <button type="button" onClick={() => setAskEnd(false)}>Prekliči</button>
          </div>
        </div>,
      );
    }
    const waitText = running
      ? lastRun!.status === "queued"
        ? liveStatus === "starting" ? "Čakam, da se živa seja zažene …" : liveOpen ? "Claude dela …" : "Zaganjam runner …"
        : "Claude dela …"
      : liveStatus === "starting" ? "Zaganjam živo sejo …"
      : liveStatus === "ending" ? "Objavljam spremembe seje …"
      : null;
    const waitUrl = running ? lastRun!.gh_run_url : liveOpen ? live!.gh_run_url : null;
    if (waitText) {
      out.push(
        <div className="working" id="working" key="working">
          <i></i><i></i><i></i>
          <span>{waitText}</span>
          {waitUrl && (
            <span className="cc-status"> · <a href={waitUrl} target="_blank" rel="noopener">Actions</a></span>
          )}
        </div>,
      );
    }
    return out;
  }

  const pvUrl = liveUrl || repo.deploy_url || "";

  return (
    <div
      ref={rootRef}
      className={`cc${navHidden ? " nav-hidden" : ""}`}
      style={{ ["--accent" as string]: accent, ["--accent2" as string]: accent2, ["--accent-fg" as string]: accentFg(accent) }}
    >
      <header>
        <button type="button" className="ico" title="Nazaj" aria-label="Nazaj" onClick={() => router.push("/")}>
          <Svg p='<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>' />
        </button>
        <button type="button" className="app-icon" title="Osveži stran" aria-label="Osveži stran" onClick={() => location.reload()}>
          <span className="app-ico" dangerouslySetInnerHTML={{ __html: iconSvg(style.icon) }} />
        </button>
        <div className="title">
          <b>{title}</b>
          <span>
            <Svg p={ICON.branch} />
            {repo.full_name} · {repo.mode === "pr" ? "PR" : repo.default_branch}
          </span>
        </div>
        <button
          type="button"
          className="ico"
          id="auto"
          aria-pressed={repo.auto}
          aria-label="Samodejno"
          title={repo.auto ? "Samodejno: Claude sme vse razen nevarnih ukazov (klik: vprašaj za ukaze)" : "Vpraša za ukaze, ki niso na seznamu (klik: samodejno)"}
          onClick={toggleAuto}
        >
          <Svg p='<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>' />
        </button>
        <button
          type="button"
          className="ico"
          id="live"
          aria-pressed={liveOpen}
          aria-label="Živa seja"
          title={
            liveStatus === "starting" ? "Živa seja se zaganja (klik: prekliči)"
            : liveStatus === "ending" ? "Živa seja se zaključuje"
            : liveStatus === "ready" && running ? "Claude dela: počakaj ali ga ustavi, nato končaj sejo"
            : liveStatus === "ready" ? "Živa seja teče (klik: končaj sejo in objavi spremembe)"
            : "Začni živo sejo: dev strežnik v Actions, predogled v živo, objava s Push"
          }
          disabled={!ready || liveStatus === "ending" || (liveStatus === "ready" && running)}
          onClick={toggleLive}
        >
          <Svg p={ICO_LIVE} />
        </button>
        <button
          type="button"
          className="ico"
          id="push"
          title={
            liveStatus === "ending" ? "Objavljam spremembe seje …"
            : liveStatus === "ready" ? `Push: končaj živo sejo in objavi spremembe ${repo.mode === "pr" ? "v pull request" : "v " + repo.default_branch}`
            : "Push: samo v živi seji (sicer Klodi objavi po vsakem teku sam)"
          }
          aria-label="Push"
          disabled={liveStatus !== "ready" || running}
          onClick={pushLive}
        >
          <Svg p={ICO_PUSH} />
        </button>
        <a href={`https://github.com/${repo.full_name}${lastRun?.commit_url ? "/commits/" + repo.default_branch : ""}`} target="_blank" rel="noopener" className="gh-link">
          <button type="button" className="ico" title="Odpri na GitHubu" aria-label="Odpri na GitHubu">
            <Svg p={ICON.github} />
          </button>
        </a>
      </header>

      <section id="pv" ref={pvRef} className={pvUrl ? "" : "off"}>
        <div className="pv-bar">
          <span className={`dot${pvUrl ? " on" : ""}${liveUrl ? " live" : ""}`}></span>
          <span className="pv-url">
            {liveUrl ? "živo · " : liveStatus === "starting" ? "zaganjam živo sejo · " : ""}
            {pvUrl.replace(/^https?:\/\//, "") || "brez predogleda"}
          </span>
          {device && (
            <span className="pv-size" title="Velikost okvirja · povečava">
              {devW}×{devH}{scale < 1 ? ` · ${Math.round(scale * 100)} %` : ""}
            </span>
          )}
          <select
            className="pv-dev"
            value={deviceId}
            title="Dimenzije predogleda"
            aria-label="Dimenzije predogleda"
            onChange={(e) => pickDevice(e.target.value)}
          >
            <option value="">Prilagodljivo</option>
            {DEVICES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.w}×{d.h})
              </option>
            ))}
          </select>
          {device && (
            <button type="button" className="ico" title="Zasukaj" aria-label="Zasukaj" aria-pressed={rotated} onClick={rotate}>
              <Svg p={ICO_ROTATE} />
            </button>
          )}
          <button type="button" className="ico" title="Osveži" aria-label="Osveži" onClick={() => setFrameKey((k) => k + 1)}>
            <Svg p='<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>' />
          </button>
          {pvUrl && (
            <a href={pvUrl} target="_blank" rel="noopener">
              <button type="button" className="ico" title="Odpri v novem zavihku" aria-label="Odpri v novem zavihku">
                <Svg p='<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>' />
              </button>
            </a>
          )}
          <button
            type="button"
            className="ico"
            title={navHidden ? "Pokaži glavo" : "Skrij glavo"}
            aria-label="Skrij"
            onClick={toggleHide}
          >
            <Svg p={navHidden ? ICO_DOWN : ICO_UP} />
          </button>
        </div>
        <div ref={stageRef} className={`pv-stage${device ? " dev" : ""}`}>
          {pvUrl && ssoReady && (
            <iframe
              key={frameKey}
              ref={frameRef}
              title="Predogled"
              src={pvUrl + (suiteApp ? sso?.hash ?? "" : "")}
              allow="clipboard-write"
              style={device ? { width: devW, height: devH, transform: `translate(-50%, -50%) scale(${scale})` } : undefined}
            />
          )}
        </div>
        <div className="pv-empty pv-off">
          <span>
            {liveStatus === "starting"
              ? "Zaganjam dev strežnik in tunel …"
              : "Predogled ni nastavljen. V Nastavitvah vpiši objavljen naslov aplikacije ali začni živo sejo."}
          </span>
          <button type="button" onClick={() => router.push("/nastavitve#repozitoriji")}>Nastavitve</button>
        </div>
      </section>
      <div id="grip" ref={gripRef} aria-hidden="true"></div>

      <main
        id="chat"
        ref={chatRef}
        aria-live="polite"
        onScroll={(e) => {
          const c = e.currentTarget;
          nearBottom.current = c.scrollHeight - c.scrollTop - c.clientHeight < 80;
        }}
      >
        {renderChat()}
      </main>

      <form ref={formRef} className={plan ? "planning" : ""} onSubmit={submit}>
        <button
          type="button"
          id="plan"
          title="Načrt: Claude samo pripravi načrt, nič ne spremeni"
          aria-label="Načrt"
          aria-pressed={plan}
          onClick={() => { setPlan(!plan); taRef.current?.focus(); }}
        >
          <Svg p={ICON.plan} />
        </button>
        <textarea
          ref={taRef}
          rows={1}
          value={prompt}
          placeholder={plan ? "Kaj naj Claude načrtuje?" : "Kaj naj Claude naredi?"}
          enterKeyHint="send"
          onChange={(e) => { setPrompt(e.target.value); store(K + "-draft", e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (!e.shiftKey && window.matchMedia("(pointer: fine)").matches))) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button
          type="submit"
          id="send"
          className={running ? "stop" : ""}
          title={running ? "Ustavi" : "Pošlji"}
          aria-label={running ? "Ustavi" : "Pošlji"}
          disabled={!running && (!ready || sending || liveStatus === "ending")}
        >
          <Svg p={running ? ICON.stop : ICON.send} />
        </button>
      </form>
    </div>
  );
}
