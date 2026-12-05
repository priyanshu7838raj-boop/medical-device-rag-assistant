import { useEffect, useRef, useState, type FormEvent } from "react";
import { android, androidRequest } from "./android";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import {
  ArrowRightIcon,
  ArrowUpIcon,
  ChatBubbleIcon,
  CheckCircledIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ExclamationTriangleIcon,
  EyeOpenIcon,
  FileTextIcon,
  GearIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  Pencil1Icon,
  PlusIcon,
  ReaderIcon,
  TrashIcon,
  UploadIcon,
} from "@radix-ui/react-icons";
import {
  BottomSheet,
  Carousel,
  KeyboardInput,
  KeyboardTextarea,
  MobileScroll,
  useKeyboard,
  useKeyboardInsets,
} from "./mobile";

type Manual = {
  id: string;
  name: string;
  size: number;
  category: string;
  status: string;
  progress: number;
  error: string | null;
  units: number;
  unit: string;
  skipped: number;
  created: string;
};
type Source = { id: number; page: number; text: string };
type Message = {
  id?: number;
  role: string;
  content: string;
  sources: Source[];
};
type Status = {
  authenticated: boolean;
  password_required: boolean;
  groq_configured: boolean;
  model: string;
  demo?: boolean;
};
type Page = { number: number; text: string; unit: string; total: number };
type Route = "upload" | "manuals" | "chat";
const categories = ["Other", "Electronics", "Home & Auto", "Appliances"];
const title = { upload: "Upload", manuals: "My Manuals", chat: "Ask Q&A" };
const suggested = [
  "How do I get started?",
  "What safety precautions should I follow?",
  "How do I troubleshoot common problems?",
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (android) return androidRequest<T>(path, init?.method, typeof init?.body === "string" ? init.body : "");
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      "X-DocuSense": "1",
      ...(init?.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init?.headers,
    },
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "That request could not be completed.",
    );
  return data;
}

function AnswerText({ text }: { text: string }) {
  return text.split("\n").map((line, index) => {
    const point = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
    const content = (point ? point[2] : line).split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      i % 2 === 1 ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
    );
    return point ? (
      <span className="answer-point" key={index}>
        <span>{/^\d/.test(point[1]) ? point[1] : "•"}</span>
        <span>{content}</span>
      </span>
    ) : <span className="answer-line" key={index}>{content}</span>;
  });
}

