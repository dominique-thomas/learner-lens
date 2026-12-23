/*
  Project: Learner Lens
  Description: Builds the screens, popups, and print report
  Author: Dominique Thomas (github.com/dominique-thomas)
  Usage: Publicly accessible for demonstration and educational reference. Viewing is permitted; reuse, modification, or redistribution requires prior written permission.
*/

//----------------------------------
//  Helpers
//----------------------------------

// Make text safe to place inside HTML, since course content can contain any characters
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

//----------------------------------
//  Navigation
//----------------------------------

// Build the top bar, showing New review and Print report only once a course is open
export function renderNav(hasCourse) {
  const courseButtons = hasCourse ? `
      <button class="btn" data-action="new-review" title="Start a review of a different course">New review</button>
      <button class="btn" data-action="print" title="Print the full report with all notes">Print report</button>
      <span class="site-nav__divider" aria-hidden="true"></span>` : "";

  return `
    <header class="site-header">
      <div class="site-header__inner">
        <button class="wordmark" data-action="home">
          <svg class="wordmark__mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
            <ellipse class="wordmark__lens" cx="30" cy="24" rx="20" ry="15" transform="rotate(-25 30 24)"/>
            <ellipse class="wordmark__lens wordmark__lens--front" cx="34" cy="40" rx="20" ry="15" transform="rotate(-25 34 40)"/>
          </svg>
          Learner Lens
        </button>
        <nav class="site-nav" aria-label="Main">
          ${courseButtons}
          <button class="link-btn" data-action="about" title="About Learner Lens">About</button>
          <button class="link-btn" data-action="resources" title="Helpful reading on learning design and accessibility">Resources</button>
        </nav>
      </div>
    </header>`;
}

//----------------------------------
//  Start Screen
//----------------------------------

// Build the start screen with the drop zone and an error message if the last file couldn't be read
export function renderStart(error) {
  const errorBlock = error ? `<p class="start__error" role="alert">${escapeHtml(error)}</p>` : "";

  return `
    <main class="start">
      <h1 class="start__title">Review your online course</h1>
      <p class="start__intro">Check an HTML or SCORM course for possible learning challenges, accessibility issues, and ways to improve the overall learning experience.</p>

      <div class="drop-zone" id="drop-zone">
        <svg class="drop-zone__icon" width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path d="M12 6h11l7 7v19a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
          <path d="M23 6v7h7" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
          <path d="M20 28v-9M16 22.5l4-4 4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <p class="drop-zone__title">Select a course to review</p>
        <p class="drop-zone__hint">Supports HTML files and SCORM .zip packages</p>
        <button class="btn btn--primary" data-action="choose-file" title="Choose a course file from your device">Choose a file</button>
        <input type="file" id="file-input" accept=".zip,.html,.htm" hidden>
        <p class="drop-zone__privacy">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <rect x="3" y="6" width="8" height="6" rx="1.2" stroke="currentColor" stroke-width="1.3"/>
            <path d="M5 6V4.5a2 2 0 0 1 4 0V6" stroke="currentColor" stroke-width="1.3"/>
          </svg>
          Your course stays on your device. Nothing is uploaded or saved.
        </p>
      </div>
      ${errorBlock}
    </main>`;
}

//----------------------------------
//  Notices
//----------------------------------

// Build a warning for courses made with a tool whose player Learner Lens can't fully read
function renderPlayerNotice(course) {
  if (!course || !course.player) return "";
  return `
      <div class="notice" role="status">
        <svg class="notice__icon" width="18" height="18" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="6" stroke="currentColor" stroke-width="1.3"/>
          <path d="M7 6.2v3.6M7 4.2v.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <div>
          <p class="notice__title">Limited support for ${escapeHtml(course.player)}</p>
          <p class="notice__text">${escapeHtml(course.player.replace("Articulate ", ""))} builds its pages with its own player, so Learner Lens can only see part of this course. Some notes may be missing.</p>
        </div>
      </div>`;
}

//----------------------------------
//  Setup Screen
//----------------------------------

