'use strict';
// A reference host-side proxy for the Virtual Counsellor signed-in chat routes: copy this one file into the host site's own server code (it is not packaged or served by VC).
//
// The widget's signed-in mode (data-vc-manual + VCWidget.init({ authenticated: true, basePath })) calls TWELVE routes on the HOST's own origin (a thirteenth, POST /arrival/arm, is called by the widget on a test site's switch), with the host's session cookie.
// This handler answers them: it takes the student from the HOST's own session (never from anything the browser sends), builds the upstream request from nothing,
// attaches the partner SERVER key, and forwards to the VC API under /v1/students/{id}/chat/... . The server key lives only here, on the host's server.
//
// Plain CommonJS, no dependency, Node 18+ (global fetch, AbortController, TextDecoder). Two ways to use it:
//   const proxy = createVcHostProxy({ vcBaseUrl, serverKey, basePath, allowedOrigins, getSession });   // proxy.handle(request) -> { status, headers, body }
//   http.createServer(nodeHandler(proxy))                                                              // or mount nodeHandler(proxy) BEFORE any body parser
// getSession(request) returns { studentId, age?, guardianConsent? } from the host's own session, or null when nobody is signed in. `age` must come from the host's verified
// record of the student, never from a value the student can edit; leave age and guardianConsent out when unknown (VC then treats the student as a minor).

const ROUTES = Object.freeze([
  Object.freeze({ id: 'R1', method: 'GET', path: '/threads' }),
  Object.freeze({ id: 'R2', method: 'POST', path: '/threads' }),
  Object.freeze({ id: 'R3', method: 'GET', path: '/threads/{tid}' }),
  Object.freeze({ id: 'R4', method: 'POST', path: '/threads/{tid}/turns' }),
  Object.freeze({ id: 'R5', method: 'GET', path: '/profile' }),
  Object.freeze({ id: 'R6', method: 'POST', path: '/profile/facts/{fid}/decision' }),
  Object.freeze({ id: 'R7', method: 'POST', path: '/voice/session' }),
  // Side-by-side: the student pressed the switch to the other site; the note left for them may then open by itself. The body is always {}.
  Object.freeze({ id: 'R8', method: 'POST', path: '/arrival/arm' }),
  // The student's own application draft: list, save, read one, bring an earlier version back, delete.
  Object.freeze({ id: 'R9', method: 'GET', path: '/drafts' }),
  Object.freeze({ id: 'R10', method: 'POST', path: '/drafts' }),
  Object.freeze({ id: 'R11', method: 'GET', path: '/drafts/{did}' }),
  Object.freeze({ id: 'R12', method: 'POST', path: '/drafts/{did}/restore' }),
  Object.freeze({ id: 'R13', method: 'POST', path: '/drafts/{did}/delete' }),
]);

const DEFAULT_TIMEOUT_MS = Object.freeze({ session: 5000, turn: 110000, other: 15000 });
const MAX_REQUEST_BODY_BYTES = 65536;
const MAX_UPSTREAM_BODY_BYTES = 2 * 1024 * 1024;
// Side-by-side: the open page the widget read (a JSON object); the API validates it strictly, this only bounds it.
const MAX_PAGE_JSON_CHARS = 4000;

const ID = '[A-Za-z0-9_-]{1,128}';
const MATCHERS = [
  { route: ROUTES[0], re: /^\/threads$/ },
  { route: ROUTES[1], re: /^\/threads$/ },
  { route: ROUTES[2], re: new RegExp('^/threads/(' + ID + ')$') },
  { route: ROUTES[3], re: new RegExp('^/threads/(' + ID + ')/turns$') },
  { route: ROUTES[4], re: /^\/profile$/ },
  { route: ROUTES[5], re: new RegExp('^/profile/facts/(' + ID + ')/decision$') },
  { route: ROUTES[6], re: /^\/voice\/session$/ },
  { route: ROUTES[7], re: /^\/arrival\/arm$/ },
  { route: ROUTES[8], re: /^\/drafts$/ },
  { route: ROUTES[9], re: /^\/drafts$/ },
  { route: ROUTES[10], re: new RegExp('^/drafts/(' + ID + ')$') },
  { route: ROUTES[11], re: new RegExp('^/drafts/(' + ID + ')/restore$') },
  { route: ROUTES[12], re: new RegExp('^/drafts/(' + ID + ')/delete$') },
];

const STUDENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SERVER_KEY_RE = /^vck_srv_[a-z0-9-]{2,32}_[A-Za-z0-9_-]{43}$/;
const CURSOR_QUERY_RE = /^cursor=([A-Za-z0-9_-]{1,1024})$/;
const THREAD_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const RETRY_AFTER_RE = /^[0-9]{1,6}$/;
const ACTIONS = ['confirm', 'correct', 'erase', 'reject'];
const HOSTNAME_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

class VcHostProxyConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VcHostProxyConfigError';
  }
}

function bad(what) {
  throw new VcHostProxyConfigError('createVcHostProxy: ' + what);
}

/** An origin, exactly as a browser spells it: https, or http for a loopback host only; no path, user, query, wildcard or case difference. */
function checkOrigin(value, what) {
  if (typeof value !== 'string') bad(what + ' must be a string');
  let u;
  try {
    u = new URL(value);
  } catch (e) {
    return bad(what + ' is not a valid origin');
  }
  const loopback = LOOPBACK.indexOf(u.hostname) !== -1;
  const okScheme = u.protocol === 'https:' || (u.protocol === 'http:' && loopback);
  if (!okScheme || u.origin !== value || !(loopback || HOSTNAME_RE.test(u.hostname))) bad(what + ' must be an https origin (http only for localhost)');
  return u.origin;
}

function checkBasePath(value) {
  if (typeof value !== 'string' || value.charAt(0) !== '/') bad('basePath must be a path starting with /');
  const trimmed = value.charAt(value.length - 1) === '/' ? value.slice(0, -1) : value;
  if (trimmed === '') bad('basePath must not be the root');
  const segments = trimmed.slice(1).split('/');
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (!/^[A-Za-z0-9_.-]+$/.test(s) || s === '.' || s === '..') bad('basePath must be plain path segments');
  }
  return trimmed;
}

function checkTimeouts(value) {
  const out = { session: DEFAULT_TIMEOUT_MS.session, turn: DEFAULT_TIMEOUT_MS.turn, other: DEFAULT_TIMEOUT_MS.other };
  if (value === undefined) return out;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) bad('timeoutMs must be an object');
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'session' && k !== 'turn' && k !== 'other') bad('timeoutMs has an unknown field');
    const v = value[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) bad('timeoutMs values must be positive numbers');
    out[k] = v;
  }
  return out;
}

function plain(status, extra) {
  const headers = { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' };
  if (extra) headers['retry-after'] = extra;
  return { status: status, headers: headers };
}
function refusal(status, code) {
  const r = plain(status);
  r.body = JSON.stringify({ error: code });
  return r;
}

/** Header lookup that cannot be fooled by case or repetition: every spelling of the name is collected. */
function headerValues(headers, name) {
  const out = [];
  if (!headers || typeof headers !== 'object') return out;
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() !== name) continue;
    const v = headers[keys[i]];
    if (v === undefined) continue;
    if (Array.isArray(v)) for (let j = 0; j < v.length; j++) out.push(v[j]);
    else out.push(v);
  }
  return out;
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function has(o, k) {
  return Object.prototype.hasOwnProperty.call(o, k);
}
function str(v, min, max) {
  return typeof v === 'string' && v.length >= min && v.length <= max;
}

/** Parse a request body to a plain object, or null when it is not one. `allowEmpty` treats an empty body as {}. */
function parseObject(raw, allowEmpty) {
  if (raw === '') return allowEmpty ? {} : null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  return isObject(v) ? v : null;
}

/** A page fits when it is at most MAX_PAGE_JSON_CHARS as JSON; a page too deep to measure does not fit (the turn is still sent without it). */
function pageFits(page) {
  try {
    return JSON.stringify(page).length <= MAX_PAGE_JSON_CHARS;
  } catch (e) {
    return false;
  }
}

/** Rows of exactly the named short texts, cut down to them; null when one row does not fit. The API checks the names and the limits of each line. */
function textRows(v, names, max) {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const row = {};
    for (let j = 0; j < names.length; j++) {
      if (!isObject(v[i]) || !has(v[i], names[j]) || !str(v[i][names[j]], 1, 2000)) return null;
      row[names[j]] = v[i][names[j]];
    }
    out.push(row);
  }
  return out;
}
function count(v, min) {
  return Number.isInteger(v) && v >= min && v <= 1000000;
}

