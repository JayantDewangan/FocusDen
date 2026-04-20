import React, { useState, useEffect, Component } from "react";
import { 
  LuPlay, LuPause, LuLock, LuRotateCcw, LuCoffee, LuTarget, 
  LuSkull, LuBan, LuCircleCheck, LuGlobe, LuX, LuFlame, LuTrophy
} from "react-icons/lu";

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// Error boundary to prevent a single tab from crashing the whole extension
class TabErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, color: "#ff6b6b", fontFamily: "DM Mono, monospace", fontSize: 12, lineHeight: 1.6 }}>
          <div style={{ fontWeight: 700, marginBottom: 8, color: "#ff9090" }}>Something went wrong rendering this tab.</div>
          <div style={{ color: "#555", wordBreak: "break-all" }}>{String(this.state.error?.message || "")}</div>
          <button onClick={() => this.setState({ hasError: false, error: null })} style={{ marginTop: 14, background: "#e8ff6b", color: "#0e0e0e", border: "none", borderRadius: 8, padding: "8px 16px", fontFamily: "Syne, sans-serif", fontWeight: 700, cursor: "pointer", fontSize: 12 }}>Retry</button>
        </div>
      );
    }
    return this.props.children;
  }
}

const sendMessage = (msg) => {
  if (typeof chrome !== "undefined" && chrome.runtime) {
    chrome.runtime.sendMessage(msg, () => { const _ = chrome.runtime.lastError; });
  }
};

export default function App() {
  const [tab, setTab] = useState("Focus");
  const [state, setState] = useState({
    isRunning: false, isBreak: false,
    workMin: 25, breakMin: 5, remainingSec: 25 * 60, endTime: null,
    hardcoreMode: false, sessions: 0, totalFocusMin: 0, streak: 0,
    mode: "blocklist", blocklist: [], allowlist: [], history: {}
  });
  const [visualTimerSec, setVisualTimerSec] = useState(25 * 60);

  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.storage) {
      sendMessage({ type: "CHECK_NEW_DAY" });
      chrome.storage.local.get(null, (data) => {
        if (data && Object.keys(data).length > 0) setState(prev => ({ ...prev, ...data }));
      });
      const listener = (changes, area) => {
        if (area === "local") chrome.storage.local.get(null, (data) => setState(prev => ({ ...prev, ...data })));
      };
      chrome.storage.onChanged.addListener(listener);
      return () => chrome.storage.onChanged.removeListener(listener);
    }
  }, []);

  useEffect(() => {
    if (state.isRunning && state.endTime) {
      const tick = () => setVisualTimerSec(Math.max(0, Math.floor((state.endTime - Date.now()) / 1000)));
      tick();
      const id = setInterval(tick, 500);
      return () => clearInterval(id);
    } else {
      setVisualTimerSec(state.remainingSec);
    }
  }, [state.isRunning, state.endTime, state.remainingSec]);

  const handleStart = () => sendMessage({ type: "START" });
  const handlePause = () => { if (!state.hardcoreMode) sendMessage({ type: "PAUSE" }); };
  const handleReset = () => { if (!(state.hardcoreMode && state.isRunning)) sendMessage({ type: "RESET" }); };
  const updateStorage = (updates) => chrome.storage.local.set(updates);

  return (
    <div style={{ width: 376, minHeight: 516, background: "#0e0e0e", color: "#f0f0f0", fontFamily: "Syne, sans-serif", display: "flex", flexDirection: "column", overflowX: "hidden" }}>
      <div style={{ padding: "18px 20px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #1a1a1a" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: "#e8ff6b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>{"🐻"}</div>
          <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: "-0.5px" }}>FocusDen</span>
        </div>
        <div style={{ background: state.isRunning ? "#0d2200" : "#1e1e1e", color: state.isRunning ? "#6bffc8" : "#444", fontSize: 10, fontFamily: "DM Mono, monospace", padding: "4px 10px", borderRadius: 20, letterSpacing: "0.08em", border: state.isRunning ? "1px solid #6bffc822" : "1px solid transparent" }}>
          {state.isRunning ? "ACTIVE" : "IDLE"}
        </div>
      </div>

      <div style={{ display: "flex", borderBottom: "1px solid #1e1e1e", padding: "0 20px" }}>
        {["Focus", "Sites", "Stats"].map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ background: "none", border: "none", color: tab === t ? "#e8ff6b" : "#555", fontFamily: "Syne, sans-serif", fontWeight: tab === t ? 700 : 400, fontSize: 13, padding: "14px 16px 12px", cursor: "pointer", borderBottom: tab === t ? "2px solid #e8ff6b" : "2px solid transparent", marginBottom: -1, letterSpacing: "0.05em" }}>
            {t.toUpperCase()}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowX: "hidden" }}>
        {tab === "Focus" && <TabErrorBoundary key="focus"><FocusTab state={state} visualTimerSec={visualTimerSec} onStart={handleStart} onPause={handlePause} onReset={handleReset} updateStorage={updateStorage} /></TabErrorBoundary>}
        {tab === "Sites" && <TabErrorBoundary key="sites"><SitesTab state={state} updateStorage={updateStorage} /></TabErrorBoundary>}
        {tab === "Stats" && <TabErrorBoundary key="stats"><StatsTab state={state} /></TabErrorBoundary>}
      </div>
    </div>
  );
}