// The three learner experience choices, shared by the setup screen and the overview
const experienceOptions = [
  { value: "beginner", label: "Beginner", hint: "Learners are new to the topic." },
  { value: "intermediate", label: "Intermediate", hint: "Learners already know the basics." },
  { value: "advanced", label: "Advanced", hint: "Learners are comfortable with dense, detailed material." }
];

// Describe how far along the analysis is, such as "Found 12 pages · reading 9 of 12"
export function progressText(found, done, ready) {
  if (!found) return "Reading course…";
  return "Found " + found + " pages · " + (ready ? "ready" : "reading " + done + " of " + found);
}

// Build the setup screen: analysis progress, course name, and learner experience
export function renderSetup(state) {
  const percent = state.found ? Math.round((state.done / state.found) * 100) : 0;

  const choices = experienceOptions.map((o) => `
        <label class="choice">
          <input type="radio" name="experience" value="${o.value}" ${o.value === state.experience ? "checked" : ""}>
          <span class="choice__text">
            <span class="choice__label">${o.label}</span>
            <span class="choice__hint">${o.hint}</span>
          </span>
        </label>`).join("");

  return `
    <main class="setup">
      ${renderPlayerNotice(state.course)}
      <div class="card progress-card">
        <div class="progress-card__row">
          <span class="progress-card__file">${escapeHtml(state.fileName)}</span>
          <span id="progress-text">${progressText(state.found, state.done, state.ready)}</span>
        </div>
        <div class="progress" id="progress" role="progressbar" aria-label="Reading course" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
          <div class="progress__bar" id="progress-bar" style="width: ${percent}%;"></div>
        </div>
      </div>

      <div class="card setup-card">
        <div>
          <h1 class="setup__title">About this course</h1>
          <p class="setup__intro">Add the course name and your learners' experience level while the course is analyzed. The name appears on the review and printed report. The experience level sets how much text, media, and time without an activity counts as high effort, so the notes fit your learners. You can change both later.</p>
        </div>

        <label class="field">
          <span class="field__label">Course name</span>
          <input type="text" id="course-name" class="field__input" value="${escapeHtml(state.courseName)}">
        </label>

        <fieldset class="choice-group">
          <legend class="field__label">Learner experience</legend>
          ${choices}
        </fieldset>

        <div class="setup__actions">
          <button class="btn" data-action="home" title="Go back and choose a different file">Back</button>
          <button class="btn btn--primary" id="review-btn" data-action="review" title="See the review for this course" ${state.ready ? "" : "disabled"}>Review course</button>
        </div>
      </div>
    </main>`;
}

//----------------------------------
//  Overview: Course Card and Chart
//----------------------------------

// Bar heights in pixels for Low, Medium, and High, so equal levels always look equal
const barHeights = [34, 66, 100];

// Build the course card: the editable name and the learner experience control
function renderCourseCard(state) {
  const segments = experienceOptions.map((o) => `
          <label class="segment">
            <input type="radio" name="experience" value="${o.value}" ${o.value === state.experience ? "checked" : ""}>
            <span>${o.label}</span>
          </label>`).join("");

  return `
    <section class="card course-card" aria-label="Course details">
      <div class="course-card__name">
        <label class="field__label" for="course-title">Course name</label>
        <h1 class="title-wrap">
          <span class="visually-hidden" id="course-title-text">${escapeHtml(state.courseName)}</span>
          <input class="title-field" id="course-title" type="text" value="${escapeHtml(state.courseName)}">
          <label class="title-wrap__icon" for="course-title" title="Edit the course name">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M11.5 3.5l3 3L6 15H3v-3l8.5-8.5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
              <path d="M10 5l3 3" stroke="currentColor" stroke-width="1.5"/>
            </svg>
          </label>
        </h1>
      </div>

      <div class="course-card__experience">
        <div class="label-row">
          <span class="field__label" id="experience-label">Learner experience</span>
          <span class="info">
            <button class="info__btn" data-action="info" aria-label="About learner experience levels" title="About learner experience levels">
              <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <circle cx="7" cy="7" r="6" stroke="currentColor" stroke-width="1.3"/>
                <path d="M7 6.2v3.6M7 4.2v.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </button>
            <span class="info__tip" role="tooltip">
              <strong>Beginner:</strong> new to the topic.<br>
              <strong>Intermediate:</strong> already knows the basics.<br>
              <strong>Advanced:</strong> comfortable with dense, detailed material.
            </span>
          </span>
        </div>
        <div class="segmented" role="radiogroup" aria-labelledby="experience-label">
          ${segments}
        </div>
      </div>
    </section>`;
}

