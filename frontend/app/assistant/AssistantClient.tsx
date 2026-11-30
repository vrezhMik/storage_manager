"use client";

import { useEffect, useRef, useState } from "react";
import AuthGuard from "../components/AuthGuard";
import FlexikAvatar, { FlexikSays } from "../components/FlexikAvatar";
import { API_BASE, authFetch, getUserSections } from "../lib/auth";
import DataAnswerCard from "./DataAnswerCard";
import { answerDataQuestion, DataAnswer } from "./dataAnswers";
import { DataIntent, looksLikeHowTo, parseDataQuestion, QUESTION_TEMPLATES, QuestionTemplate, TemplateGroup } from "./dataQuestions";

export type AssistantResult = {
  score: number;
  relevant?: boolean;
  heading: string | null;
  content: string;
  // Armenian translation of content / section when the source was translated.
  content_hy?: string | null;
  // Whole section around the matching chunk (newer API); falls back to content.
  section?: string;
  section_hy?: string | null;
  source: { id: number; title: string; type: "url" | "file"; url: string | null };
};

// Pictures live in the text as their own line: [[img:relative/path.png]].
const IMAGE_MARKER = /\[\[img:([^\]\n]+)\]\]/g;

const stripImages = (text: string) => text.replace(IMAGE_MARKER, "").replace(/\n{2,}/g, "\n").trim();

const countImages = (text: string) => (text.match(IMAGE_MARKER) ?? []).length;

const imageUrl = (sourceId: number, path: string) =>
  /^https?:\/\//i.test(path)
    ? path
    : `${API_BASE}/assistant/image/${sourceId}?path=${encodeURIComponent(path)}`;

// Text with its pictures in place; a picture that cannot be loaded is hidden.
function RichText({ text, sourceId }: { text: string; sourceId: number }) {
  const parts = text.split(/(\[\[img:[^\]\n]+\]\])/);
  return (
    <div className="space-y-2 text-sm text-foreground break-words">
      {parts.map((part, idx) => {
        const image = part.match(/^\[\[img:([^\]\n]+)\]\]$/);
        if (image) {
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={idx}
              src={imageUrl(sourceId, image[1])}
              alt=""
              loading="lazy"
              className="max-w-full rounded-md border border-border"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          );
        }
        const trimmed = part.replace(/^\n+|\n+$/g, "");
        return trimmed ? (
          <p key={idx} className="whitespace-pre-line">
            {trimmed}
          </p>
        ) : null;
      })}
    </div>
  );
}

export type AssistantResponse = { question: string; min_score?: number; results: AssistantResult[] };

const EXAMPLES = [
  "Ինչպե՞ս ձևակերպել ապրանքի վերադարձը",
  "Որտե՞ղ տեսնել մնացորդները ըստ պահեստների",
];

// Questions about the numbers; shown only to users who can open reports.
const DATA_EXAMPLES = [
  "Ո՞վ է այս ամիս ամենաշատը վաճառել",
  "Ո՞ր հաճախորդներն են 30 օր չեն գնել",
  "Ժամկետանց պարտքերը ըստ հաճախորդների",
];

const cardClass = "rounded-2xl border bg-card text-card-foreground shadow-sm p-4 sm:p-5";
const COLLAPSED_CHARS = 420;
// Pictures shown before "Read all" is pressed.
const SNIPPET_IMAGES = 2;

