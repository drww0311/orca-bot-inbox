# Bot Inbox

Every item your [Orca](https://orca.dev) bots wait on you for, in one panel of the right sidebar, instead of one chat per bot. Answer a bot's question from the panel, snooze what can wait, and see the pull requests each item links to.

![Bot Inbox: four bot chats struck through down to One inbox, beside the panel showing a release question with its proposed replies](assets/cover.png)

It reads the bots of the Orca on this computer through the `orca` CLI, keeps reading them while Orca runs, and counts what needs you in the status bar.

## What you get

- **What needs you, first.** The panel opens on how many items need you, at how many bots, and how long the oldest has waited. Items are grouped by status: **Needs you** and **In progress** open, **Waiting**, **Planned** and **Snoozed** folded. Within a group, an item with a deadline comes first, the nearest first, then the oldest. A strip of the bots' mascots filters the list by bot, and each bot group leads it with its members' faces, as Orca's Bots sidebar draws it, to show its members' items together.
- **One row, two lines.** Each row shows the bot's mascot, the item's number and title, the question the bot asked or what it waits on, the bot's name, the age, and one chip: an overdue deadline, then failing checks on a linked pull request, then a deadline, then the pull request's state. A dot marks an item that needs you and that you have not opened yet.
- **Answer from the panel.** An unfolded item shows the decision first: each question the bot asks over one card of proposed replies, the recommended one first and starred, then **Other…** for your own words. With one question, picking a reply (a click or its digit key) is the answer: it posts to the bot in the item's chat after four seconds to undo. With several, they come one at a time: an answered one folds to a line you can change, the last pick sends them all with the same four seconds, and **Send now** sends what is answered so far. The explanation, the linked pull requests, the description and the history follow, folded when long. In the card's corner, beside its age, the chat icon shows the bot's workspace in Orca and the clock snoozes it.
- **Triage from the row.** On hover or keyboard focus, a row that needs you offers the recommended reply in one press when the bot asks a single question, with four seconds to undo, and a clock that snoozes it until tomorrow.
- **Snooze.** Set an item aside until tomorrow, next Monday or a week out, each at 9 AM. It leaves its group and the count, and comes back on its day with a notification.
- **Status bar and notifications.** A status bar item counts the items that need you, amber when there is one, and opens the panel. A desktop notification names each item that newly needs you.
- **Keyboard.** `J` and `K` move between items, `1` to `9` answer the open question, `Enter` sends the recommended reply, the arrows unfold and fold, `R` snoozes until tomorrow, `C` opens the bot's chat, `?` lists the shortcuts.
- **Bot groups.** An item a bot raised in a group's conversation says so on its row (`Release Manager in Dev Group`), and **Open chat** shows that group's conversation.
- **Linked pull requests.** The pull requests a bot linked to an item show with the state Orca last checked (checks failing, running or passed, draft, merged), each opening on GitHub.
- **English, French or Japanese.** The **Language** setting (Settings, Plugins, Bot Inbox) follows the system language by default. Deadlines are read in all three languages, whatever the panel speaks.

![An unfolded item: the bot's question over a card of three proposed replies, the suggested one starred, Other... for your own words, and the chat and snooze icons beside the item's age](assets/screenshot-answer.png)

## Install

Needs Orca 1.4.265 or newer, with at least one bot.

In Orca, open Settings, then Plugins, search for **Bot Inbox** and install it. Or from a terminal:

```sh
orca plugin install ablause/orca-bot-inbox
```

Orca shows what the plugin may do and asks you to approve it. The panel appears as **Bot Inbox** in the right sidebar.

## What it is allowed to do

The plugin runs its own code on your machine, as you, which Orca marks as **Full access**: its worker is a Node process so it can run the `orca` CLI and read the bots' mascots from disk. Here is what that code does with it.

- **Your bots.** No plugin API lists bot items, so the worker runs `orca bot list` and `orca bot item list` for each bot, and `orca bot item show` when you unfold an item. Closed and canceled items are left out.
- **Your bot groups.** No CLI command or plugin API lists them either, so the worker reads them from Orca's own database (`orchestration.db` in Orca's data folder), opened read-only for one query and closed at once. It never writes there; if the database cannot be read, the panel shows bots alone.
- **Your answers.** The only thing it ever sends is the answer you pick or press **Send answer** for, through `orca orchestration send` to the bot that owns the item, as a message in the item's chat. The item is read again first, so an answer never lands on a question already settled or answered.
- **Orca.** `workspace:write` is used only to show a bot's workspace when you press **Open chat**; `workspace:read` to list workspace entries (ID, path, host, and kind) so **Open chat** can match a paired server's Git worktree to its local workspace ID; `agent:read` to read the bots again when an agent's status settles; `notifications:show` for what newly needs you; `settings:own` for the language.
- **Storage.** It keeps your snoozes, the answers it sent and which items you have seen in its own storage (`storage:own`), by item number.

It never changes, closes or reassigns an item, makes no network call and keeps no analytics.

## Limits

- Tested on macOS and Windows. The mascots are read from the Orca app's own assets; a bot whose mascot cannot be found gets its initials.
- The bots are read every 45 seconds and once an agent's status settles, so a change made elsewhere can take that long to show.
- An answer is a message in the item's chat, not a click on the bot's own reply buttons: the bot reads it as it reads anything you write there.
- A bot with more than 500 open items is cut at 500, and the panel says so.
- Orca manifests cannot be localised, so the panel's title and command stay in English.

## Develop

```sh
npm install
scripts/orca-types.sh .
npm run check
npm test
orca plugin dev watch .
```

`npm install` writes no symlinks (see `.npmrc`): Orca refuses a plugin folder that holds one, and `orca plugin dev watch .` loads this folder as it is.

## License

[MIT](LICENSE). The bundled Preact, htm and Lucide icons keep their own licenses, in `src/vendor`.