// Build the effort chart with pattern brackets, page numbers, and note counts, plus any sections that follow it
function renderChart(review, after = "") {
  const pages = review.pages;
  const noteCount = (n) => review.notes.filter((note) => note.page === n).length;

  const brackets = review.patterns.map((p, i) => `
          <div class="bracket" style="grid-column: ${p.start} / ${p.end + 1}; grid-row: ${i + 1};">
            <span class="bracket__label">${escapeHtml(p.label)}</span>
          </div>`).join("");

  const bars = pages.map((p) => {
    const count = noteCount(p.number);
    const notes = count === 0 ? "No notes" : count === 1 ? "1 note" : count + " notes";
    const tipSide = p.number <= 2 ? "is-left" : p.number > pages.length - 2 ? "is-right" : "";
    return `
          <div class="bar-slot">
            <button class="bar bar--${p.level}" style="height: ${barHeights[p.level]}px;"
              aria-label="Page ${p.number}, ${escapeHtml(p.title)}: ${p.levelName} effort level, ${notes}">
              <span class="bar__tip ${tipSide}" aria-hidden="true">
                <strong>Page ${p.number}: ${escapeHtml(p.title)}</strong><br>${p.levelName} effort level · ${notes}
              </span>
            </button>
          </div>`;
  }).join("");

  const numbers = pages.map((p) => `<span>${p.number}</span>`).join("");
  const counts = pages.map((p) => {
    const count = noteCount(p.number);
    return count ? `<span>${count}</span>` : `<span class="is-empty" aria-label="No notes">–</span>`;
  }).join("");

  return `
    <section class="card chart-card" aria-labelledby="chart-title">
      <h2 class="section-title" id="chart-title">Effort and patterns across pages</h2>
      <p class="section-intro">The following chart shows the estimated mental effort for each page, based on its text, media, and layout. Brackets mark patterns across pages. Hover over or tap a bar to see that page's effort level and number of notes.</p>

      <div class="chart" style="--pages: ${pages.length};">
        <div></div>
        <div class="chart__cols chart__brackets">${brackets}</div>

        <div class="chart__axis" aria-hidden="true">
          <span class="chart__axis-title">Effort level</span>
          <span class="chart__tick" style="bottom: ${barHeights[2]}px;">High</span>
          <span class="chart__tick" style="bottom: ${barHeights[1]}px;">Medium</span>
          <span class="chart__tick" style="bottom: ${barHeights[0]}px;">Low</span>
        </div>
        <div class="chart__plot">
          <div class="chart__gridline" style="bottom: ${barHeights[2]}px;"></div>
          <div class="chart__gridline" style="bottom: ${barHeights[1]}px;"></div>
          <div class="chart__gridline" style="bottom: ${barHeights[0]}px;"></div>
          <div class="chart__cols chart__bars">${bars}</div>
        </div>

        <span class="chart__label">Page</span>
        <div class="chart__cols chart__row">${numbers}</div>

        <span class="chart__label">Notes</span>
        <div class="chart__cols chart__row chart__row--notes">${counts}</div>
      </div>
      ${after}
    </section>`;
}

// Build the overview screen
export function renderOverview(state) {
  return `
    <main class="overview">
      ${renderPlayerNotice(state.course)}
      ${renderCourseCard(state)}
      ${renderChart(state.review, renderPackage(state) + renderPatterns(state))}
      ${renderPagesList(state)}
    </main>`;
}

//----------------------------------
//  Overview: Notes, Package, Patterns, and Pages
//----------------------------------

