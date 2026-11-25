# Gate: reply to the deploy vendor's 25 Nov mail (outward-facing, needs the owner's yes)
Opened: 2026-11-25T12:11:39+05:30 (maker tick; time read from the shell)
Thread: "Request to make a new repo live" (Gmail thread 1a19c67d6eda2640). Their message 1a2115b014de5c7d, 2026-11-25 11:48 IST.
Blocks: the M1 deploy (D-150).

## What their mail said
- The repo was launched as Cloud Run service `vidysea-prod-vc`.
- The service is failing; the error log is attached.
- They asked how they can help, and asked that replies drop the support id so no new ticket opens.

## What we validated (25 Nov)
- The service address serves only the Cloud Run placeholder, 200 on every path: no VC revision ever started.
- Their log shows revision 00003 was built from a7cb4e90 (12 Nov), not 3d2b0713, and that almost all settings are empty.
- The app stops at the first required one, `VC_KB_ANON_API_KEY`.
- The minimum list was measured offline. With the 12 Nov settings file loaded, the app starts, except that `VC_API_PORT` must not be set: the image maps Cloud Run's port itself (Dockerfile line 32).

## Draft (short form the owner asked for, plain text, no links)
Hi team,

Thanks for the log. The service is not running yet: vidysea-prod-vc shows only the Cloud Run placeholder page. Your log shows two reasons:

1. It was built from an old commit (a7cb4e90). Please rebuild from the main branch, latest commit 3d2b0713.
2. Only 2 settings have values. Please load all values from the .env file we sent on 12 Nov, except VC_API_PORT (do not set it; Cloud Run sets the port).

If it still fails, the log names the missing setting. Please send us that line, and the service address once it is up.

Regards,
Umesh

## Answer format
"send" (as is) or the changes, in chat. Sending is an outward action: the maker sends only on the owner's yes, and appends `Answered:` here first.

Answered: 2026-11-25 ~12:30 IST, owner in chat: reply now, keep it short. Say the address they sent does not work. Ask them to open an address themselves before sending it. Say why it is not running. Ask why it is still not live, since the .env and the rest were already given. Re-probed 12:29 IST, just before sending: the four paths (/, /health, /ready, /v1/partner/openapi.json) give the same 4110-byte Cloud Run placeholder page, "Placeholder | Cloud Run". Sent text, reply-all to their 11:48 message:

> Hi team,
>
> The address you shared for vidysea-prod-vc does not open our app. Every page, including /health, shows only the Google Cloud Run placeholder page (checked again at 12:29 today). Before you send us an address, please open it yourself first. That one-minute check shows right away whether the app is running.
>
> Your error log shows why it is not running:
> 1. It was built from commit a7cb4e90. Please rebuild from the main branch, latest commit 3d2b0713, as in our mail this morning.
> 2. Almost all settings are empty, so the app stops at startup. Please load all values from the .env file we sent on 12 Nov, except VC_API_PORT. Do not set that one; Cloud Run sets the port.
>
> We shared the Dockerfile and the .env file on 12 Nov, so you have everything needed. What is still stopping the deploy? Please reply with the reason and the date it will be live.
>
> When it is up, please open the address and check that it shows our app, then send us the address and the revision name. If it still fails, send us the log line that names the missing setting.
>
> Regards,
> Umesh