/** The upstream body for each POST route, cut down to the allow-listed fields; null when the browser's body is invalid. */
function buildBody(route, raw) {
  const empty = route.id === 'R2' || route.id === 'R8' || route.id === 'R13';
  const o = parseObject(raw, empty);
  if (o === null) return null;
  if (empty) return {};
  if (route.id === 'R10') {
    const lines = has(o, 'lines') ? textRows(o.lines, ['key', 'value'], 40) : null;
    const documents = has(o, 'documents') ? textRows(o.documents, ['name', 'status'], 40) : null;
    if (lines === null || documents === null || !has(o, 'revision') || !count(o.revision, 0)) return null;
    const b = { revision: o.revision, lines: lines, documents: documents };
    if (has(o, 'draftId')) {
      if (typeof o.draftId !== 'string' || !THREAD_ID_RE.test(o.draftId)) return null;
      b.draftId = o.draftId;
    }
    // The mark of the student the sheet was opened for, as GET /drafts gave it. The API refuses a sheet that carries another student's mark.
    if (has(o, 'owner')) {
      if (typeof o.owner !== 'string' || !/^[a-f0-9]{32}$/.test(o.owner)) return null;
      b.owner = o.owner;
    }
    return b;
  }
  if (route.id === 'R12') return has(o, 'revision') && count(o.revision, 1) && has(o, 'version') && count(o.version, 1) ? { revision: o.revision, version: o.version } : null;
  if (route.id === 'R4') {
    if (!has(o, 'text') || !str(o.text, 1, 4000)) return null;
    const b = { text: o.text };
    if (has(o, 'clientTurnId')) {
      if (!str(o.clientTurnId, 1, 128)) return null;
      b.clientTurnId = o.clientTurnId;
    }
    // D-177 F1: the guest chat id of this tab; only a value of the server's own id format goes upstream, anything else is dropped (the turn is still sent).
    if (has(o, 'guestChatId') && typeof o.guestChatId === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(o.guestChatId)) b.guestChatId = o.guestChatId;
    // Side-by-side: what the widget read from the open page, and the flag of the one automatic turn after it. A page is passed only as a plain object of
    // at most 4000 characters as JSON; the flag only when it is exactly true. Anything else is dropped and the turn is still sent.
    if (has(o, 'page') && isObject(o.page) && pageFits(o.page)) b.page = o.page;
    if (has(o, 'outcome') && o.outcome === true) b.outcome = true;
    return b;
  }
  if (route.id === 'R6') {
    if (!has(o, 'action') || ACTIONS.indexOf(o.action) === -1) return null;
    const b = { action: o.action };
    const limits = { value: 1000, candidateId: 128, expectedVersion: 128, threadId: 128 };
    const names = Object.keys(limits);
    for (let i = 0; i < names.length; i++) {
      const n = names[i];
      if (!has(o, n)) continue;
      if (!str(o[n], 1, limits[n])) return null;
      b[n] = o[n];
    }
    return b;
  }
  // R7: the threadId rides in the browser's body, the upstream call has none.
  if (!has(o, 'threadId') || typeof o.threadId !== 'string' || !THREAD_ID_RE.test(o.threadId)) return null;
  return { threadId: o.threadId };
}