// Note topics with their display names, grouped the way the filter shows them
const topicGroups = [
  { label: "Learning design", topics: [["density", "Content density"], ["structure", "Text structure"], ["length", "Media length"], ["overlap", "Narration overlap"]] },
  { label: "Technical", topics: [["files", "Files & links"], ["a11y", "Accessibility"], ["captions", "Captions"], ["weight", "Page weight"]] }
];

// Look up a topic's display name
function topicName(topic) {
  for (const group of topicGroups) {
    const found = group.topics.find(([id]) => id === topic);
    if (found) return found[1];
  }
  return topic === "scorm" ? "SCORM package" : topic;
}

// Build the parts every note shares: Observation, Possible impact, What to try, and Based on
function renderNoteBody(note) {
  const also = note.also ? `<p class="note-body__also"><strong>Couldn't check:</strong> ${escapeHtml(note.also)}</p>` : "";
  return `
        <div class="note-body">
          <div class="note-body__part"><span class="note-body__label">Observation</span>${escapeHtml(note.observation)}</div>
          <div class="note-body__part"><span class="note-body__label">Possible impact</span>${escapeHtml(note.impact)}</div>
          <div class="note-body__part"><span class="note-body__label">What to try</span>${escapeHtml(note.tryThis)}</div>
          ${also}
          <p class="note-body__based">Based on: ${escapeHtml(note.basedOn)}</p>
        </div>`;
}

// Build one expandable row, used for package notes and patterns
function renderAccordionRow(action, key, title, meta, open, note) {
  return `
      <div class="accordion">
        <button class="accordion__toggle" data-action="${action}" data-key="${key}" aria-expanded="${open}">
          <svg class="accordion__chevron" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M5 3l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="accordion__title">${escapeHtml(title)}</span>
          <span class="accordion__meta">${escapeHtml(meta)}</span>
        </button>
        ${open ? renderNoteBody(note) : ""}
      </div>`;
}

// Build the package section, shown only when the package itself has notes
function renderPackage(state) {
  const notes = state.review.packageNotes;
  if (notes.length === 0) return "";

  const isScorm = state.course.source === "scorm";
  const rows = notes.map((note, i) =>
    renderAccordionRow("toggle-package", i, note.title, note.topic === "scorm" ? "imsmanifest.xml" : "Whole package", state.openPackage === i, note)
  ).join("");

  return `
      <div class="subsection">
        <h3 class="subsection__title">${isScorm ? "SCORM package" : "Course package"}</h3>
        <p class="section-intro">The following notes are about the ${isScorm ? "SCORM package" : "course package"} as a whole, not a single page.</p>
        ${rows}
      </div>`;
}

// Build the patterns section, shown only when patterns were found
function renderPatterns(state) {
  const patterns = state.review.patterns;
  if (patterns.length === 0) return "";

  const rows = patterns.map((p, i) =>
    renderAccordionRow("toggle-pattern", i, p.label, "Pages " + p.start + " to " + p.end, state.openPattern === i, p)
  ).join("");

  return `
      <div class="subsection">
        <h3 class="subsection__title">Patterns</h3>
        <p class="section-intro">The following are trends that appear across several pages in a row, such as a run of high-effort pages.</p>
        ${rows}
      </div>`;
}

// Build the filter popover with topic chips and the pages-without-notes option
function renderFilterPanel(state) {
  const pageNotes = state.review.notes.filter((n) => n.page > 0);

  const groups = topicGroups.map((group) => {
    const chips = group.topics.map(([id, name]) => {
      const on = state.filter.includes(id);
      const count = pageNotes.filter((n) => n.topic === id).length;
      return `<button class="chip ${on ? "is-on" : ""}" data-action="filter-topic" data-key="${id}" aria-pressed="${on}">${name}<span class="chip__count">${count}</span></button>`;
    }).join("");

    return `
          <div class="filter__group">
            <span class="filter__group-label">${group.label}</span>
            <div class="filter__chips">${chips}</div>
          </div>`;
  }).join("");

  return `
        <div class="filter__panel" id="filter-panel" role="dialog" aria-labelledby="filter-title">
          <h3 class="filter__title" id="filter-title">Filter by note topic</h3>
          ${groups}
          <label class="filter__check">
            <input type="checkbox" id="show-without" ${state.showWithout ? "checked" : ""}>
            Include pages without notes
          </label>
          <div class="filter__footer">
            <button class="link-btn" data-action="clear-filter" ${state.filter.length ? "" : "disabled"}>Clear filters</button>
            <button class="btn" data-action="toggle-filter">Done</button>
          </div>
        </div>`;
}