function ResultCard({ result, rank }: { result: AssistantResult; rank: number }) {
  const [open, setOpen] = useState(false);
  const hasArmenian = Boolean(result.content_hy || result.section_hy);
  const [armenian, setArmenian] = useState(true);
  const showArmenian = hasArmenian && armenian;

  const content = (showArmenian ? result.content_hy : null) ?? result.content;
  const section = (showArmenian ? result.section_hy : null) ?? result.section ?? "";
  const full = section.length > content.length ? section : content;
  // Collapsed: the matching part without pictures, cut at a word boundary.
  // Open: the whole section with its pictures.
  const plain = stripImages(content);
  const snippet =
    plain.length > COLLAPSED_CHARS ? `${plain.slice(0, COLLAPSED_CHARS).replace(/\s+\S*$/, "")}…` : plain;
  const images = countImages(full);
  const snippetImages = (content.match(IMAGE_MARKER) ?? []).slice(0, SNIPPET_IMAGES);
  const long = stripImages(full).length > snippet.length || images > 0;
  const relevance = Math.max(0, Math.min(100, Math.round(result.score * 100)));

  return (
    <article className={`${cardClass} space-y-2`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">
            {rank}. {result.source.title}
          </div>
          {result.heading && <h3 className="font-semibold text-foreground break-words">{result.heading}</h3>}
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
            relevance >= 60 ? "bg-green-100 text-green-800" : relevance >= 45 ? "bg-amber-100 text-amber-800" : "bg-muted text-muted-foreground"
          }`}
          title="Որքանով է հատվածը համապատասխանում հարցին"
        >
          {relevance}%
        </span>
      </div>
      {open ? (
        <RichText text={full} sourceId={result.source.id} />
      ) : (
        <>
          <p className="whitespace-pre-line text-sm text-foreground break-words">{snippet}</p>
          {/* Pictures of the matching part are shown right away. */}
          {snippetImages.length > 0 && (
            <RichText text={snippetImages.join("\n")} sourceId={result.source.id} />
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {long && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="font-medium text-primary hover:underline">
            {open ? "Ավելի քիչ" : `Կարդալ ամբողջը${images > 0 ? ` · 📷 ${images}` : ""}`}
          </button>
        )}
        {hasArmenian && (
          <button
            type="button"
            onClick={() => setArmenian((v) => !v)}
            className="font-medium text-muted-foreground hover:text-foreground hover:underline"
            title="Ավտոմատ թարգմանություն. կասկածի դեպքում նայեք բնօրինակը"
          >
            {showArmenian ? "Բնօրինակ (ru)" : "Հայերեն"}
          </button>
        )}
        {result.source.url && (
          <a
            href={result.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary hover:underline break-all"
          >
            🔗 Բացել աղբյուրը
          </a>
        )}
      </div>
    </article>
  );
}

// Weak matches (below the server's min_score) are hidden unless asked for.
function Results({ response }: { response: AssistantResponse }) {
  const [showWeak, setShowWeak] = useState(false);
  useEffect(() => setShowWeak(false), [response]);

  const relevant = response.results.filter((r) => r.relevant !== false);
  const weak = response.results.filter((r) => r.relevant === false);
  const shown = showWeak ? response.results : relevant;

  return (
    <div className="space-y-3">
      {relevant.length === 0 ? (
        <FlexikSays>
          <p>Ցավոք, այս հարցի պատասխանը բազայում չգտա 😕</p>
          <p className="mt-1 text-muted-foreground">Փորձեք ձևակերպել այլ կերպ, կամ ադմինկայում ավելացրեք համապատասխան ուղեցույց։</p>
          {weak.length > 0 && !showWeak && (
            <button type="button" onClick={() => setShowWeak(true)} className="mt-1 text-xs font-semibold text-primary hover:underline">
              Ցույց տալ մոտավոր արդյունքները ({weak.length})
            </button>
          )}
        </FlexikSays>
      ) : (
        <FlexikSays mood="happy">
          Ահա ամենահամապատասխան հատվածները «{response.question}» հարցի համար 👇
        </FlexikSays>
      )}
      {shown.map((result, idx) => (
        <ResultCard key={`${result.source.id}-${idx}`} result={result} rank={idx + 1} />
      ))}
      {relevant.length > 0 && weak.length > 0 && !showWeak && (
        <button
          type="button"
          onClick={() => setShowWeak(true)}
          className="text-xs font-medium text-primary hover:underline"
        >
          Ցույց տալ նաև թույլ համապատասխանությունները ({weak.length})
        </button>
      )}
    </div>
  );
}

type ViewProps = {
  onAsk: (question: string, knowledgeBaseOnly?: boolean) => void;
  response: AssistantResponse | null;
  dataAnswer?: DataAnswer | null;
  dataOffer?: { label: string; onShow: () => void } | null;
  loading: boolean;
  error: string | null;
  history: string[];
  examples?: string[];
  // Ready data questions ("Choose a question"); hidden without report access.
  templates?: TemplateGroup[];
  onTemplate?: (template: QuestionTemplate) => void;
  // A question brought from the home page.
  initialQuestion?: string;
};

// Presentation only, so it can be rendered without the API.
export function AssistantView({
  onAsk,
  response,
  dataAnswer,
  dataOffer,
  loading,
  error,
  history,
  examples = EXAMPLES,
  templates,
  onTemplate,
  initialQuestion = "",
}: ViewProps) {
  const [question, setQuestion] = useState(initialQuestion);
  const [showTemplates, setShowTemplates] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const submit = (text: string) => {
    const q = text.trim();
    if (q.length < 3 || loading) return;
    setQuestion(q);
    onAsk(q);
  };

  return (
    <div className="App">
      <main className="container mx-auto max-w-3xl px-4 py-5 pb-20">
        <div className="space-y-3.5">
          <div className="relative space-y-3 overflow-hidden rounded-3xl bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] p-4 text-white shadow-sm sm:p-5">
            <div className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-[#CFB40B]/20 blur-2xl" />
            <div className="relative flex items-center gap-2.5">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/90 shadow-sm">
                <FlexikAvatar size={54} mood={loading ? "thinking" : response || dataAnswer ? "happy" : "idle"} />
              </span>
              <div>
                <h2 className="text-xl font-bold leading-tight">Flexik օգնական</h2>
                <p className="text-xs opacity-80">Բարև 👋 Հարցրեք հայերեն՝ թվերի կամ 1C-ում աշխատելու մասին</p>
              </div>
            </div>
            <form
              className="relative space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit(question);
              }}
            >
              <textarea
                ref={inputRef}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit(question);
                  }
                }}
                rows={3}
                maxLength={1000}
                placeholder="Օրինակ՝ ինչպե՞ս նայել վաճառքի հաշվետվությունը ըստ գործընկերների"
                className="w-full resize-y rounded-2xl border-0 bg-white px-4 py-3 text-[15px] font-medium text-slate-900 caret-[#00613C] shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#CFB40B]"
              />
              <div className="flex items-center justify-between gap-3">
                {templates && templates.length > 0 && onTemplate ? (
                  <button
                    type="button"
                    onClick={() => setShowTemplates((v) => !v)}
                    aria-expanded={showTemplates}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/25"
                  >
                    📋 Ընտրեք հարցը
                  </button>
                ) : (
                  <span className="text-xs opacity-75">Enter՝ ուղարկել, Shift+Enter՝ նոր տող</span>
                )}
                <button
                  type="submit"
                  disabled={loading || question.trim().length < 3}
                  className="inline-flex items-center justify-center rounded-xl bg-[#CFB40B] px-5 py-2 text-sm font-bold text-[#023a23] shadow disabled:opacity-60"
                >
                  {loading ? "Որոնում..." : "Հարցնել"}
                </button>
              </div>
            </form>
            {showTemplates && templates && onTemplate && (
              <div className="relative grid gap-3 rounded-2xl bg-white p-3 text-slate-900 sm:grid-cols-2">
                {templates.map((group) => (
                  <div key={group.title} className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</div>
                    <div className="flex flex-col items-start gap-1">
                      {group.questions.map((t) => (
                        <button
                          key={t.question}
                          type="button"
                          disabled={loading}
                          onClick={() => {
                            setQuestion(t.question);
                            setShowTemplates(false);
                            onTemplate(t);
                          }}
                          className="text-left text-sm text-primary hover:underline disabled:opacity-50"
                        >
                          {t.question}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!response && !dataAnswer && !loading && !showTemplates && (
              <div className="relative flex flex-wrap gap-1.5">
                {(history.length > 0 ? history : examples).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submit(q)}
                    className="rounded-full bg-white/15 px-3 py-1.5 text-left text-xs font-medium hover:bg-white/25"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error ? (
            <FlexikSays>
              <span className="text-red-600">{error}</span>
            </FlexikSays>
          ) : loading ? (
            <FlexikSays mood="thinking">
              <span className="text-muted-foreground">Մտածում եմ, մի պահ…</span>
            </FlexikSays>
          ) : dataAnswer ? (
            <div className="space-y-3">
              <FlexikSays mood="happy">Ահա թե ինչ ցույց են տալիս 1C-ի թվերը 👇</FlexikSays>
              <DataAnswerCard answer={dataAnswer} onSearchKb={() => onAsk(question, true)} />
            </div>
          ) : response ? (
            <div className="space-y-3">
              {dataOffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-card px-4 py-3 text-sm">
                  <span className="text-muted-foreground">Գուցե ուզում էիք տեսնել 1C տվյալները՝ «{dataOffer.label}»</span>
                  <button type="button" onClick={dataOffer.onShow} className="text-xs font-medium text-primary hover:underline">
                    Ցույց տալ
                  </button>
                </div>
              )}
              <Results response={response} />
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

const TOPIC_LABELS: Record<string, string> = {
  sales_total: "Վաճառք",
  sales_by_manager: "Վաճառք ըստ մենեջերների",
  sales_by_partner: "Վաճառք ըստ հաճախորդների",
  sales_by_warehouse: "Վաճառք ըստ պահեստների",
  top_items: "Թոփ ապրանքներ",
  debts: "Պարտքեր",
  overdue: "Ժամկետանց պարտքեր",
  inactive_customers: "Չգնող հաճախորդներ",
  customer: "Հաճախորդի տվյալներ",
};

// The server's chat model, when one is set up, for data questions the
// built-in rules did not recognise. null = not about the numbers (or no model).
const askModel = async (question: string, signal: AbortSignal): Promise<DataIntent | null> => {
  try {
    const res = await authFetch<{ engine?: string; intent?: DataIntent | null }>(`${API_BASE}/assistant/intent`, {
      method: "POST",
      body: JSON.stringify({ question }),
      signal,
    });
    return res?.intent && res.intent.topic !== "none" ? res.intent : null;
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    // An older backend without /assistant/intent: just search the knowledge base.
    return null;
  }
};

const searchKb = (question: string, signal: AbortSignal) =>
  authFetch<AssistantResponse>(`${API_BASE}/assistant/search`, {
    method: "POST",
    body: JSON.stringify({ question }),
    signal,
  }).then((data) => data ?? { question, results: [] });

export default function AssistantClient() {
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const [dataAnswer, setDataAnswer] = useState<DataAnswer | null>(null);
  // A report the chat model suggested while the knowledge base had an answer.
  const [dataOffer, setDataOffer] = useState<{ intent: DataIntent; question: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const requestRef = useRef<AbortController | null>(null);
  const [canSeeData] = useState(() => getUserSections().reports);

  useEffect(() => () => requestRef.current?.abort(), []);

  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      await work(controller.signal);
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === "AbortError") return;
      console.error("Assistant failed", err);
      setError(
        String(err?.message ?? "").includes("503")
          ? "Օգնականը հիմա հասանելի չէ։ Փորձեք մի փոքր ուշ։"
          : "Չհաջողվեց ստանալ պատասխանը",
      );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const show = (next: { response?: AssistantResponse; data?: DataAnswer; offer?: { intent: DataIntent; question: string } }) => {
    setResponse(next.response ?? null);
    setDataAnswer(next.data ?? null);
    setDataOffer(next.offer ?? null);
  };

  // Built-in rules first (fast, sure). Otherwise the knowledge base and the
  // chat model are asked together; the knowledge base wins when it has a real
  // answer, because a small model sometimes takes e.g. "ՀԴՄ սխալ 183" for a
  // report question.
  const ask = (question: string, knowledgeBaseOnly = false) => {
    setHistory((prev) => [question, ...prev.filter((q) => q !== question)].slice(0, 5));
    return run(async (signal) => {
      const useData = canSeeData && !knowledgeBaseOnly;
      const rules = useData ? parseDataQuestion(question) : null;
      if (rules) {
        const data = await answerDataQuestion(rules, question);
        if (signal.aborted) return;
        if (data) return show({ data });
      }

      const modelIntent = useData && !looksLikeHowTo(question) ? askModel(question, signal) : Promise.resolve(null);
      const [kb, intent] = await Promise.all([searchKb(question, signal).catch((err) => err as Error), modelIntent]);
      if (signal.aborted) return;
      const kbOk = !(kb instanceof Error);
      const kbHasAnswer = kbOk && kb.results.some((r) => r.relevant !== false);

      if (intent && !kbHasAnswer) {
        const data = await answerDataQuestion(intent, question);
        if (signal.aborted) return;
        if (data) return show({ data });
      }
      if (!kbOk) throw kb;
      show({ response: kb, offer: intent ? { intent, question } : undefined });
    });
  };

  // A ready question: straight to its report, no rules or model involved.
  const askTemplate = (template: QuestionTemplate) => {
    setHistory((prev) => [template.question, ...prev.filter((q) => q !== template.question)].slice(0, 5));
    return run(async (signal) => {
      const data = await answerDataQuestion(template.intent(), template.question);
      if (!signal.aborted && data) show({ data });
    });
  };

  // A question from the home page (/assistant?q=...) is answered right away, once.
  const [initialQuestion] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? "").trim()));
  const askedRef = useRef(false);
  useEffect(() => {
    if (askedRef.current || initialQuestion.length < 3) return;
    askedRef.current = true;
    ask(initialQuestion);
    // Drop ?q= so a reload does not ask again.
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showOffer = () => {
    if (!dataOffer) return;
    const { intent, question } = dataOffer;
    return run(async (signal) => {
      const data = await answerDataQuestion(intent, question);
      if (!signal.aborted && data) show({ data });
    });
  };

  return (
    <AuthGuard section="assistant">
      <AssistantView
        onAsk={ask}
        response={response}
        dataAnswer={dataAnswer}
        dataOffer={dataOffer ? { label: TOPIC_LABELS[dataOffer.intent.topic] ?? "1C տվյալներ", onShow: showOffer } : null}
        loading={loading}
        error={error}
        history={history}
        examples={canSeeData ? [...DATA_EXAMPLES, ...EXAMPLES] : EXAMPLES}
        templates={canSeeData ? QUESTION_TEMPLATES : undefined}
        onTemplate={askTemplate}
        initialQuestion={initialQuestion}
      />
    </AuthGuard>
  );
}