function createVcHostProxy(opts) {
  if (!isObject(opts)) bad('options must be an object');
  const key = opts.serverKey;
  if (typeof key === 'string') {
    if (!SERVER_KEY_RE.test(key)) bad('serverKey must be a partner SERVER key (vck_srv_...), not a page key');
  } else if (typeof key !== 'function') {
    bad('serverKey must be a server key string or a function returning one');
  }
  if (typeof opts.vcBaseUrl !== 'string') bad('vcBaseUrl must be a string');
  // One optional trailing slash is allowed; anything else after the origin (path, query, user, port spelled out, case) is refused.
  const vcOrigin = checkOrigin(opts.vcBaseUrl.charAt(opts.vcBaseUrl.length - 1) === '/' ? opts.vcBaseUrl.slice(0, -1) : opts.vcBaseUrl, 'vcBaseUrl');
  if (!Array.isArray(opts.allowedOrigins) || opts.allowedOrigins.length === 0) bad('allowedOrigins must be a non-empty list of origins');
  const allowed = opts.allowedOrigins.map(function (o) {
    return checkOrigin(o, 'allowedOrigins entry');
  });
  const basePath = checkBasePath(opts.basePath);
  if (typeof opts.getSession !== 'function') bad('getSession must be a function');
  const doFetch = opts.fetch === undefined ? globalThis.fetch : opts.fetch;
  if (typeof doFetch !== 'function') bad('fetch must be a function');
  if (opts.log !== undefined && typeof opts.log !== 'function') bad('log must be a function');
  const timeouts = checkTimeouts(opts.timeoutMs);
  const getSession = opts.getSession;
  const logSink = opts.log;

  function emit(event, route, status, upstreamStatus) {
    if (!logSink) return;
    const line = { event: event, status: status };
    if (route) line.route = route.id;
    if (upstreamStatus !== undefined) line.upstreamStatus = upstreamStatus;
    try {
      const r = logSink(line);
      if (r && typeof r.then === 'function') r.then(undefined, function () {});
    } catch (e) {
      /* a failing log sink never changes an answer */
    }
  }
  function refuse(route, status, code) {
    emit('refused', route, status);
    return refusal(status, code);
  }

  /** Race `work` against the timer; the timer is always cleared, and a timeout aborts the upstream call. */
  function within(ms, ctl, work) {
    let timer;
    const limit = new Promise(function (_resolve, reject) {
      timer = setTimeout(function () {
        if (ctl) ctl.abort();
        reject(new Error('timeout'));
      }, ms);
    });
    return Promise.race([work, limit]).then(
      function (v) {
        clearTimeout(timer);
        return v;
      },
      function (e) {
        clearTimeout(timer);
        throw e;
      },
    );
  }

  async function readUpstream(res, state) {
    if (!res.body || typeof res.body.getReader !== 'function') {
      const t = await res.text();
      if (typeof t !== 'string' || t.length > MAX_UPSTREAM_BODY_BYTES) throw new Error('too large');
      return t;
    }
    const reader = res.body.getReader();
    state.reader = reader;
    const parts = [];
    let total = 0;
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      total += r.value.length;
      if (total > MAX_UPSTREAM_BODY_BYTES) throw new Error('too large');
      parts.push(r.value);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (let i = 0; i < parts.length; i++) {
      all.set(parts[i], at);
      at += parts[i].length;
    }
    return new TextDecoder('utf-8').decode(all);
  }

  async function resolveKey() {
    const k = typeof key === 'function' ? await within(timeouts.session, null, Promise.resolve().then(function () { return key(); })) : key;
    if (typeof k !== 'string' || !SERVER_KEY_RE.test(k)) throw new Error('bad key');
    return k;
  }

  async function handleInner(req) {
    // 1. the route table: only the routes above under basePath, nothing else
    const url = req && typeof req.url === 'string' ? req.url : '';
    const method = req && typeof req.method === 'string' ? req.method : '';
    let rest = null;
    if (url.indexOf(basePath) === 0) rest = url.slice(basePath.length);
    if (rest === null || (rest !== '' && rest.charAt(0) !== '/' && rest.charAt(0) !== '?')) return refuse(undefined, 404, 'not_found');
    const q = rest.indexOf('?');
    const pathPart = q === -1 ? rest : rest.slice(0, q);
    const query = q === -1 ? null : rest.slice(q + 1);
    let route = null;
    let params = null;
    for (let i = 0; i < MATCHERS.length; i++) {
      const m = MATCHERS[i];
      if (m.route.method !== method) continue;
      const r = m.re.exec(pathPart);
      if (r) {
        route = m.route;
        params = r;
        break;
      }
    }
    if (!route) return refuse(undefined, 404, 'not_found');
    const isPost = route.method === 'POST';

    // 2. the Origin header: a foreign page cannot even learn whether the visitor is signed in
    const origins = headerValues(req.headers, 'origin');
    if (origins.length === 0) {
      if (isPost) return refuse(route, 403, 'forbidden_origin');
    } else if (origins.length !== 1 || typeof origins[0] !== 'string' || allowed.indexOf(origins[0]) === -1) {
      return refuse(route, 403, 'forbidden_origin');
    }

    // 3. the host session decides who the student is
    let student;
    try {
      student = await within(timeouts.session, null, Promise.resolve().then(function () { return getSession(req); }));
    } catch (e) {
      emit('session_failed', route, 401);
      return refusal(401, 'unauthorized');
    }
    if (!isObject(student) || typeof student.studentId !== 'string' || !STUDENT_ID_RE.test(student.studentId)) return refuse(route, 401, 'unauthorized');
    const studentId = student.studentId;
    const age = student.age;
    const knownAge = typeof age === 'number' && Number.isInteger(age) && age >= 0 && age <= 120;
    const consent = student.guardianConsent === true;

    // 4. media type, 5. body size, 6. field checks
    let upstreamBody;
    if (isPost) {
      const cts = headerValues(req.headers, 'content-type');
      if (cts.length !== 1 || typeof cts[0] !== 'string' || cts[0].split(';')[0].trim().toLowerCase() !== 'application/json') return refuse(route, 415, 'unsupported_media_type');
      let raw;
      try {
        raw = await req.readBody(MAX_REQUEST_BODY_BYTES);
      } catch (e) {
        const tooBig = e && (e.code === 'body_too_large' || e.name === 'BodyTooLargeError');
        return tooBig ? refuse(route, 413, 'body_too_large') : refuse(route, 400, 'invalid_request');
      }
      if (typeof raw !== 'string') return refuse(route, 400, 'invalid_request');
      if (Buffer.byteLength(raw) > MAX_REQUEST_BODY_BYTES) return refuse(route, 413, 'body_too_large');
      if (query !== null) return refuse(route, 400, 'invalid_request');
      upstreamBody = buildBody(route, raw);
      if (upstreamBody === null) return refuse(route, 400, 'invalid_request');
    } else if (query !== null && !(route.id === 'R5' && CURSOR_QUERY_RE.test(query))) {
      return refuse(route, 400, 'invalid_request');
    }

    // upstream URL: built only from the configured origin, the session's student and ids that passed the route table
    const base = vcOrigin + '/v1/students/' + encodeURIComponent(studentId) + '/chat';
    let target;
    let sendBody;
    const requestedThread = route.id === 'R7' ? upstreamBody.threadId : undefined;
    if (route.id === 'R1' || route.id === 'R2') target = base + '/threads';
    else if (route.id === 'R3') target = base + '/threads/' + params[1];
    else if (route.id === 'R4') target = base + '/threads/' + params[1] + '/turns';
    else if (route.id === 'R5') target = base + '/profile' + (query === null ? '' : '?' + query);
    else if (route.id === 'R6') target = base + '/profile/facts/' + params[1] + '/decision';
    else if (route.id === 'R8') target = base + '/arrival/arm';
    else if (route.id === 'R9' || route.id === 'R10') target = base + '/drafts';
    else if (route.id === 'R11') target = base + '/drafts/' + params[1];
    else if (route.id === 'R12') target = base + '/drafts/' + params[1] + '/restore';
    else if (route.id === 'R13') target = base + '/drafts/' + params[1] + '/delete';
    else target = base + '/threads/' + requestedThread + '/voice/sessions';
    if (isPost && route.id !== 'R7') sendBody = JSON.stringify(upstreamBody);

    // 7. the server key, read for each request so a rotation takes effect
    let serverKey;
    try {
      serverKey = await resolveKey();
    } catch (e) {
      emit('upstream_failed', route, 502);
      return refusal(502, 'upstream_unavailable');
    }
    const headers = { accept: 'application/json', authorization: 'Bearer ' + serverKey, 'x-vc-student-id': studentId };
    if (knownAge) headers['x-vc-student-age'] = String(age);
    if (consent) headers['x-vc-guardian-consent'] = 'true';
    if (sendBody !== undefined) headers['content-type'] = 'application/json';

    // 8. the one upstream call: no redirect, no cookies, one attempt, a hard time limit over the whole answer
    const ctl = new AbortController();
    const state = { reader: null };
    let status;
    let text;
    let retryAfter;
    try {
      const got = await within(route.id === 'R4' ? timeouts.turn : timeouts.other, ctl, (async function () {
        const res = await doFetch(target, { method: route.method, headers: headers, body: sendBody, redirect: 'error', credentials: 'omit', signal: ctl.signal });
        const t = await readUpstream(res, state);
        return { status: res.status, text: t, retryAfter: res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : null };
      })());
      status = got.status;
      text = got.text;
      retryAfter = got.retryAfter;
    } catch (e) {
      if (state.reader) state.reader.cancel().catch(function () {});
      emit('upstream_failed', route, 502);
      return refusal(502, 'upstream_unavailable');
    }
    if (typeof status !== 'number' || !Number.isInteger(status) || status < 200 || status > 599 || (status >= 300 && status < 400)) {
      emit('upstream_failed', route, 502);
      return refusal(502, 'upstream_unavailable');
    }
    if (status === 401) {
      emit('vc_key_rejected', route, 502, 401);
      return refusal(502, 'upstream_unavailable');
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      parsed = null;
    }
    const secret = serverKey.slice(-43);
    if (!isObject(parsed) || text.indexOf(secret) !== -1 || JSON.stringify(parsed).indexOf(secret) !== -1) {
      emit('upstream_failed', route, 502);
      return refusal(502, 'upstream_unavailable');
    }
    let out = text;
    if (route.id === 'R7' && status >= 200 && status < 300) {
      out = JSON.stringify(Object.assign({}, parsed, { threadId: requestedThread }));
    }
    const result = plain(status, typeof retryAfter === 'string' && RETRY_AFTER_RE.test(retryAfter) ? retryAfter : undefined);
    result.body = out;
    emit('forwarded', route, status, status);
    return result;
  }

  async function handle(req) {
    try {
      return await handleInner(req);
    } catch (e) {
      emit('upstream_failed', undefined, 502);
      return refusal(502, 'upstream_unavailable');
    }
  }
  return Object.freeze({ handle: handle });
}