// Build the pages list with its filter, topic badges, and Show more button
function renderPagesList(state) {
  const { review, filter } = state;
  const visible = review.notes.filter((n) => n.page > 0 && (filter.length === 0 || filter.includes(n.topic)));

  const rows = review.pages
    .map((p) => ({ page: p, notes: visible.filter((n) => n.page === p.number) }))
    .filter((r) => state.showWithout || r.notes.length > 0);

  const rowHtml = rows.slice(0, state.showCount).map(({ page, notes }) => {
    const topics = [];
    notes.forEach((n) => {
      const found = topics.find((t) => t.id === n.topic);
      if (found) found.count++;
      else topics.push({ id: n.topic, count: 1 });
    });

    const badges = topics.length
      ? topics.map((t) => `<span class="badge">${topicName(t.id)}${t.count > 1 ? `<span class="badge__count">${t.count}</span>` : ""}</span>`).join("")
      : `<span class="page-row__none">Nothing noted</span>`;
    const label = "Page " + page.number + ", " + page.title + ", " + (notes.length === 1 ? "1 note" : notes.length + " notes");

    return `
        <button class="page-row" data-action="open-page" data-key="${page.number}" aria-label="${escapeHtml(label)}" title="See this page's notes">
          <span class="page-row__number">Page ${page.number}</span>
          <span class="page-row__title">${escapeHtml(page.title)}</span>
          <span class="page-row__badges">${badges}</span>
          <svg class="page-row__chevron" width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M5 3l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>`;
  }).join("");

  const remaining = rows.length - state.showCount;
  const showMore = remaining > 0
    ? `<button class="btn show-more" data-action="show-more">Show ${Math.min(10, remaining)} more</button>`
    : "";

  const filterCount = filter.length ? `<span class="filter__count">${filter.length}</span>` : "";
  const tags = filter.length ? `
        <div class="filter-tags">
          Showing only
          ${filter.map((t) => `
          <button class="tag" data-action="remove-topic" data-key="${t}" aria-label="Remove the ${topicName(t)} filter" title="Remove this filter">
            ${topicName(t)}
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>`).join("")}
        </div>` : "";

  return `
    <section class="card pages-card" aria-labelledby="pages-title">
      <div class="pages-card__header">
        <div class="pages-card__heading">
          <h2 class="section-title" id="pages-title">Pages with notes</h2>
          <p class="section-intro">The following pages have notes about learning design, accessibility, or technical details. Select a page to see its notes and where each one appears.</p>
        </div>
        <div class="filter">
          <button class="btn filter__btn" data-action="toggle-filter" aria-expanded="${state.filterOpen}" aria-controls="filter-panel" title="Filter the pages by note topic">Filter ${filterCount}</button>
          ${state.filterOpen ? renderFilterPanel(state) : ""}
        </div>
        ${tags}
      </div>
      <div class="pages-card__rows">
        ${rowHtml || `<p class="pages-card__empty">No notes of this type.</p>`}
      </div>
      ${showMore}
    </section>`;
}

//----------------------------------
//  Page View
//----------------------------------

// Build one numbered note row that expands to show the full note
function renderPageNote(note, i, open) {
  return `
        <div class="page-note">
          <button class="page-note__toggle" data-action="toggle-note" data-key="${i}" aria-expanded="${open}">
            <span class="page-note__number" aria-hidden="true">${i + 1}</span>
            <span class="page-note__heading">
              <span class="badge">${topicName(note.topic)}</span>
              <span class="page-note__title">${escapeHtml(note.title)}</span>
            </span>
            <svg class="accordion__chevron" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M5 3l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          ${open ? renderNoteBody(note) : ""}
        </div>`;
}

