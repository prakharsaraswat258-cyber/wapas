# Move this folder into place (one time)

This folder holds the Claude Code project settings: the stop hook, the deny rules for `.env` files, the `reviewer` subagent and the `/build-phase` skill. It couldn't be written straight to `.claude` from a remote session.

In a terminal opened in `D:\PROJECTS\Lost_And_Found`, run:

```
move claude-setup .claude
```

(In Git Bash: `mv claude-setup .claude`.) Then delete this README from `.claude` if you like, and start Claude Code in this folder.
