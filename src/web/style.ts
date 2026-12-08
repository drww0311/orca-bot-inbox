// Orca native Home sidebar styling: calm surface tokens, 13 px item rows with aligned #number
// columns and 10 px status glyphs, inline collapsible section headers, and rounded bot filter tiles.
// Fallbacks only show before Orca's tokens arrive.
export const STYLES = `
:root {
  --surface: var(--orca-card, #171717);
  --fg: var(--orca-card-foreground, var(--orca-foreground, #f0f0f0));
  --muted-fg: var(--orca-muted-foreground, #acacac);
  --muted: var(--orca-muted, #262626);
  --hover: color-mix(in srgb, var(--orca-accent, #404040) 55%, transparent);
  --border: var(--orca-border, #ffffff12);
  --input: var(--orca-input, #ffffff26);
  --ring: var(--orca-ring, #a1a1a1);
  --destructive: var(--orca-destructive, #ff6568);
  --font-sans: var(--orca-font-sans, "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  --font-mono: var(--orca-font-mono, "SF Mono", SFMono-Regular, ui-monospace, "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace);
  --needs: #f59e0b;
  --updates: #94a3b8;
  --confirm-fg: #f3b35c;
  --confirm-bg: color-mix(in srgb, var(--needs) 14%, transparent);
  --confirm-border: color-mix(in srgb, var(--needs) 34%, transparent);
  --progress: #eab308;
  --waiting: #8b93a7;
  --success: #22c55e;
  --fresh: #60a5fa;
  --hover-solid: color-mix(in srgb, var(--orca-accent, #404040) 55%, var(--surface));
  color-scheme: dark;
}
:root.light { --needs: #d97706; --updates: #64748b; --confirm-fg: #b45309; --confirm-bg: color-mix(in srgb, var(--needs) 11%, transparent); --confirm-border: color-mix(in srgb, var(--needs) 32%, transparent); --progress: #ca8a04; --waiting: #6b7280; --success: #16a34a; --fresh: #2563eb; color-scheme: light; }
* { box-sizing: border-box; }
::-webkit-scrollbar { width: 10px; }
::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--muted-fg) 30%, transparent); border: 3px solid transparent; border-radius: 999px; background-clip: padding-box; }
html, body { margin: 0; background: var(--surface); color: var(--fg); }
body { font-family: var(--font-sans); font-size: 12px; line-height: 1.45; letter-spacing: .01em; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
button, input, select, textarea { font: inherit; letter-spacing: inherit; color: inherit; }
code, kbd, pre { font-family: var(--font-mono); }
.icon { flex: none; display: block; }
.muted { color: var(--muted-fg); }
.tabular { font-variant-numeric: tabular-nums; }
.clamp1, .clamp2 { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.clamp1 { -webkit-line-clamp: 1; }
.clamp2 { -webkit-line-clamp: 2; }

main { padding: 10px 8px 16px; display: flex; flex-direction: column; gap: 12px; }
.header { display: flex; align-items: flex-start; gap: 8px; padding: 0 4px; }
.headline { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.35; }
.since { margin: 1px 0 0; font-size: 11px; color: var(--muted-fg); }
.icon-button { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--muted-fg); cursor: pointer; }
.icon-button:hover { background: var(--hover); color: var(--fg); }
.icon-button:disabled { opacity: .5; cursor: default; }
.icon-button:focus-visible, .bot:focus-visible, .item:focus-visible, .group-head:focus-visible, .more:focus-visible, select:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }

/* the bot strip: one tile per bot, as Orca's Bots list draws them, with what waits on you */
/* one line that scrolls sideways: a wrap would leave a bot alone on a row of its own */
.bots { display: flex; gap: 4px; padding: 3px 4px 2px 2px; overflow-x: auto; scrollbar-width: none; }
.bots::-webkit-scrollbar { display: none; }
.bots.fade-end { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }
.bots.fade-start { -webkit-mask-image: linear-gradient(to left, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to left, #000 calc(100% - 28px), transparent); }
.bots.fade-start.fade-end { -webkit-mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); }
.bot { position: relative; flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 9px; background: transparent; cursor: pointer; }
.bot:hover { background: var(--hover); }
.bot[aria-pressed="true"] { background: var(--hover); box-shadow: inset 0 0 0 1.5px var(--fg); }
.bot.all { color: var(--muted-fg); font-size: 11px; font-weight: 600; width: auto; padding: 0 9px; }
.bot.all[aria-pressed="true"] { color: var(--fg); }
.bot-avatar { position: relative; display: block; width: 26px; height: 26px; }
.bot .count { position: absolute; top: -2px; right: -2px; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px; background: var(--needs); color: #1c1200; font-size: 9.5px; font-weight: 700; line-height: 15px; text-align: center; box-shadow: 0 0 0 2px var(--surface); }
.bot .unread-dot { position: absolute; bottom: -1px; right: -1px; width: 7px; height: 7px; border-radius: 50%; background: var(--fresh); box-shadow: 0 0 0 1.5px var(--surface); pointer-events: none; }
.bot:hover .count, .bot[aria-pressed="true"] .count { box-shadow: 0 0 0 2px var(--hover-solid); }
.bot:hover .unread-dot, .bot[aria-pressed="true"] .unread-dot { box-shadow: 0 0 0 1.5px var(--hover-solid); }
.avatar { flex: none; display: block; border-radius: 7px; object-fit: cover; background: var(--muted); }
.avatar.round { border-radius: 999px; }
.avatar.fallback { display: grid; place-items: center; color: var(--muted-fg); font-size: 11px; font-weight: 600; }
.avatar.round.fallback { font-size: 9px; }
/* a group's tile: its members' circles overlapping, as Orca's Bots sidebar draws a group */
.faces { position: relative; display: block; flex: none; }
.face { position: absolute; display: block; border-radius: 999px; object-fit: cover; background: var(--muted); -webkit-mask-composite: source-in; mask-composite: intersect; }
.face.more { display: grid; place-items: center; color: var(--muted-fg); font-weight: 600; line-height: 1; }
.strip-divider { flex: none; align-self: center; width: 1px; height: 18px; margin: 0 2px; background: var(--border); }

.hint { margin-left: auto; font-size: 10.5px; color: var(--muted-fg); text-align: right; }

.notice { margin: 0 4px; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--muted); font-size: 11px; }
.notice.danger { border-color: color-mix(in srgb, var(--destructive) 45%, transparent); }
.notice strong { display: block; margin-bottom: 2px; }

/* Orca Home section header: title, muted count, then inline fold chevron */
.group { display: flex; flex-direction: column; gap: 2px; }
.group-head { display: flex; align-items: center; gap: 5px; width: 100%; height: 28px; padding: 0 8px; border: 0; border-radius: 5px; background: transparent; text-align: left; cursor: pointer; }
.group-head:hover { background: var(--hover); }
.group-head .chevron { color: var(--muted-fg); opacity: .75; transition: transform .12s; }
.group-head[aria-expanded="true"] .chevron { transform: rotate(90deg); }
.group-label { font-size: 12px; font-weight: 600; color: color-mix(in srgb, var(--muted-fg) 88%, transparent); }
.group-count { color: var(--muted-fg); font-size: 12px; }
.rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }

/* Orca Home item row: 10 px status glyph, optional 16 px bot face, aligned #number, 13 px title, trailing unread dot and age */
.item { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 5px 8px; border: 0; border-radius: 5px; background: transparent; text-align: left; cursor: pointer; }
.item:hover { background: var(--hover); }
.item.copied { background: color-mix(in srgb, var(--success) 14%, transparent); }
.row-status { flex: none; display: flex; align-items: center; justify-content: center; width: 16px; height: 20px; }
.row-face { flex: none; display: flex; align-items: center; height: 20px; }
.row-body { flex: 1; min-width: 0; display: flex; align-items: flex-start; }
.row-number { flex: none; min-width: calc(var(--bot-item-number-chars, 3) * 1ch + 6px); padding-right: 6px; font-size: 13px; line-height: 20px; color: var(--muted-fg); }
.item .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.item .title { flex: 1; min-width: 0; margin: 0; font-size: 13px; font-weight: 400; line-height: 20px; color: var(--fg); }
.item .title.clamp1 { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-meta { flex: none; display: inline-flex; align-items: center; gap: 7px; }
.item .age { display: inline-flex; align-items: center; font-size: 12px; line-height: 16px; color: var(--muted-fg); white-space: nowrap; }
.row-sub { display: flex; align-items: center; gap: 6px; min-width: 0; margin-top: 1px; }
.item .ask { flex: 1; min-width: 0; margin: 0; font-size: 11.5px; color: var(--muted-fg); line-height: 16px; }
.item .by { color: var(--muted-fg); }
.row-error { margin: 2px 8px 4px 32px; }
.chip { flex: none; display: inline-flex; align-items: center; height: 16px; padding: 0 5px; border-radius: 999px; border: 1px solid var(--border); background: var(--muted); color: var(--fg); font-size: 10.5px; font-weight: 500; white-space: nowrap; }
.chip.overdue { border-color: transparent; background: color-mix(in srgb, var(--destructive) 22%, transparent); color: var(--destructive); }
.chip.danger { border-color: transparent; background: color-mix(in srgb, var(--destructive) 22%, transparent); color: var(--destructive); }
.chip.success { border-color: transparent; background: color-mix(in srgb, var(--success) 18%, transparent); color: var(--fg); }
.chip.confirm { border-color: var(--confirm-border); background: var(--confirm-bg); color: var(--confirm-fg); }
.chip.muted { background: none; color: var(--muted-fg); }
.more { margin: 2px 0 0 32px; font-weight: 500; padding: 4px 6px; border: 0; border-radius: 5px; background: transparent; color: var(--muted-fg); font-size: 11.5px; text-align: left; cursor: pointer; align-self: flex-start; }
.more:hover { background: var(--hover); color: var(--fg); }

.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 36px 16px; text-align: center; }
.empty strong { font-size: 13px; }
.skeleton { height: 32px; margin: 0 4px; border-radius: 5px; background: linear-gradient(90deg, var(--muted), color-mix(in srgb, var(--muted) 60%, transparent), var(--muted)); background-size: 200% 100%; animation: shimmer 1.4s linear infinite; }
@keyframes shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .skeleton { animation: none; } }
/* an unfolded item (used when item open mode is 'inline') */
li.expanded { border-radius: 8px; background: color-mix(in srgb, var(--muted) 55%, transparent); }
li.expanded .item:hover { background: transparent; }
li.expanded .item .title { font-size: 13px; font-weight: 600; }
.detail { display: flex; flex-direction: column; gap: 10px; max-width: calc(62ch + 54px); padding: 0 10px 12px 32px; }
.decision { display: flex; flex-direction: column; gap: 10px; }
.who { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--muted-fg); }
.who strong { color: var(--fg); font-weight: 600; }
.dot { width: 6px; height: 6px; border-radius: 50%; background: var(--waiting); flex: none; }
.dot.needs_you { background: var(--needs); }
.dot.updates { background: var(--updates); }
.dot.confirm { background: var(--confirm-fg); }
.dot.in_progress { background: var(--progress); }
.confirm-note { margin: 0; padding: 6px 9px; border: 1px solid var(--confirm-border); border-radius: 6px; background: var(--confirm-bg); color: var(--confirm-fg); font-size: 11.5px; font-weight: 500; }
.ask-block { display: flex; flex-direction: column; gap: 6px; }
.q { margin: 0; font-size: 13.5px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.q.waits { font-size: 13px; font-weight: 500; }
.q-n { color: var(--muted-fg); font-weight: 500; margin-right: 5px; }
/* the replies sit in one tinted card under the question, as Orca draws an open question: the suggested row first, on the item's own surface */
.replies { display: flex; flex-direction: column; margin: 0; padding: 8px; list-style: none; border: 1px solid var(--border); border-radius: 10px; background: color-mix(in srgb, var(--fg) 4%, transparent); }
.replies li { display: block; padding: 0; font-size: 13px; }
.reply { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; margin: 0; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--fg); text-align: left; font-size: 13px; line-height: 19px; font-weight: inherit; cursor: pointer; }
.replies li.recommended .reply { background: var(--muted); }
.reply.static { cursor: default; }
.reply:not(.static):not(:disabled):hover { background: color-mix(in srgb, var(--fg) 5%, transparent); }
.replies li.recommended .reply:not(.static):not(:disabled):hover { background: color-mix(in srgb, var(--muted) 70%, transparent); }
.reply:disabled { cursor: default; }
.reply.chosen { background: color-mix(in srgb, var(--fg) 6%, transparent); }
.reply .label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.star, .picked { display: inline-flex; flex: none; color: var(--needs); }
.star svg { fill: currentColor; }
.k { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 18px; height: 18px; padding: 0 4px; border: 1px solid transparent; border-radius: 4px; color: var(--muted-fg); font-size: 10.5px; line-height: 1; }
.k.key { border-color: var(--border); }
.reply:focus-visible, .own:focus-visible, .enter:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.other .reply { cursor: text; }
.other .reply:focus-within { background: color-mix(in srgb, var(--fg) 5%, transparent); }
.enter { display: inline-flex; flex: none; padding: 0; border: 0; border-radius: 4px; background: none; cursor: pointer; }
.answered-line { margin: 0 -8px; }
.answered-line + .answered-line { margin-top: -8px; }
/* an answered question folds to one muted line: its words, then the reply, and Change on hover */
.answered { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; margin: 0; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--muted-fg); font-size: 12.5px; text-align: left; }
button.answered { cursor: pointer; }
button.answered:hover, button.answered:focus-visible { background: color-mix(in srgb, var(--fg) 5%, transparent); }
button.answered:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.answered svg { flex: none; color: var(--success); }
.aq { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ar { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg); font-weight: 500; }
.change { flex: none; font-size: 11px; color: var(--muted-fg); opacity: 0; }
button.answered:hover .change, button.answered:focus-visible .change { opacity: 1; }
.upcoming { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: var(--muted-fg); }
.pending { display: flex; align-items: center; gap: 10px; margin: 0; font-size: 12px; color: var(--muted-fg); }
.own { width: 100%; height: 28px; padding: 0 9px; border: 1px solid var(--input); border-radius: 6px; background: transparent; color: var(--fg); font: inherit; font-size: 12px; }
.own.inline { flex: 1; min-width: 0; height: 34px; padding: 0; border: 0; font-size: 13px; outline: none; }
.own::placeholder { color: var(--muted-fg); }
.answer:disabled { opacity: .45; cursor: default; }
.sent { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 12px; color: var(--success); }

.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.free { margin: 0; font-size: 11px; }
.small { margin: 0; font-size: 11px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 2px; }
.answer { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border: 0; border-radius: 6px; background: var(--orca-primary, #ededed); color: var(--orca-primary-foreground, #171717); font-size: 12px; font-weight: 600; cursor: pointer; }
.answer:hover { opacity: .9; }
.quiet { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--muted-fg); font-size: 11.5px; cursor: pointer; }
.quiet:hover { background: var(--hover); color: var(--fg); }
.quiet.static { cursor: default; }
.quiet.static:hover { background: none; color: var(--muted-fg); }
.menu-anchor { position: relative; display: inline-flex; }
.menu { position: absolute; z-index: 5; top: 30px; left: 0; display: flex; flex-direction: column; min-width: 210px; padding: 4px; border: 1px solid var(--border); border-radius: 8px; background: var(--muted); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
.menu button { display: flex; justify-content: space-between; gap: 12px; padding: 6px 8px; border: 0; border-radius: 5px; background: none; text-align: left; font-size: 12px; cursor: pointer; }
.menu button:hover, .menu button:focus-visible { background: var(--hover); outline: none; }
.answer:focus-visible, .quiet:focus-visible, .link:focus-visible, .fold-head:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.explanation { display: flex; flex-direction: column; gap: 3px; }
.clamp3 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.clamp3 .md > * { display: inline; margin: 0; }
.clamp3 .md > * + *::before { content: " "; }
.link { align-self: flex-start; padding: 4px 0; border: 0; background: none; color: var(--muted-fg); font-size: 11px; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.link:hover { color: var(--fg); }

/* Markdown at a reading measure: short lines, real lists, code set apart */
.md { max-width: 62ch; font-size: 12px; line-height: 1.55; color: var(--fg); overflow-wrap: anywhere; }
.explanation .md { color: var(--muted-fg); }
.explanation.news .md { color: var(--fg); }
li.expanded .item:focus-visible { outline-offset: -2px; border-radius: 8px 8px 0 0; }
.md > * { margin: 0 0 7px; }
.md > *:last-child { margin-bottom: 0; }
.md-h { font-weight: 600; margin-top: 10px; }
.md-h1, .md-h2 { font-size: 12.5px; }
.md-h3 { font-size: 12px; color: var(--muted-fg); text-transform: none; }
.md ul, .md ol { padding-left: 18px; }
.md li { margin: 2px 0; }
.md li::marker { color: var(--muted-fg); }
.md code { padding: 0 4px; border-radius: 4px; background: var(--muted); font-family: var(--font-mono); font-size: 11px; }
.md pre { margin: 0 0 7px; padding: 8px 10px; border-radius: 6px; background: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; }
.md pre code { padding: 0; background: none; }
.md hr { border: 0; border-top: 1px solid var(--border); margin: 10px 0; }
.md blockquote { margin-left: 0; padding-left: 10px; border-left: 2px solid var(--border); color: var(--muted-fg); }

.fold { border-top: 1px solid var(--border); padding-top: 6px; }
.fold-head { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 28px; padding: 4px 6px; margin: 0 -6px; border-radius: 6px; border: 0; background: none; text-align: left; cursor: pointer; font-size: 11.5px; }
.fold-head:hover { background: var(--hover); }
.fold-head .chevron { color: var(--muted-fg); transition: transform .12s; }
.fold-head[aria-expanded="true"] .chevron { transform: rotate(90deg); }
.fold-label { font-weight: 600; }
.fold-body { display: flex; flex-direction: column; gap: 6px; padding: 6px 0 2px 17px; }
.events { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; }
.events li { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 6px; }
.truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.note { margin: 0; font-size: 11px; }
.note.error { color: var(--destructive); }
.skeleton.small { height: 34px; margin: 0; }
.fresh { flex: none; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--fresh); }
.fresh-count { color: var(--fresh); font-weight: 600; }
.rows > li { position: relative; }
li.triage { border-radius: 5px; }
/* hover actions sit over the trailing age column, matching Orca's Home row overlay */
.cardbar { position: absolute; top: 3px; right: 6px; display: flex; align-items: center; gap: 2px; }
li.expanded .item .row-meta { margin-right: 56px; }
.icon-button.on { color: var(--fg); }
.icon-button.static { cursor: default; }
.menu.end { left: auto; right: 0; }
.menu button span { white-space: nowrap; }
.quickbar { position: absolute; top: 3px; right: 6px; display: flex; justify-content: flex-end; align-items: center; gap: 2px; padding-left: 4px; background: var(--hover-solid); border-radius: 4px; opacity: 0; pointer-events: none; }
li.triage:hover .quickbar, li.triage:focus-within .quickbar, li.triage.selected .quickbar, .quickbar.active { opacity: 1; pointer-events: auto; }
li.triage:hover .row-meta, li.triage:focus-within .row-meta, li.triage.selected .row-meta { visibility: hidden; }
li.triage:hover .item, li.triage:focus-within .item, li.triage.selected .item { background: var(--hover-solid); }
li.selected { box-shadow: inset 2px 0 0 var(--fresh); }
.icon-button.small { width: 24px; height: 24px; }
.icon-button.send { position: relative; color: var(--fg); }
/* the reply the check sends, said before the press: shown at once, unlike the browser's own tooltip */
.icon-button.send::after { content: attr(data-tip); position: absolute; right: 0; bottom: calc(100% + 6px); z-index: 6; max-width: 260px; padding: 4px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--muted); color: var(--fg); font-size: 11.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 4px 14px rgba(0,0,0,.3); opacity: 0; pointer-events: none; transition: opacity .08s; }
.icon-button.send:hover::after, .icon-button.send:focus-visible::after, li.selected .icon-button.send::after { opacity: 1; }
.icon-button.undo { width: auto; padding: 0 6px; font-size: 11px; color: var(--fg); }
.quickbar .quick-note { padding: 0 6px; }
.announce { margin: -6px 0 0; padding: 0 4px; min-height: 0; font-size: 11px; color: var(--success); }
.announce:empty { display: none; }
@media (prefers-reduced-motion: reduce) { .quickbar { transition-duration: 0s; } }
.go { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border: 0; border-radius: 6px; background: var(--orca-primary, #ededed); color: var(--orca-primary-foreground, #171717); font-size: 11.5px; font-weight: 600; cursor: pointer; }
.go-tag { font-weight: 500; opacity: .65; font-size: 10.5px; }
.lnk { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--muted-fg); font-size: 11.5px; cursor: pointer; }
.lnk:hover { background: var(--muted); color: var(--fg); }
.go:focus-visible, .lnk:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
kbd { font-family: var(--font-mono); font-size: 10px; padding: 0 4px; border: 1px solid var(--border); border-radius: 3px; color: inherit; opacity: .6; }
.quick-note { display: inline-flex; align-items: center; gap: 5px; padding: 0 4px; font-size: 11.5px; color: var(--muted-fg); }
.quick-note.sent { color: var(--success); }
.quick-note.error { color: var(--destructive); }
.keys { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: -4px 4px 0; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--muted); font-size: 11.5px; }
.keys dt { white-space: nowrap; }
.keys dd { margin: 0; color: var(--muted-fg); }
.prs { display: flex; flex-direction: column; gap: 2px; max-width: calc(62ch + 12px); margin: 0 -6px; font-size: 12px; }
.pr { display: grid; grid-template-columns: auto minmax(0, 1fr) auto 12px; align-items: center; gap: 8px; width: 100%; padding: 5px 6px; border: 0; border-radius: 6px; background: none; color: var(--fg); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
.pr:hover { background: var(--muted); }
.pr:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.pr .muted { font-size: 11px; }
.pr-title.muted { font-size: 12px; }
.prs-head { margin: 0 0 2px; padding: 0 6px; font-size: 11px; font-weight: 600; color: var(--muted-fg); }
/* a state glyph in GitHub's colors: open green, merged purple, closed red, draft and unread grey */
.pr-state { display: inline-flex; color: var(--muted-fg); }
.pr-state.open { color: var(--success); }
.pr-state.merged { color: #a371f7; }
.pr-state.closed { color: var(--destructive); }
:root.light .pr-state.merged { color: #8250df; }
.pr-ci { display: inline-flex; }
.pr-ci.success { color: var(--success); }
.pr-ci.failure { color: var(--destructive); }
.prs-more { align-self: flex-start; margin: 2px 6px 0; }
`