// List the page numbers the pages list currently shows, so the page view's arrows step through the same pages
function listedPageNumbers(state) {
  const { review, filter } = state;
  const visible = review.notes.filter((n) => n.page > 0 && (filter.length === 0 || filter.includes(n.topic)));
  return review.pages
    .map((p) => p.number)
    .filter((n) => state.showWithout || visible.some((note) => note.page === n));
}

// Build the page view: the pager, the skip option, the page preview, and the page's notes
export function renderPage(state) {
  const pages = state.review.pages;
  const page = pages.find((p) => p.number === state.currentPage);
  const notes = state.review.notes.filter((n) => n.page === page.number);

  const listed = listedPageNumbers(state);
  const prev = listed.filter((n) => n < page.number).pop();
  const next = listed.find((n) => n > page.number);
  const skipLabel = state.filter.length ? "Skip pages without notes in your filter" : "Skip pages without notes";

  const noteRows = notes.length
    ? notes.map((note, i) => renderPageNote(note, i, state.openNote === i)).join("")
    : `<p class="notes-card__empty">Nothing noted on this page.</p>`;

  return `
    <main class="page-view">
      <div class="page-view__bar">
        <button class="btn back-btn" data-action="all-pages" title="Back to the overview">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M9 3L5 7l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          All pages
        </button>
        <div class="page-view__nav">
          <label class="skip-toggle">
            <input type="checkbox" id="skip-empty" ${state.showWithout ? "" : "checked"}>
            ${skipLabel}
          </label>
          <div class="pager">
            <button class="pager__btn" data-action="prev-page" data-key="${prev || ""}" aria-label="Previous page" title="Previous page" ${prev ? "" : "disabled"}>
              <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M9 3L5 7l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <span class="pager__text"><span class="pager__word">Page </span><span class="pager__count" style="min-width: ${(pages.length + " of " + pages.length).length}ch;">${page.number} of ${pages.length}</span></span>
            <button class="pager__btn" data-action="next-page" data-key="${next || ""}" aria-label="Next page" title="Next page" ${next ? "" : "disabled"}>
              <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M5 3l4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </div>
      </div>

      <div class="page-view__body">
        <section class="card preview-card" aria-labelledby="page-title">
          <span class="eyebrow">Page ${page.number} · ${page.levelName} effort level</span>
          <h1 class="preview-card__title" id="page-title" tabindex="-1">${escapeHtml(page.title)}</h1>
          <div class="preview" id="preview">
            <div class="preview__layer" id="preview-layer"></div>
          </div>
        </section>

        <section class="card notes-card" aria-labelledby="notes-title">
          <h2 class="section-title" id="notes-title">Page notes</h2>
          <div class="notes-card__list">${noteRows}</div>
        </section>
      </div>
    </main>`;
}

//----------------------------------
//  Popups
//----------------------------------

// Build the close button shared by every popup
function closeButton() {
  return `
        <button class="modal__close" data-action="close-modal" aria-label="Close" title="Close">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        </button>`;
}

// Build the About popup
function renderAbout() {
  return `
      <div class="modal__dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal__header">
          <h2 class="modal__title" id="modal-title" tabindex="-1">About Learner Lens</h2>
          ${closeButton()}
        </div>
        <p>Learner Lens is a browser-based tool designed to help course developers review and refine their online learning experiences. It reviews HTML courses and SCORM packages in two areas: learning design and technical details. Learning design notes are based on Richard Mayer's research on multimedia learning, and technical notes follow common accessibility and captioning guidelines such as WCAG.</p>
        <p>For SCORM packages, Learner Lens checks the manifest only. Full SCORM conformance and how a course runs in an LMS are outside its scope.</p>
        <p>Recommendations are intended to support design decisions, not replace them. Every course has its own audience, context, and learning goals, and those considerations remain central to the design process.</p>
        <p>Learner Lens runs entirely in your browser. Course content is never uploaded to a server, saved after you close the page, or reviewed by AI. This project is provided as-is for educational and demonstration purposes.</p>
        <p>Designed and developed by <a href="https://www.linkedin.com/in/dominique-thomas-ab56b433/" target="_blank" rel="noopener">Dominique Thomas</a>.</p>
        <p>AI tools were used as an aid during development, providing coding suggestions, troubleshooting guidance, and workflow assistance.</p>
      </div>`;
}