/** Adapt a proxy to node:http: (req, res) => answer. Mount it before any body parser, since it reads the request stream itself. */
function nodeHandler(proxy) {
  function readBody(req, limit) {
    return new Promise(function (resolve, reject) {
      if (req.readableEnded || req.destroyed || req.readable === false) {
        reject(new Error('request stream already consumed'));
        return;
      }
      const declared = Number(req.headers && req.headers['content-length']);
      if (Number.isFinite(declared) && declared > limit) {
        reject(Object.assign(new Error('body too large'), { name: 'BodyTooLargeError', code: 'body_too_large' }));
        req.resume();
        return;
      }
      const chunks = [];
      let total = 0;
      function onData(c) {
        total += c.length;
        if (total > limit) {
          req.removeListener('data', onData);
          req.removeListener('end', onEnd);
          req.removeListener('error', onError);
          req.resume();
          reject(Object.assign(new Error('body too large'), { name: 'BodyTooLargeError', code: 'body_too_large' }));
          return;
        }
        chunks.push(c);
      }
      function onEnd() {
        req.removeListener('error', onError);
        resolve(Buffer.concat(chunks).toString('utf8'));
      }
      function onError(e) {
        req.removeListener('data', onData);
        req.removeListener('end', onEnd);
        reject(e);
      }
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('error', onError);
    });
  }
  return async function vcHostProxyHandler(req, res) {
    let out;
    try {
      out = await proxy.handle({
        method: req.method,
        // Mounted on a path, Express and Connect strip the mount path from req.url and keep the whole request path in req.originalUrl (set from the same request line as req.url, never from a header).
        url: typeof req.originalUrl === 'string' && req.originalUrl !== '' ? req.originalUrl : req.url,
        headers: req.headers,
        nodeRequest: req,
        readBody: function (limit) {
          return readBody(req, limit);
        },
      });
    } catch (e) {
      out = refusal(502, 'upstream_unavailable');
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    res.statusCode = out.status;
    const names = Object.keys(out.headers);
    for (let i = 0; i < names.length; i++) res.setHeader(names[i], out.headers[names[i]]);
    res.end(out.body);
  };
}

module.exports = { createVcHostProxy, nodeHandler, VcHostProxyConfigError, ROUTES, DEFAULT_TIMEOUT_MS, MAX_REQUEST_BODY_BYTES, MAX_UPSTREAM_BODY_BYTES };
