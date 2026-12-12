# Security policy

## Supported versions

Only the latest release of Side Quest gets fixes. Update with `claude plugin update side-quest`, then `/reload-plugins`.

## Reporting a vulnerability

Report it privately through GitHub: on the repository's **Security** tab, choose **Report a vulnerability** ([direct link](https://github.com/loiaconof/claude-code-side-quest/security/advisories/new)). Please do not open a public issue or discussion for it.

Include what you found, how to reproduce it, the output of `/side-quest report`, and what an attacker could do with it. You will get an answer on the advisory as soon as possible; a fix ships as a new release, and the advisory is published with it.

## What the mod can reach

Side Quest is a hooks module: Claude Code runs it with no access to files, the network or programs except through the engine's own calls. It makes none of those calls: it draws its pane, keeps its scores in the session's state, registers the `/side-quest` command, and reads the Claude Code version and the system's name for `/side-quest report`. `claude plugin validate .` lists every engine call the module makes.