// Build the Resources popup
function renderResources() {
  const link = (url, text, source) => `<li><a href="${url}" target="_blank" rel="noopener">${text}</a> <span class="modal__source">(${source})</span></li>`;

  return `
      <div class="modal__dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal__header">
          <h2 class="modal__title" id="modal-title" tabindex="-1">Resources</h2>
          ${closeButton()}
        </div>
        <p>The notes are based on the research and guidelines below. Explore them to learn more about each topic on your own. Links open in a new tab.</p>
        <h3 class="modal__subtitle">Learning design</h3>
        <ul class="modal__list">
          ${link("https://www.buffalo.edu/catt/develop/theory/multimedia-learning.html", "Multimedia learning", "University at Buffalo")}
          ${link("https://www.uky.edu/~gmswan3/544/9_ways_to_reduce_CL.pdf", "Nine ways to reduce cognitive load in multimedia learning", "Mayer and Moreno, PDF")}
        </ul>
        <h3 class="modal__subtitle">Technical</h3>
        <ul class="modal__list">
          ${link("https://www.w3.org/TR/WCAG22/", "Web Content Accessibility Guidelines (WCAG) 2.2", "W3C")}
          ${link("https://dcmp.org/learn/captioningkey/601", "Captioning Key: Presentation rate", "DCMP")}
          ${link("https://scorm.com/scorm-explained/one-minute-scorm-overview/", "SCORM explained: An introduction to SCORM", "Rustici Software")}
        </ul>
      </div>`;
}

// Build the Start a new review popup
function renderNewReview() {
  return `
      <div class="modal__dialog modal__dialog--small" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal__header">
          <h2 class="modal__title" id="modal-title" tabindex="-1">Start a new review?</h2>
          ${closeButton()}
        </div>
        <p>Your current course review will be cleared. To keep a copy of the notes, print the report before continuing.</p>
        <div class="modal__actions">
          <button class="btn" data-action="close-modal">Cancel</button>
          <button class="btn btn--primary" data-action="confirm-new-review">Start new review</button>
        </div>
      </div>`;
}

// Build the open popup, if there is one, inside a dimmed backdrop
export function renderModal(name) {
  const dialogs = { about: renderAbout, resources: renderResources, "new-review": renderNewReview };
  return dialogs[name] ? `<div class="modal">${dialogs[name]()}</div>` : "";
}

//----------------------------------
//  Print Report
//----------------------------------

// The most pages shown in one row of the printed chart, so long courses wrap onto more rows
const printChunk = 25;

// Build one row of the printed chart, covering pages "from" through "to"
function renderPrintChart(review, from, to, columns) {
  const pages = review.pages.slice(from - 1, to);
  const noteCount = (n) => review.notes.filter((note) => note.page === n).length;

  const brackets = review.patterns
    .filter((p) => p.end >= from && p.start <= to)
    .map((p, i) => {
      const start = Math.max(p.start, from) - from + 1;
      const end = Math.min(p.end, to) - from + 1;
      return `<div class="bracket" style="grid-column: ${start} / ${end + 1}; grid-row: ${i + 1};"><span class="bracket__label">${escapeHtml(p.label)}</span></div>`;
    }).join("");

  const bars = pages.map((p) => `<div class="bar-slot"><div class="bar bar--${p.level}" style="height: ${barHeights[p.level]}px;"></div></div>`).join("");
  const numbers = pages.map((p) => `<span>${p.number}</span>`).join("");
  const counts = pages.map((p) => {
    const count = noteCount(p.number);
    return count ? `<span>${count}</span>` : `<span class="is-empty">–</span>`;
  }).join("");

  return `
      <div class="chart report__chart" style="--pages: ${columns};">
        <div></div>
        <div class="chart__cols chart__brackets">${brackets}</div>
        <div class="chart__axis">
          <span class="chart__axis-title">Effort level</span>
          <span class="chart__tick" style="bottom: ${barHeights[2]}px;">High</span>
          <span class="chart__tick" style="bottom: ${barHeights[1]}px;">Medium</span>
          <span class="chart__tick" style="bottom: ${barHeights[0]}px;">Low</span>
        </div>
        <div class="chart__plot">
          <div class="chart__gridline" style="bottom: ${barHeights[2]}px;"></div>
          <div class="chart__gridline" style="bottom: ${barHeights[1]}px;"></div>
          <div class="chart__gridline" style="bottom: ${barHeights[0]}px;"></div>
          <div class="chart__cols chart__bars">${bars}</div>
        </div>
        <span class="chart__label">Page</span>
        <div class="chart__cols chart__row">${numbers}</div>
        <span class="chart__label">Notes</span>
        <div class="chart__cols chart__row chart__row--notes">${counts}</div>
      </div>`;
}

