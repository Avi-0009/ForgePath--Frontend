import { useEffect, useRef } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import {
  guidePages,
  guideTopics,
  selectGuideTopic,
  type GuidePage,
  type GuideTopic,
  type GuideTopicId,
} from "./workflowGuideContent";

const topicPath = (id: GuideTopicId) => `/guide?topic=${encodeURIComponent(id)}`;
const panel = "min-w-0 rounded-panel border border-app-line bg-app-panel shadow-panel";

const AppLink = ({ page }: { page: GuidePage }) => (
  <Link
    to={guidePages[page].path}
    className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-app-accent underline-offset-4 hover:underline"
  >
    Open {guidePages[page].label}
    <ArrowRight size={13} aria-hidden="true" />
  </Link>
);

const TopicLinks = ({ current }: { current: GuideTopicId }) => (
  <nav aria-label="Workflow objectives">
    <ul className="space-y-0.5">
      {guideTopics.map(({ id, label }) => (
        <li key={id}>
          <Link
            to={topicPath(id)}
            aria-current={current === id ? "page" : undefined}
            className={`flex min-h-10 items-center rounded-md border-l-2 px-2.5 py-2 text-sm leading-5 ${
              current === id
                ? "border-app-accent bg-app-accent-soft-hover font-semibold text-app-accent"
                : "border-transparent text-app-muted hover:bg-app-panel2 hover:text-app-text"
            }`}
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);

const WorkflowDiagram = ({ diagram }: { diagram: NonNullable<GuideTopic["diagram"]> }) => {
  const sequence = (
    <ol role="list" className="flex list-none flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-2">
      {diagram.nodes.map(({ label, topic }, index) => (
        <li key={label} className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
          {topic ? (
            <Link to={topicPath(topic)} className="inline-flex min-h-9 items-center rounded-md border border-app-line bg-app-panel2 px-2.5 py-1.5 text-xs font-medium text-app-accent underline-offset-4 hover:border-app-line-hover hover:underline">
              {label}
            </Link>
          ) : (
            <span className="inline-flex min-h-9 items-center rounded-md border border-app-line bg-app-panel2 px-2.5 py-1.5 text-xs font-medium text-app-text">
              {label}
            </span>
          )}
          {index < diagram.nodes.length - 1 && (
            <>
              <ArrowDown size={12} className="ml-3 text-app-muted sm:hidden" aria-hidden="true" />
              <ArrowRight size={13} className="hidden shrink-0 text-app-muted sm:block" aria-hidden="true" />
            </>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <figure className="hidden border-b border-app-line bg-app-bg/50 px-6 py-4 sm:block">
        <figcaption className="mb-2.5 text-xs font-semibold text-app-muted">{diagram.title}</figcaption>
        {sequence}
      </figure>
      <details className="group border-b border-app-line bg-app-bg/50 sm:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-app-muted [&::-webkit-details-marker]:hidden">
          {diagram.title}
          <ChevronDown size={15} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="px-4 pb-4">{sequence}</div>
      </details>
    </>
  );
};

const Availability = () => (
  <details className={`${panel} group lg:shadow-none`}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      Hosted and local availability
      <ChevronDown size={15} className="shrink-0 text-app-muted group-open:rotate-180" aria-hidden="true" />
    </summary>
    <dl className="space-y-3 border-t border-app-line px-3 py-3 text-xs leading-5 text-app-muted">
      <div><dt className="font-semibold text-app-text">Hosted projects</dt><dd>Snapshots, keyword search, personal AI, reviews, decisions and saved evidence.</dd></div>
      <div><dt className="font-semibold text-app-text">Hosted Test Lab</dt><dd>History is readable. Hosted infrastructure is pytest-only. Submissions are paused for public access and direct execution is disabled.</dd></div>
      <div><dt className="font-semibold text-app-text">Configured deployments</dt><dd>Semantic search requires an available index. Local runners and server-managed workspaces require separate configuration.</dd></div>
    </dl>
  </details>
);

const TopicFooterLink = ({ target, direction }: { target: GuideTopic; direction: "previous" | "next" }) => (
  <Link
    to={topicPath(target.id)}
    rel={direction === "previous" ? "prev" : "next"}
    className={`flex min-h-14 flex-1 items-center gap-2 rounded-panel border border-app-line bg-app-panel px-3 py-2 hover:border-app-line-hover hover:bg-app-panel2 ${direction === "next" ? "justify-end text-right" : ""}`}
  >
    {direction === "previous" && <ArrowLeft size={16} className="shrink-0 text-app-accent" aria-hidden="true" />}
    <span>
      <span className="block text-xs text-app-muted">{direction === "previous" ? "Previous guide" : "Next guide"}</span>
      <span className="block text-sm font-semibold text-app-text">{target.label}</span>
    </span>
    {direction === "next" && <ArrowRight size={16} className="shrink-0 text-app-accent" aria-hidden="true" />}
  </Link>
);

const WorkflowGuidePage = () => {
  const [params] = useSearchParams();
  const topic = selectGuideTopic(params.get("topic"));
  const topicIndex = guideTopics.indexOf(topic);
  const previous = guideTopics[topicIndex - 1];
  const next = guideTopics[topicIndex + 1];
  const previousTopic = useRef(topic.id);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (previousTopic.current === topic.id) return;
    previousTopic.current = topic.id;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, [topic.id]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:space-y-6 lg:px-8 lg:py-7">
      <header className="border-b border-app-line pb-4 lg:pb-5">
        <h1 className="font-manrope text-[28px] font-extrabold tracking-tight sm:text-[32px]">Workflow guide</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-app-muted">Choose an objective to see what you need, what to do, and where to go next.</p>
      </header>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-6">
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-4">
          <div className={`${panel} hidden p-2 lg:block`}>
            <p className="px-2.5 py-2 text-xs font-semibold text-app-muted">Objectives</p>
            <TopicLinks current={topic.id} />
          </div>
          <details key={topic.id} className={`${panel} group lg:hidden`}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              Browse objectives
              <ChevronDown size={16} className="shrink-0 text-app-muted group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="border-t border-app-line p-2"><TopicLinks current={topic.id} /></div>
          </details>
          <Availability />
        </aside>

        <div className="min-w-0 space-y-3 sm:space-y-4">
          <article aria-labelledby="guide-topic-title" className={panel}>
            <header className="border-b border-app-line px-4 py-5 sm:px-6">
              <h2 id="guide-topic-title" ref={heading} tabIndex={-1} className="rounded-sm font-manrope text-[22px] font-bold leading-tight tracking-tight sm:text-[25px]">{topic.title}</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-app-muted">{topic.intro}</p>
            </header>

            {topic.diagram && <WorkflowDiagram diagram={topic.diagram} />}

            <div className="space-y-5 px-4 py-5 sm:px-6">
              <section aria-label="Prerequisites" className="rounded-callout border border-app-line bg-app-bg px-3.5 py-3">
                <h3 className="text-sm font-semibold">Before you begin</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-5 text-app-muted">
                  {topic.prerequisites.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </section>

              <section aria-labelledby="workflow-steps">
                <h3 id="workflow-steps" className="text-sm font-bold">Steps</h3>
                <ol role="list" className="mt-2 list-none divide-y divide-app-line">
                  {topic.steps.map(({ title, detail, page }, index) => (
                    <li key={title} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2.5 py-3 sm:gap-3">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-app-line bg-app-panel2 font-mono text-xs text-app-accent" aria-hidden="true">{index + 1}</span>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold leading-7">{title}</h4>
                        <p className="mt-0.5 text-sm leading-6 text-app-muted">{detail}</p>
                        {page && <AppLink page={page} />}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section aria-label="Expected outcome" className="rounded-callout border border-callout-line bg-callout-bg px-3.5 py-3">
                <h3 className="text-sm font-semibold text-callout-strong">Expected outcome</h3>
                <p className="mt-1 text-sm leading-6 text-callout-text">{topic.outcome}</p>
              </section>

              {topic.notes && (
                <section aria-label="Related actions and troubleshooting" className="space-y-2">
                  {topic.notes.map(({ title, detail, page }) => (
                    <details key={`${topic.id}-${title}`} className="group rounded-md border border-app-line">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold hover:bg-app-panel2 [&::-webkit-details-marker]:hidden">
                        {title}
                        <ChevronDown size={15} className="shrink-0 text-app-muted group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="border-t border-app-line px-3 py-3 text-sm leading-6 text-app-muted">
                        <p>{detail}</p>
                        {page && <AppLink page={page} />}
                      </div>
                    </details>
                  ))}
                </section>
              )}
            </div>

            <section aria-labelledby="guide-options" className="border-t border-app-line px-4 py-4 sm:px-6">
              <h3 id="guide-options" className="text-sm font-bold">What you can do next</h3>
              <ul className="mt-2 grid gap-2 xl:grid-cols-2">
                {topic.next.map(({ label, detail, topic: target }) => (
                  <li key={target}>
                    <Link to={topicPath(target)} className="flex h-full items-start justify-between gap-2 rounded-md border border-app-line px-3 py-2.5 hover:border-app-line-hover hover:bg-app-panel2">
                      <span><span className="block text-sm font-semibold text-app-accent">{label}</span><span className="mt-1 block text-xs leading-5 text-app-muted">{detail}</span></span>
                      <ArrowRight size={15} className="mt-0.5 shrink-0 text-app-accent" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </article>

          <nav aria-label="Previous and next guides" className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            {previous && <TopicFooterLink target={previous} direction="previous" />}
            {next && <TopicFooterLink target={next} direction="next" />}
          </nav>
        </div>
      </div>
    </div>
  );
};

export default WorkflowGuidePage;