function FocusTab({ state, visualTimerSec, onStart, onPause, onReset, updateStorage }) {
  const { isRunning, isBreak, hardcoreMode, sessions, workMin, breakMin } = state;
  const total = isBreak ? breakMin * 60 : workMin * 60;
  const progress = total > 0 ? visualTimerSec / total : 1;
  const r = 70, circ = 2 * Math.PI * r;
  const color = isBreak ? "#6bffc8" : "#e8ff6b";

  return (
    <div style={{ padding: "24px 20px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, background: isBreak ? "#0d2e1f" : "#1e2200", color: isBreak ? "#6bffc8" : "#e8ff6b", fontSize: 11, fontFamily: "DM Mono, monospace", padding: "4px 10px", borderRadius: 20 }}>
          {isBreak ? <LuCoffee size={12} /> : <LuTarget size={12} />}
          {isBreak ? "BREAK" : "FOCUS"}
        </span>
        <span style={{ color: "#444", fontSize: 11, fontFamily: "DM Mono, monospace" }}>{sessions} sessions today</span>
      </div>

      <div style={{ position: "relative", width: 180, height: 180 }}>
        <svg width="180" height="180" style={{ transform: "rotate(-90deg)" }}>
          <circle cx="90" cy="90" r={r} fill="none" stroke="#1a1a1a" strokeWidth="8" />
          <circle cx="90" cy="90" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - progress)} style={{ transition: "stroke-dashoffset 0.5s linear, stroke 0.3s" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 30, letterSpacing: "-1px", lineHeight: 1, fontFamily: "sans-serif" }}>{fmt(visualTimerSec)}</span>
          <span style={{ color: "#444", fontSize: 11, fontFamily: "DM Mono, monospace", marginTop: 4 }}>{isBreak ? `${breakMin}:00 break` : `${workMin}:00 focus`}</span>
        </div>
      </div>

      <div style={{ display: "flex", gap: 12 }}>
        {!isRunning
          ? <button onClick={onStart} style={{ display: "flex", alignItems: "center", gap: 6, background: "#e8ff6b", color: "#0e0e0e", border: "none", borderRadius: 10, padding: "10px 24px", fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 13, cursor: "pointer" }}><LuPlay size={16} /> START</button>
          : <button onClick={onPause} style={{ display: "flex", alignItems: "center", gap: 6, background: hardcoreMode ? "#2a2a2a" : "#ff6b6b", color: hardcoreMode ? "#444" : "#0e0e0e", border: "none", borderRadius: 10, padding: "10px 24px", fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 13, cursor: hardcoreMode ? "not-allowed" : "pointer" }}>
              {hardcoreMode ? <><LuLock size={16} /> LOCKED</> : <><LuPause size={16} /> PAUSE</>}
            </button>
        }
        <button onClick={onReset} style={{ display: "flex", alignItems: "center", gap: 6, background: "#1e1e1e", color: "#888", border: "none", borderRadius: 10, padding: "10px 20px", fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 13, cursor: (hardcoreMode && isRunning) ? "not-allowed" : "pointer", opacity: (hardcoreMode && isRunning) ? 0.5 : 1 }}>
          <LuRotateCcw size={16} /> RESET
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", background: "#141414", borderRadius: 12, padding: "12px 16px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#ccc", fontSize: 13, fontWeight: 600 }}>
            <LuSkull size={14} color={hardcoreMode ? "#e8ff6b" : "#888"} /> Hardcore Mode
          </div>
          <div style={{ color: "#444", fontSize: 11, fontFamily: "DM Mono, monospace", marginTop: 2 }}>{hardcoreMode ? "No escape. Commit." : "Lock timer once started"}</div>
        </div>
        <div onClick={() => !isRunning && updateStorage({ hardcoreMode: !hardcoreMode })} style={{ width: 44, height: 24, borderRadius: 12, background: hardcoreMode ? "#e8ff6b" : "#2a2a2a", position: "relative", cursor: isRunning ? "not-allowed" : "pointer", flexShrink: 0 }}>
          <div style={{ position: "absolute", top: 3, left: hardcoreMode ? 23 : 3, width: 18, height: 18, borderRadius: "50%", background: hardcoreMode ? "#0e0e0e" : "#555", transition: "left 0.2s" }} />
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, width: "100%" }}>
        {[{ label: "FOCUS MIN", key: "work", val: workMin, color: "#e8ff6b" }, { label: "BREAK MIN", key: "break", val: breakMin, color: "#6bffc8" }].map(({ label, key, val, color }) => (
          <div key={label} style={{ flex: 1, background: "#141414", borderRadius: 12, padding: "10px 14px", opacity: isRunning ? 0.5 : 1 }}>
            <div style={{ color: "#555", fontSize: 10, fontFamily: "DM Mono, monospace", marginBottom: 6, letterSpacing: "0.08em" }}>{label}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button onClick={() => { if (!isRunning) { const v = Math.max(1, val - 1); const u = { [`${key}Min`]: v }; if ((key === "work" && !isBreak) || (key === "break" && isBreak)) u.remainingSec = v * 60; updateStorage(u); } }} style={{ background: "#2a2a2a", border: "none", color: "#ccc", width: 24, height: 24, borderRadius: 6, cursor: isRunning ? "not-allowed" : "pointer", fontSize: 18, lineHeight: "22px", textAlign: "center" }}>-</button>
              <span style={{ color, fontWeight: 700, fontSize: 18, flex: 1, textAlign: "center" }}>{val}</span>
              <button onClick={() => { if (!isRunning) { const v = Math.min(180, val + 1); const u = { [`${key}Min`]: v }; if ((key === "work" && !isBreak) || (key === "break" && isBreak)) u.remainingSec = v * 60; updateStorage(u); } }} style={{ background: "#2a2a2a", border: "none", color: "#ccc", width: 24, height: 24, borderRadius: 6, cursor: isRunning ? "not-allowed" : "pointer", fontSize: 18, lineHeight: "22px", textAlign: "center" }}>+</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SitesTab({ state, updateStorage }) {
  const mode = (state.mode === "blocklist" || state.mode === "focuslist") ? state.mode : "blocklist";
  const safeBlocklist = Array.isArray(state.blocklist) ? state.blocklist : [];
  const safeAllowlist = Array.isArray(state.allowlist) ? state.allowlist : [];
  const list = mode === "blocklist" ? safeBlocklist : safeAllowlist;
  const listKey = mode === "blocklist" ? "blocklist" : "allowlist";
  const [input, setInput] = useState("");

  const addSite = () => {
    const url = input.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (!url) return;
    updateStorage({ [listKey]: [...new Set([...list, url])] });
    setInput("");
  };

  const modeColor = mode === "blocklist" ? "#ff6b6b" : "#6bffc8";
  const modeBorder = mode === "blocklist" ? "rgba(255,107,107,0.25)" : "rgba(107,255,200,0.25)";

  return (
    <div style={{ padding: "20px 20px", background: "#0e0e0e", minHeight: 400, boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["blocklist", "focuslist"].map((m) => {
          const active = mode === m;
          const ac = m === "blocklist" ? "#ff6b6b" : "#6bffc8";
          return (
            <button key={m} onClick={() => updateStorage({ mode: m })} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, flex: 1, padding: "11px 10px", cursor: "pointer", fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 12, letterSpacing: "0.04em", background: active ? `rgba(${m === "blocklist" ? "255,107,107" : "107,255,200"},0.1)` : "#141414", color: active ? ac : "#555", border: `1px solid ${active ? (m === "blocklist" ? "rgba(255,107,107,0.3)" : "rgba(107,255,200,0.3)") : "#2a2a2a"}`, borderRadius: 10, transition: "all 0.2s" }}>
              {m === "blocklist" ? <LuBan size={14}/> : <LuCircleCheck size={14}/>}
              {m === "blocklist" ? "BLOCK LIST" : "FOCUS LIST"}
            </button>
          );
        })}
      </div>

      <div style={{ background: "#141414", border: `1px solid ${modeBorder}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
        <div style={{ color: modeColor, fontSize: 11, fontFamily: "DM Mono, monospace", fontWeight: 600, marginBottom: 2 }}>{mode === "blocklist" ? "BLOCK MODE" : "FOCUS MODE"}</div>
        <div style={{ color: "#666", fontSize: 11, fontFamily: "DM Mono, monospace", lineHeight: 1.5 }}>{mode === "blocklist" ? "These sites are blocked during focus sessions." : "ONLY these sites are accessible during sessions."}</div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSite()} placeholder="e.g. youtube.com" style={{ flex: 1, background: "#141414", border: "1px solid #2a2a2a", borderRadius: 10, padding: "10px 14px", color: "#f0f0f0", fontFamily: "DM Mono, monospace", fontSize: 12, outline: "none" }} />
        <button onClick={addSite} style={{ background: "#e8ff6b", color: "#0e0e0e", border: "none", borderRadius: 10, padding: "10px 18px", fontFamily: "Syne, sans-serif", fontWeight: 700, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>+ ADD</button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto" }}>
        {list.length === 0 && <div style={{ color: "#333", fontFamily: "DM Mono, monospace", fontSize: 12, textAlign: "center", padding: "30px 0" }}>No sites added yet</div>}
        {list.map((site) => (
          <div key={site} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#141414", border: "1px solid #1e1e1e", borderRadius: 10, padding: "9px 14px" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, color: "#bbb", fontFamily: "DM Mono, monospace", fontSize: 12 }}>
              <LuGlobe size={13} color={modeColor} style={{ flexShrink: 0 }} /> {site}
            </span>
            <button onClick={() => updateStorage({ [listKey]: list.filter((s) => s !== site) })} style={{ background: "none", border: "none", color: "#444", cursor: "pointer", display: "flex", alignItems: "center", padding: 4, flexShrink: 0 }}>
              <LuX size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function StatsTab({ state }) {
  const safeHistory = (state.history && typeof state.history === "object") ? state.history : {};
  const currentStreak = typeof state.streak === "number" ? state.streak : 0;
  const sessions = typeof state.sessions === "number" ? state.sessions : 0;
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const todayDate = today.getDate();
  const todayStr = today.toLocaleDateString("en-CA");
  const monthName = today.toLocaleString("default", { month: "long" });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDow = new Date(year, month, 1).getDay();

  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = new Date(year, month, d).toLocaleDateString("en-CA");
    const mins = safeHistory[dateStr] || 0;
    cells.push({ d, mins, isToday: d === todayDate, isFuture: d > todayDate });
  }

  const getHeatStyle = (mins, isFuture) => {
    if (isFuture)   return { bg: "transparent", fg: "#252525" };
    if (mins <= 0)  return { bg: "#161618", fg: "#383845" };
    if (mins <= 25) return { bg: "rgba(232,255,107,0.13)", fg: "#7a9a28" };
    if (mins <= 60) return { bg: "rgba(232,255,107,0.28)", fg: "#b0ce3a" };
    if (mins <= 120) return { bg: "rgba(232,255,107,0.55)", fg: "#cee848" };
    return { bg: "rgba(232,255,107,0.88)", fg: "#1a2200" };
  };

  const todayMins = safeHistory[todayStr] || 0;
  const todayDisplay = todayMins >= 60 ? `${Math.floor(todayMins / 60)}h ${todayMins % 60}m` : `${todayMins}m`;

  return (
    <div style={{ background: "#0e0e0e", padding: "14px 16px 16px", boxSizing: "border-box", width: "100%" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#f0f0f0", lineHeight: 1 }}>{monthName} {year}</div>
          <div style={{ fontSize: 10, color: "#555", fontFamily: "DM Mono, monospace", marginTop: 3 }}>Day {todayDate} - {sessions} session{sessions !== 1 ? "s" : ""} today</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#e8ff6b", lineHeight: 1 }}>{todayDisplay}</div>
          <div style={{ fontSize: 9, color: "#555", fontFamily: "DM Mono, monospace", marginTop: 3, letterSpacing: "0.06em" }}>FOCUSED TODAY</div>
        </div>
      </div>

      <div style={{ height: 1, background: "#1e1e1e", marginBottom: 10 }} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginBottom: 4 }}>
        {["S","M","T","W","T","F","S"].map((lbl, i) => (
          <div key={i} style={{ textAlign: "center", fontSize: 9, fontWeight: 700, color: "#3a3a45", fontFamily: "DM Mono, monospace" }}>{lbl}</div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
        {cells.map((cell, i) => {
          if (!cell) return <div key={`e${i}`} />;
          const { bg, fg } = getHeatStyle(cell.mins, cell.isFuture);
          return (
            <div key={cell.d} title={cell.isFuture ? "" : `${cell.d} ${monthName}: ${cell.mins}m focused`} style={{ aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 6, background: bg, color: fg, fontSize: 10, fontWeight: cell.isToday ? 800 : 500, outline: cell.isToday ? "2px solid #e8ff6b" : "none", outlineOffset: -1 }}>
              {cell.d}
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 8, justifyContent: "flex-end" }}>
        <div style={{ fontSize: 8, color: "#383845", fontFamily: "DM Mono, monospace" }}>0m</div>
        {[0.13, 0.28, 0.55, 0.88].map((op, i) => <div key={i} style={{ width: 10, height: 10, borderRadius: 3, background: `rgba(232,255,107,${op})` }} />)}
        <div style={{ fontSize: 8, color: "#7a9a28", fontFamily: "DM Mono, monospace" }}>2h+</div>
      </div>

      <div style={{ height: 1, background: "#1e1e1e", margin: "10px 0" }} />

      <div style={{ display: "flex", gap: 8 }}>
        {[
          { label: "CURRENT STREAK", val: currentStreak, icon: <LuFlame color="#ff6b35" size={15} />, iconBg: "rgba(255,107,53,0.12)", iconBorder: "rgba(255,107,53,0.2)" },
          { label: "BEST STREAK", val: Math.max(currentStreak, state.bestStreak || 0), icon: <LuTrophy color="#e8c323" size={15} />, iconBg: "rgba(232,195,35,0.12)", iconBorder: "rgba(232,195,35,0.2)" }
        ].map(({ label, val, icon, iconBg, iconBorder }) => (
          <div key={label} style={{ flex: 1, background: "#141414", borderRadius: 10, padding: "10px 12px", border: "1px solid #1e1e1e", display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, background: iconBg, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${iconBorder}`, flexShrink: 0 }}>{icon}</div>
            <div>
              <div style={{ fontSize: 9, color: "#555", fontFamily: "DM Mono, monospace", letterSpacing: "0.04em", marginBottom: 2 }}>{label}</div>
              <div style={{ color: "#f0f0f0", fontWeight: 800, fontSize: 18, lineHeight: 1 }}>{val} <span style={{ fontSize: 10, color: "#444", fontWeight: 400 }}>days</span></div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ textAlign: "center", color: "#2a2a2a", fontSize: 9, fontFamily: "DM Mono, monospace", marginTop: 10 }}>
        Complete a session each day to keep your streak
      </div>
    </div>
  );
}