// Build one printed note with its title, topic, and all four parts, numbered when it belongs to a page
function renderReportNote(note, meta, number = null) {
  const prefix = number ? `<span class="report-note__number">${number}</span>` : "";
  return `
        <article class="report-note">
          <h4 class="report-note__title">${prefix}${escapeHtml(note.title)}${meta ? ` <span class="report-note__meta">${escapeHtml(meta)}</span>` : ""}</h4>
          ${renderNoteBody(note)}
        </article>`;
}

// Build the whole printed report: course details, chart, package notes, patterns, and every page's notes
export function renderReport(state) {
  const { review } = state;
  const experience = experienceOptions.find((o) => o.value === state.experience).label;
  const date = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const columns = Math.min(review.pages.length, printChunk);

  let charts = "";
  for (let from = 1; from <= review.pages.length; from += printChunk) {
    charts += renderPrintChart(review, from, Math.min(from + printChunk - 1, review.pages.length), columns);
  }

  const packageSection = review.packageNotes.length ? `
      <section class="report__section">
        <h2 class="report__heading">${state.course.source === "scorm" ? "SCORM package" : "Course package"}</h2>
        ${review.packageNotes.map((note, i) => renderReportNote(note, note.topic === "scorm" ? "imsmanifest.xml" : "Whole package", i + 1)).join("")}
      </section>` : "";

  const patternSection = review.patterns.length ? `
      <section class="report__section">
        <h2 class="report__heading">Patterns</h2>
        ${review.patterns.map((p, i) => renderReportNote({ ...p, title: p.label }, "Pages " + p.start + " to " + p.end, i + 1)).join("")}
      </section>` : "";

  const pageSections = review.pages
    .map((page) => ({ page, notes: review.notes.filter((n) => n.page === page.number) }))
    .filter((p) => p.notes.length > 0)
    .map(({ page, notes }) => `
        <div class="report-page">
          <h3 class="report-page__title">Page ${page.number}: ${escapeHtml(page.title)} <span class="report-page__level">${page.levelName} effort level</span></h3>
          ${notes.map((note, i) => renderReportNote(note, topicName(note.topic), i + 1)).join("")}
        </div>`).join("");

  return `
    <header class="report__header">
      <p class="report__app">Learner Lens review</p>
      <h1 class="report__title">${escapeHtml(state.courseName)}</h1>
      <p class="report__details">Learner experience: ${experience} · ${review.pages.length} pages · Reviewed ${date}</p>
    </header>

    <section class="report__section">
      <h2 class="report__heading">Effort and patterns across pages</h2>
      <p class="report__intro">The estimated mental effort for each page, based on its text, media, and layout. Brackets mark patterns across pages.</p>
      ${charts}
    </section>

    ${packageSection}
    ${patternSection}

    <section class="report__section">
      <h2 class="report__heading">Notes by page</h2>
      ${pageSections || `<p>No page notes.</p>`}
    </section>

    <p class="report__footer">Notes are based on learning research and common accessibility guidelines. They're meant to support design decisions, not replace them.</p>`;
}