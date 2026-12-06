# Contributing to Bot Inbox

Thanks for helping. Bot Inbox is a small plugin kept by one person, so a short note first saves us both time.

## Bugs

Open an issue with what happened, the error the panel shows, and your Orca version and OS.

## Changes

- Small fixes: open a pull request directly.
- A new feature, or anything large: open an issue first so we can agree on the shape. One feature per pull request.
- A new permission in `orca-plugin.json`, or a change to how answers reach the bots, needs that issue first, and a line in the README's "What it is allowed to do" section.
- If you change text in the panel, update both English and French in `src/i18n.ts`.

## Before you open a pull request

    npm ci
    npm run check
    orca plugin test .

## License

Contributions are under the MIT license, like the rest of the project.
