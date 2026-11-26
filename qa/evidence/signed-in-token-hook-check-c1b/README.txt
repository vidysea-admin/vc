Coordinator B, cycle 1, head 18688ffc (docs-only since code head 4fe6a0a1; git diff --stat 4fe6a0a1..HEAD excluding qa and docs is empty).
probe.js / ctl.js : fake-DOM probes of the real widget (run with VCW=<bound apps/widget/src/vc-widget.js>); outputs probe-c10.out, ctl-key-mode.out.
  probe: manual mount that ignores cfg.ok -> window with input and Send disabled, status empty, fetches 0, NO greeting text in the log (ctl shows key mode does draw it).
  probe: a visible 403 on a chat turn -> "Please sign in again"; a network failure -> "Could not get a reply".
mut-d-request.txt : widget request.test.js with TOKEN_REFRESH_MS 60000 -> 30000 (copy): fail 4 / pass 35 (baseline base-w-request.txt: pass 39).
mut-e-request.txt : a second retry after a VC 401 (copy): fail 1 / pass 38.
mut-f.txt         : docs line 122 "Authorization: Bearer <token>" -> "Basic <token>" (copy); partners, partner-voice, main, host-proxy-contract tests: 257 pass, 0 fail (SURVIVES).