export default function Prototype() {
  const keyboard = useKeyboard();
  const keyboardInsets = useKeyboardInsets();
  const bottomInset = android ? 0 : keyboardInsets.bottomInset;
  const [route, setRoute] = useState<Route>(
    () =>
      (["upload", "manuals", "chat"].includes(location.hash.slice(1))
        ? location.hash.slice(1)
        : "upload") as Route,
  );
  const [status, setStatus] = useState<Status | null>(null);
  const [savingGroq, setSavingGroq] = useState(false);
  const [groqError, setGroqError] = useState("");
  const [manuals, setManuals] = useState<Manual[]>([]);
  const [activeId, setActiveId] = useState(
    localStorage.getItem("docusense_manual") || "",
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [writing, setWriting] = useState<{ message: Message; text: string } | null>(null);
  const writingMessage = writing?.message;
  const [loadingChat, setLoadingChat] = useState(false);
  const [question, setQuestion] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [settings, setSettings] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [editing, setEditing] = useState<Manual | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("Other");
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [pageManual, setPageManual] = useState<Manual | null>(null);
  const [password, setPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const endMessage = useRef<HTMLDivElement>(null);
  const active = manuals.find((m) => m.id === activeId);
  useEffect(() => {
    if (status?.demo && manuals.length && !manuals.some((manual) => manual.id === activeId))
      setActiveId(manuals[0].id);
  }, [status?.demo, manuals, activeId]);
  const processing = manuals.some((m) =>
    ["queued", "processing"].includes(m.status),
  );
  const recent = manuals[0];

  function fail(reason: unknown) {
    setError(
      reason instanceof Error
        ? reason.message
        : "Something went wrong. Please try again.",
    );
  }
  async function refresh() {
    setManuals(await api<Manual[]>("/manuals"));
  }
  function navigate(next: Route) {
    keyboard.hide();
    location.hash = next;
    setRoute(next);
    setError("");
  }
  function selectManual(m: Manual) {
    keyboard.hide();
    setActiveId(m.id);
    localStorage.setItem("docusense_manual", m.id);
    setSwitcher(false);
    navigate("chat");
  }
  useEffect(() => {
    api<Status>("/status").then(setStatus).catch(fail);
  }, []);
  useEffect(() => {
    if (status?.authenticated) refresh().catch(fail);
  }, [status?.authenticated]);
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => refresh().catch(fail), 1800);
    return () => clearInterval(timer);
  }, [processing]);
  useEffect(() => {
    const changed = () => {
      const value = location.hash.slice(1);
      if (["upload", "manuals", "chat"].includes(value)) {
        keyboard.hide();
        setRoute(value as Route);
      }
    };
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    let current = true;
    setMessages([]);
    setWriting(null);
    setQuestion("");
    setLoadingChat(Boolean(activeId && status?.authenticated));
    if (activeId && status?.authenticated)
      api<Message[]>(`/manuals/${activeId}/messages`)
        .then((data) => {
          if (current) setMessages(data);
        })
        .catch((reason) => {
          if (current) fail(reason);
        })
        .finally(() => {
          if (current) setLoadingChat(false);
        });
    return () => {
      current = false;
    };
  }, [activeId, status?.authenticated]);
  useEffect(() => {
    if (!writingMessage) return;
    const characters = Array.from(writingMessage.content);
    const duration = Math.min(3200, Math.max(650, characters.length * 9));
    const started = performance.now();
    const timer = window.setInterval(() => {
      const progress = (performance.now() - started) / duration;
      if (progress >= 1) {
        window.clearInterval(timer);
        setWriting(null);
      } else {
        setWriting({ message: writingMessage, text: characters.slice(0, Math.ceil(progress * characters.length)).join("") });
      }
    }, 30);
    return () => window.clearInterval(timer);
  }, [writingMessage]);
  useEffect(() => {
    if (route === "chat")
      endMessage.current?.scrollIntoView({ behavior: writing ? "instant" : "smooth", block: "end" });
  }, [messages, sending, route, writing]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function upload(file?: File) {
    if (!file || uploading) return;
    const isPdf = /\.pdf$/i.test(file.name);
    const limit = isPdf ? 1024 ** 3 : 20 * 1024 ** 2;
    if (file.size > limit) {
      setError(`Choose a file no larger than ${isPdf ? "1 GiB" : "20 MiB"}.`);
      return;
    }
    if (!/\.(pdf|docx|txt|md)$/i.test(file.name)) {
      setError("Choose a PDF, DOCX, TXT, or Markdown file.");
      return;
    }
    keyboard.hide();
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const manual = await api<Manual>("/manuals", {
        method: "POST",
        body: form,
      });
      await refresh();
      setActiveId(manual.id);
      localStorage.setItem("docusense_manual", manual.id);
      setToast("Manual added to your library.");
    } catch (reason) {
      fail(reason);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function browse() {
    if (!android) {
      fileInput.current?.click();
      return;
    }
    if (uploading) return;
    keyboard.hide();
    setUploading(true);
    setError("");
    try {
      const manual = await androidRequest<Manual | null>("/manuals", "IMPORT");
      if (!manual) return;
      await refresh();
      setActiveId(manual.id);
      localStorage.setItem("docusense_manual", manual.id);
      setToast("Manual added to your library.");
    } catch (reason) {
      fail(reason);
    } finally {
      setUploading(false);
    }
  }
  async function sample() {
    try {
      if (android) {
        const manual = await androidRequest<Manual>("/manuals", "SAMPLE");
        await refresh();
        setActiveId(manual.id);
        localStorage.setItem("docusense_manual", manual.id);
        return;
      }
      const response = await fetch("/sample-manual.pdf");
      if (!response.ok) throw new Error("The sample manual is unavailable.");
      await upload(
        new File([await response.blob()], "Fieldnote Mini Camera.pdf", {
          type: "application/pdf",
        }),
      );
    } catch (reason) {
      fail(reason);
    }
  }
  async function ask(event?: FormEvent, prompt = question) {
    event?.preventDefault();
    if (!active || !prompt.trim() || sending || loadingChat) return;
    keyboard.hide();
    setSending(true);
    setError("");
    try {
      const result = await api<{ answer: string; sources: Source[] }>(
        `/manuals/${active.id}/chat`,
        { method: "POST", body: JSON.stringify({ question: prompt.trim() }) },
      );
      const reply = { role: "assistant", content: result.answer, sources: result.sources };
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        setWriting({ message: reply, text: "" });
      setMessages((previous) => [
        ...previous,
        { role: "user", content: prompt.trim(), sources: [] },
        reply,
      ]);
      setQuestion("");
    } catch (reason) {
      fail(reason);
    } finally {
      setSending(false);
    }
  }
  async function viewPage(manual: Manual, number: number) {
    try {
      keyboard.hide();
      const result = await api<Page>(`/manuals/${manual.id}/pages/${number}`);
      setPageManual(manual);
      setPage(result);
    } catch (reason) {
      fail(reason);
    }
  }
  function edit(manual: Manual) {
    keyboard.hide();
    setEditing(manual);
    setEditName(manual.name);
    setEditCategory(manual.category);
    setDeleting(false);
  }
  async function saveManual(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/manuals/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editName, category: editCategory }),
      });
      await refresh();
      setEditing(null);
      setToast("Manual updated.");
    } catch (reason) {
      fail(reason);
    } finally {
      setSaving(false);
    }
  }
  async function deleteManual() {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/manuals/${editing.id}`, { method: "DELETE" });
      if (activeId === editing.id) {
        setActiveId("");
        localStorage.removeItem("docusense_manual");
      }
      setEditing(null);
      await refresh();
      setToast("Manual and its conversation deleted.");
    } catch (reason) {
      fail(reason);
    } finally {
      setSaving(false);
    }
  }
  async function login(event: FormEvent) {
    event.preventDefault();
    setLoggingIn(true);
    setError("");
    try {
      await api("/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      setPassword("");
      keyboard.hide();
      setStatus(await api<Status>("/status"));
    } catch (reason) {
      fail(reason);
    } finally {
      setLoggingIn(false);
    }
  }
  function card(manual: Manual, compact = false) {
    return (
      <article className="manual-card" key={manual.id}>
        <div className="manual-top">
          <div className="file-cover">
            <FileTextIcon />
            <span>{manual.unit === "page" ? "PDF" : "DOC"}</span>
          </div>
          <div className="manual-info">
            <h3>{manual.name}</h3>
            <p>
              <span className={`status-dot ${manual.status}`} />
              {manual.status === "ready"
                ? `Ready · ${manual.units} ${manual.unit}${manual.units === 1 ? "" : "s"}`
                : manual.status === "error"
                  ? "Needs attention"
                  : "Reading your manual…"}
            </p>
          </div>
          {!status?.demo && <button
            className="icon-button"
            aria-label={`Manage ${manual.name}`}
            onClick={() => edit(manual)}
          >
            <Pencil1Icon />
          </button>}
        </div>
        {manual.status === "ready" ? (
          <>
            <div className="manual-actions">
              <button
                className={compact ? "primary" : "chat-button"}
                onClick={() => selectManual(manual)}
              >
                <ChatBubbleIcon />
                {compact ? "Start Asking Questions" : "Chat Now"}
                {compact && <ArrowRightIcon />}
              </button>
              {!compact && (
                <button
                  className="icon-button"
                  aria-label={`Read ${manual.name}`}
                  onClick={() => viewPage(manual, 1)}
                >
                  <EyeOpenIcon />
                </button>
              )}
            </div>
            {manual.skipped > 0 && (
              <p className="small warning">
                {manual.skipped} blank or scanned pages could not be indexed.
              </p>
            )}
          </>
        ) : manual.status === "error" ? (
          <p className="small warning">{manual.error}</p>
        ) : (
          <>
            <progress
              max="100"
              value={manual.progress}
              aria-label="Indexing progress"
            />
            <p className="small muted">
              {manual.progress < 35
                ? "Extracting text"
                : "Creating searchable vectors"}{" "}
              · {manual.progress}%
            </p>
          </>
        )}
      </article>
    );
  }

  return (
    <div className="docusense">
      <header className="app-header">
        <div className="brand-icon">
          <ReaderIcon />
        </div>
        <div className="brand">
          <strong>DocuSense</strong>
          <span>
            {status?.authenticated
              ? title[route]
              : "Your personal manual assistant"}
          </span>
        </div>
        <button
          className="account-button"
          aria-label="App settings"
          onClick={() => {
            keyboard.hide();
            setSettings(true);
          }}
        >
          <GearIcon />
        </button>
      </header>
      {error && (
        <div className="error-banner" role="alert">
          <ExclamationTriangleIcon />
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            ×
          </button>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircledIcon />
          {toast}
        </div>
      )}
      {!status ? (
        <div className="center-state">
          <ReaderIcon />
          <h2>Opening your library…</h2>
          {error && (
            <button className="secondary" onClick={() => location.reload()}>
              Try again
            </button>
          )}
        </div>
      ) : !status.authenticated ? (
        <MobileScroll className="screen-scroll">
          <form className="login-form" onSubmit={login}>
            <div className="large-icon">
              <LockClosedIcon />
            </div>
            <h1>
              Your manuals.
              <br />
              Just for you.
            </h1>
            <p className="muted">Sign in to your private DocuSense library.</p>
            <label htmlFor="password">Library password</label>
            <KeyboardInput
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onBlur={() => keyboard.hide()}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button className="primary" disabled={loggingIn}>
              {loggingIn ? "Signing in…" : "Unlock library"}
              <ArrowRightIcon />
            </button>
          </form>
        </MobileScroll>
      ) : (
        <>
          <MobileScroll
            className={`screen-scroll ${route === "chat" ? "chat-scroll" : ""}`}
          >
            <main className="screen-content">
              {status.demo && (
                <p className="demo-disclaimer">Educational prototype. Fictional training manual. Not intended for clinical decision-making. Questions and relevant excerpts are sent to Groq.</p>
              )}
              {route === "upload" && status.demo && (
                <>
                  <h1>Explore the sample manual</h1>
                  <p className="intro">Ask about the fictional Aster training monitor and inspect the source pages.</p>
                  {manuals.map((manual) => card(manual))}
                  <a
                    className="secondary demo-apk-download"
                    href="https://github.com/priyanshu7838raj-boop/medical-device-rag-assistant/releases/download/android-v0.4.2/DocuSense-Mobile.apk"
                  >
                    <DownloadIcon aria-hidden="true" />
                    Download Android APK
                  </a>
                </>
              )}
              {route === "upload" && !status.demo && (
                <>
                  <div className="eyebrow">
                    <span className="status-dot ready" /> YOUR PERSONAL MANUAL
                    ASSISTANT
                  </div>
                  <h1>Add a Manual</h1>
                  <p className="intro">
                    Less searching. More doing.
                    <br />
                    Upload a guide and get answers from its pages.
                  </p>
                  <button
                    className="dropzone"
                    disabled={uploading}
                    onClick={browse}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!android) upload(e.dataTransfer.files[0]);
                    }}
                  >
                    <span className="upload-orb">
                      <UploadIcon />
                    </span>
                    <strong>
                      {uploading
                        ? android ? "Importing your manual…" : "Uploading your manual…"
                        : android ? "Tap to browse files" : "Tap to browse files or drop here"}
                    </strong>
                    <span>
                      From a new camera to your coffee machine.
                      <br />
                      Make every manual a little more helpful.
                    </span>
                    <span className="file-types">
                      <b>PDF</b>
                      <b>DOCX</b>
                      <b>TXT</b>
                      <b>MD</b>
                    </span>
                  </button>
                  <button
                    className="primary browse-button"
                    disabled={uploading}
                    onClick={browse}
                  >
                    <UploadIcon />
                    {uploading ? android ? "Importing…" : "Uploading…" : "Browse Files"}
                    <ArrowRightIcon />
                  </button>
                  <p className="upload-limit">
                    PDFs up to 1 GiB · Other files up to 20 MiB
                  </p>
                  {recent && (
                    <>
                      <div className="section-heading">
                        <span>RECENTLY ADDED</span>
                        {recent.status === "ready" && (
                          <span className="green">
                            <CheckCircledIcon /> Ready to query
                          </span>
                        )}
                      </div>
                      {card(recent, true)}
                    </>
                  )}
                  <aside className="tip-card">
                    <ReaderIcon />
                    <div>
                      <strong>Every answer has a source.</strong>
                      <p>
                        Ask about setup, error codes, maintenance, and more.
                        Jump straight to the page behind an answer.
                      </p>
                    </div>
                  </aside>
                  {!manuals.length && (
                    <button
                      className="text-button"
                      disabled={uploading}
                      onClick={sample}
                    >
                      Try it with a sample manual <ArrowRightIcon />
                    </button>
                  )}
                  <p className="privacy-note">
                    <LockClosedIcon /> {android ? "Your manual index stays on this phone." : "Files stay on your server."} Relevant
                    excerpts are sent to Groq when you ask a question.
                  </p>
                </>
              )}
              {route === "manuals" && (
                <>
                  <div className="search-field">
                    <MagnifyingGlassIcon />
                    <KeyboardInput
                      aria-label="Search manuals"
                      placeholder="Search your manuals…"
                      value={search}
                      onBlur={() => keyboard.hide()}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <Carousel
                    ariaLabel="Manual categories"
                    className="category-carousel"
                    contentClassName="category-track"
                  >
                    {["All", ...categories].map((category) => (
                      <button
                        className={`chip ${filter === category ? "selected" : ""}`}
                        key={category}
                        onClick={() => setFilter(category)}
                      >
                        {category}
                        {category === "All" && ` (${manuals.length})`}
                      </button>
                    ))}
                  </Carousel>
                  <div className="library-list">
                    {manuals
                      .filter(
                        (m) =>
                          (filter === "All" || m.category === filter) &&
                          m.name.toLowerCase().includes(search.toLowerCase()),
                      )
                      .map((m) => card(m))}
                  </div>
                  {!manuals.length ? (
                    <div className="empty-state">
                      <div className="large-icon">
                        <ReaderIcon />
                      </div>
                      <h2>A home for your how-tos.</h2>
                      <p>
                        Keep your manuals together.
                        <br />
                        The answer is only a question away.
                      </p>
                    </div>
                  ) : (
                    !manuals.some(
                      (m) =>
                        (filter === "All" || m.category === filter) &&
                        m.name.toLowerCase().includes(search.toLowerCase()),
                    ) && (
                      <div className="empty-state">
                        <MagnifyingGlassIcon />
                        <h2>No manuals found</h2>
                        <p>Try another name or category.</p>
                      </div>
                    )
                  )}
                  {!status.demo && <button
                    className="primary add-manual"
                    onClick={() => navigate("upload")}
                  >
                    <PlusIcon />
                    Upload Another Manual
                  </button>}
                </>
              )}
              {route === "chat" &&
                (!active ? (
                  <div className="empty-state chat-empty">
                    <div className="large-icon">
                      <ChatBubbleIcon />
                    </div>
                    <h1>Meet your manual.</h1>
                    <p>
                      Choose a manual from your library
                      <br />
                      and ask it anything.
                    </p>
                    <button
                      className="primary"
                      onClick={() =>
                        navigate(manuals.length ? "manuals" : "upload")
                      }
                    >
                      {manuals.length ? "Choose a Manual" : "Upload a Manual"}
                      <ArrowRightIcon />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      className="active-manual"
                      disabled={sending}
                      onClick={() => setSwitcher(true)}
                    >
                      <span className="context-icon">
                        <FileTextIcon />
                      </span>
                      <span>
                        <span className="eyebrow">
                          <span className="status-dot ready" /> ACTIVE MANUAL
                        </span>
                        <strong>{active.name}</strong>
                      </span>
                      <span className="switch-label">
                        Switch
                        <ChevronDownIcon />
                      </span>
                    </button>
                    <p className="conversation-label">
                      YOUR MANUAL, IN CONVERSATION
                    </p>
                    {!status.groq_configured && (
                      <div className="setup-notice">
                        <ExclamationTriangleIcon />
                        <div>
                          <strong>One last step: connect Groq</strong>
                          <p>
                            {status.demo ? "The demo owner needs to configure the Groq platform secret." : "Save your API key in DocuSense settings to enable AI answers."}
                          </p>
                          <button className="secondary" onClick={() => setSettings(true)}>
                            Open settings
                          </button>
                        </div>
                      </div>
                    )}
                    {active.status !== "ready" ? (
                      <div className="empty-state">
                        <h2>
                          {active.status === "error"
                            ? "This manual needs attention"
                            : "Getting your manual ready…"}
                        </h2>
                        <p>
                          {active.error ||
                            "You can ask questions once indexing finishes."}
                        </p>
                      </div>
                    ) : (
                      <>
                        {loadingChat ? (
                          <p className="muted">Loading conversation…</p>
                        ) : (
                          !messages.length && (
                            <div className="chat-welcome">
                              <div className="large-icon">
                                <ChatBubbleIcon />
                              </div>
                              <h2>What would you like to know?</h2>
                              <p>
                                I’ll look in your manual and show you where the
                                answer comes from.
                              </p>
                            </div>
                          )
                        )}
                        {messages.map((message, index) => (
                          <article
                            className={`message ${message.role}`}
                            key={message.id ? `saved-${message.id}` : `new-${index}`}
                          >
                            {message.role === "assistant" && (
                              <div className="assistant-label">
                                <ReaderIcon /> DocuSense Assistant
                              </div>
                            )}
                            <div className="message-body" aria-busy={writing?.message === message}>
                              {writing?.message === message ? (
                                <><AnswerText text={writing.text} /><span className="writing-cursor" aria-hidden="true">●</span></>
                              ) : message.role === "assistant" ? <AnswerText text={message.content} /> : message.content}
                            </div>
                            {message.role === "assistant" && writing?.message !== message && (
                              <>
                                {message.sources.map((source) => (
                                  <button
                                    className="source-card"
                                    key={source.id}
                                    onClick={() =>
                                      viewPage(active, source.page)
                                    }
                                  >
                                    <ReaderIcon />
                                    <span>
                                      <strong>
                                        Found on{" "}
                                        {active.unit === "page"
                                          ? "Page"
                                          : "Section"}{" "}
                                        {source.page}
                                      </strong>
                                      <small>{source.text.slice(0, 80)}…</small>
                                    </span>
                                    <span className="view-page">
                                      View {active.unit}
                                      <ArrowRightIcon />
                                    </span>
                                  </button>
                                ))}
                                <button
                                  className="copy-button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(
                                        message.content,
                                      );
                                      setToast("Answer copied.");
                                    } catch {
                                      setError(
                                        "Clipboard is unavailable. Select and copy the answer instead.",
                                      );
                                    }
                                  }}
                                >
                                  <CopyIcon />
                                  Copy answer
                                </button>
                              </>
                            )}
                          </article>
                        ))}
                        {sending && (
                          <div className="answering" role="status">
                            <span className="status-dot ready" /> Looking
                            through your manual…
                          </div>
                        )}
                        {!messages.length && (
                          <div className="suggested">
                            <span className="eyebrow">
                              A FEW PLACES TO START
                            </span>
                            {(status.demo ? ["What does the blue status light mean?", "How do I export demonstration logs?", "What does error E07 mean?"] : suggested).map((prompt) => (
                              <button
                                key={prompt}
                                disabled={
                                  sending ||
                                  loadingChat ||
                                  !status.groq_configured
                                }
                                onClick={() => ask(undefined, prompt)}
                              >
                                {prompt}
                                <ArrowRightIcon />
                              </button>
                            ))}
                          </div>
                        )}
                        <div ref={endMessage} />
                      </>
                    )}
                  </>
                ))}
            </main>
          </MobileScroll>
          {route === "chat" && active && (
            <div className="composer-area" style={{ bottom: bottomInset + 76 }}>
              <form className="composer" onSubmit={ask}>
                <KeyboardTextarea
                  aria-label="Ask your manual"
                  placeholder="Ask anything about your manual…"
                  value={question}
                  rows={1}
                  maxLength={2000}
                  onBlur={() => keyboard.hide()}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      ask();
                    }
                  }}
                />
                <button
                  className="send-button"
                  aria-label="Send question"
                  // Keep the keyboard from moving the button before the click submits.
                  onPointerDown={(event) => event.preventDefault()}
                  disabled={
                    !question.trim() ||
                    sending ||
                    loadingChat ||
                    active.status !== "ready" ||
                    !status.groq_configured
                  }
                >
                  <ArrowUpIcon />
                </button>
              </form>
              <p>
                <CheckCircledIcon /> Educational prototype. Check the source. Not for clinical decisions.
              </p>
            </div>
          )}
          <nav
            className="bottom-nav"
            style={{ bottom: bottomInset }}
            aria-label="Main navigation"
          >
            {(["upload", "manuals", "chat"] as Route[]).map((item) => (
              <button
                key={item}
                aria-current={route === item ? "page" : undefined}
                className={route === item ? "current" : ""}
                disabled={sending}
                onClick={() => navigate(item)}
              >
                {item === "upload" ? (
                  <UploadIcon />
                ) : item === "manuals" ? (
                  <ReaderIcon />
                ) : (
                  <ChatBubbleIcon />
                )}
                <span>
                  {item === "upload" && status.demo ? "Demo" : item === "manuals"
                    ? "Manuals"
                    : item === "chat"
                      ? "Ask Q&A"
                      : "Upload"}
                </span>
              </button>
            ))}
          </nav>
        </>
      )}
      <input
        ref={fileInput}
        type="file"
        hidden
        aria-label="Upload manual file"
        accept=".pdf,.docx,.txt,.md"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <BottomSheet
        open={settings}
        onOpenChange={setSettings}
        title="Your DocuSense"
        description="A private place for your manuals."
      >
        <div className="sheet-content">
          <div className="settings-row">
            <LockClosedIcon />
            <div>
              <strong>{status?.demo ? "Public sample library" : "Private library"}</strong>
              <p>
                {status?.demo ? "Read-only fictional training document" : android ? "Stored on this phone" : status?.password_required
                  ? "Password protected · one owner"
                  : "Local access only · no password set"}
              </p>
            </div>
          </div>
          <div className="settings-row">
            <ChatBubbleIcon />
            <div>
              <strong>Groq AI</strong>
              <p>
                {status?.groq_configured
                  ? `Key configured · ${status.model}`
                  : "API key not configured"}
              </p>
            </div>
          </div>
          <p className="muted">
            {android
              ? "Your manual index stays on this phone. Your question and relevant excerpts are sent to Groq for an answer."
              : "Files and search vectors stay on your server. Your question, relevant excerpts, and recent conversation are sent to Groq for an answer."}
          </p>
          {status?.authenticated && !status.demo && settings && (
            <form onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const key = new FormData(form).get("groq-key");
              setSavingGroq(true);
              setGroqError("");
              try {
                await api("/settings/groq", {
                  method: "PUT",
                  body: JSON.stringify({ key }),
                });
                form.reset();
                keyboard.hide();
                setStatus((current) => current && { ...current, groq_configured: true });
                setToast("Groq API key saved.");
              } catch (reason) {
                setGroqError(reason instanceof Error ? reason.message : "Could not save the API key.");
              } finally {
                setSavingGroq(false);
              }
            }}>
              <label htmlFor="groq-key">Groq API key</label>
              <KeyboardInput id="groq-key" name="groq-key" type="password"
                placeholder="gsk_…" autoComplete="off" maxLength={512} required />
              {groqError && <p role="alert">{groqError}</p>}
              <button className="primary" type="submit" disabled={savingGroq}>
                {savingGroq ? "Saving…" : "Save API key"}
              </button>
            </form>
          )}
          {status?.password_required && status.authenticated && (
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await api("/logout", { method: "POST" });
                  setSettings(false);
                  setStatus(await api<Status>("/status"));
                  setManuals([]);
                  setMessages([]);
                } catch (reason) {
                  fail(reason);
                }
              }}
            >
              Lock library
            </button>
          )}
        </div>
      </BottomSheet>
      <BottomSheet
        open={switcher}
        onOpenChange={setSwitcher}
        title="Choose a manual"
        description="Answers stay scoped to the manual you select."
      >
        <div className="sheet-content">
          {manuals
            .filter((m) => m.status === "ready")
            .map((m) => (
              <button
                className="switch-item"
                key={m.id}
                onClick={() => selectManual(m)}
              >
                <FileTextIcon />
                <span>{m.name}</span>
                {m.id === activeId ? <CheckCircledIcon /> : <ArrowRightIcon />}
              </button>
            ))}
          <button
            className="secondary"
            onClick={() => {
              setSwitcher(false);
              navigate("upload");
            }}
          >
            <PlusIcon />
            Add a manual
          </button>
        </div>
      </BottomSheet>
      <BottomSheet
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open && !saving) setEditing(null);
        }}
        title={deleting ? "Delete this manual?" : "Manage manual"}
        description={
          deleting
            ? "This permanently removes the file, its vectors, and its conversation."
            : "Make your library feel like yours."
        }
      >
        <div className="sheet-content">
          {deleting ? (
            <>
              <p>{editing?.name}</p>
              <button
                className="danger"
                disabled={saving}
                onClick={deleteManual}
              >
                {saving ? "Deleting…" : "Permanently delete"}
              </button>
              <button
                className="secondary"
                disabled={saving}
                onClick={() => setDeleting(false)}
              >
                Keep manual
              </button>
            </>
          ) : (
            <form onSubmit={saveManual}>
              <label htmlFor="manual-name">Manual name</label>
              <KeyboardInput
                id="manual-name"
                maxLength={180}
                value={editName}
                onBlur={() => keyboard.hide()}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
              <label htmlFor="manual-category">Category</label>
              <select
                id="manual-category"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <button className="primary" disabled={saving || !editName.trim()}>
                {saving ? "Saving…" : "Save changes"}
              </button>
              <button
                className="text-button warning"
                type="button"
                disabled={
                  saving ||
                  ["queued", "processing"].includes(editing?.status || "")
                }
                onClick={() => setDeleting(true)}
              >
                <TrashIcon />
                Delete manual
              </button>
            </form>
          )}
        </div>
      </BottomSheet>
      <BottomSheet
        open={Boolean(page)}
        onOpenChange={(open) => {
          if (!open) setPage(null);
        }}
        title={`${page?.unit === "page" ? "Page" : "Section"} ${page?.number || ""}`}
        description={pageManual?.name}
        snap={0.84}
      >
        <div className="sheet-content source-view">
          {page && pageManual && (
            <>
              <div className="page-controls">
                <button
                  disabled={page.number <= 1}
                  onClick={() => viewPage(pageManual, page.number - 1)}
                >
                  Previous
                </button>
                <span>
                  {page.number} of {page.total}
                </span>
                <button
                  disabled={page.number >= page.total}
                  onClick={() => viewPage(pageManual, page.number + 1)}
                >
                  Next
                </button>
              </div>
              <p className="source-text">
                {page.text ||
                  "No readable text on this page."}
              </p>
              {!android && <a
                className="secondary"
                href={`/api/manuals/${pageManual.id}/file#page=${page.number}`}
                target="_blank"
                rel="noreferrer"
              >
                <DownloadIcon />
                {page.unit === "page"
                  ? "Open original PDF at this page"
                  : "Download original document"}
              </a>}
              {page.unit !== "page" && (
                <p className="small muted">
                  Sections are text segments, not printed page numbers.
                </p>
              )}
            </>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
