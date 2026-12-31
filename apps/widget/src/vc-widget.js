/*! vc-widget v1.3.0 - embeddable Virtual Counsellor chat (partner-chatbot, D-111; floater, vc-admin-control S7; layout, T-068; theme, page layout and memory picture, T-073).
 * One script tag, no dependencies, no build step. Renders a floating bubble inside a shadow DOM.
 *   <script src=".../widget/vc-widget.v1.js" data-vc-key="vck_..." defer></script>   key mode
 *   <script src=".../widget/vc-widget.v1.js" data-vc-proxy="/api/vc" defer></script> proxy mode
 * Options: data-vc-key, data-vc-api, data-vc-proxy, data-vc-title, data-vc-color, data-vc-voice ("on" adds a mic button and a Chat|Voice toggle), data-vc-voice-proxy (same-origin mint path), data-vc-site (site id for the pop-out window), data-vc-signin-url (host sign-in path for the guest Sign in button).
 * Theme and layout: data-vc-theme ("light" default, "dark", or "auto" to follow the system setting through one CSS media query) and data-vc-layout ("float" default, or "page" to fill the page: open from the start, no bubble, no Close, no drag or resize). Anything else falls back to the default with one console warning.
 * The panel floats: drag it by the header, resize it from the bottom-right corner, or pop it out into its own window.
 * Look: Vidysea navy by default (data-vc-color overrides the header and buttons; the launcher is the Vidysea logo on white); font stacks only, so nothing is fetched.
 * Safety: model text is only ever written with textContent; links are limited to http/https; no conversation text is stored
 * (no localStorage or IndexedDB); the conversation lives in memory only. The one exception is a random chat id (no text) in this tab's
 * sessionStorage under the key "vc-guest-chat", so a guest chat can follow the visitor into the account on sign-in (D-177). A second key, "vc-reopen", holds
 * a time stamp (no text) for at most 2 minutes: an Open on a card that loads a page of the same site leaves it, and the next page's chat box opens by itself.
 * A third, "vc-guest-crisis", holds "1" once a crisis reply was shown in the tab: the chat is then never read back in that tab.
 * A fourth, "vc-outcome", is written only when the chat itself opens the site's search on another page: a time stamp, that search address and the id of
 * this chat, for at most 2 minutes, taken out by the next page before anything else. It lets one turn say what the page shows.
 * Side by side (22 Dec 2026): on the two test sites the chat sits beside the site's own pages. It reads what an open search, compare or shortlist page
 * shows (names, places, ranks, the search words and filters; never a form field, an id or a link) and sends that with a question, never stores it.
 * data-vc-side-by-side="off" turns all of this off for a page; on every other site it is off always.
 * One cookie is written, on the two test sites only: the press on "Switch to Vidysea" leaves "vc_switch", a random one-time code, for five minutes, and the
 * signed-in chat on Vidysea takes it out. Apart from it one cookie is read, at one moment: the dev site's own login, when a signed-in student confirms Save on a programme card (D-178).
 */
(function (root) {
  "use strict";

  var VERSION = "1.3.0";
  var TURN_PATH = "/v1/public/chat/turns";
  var HELP = "Tele-MANAS 14416 (24x7) · Emergency 112";
  var FOOTER_TOP = "AI assists. The student decides. Not a substitute for a counsellor.";
  var FOOTER_HELP = "In distress? " + HELP;
  var FOOTER = FOOTER_TOP + "\n" + FOOTER_HELP; // the two footer lines; both are always on screen (D-110)
  var UNAVAILABLE_TEXT = "Chat unavailable right now. Please try again later.";
  var CONSENT_TEXT = "Your past chats and saved memory need a parent or guardian's consent on this site. Until your parent or guardian gives consent here, I can't answer your questions."; // 403 consent_required on the list, profile or a decision
  var GREETING_TITLE = "Hi, I am the Virtual Counsellor.";
  // 1 Dec (Umesh): a short "Hi" beside the launcher so a visitor notices the chat. Once per page load, never stored.
  // Plain words for a fact key on the memory card and in "What I remember" ("preferred_country" reads "target country"); the same names as factLabel
  // in packages/schemas/src/student-api.ts. A key that is not listed reads as its own words ("career_goal" is "career goal").
  var KEY_LABELS = { "preferred country": "target country", "preferred course": "course", "budget inr": "budget", "intended major": "subject you want to study", major: "subject you want to study",
    "intended degree": "degree you want", degree: "degree you want", extracurricular: "activity outside class", extracurriculars: "activities outside class",
    "target university": "university you like", "target universities": "university you like", "preferred university": "university you like",
    "target exam": "exam you plan to take", "target exams": "exam you plan to take", "entrance exam": "exam you plan to take", "target intake": "intake" };
  function plainKey(k) { var words = String(k).replace(/[-_.\s]+/g, " ").trim(); return Object.prototype.hasOwnProperty.call(KEY_LABELS, words.toLowerCase()) ? KEY_LABELS[words.toLowerCase()] : words; }
  function factName(k) { var words = plainKey(k); return words.charAt(0).toUpperCase() + words.slice(1); }
  // A typed yes or no, in the words the chat API also takes (confirmationAnswer in apps/api/src/chat.ts); "unsure" for maybe.
  function yesNo(text) {
    var t = String(text).trim().toLowerCase().replace(/[.!?\u0964]+$/, "").replace(/[,\s]+/g, " ").trim();
    if (/^(?:yes(?: please)?|yeah|yep|confirm|(?:yes )?(?:please )?save (?:it|this)(?: please)?|(?:ji )?(?:haan|han|ha)(?: ji)?(?: (?:save )?kar (?:do|dijiye|dena))?|save kar (?:do|dijiye)|(?:जी )?(?:हाँ|हां)(?: जी)?(?: (?:सेव )?कर (?:दो|दीजिए))?|सेव कर (?:दो|दीजिए))$/.test(t)) return "confirm";
    if (/^(?:no(?: thanks| thank you)?|nope|reject|(?:no )?(?:do not|don't|dont) save(?: (?:it|this))?|(?:ji )?(?:nahi|nahin)(?: ji)?|(?:nahi |nahin )?(?:save )?mat karo|(?:जी )?(?:नहीं|नही)(?: जी)?|ना|(?:नहीं )?(?:सेव )?मत करो)$/.test(t)) return "reject";
    return /^(?:maybe|perhaps|not sure)$/.test(t) ? "unsure" : "";
  }
  var NUDGE_TEXT = "Hi! Have a question about careers, courses or colleges? Ask me.";
  var GREETING_BODY = "Ask me about careers, courses and colleges. I am an AI and can make mistakes, so please check important facts with a counsellor.";
  var GREETING = GREETING_TITLE + "\n" + GREETING_BODY;
  // 28 Dec (stitch, Home): starter questions under the welcome, by site. Each one is only a question the student may ask; pressing one asks it as typed text.
  var STARTERS = {
    pl: { en: ["Which careers suit my interests?", "What can I study after Class 10?", "How do I choose my subjects?", "How do I prepare for entrance exams?"],
      hi: ["मेरी रुचि के हिसाब से कौन से करियर ठीक रहेंगे?", "10वीं के बाद क्या-क्या पढ़ा जा सकता है?", "मैं अपने विषय कैसे चुनूँ?", "प्रवेश परीक्षा की तैयारी कैसे करूँ?"] },
    vy: { en: ["Which countries are good for my course?", "How do I shortlist universities?", "What do I need to apply abroad?", "How much does it cost to study abroad?"],
      hi: ["मेरे कोर्स के लिए कौन से देश अच्छे हैं?", "यूनिवर्सिटी की शॉर्टलिस्ट कैसे बनाऊँ?", "विदेश में आवेदन के लिए क्या चाहिए?", "विदेश में पढ़ाई का खर्च कितना आता है?"] },
    any: { en: ["Which careers suit my interests?", "Which course should I take after school?", "How do I choose a college?"],
      hi: ["मेरी रुचि के हिसाब से कौन से करियर ठीक रहेंगे?", "स्कूल के बाद मुझे कौन सा कोर्स लेना चाहिए?", "कॉलेज कैसे चुनूँ?"] }
  };
  var STARTERS_LABEL = { en: "Try asking", hi: "आप यह पूछ सकते हैं" };
  function starterChoices(origin, hindi) {
    var site = origin === PATHLYNKS_SITE ? "pl" : origin === VIDYSEA_SITE ? "vy" : "any";
    return STARTERS[site][hindi ? "hi" : "en"];
  }
  var LOOKING_TEXT = "Looking for a sourced answer...", WAIT_TEXT = "One moment...", SLOW_MS = 1500, SLOW_TEXTS = { en: "Still working on your answer. Thank you for waiting.", "hi-Latn": "Aapka jawab abhi taiyaar ho raha hai. Intezaar ke liye shukriya.", hi: "आपका जवाब अभी तैयार हो रहा है। इंतज़ार के लिए धन्यवाद।" }; // the words beside the typing dots
  // 28 Dec (T-048): the controls, notices and errors of the chat in English and Hindi. The page language (<html lang>) or a student writing Devanagari picks Hindi;
  // a student writing Hinglish keeps the English controls. No word names the chat's or the student's gender. A test in tests/hindi-chrome.test.js walks both.
  var CHROME_TEXT = {
    en: { greetTitle: GREETING_TITLE, greetBody: GREETING_BODY, nudge: NUDGE_TEXT, footTop: FOOTER_TOP, chats: "Past chats", memory: "What I remember", mode: "Conversation mode", chat: "Chat", voice: "Voice", chatMode: "Chat mode", voiceMode: "Voice mode", pop: "Open in a new window",
      close: "Close chat", openChat: "Open chat", closeChat: "Close chat", log: "Conversation", typing: "The counsellor is typing", message: "Your message", placeholder: "Type your question", send: "Send",
      retry: "Retry", readOnly: "Read-only chat", newChat: "New chat", startNew: "Start new chat", history: "Chat history", yourMemory: "Your memory", dismiss: "Dismiss greeting", mic: "Start voice conversation",
      waiting: "Waiting for a reply...", chatDown: "Chat unavailable.", unavailable: "Chat unavailable right now. Please try again later.",
      tooLong: "Your message is too long. Please shorten it to {n} characters.", tooFast: "You are sending messages too fast. Please wait {n} seconds and try again.", waitSaved: "Many messages in a short time. Your message is saved here and goes by itself in {n} s.", waitAgain: "Many messages in a short time. Please wait {n} s before sending again.",
      network: "Could not reach the service. Check your connection and try again.", tooLong413: "That message is too long. Please shorten it.", wrong: "Something went wrong. Please try again.",
      busy: "Lots of questions at once \u2014 please wait a few seconds and try again.", chatBusy: "The chat is busy right now. Please try again in a moment.", cantVerify: "I couldn't verify this chat. Please check your login and try again.",
      stillWorking: "Still working on your last question. Please wait a few seconds, then press Retry.", stateChanged: "Memory or chat state changed. Review the current choice, then retry your message.",
      signAgain: "Please sign in again. Your question is kept for Retry.", noReply: "Could not get a reply. Your question is kept for Retry.",
      askTitle: "Save to your profile?", askAria: "Save to your profile? {n} {items}", item: "item", items: "items", save: "Save", dontSave: "Don't save", forget: "Forget", correct: "Correct", correctValue: "Correct value for ", changeTo: "change to ",
      nothing: "Nothing saved yet.", otherChat: "Proposed in another chat; open that chat to confirm or reject it.", memChanged: "Memory changed. Please review the current choice and try again.", memFail: "Memory could not be updated. Please review and try again.",
      rejected: "Change rejected; your confirmed preference is kept.", forgotten: "Preference forgotten.", updated: "Saved.", yesNo: "Please reply yes or no to the exact change shown, or use its buttons." },
    hi: { greetTitle: "नमस्ते, मैं वर्चुअल काउंसलर हूँ।", greetBody: "करियर, कोर्स और कॉलेज के बारे में मुझसे पूछिए। मैं एक AI हूँ और मुझसे गलती हो सकती है, इसलिए ज़रूरी बातें किसी काउंसलर से ज़रूर जाँच लीजिए।", nudge: "नमस्ते! करियर, कोर्स या कॉलेज के बारे में कोई सवाल है? मुझसे पूछिए।",
      footTop: "AI मदद करता है, फ़ैसला विद्यार्थी का होता है। यह किसी काउंसलर की जगह नहीं लेता।", chats: "पिछली चैट", memory: "What I remember", /* the feature's own name, kept in English in every text (two engine tests pin it) */ mode: "बातचीत का तरीका", chat: "चैट", voice: "वॉइस", chatMode: "चैट मोड", voiceMode: "वॉइस मोड", pop: "नई विंडो में खोलें",
      close: "चैट बंद करें", openChat: "चैट खोलें", closeChat: "चैट बंद करें", log: "बातचीत", typing: "जवाब लिखा जा रहा है", message: "आपका संदेश", placeholder: "अपना सवाल लिखें", send: "भेजें",
      retry: "दोबारा भेजें", readOnly: "सिर्फ़ पढ़ने के लिए चैट", newChat: "नई चैट", startNew: "नई चैट शुरू करें", history: "चैट का इतिहास", yourMemory: "आपकी सेव की हुई जानकारी", dismiss: "स्वागत संदेश बंद करें", mic: "आवाज़ में बातचीत शुरू करें",
      waiting: "जवाब का इंतज़ार है...", chatDown: "चैट अभी उपलब्ध नहीं है।", unavailable: "चैट अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद फिर कोशिश करें।",
      tooLong: "आपका संदेश बहुत लंबा है। कृपया उसे {n} अक्षरों तक छोटा करें।", waitSaved: "थोड़े समय में बहुत संदेश आ गए। आपका संदेश यहीं सेव है और {n} सेकंड में अपने आप चला जाएगा।", waitAgain: "थोड़े समय में बहुत संदेश आ गए। कृपया {n} सेकंड रुककर फिर भेजिए।", tooFast: "संदेश बहुत तेज़ी से भेजे जा रहे हैं। कृपया {n} सेकंड रुककर फिर कोशिश करें।",
      network: "सेवा से जुड़ा नहीं जा सका। कृपया इंटरनेट देखकर फिर कोशिश करें।", tooLong413: "वह संदेश बहुत लंबा है। कृपया उसे छोटा करें।", wrong: "कुछ गड़बड़ हो गई। कृपया फिर कोशिश करें।",
      busy: "अभी बहुत सवाल आ रहे हैं। कृपया कुछ सेकंड रुककर फिर कोशिश करें।", chatBusy: "चैट अभी व्यस्त है। कृपया थोड़ी देर में फिर कोशिश करें।", cantVerify: "इस चैट की पुष्टि नहीं हो सकी। कृपया अपना लॉगिन देखकर फिर कोशिश करें।",
      stillWorking: "आपके पिछले सवाल पर अभी काम चल रहा है। कृपया कुछ सेकंड रुककर \"दोबारा भेजें\" दबाइए।", stateChanged: "याद की गई जानकारी या चैट बदल गई है। कृपया मौजूदा विकल्प देखिए, फिर अपना संदेश दोबारा भेजिए।",
      signAgain: "कृपया फिर से साइन इन कीजिए। आपका सवाल \"दोबारा भेजें\" के लिए रखा है।", noReply: "जवाब नहीं मिल सका। आपका सवाल \"दोबारा भेजें\" के लिए रखा है।",
      askTitle: "प्रोफ़ाइल में सेव करें?", askAria: "प्रोफ़ाइल में सेव करें? {n} {items}", item: "बात", items: "बातें", save: "सेव करें", dontSave: "सेव न करें", forget: "भूल जाएँ", correct: "सुधारें", correctValue: "सही जानकारी: ", changeTo: "बदलें: ",
      nothing: "अभी कुछ सेव नहीं है।", otherChat: "यह दूसरी चैट में सुझाया गया था। पुष्टि करने या मना करने के लिए वह चैट खोलिए।", memChanged: "सेव की हुई जानकारी बदल गई है। कृपया मौजूदा विकल्प देखकर फिर कोशिश करें।", memFail: "सेव की हुई जानकारी अपडेट नहीं हो सकी। कृपया देखकर फिर कोशिश करें।",
      rejected: "बदलाव नहीं माना गया; आपकी पुष्टि की हुई पसंद बनी रहेगी।", forgotten: "पसंद हटा दी गई।", updated: "सेव हो गया।", yesNo: "कृपया दिखाए गए बदलाव के लिए हाँ या नहीं लिखिए, या उसके बटन दबाइए।" }
  };
  // 28 Dec (T-048): the two standalone "I can't verify" lines the live page check replaces, in every language the engine says them in (MISSING_ASSESSMENT_NAMES_BY_LANG, MISSING_LEARNING_STYLE_BY_LANG).
  var UNVERIFIED_NAMES = ["I can't verify the names of your completed assessments yet.", "Aapke poore hue assessments ke naam abhi pakke taur par nahi dekhe ja sakte.", "आपके पूरे किए गए असेसमेंट के नाम अभी पक्के तौर पर नहीं देखे जा सकते।"];
  var UNVERIFIED_STYLE = ["I can't verify your learning-style result yet.", "Aapke learning style ka result abhi pakke taur par nahi dekha ja sakta.", "आपकी सीखने की शैली का नतीजा अभी पक्के तौर पर नहीं देखा जा सकता।"];
  function chromeFor(lang) { return CHROME_TEXT[isHindi(lang) ? "hi" : "en"]; } // by the page language: for what is drawn once
  var DEFAULT_COLOR = "#0a1e44"; // Vidysea navy
  var DEFAULT_TITLE = "Virtual Counsellor";
  // 24x24 icon paths: a chat bubble (the base of Past chats), a compass (header mark), a chat bubble with lines (Past chats), a bookmark (What I remember).
  var ICON_CHAT = "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z";
  var ICON_GUIDE = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2.2a7.8 7.8 0 1 1 0 15.6 7.8 7.8 0 0 1 0-15.6zm3.6 4.2-2.1 5.1-5.1 2.1 2.1-5.1z";
  var ICON_CHATS = ICON_CHAT + "M6 8v2h12V8zM6 12v2h8v-2z";
  var ICON_SAVED = "M7 3h10a2 2 0 0 1 2 2v16l-7-4-7 4V5a2 2 0 0 1 2-2z";
  var ICON_DRAFT = "M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM13 3.5V9h5.5zM8 12v2h8v-2zM8 16v2h5v-2z"; // a page with lines (My application draft)
  // 1 Dec (Umesh): the launcher shows the Vidysea mark (graduation cap over a globe; the old EnableX launcher's logo, the Vidysea site's
  // public/img/globe-icon.svg), 36x44, as [fill, path] pairs. Drawn inline: nothing is fetched.
  var LOGO_PATHS = [
    ["#08ADEE", "M35.8549 28.9243C32.2891 28.6588 27.111 28.9864 22.6196 31.8158C24.4797 33.2527 26.2974 34.5941 28.1686 35.5265C29.7938 36.3364 31.4149 36.8131 33.0819 36.7637C34.5233 34.4991 35.5007 31.8254 35.8549 28.9243Z"],
    ["#08ADEE", "M31.3274 39.0682C29.9374 38.8593 28.6022 38.3794 27.3194 37.7402C24.957 36.5631 22.6988 34.8053 20.5631 33.143L20.5606 33.141C20.3978 33.0143 20.2357 32.8881 20.0744 32.7628C15.2857 29.0441 9.36836 28.6282 5.43848 28.9279C5.63534 30.5376 6.02402 32.0771 6.57731 33.5157C8.96171 33.1904 12.6376 33.3329 15.9479 35.2833C17.3136 36.0879 18.4762 36.9755 19.5397 37.8259C19.7857 38.0226 20.0244 38.2156 20.2581 38.4047L20.2591 38.4054C21.0511 39.0459 21.7865 39.6405 22.5596 40.1801C23.9656 41.1614 25.4526 41.9273 27.3935 42.2227C28.8492 41.4093 30.1754 40.3408 31.3274 39.0682Z"],
    ["#08ADEE", "M23.8224 43.6254C22.9783 43.2338 22.2011 42.7617 21.4551 42.241C20.6148 41.6545 19.8015 40.9967 18.999 40.3475C18.7735 40.1652 18.549 39.9835 18.3248 39.8043C17.2863 38.9738 16.2154 38.1596 14.9768 37.4299C12.4724 35.9544 9.67522 35.6888 7.65625 35.829C10.3765 40.7393 15.1777 44.0004 20.6468 44.0004C21.7355 44.0004 22.7978 43.8712 23.8224 43.6254Z"],
    ["#033864", "M12.5569 26.4861C12.5569 24.9318 12.6621 23.4227 12.8603 21.9905C12.3712 21.857 11.9072 21.7119 11.4705 21.5572C10.3545 21.1616 9.38662 20.6916 8.62339 20.1621C7.85025 22.071 7.41629 24.1954 7.40967 26.4344C8.98065 26.4298 10.7365 26.5542 12.5596 26.9106C12.5578 26.7695 12.5569 26.628 12.5569 26.4861Z"],
    ["#033864", "M28.7412 26.9189C30.5602 26.56 32.3134 26.4325 33.8838 26.4344C33.8773 24.2243 33.4544 22.126 32.6998 20.2363C31.938 20.7671 30.9718 21.2266 29.8653 21.6085C29.4199 21.7621 28.9462 21.9052 28.4468 22.0362C28.641 23.4548 28.7439 24.9484 28.7439 26.4863C28.7439 26.6309 28.743 26.7751 28.7412 26.9189Z"],
    ["#033864", "M31.6689 18.1228C29.9776 15.229 27.4336 13.039 24.4463 12.0198C25.269 12.8834 25.979 13.9973 26.5597 15.2435C27.1623 16.537 27.6576 18.0315 28.0233 19.6684C28.4583 19.5532 28.8686 19.4286 29.2519 19.2963C30.299 18.9349 31.1084 18.5284 31.6689 18.1228Z"],
    ["#033864", "M16.8573 12.0156C13.8884 13.0255 11.3565 15.1914 9.66309 18.0556C10.2368 18.4649 11.0528 18.8794 12.0983 19.25C12.47 19.3817 12.8668 19.5066 13.287 19.6229C13.6516 18.0037 14.1433 16.5247 14.7404 15.2431C15.3219 13.9951 16.0331 12.8798 16.8573 12.0156Z"],
    ["#033864", "M26.6122 27.4442C24.9673 27.9353 23.3059 28.64 21.71 29.63V22.934C23.3792 22.8871 24.9442 22.7298 26.3652 22.4844C26.5347 23.748 26.6267 25.0906 26.6267 26.4862C26.6267 26.8085 26.6218 27.1279 26.6122 27.4442Z"],
    ["#033864", "M19.5906 29.6042C17.9938 28.6193 16.3323 27.919 14.688 27.4317C14.6786 27.1195 14.6738 26.8043 14.6738 26.4863C14.6738 25.0812 14.767 23.7301 14.9387 22.459C16.3545 22.7159 17.917 22.8832 19.5906 22.9332V29.6042Z"],
    ["#033864", "M19.5912 20.5169C18.0612 20.4686 16.644 20.3172 15.3691 20.0909C15.6915 18.6969 16.1141 17.4438 16.611 16.3774C17.5053 14.4581 18.5532 13.301 19.5912 12.835V20.5169Z"],
    ["#033864", "M25.9376 20.1151C24.6581 20.3305 23.2379 20.4727 21.71 20.518V12.835C22.7479 13.301 23.7959 14.4581 24.6901 16.3774C25.1899 17.45 25.6145 18.7114 25.9376 20.1151Z"],
    ["#033864", "M13.5223 0.286253C13.7434 0.0460441 14.0553 -0.0515989 14.3528 0.0262966L32.778 4.85011C33.1366 4.94398 33.2541 5.45946 32.9809 5.74056L27.8267 11.0452C25.6669 9.72296 23.1977 8.97289 20.5748 8.97289C14.967 8.97289 10.0612 12.4015 7.38118 17.5211L3.92963 16.6317V20.0567C4.3316 20.1793 4.64388 20.5658 4.70427 21.0552L5.25087 25.4864C5.27493 25.6814 5.18649 25.872 5.03159 25.959C3.95522 26.5634 2.69376 26.5634 1.6174 25.959C1.46249 25.872 1.37405 25.6814 1.39811 25.4864L1.94472 21.0552C2.0051 20.5658 2.31738 20.1793 2.71935 20.0567V16.3198L0.354744 15.7103C0.000716006 15.6191 -0.121428 15.1147 0.141353 14.8291L13.5223 0.286253Z"]
  ];
  var MAX_TEXT = 4000;
  var MIN_W = 300, MIN_H = 380; // the smallest the visitor can resize the panel to (a viewport smaller than this wins, so nothing overflows)
  var SITE_RE = /^[a-z0-9-]{2,32}$/; // the partner-id shape; the pop-out URL carries this id and never a key
  var POPOUT_PATH = "/vc-popout";
  var POPOUT_FEATURES = "popup=yes,width=420,height=680,noopener,noreferrer";
  var VOICE_RENDERED = true; // data-vc-voice="on" with a key or explicit voice proxy loads the mic add-on from this script's folder.
  var VOICE_MAJOR = "1"; // the add-on's file name carries its major version: vc-widget-voice.v1.js
  var TOKEN_REFRESH_MS = 60000; // signed-in direct mode: a site token with less life than this is replaced before it is used
  var TOKEN_ROUTE_TIMEOUT_MS = 15000; // a site token route that has not answered by then counts as unavailable
  var TOKEN_RE = /^[A-Za-z0-9._~+\/=-]{1,4096}$/; // a signed token is plain URL-safe text; anything else from the site's route is refused
  var STUDENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/; // VC's own path id rule (server.ts PATH_ID_PATTERN): the id goes into the address
  var DIRECT_VOICE_PATH = "/voice/session"; // the marker the voice add-on is given in token mode; the window maps it to VC's own route

  // T-073 colour tables (CSS variable name -> value). light is the v1.2.0 look, exactly. dark is the maker's choice [ASSUMPTION: maker]: text pairs are 4.5:1 or better and control borders 3:1 or better
  // by the WCAG formula (the T-073 theme dark test computes it). The partner colour (--c, --ct) and the brand accents are not here: they are the same in every theme.
  var THEME = {
    light: {
      "--bg": "#f5f5f5", "--card": "#fff", "--edge": "#cfd6e2", "--line": "#dfe3ea", "--line-2": "#b9c2d0", "--rule": "#e6eaf0", "--rule-2": "#eef1f5",
      "--ink": "#1b1f23", "--ink-2": "#2a3342", "--muted": "#55607a", "--muted-2": "#444", "--navy": "#0a1e44", "--link": "#0b4aa8",
      "--chip-bg": "#eef6ff", "--chip-line": "#cfe5fb", "--used-bg": "#f3f0ff", "--used-line": "#dcd4fb", "--note-bg": "#fff8e6",
      "--warn-bg": "#fff4d6", "--warn-ink": "#6b4500", "--crisis-bg": "#fde7e7", "--red": "#b3261e", "--red-ink": "#8c1d18", "--mic-bg": "#f2f6fb", "--grip": "#5d6773", "--ph": "#757575", "--ask-edge": "var(--c)", "--logo-bg": "#fff"
    },
    dark: {
      "--bg": "#141a26", "--card": "#1c2433", "--edge": "#3a475e", "--line": "#2e394d", "--line-2": "#6a7893", "--rule": "#2e394d", "--rule-2": "#263044",
      "--ink": "#e8ecf3", "--ink-2": "#cfd6e2", "--muted": "#a9b4c8", "--muted-2": "#a9b4c8", "--navy": "#dbe7ff", "--link": "#8cc8ff",
      "--chip-bg": "#1a3350", "--chip-line": "#33608f", "--used-bg": "#2a2552", "--used-line": "#5a50a0", "--note-bg": "#33290f",
      "--warn-bg": "#3d2f0c", "--warn-ink": "#ffd98a", "--crisis-bg": "#411a1c", "--red": "#ff6b61", "--red-ink": "#ffb4ae", "--mic-bg": "#1f2c42", "--grip": "#8a95a8", "--ph": "#9aa5ba", "--ask-edge": "#6a7893", "--logo-bg": "#fff"
    }
  };
  function themeVars(t) { return Object.keys(t).map(function (k) { return k + ":" + t[k]; }).join(";"); }

  // ---- config -----------------------------------------------------------------------------------------------

  function httpUrl(u) {
    try {
      var p = new URL(u);
      return p.protocol === "http:" || p.protocol === "https:" ? p : null;
    } catch (e) {
      return null;
    }
  }

  // Returns an http/https absolute href, or null. Anything else (javascript:, data:, //host, relative) is refused.
  function sanitizeUrl(u) {
    if (typeof u !== "string" || u.length > 2048) return null;
    var s = u.trim();
    if (!s || /[\u0000-\u001f\u007f]/.test(s)) return null;
    var p = httpUrl(s);
    if (!p || !p.hostname) return null;
    return p.href;
  }

  // dataset: camelCase attribute keys, including vcVoiceProxy. Identity and thread attributes are never accepted.
  function parseConfig(dataset, scriptSrc) {
    var d = dataset || {};
    var errors = [];
    function str(k) { return typeof d[k] === "string" ? d[k].trim() : ""; }
    var key = str("vcKey"), api = str("vcApi"), proxy = str("vcProxy");
    var title = str("vcTitle").slice(0, 60) || DEFAULT_TITLE;
    var color = str("vcColor");
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) color = DEFAULT_COLOR;
    var voice = str("vcVoice").toLowerCase() === "on";
    var voiceProxy = str("vcVoiceProxy");
    var tokenUrl = str("vcTokenUrl");
    // Root-relative paths only: browser origin, no credentials/query/fragment or slash normalization to a remote host.
    if (voiceProxy && (voiceProxy.length > 2048 || !/^\/(?![\/\\])[^\\?#\s]*$/.test(voiceProxy) || /[\u0000-\u001f\u007f]/.test(d.vcVoiceProxy))) {
      errors.push("data-vc-voice-proxy must be a same-origin path starting with a single /, without query or fragment");
      voiceProxy = "";
    }
    var site = str("vcSite");
    if (!SITE_RE.test(site)) site = "";
    // T-073 options: trimmed and lower-cased; no value (or an empty one) is the default and says nothing; anything else that is not allowed is the default plus one warning that never repeats the value.
    var warnings = [];
    function choice(key, attr, allowed, dflt) {
      var raw = d[key];
      if (raw === undefined) return dflt;
      var v = typeof raw === "string" ? raw.trim().toLowerCase() : null;
      if (v === "") return dflt;
      if (v !== null && allowed.indexOf(v) >= 0) return v;
      warnings.push(attr + " must be " + allowed.slice(0, -1).join(", ") + " or " + allowed[allowed.length - 1] + "; using " + dflt);
      return dflt;
    }
    // 30 Nov: data-vc-signin-url, the host's own sign-in page for a guest who gets a sign-in reply. Same site only (a root-relative path);
    // a bad value never stops the chat: no button, one warning that does not repeat the value.
    var signInUrl = str("vcSigninUrl");
    if (signInUrl && !signInPathOk(signInUrl)) { warnings.push("data-vc-signin-url must be a path on this site starting with a single /, without a fragment; no Sign in button is shown"); signInUrl = ""; }
    // 30 Nov unit 2: data-vc-signin-invite="false" (or vcSigninInvite: false in a JS config) turns every guest sign-in invitation off: the request
    // carries invite:false and no Sign in button is ever shown. Absent, empty or "true" keeps the default; anything else is the default plus one warning.
    var inviteRaw = d.vcSigninInvite;
    var inviteOff = inviteRaw === false || (typeof inviteRaw === "string" && inviteRaw.trim().toLowerCase() === "false");
    if (!inviteOff && inviteRaw !== undefined && inviteRaw !== true && !(typeof inviteRaw === "string" && /^(?:|true)$/i.test(inviteRaw.trim()))) warnings.push("data-vc-signin-invite must be true or false; using true");
    // 1 Dec (Umesh): data-vc-greet="false" turns the "Hi" greeting beside the launcher off; absent, empty or "true" keeps it on.
    var greetRaw = d.vcGreet;
    var greetOff = greetRaw === false || (typeof greetRaw === "string" && greetRaw.trim().toLowerCase() === "false");
    if (!greetOff && greetRaw !== undefined && greetRaw !== true && !(typeof greetRaw === "string" && /^(?:|true)$/i.test(greetRaw.trim()))) warnings.push("data-vc-greet must be true or false; using true");
    var theme = choice("vcTheme", "data-vc-theme", ["light", "dark", "auto"], "light");
    var layout = choice("vcLayout", "data-vc-layout", ["float", "page"], "float");
    // 22 Dec: data-vc-side-by-side="off" gives the page the chat as it was before (no page reading, no dock). It only means something on the two test sites.
    // An opt-out counts in any common spelling (false, 0, no); a value that says neither keeps it on, with one warning.
    var sideRaw = d.vcSideBySide, sideWord = sideRaw === undefined ? "" : String(sideRaw).trim().toLowerCase(), sideOff = /^(?:off|false|0|no)$/.test(sideWord);
    if (!sideOff && !/^(?:|on|true|1|yes)$/.test(sideWord)) warnings.push("data-vc-side-by-side must be on or off; using on");
    var mode, turnUrl = "", apiBase = "";
    if (proxy && tokenUrl) warnings.push("data-vc-token-url is ignored when data-vc-proxy is set");
    function apiOrigin(needSecure) { // data-vc-api, else the origin the script came from; "" when neither is usable. needSecure (signed-in mode): https, or http on this machine only
      var b = "";
      if (api) {
        var a = httpUrl(api);
        if (a && a.hostname && (!needSecure || secureHttp(a))) b = a.origin + a.pathname.replace(/\/+$/, "");
        else errors.push(needSecure && a && a.hostname ? "data-vc-api must be https in signed-in mode (http works only for localhost)" : "data-vc-api must be an http(s) URL");
      } else if (scriptSrc) {
        var s = httpUrl(scriptSrc);
        b = s && (!needSecure || secureHttp(s)) ? s.origin : "";
      }
      return b;
    }

    if (proxy) {
      mode = "proxy";
      key = ""; // the host backend adds the key; it never travels from the page in proxy mode
      var pxAbs = httpUrl(proxy);
      if (pxAbs ? !pxAbs.hostname : !(proxy.charAt(0) === "/" && proxy.charAt(1) !== "/" && proxy.charAt(1) !== "\\" && !/[\u0000-\u001f\u007f]/.test(proxy))) {
        errors.push("data-vc-proxy must be an http(s) URL or a path starting with a single /");
      } else {
        turnUrl = proxy;
      }
    } else if (tokenUrl) {
      mode = "token"; // signed-in direct mode: the page's own route hands out a short-lived token and the window calls VC with it
      key = ""; // no partner key travels in this mode
      voiceProxy = ""; // the window builds VC's voice route itself
      if (!tokenRouteOk(tokenUrl)) errors.push("data-vc-token-url must be an https URL (http works only for localhost) or a path starting with a single /");
      apiBase = apiOrigin(true);
      if (!apiBase && !errors.length) errors.push("data-vc-api or the script address must be an https address (http works only for localhost) so VC can be found");
    } else {
      mode = key ? "key" : "open";
      var base = apiOrigin();
      if (!errors.length) turnUrl = base + TURN_PATH;
    }
    if (!site && key) { // the partner id inside a page key (vck_pub_<partnerId>_<secret>) names the site; the key itself never leaves the config
      var km = /^vck_pub_([a-z0-9-]{2,32})_/.exec(key);
      if (km) site = km[1];
    }
    var out = { ok: errors.length === 0, errors: errors, mode: mode, key: key, turnUrl: turnUrl, title: title, color: color, voice: voice, voiceProxy: voiceProxy, site: site, theme: theme, layout: layout, warnings: warnings };
    if (signInUrl) out.signInUrl = signInUrl; // present only when set, so configs without it keep their fields exactly
    if (inviteOff) out.signinInvite = false; // present only when turned off, likewise
    if (greetOff) out.greet = false; // likewise
    if (sideOff) out.sideBySide = false; // likewise
    if (mode === "token") { out.tokenUrl = tokenUrl; out.apiBase = apiBase; } // only token mode carries these, so the other modes keep their fields exactly
    return out;
  }

  // A path on the host site: one leading /, no backslash, space, control character or fragment; a query is allowed (/signin?redirect=...).
  function signInPathOk(p) { return typeof p === "string" && p.length <= 2048 && p.indexOf(String.fromCharCode(92)) < 0 && /^\/(?!\/)[^#\s]*$/.test(p) && !/[\u0000-\u001f\u007f]/.test(p); }

  // Signed-in mode carries a bearer token and the site's cookies, so it wants https; plain http is for a page and VC on this same machine only.
  function secureHttp(p) {
    return !!p && (p.protocol === "https:" || p.hostname === "localhost" || p.hostname === "127.0.0.1" || p.hostname === "[::1]");
  }

  // The site's token route: an https address (http only for localhost), or a path on the page's own origin (single leading /, no backslash, no control characters).
  function tokenRouteOk(u) {
    if (typeof u !== "string" || !u || u.length > 2048 || /[\u0000-\u001f\u007f]/.test(u)) return false;
    var abs = httpUrl(u);
    if (abs) return !!abs.hostname && !abs.username && !abs.password && secureHttp(abs);
    return /^\/(?![\/\\])[^\\\s]*$/.test(u);
  }

  // ---- floater geometry (vc-admin-control S7) ---------------------------------------------------------------

  // Pulls a {left, top, width, height} rectangle inside a vw x vh viewport: size floor MIN_W x MIN_H (a smaller viewport wins), then the position.
  function clampRect(r, vw, vh) {
    var w = Math.min(Math.max(r.width, MIN_W), Math.max(vw, 0));
    var h = Math.min(Math.max(r.height, MIN_H), Math.max(vh, 0));
    return {
      left: Math.min(Math.max(r.left, 0), Math.max(vw - w, 0)),
      top: Math.min(Math.max(r.top, 0), Math.max(vh - h, 0)),
      width: w,
      height: h
    };
  }

  // The pop-out window address: <host or API origin>/vc-popout?site=<id>. Nothing else rides in it (no key, no student token, no chat text).
  // Key/open mode: the origin of the configured API. Proxy mode: the proxy's origin, or the host page's origin for a relative proxy. null when there is no usable site id or origin.
  function popoutUrl(cfg, pageOrigin) {
    if (!cfg || typeof cfg.site !== "string" || !SITE_RE.test(cfg.site)) return null;
    var t = String(cfg.turnUrl || "");
    var abs = httpUrl(t);
    var origin = "";
    // 1 Dec live (Umesh): the VC API serves no /vc-popout page (parked, docs/features/widget-extras/intent.md), so a pop-out to the API origin
    // opened {"error":"not_found"}. Key/open mode therefore shows no pop-out button; only a host proxy on the page's own origin can offer one.
    if (abs && abs.hostname) {
      var same = httpUrl(pageOrigin);
      return cfg.mode === "proxy" && same && same.hostname && same.origin === abs.origin ? abs.origin + POPOUT_PATH + "?site=" + encodeURIComponent(cfg.site) : null;
    }
    if (t.charAt(0) === "/") {
      var po = httpUrl(pageOrigin);
      origin = po && po.hostname ? po.origin : "";
    }
    return origin ? origin + POPOUT_PATH + "?site=" + encodeURIComponent(cfg.site) : null;
  }

  function contrastText(hex) {
    var h = String(hex).replace("#", "");
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    function lin(c) { c = c / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    var L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return L > 0.4 ? "#1b1f23" : "#ffffff";
  }

  // ---- voice hook (pc-voice V3) -----------------------------------------------------------------------------

  // Proxy voice is an explicit opt-in to the host's authenticated same-origin mint; never derive it from the text endpoint.
  function voiceAvailable(cfg) {
    return !!(cfg && cfg.voice && ((cfg.mode === "key" && cfg.key) ||
      (cfg.mode === "proxy" && typeof cfg.voiceProxy === "string" && cfg.voiceProxy.length <= 2048 && /^\/(?![\/\\])[^\\?#\s]*$/.test(cfg.voiceProxy) && !/[\u0000-\u001f\u007f]/.test(cfg.voiceProxy)) ||
      cfg.mode === "token"));
  }

  // Where the add-on lives: next to the script that is running, under the versioned name. "" when the script URL is unusable.
  function voiceScriptUrl(scriptSrc) {
    var p = httpUrl(scriptSrc);
    if (!p || !p.hostname) return "";
    try { return new URL("vc-widget-voice.v" + VOICE_MAJOR + ".js", p).href; } catch (e) { return ""; }
  }

  // pc-hardening H3 (ISS-pc-voice-6): the voice-busy note, in English and Hindi. The widget has no language option of its own: the page's <html lang> picks it ("hi", "hi-IN", ...),
  // anything else is English. Only this note is translated (the voice add-on's other texts stay English, as before).
  var VOICE_BUSY_TEXT = {
    en: "Voice is busy right now. Please try again shortly, or keep typing here.",
    hi: "वॉइस अभी व्यस्त है। कृपया थोड़ी देर में फिर कोशिश करें, या यहीं टाइप करें।"
  };

  function pageLang(doc) {
    var l = "";
    try { l = String((doc && doc.documentElement && doc.documentElement.lang) || ""); } catch (e) { /* no document */ }
    return l;
  }

  // pc-hardening-2 J2 (ISS-pc-hardening-3): voice switched off for this client or partner is permanent, so it is not worded as busy.
  var VOICE_OFF_TEXT = {
    en: "Voice is not available here. Please type your question.",
    hi: "यहाँ वॉइस उपलब्ध नहीं है। कृपया अपना सवाल टाइप करें।"
  };

  // pc-hardening-2 J1 (ISS-pc-hardening-1): the helpline line the voice notes keep, in the language of the note it follows. The English line is HELP itself; the numbers are the same.
  var HELP_HI = "Tele-MANAS: 14416, मुफ़्त, 24x7 · 112 पर फ़ोन करें";

  // 23 Dec (row 23): the student's own application draft. The lines, their room and the counted ones are DRAFT_KEYS, DRAFT_LIMITS and DRAFT_CORE_KEYS of
  // the API; the names are the ones the chat uses (DRAFT_LABELS). A test in apps/api/tests ("application draft: the lines, ...") compares them. [key, room, counted]
  var DRAFT_ROWS = [["course", 300, 1], ["university", 300, 1], ["country", 300, 1], ["intake", 300, 1], ["level", 300, 0], ["qualification", 300, 1], ["score", 300, 1], ["english_test", 300, 1], ["other_test", 300, 0],
    ["projects", 600, 1], ["activities", 600, 0], ["work_experience", 600, 0], ["career_goal", 300, 1], ["why_course", 600, 1], ["why_university", 600, 1], ["my_points", 2000, 1], ["budget", 300, 0]];
  var DRAFT_DOCS = ["passport", "class_10_marksheet", "class_12_marksheet", "transcript", "degree_certificate", "test_scores", "statement_of_purpose", "recommendation_letters", "resume"];
  var DRAFTS_MAX = 5;
  // 28 Dec: the few words of "Ask a human counsellor" the server does not send (the entry, waiting and error lines). Hinglish and Hindi are not yet read by a person.
  var HO_TEXT = {
    en: { close: "Close", changed: "The account signed in here changed. Please open \"Ask a human counsellor\" again.", entry: "Ask a human counsellor", checking: "Checking...", sending: "Sending...", keepOne: "Keep at least one line to send.", masked: "Hidden before sending:",
      busy: "Lots of requests right now. Please wait a few seconds and press again. Your words are kept.", later: "That did not work just now. Please try again in a moment. Your words are kept.",
      offline: "No connection. Please try again. Your words are kept.", conflict: "This cannot be changed now. Please open your request again." },
    "hi-Latn": { close: "Band karein", changed: "Yahan sign-in kiya hua account badal gaya hai. Kripya \"Insaani counsellor se poochhein\" phir se kholein.", entry: "Insaani counsellor se poochhein", checking: "Dekh rahe hain...", sending: "Bhej rahe hain...", keepOne: "Bhejne ke liye kam se kam ek line rakhein.", masked: "Bhejne se pehle chhupaya gaya:",
      busy: "Abhi bahut requests hain. Kuch second ruk kar phir dabayein. Aapke shabd bache hain.", later: "Abhi yeh nahi ho paya. Thodi der mein phir koshish karein. Aapke shabd bache hain.",
      offline: "Connection nahi hai. Phir koshish karein. Aapke shabd bache hain.", conflict: "Ab ise badla nahi ja sakta. Apni request phir se kholein." },
    hi: { close: "\u092c\u0902\u0926 \u0915\u0930\u0947\u0902", changed: "\u092f\u0939\u093e\u0901 \u0938\u093e\u0907\u0928-\u0907\u0928 \u0915\u093f\u092f\u093e \u0939\u0941\u0906 \u0905\u0915\u093e\u0909\u0902\u091f \u092c\u0926\u0932 \u0917\u092f\u093e \u0939\u0948\u0964 \u0915\u0943\u092a\u092f\u093e \"\u0915\u093f\u0938\u0940 \u0907\u0902\u0938\u093e\u0928\u0940 \u0915\u093e\u0909\u0902\u0938\u0932\u0930 \u0938\u0947 \u092a\u0942\u091b\u0947\u0902\" \u092b\u093f\u0930 \u0938\u0947 \u0916\u094b\u0932\u0947\u0902\u0964", entry: "\u0915\u093f\u0938\u0940 \u0907\u0902\u0938\u093e\u0928\u0940 \u0915\u093e\u0909\u0902\u0938\u0932\u0930 \u0938\u0947 \u092a\u0942\u091b\u0947\u0902", checking: "\u0926\u0947\u0916 \u0930\u0939\u0947 \u0939\u0948\u0902...", sending: "\u092d\u0947\u091c \u0930\u0939\u0947 \u0939\u0948\u0902...", keepOne: "\u092d\u0947\u091c\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u0915\u092e \u0938\u0947 \u0915\u092e \u090f\u0915 \u0932\u093e\u0907\u0928 \u0930\u0916\u0947\u0902\u0964", masked: "\u092d\u0947\u091c\u0928\u0947 \u0938\u0947 \u092a\u0939\u0932\u0947 \u091b\u093f\u092a\u093e\u092f\u093e \u0917\u092f\u093e:",
      busy: "\u0905\u092d\u0940 \u092c\u0939\u0941\u0924 \u0905\u0928\u0941\u0930\u094b\u0927 \u0939\u0948\u0902\u0964 \u0915\u0941\u091b \u0938\u0947\u0915\u0902\u0921 \u0930\u0941\u0915\u0915\u0930 \u092b\u093f\u0930 \u0926\u092c\u093e\u090f\u0901\u0964 \u0906\u092a\u0915\u0947 \u0936\u092c\u094d\u0926 \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 \u0939\u0948\u0902\u0964", later: "\u0905\u092d\u0940 \u092f\u0939 \u0928\u0939\u0940\u0902 \u0939\u094b \u0938\u0915\u093e\u0964 \u0925\u094b\u0921\u093c\u0940 \u0926\u0947\u0930 \u092e\u0947\u0902 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964 \u0906\u092a\u0915\u0947 \u0936\u092c\u094d\u0926 \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 \u0939\u0948\u0902\u0964",
      offline: "\u0915\u0928\u0947\u0915\u094d\u0936\u0928 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964 \u0906\u092a\u0915\u0947 \u0936\u092c\u094d\u0926 \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 \u0939\u0948\u0902\u0964", conflict: "\u0905\u092c \u0907\u0938\u0947 \u092c\u0926\u0932\u093e \u0928\u0939\u0940\u0902 \u091c\u093e \u0938\u0915\u0924\u093e\u0964 \u0905\u092a\u0928\u0940 \u0930\u093f\u0915\u094d\u0935\u0947\u0938\u094d\u091f \u092b\u093f\u0930 \u0938\u0947 \u0916\u094b\u0932\u0947\u0902\u0964" }
  };
  // 28 Dec (unit "form"): the words of the draft's view against the UTS form. The field names and rules come from the API (three languages); only these frame words live here.
  var FORM_TEXT = {
    en: { own: "You wrote: {v}", notYet: "This view is not available for this draft yet.", open: "See this on the UTS form", title: "Your draft on the UTS form", back: "Back to my draft", loading: "Reading your draft against the form...", failed: "The form view could not be opened just now. Your draft has not changed.", again: "Try again",
      count: "{filled} of {total} filled, {check} to check, {missing} missing, {yours} only you", official: "Official UTS form", from: { profile: "from your profile", chat: "told in chat", sheet: "typed in the sheet" },
      status: { filled: "Filled", check: "Check this", missing: "Missing", yours: "Only you", office: "Office only" }, papers: "Documents", docs: { ready: "ready", missing: "missing", not_marked: "not marked" },
      copy: "Copy section", copied: "Copied. Paste it into the form.", copyHere: "Select and copy this text:", none: "Nothing in this section to copy yet.", safe: "Nothing is submitted or sent from here. You fill and submit the form yourself on UTS's own site." },
    "hi-Latn": { own: "Aapne likha: {v}", notYet: "Yeh view abhi is draft ke liye available nahi hai.", open: "UTS form par dekhein", title: "UTS form par aapka draft", back: "Mere draft par wapas", loading: "Aapka draft form se mila rahe hain...", failed: "Form wala view abhi khul nahi paya. Aapka draft nahi badla hai.", again: "Phir koshish karein",
      count: "{total} mein se {filled} bhare, {check} dekhne hain, {missing} baaki, {yours} sirf aap", official: "Official UTS form", from: { profile: "profile se", chat: "chat mein bataya", sheet: "sheet par likha" },
      status: { filled: "Bhara hai", check: "Dekh lein", missing: "Baaki", yours: "Sirf aap", office: "Sirf daftar" }, papers: "Documents", docs: { ready: "ready", missing: "baaki", not_marked: "tick nahi" },
      copy: "Section copy karein", copied: "Copy ho gaya. Ise form mein paste karein.", copyHere: "Is text ko select karke copy karein:", none: "Is section mein copy karne ko abhi kuch nahi.", safe: "Yahan se kuch jama ya bheja nahi jaata. Form aap khud UTS ki apni site par bharte aur jama karte hain." },
    hi: { own: "\u0906\u092a\u0928\u0947 \u0932\u093f\u0916\u093e: {v}", notYet: "\u092f\u0939 \u0935\u094d\u092f\u0942 \u0905\u092d\u0940 \u0907\u0938 \u0921\u094d\u0930\u093e\u092b\u094d\u091f \u0915\u0947 \u0932\u093f\u090f \u0909\u092a\u0932\u092c\u094d\u0927 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964", open: "UTS \u092b\u093c\u0949\u0930\u094d\u092e \u092a\u0930 \u0926\u0947\u0916\u0947\u0902", title: "UTS \u092b\u093c\u0949\u0930\u094d\u092e \u092a\u0930 \u0906\u092a\u0915\u093e \u0921\u094d\u0930\u093e\u092b\u094d\u091f", back: "\u092e\u0947\u0930\u0947 \u0921\u094d\u0930\u093e\u092b\u094d\u091f \u092a\u0930 \u0935\u093e\u092a\u0938", loading: "\u0906\u092a\u0915\u093e \u0921\u094d\u0930\u093e\u092b\u094d\u091f \u092b\u093c\u0949\u0930\u094d\u092e \u0938\u0947 \u092e\u093f\u0932\u093e \u0930\u0939\u0947 \u0939\u0948\u0902...", failed: "\u092b\u093c\u0949\u0930\u094d\u092e \u0935\u093e\u0932\u093e \u0935\u094d\u092f\u0942 \u0905\u092d\u0940 \u0916\u0941\u0932 \u0928\u0939\u0940\u0902 \u092a\u093e\u092f\u093e\u0964 \u0906\u092a\u0915\u093e \u0921\u094d\u0930\u093e\u092b\u094d\u091f \u0928\u0939\u0940\u0902 \u092c\u0926\u0932\u093e\u0964", again: "\u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902",
      count: "{total} \u092e\u0947\u0902 \u0938\u0947 {filled} \u092d\u0930\u0947, {check} \u0926\u0947\u0916\u0928\u0947 \u0939\u0948\u0902, {missing} \u092c\u093e\u0915\u0940, {yours} \u0938\u093f\u0930\u094d\u092b\u093c \u0906\u092a", official: "UTS \u0915\u093e \u0906\u0927\u093f\u0915\u093e\u0930\u093f\u0915 \u092b\u093c\u0949\u0930\u094d\u092e", from: { profile: "\u092a\u094d\u0930\u094b\u092b\u093c\u093e\u0907\u0932 \u0938\u0947", chat: "\u091a\u0948\u091f \u092e\u0947\u0902 \u092c\u0924\u093e\u092f\u093e", sheet: "\u0936\u0940\u091f \u092a\u0930 \u0932\u093f\u0916\u093e" },
      status: { filled: "\u092d\u0930\u093e \u0939\u0948", check: "\u0926\u0947\u0916 \u0932\u0947\u0902", missing: "\u092c\u093e\u0915\u0940", yours: "\u0938\u093f\u0930\u094d\u092b\u093c \u0906\u092a", office: "\u0938\u093f\u0930\u094d\u092b\u093c \u0926\u092b\u093c\u094d\u0924\u0930" }, papers: "\u0926\u0938\u094d\u0924\u093e\u0935\u0947\u091c\u093c", docs: { ready: "\u0924\u0948\u092f\u093e\u0930", missing: "\u092c\u093e\u0915\u0940", not_marked: "\u0928\u093f\u0936\u093e\u0928 \u0928\u0939\u0940\u0902" },
      copy: "\u0939\u093f\u0938\u094d\u0938\u093e \u0915\u0949\u092a\u0940 \u0915\u0930\u0947\u0902", copied: "\u0915\u0949\u092a\u0940 \u0939\u094b \u0917\u092f\u093e\u0964 \u0907\u0938\u0947 \u092b\u093c\u0949\u0930\u094d\u092e \u092e\u0947\u0902 \u092a\u0947\u0938\u094d\u091f \u0915\u0930\u0947\u0902\u0964", copyHere: "\u0907\u0938 \u091f\u0947\u0915\u094d\u0938\u094d\u091f \u0915\u094b \u091a\u0941\u0928\u0915\u0930 \u0915\u0949\u092a\u0940 \u0915\u0930\u0947\u0902:", none: "\u0907\u0938 \u0939\u093f\u0938\u094d\u0938\u0947 \u092e\u0947\u0902 \u0905\u092d\u0940 \u0915\u0949\u092a\u0940 \u0915\u0930\u0928\u0947 \u0915\u094b \u0915\u0941\u091b \u0928\u0939\u0940\u0902\u0964", safe: "\u092f\u0939\u093e\u0901 \u0938\u0947 \u0915\u0941\u091b \u091c\u092e\u093e \u092f\u093e \u092d\u0947\u091c\u093e \u0928\u0939\u0940\u0902 \u091c\u093e\u0924\u093e\u0964 \u092b\u093c\u0949\u0930\u094d\u092e \u0906\u092a \u0916\u0941\u0926 UTS \u0915\u0940 \u0905\u092a\u0928\u0940 \u0938\u093e\u0907\u091f \u092a\u0930 \u092d\u0930\u0924\u0947 \u0914\u0930 \u091c\u092e\u093e \u0915\u0930\u0924\u0947 \u0939\u0948\u0902\u0964" }
  };
  var DRAFT_TEXT = {
    en: {
      title: "My application draft", open: "Open my application draft",
      rows: ["Course", "University", "Country", "Intake", "Study level", "Last qualification", "Marks or CGPA", "English test", "Other test", "Projects", "Activities", "Work experience", "Career goal", "Why this course", "Why this university", "My own points", "Budget"],
      docs: ["Passport", "Class 10 marksheet", "Class 12 marksheet", "Transcript", "Degree certificate", "Test scores", "Statement of purpose", "Recommendation letters", "Resume"],
      about: "Your own facts and words for an application. You submit it yourself on the university's own site; nothing is sent from here.",
      form: "Your name, contact details, date of birth and passport number are filled in on the university's own form.",
      loading: "Opening your draft...", failed: "Your drafts could not be opened just now. Nothing in them has changed.", again: "Try again",
      off: "Saving is off here, so a draft cannot be kept.",
      pick: "Your drafts", fresh: "New draft", freshName: "New draft, not saved yet", unnamed: "Application draft", version: "Version {n}", count: "{filled} of {total} main lines are filled",
      fromSaved: "From your saved details", fromChat: "From the chat", fromTyped: "You typed this", missing: "Missing", optional: "Optional", edited: "Edited, not saved yet", theirs: "Saved now: {value}",
      papers: "Documents", papersNote: "Tick what you have ready. No files are kept here.", ready: "Ready", unmarked: "Not marked",
      save: "Save", saving: "Saving...", saved: "Saved, version {n}", same: "Nothing has changed since version {n}.", nothing: "There is nothing to save yet.", undo: "Undo my edits",
      notSaved: "Not saved. Your edits are still here. Please press Save again.", signIn: "Please sign in again. Your edits are still here.", busy: "Lots of questions at once. Please wait a few seconds and try again.",
      changed: "This draft was changed somewhere else meanwhile. Your edits are still here but not saved. Check the lines, then press Save again.",
      gone: "This draft no longer exists. Your words are still here; press Save to keep them as a new draft.",
      full: "You already keep {max} drafts, which is the most. Delete one you no longer need, then save this one.",
      twin: "Not saved. You already have a draft for this course and university; it is in the list above. Open it there, or give this new draft another course or university, then press Save.",
      otherLogin: "The login on this page has changed. What was not saved before is no longer on this page.", helped: "Not saved. Please read the message in the chat first. Your words are still here.",
      personal: "Not saved. The marked lines hold a personal detail that is not kept here. Take it out, then press Save.", personalLine: "Take the personal detail out of this line.",
      versions: "Earlier versions", noVersions: "There are no earlier versions yet.", back: "Bring back", backDone: "Version {from} is back. Saved as version {n}", backFailed: "That version could not be brought back. Please try again.",
      backMoved: "This draft was changed somewhere else meanwhile and is shown as it is now. Choose the version again if you still want it.",
      editsFirst: "You have edits that are not saved. Save them first, or press Undo my edits.",
      del: "Delete this draft", delAsk: "Delete this draft and its earlier versions? This cannot be undone.", delYes: "Yes, delete", delNo: "Keep it", deleted: "Draft deleted.", delFailed: "Not deleted. Please try again."
    },
    hi: {
      title: "मेरा आवेदन ड्राफ्ट", open: "मेरा आवेदन ड्राफ्ट खोलें",
      rows: ["कोर्स", "यूनिवर्सिटी", "देश", "इनटेक", "पढ़ाई का स्तर", "पिछली पढ़ाई", "अंक या CGPA", "अंग्रेज़ी टेस्ट", "दूसरा टेस्ट", "प्रोजेक्ट", "गतिविधियाँ", "काम का अनुभव", "करियर का लक्ष्य", "यह कोर्स क्यों", "यह यूनिवर्सिटी क्यों", "मेरी अपनी बातें", "बजट"],
      docs: ["पासपोर्ट", "कक्षा 10 की मार्कशीट", "कक्षा 12 की मार्कशीट", "ट्रांसक्रिप्ट", "डिग्री सर्टिफिकेट", "टेस्ट स्कोर", "स्टेटमेंट ऑफ पर्पस", "सिफ़ारिश पत्र", "रिज़्यूमे"],
      about: "आवेदन के लिए आपकी अपनी जानकारी और आपके अपने शब्द। आवेदन आप खुद यूनिवर्सिटी की अपनी साइट पर जमा करते हैं; यहाँ से कुछ नहीं भेजा जाता।",
      form: "आपका नाम, संपर्क, जन्मतिथि और पासपोर्ट नंबर यूनिवर्सिटी के अपने फ़ॉर्म में भरे जाते हैं।",
      loading: "आपका ड्राफ्ट खुल रहा है...", failed: "आपके ड्राफ्ट अभी खुल नहीं पाए। उनमें कुछ नहीं बदला है।", again: "फिर कोशिश करें",
      off: "यहाँ सेव करना बंद है, इसलिए ड्राफ्ट रखा नहीं जा सकता।",
      pick: "आपके ड्राफ्ट", fresh: "नया ड्राफ्ट", freshName: "नया ड्राफ्ट, अभी सेव नहीं हुआ", unnamed: "आवेदन ड्राफ्ट", version: "वर्शन {n}", count: "{total} में से {filled} मुख्य लाइनें भरी हैं",
      fromSaved: "आपकी सेव की हुई जानकारी से", fromChat: "चैट से", fromTyped: "आपने लिखा", missing: "बाकी", optional: "चाहें तो भरें", edited: "बदला है, अभी सेव नहीं हुआ", theirs: "अभी सेव है: {value}",
      papers: "दस्तावेज़", papersNote: "जो तैयार है उस पर निशान लगाएँ। फ़ाइलें यहाँ नहीं रखी जातीं।", ready: "तैयार", unmarked: "निशान नहीं लगाया",
      save: "सेव करें", saving: "सेव हो रहा है...", saved: "सेव हो गया, वर्शन {n}", same: "वर्शन {n} के बाद कुछ नहीं बदला है।", nothing: "सेव करने लायक अभी कुछ नहीं है।", undo: "मेरे बदलाव हटाएँ",
      notSaved: "सेव नहीं हुआ। आपके बदलाव यहीं हैं। कृपया फिर से \"सेव करें\" दबाएँ।", signIn: "कृपया फिर से साइन इन करें। आपके बदलाव यहीं हैं।", busy: "एक साथ बहुत सारे सवाल आ गए हैं। कुछ सेकंड रुककर फिर कोशिश करें।",
      changed: "इस बीच यह ड्राफ्ट कहीं और बदला गया है। आपके बदलाव यहीं हैं, पर सेव नहीं हुए। लाइनें देख लें, फिर \"सेव करें\" दबाएँ।",
      gone: "यह ड्राफ्ट अब नहीं है। आपके शब्द यहीं हैं; उन्हें नए ड्राफ्ट में रखने के लिए \"सेव करें\" दबाएँ।",
      full: "आपके पास पहले से {max} ड्राफ्ट हैं, इससे ज़्यादा नहीं रखे जाते। जिसकी ज़रूरत नहीं उसे हटाएँ, फिर इसे सेव करें।",
      twin: "सेव नहीं हुआ। इस कोर्स और यूनिवर्सिटी का ड्राफ्ट आपके पास पहले से है; वह ऊपर की सूची में है। उसे वहाँ खोलें, या इस नए ड्राफ्ट में दूसरा कोर्स या यूनिवर्सिटी लिखें, फिर \"सेव करें\" दबाएँ।",
      otherLogin: "इस पेज का लॉगिन बदल गया है। पहले जो सेव नहीं हुआ था, वह अब इस पेज पर नहीं है।", helped: "सेव नहीं हुआ। कृपया पहले चैट में आया संदेश पढ़ें। आपके शब्द यहीं हैं।",
      personal: "सेव नहीं हुआ। निशान वाली लाइनों में ऐसी निजी जानकारी है जो यहाँ नहीं रखी जाती। उसे हटाएँ, फिर \"सेव करें\" दबाएँ।", personalLine: "इस लाइन से निजी जानकारी हटाएँ।",
      versions: "पुराने वर्शन", noVersions: "अभी कोई पुराना वर्शन नहीं है।", back: "वापस लाएँ", backDone: "वर्शन {from} वापस आ गया। वर्शन {n} के रूप में सेव है", backFailed: "वह वर्शन वापस नहीं आ पाया। कृपया फिर कोशिश करें।",
      backMoved: "इस बीच यह ड्राफ्ट कहीं और बदला गया है और अब जैसा है वैसा दिख रहा है। वह वर्शन अब भी चाहिए तो उसे फिर चुनें।",
      editsFirst: "आपके कुछ बदलाव सेव नहीं हुए हैं। पहले उन्हें सेव करें, या \"मेरे बदलाव हटाएँ\" दबाएँ।",
      del: "यह ड्राफ्ट हटाएँ", delAsk: "यह ड्राफ्ट और इसके पुराने वर्शन हटा दें? ये वापस नहीं आएँगे।", delYes: "हाँ, हटाएँ", delNo: "रहने दें", deleted: "ड्राफ्ट हट गया।", delFailed: "ड्राफ्ट नहीं हटा। कृपया फिर कोशिश करें।"
    },
    "hi-Latn": {
      title: "Mera application draft", open: "Mera application draft kholein",
      rows: ["Course", "University", "Desh", "Intake", "Padhai ka level", "Pichhli padhai", "Marks ya CGPA", "English test", "Doosra test", "Projects", "Activities", "Kaam ka anubhav", "Career ka lakshya", "Yeh course kyon", "Yeh university kyon", "Meri apni baatein", "Budget"],
      docs: ["Passport", "Class 10 marksheet", "Class 12 marksheet", "Transcript", "Degree certificate", "Test scores", "Statement of purpose", "Recommendation letters", "Resume"],
      about: "Application ke liye aapki apni jaankari aur aapke apne shabd. Application aap khud university ki apni site par submit karte hain; yahan se kuch nahi bheja jaata.",
      form: "Aapka naam, contact, janm tithi aur passport number university ke apne form mein bhare jaate hain.",
      loading: "Aapka draft khul raha hai...", failed: "Aapke drafts abhi khul nahi paye. Unmein kuch nahi badla hai.", again: "Phir koshish karein",
      off: "Yahan save karna band hai, isliye draft rakha nahi ja sakta.",
      pick: "Aapke drafts", fresh: "Naya draft", freshName: "Naya draft, abhi save nahi hua", unnamed: "Application draft", version: "Version {n}", count: "{total} mein se {filled} mukhya lines bhari hain",
      fromSaved: "Aapki save ki hui jaankari se", fromChat: "Chat se", fromTyped: "Aapne likha", missing: "Baaki", optional: "Chahein to bharein", edited: "Badla hai, abhi save nahi hua", theirs: "Abhi save hai: {value}",
      papers: "Documents", papersNote: "Jo ready hai us par tick lagayein. Files yahan nahi rakhi jaati.", ready: "Ready", unmarked: "Tick nahi lagaya",
      save: "Save karein", saving: "Save ho raha hai...", saved: "Save ho gaya, version {n}", same: "Version {n} ke baad kuch nahi badla hai.", nothing: "Save karne layak abhi kuch nahi hai.", undo: "Mere badlaav hatayein",
      notSaved: "Save nahi hua. Aapke badlaav yahin hain. Kripya phir se \"Save karein\" dabayein.", signIn: "Kripya phir se sign in karein. Aapke badlaav yahin hain.", busy: "Ek saath bahut saare sawaal aa gaye hain. Kuch second rukkar phir koshish karein.",
      changed: "Is beech yeh draft kahin aur badla gaya hai. Aapke badlaav yahin hain, par save nahi hue. Lines dekh lein, phir \"Save karein\" dabayein.",
      gone: "Yeh draft ab nahi hai. Aapke shabd yahin hain; unhe naye draft mein rakhne ke liye \"Save karein\" dabayein.",
      full: "Aapke paas pehle se {max} drafts hain, isse zyada nahi rakhe jaate. Jiski zaroorat nahi use hatayein, phir ise save karein.",
      twin: "Save nahi hua. Is course aur university ka draft aapke paas pehle se hai; woh upar ki list mein hai. Use wahan kholein, ya is naye draft mein doosra course ya university likhein, phir \"Save karein\" dabayein.",
      otherLogin: "Is page ka login badal gaya hai. Pehle jo save nahi hua tha, woh ab is page par nahi hai.", helped: "Save nahi hua. Kripya pehle chat mein aaya message padhein. Aapke shabd yahin hain.",
      personal: "Save nahi hua. Nishan wali lines mein aisi niji jaankari hai jo yahan nahi rakhi jaati. Use hatayein, phir \"Save karein\" dabayein.", personalLine: "Is line se niji jaankari hatayein.",
      versions: "Purane versions", noVersions: "Abhi koi purana version nahi hai.", back: "Wapas layein", backDone: "Version {from} wapas aa gaya. Version {n} ke roop mein save hai", backFailed: "Woh version wapas nahi aa paya. Kripya phir koshish karein.",
      backMoved: "Is beech yeh draft kahin aur badla gaya hai aur ab jaisa hai waisa dikh raha hai. Woh version ab bhi chahiye to use phir chunein.",
      editsFirst: "Aapke kuch badlaav save nahi hue hain. Pehle unhe save karein, ya \"Mere badlaav hatayein\" dabayein.",
      del: "Yeh draft hatayein", delAsk: "Yeh draft aur iske purane versions hata dein? Yeh wapas nahi aayenge.", delYes: "Haan, hatayein", delNo: "Rehne dein", deleted: "Draft hat gaya.", delFailed: "Draft nahi hata. Kripya phir koshish karein."
    }
  };
  // Words that make a line written in Latin letters Hinglish: only the language of the sheet's own texts hangs on it.
  var HINGLISH_WORDS = /(?:^|[^A-Za-z])(?:aap|aapk[aei]|hai|hain|mujhe|mera|meri|kya|nahi|nahin|mein|batao|dikhao|karo|karna|chahiye|yahan)(?![A-Za-z])/gi;
  // 29 Dec (S-HI review): one Hinglish word in an English line ("What is the fee for mera course?") is not a Hinglish line; two or more are.
  var HINGLISH_LINE_WORDS = /(?:^|[^A-Za-z])(?:aap|aapk[aei]|hai|hain|ho|hota|hoti|hote|mujhe|mera|meri|mere|kya|nahi|nahin|mein|batao|bataiye|dikhao|karo|karna|karta|karti|chahiye|yahan|ka|ki|ke|kitna|kitni|kitne|aur|yeh|ye|woh|par|se|kharcha|kharch|sakta|sakti|sakte|lagbhag|kaise|kab|kahan)(?![A-Za-z])/gi;
  function hinglishCount(t) { return (String(t || "").match(HINGLISH_LINE_WORDS) || []).length; }

  function isHindi(lang) {
    return /^hi(-|_|$)/i.test(String(lang || "").trim());
  }

  // 28 Dec (T-048): the language a typed line gives the controls, one rule for guest and signed in. "hi" for any Devanagari letter; "en" for a line with two or more real
  // Latin words ("tell me about fees"); "" (no change) for the rest: one word, ok/thanks, a code or exam name (B.Tech, IELTS, MBA), digits, emoji. Hinglish is Latin, so it gives English controls.
  var FILLER_WORDS = /^(?:ok|okay|yes|no|yeah|yep|thanks|thank|you|sure|hi|hello|please|hmm|oh|k)$/i;
  function lineLang(text) {
    var said = String(text || "");
    if (/(?=\p{L})\p{Script=Devanagari}/u.test(said)) return "hi";
    var words = said.match(/[A-Za-z][A-Za-z.]*/g) || [], real = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w.indexOf(".") >= 0 || FILLER_WORDS.test(w) || (w.length > 1 && w === w.toUpperCase())) continue; // a code, an exam, a filler
      real++;
    }
    return real >= 2 ? "en" : "";
  }

  function helpText(lang) {
    return isHindi(lang) ? HELP_HI : HELP;
  }

  function busyText(lang) {
    return isHindi(lang) ? VOICE_BUSY_TEXT.hi : VOICE_BUSY_TEXT.en;
  }

  var VOICE_FALLBACK_TEXT = {
    permission: "Microphone access is blocked, so voice is off. You can keep typing here, or allow the microphone in your browser settings and try again.",
    no_mic: "No microphone was found, so voice is off. You can keep typing here.",
    unsupported: "Voice is not supported in this browser. You can keep typing here.",
    unavailable: "Voice is unavailable right now. You can keep typing here.",
    quota: "This month's voice time is used up. You can keep typing here."
  };
  // 28 Dec: the same notes in Hindi (the widget has two note languages, en and hi; a Hinglish page gets the English one, as every other note does)
  var VOICE_FALLBACK_HI = {
    permission: "माइक्रोफ़ोन की अनुमति बंद है, इसलिए वॉइस बंद है। आप यहाँ टाइप कर सकते हैं, या ब्राउज़र सेटिंग में माइक्रोफ़ोन की अनुमति देकर फिर कोशिश करें।",
    no_mic: "कोई माइक्रोफ़ोन नहीं मिला, इसलिए वॉइस बंद है। आप यहाँ टाइप कर सकते हैं।",
    unsupported: "इस ब्राउज़र में वॉइस काम नहीं करती। आप यहाँ टाइप कर सकते हैं।",
    unavailable: "वॉइस अभी उपलब्ध नहीं है। आप यहाँ टाइप कर सकते हैं।",
    quota: "इस महीने का वॉइस समय पूरा हो गया है। आप यहाँ टाइप कर सकते हैं।"
  };
  var VOICE_ACTIVITY_TEXT = {
    en: { listening: "Listening", thinking: "Thinking", speaking: "Speaking", stop: "Stop talking" },
    hi: { listening: "सुन रहे हैं", thinking: "सोच रहे हैं", speaking: "बोल रहे हैं", stop: "बोलना बंद करें" }
  };

  // What the log shows when the voice add-on falls back to text (the voice.js "fallback" event).
  function voiceFallbackText(d, lang) {
    var hi = isHindi(lang), text = (hi && VOICE_FALLBACK_HI[d.reason]) || VOICE_FALLBACK_TEXT[d.reason];
    if (d.reason === "busy") text = busyText(lang) + "\n" + helpText(lang);
    else if (d.reason === "off") text = (isHindi(lang) ? VOICE_OFF_TEXT.hi : VOICE_OFF_TEXT.en) + "\n" + helpText(lang);
    else if (d.reason === "rate") text = hi ? "वॉइस के बहुत ज़्यादा अनुरोध हुए। कृपया " + d.wait + " सेकंड रुकें, या अपना सवाल टाइप करें।" : "Too many voice requests. Please wait " + d.wait + " seconds, or type your question.";
    else if (!text) text = "Voice could not start. You can keep typing here." + (d.helpline ? "\n" + d.helpline : "");
    return text;
  }

  // What the log shows for a voice "error" event: a voice_busy frame (sent before a 1008 close) is the busy note; any other keeps the server's message and the helpline.
  function voiceErrorNotice(e, lang) {
    if (e && e.code === "voice_busy") return { kind: "note", text: busyText(lang) + "\n" + helpText(lang) };
    return { kind: "err", text: ((e && e.message) || "Voice had a problem.") + "\n" + (e && e.help) };
  }

  // ---- transport --------------------------------------------------------------------------------------------

  var PATHLYNKS_PUBLIC_PAGES = {
    "/": "home", "/about-us": "about", "/career-library": "library",
    "/discover": "discovery", "/signin": "signin", "/signup": "signup"
  };

  // 30 Nov unit 3: at most the last 3 guest turns (2 until 23 Dec) {q, a}, q up to 500 and a up to 1000 characters (the server refuses more with a 400).
  var CONTEXT_TURNS = 3, CONTEXT_Q_MAX = 500, CONTEXT_A_MAX = 1000;
  function cut(t, max) { var v = String(t).slice(0, max); if (/[\ud800-\udbff]$/.test(v)) v = v.slice(0, -1); return v; }
  function contextBody(context) {
    if (!Array.isArray(context)) return null;
    var out = context.filter(function (c) { return c && typeof c.q === "string" && c.q.trim() && typeof c.a === "string"; })
      .slice(-CONTEXT_TURNS).map(function (c) { return { q: cut(c.q, CONTEXT_Q_MAX), a: cut(c.a, CONTEXT_A_MAX) }; });
    return out.length ? out : null;
  }

  // D-177 (2 Dec): ONE random chat id per browser tab, kept in sessionStorage under one key so a guest chat can follow the visitor into the signed-in
  // account. It is random bytes only: no text, no name, nothing about the visitor is ever stored there. If storage or crypto is missing or throws,
  // nothing is stored and nothing is sent. The first signed-in turn sends it once as guestChatId and the key is then removed.
  var GUEST_CHAT_KEY = "vc-guest-chat";
  var GUEST_CHAT_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var GUEST_CHAT_RE = /^[A-Za-z0-9_-]{16,64}$/;
  function tabStorage(w) { try { return (w && w.sessionStorage) || null; } catch (e) { return null; } }
  // F7: a second key holds one marker, "1": a signed-in window has existed in this tab. It carries no text and no id.
  var SIGNED_TAB_KEY = "vc-guest-signed";
  // 3 Dec (Umesh: pressing Open on a card loaded the page and the chat came back closed): one marker, "1", no text. Written when an Open link of this site is
  // pressed (a plain click only: a ctrl/shift/middle click opens another tab and this one stays as it is); read and removed by the next mount in the tab.
  // Review B: the marker is the time of the press (no text) and counts for REOPEN_MAX_MS only, so a marker left by a link the page handled itself never
  // opens the chat later. After a crisis reply the tab keeps NO_RESTORE_KEY ("1") and never reads its chat back (the crisis row may not have been logged).
  var CARRY_KEY = "__vcWidgetCarry", CARRY_MS = 3000; // R37-12: what an open chat leaves for a remount, page memory only
  var REOPEN_KEY = "vc-reopen";
  var SIZE_KEY = "vc-size"; // 28 Dec: the phone chat height in this tab (same tab storage as REOPEN_KEY): "half" or "full" chosen by the student, "auto" half set by the chat
  var REOPEN_MAX_MS = 120000;
  var NO_RESTORE_KEY = "vc-guest-crisis";
  var GUEST_HISTORY_MAX = 10;
  function tabRead(w, key) { try { var s = tabStorage(w); return s ? s.getItem(key) : null; } catch (e) { return null; } }
  function tabWrite(w, key, v) { try { var s = tabStorage(w); if (!s) return false; s.setItem(key, v); return true; } catch (e) { return false; } /* storage unavailable: nothing is kept */ }
  function tabRemove(w, key) { try { var s = tabStorage(w); if (s) s.removeItem(key); } catch (e) { /* storage unavailable: nothing to remove */ } }
  function peekGuestChatId(w) {
    var v = tabRead(w, GUEST_CHAT_KEY);
    return typeof v === "string" && GUEST_CHAT_RE.test(v) ? v : undefined;
  }
  function guestChatId(w) {
    try {
      var s = tabStorage(w);
      if (!s) return undefined;
      var have = peekGuestChatId(w);
      if (have) return have;
      var c = (w && w.crypto) || root.crypto;
      if (!c || typeof c.getRandomValues !== "function") return undefined;
      var bytes = new Uint8Array(24), id = "";
      c.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) id += GUEST_CHAT_ALPHABET.charAt(bytes[i] & 63); // 256 is a multiple of 64: no bias
      return tabWrite(w, GUEST_CHAT_KEY, id) ? id : undefined;
    } catch (e) { return undefined; }
  }
  function dropGuestChatId(w) { tabRemove(w, GUEST_CHAT_KEY); }
  // F7: a signed-in window in this tab marks the tab; a LATER guest-mode window finds the mark and drops any guest chat id (the visitor may no longer be the person who started it),
  // then clears the mark, so the next sign-in sends only the new chat's id.
  function markSignedTab(w) { tabWrite(w, SIGNED_TAB_KEY, "1"); }
  function guestWindowOpens(w) { if (tabRead(w, SIGNED_TAB_KEY) === "1") { dropGuestChatId(w); tabRemove(w, SIGNED_TAB_KEY); } }

  // ---- the page beside the chat (22 Dec 2026, side by side) ---------------------------------------------------
  // On the two test sites the chat sits beside the site's own pages. The site's search does the work and shows the results; the chat only reads what
  // the page shows. These three values are copies of packages/schemas/src/student-api.ts (tests/hosting.test.js compares them).
  var SITE_SEARCH_PATH_RE = /^\/search\?q=[A-Za-z0-9%._-]{1,400}(?:&countries=[A-Za-z0-9%._-]{1,120})?(?:&degree_level=(?:Bachelor|Master|Doctorate|Diploma))?$/;
  var OUTCOME_TURN_TEXT = "Read the page that just opened and tell me what it shows.";
  var SIGN_IN_TURN_TEXT = "[sign-in reply shown]"; // 31 Dec: marks a sign-in reply in the guest context; the student's own words are not sent with it
  var PAGE_STATE_MAX_CHARS = 4000;
  var PATHLYNKS_SITE = "https:" + "//preprodpathlynks.vidysea.com", VIDYSEA_SITE = "https:" + "//dev-new.vidysea.com";
  var OUTCOME_KEY = "vc-outcome", OUTCOME_MAX_MS = 120000;
  // The fixed lines about the page. The English and Hindi of the first five are the engine's own (packages/engine/src/student/lang.ts). Hindi is not human-vetted yet.
  var PAGE_LINES = {
    en: {
      loading: "The site is still searching. I'll tell you what it shows when it finishes.",
      empty: "The site found nothing for this search. You can try it again, or change one thing: the country, the course or the budget.",
      error: "The search page could not load. Please try again.",
      unreadable: "The page is open, but I can't read its results from here. Tell me which ones interest you.",
      notMoved: "The search has not opened yet. Press the button to open it.",
      openBtn: "Open the search", tellBtn: "Tell me what the site found", againBtn: "Check again", retryBtn: "Retry",
      opened: "Opened on the site: ", kept: "Kept your other filters: ", openedPage: "Opened on the site. Tap to keep talking.",
      shows: function (n) { return n === 1 ? "The page shows 1 university. Tap to talk about it." : "The page shows " + n + " universities. Tap to talk about them."; },
      ready: "The page is open. Tap to talk about it.",
      arrival: "Opening the search you asked for on PathLynks: ",
      talked: "On PathLynks we were talking about {what}. Shall we go on here?", goOn: "Continue here", goOnAsk: "Let's continue with {what}.",
      compare: 'To compare them, press "+ Compare" on their cards on the page.'
    },
    hi: {
      loading: "साइट अभी खोज रही है। खोज पूरी होते ही यहाँ बताया जाएगा कि पेज पर क्या दिख रहा है।",
      empty: "साइट को इस खोज के लिए कुछ नहीं मिला। आप इसे दोबारा आज़मा सकते हैं, या एक चीज़ बदल सकते हैं: देश, कोर्स या बजट।",
      error: "सर्च पेज खुल नहीं पाया। कृपया दोबारा कोशिश करें।",
      unreadable: "पेज खुला है, पर उसके नतीजे यहाँ से पढ़े नहीं जा रहे। बताइए, आपको कौन से विकल्प अच्छे लग रहे हैं।",
      notMoved: "सर्च अभी खुली नहीं है। उसे खोलने के लिए बटन दबाइए।",
      openBtn: "सर्च खोलें", tellBtn: "बताइए साइट को क्या मिला", againBtn: "फिर देखें", retryBtn: "दोबारा कोशिश करें",
      opened: "साइट पर खोला: ", kept: "आपके बाकी फ़िल्टर वैसे ही रखे: ", openedPage: "साइट पर खोला। बात जारी रखने के लिए टैप करें।",
      shows: function (n) { return "पेज पर " + n + " यूनिवर्सिटी दिख " + (n === 1 ? "रही है" : "रही हैं") + "। बात करने के लिए टैप करें।"; },
      ready: "पेज खुला है। बात करने के लिए टैप करें।",
      arrival: "आपने PathLynks पर जो सर्च माँगी थी, वह खुल रही है: ",
      talked: "PathLynks पर हम {what} की बात कर रहे थे। यहाँ आगे बढ़ें?", goOn: "यहाँ आगे बढ़ें", goOnAsk: "{what} पर आगे बात करते हैं।",
      compare: 'इनकी तुलना करने के लिए पेज पर इनके कार्ड का "+ Compare" बटन दबाइए।'
    }
  };
  // 31 Dec (w24): the lines a Hinglish chat shows in Hinglish (the rest of the page lines stay English as before). Not human-vetted.
  PAGE_LINES["hi-Latn"] = Object.assign({}, PAGE_LINES.en, {
    opened: "Site par khola: ", kept: "Aapke baaki filters waise hi rakhe: ", openedPage: "Site par khola. Baat jaari rakhne ke liye tap karein.",
    compare: 'Inhe compare karne ke liye page par inke cards ka "+ Compare" button dabaiye.'
  });
  // The filters of the site's own filter window, a closed list: the only address keys that are read or kept. Ids, paging, menu state, click tracking
  // and the MBBS form's own keys are never in it, and a key nobody has looked at yet is not either.
  var FILTER_KEYS = /^(?:countries|country|states?|cities|city|locations|degree_level|programme_level|programs|durations?|university_type|qs_ranking|acceptance_rate|intakes|medium_of_instruction|post_study_work|work_while_study|scholarships_available|living_cost|on_campus_accommodation_cost)$/;
  // The site's MBBS form puts what the student typed (score or rank, category, gender, home state) into the address and writes a sentence of it into q.
  // The sentence stays when the site's own filter reset takes the keys away, so it is known by its words as well.
  var MBBS_FORM_KEYS = ["mbbs", "destination", "neet_score", "neet_rank", "category", "gender", "budget_idx"];
  function fromMbbsForm(params) {
    return MBBS_FORM_KEYS.some(function (k) { return params.has(k); }) || /^top MBBS colleges in .*\b(?:NEET (?:score|rank)|category|domicile)\b/i.test(params.get("q") || "");
  }
  function addressFilters(params) { // [[key, value]]; "state" of the MBBS form is the home state, not a filter
    var out = [], form = fromMbbsForm(params);
    params.forEach(function (v, k) { if (FILTER_KEYS.test(k) && !(form && k === "state") && v.trim()) out.push([k, v]); });
    return out;
  }
  var UNSEEN_CHARS = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\ufff9-\ufffb]/g; // the joiners Hindi needs stay
  function pageText(v, max) {
    var t = cut(String(v === null || v === undefined ? "" : v).slice(0, 2000).replace(UNSEEN_CHARS, "").replace(/\s+/g, " ").trim(), max).trim();
    return /\S/.test(t.replace(INVIS, "")) ? t : "";
  }
  function attrOf(n, k) { return n && n.getAttribute ? n.getAttribute(k) : null; }
  // Drawn on the page, or not. An open filter window marks the page behind it aria-hidden: those cards are still what the student searched for.
  function onPage(n) {
    try {
      if (!n || n.isConnected === false || (n.closest && n.closest("[hidden]"))) return false;
      if (n.checkVisibility && !n.checkVisibility({ checkVisibilityCSS: true })) return false;
      return Array.prototype.some.call(n.getClientRects(), function (r) { return r.width > 0 && r.height > 0; });
    } catch (e) { return false; }
  }
  // Every match is checked again by `is`, so a page (or a test double) with odd lookups can never put a wrong node in.
  function pick(root, sel, is) {
    try { return Array.prototype.filter.call(root.querySelectorAll(sel), is); } catch (e) { return []; }
  }
  function says(root, sel, re) { return pick(root, sel, function (n) { return re.test(String(n.textContent || "").trim()) && onPage(n); }).length > 0; }
  function hasClass(n, c) { return (" " + String(attrOf(n, "class") || "") + " ").indexOf(" " + c + " ") >= 0; }
  // The value a card shows beside one of its own labels ("QS World Ranking" -> "154 (2024)"); "" when the card has no such label.
  function besideLabel(card, re, max) {
    var label = pick(card, "p, span, dt", function (n) { return re.test(String(n.textContent || "").trim()) && onPage(n); })[0];
    var v = label && label.nextElementSibling;
    return v && onPage(v) ? pageText(v.textContent, max) : "";
  }
  function searchRow(card) {
    var h = pick(card, "h3", onPage)[0], name = h ? pageText(attrOf(h, "title"), 120) || pageText(h.textContent, 120) : "";
    if (!name) return null;
    var place = pick(card, "span.truncate", function (n) { return hasClass(n, "truncate") && onPage(n); })[0];
    var city = place ? pageText(place.textContent, 80) : "", rank = besideLabel(card, /^QS World Ranking$/i, 40);
    var fee = besideLabel(card, /^(?:(?:annual|yearly|tuition|programme|program|course|total) )*(?:fees?|tuition)(?: \([^)]{1,30}\))?:?$/i, 60);
    var row = { name: name };
    if (city) row.city = city;
    if (rank) row.rank = rank;
    if (fee && /\d|free/i.test(fee)) row.fee = fee;
    return row;
  }
  function searchColumn(doc) { return pick(doc, "#open-search-results-col", function (n) { return attrOf(n, "id") === "open-search-results-col"; })[0] || null; }
  // The button of the search's own "Something went wrong": its icon AND its label, in the site's four languages. The notification list and the
  // translation switch have buttons with the same icon, and those say nothing about the search.
  var RETRY_LABEL = /^(?:Retry|दोबारा कोशिश करें|Erneut versuchen|Opnieuw proberen)$/i;
  function searchRetry(doc) {
    return pick(doc, "button", function (b) { return RETRY_LABEL.test(String(b.textContent || "").trim()) && onPage(b) && pick(b, "svg.lucide-refresh-cw", function (s) { return hasClass(s, "lucide-refresh-cw"); }).length > 0; })[0] || null;
  }
  // The states as seen on the live page: while the site searches the results column is MISSING and a heading says so; pulsing placeholders are on a
  // finished page too, so they say nothing. A column with no card yet reads "empty" here; the watcher waits before it believes that.
  function readSearch(doc, params, p) {
    p.at = "search";
    var q = fromMbbsForm(params) ? "" : pageText(params.get("q"), 200), filters = [];
    if (q) p.q = q;
    addressFilters(params).forEach(function (f) {
      var v = pageText(f[1], 120);
      if (filters.length < 12 && v && !/:\/\/|^[a-f0-9]{24}$/i.test(v)) filters.push({ k: f[0], v: v });
    });
    if (filters.length) p.filters = filters;
    // The India NEET page has its own list, with no results column and no search card: open, but not readable from here.
    if ((params.get("mbbs") === "1" && params.get("destination") === "india") || says(doc, "h1, h2, h3", /^Your MBBS college prediction$/i)) { p.state = "unreadable"; return; }
    var col = searchColumn(doc);
    var cards = col ? pick(col, "[data-search-university-card]", function (n) { return attrOf(n, "data-search-university-card") !== null && onPage(n); }) : [];
    var loading = says(doc, "h1, h2, h3", /crunching live data/i);
    var spin = !!col && pick(col, ".animate-spin", function (n) { return hasClass(n, "animate-spin") && onPage(n); }).length > 0;
    if (cards.length) {
      var rows = cards.slice(0, 8).map(searchRow).filter(Boolean);
      p.state = loading || spin ? "loading" : rows.length ? "ready" : "unreadable";
      p.shown = Math.min(200, cards.length);
      if (loading || spin || says(col, "button", /^(?:load more|finding more|show more|next)\b/i)) p.more = true;
      if (rows.length) p.rows = rows;
    } else if (loading) p.state = "loading";
    else if (searchRetry(doc)) p.state = "error";
    else if (says(doc, "h1, h2, h3", /^Create your free account$/i)) p.state = "unreadable";
    else if (says(doc, "p, h1, h2, h3", /^No results for\b|Recommendation Engine\b/i)) p.state = "empty";
    else p.state = col && !spin ? "empty" : "loading";
  }
  function readCompare(doc, p) {
    p.at = "compare";
    var list = [], busy = false;
    pick(doc, "tbody > tr", function (tr) {
      if (attrOf(tr, "aria-hidden") === "true") { busy = true; return false; } // the site's placeholder rows
      if (list.length >= 8 || !onPage(tr)) return false;
      var names = pick(tr, 'p[translate="no"]', function (n) { return attrOf(n, "translate") === "no" && onPage(n); });
      var uni = names[0] ? pageText(names[0].textContent, 120) : "", name = names[1] ? pageText(names[1].textContent, 120) : "";
      if (name) list.push(uni && uni !== "-" ? { name: name, uni: uni } : { name: name });
      return false;
    });
    if (list.length) { p.state = "ready"; p.compare = list; }
    else if (busy) p.state = "loading";
  }
  // The readers of the site's own panels, shared by the signed-in evidence cards and the page state above.
  function portalVisible(node) {
    if (!node || node.hidden || node.isConnected === false || node.disabled ||
        (node.closest && node.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]'))) return false;
    if (node.checkVisibility && !node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
    return Array.prototype.some.call(node.getClientRects(), function (r) { return r.width > 0 && r.height > 0; });
  }
  function visibleControls(container,selector,pattern) {
    return Array.prototype.filter.call(container.querySelectorAll(selector),function(node){
      return portalVisible(node) && (!pattern || pattern.test(node.textContent.replace(/\s+/g," ").trim()));
    });
  }
  function oneVisible(container,selector,pattern) {
    var rows = visibleControls(container,selector,pattern);
    return rows.length===1 ? rows[0] : null;
  }
  function shortlistSection(doc,box) {
    if (doc.querySelectorAll("#shortlist-scope").length!==1) return;
    var h=oneVisible(box,"h3",/^Your Shortlist\s*\(\s*[1-9]\d{0,2}\s*\)$/);
    var hint=h && h.nextElementSibling;
    if (!hint || hint.tagName!=="P" || !portalVisible(hint) ||
        hint.textContent.trim()!=="Programmes you added yourself.") return;
    // Counsellor picks and the priority preview precede this section.
    var grid=h.parentElement.parentElement.nextElementSibling;
    if (!portalVisible(grid)) return;
    return {grid:grid,count:Number(h.textContent.match(/\d+/)[0])};
  }
  function shortlistCell(node) {
    if (!portalVisible(node)) return;
    var value=node.textContent.trim();
    if (value.length<2 || value.length>200 || /^(?:unknown|n\/a)\b|[<>\p{C}@]|https?:|www\.|:\/\//iu.test(value)) return;
    return value;
  }
  function visibleShortlist(doc,scope) {
    var section=shortlistSection(doc,scope.panel);
    if (!section || section.grid!==scope.grid || section.count!==scope.count) return;
    var grid=section.grid, cards=grid.classList.contains("comm-grid");
    if (!cards && !grid.classList.contains("comm-box")) return;
    var items=visibleControls(grid,cards?".comm-box.line":"table.table-box > tbody.table-body > tr");
    if (items.length!==section.count) return;
    var rows=[];
    for (var i=0;i<Math.min(10,items.length);i++) {
      var programme, school;
      if (cards) {
        programme=oneVisible(items[i],"h6.font16r");
        school=programme && programme.nextElementSibling;
        if (!school || school.tagName!=="P") return;
      } else {
        var cells=items[i].children;
        if (cells.length<2 || cells[0].tagName!=="TD" || cells[1].tagName!=="TD") return;
        programme=oneVisible(cells[0],"p.font14r");
        school=oneVisible(cells[1],"p.font14r");
      }
      var a=shortlistCell(school), b=shortlistCell(programme);
      if (!a || !b) return;
      rows.push([a,b]);
    }
    return {title:"Your shortlist",headers:["University","Programme"],rows:rows,
      note:section.count>10?"Showing 10 of "+section.count+" programmes.":"From your open Vidysea shortlist."};
  }
  function readShortlist(doc, p) {
    var box = pick(doc, "#shortlist-scope", function (n) { return attrOf(n, "id") === "shortlist-scope"; })[0], sec = box && shortlistSection(doc, box);
    var list = sec && visibleShortlist(doc, { panel: box, grid: sec.grid, count: sec.count });
    if (!list) return;
    p.at = "shortlist"; p.state = "ready"; p.shown = Math.min(200, sec.count);
    p.rows = list.rows.slice(0, 8).map(function (r) { return { name: pageText(r[1] + ", " + r[0], 120) }; }).filter(function (r) { return r.name; });
  }
  // What the open page shows, as short text: names, places, ranks and the search's own words. Never a field the student typed in, an id, a link or a
  // total. Any page that is not a search, a compare or a shortlist gives its kind and nothing else. null = no page to speak of.
  function readPageSnapshot(doc, win) {
    try {
      var path = String(win.location.pathname || "").replace(/(.)\/+$/, "$1"), p = { v: 1, at: "other", state: "unreadable" };
      if (path === "/search") readSearch(doc, new URLSearchParams(win.location.search || ""), p);
      else if (path === "/course-compare" || path === "/college-compare") readCompare(doc, p);
      else if (path === "/student/shortlisted-programmes" || path === "/student/journey-details") readShortlist(doc, p);
      while (JSON.stringify(p).length > PAGE_STATE_MAX_CHARS && p.rows && p.rows.length > 1) p.rows.pop();
      return p;
    } catch (e) { return null; }
  }
  // A new search keeps the filters the student set in the site's filter window. The words, the programmes, the country and the level are the new
  // search's own; a new country also drops the state and the city ("locations" is a city list), and no other key of the address travels: the MBBS
  // form's keys would make the site ignore the new words. Returns the text to add to the address, and what was kept.
  function keptFilters(search, address) {
    var cur = new URLSearchParams(search), next = new URLSearchParams(address.slice(address.indexOf("?") + 1)), names = [], query = "";
    var moved = String(cur.get("countries") || "") !== String(next.get("countries") || "");
    addressFilters(cur).forEach(function (f) {
      var k = f[0], v = f[1];
      if (/^(?:countries|country|degree_level|programme_level|programs)$/.test(k) || (moved && /^(?:states?|cities|city|locations)$/.test(k))) return;
      query += "&" + encodeURIComponent(k) + "=" + encodeURIComponent(v);
      names.push(k.replace(/_/g, " ") + ": " + pageText(v, 60).replace(/\|/g, ", "));
    });
    return { query: query, names: names };
  }
  // The outcome answer joins the answer of the search turn before it: the follow-up question then has both, inside the server's own limit.
  function joinAnswer(before, more) {
    var b = String(before || "").trim(), m = cut(String(more || "").trim(), CONTEXT_A_MAX), room = CONTEXT_A_MAX - m.length - 1;
    return b && room > 0 ? cut(b, room) + "\n" + m : m || cut(b, CONTEXT_A_MAX);
  }
  // The two optional parts of a turn: what the page shows, and the mark of the one automatic turn after a page settled. Nothing is added otherwise.
  function addPage(body, extra) {
    if (extra && extra.page && JSON.stringify(extra.page).length <= PAGE_STATE_MAX_CHARS) body.page = extra.page;
    if (extra && extra.outcome === true) body.outcome = true;
    return body;
  }

  function buildRequest(cfg, text, pagePath, context, chatId, extra) {
    var headers = { "content-type": "application/json" };
    if (cfg.mode === "key") headers["X-VC-Key"] = cfg.key;
    var url = cfg.turnUrl;
    if (cfg.mode === "key" && /^vck_pub_pathlynks-preprod_[A-Za-z0-9_-]{43}$/.test(cfg.key)) {
      var target = new URL(url);
      target.searchParams.delete("vcPage");
      var path = pagePath === "/pathlynks" ? "/" : typeof pagePath === "string" ? pagePath.replace(/^\/pathlynks\//, "/") : undefined;
      if (Object.prototype.hasOwnProperty.call(PATHLYNKS_PUBLIC_PAGES, path)) target.searchParams.set("vcPage", PATHLYNKS_PUBLIC_PAGES[path]);
      url = target.href;
    }
    return {
      url: url,
      init: {
        method: "POST",
        headers: headers,
        body: JSON.stringify((function () {
          var body = { text: text };
          if (cfg.signinInvite === false) body.invite = false;
          var ctx = contextBody(context);
          if (ctx) body.context = ctx;
          if (typeof chatId === "string" && GUEST_CHAT_RE.test(chatId)) body.chatId = chatId;
          return addPage(body, extra);
        })()),
        credentials: cfg.mode === "proxy" ? "same-origin" : "omit"
      }
    };
  }

  // Seconds to wait, clamped to 1..300; a missing or unreadable header means 60.
  function parseRetryAfter(value, nowMs) {
    if (value === null || value === undefined) return 60;
    var v = String(value).trim();
    var secs;
    if (/^\d+$/.test(v)) secs = parseInt(v, 10);
    else if (/^-/.test(v)) return 60;
    else {
      var t = Date.parse(v);
      if (isNaN(t)) return 60;
      secs = Math.ceil((t - (typeof nowMs === "number" ? nowMs : Date.now())) / 1000);
    }
    return Math.min(300, Math.max(1, secs));
  }

  var STATES = { ok: 1, no_sourced_answer: 1, sign_in_required: 1, escalated: 1 };

  // Where a profile fact came from, in words. An origin the API does not define is shown as nothing, never echoed.
  var FACT_FROM = { pathlynks: "Pathlynks", vidysea: "Vidysea", "student-confirmed": "you confirmed" };

  // Unit C1 (3 Dec): cards and buttons sent as an A2UI v0.9 surface (basic catalog only). The whole surface is checked here; anything
  // outside the closed shape (an unknown component or event, a non-https link, a missing or reused child, a hidden part) drops the whole
  // surface, never part of it. Output is a small tree: {t:"Card"|"Column"|"Row", kids} | {t:"Text", text, v} | {t:"Button", label, open|ask, primary}.
  // The catalog id is an identifier the widget compares, never an address it loads (no URL literal in this file).
  var UI_CATALOG = /^https:\/\/a2ui\.org\/specification\/v0_9\/catalogs\/basic\/catalog\.json$/;
  var UI_CATALOG_VC = /^https:\/\/vidysea\.com\/a2ui\/vc-catalog\/v1\.json$/;
  var UI_ID = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
  // Unit C1 action table: an action id the server may name -> the backend call this browser makes, the only input fields, and the page that shows the
  // result. The server sends {id, inputs} and nothing else; an unknown id, a missing or extra field, or a bad value drops the whole surface.
  var HEX24 = /^[a-f0-9]{24}$/;
  var NO_CTL = /^[^\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\ufff9-\ufffb]*$/;
  var INVIS = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\ufff9-\ufffb]/g;
  function nameOk(v) { return typeof v === "string" && /\S/.test(v.replace(INVIS, "")) && v.length <= 120 && NO_CTL.test(v); }
  // Cards open only the platform's own sites (exact hosts, https, no user info, no port); the same list the server checks.
  var UI_HOSTS = ["dev-new.vidysea.com", "www.vidysea.com", "vidysea.com", "preprodpathlynks.vidysea.com", "pathlynks.vidysea.com"];
  function siteHref(u) {
    try { var x = new URL(u); return x.protocol === "https:" && !x.username && !x.password && !x.port && UI_HOSTS.indexOf(x.hostname) >= 0; } catch (e) { return false; }
  }
  var ACTIONS = {
    "shortlist.add": {
      path: "/api/v1/student/shortlist", page: "/student/shortlisted-programmes",
      fields: ["programme_id", "university_id", "programme_name", "university_name"],
      valid: function (i) { return HEX24.test(i.programme_id) && HEX24.test(i.university_id) && nameOk(i.programme_name) && nameOk(i.university_name); },
      lines: function (i, hi) { return [{ label: hi ? "कोर्स" : "Programme", value: i.programme_name }, { label: hi ? "विश्वविद्यालय" : "University", value: i.university_name }]; },
      // 23 Dec: after a press the student's own list is read back once (the same address, a list of rows): "Shortlisted" is said only of a programme that stands in it.
      listed: function (b, i) { var rows = Array.isArray(b) ? b : b && Array.isArray(b.data) ? b.data : []; return rows.some(function (r) { return !!r && typeof r === "object" && r.programme_id === i.programme_id; }); }
    },
    // 22 Dec (side by side): one name into "Your selected universities". site: the only page origin it runs on, and the origin it is sent to. The site keeps
    // at most 8 and answers 400 to a ninth; it answers 403 to a sign-in that has run out; adding makes it drop the roadmap it had built.
    "pl.university.add": {
      site: PATHLYNKS_SITE, path: "/api/pathlynks-quest/university/select", page: "/career-quest/university-selection",
      fields: ["university_name"],
      valid: function (i) { return nameOk(i.university_name); },
      lines: function (i, hi) { return [{ label: hi ? "विश्वविद्यालय" : "University", value: i.university_name }]; },
      body: function (i) { return { action: "add", name: i.university_name, location: "", type: "Other", source: "own" }; },
      says: function (status) { return status === 400 || status === 409 ? "full" : status === 401 || status === 403 ? "signin" : status === 0 || status >= 500 ? "unsure" : "fail"; }
    }
  };
  function actionOk(a) {
    if (!a || typeof a !== "object" || a.type !== "act" || !keysOnly(a, ["type", "id", "inputs"]) || typeof a.id !== "string" || !own(ACTIONS, a.id)) return null;
    var t = ACTIONS[a.id], i = a.inputs;
    if (!i || typeof i !== "object" || Array.isArray(i) || Object.keys(i).length !== t.fields.length) return null;
    for (var k = 0; k < t.fields.length; k += 1) if (!own(i, t.fields[k]) || typeof i[t.fields[k]] !== "string") return null;
    if (!t.valid(i)) return null;
    var inputs = {};
    t.fields.forEach(function (f) { inputs[f] = i[f]; });
    return { id: a.id, inputs: inputs };
  }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function keysOnly(o, allowed) { return Object.keys(o).every(function (k) { return allowed.indexOf(k) >= 0; }); }
  // 5 Dec 2026 (Umesh: whatever the student does in VC must happen on the site too): the one page action a reply may carry, "open" with an https
  // address and a short label, or null. Where it may run (this page's own site, the /search path) is decided at run time (runHostAction).
  // The pages a reply may open by itself: the link of every entry in the engine's tool catalog (an engine test compares the two lists).
  var OPEN_PAGES = [
    "/ai-university-finder-study-abroad",
    "/career-compare",
    "/career-library",
    "/career-quest",
    "/career-quest/know-yourself",
    "/college-compare",
    "/course-compare",
    "/dashboard",
    "/discover",
    "/favorite",
    "/mbbs/student",
    "/my-academics",
    "/my-matches",
    "/my-report",
    "/packages",
    "/profile",
    "/resource-library",
    "/search?q=universities",
    "/student/applications/journey/offers",
    "/student/journey-details",
    "/student/journey-details?section=applications",
    "/student/journey-details?section=documents",
    "/student/journey-details?section=favourites",
    "/student/journey-details?section=journey",
    "/student/journey-details?section=scholarships",
    "/student/journey-details?section=shortlisted",
    "/student/journey-details?section=testreq",
    "/student/journey-details?section=tools",
    "/student/journey-details?section=visa",
    "/student/sop-architect",
    "/student/test-score",
    "/student/tools/cost_calculator",
    "/student/tools/doc_quality_checker",
    "/student/tools/document_checklist",
    "/student/tools/gpa_calculator",
    "/student/tools/loan_estimator",
    "/student/tools/offer_comparison",
    "/student/tools/predeparture_checklist",
    "/student/tools/profile_strength",
    "/student/tools/scholarship_finder",
    "/student/tools/visa_readiness",
    "/subject-selection"
  ];
  function normalizeHostAction(h) {
    if (!h || typeof h !== "object" || Array.isArray(h)) return null;
    var keys = Object.keys(h);
    if (keys.length !== 3 || h.type !== "open" || typeof h.url !== "string" || typeof h.label !== "string") return null;
    if (!/^https:\/\/[^\s<>"'\\]+$/.test(h.url) || h.url.length > 600 || !h.label || h.label.length > 200) return null;
    return { url: h.url, label: h.label };
  }
  function normalizeUi(ui) {
    if (!Array.isArray(ui) || ui.length !== 2) return null;
    var c = ui[0], u = ui[1];
    if (!c || typeof c !== "object" || !u || typeof u !== "object" || c.version !== "v0.9" || u.version !== "v0.9") return null;
    if (!keysOnly(c, ["version", "createSurface"]) || !keysOnly(u, ["version", "updateComponents"])) return null;
    var cs = c.createSurface, uc = u.updateComponents;
    if (!cs || !uc || typeof cs !== "object" || typeof uc !== "object" || typeof cs.catalogId !== "string" || !(UI_CATALOG.test(cs.catalogId) || UI_CATALOG_VC.test(cs.catalogId)) || !keysOnly(cs, ["surfaceId", "catalogId"]) || !keysOnly(uc, ["surfaceId", "components"]) || typeof cs.surfaceId !== "string" || !UI_ID.test(cs.surfaceId) || cs.surfaceId !== uc.surfaceId) return null;
    var list = uc.components;
    if (!Array.isArray(list) || !list.length || list.length > 48) return null;
    var byId = Object.create(null), n = 0;
    for (var i = 0; i < list.length; i += 1) {
      var x = list[i];
      if (!x || typeof x !== "object" || typeof x.id !== "string" || !UI_ID.test(x.id) || x.id in byId) return null;
      byId[x.id] = x; n += 1;
    }
    var seen = Object.create(null), count = 0, vc = UI_CATALOG_VC.test(cs.catalogId);
    function httpsOk(u) { return typeof u === "string" && /^https:\/\/[^\s<>"'\\]+$/.test(u) && siteHref(u) ? sanitizeUrl(u) : ""; }
    function strOk(v, max) { return typeof v === "string" && /\S/.test(v.replace(INVIS, "")) && v.length <= max && NO_CTL.test(v); }
    function idOk(k) { return typeof k === "string" && UI_ID.test(k); }
    function walk(id, depth) {
      if (!idOk(id) || !(id in byId) || id in seen || depth > 8) return null;
      seen[id] = 1; count += 1;
      var x = byId[id];
      // The four VC components: only under the VC catalog, leaves of the tree, every field checked.
      if (x.component === "ToolCard" || x.component === "Chips" || x.component === "StepList" || x.component === "ConfirmCard") {
        if (!vc) return null;
        if (x.component === "ToolCard") {
          if (!keysOnly(x, ["id", "component", "label", "purpose", "open"]) || !strOk(x.label, 300) || !strOk(x.purpose, 300) || !x.open || typeof x.open !== "object" || !keysOnly(x.open, ["href", "label"]) || (own(x.open, "label") && !strOk(x.open.label, 30))) return null;
          var oh = httpsOk(x.open.href);
          return oh && /^https:/.test(oh) ? { t: "ToolCard", label: x.label, purpose: x.purpose, open: oh, openLabel: own(x.open, "label") ? x.open.label : "Open" } : null;
        }
        if (x.component === "Chips") {
          if (!keysOnly(x, ["id", "component", "items"]) || !Array.isArray(x.items) || !x.items.length || x.items.length > 3) return null;
          var items = [];
          for (var ci = 0; ci < x.items.length; ci += 1) {
            var it = x.items[ci];
            if (!it || typeof it !== "object" || !keysOnly(it, ["label", "ask"]) || !strOk(it.label, 60) || !strOk(it.ask, 200)) return null;
            items.push({ label: it.label, ask: it.ask.trim() });
          }
          return { t: "Chips", items: items };
        }
        if (x.component === "StepList") {
          if (!keysOnly(x, ["id", "component", "steps"]) || !Array.isArray(x.steps) || !x.steps.length || x.steps.length > 8 || !x.steps.every(function (z) { return strOk(z, 300); })) return null;
          return { t: "StepList", steps: x.steps.slice() };
        }
        if (!keysOnly(x, ["id", "component", "title", "fields", "tickBox", "button"]) || !strOk(x.title, 300) || !Array.isArray(x.fields) || x.fields.length > 8 || (own(x, "tickBox") && !strOk(x.tickBox, 200))) return null;
        var fields = [];
        for (var fi = 0; fi < x.fields.length; fi += 1) {
          var fd = x.fields[fi];
          if (!fd || typeof fd !== "object" || !keysOnly(fd, ["label", "value"]) || !strOk(fd.label, 60) || !strOk(fd.value, 200)) return null;
          fields.push({ label: fd.label, value: fd.value });
        }
        var bt = x.button, ba = bt && typeof bt === "object" ? bt.action : null;
        if (!bt || typeof bt !== "object" || !keysOnly(bt, ["label", "action"]) || !strOk(bt.label, 60) || !ba || typeof ba !== "object") return null;
        var cc = { t: "ConfirmCard", title: x.title, fields: fields, tick: own(x, "tickBox") ? x.tickBox : "", label: bt.label };
        if (ba.type === "open" && keysOnly(ba, ["type", "href"])) { var bh = httpsOk(ba.href); if (!bh || !/^https:/.test(bh)) return null; cc.open = bh; }
        else if (ba.type === "ask" && keysOnly(ba, ["type", "text"]) && strOk(ba.text, 200)) cc.ask = ba.text.trim();
        else { var act = ba.type === "act" ? actionOk(ba) : null; if (!act || !cc.tick) return null; cc.act = act; }
        return cc;
      }
      if (x.component === "Text") {
        if (!keysOnly(x, ["id", "component", "text", "variant"]) || typeof x.text !== "string" || !x.text || x.text.length > 300) return null;
        if (own(x, "variant") && ["h5", "body", "caption"].indexOf(x.variant) < 0) return null;
        return { t: "Text", text: x.text, v: own(x, "variant") ? x.variant : "body" };
      }
      if (x.component === "Card") {
        if (!keysOnly(x, ["id", "component", "child"])) return null;
        var k = walk(x.child, depth + 1);
        return k ? { t: "Card", kids: [k] } : null;
      }
      if (x.component === "Column" || x.component === "Row") {
        var max = x.component === "Row" ? 6 : 12;
        if (!keysOnly(x, ["id", "component", "children"]) || !Array.isArray(x.children) || !x.children.length || x.children.length > max) return null;
        var kids = [];
        for (var j = 0; j < x.children.length; j += 1) { var kk = walk(x.children[j], depth + 1); if (!kk) return null; kids.push(kk); }
        return { t: x.component, kids: kids };
      }
      if (x.component === "Button") {
        if (!keysOnly(x, ["id", "component", "child", "variant", "action"]) || (own(x, "variant") && x.variant !== "primary")) return null;
        var lab = byId[x.child];
        var label = lab && lab.component === "Text" ? walk(x.child, depth + 1) : null;
        var a = x.action, ev = a && typeof a === "object" && keysOnly(a, ["event"]) ? a.event : null;
        if (!label || !ev || typeof ev !== "object" || !keysOnly(ev, ["name", "context"]) || !ev.context || typeof ev.context !== "object") return null;
        var b = { t: "Button", label: label.text.slice(0, 60), primary: x.variant === "primary" };
        if (ev.name === "vc_open" && keysOnly(ev.context, ["url"]) && typeof ev.context.url === "string" && /^https:\/\/[^\s<>"'\\]+$/.test(ev.context.url)) {
          var href = sanitizeUrl(ev.context.url);
          if (!href || !/^https:/.test(href)) return null;
          b.open = href;
        } else if (ev.name === "vc_ask" && keysOnly(ev.context, ["text"]) && typeof ev.context.text === "string" && ev.context.text.trim() && ev.context.text.length <= 200) {
          b.ask = ev.context.text.trim();
        } else return null;
        return b;
      }
      return null;
    }
    var tree = "root" in byId ? walk("root", 0) : null;
    return tree && count === n ? tree : null; // count === n: nothing in the list is left unreachable
  }

  // claims[].refs are indexes into sources (the sources that back that claim, in the claim's order); profile is the profile facts the answer used.
  function normalizeReply(body) {
    var b = body && typeof body === "object" ? body : {};
    var claims = [], sources = [], profile = [], at = Object.create(null); // at: source id -> index in sources (no prototype, so "__proto__" is just an unknown id)
    (Array.isArray(b.sources) ? b.sources : []).slice(0, 20).forEach(function (s) {
      if (!s || typeof s !== "object") return;
      var href = sanitizeUrl(s.url);
      var title = typeof s.title === "string" && s.title ? s.title.slice(0, 500) : href || "";
      if (!title) return;
      if (typeof s.id === "string" && s.id && !(s.id in at)) at[s.id] = sources.length;
      // r36 (13 Dec): a page the reply text names by its bare path, added by the engine only so the path can become a link; not a web source.
      sources.push(typeof s.id === "string" && s.id.indexOf("pathlynks-page-") === 0 ? { title: title, href: href, page: true } : { title: title, href: href });
    });
    (Array.isArray(b.claims) ? b.claims : []).forEach(function (c) {
      if (c && typeof c === "object" && typeof c.text === "string" && c.text) {
        var refs = [];
        (Array.isArray(c.sourceIds) ? c.sourceIds : []).slice(0, 20).forEach(function (id) {
          if (typeof id === "string" && id in at && refs.indexOf(at[id]) < 0) refs.push(at[id]);
        });
        claims.push({ text: c.text.slice(0, 2000), unverified: c.status === "unverified", refs: refs });
      }
    });
    (Array.isArray(b.profileFactsUsed) ? b.profileFactsUsed : []).forEach(function (f) {
      if (profile.length >= 10 || !f || typeof f !== "object" || typeof f.key !== "string" || !f.key || typeof f.value !== "string" || !f.value) return;
      var from = typeof f.source === "string" && Object.prototype.hasOwnProperty.call(FACT_FROM, f.source) ? FACT_FROM[f.source] : "";
      // a value cut to fit ends with an ellipsis, so it does not read as the whole value; a cut never leaves half of a two-unit character
      var value = f.value;
      if (value.length > 200) { value = value.slice(0, 199); if (/[\ud800-\udbff]$/.test(value)) value = value.slice(0, -1); value += "…"; }
      profile.push({ key: f.key.slice(0, 128), value: value, from: from });
    });
    return {
      state: STATES[b.state] ? b.state : "ok",
      message: typeof b.message === "string" ? b.message : "",
      claims: claims.slice(0, 20),
      sources: sources,
      profile: profile,
      // Source trail step 5: the only accepted marker; any other value is ignored, never shown
      modelKnowledge: b.answerBasis === "model_knowledge",
      // 30 Nov "help, then tell": exactly true only; any other value (a string, a number, a missing field) is no suggestion
      signInSuggested: b.signInSuggested === true,
      // Unit C1: cards and buttons, or null when absent or outside the closed shape
      ui: b.ui === undefined ? null : normalizeUi(b.ui),
      hostAction: normalizeHostAction(b.hostAction)
    };
  }

  // One chat turn. Never throws. kind: reply | unavailable | rate | error | network.
  // B2-1 step 1 (6 Dec): the lead line a guest sees while the answer is written (a short sentence made by code, plus at most two platform tool links).
  // Checked here, never trusted: text only, links https only. Returns {text, tools:[{label, href}]} or null.
  function normalizeLead(d) {
    if (!d || typeof d !== "object" || typeof d.text !== "string" || !d.text || d.text.length > 300) return null;
    var tools = [];
    (Array.isArray(d.tools) ? d.tools : []).slice(0, 6).forEach(function (t) {
      if (tools.length >= 2 || !t || typeof t !== "object" || typeof t.label !== "string" || !t.label || typeof t.url !== "string") return;
      var href = sanitizeUrl(t.url);
      if (!href || !/^https:/.test(href)) return;
      tools.push({ label: t.label.slice(0, 80), href: href });
    });
    return { text: d.text, tools: tools };
  }
  // Server-sent events: blocks split by a blank line; each has an "event:" line and "data:" lines. Returns {events, rest} (rest = an unfinished block).
  function parseSse(buf) {
    var blocks = buf.replace(/\r\n?/g, "\n").split("\n\n");
    var rest = blocks.pop();
    var events = [];
    blocks.forEach(function (b) {
      var name = "message", data = [];
      b.split("\n").forEach(function (line) {
        if (line.indexOf("event:") === 0) name = line.slice(6).trim();
        else if (line.indexOf("data:") === 0) data.push(line.slice(5).replace(/^ /, ""));
      });
      if (!data.length) return;
      try { events.push({ name: name, data: JSON.parse(data.join("\n")) }); } catch (e) { /* an unreadable event is skipped */ }
    });
    return { events: events, rest: rest };
  }
  // Reads the stream; calls onEvent for each event as it arrives (falls back to reading the whole text when the body is not a stream).
  // signal: the turn's abort signal; an abort (user close, the 130 s ceiling) cancels the read, so a turn that hangs after its lead still ends.
  async function readSse(res, onEvent, signal) {
    if (res.body && typeof res.body.getReader === "function" && typeof TextDecoder === "function") {
      var reader = res.body.getReader(), dec = new TextDecoder("utf-8"), buf = "";
      if (signal) {
        if (signal.aborted) { try { reader.cancel(); } catch (e) { /* already closed */ } throw new Error("aborted"); }
        signal.addEventListener("abort", function () { try { reader.cancel(); } catch (e) { /* already closed */ } }, { once: true });
      }
      for (;;) {
        var chunk = await reader.read();
        if (signal && signal.aborted) throw new Error("aborted"); // a cancelled read reports done; an abort is still a dropped turn
        if (chunk.done) break;
        buf += dec.decode(chunk.value, { stream: true });
        var got = parseSse(buf);
        buf = got.rest;
        got.events.forEach(onEvent);
      }
      buf += dec.decode();
      parseSse(buf + "\n\n").events.forEach(onEvent);
      return;
    }
    parseSse((await res.text()) + "\n\n").events.forEach(onEvent);
  }

  function isEventStream(res) {
    return res.status === 200 && /^text\/event-stream/i.test(res.headers && typeof res.headers.get === "function" ? String(res.headers.get("content-type") || "") : "");
  }
  // One turn sent as a stream (guest and signed-in): the lead goes to onLead as it arrives; the turn (or an error) ends it. Answers {ok, status, body} as the
  // plain JSON response would have. A stream that ends with neither is a failed turn; a read that breaks before the turn throws.
  async function readTurnStream(res, onLead, signal) {
    var out = { ok: false, status: 502, body: null };
    try {
      await readSse(res, function (ev) {
        if (!ev || !ev.data) return;
        if (ev.name === "lead") { var l = normalizeLead(ev.data); if (l && typeof onLead === "function") { try { onLead(l); } catch (e) { /* a failing lead never breaks the turn */ } } }
        else if (ev.name === "turn") { out = { ok: true, status: 200, body: ev.data }; }
        else if (ev.name === "error" && typeof ev.data.status === "number") { out = { ok: false, status: ev.data.status, body: ev.data.body }; }
      }, signal);
    } catch (e) {
      if (!out.body) throw e;
    }
    return out;
  }

  async function send(cfg, text, fetchImpl, signal, pagePath, context, chatId, onLead, extra) {
    if (cfg && cfg.mode === "token") return { kind: "unavailable" }; // signed-in direct mode never uses the anonymous route
    var req = buildRequest(cfg, text, pagePath, context, chatId, extra);
    req.init.headers["Accept"] = "text/event-stream, application/json";
    var f = fetchImpl || (root.fetch && root.fetch.bind(root));
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 130000) : null;
    if (ctl) req.init.signal = ctl.signal;
    var cancel = function () { if (ctl) ctl.abort(); };
    if (signal) { if (signal.aborted) cancel(); else signal.addEventListener("abort", cancel, {once:true}); }
    // The 130 s ceiling and the caller's abort cover the whole turn, including reading a stream after its lead.
    try {
      return await sendBody(f, req, onLead, ctl);
    } finally {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", cancel);
    }
  }

  async function sendBody(f, req, onLead, ctl) {
    var res;
    try {
      res = await f(req.url, req.init);
    } catch (e) {
      return { kind: "network" };
    }
    var status = res.status, ok = res.ok, streamed = false;
    var body = null;
    if (isEventStream(res)) {
      streamed = true;
      try {
        var got = await readTurnStream(res, onLead, ctl ? ctl.signal : null);
        ok = got.ok; status = got.status; body = got.body;
      } catch (e) {
        return { kind: "network" };
      }
    }
    if (status === 401 || status === 403) return { kind: "unavailable" };
    if (status === 429) return { kind: "rate", wait: parseRetryAfter(!streamed && res.headers && res.headers.get ? res.headers.get("retry-after") : null) };
    if (!streamed) { try { body = await res.json(); } catch (e) { /* non-JSON body */ } }
    if (!ok || !body || typeof body !== "object") {
      var helpline = body && typeof body.helpline === "string" ? body.helpline.slice(0, 300) : "";
      return { kind: "error", status: status, helpline: helpline };
    }
    var r = normalizeReply(body);
    r.kind = "reply";
    return r;
  }

  // ---- signed-in direct mode (signed-in-token-hook) ----------------------------------------------------------
  // The page's own route signs a short-lived token for the signed-in student; the window keeps it in a variable (never storage, a cookie, the
  // DOM or a log line) and calls VC with it as a bearer header. Only the call to the page's own route may carry the page's cookies.

  function signedOutError() {
    var e = new Error("signed out");
    e.signedOut = true; // the site's route answered 401/403 (or named another student): show the sign-in message
    return e;
  }

  // o: { tokenUrl, transport(url, init), now?, credentials?, getHeaders? }. get(stale) resolves {token, exp, studentId}; clear() ends the session.
  function createTokenSession(o) {
    var now = typeof o.now === "function" ? o.now : Date.now;
    var cur = null, pending = null, studentId = "", ctl = null, gone = false;
    var setT = typeof o.setTimer === "function" ? o.setTimer : function (fn, ms) { return setTimeout(fn, ms); }; // tests inject both
    var clearT = typeof o.clearTimer === "function" ? o.clearTimer : function (h) { clearTimeout(h); };
    function fresh(t) { return !!t && t.exp - now() >= TOKEN_REFRESH_MS; }
    function ask() {
      if (pending) return pending; // calls made while a request is out share it
      var run = (async function () {
        await null; // yield first, so `pending` is set before anything below can clear it
        var timer = null;
        try {
          if (gone) throw new Error("closed");
          // The whole exchange with the site's route (headers, request, body) races a 15 s timer: a route that never answers must not leave `pending` set for ever.
          var deadline = new Promise(function (resolve, reject) {
            timer = setT(function () {
              if (ctl) { try { ctl.abort(); } catch (e) { /* already done */ } }
              reject(new Error("token route timed out"));
            }, TOKEN_ROUTE_TIMEOUT_MS);
          });
          var exchange = (async function () {
            var extra = null;
            if (o.getHeaders) { try { extra = await o.getHeaders(); } catch (e) { if (gone) throw e; throw signedOutError(); } } // the host's own login hook refused: no session there (not a route that did not answer)
            var headers = { accept: "application/json" };
            if (extra && typeof extra.forEach === "function") extra.forEach(function (v, k) { headers[String(k).toLowerCase()] = v; });
            else if (extra && typeof extra === "object") Object.keys(extra).forEach(function (k) { headers[k.toLowerCase()] = extra[k]; });
            ctl = typeof AbortController === "function" ? new AbortController() : null;
            var init = { method: "POST", headers: headers, credentials: o.credentials || "same-origin", redirect: "manual", cache: "no-store" }; // a redirect (to a login page) is seen, never followed
            if (ctl) init.signal = ctl.signal;
            var res = await o.transport(o.tokenUrl, init);
            if (gone) throw new Error("closed");
            if (!res) throw new Error("token route unavailable");
            // Only "no answer" is a plain Error (transport error, timeout, 5xx, 408, 429). Every other answer that is not a good token means signed out.
            if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) throw signedOutError();
            if (res.status >= 500 || res.status === 408 || res.status === 429 || !(res.status >= 100)) throw new Error("token route unavailable");
            if (res.status !== 200) throw signedOutError();
            var body = null;
            try { body = await res.json(); } catch (e) { body = null; }
            return body;
          })();
          exchange.catch(function () { /* when the timer wins, a late failure here is not an unhandled rejection */ });
          var b = await Promise.race([exchange, deadline]);
          if (!b || typeof b !== "object" || Array.isArray(b)) throw signedOutError(); // a 200 that is not the token answer (a login page)
          var exp = typeof b.expiresAt === "string" ? Date.parse(b.expiresAt) : NaN;
          if (typeof b.token !== "string" || !TOKEN_RE.test(b.token) || typeof b.studentId !== "string" || !STUDENT_ID_RE.test(b.studentId) || !(exp > now())) {
            throw signedOutError();
          }
          if (studentId && studentId !== b.studentId) throw signedOutError(); // one window serves one student
          studentId = b.studentId;
          cur = { token: b.token, exp: exp, studentId: b.studentId };
          return cur;
        } catch (e) {
          if (e && e.signedOut) cur = null;
          throw e;
        } finally {
          if (timer !== null) clearT(timer);
          if (pending === run) pending = null;
          ctl = null;
        }
      })();
      pending = run;
      return run;
    }
    return {
      // An idle chat needs the site's current login, even while a previously
      // issued token is valid. Never fall back to that token on this check.
      renew: ask,
      who: function () { return studentId; }, // R37-12: the student this window served ("" before the first token)
      // stale: the token a call just got a 401 with; a newer fresh one already fetched for another call is reused
      get: function (stale) {
        if (gone) return Promise.reject(new Error("closed"));
        if (cur && fresh(cur) && cur.token !== stale) return Promise.resolve(cur);
        var held = cur;
        return ask().catch(function (e) {
          // A refresh that failed for any reason but "signed out" (500, network, timeout) keeps the token the window still holds, while it has life
          // and is not the one VC just refused: the student's chat goes on, and the next call asks the route again.
          if (!gone && held && !(e && e.signedOut) && held.token !== stale && held.exp > now()) return held;
          throw e;
        });
      },
      clear: function () { gone = true; cur = null; if (ctl) { try { ctl.abort(); } catch (e) { /* already done */ } } }
    };
  }

  // o: { apiBase, transport, tokens? } or the token session options. call(path, init) sends one call to VC's /v1/students/{id}/chat<path>
  // with the bearer header and no cookies; a 401 gets one fresh token and one retry, never a loop.
  function createDirectClient(o) {
    var tokens = o.tokens || createTokenSession(o);
    var base = String(o.apiBase || "").replace(/\/+$/, "");
    function sendOnce(t, path, init, outside) {
      var headers = { authorization: "Bearer " + t.token, accept: init.stream === true ? "text/event-stream, application/json" : "application/json" };
      if (init.body !== undefined) headers["content-type"] = "application/json";
      return o.transport(base + "/v1/students/" + encodeURIComponent(t.studentId) + (outside ? "" : "/chat") + path, // 28 Dec: outside = a student route that is not under /chat (handover)
        Object.assign({}, init, { stream: undefined, headers: headers, credentials: "omit", redirect: "error", cache: "no-store" }));
    }
    function cancelled(init) { return !!(init.signal && init.signal.aborted); }
    async function call(path, init, singleAttempt, outside) {
      var i = init || {};
      var t = await tokens.get();
      if (cancelled(i)) throw new Error("Cancelled");
      var res = await sendOnce(t, path, i, outside);
      if (!res || res.status !== 401 || singleAttempt) return res;
      t = await tokens.get(t.token);
      if (cancelled(i)) throw new Error("Cancelled");
      return sendOnce(t, path, i, outside);
    }
    return {
      call: call, tokens: tokens,
      // VC's own voice route; the proxy's differs (it names the thread in the body)
      voicePath: function (threadId) { return "/threads/" + encodeURIComponent(threadId) + "/voice/sessions"; }
    };
  }

  // ---- UI ---------------------------------------------------------------------------------------------------

  function css(cfg) {
    return [
      ":host{all:initial}",
      "*{box-sizing:border-box}",
      // T-068 theme: Vidysea navy #0a1e44 is the default --c (data-vc-color overrides it), sky #3cb2fb, gold #eaaa43, Pathlynks gradient #5b6bff -> #8b5cf6. Font stacks only: nothing is fetched (W1).
      ".root{position:fixed;right:16px;bottom:calc(16px + var(--lift,0px));z-index:2147483000;font:16px/1.45 Inter,Montserrat,Poppins,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink)}",
      // T-073: every colour the theme changes is a variable on the root. The light block is the v1.2.0 look; dark applies under data-theme=dark. The partner colour (--c, --ct) is set inline by mount and is in neither.
      ".root{" + themeVars(THEME.light) + "}",
      ".root[data-theme=dark]{color-scheme:dark;" + themeVars(THEME.dark) + "}",
      // auto follows the system setting with one CSS media query (no script reads it): the same dark table, so the two blocks cannot drift
      "@media (prefers-color-scheme:dark){.root[data-theme=auto]{color-scheme:dark;" + themeVars(THEME.dark) + "}}",
      ".bubble{width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:var(--logo-bg);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(10,30,68,.35),0 0 0 3px rgba(60,178,251,.35);padding:0}",
      ".bubble svg{width:28px;height:34px}", // 1 Dec: the Vidysea logo on white (its paths carry their own colours)
      ".panel{position:fixed;right:12px;bottom:calc(84px + var(--lift,0px));max-width:calc(100vw - 16px);width:min(440px,calc(100vw - 24px));height:max(240px,min(max(380px,min(560px,62vh)),calc(100vh - 100px - var(--lift,0px))));height:max(240px,min(max(380px,min(560px,62dvh)),calc(100dvh - 100px - var(--lift,0px))));background:var(--bg);border:1px solid var(--edge);border-radius:16px;box-shadow:0 12px 40px rgba(10,30,68,.28);display:flex;flex-direction:column;overflow:hidden}",
      // 23 Dec: an open application draft needs room to be read and edited, so the panel uses the height of the window. A size the student chose (inline), the dock and the page layout win.
      ".root[data-draft=open] .panel{height:max(240px,min(720px,calc(100vh - 100px - var(--lift,0px))));height:max(240px,min(720px,calc(100dvh - 100px - var(--lift,0px))))}",
      ".panel[hidden]{display:none}",
      ".bubble[hidden],.close[hidden]{display:none}",
      ".nudge{position:absolute;right:0;bottom:68px;width:max-content;max-width:min(260px,calc(100vw - 32px));display:flex;align-items:flex-start;gap:4px;padding:10px 6px 10px 12px;background:var(--bg);color:var(--ink);border:1px solid var(--edge);border-radius:14px 14px 4px 14px;box-shadow:0 6px 18px rgba(10,30,68,.22);font-size:.9rem;line-height:1.35}",
      ".nudge[hidden]{display:none}",
      ".nudge .nudge-open{all:unset;cursor:pointer;flex:1}",
      ".nudge .nudge-x{border:0;background:none;color:inherit;cursor:pointer;font-size:1.1rem;line-height:1;min-width:32px;min-height:32px;margin:-6px -2px -6px 0;padding:0;opacity:.7}",
      ".nudge .nudge-open:focus-visible,.nudge .nudge-x:focus-visible{outline:3px solid #f0a100;outline-offset:2px;border-radius:6px}", // review: all:unset removed the shared focus ring
      "@media (prefers-reduced-motion:no-preference){.nudge{animation:vcnudge .25s ease-out}@keyframes vcnudge{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}}", // an author display rule beats the hidden attribute
      // T-073 page layout: the panel is the viewport; the footer, composer and crisis rules are the same rules as in the floater
      ".root[data-layout=page] .panel{position:fixed;top:0;right:0;bottom:0;left:0;width:auto;height:auto;max-width:none;max-height:none;border:0;border-radius:0;box-shadow:none}",
      ".root[data-layout=page] .grip,.root[data-layout=page] .grip-tl{display:none}",
      // 22 Dec (side by side): the open chat as a column beside the page (layoutDock makes the room). The round button would sit on the message box; the header has the close button.
      ".root.docked .panel{top:70px;right:0;bottom:var(--lift,0px);left:auto;width:360px;height:auto;max-width:none;border-width:0 0 0 1px;border-radius:0}",
      ".root.docked .bubble,.root.docked .grip{display:none}",
      ".root[data-layout=page] .head{cursor:default}",
      ".root[data-layout=page] .log{overscroll-behavior:contain}",
      ".head{flex:none;position:relative;display:flex;align-items:center;gap:6px;padding:8px 6px 11px 12px;background:var(--c);color:var(--ct);cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}",
      ".head::after{content:\"\";position:absolute;left:0;right:0;bottom:0;height:3px;background:linear-gradient(90deg,#3cb2fb,#5b6bff,#8b5cf6)}",
      ".mark{flex:none;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#5b6bff,#8b5cf6);color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px rgba(255,255,255,.3)}",
      ".mark svg{width:18px;height:18px;fill:currentColor}",
      ".head h2{flex:1;min-width:0;margin:0 0 0 2px;font-size:1rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".modes{display:flex;flex:none;border:1px solid currentColor;border-radius:999px;overflow:hidden}",
      ".modes[hidden],.pop[hidden]{display:none}",
      ".mode{min-height:36px;padding:0 10px;border:0;background:transparent;color:inherit;font:inherit;font-size:.8rem;font-weight:600;cursor:pointer}",
      ".mode[aria-pressed=true]{background:var(--ct);color:var(--c)}",
      ".hbtn,.pop,.close{flex:none;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-size:1.15rem;line-height:1;cursor:pointer;border-radius:50%}",
      // tap targets: Close and the new-window button keep the 44 px of v1.1.0 at every width; the two sheet buttons are smaller so the title keeps its room
      ".hbtn{width:38px;height:38px}",
      ".pop,.close{width:44px;height:44px}",
      ".close{font-size:1.4rem}",
      ".hbtn svg{width:20px;height:20px;fill:currentColor;vertical-align:middle}",
      ".hbtn[aria-expanded=true]{background:var(--ct);color:var(--c)}",
      // T-SI-1 (Vidysea retest 00062, 2 Dec): pending "Save to your profile?" items squeezed the conversation to 24 px. The conversation's
      // basis is 30% of the panel and the memory sheet shrinks 1.5 times as fast, so the two share the free height and both scroll; no fixed floor,
      // so the footer with the helpline still fits on a short panel (F1).
      ".log{flex:1 1 30%;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding:12px}",
      ".root:not([data-layout=page]) .log>:first-child{margin-top:auto}", // default height floor 380 = MIN_H so the first drag or resize never jumps; 30 Nov (Umesh): messages sit at the bottom above the input and scroll up, like a chat; once the log overflows the auto margin is 0
      ".m{max-width:88%;padding:10px 14px;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.95rem}",
      ".me{align-self:flex-end;background:var(--c);color:var(--ct);border-bottom-right-radius:4px}",
      ".bot{align-self:flex-start;background:var(--card);border:1px solid var(--line);border-bottom-left-radius:4px;box-shadow:0 1px 2px rgba(10,30,68,.06)}",
      ".welcome{position:relative}", // 30 Nov (Umesh): the greeting is an ordinary first chat message (no full-width banner) so it does not read as a fixed header
      ".wt{display:block;margin-bottom:4px;font-size:1.05rem;color:var(--navy)}",
      ".note{align-self:flex-start;background:var(--note-bg);border:1px solid #eaaa43}",
      ".crisis{align-self:flex-start;background:var(--crisis-bg);border:2px solid var(--red)}",
      ".err{align-self:flex-start;background:var(--card);border:1px solid var(--red);color:var(--red-ink)}",
      // the answer card: one row per claim (its text, an amber tag when not verified, the chips of its own sources), then a Sources row and a From your profile row
      ".claims{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:8px;white-space:normal;font-size:.88rem;color:var(--ink-2)}",
      ".claims li{position:relative;padding-left:16px}",
      ".claims li::before{content:\"\";position:absolute;left:1px;top:.5em;width:7px;height:7px;border-radius:50%;background:#3cb2fb}",
      ".claims li.uv::before{background:#eaaa43}",
      ".claims.answer{margin:0;font-size:inherit;color:inherit;white-space:pre-wrap}",
      ".claims.answer li:only-child{padding-left:0}",
      ".claims.answer li:only-child::before{content:none}",
      ".ct{display:block}",
      ".refs{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}",
      ".chip{display:inline-block;max-width:100%;padding:2px 9px;border-radius:10px;background:var(--chip-bg);border:1px solid var(--chip-line);color:var(--navy);font-size:.75rem;font-weight:600;line-height:1.45;text-decoration:none;overflow-wrap:anywhere}",
      "a.chip{color:var(--link);text-decoration:underline}",
      "a.chip::after{content:\" \\2197\"}",
      ".flag{display:inline-block;margin-top:4px;padding:1px 9px;border-radius:10px;background:var(--warn-bg);border:1px solid #eaaa43;color:var(--warn-ink);font-size:.72rem;font-weight:700}",
      ".used,.srclist{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;white-space:normal}",
      ".src,.used{margin-top:10px;padding-top:8px;border-top:1px solid var(--rule);white-space:normal}",
      ".src>summary{cursor:pointer;list-style:none;display:inline-flex;align-items:center;gap:4px;min-height:24px}",
      ".src>summary::-webkit-details-marker{display:none}",
      ".src>summary::before{content:\"\\25B8\";font-size:.7rem;transition:transform .15s}",
      ".src[open]>summary::before{transform:rotate(90deg)}",
      ".src>summary:focus-visible{outline:2px solid var(--link);outline-offset:2px;border-radius:4px}",
      ".srclist{margin-top:6px}",
      ".foldline,.foldtext{margin-top:6px;font-size:.85rem;overflow-wrap:anywhere}.foldtext{white-space:pre-line}.fold .vc-records{margin-top:6px}.fold+.pairbefore{margin-top:8px}",
      ".fold.step{margin:2px 0;padding:0;border-top:0}.fold.step>summary{font-size:inherit;font-weight:inherit;color:inherit;align-items:baseline}",
      ".basisnote{font-size:.75rem;color:var(--muted)}",
      ".lbl{flex:none;font-size:.75rem;font-weight:700;color:var(--muted)}",
      ".used .chip{background:var(--used-bg);border-color:var(--used-line)}",
      ".typing{align-self:flex-start;display:flex;align-items:center;gap:5px;padding:9px 14px;background:var(--card);border:1px solid var(--line);border-radius:16px;border-bottom-left-radius:4px;font-size:.82rem;color:var(--muted)}",
      ".typing[hidden]{display:none}",
      ".m.lead{opacity:.9}.m.lead .leadtext{margin:0 0 6px}.m.lead .uibtn{display:block;margin:4px 0}",
      ".typing i{flex:none;width:7px;height:7px;border-radius:50%;background:#3cb2fb;animation:b 1.2s infinite ease-in-out}",
      ".typing i:nth-child(2){animation-delay:.2s}.typing i:nth-child(3){animation-delay:.4s}",
      ".tt{margin-left:4px}",
      "@keyframes b{0%,60%,100%{opacity:.3}30%{opacity:1}}",
      "@media (prefers-reduced-motion:reduce){.typing i{animation:none;opacity:.7}}",
      ".status{min-height:1.2em;margin:0;padding:0 16px;font-size:.8rem;color:var(--muted-2)}",
      ".count{flex:none;margin:0;padding:0 18px;text-align:right;font-size:.75rem;color:var(--muted-2)}",
      ".count[hidden]{display:none}",
      ".countlive{position:absolute;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}",
      ".panel[data-mode=voice] .count{display:none}",
      ".log:has(.typing:not([hidden]))+.status{clip-path:inset(50%)}", // while the typing card says what is awaited, the status line is still read out, just not drawn a second time
      // the composer is one pill: the text box has no border of its own, so the pill shows the keyboard focus
      "form{flex:none;display:flex;gap:6px;align-items:flex-end;margin:4px 10px 8px;padding:4px 4px 4px 14px;background:var(--card);border:1px solid var(--line-2);border-radius:26px}",
      "form:focus-within{border-color:var(--navy);box-shadow:0 0 0 3px rgba(60,178,251,.4)}",
      "textarea{flex:1;min-width:0;font:inherit;font-size:16px;padding:10px 0;border:0;outline:0;resize:none;height:44px;max-height:96px;background:transparent;color:var(--ink)}",
      "textarea::placeholder{color:var(--ph);opacity:1}",
      ".send{flex:none;min-width:64px;min-height:44px;padding:0 16px;font:inherit;font-size:.9rem;font-weight:700;color:var(--ct);background:var(--c);border:0;border-radius:999px;cursor:pointer}",
      ".stoptalk{flex:none;min-height:44px;padding:0 12px;font:inherit;font-size:.85rem;font-weight:700;color:var(--ink);background:var(--card);border:1px solid var(--line-2);border-radius:999px;cursor:pointer}.stoptalk[hidden]{display:none}",
      ".send:disabled,textarea:disabled{opacity:.55;cursor:not-allowed}",
      ".signinrow{display:block;margin-top:8px}",
      ".pagebtns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}",
      ".pagebtn{display:inline-block;padding:6px 14px;border-radius:999px;background:var(--c);color:var(--ct);font-weight:700;text-decoration:none;font-size:13px}",
      // Unit C1: cards and buttons (A2UI). Wrap on a narrow screen; a card never wider than the bubble.
      ".vc-records{font-size:13px;line-height:1.4;width:100%;border-collapse:collapse;table-layout:fixed;overflow-wrap:anywhere;white-space:normal}.vc-records caption{font-size:14px;font-weight:700;text-align:start;padding-bottom:8px}.vc-records td,.vc-records th{border-bottom:1px solid var(--line);padding:7px 5px;vertical-align:top;text-align:start}.vc-records th{background:var(--card);color:var(--ink);font-weight:600}.vc-records+p{margin-top:8px}.vc-pair{margin:8px 0}.vc-pair th[scope=colgroup]{font-size:12px;background:transparent;border-bottom:0;padding-top:12px}.pairafter{margin-top:8px}.vc-ranks tr>:first-child{width:18%}.vc-ranks tr>:last-child{width:26%}.vc-ranks td:last-child{font-variant-numeric:tabular-nums}",
      ".uisurf{display:flex;flex-direction:column;gap:8px;margin-top:8px;max-width:100%}.uicol{display:flex;flex-direction:column;gap:6px}.uirow{display:flex;flex-wrap:wrap;gap:6px}",
      ".uicard{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--card);color:var(--ink);overflow-wrap:anywhere}.uitext{margin:0;font-size:13px;line-height:1.4}.uitext.h5{font-weight:700;font-size:14px}.uitext.caption{font-size:12px;opacity:.8}",
      ".uichips{display:flex;flex-wrap:wrap;gap:6px}.uibtn.chip{background:transparent;color:inherit}.uisteps{margin:0;padding-left:20px}.uitick{display:block;margin:6px 0;font-size:13px}",
      ".saverow,.actrow{margin-top:6px}.actrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.savebtns{display:flex;flex-wrap:wrap;gap:8px}.savebtns .uibtn{min-height:40px}",
      ".uibtn{align-self:flex-start;display:inline-block;padding:6px 14px;min-height:32px;box-sizing:border-box;border-radius:999px;border:1px solid var(--c);background:transparent;color:inherit;font:inherit;font-weight:700;font-size:13px;text-decoration:none;cursor:pointer}.uibtn.primary{background:var(--c);color:var(--ct)}",
      ".uibtn:disabled{opacity:.55;cursor:not-allowed}",
      // 28 Dec: Ask a human counsellor: a quiet link in the footer, and its card in the chat
      ".horow{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:2px 10px;margin-bottom:2px}.horow[hidden]{display:none}",
      ".holink{padding:6px 8px;min-height:32px;border:0;background:transparent;color:var(--navy);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}.holine{font-size:.74rem;color:var(--muted)}.hoopen .holine{display:none}",
      ".hocard{display:flex;flex-direction:column;gap:6px;max-width:100%}.hocard[hidden]{display:none}.hocard:focus{outline:2px solid var(--c);outline-offset:2px}.holabel{font-size:12px;font-weight:700;margin-top:4px}",
      ".hocard textarea{width:100%;min-height:44px;font:inherit;font-size:14px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 8px;resize:vertical}",
      ".hoskip{display:flex;align-items:center;gap:6px;font-size:12px}.hoskip input{width:18px;height:18px}.hocrisis{margin:0;padding:8px 10px;border:1px solid var(--red);border-radius:8px;color:var(--red-ink);white-space:pre-wrap;overflow-wrap:anywhere}",
      ".horeply{white-space:pre-wrap}.honote{margin:0;font-size:12px;color:var(--muted)}.honote[data-error]{color:var(--red-ink)}",
      ".signin{display:inline-block;padding:6px 16px;border-radius:999px;background:var(--c);color:var(--ct);font-weight:700;text-decoration:none}",
      ".mic{flex:none;min-width:44px;min-height:44px;padding:0 10px;border:1px solid var(--line-2);border-radius:999px;background:var(--mic-bg);color:var(--navy);cursor:pointer;font:inherit;font-weight:600}",
      ".mic[hidden]{display:none}",
      ".mic[aria-pressed=true]{background:#b3261e;border-color:#b3261e;color:#fff}",
      ".mic svg{width:20px;height:20px;fill:currentColor;vertical-align:middle}",
      ".panel[data-mode=voice] textarea,.panel[data-mode=voice] .send{display:none}",
      ".panel[data-mode=voice] form{padding:0;border-color:transparent;background:transparent;box-shadow:none}",
      ".panel[data-mode=voice] .mic{flex:1}",
      ".grip{position:absolute;right:0;bottom:0;width:26px;height:26px;cursor:nwse-resize;touch-action:none;z-index:1;background:linear-gradient(135deg,transparent 46%,var(--grip) 46%,var(--grip) 56%,transparent 56%,transparent 68%,var(--grip) 68%,var(--grip) 78%,transparent 78%)}",
      ".grip-tl{position:absolute;left:0;top:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none;z-index:2;opacity:.85;border-top-left-radius:16px;background:linear-gradient(135deg,var(--ct) 0,var(--ct) 22%,transparent 22%,transparent 34%,var(--ct) 34%,var(--ct) 44%,transparent 44%)}",
      ".foot{flex:none;padding:6px 28px 8px;font-size:.74rem;line-height:1.4;text-align:center;color:var(--muted);background:var(--card);border-top:1px solid var(--line)}",
      ".foot span{display:block;text-wrap:balance}",
      ".foot .help{font-weight:700;color:var(--navy)}",
      "button:focus-visible,a:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #f0a100;outline-offset:2px}",
      // the two sheets under the header (signed-in only): Past chats, and What I remember; a Should I remember this? card stays on screen with both closed
      ".sessions{flex:none;display:flex;gap:8px;align-items:center;padding:8px 12px;background:var(--card);border-bottom:1px solid var(--line)}",
      ".sessions[hidden],.memory[hidden],.facts[hidden]{display:none}",
      ".sessions select{flex:1;min-width:0;min-height:36px;padding:0 8px;font:inherit;font-size:.88rem;color:var(--ink);background:var(--card);border:1px solid var(--line-2);border-radius:10px}",
      ".sessions button,.memory button{min-height:34px;padding:0 12px;font:inherit;font-size:.82rem;font-weight:600;color:var(--navy);background:var(--card);border:1px solid var(--line-2);border-radius:999px;cursor:pointer}",
      ".sessions button:disabled,.sessions select:disabled{opacity:.55;cursor:not-allowed}",
      // the memory box gives way first (it scrolls), so the composer and the helpline footer are never pushed out of the panel
      ".memory{flex:0 1.5 auto;min-height:0;max-height:58%;overflow-y:auto;font-size:.85rem}",
      ".memory p{margin:0 0 6px}",
      ".memory button{margin:0 6px 4px 0}",
      ".memory input{min-height:34px;max-width:100%;margin:0 6px 4px 0;padding:0 8px;font:inherit;font-size:.85rem;color:var(--ink);background:var(--card);border:1px solid var(--line-2);border-radius:10px}",
      ".asks{padding:10px 12px 2px}",
      ".asks:empty{display:none}",
      // 14 Dec: a folded card is one line; on short panels the box shrank under it and hid half the header. Folded, the box keeps the line;
      // under 480 px high it does so only while Past chats is closed (with the list open there is no room for both, and the box scrolls).
      "@media (min-height:480px){.memory:has(.ask-head[aria-expanded=false]){min-height:50px}}",
      ".asks:has(.ask-head[aria-expanded=false]){padding-top:4px}",
      ".asks:has(.ask-head[aria-expanded=false]) .ask{margin-bottom:4px}",
      "@media (max-height:479.98px){.sessions[hidden]~.memory:has(.ask-head[aria-expanded=false]){min-height:42px}.ask .ask-head[aria-expanded=false]{min-height:34px}.asks:has(.ask-head[aria-expanded=false]){padding-top:1px}}",
      ".ask{margin-bottom:8px;padding:2px 12px;background:var(--card);border:1px solid var(--used-line);border-left:4px solid #8b5cf6;border-radius:12px;box-shadow:0 1px 2px rgba(10,30,68,.06)}",
      ".ask strong,.facts>strong{display:block;margin-bottom:4px;color:var(--navy)}",
      // 3 Dec: the card is a drop-down. The header button is the whole first line (title, count, arrow); the rows below it are capped at about two items and scroll, so an open card never takes the conversation's room
      ".ask .ask-head{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:var(--navy);font-size:.85rem;text-align:left}",
      ".ask .ask-head strong{flex:1;min-width:0;margin:0}",
      ".ask-n{flex:none;min-width:22px;padding:1px 7px;border-radius:10px;background:var(--chip-bg);border:1px solid var(--chip-line);font-size:.75rem;font-weight:700;text-align:center}",
      ".ask-arrow{flex:none;width:8px;height:8px;margin:0 6px 4px 2px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg)}", // folded: points down (open me)
      ".ask-head[aria-expanded=true] .ask-arrow{margin-bottom:-4px;transform:rotate(-135deg)}", // open: points up (fold me)
      ".ask-body{max-height:140px;overflow-y:auto;padding-bottom:6px}",
      ".ask-body[hidden]{display:none}",
      ".ask-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px}.ask-row:first-child{margin-top:0}.ask-row p{margin:0;flex:1 1 100%}",
      ".ask-row button:first-of-type{color:var(--ct);background:var(--c);border-color:var(--ask-edge)}",
      ".memory .warn{margin:0 0 8px;padding:8px 12px;background:var(--note-bg);border:1px solid #eaaa43;border-radius:12px}",
      ".facts{padding:10px 12px;background:var(--card);border-bottom:1px solid var(--line)}",
      ".fact{padding:8px 0 4px;border-top:1px solid var(--rule-2);overflow-wrap:anywhere}",
      // 23 Dec: My application draft, the third sheet. Its Save bar stays at the foot of the sheet while the lines scroll.
      ".draft{flex:0 1.5 auto;min-height:0;max-height:66%;overflow-y:auto;padding:10px 12px 0;font-size:.85rem;background:var(--card);border-bottom:1px solid var(--line);overflow-wrap:anywhere}",
      ".draft[hidden],.draft [hidden]{display:none}",
      ".draft p{margin:0 0 6px}.draft strong{display:block;margin-bottom:4px;color:var(--navy)}.draft .dsmall,.dtag{font-size:.78rem;color:var(--muted)}.draft .dcount{font-weight:600}",
      ".draft button{min-height:36px;max-width:100%;padding:4px 14px;font:inherit;font-size:.82rem;font-weight:600;color:var(--navy);background:var(--card);border:1px solid var(--muted);border-radius:999px;cursor:pointer}",
      ".draft .dsave{color:var(--ct);background:var(--c);border-color:var(--ask-edge)}.draft button:disabled,.draft select:disabled{opacity:.55;cursor:not-allowed}",
      ".drow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 8px}.drow p{margin:0}.drow span{flex:1 1 140px;min-width:0}",
      ".draft select,.dline input,.draft textarea{display:block;box-sizing:border-box;width:100%;min-width:0;min-height:38px;padding:6px 10px;font:inherit;font-size:16px;color:var(--ink);background:var(--card);border:1px solid var(--muted);border-radius:10px}",
      ".draft select{flex:1 1 180px;width:auto;font-size:.85rem}.draft textarea{height:auto;max-height:none;resize:vertical}.draft textarea:focus-visible{outline:3px solid #f0a100;outline-offset:2px}.panel[data-mode=voice] .draft textarea{display:block}",
      ".dline{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:6px 0;border-top:1px solid var(--rule-2)}.dline label{flex:1 1 auto;font-weight:600}.dline p{flex:1 1 100%;margin:0}.draft .flag{margin:0;color:var(--warn-ink)}.draft .dbad{color:var(--red-ink)}",
      ".ddoc{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-height:34px}.ddoc input{flex:none;width:20px;height:20px;margin:0}.ddoc label{flex:1 1 120px;display:flex;align-items:center;gap:8px;min-height:34px}",
      ".dsure{margin:0 0 8px;padding:8px 12px;background:var(--note-bg);border:1px solid #eaaa43;border-radius:12px}.dsure button{margin:0 6px 4px 0}",
      ".dbar{position:sticky;bottom:0;display:flex;align-items:center;gap:10px;margin:0 -12px;padding:6px 12px;background:var(--card);border-top:1px solid var(--line)}.dbar p{flex:1;min-width:0;margin:0}.dbar .dsave{flex:none}",
      ".map{display:block;width:100%;max-width:360px;height:auto;margin:4px auto 8px}",
      ".mapnote{margin:0 0 8px;font-size:.8rem;color:var(--muted)}",
      ".map line{stroke:var(--line-2);stroke-width:1}",
      ".map .you{fill:var(--c);stroke:var(--line-2)}",
      ".map .you-t{fill:var(--ct);font-weight:700;text-anchor:middle;dominant-baseline:central}",
      ".map rect{fill:var(--card);stroke:var(--line-2);stroke-width:1;stroke-dasharray:none}",
      ".map .pr rect{stroke-dasharray:4 3}", // a proposed fact is dashed: the outline, not colour alone, tells it from a confirmed one
      ".map text{font-size:12px;fill:var(--ink)}",
      ".map .vt{fill:var(--muted)}",
      // 28 Dec: the phone height handle (side by side only): a 44 px tap row at the top of the panel; half height leaves the page above it in view. No motion is added.
      ".sizer{display:none;flex:none;align-items:center;justify-content:center;width:100%;min-height:44px;padding:0;border:0;background:transparent;cursor:ns-resize;touch-action:none;-webkit-tap-highlight-color:transparent}.sizer::before{content:\"\";width:44px;height:5px;border-radius:3px;background:var(--line-2)}.sizer:focus-visible{outline:3px solid rgba(60,178,251,.6);outline-offset:-3px}",
      "@media (max-width:480px){.panel{left:8px;right:8px;width:auto;bottom:calc(80px + var(--lift,0px))}.sizer{display:flex}.root{right:12px;bottom:calc(12px + var(--lift,0px))}.head.full{gap:4px;padding-left:12px}.head.full .mark{display:none}.head.full h2{font-size:.9rem}.head.full .hbtn{width:34px}.head.full .mode{padding:0 7px;font-size:.75rem}}",
      // Guest answers need room above the composer. Signed-in panels keep their existing save-card geometry.
      "@media (max-width:480px) and (orientation:portrait){.root[data-layout=float][data-guest] .panel{height:max(240px,min(560px,calc(100vh - 100px - var(--lift,0px))));height:max(240px,min(560px,calc(100dvh - 100px - var(--lift,0px))))}}",
      // 28 Dec: after the guest rule above, which has the same weight: the half height of the phone chat
      "@media (max-width:480px){.root[data-layout=float] .panel[data-size=half]{height:max(320px,50vh);height:max(320px,50dvh)}}",
      // a short viewport (a phone on its side, a small laptop window, the keyboard up): the fixed rows tighten so the footer with the helpline stays inside the panel; the two sheets scroll instead (F1)
      "@media (max-height:420px){.head{padding-top:4px;padding-bottom:8px}.log{padding:3px 12px}.status{min-height:0}form{margin:2px 8px 4px}.foot{padding:3px 28px 4px;line-height:1.3}.sessions{flex:0 1 auto;min-height:0;overflow-y:auto;padding:4px 12px}.memory{min-height:0}.map,.mapnote{display:none}.draft{padding-top:4px}.dbar{padding:3px 12px}.root[data-draft=open] form,.root[data-draft=open] .status{display:none}.root[data-draft=open] .log{flex-basis:0}}", // the composer is back as soon as the sheet closes
      // 28 Dec (stitch): Home starters, 44 px touch targets on a phone, and on a wide page the history at the side with the answer in a centred column. Colours are theme variables only.
      ".starters{display:flex;flex-wrap:wrap;gap:8px;align-self:flex-start;max-width:100%}",
      ".starter{min-height:44px;padding:8px 14px;font:inherit;font-size:.88rem;text-align:left;color:var(--navy);background:var(--card);border:1px solid var(--muted);border-radius:16px;cursor:pointer}",
      "@media (max-width:480px){.hbtn{width:44px;height:44px}.head.full .hbtn{width:44px}.mode{min-height:44px}.sessions button,.memory button{min-height:44px}.sessions select{min-height:44px}.savebtns .uibtn{min-height:44px}.ask .ask-head{min-height:44px}}",
      // a very short phone window (the keyboard is up): the history row gives its height back to the conversation and, on the full-page layout, to the folded save card
      "@media (max-width:480px) and (max-height:479.98px){.sessions button,.memory button,.sessions select{min-height:36px}.root[data-layout=page] .memory:has(.ask-head[aria-expanded=false]){min-height:42px}}",
      "@media (min-width:768px){.root[data-layout=page] .log,.root[data-layout=page] .asks,.root[data-layout=page] .facts,.root[data-layout=page] .draft{padding-inline:max(12px,calc((100% - 760px) / 2))}.root[data-layout=page] form{margin-inline:max(10px,calc((100% - 760px) / 2))}}",
      "@media (min-width:900px){.root[data-layout=page]:not([data-guest]) .panel{display:grid;grid-template-columns:300px minmax(0,1fr);grid-template-rows:auto auto auto minmax(0,1fr) auto auto auto auto}" +
        ".root[data-layout=page]:not([data-guest]) .head,.root[data-layout=page]:not([data-guest]) .foot{grid-column:1 / -1}" +
        ".root[data-layout=page]:not([data-guest]) .head{grid-row:1}.root[data-layout=page]:not([data-guest]) .memory{grid-column:2;grid-row:2}.root[data-layout=page]:not([data-guest]) .draft{grid-column:2;grid-row:3}" +
        ".root[data-layout=page]:not([data-guest]) .log{grid-column:2;grid-row:4}.root[data-layout=page]:not([data-guest]) .status{grid-column:2;grid-row:5}.root[data-layout=page]:not([data-guest]) .count{grid-column:2;grid-row:6}" +
        ".root[data-layout=page]:not([data-guest]) form{grid-column:2;grid-row:7}.root[data-layout=page]:not([data-guest]) .foot{grid-row:8}" +
        ".root[data-layout=page]:not([data-guest]) .sessions,.root[data-layout=page]:not([data-guest]) .sessions[hidden]{display:flex;flex-direction:column;align-items:stretch;grid-column:1;grid-row:2 / 8;min-height:0;overflow-y:auto;border-bottom:0;border-right:1px solid var(--line)}" +
        ".root[data-layout=page]:not([data-guest]) .sessions select{flex:1 1 auto;min-height:0}" +
        ".root[data-layout=page]:not([data-guest]) .hbtn[aria-controls=vc-sessions]{display:none}.root[data-layout=page]:not([data-guest]) .memory{max-height:40vh}}",
    ].join("\n");
  }

  function el(doc, tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // A decorative 24x24 icon. d: one of the ICON_ paths.
  // T-073: the memory picture. One <svg> with You in the middle and one node per fact (the first 8 of the list). Item text reaches the page only through textContent of a <text> or <title>;
  // no attribute of a picture element comes from item data (positions are computed numbers; the one class, pr, is chosen by comparing the status). SVG classes are set with setAttribute.
  var SVG_NS = "http://www.w3.org/2000/svg";
  var PICTURE_MAX = 8;
  var PICTURE_LABEL = "A picture of what I remember about you: you in the middle, each fact around you. The list below has the details.";
  var PICTURE_NOTE = "Showing some of what I remember. The list below has all of it.";
  function svgNode(doc, tag, cls, attrs) {
    var n = doc.createElementNS(SVG_NS, tag);
    if (cls) n.setAttribute("class", cls);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    return n;
  }
  function cutLabel(text) { // 14 characters plus an ellipsis, never inside a two-unit character
    if (text.length <= 14) return text;
    var c = text.slice(0, 14);
    if (/[\ud800-\udbff]$/.test(c)) c = c.slice(0, -1);
    return c + "…";
  }
  function memoryPicture(doc, list) { // list: the valid items the list shows; returns {svg, note}
    var shown = list.slice(0, PICTURE_MAX), rows = Math.ceil(shown.length / 2), h = Math.max(64, 8 + 36 * rows), mid = h / 2;
    var svg = svgNode(doc, "svg", "map", { viewBox: "0 0 320 " + h, role: "img", focusable: "false", "aria-label": PICTURE_LABEL });
    shown.forEach(function (f, i) { svg.appendChild(svgNode(doc, "line", "", { x1: 160, y1: mid, x2: i % 2 ? 262 : 58, y2: 8 + 36 * Math.floor(i / 2) + 16 })); });
    svg.appendChild(svgNode(doc, "circle", "you", { cx: 160, cy: mid, r: 22 }));
    var you = svgNode(doc, "text", "you-t", { x: 160, y: mid }); you.textContent = "You"; svg.appendChild(you);
    shown.forEach(function (f, i) {
      var node = svgNode(doc, "svg", f.status === "proposed" ? "node pr" : "node", { x: i % 2 ? 212 : 8, y: 8 + 36 * Math.floor(i / 2), width: 100, height: 32, "aria-hidden": "true" }); // a nested svg clips what is too wide; 32 high so both text boxes (about 17 units tall) lie inside it
      var title = svgNode(doc, "title", "", {}); title.textContent = factName(f.key.slice(0, 128)) + ": " + f.value.slice(0, 1000); node.appendChild(title);
      node.appendChild(svgNode(doc, "rect", "", { x: 0.5, y: 0.5, width: 99, height: 31, rx: 6 }));
      var k = svgNode(doc, "text", "kt", { x: 6, y: 15, lengthAdjust: "spacingAndGlyphs" }); k.textContent = cutLabel(factName(f.key)); node.appendChild(k);
      var v = svgNode(doc, "text", "vt", { x: 6, y: 28, lengthAdjust: "spacingAndGlyphs" }); v.textContent = cutLabel(f.value); node.appendChild(v);
      svg.appendChild(node);
    });
    return { svg: svg, note: list.length > PICTURE_MAX ? el(doc, "p", "mapnote", PICTURE_NOTE) : null };
  }

  // The launcher's Vidysea logo: decorative (the button carries the accessible name).
  function launcherLogo(doc) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 36 44");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "logo");
    LOGO_PATHS.forEach(function (fp) {
      var p = doc.createElementNS(ns, "path");
      p.setAttribute("fill", fp[0]);
      p.setAttribute("d", fp[1]);
      svg.appendChild(p);
    });
    return svg;
  }

  function bubbleIcon(doc, d) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    var p = doc.createElementNS(ns, "path");
    p.setAttribute("d", d || ICON_CHAT);
    svg.appendChild(p);
    return svg;
  }

  // env (optional): { win } is the window whose size, resize event and open() the floater uses (tests pass a fake; default is the page window).
  function mount(cfg, doc, fetchImpl, env) {
    doc = doc || root.document;
    var win = (env && env.win) || root;
    var auth = cfg.authenticated || null, authBase = auth && auth.basePath;
    // Guest controls follow the student's last question, never the answer or a stored preference.
    var guestHindi = !auth && isHindi(pageLang(doc));
    var hindiLetter = /(?=\p{L})\p{Script=Devanagari}/u, latinLetter = /(?=\p{L})\p{Script=Latin}/u;
    var authValid = !!(auth && cfg.mode === "proxy" && typeof authBase === "string" &&
      /^\/(?![\/\\])[^\\?#%\s]*$/.test(authBase) && !/[\u0000-\u001f\u007f]/.test(authBase) &&
      !authBase.split("/").some(function (s) { return s === "." || s === ".."; }));
    if (authValid) { authBase = authBase.replace(/\/+$/, ""); authValid = !!authBase; }
    if (authValid) cfg = Object.assign({}, cfg, { key: "", voiceProxy: authBase + "/voice/session" });
    var direct = null;
    if (cfg.mode === "token") { // signed-in direct mode. A setup that cannot be used leaves a window that sends nothing; it never falls back to the anonymous route.
      auth = auth || {};
      var apiHost = httpUrl(cfg.apiBase);
      if (tokenRouteOk(cfg.tokenUrl) && apiHost && apiHost.hostname && secureHttp(apiHost)) {
        direct = createDirectClient({
          apiBase: cfg.apiBase, tokenUrl: cfg.tokenUrl, credentials: cfg.tokenUrl.charAt(0) === "/" ? "same-origin" : "include",
          now: env && typeof env.now === "function" ? env.now : null,
          getHeaders: function () { return auth.getHeaders ? auth.getHeaders() : null; },
          transport: function (u, i) { var tr = auth.transport || fetchImpl || (root.fetch && root.fetch.bind(root)); return tr(u, i); }
        });
        authValid = true;
        cfg = Object.assign({}, cfg, { key: "", authenticated: auth, voiceProxy: DIRECT_VOICE_PATH });
      }
    }
    // D-177: the guest chat id stays in sessionStorage while a signed-in window uses it, so a reload or a redirect before the first turn does not lose it. The window sends it
    // with EVERY signed-in turn until a reply carries `guestChatCarried: true` (the server copied the chat, removed its raw text and marked it claimed, or cannot carry it for
    // this student), and then removes it. It is also removed on a sign-out or an identity change (a 401/403, the site's sign-out, a different student) and when a signed-in
    // window is destroyed, so a second student on this tab never inherits it.
    function forgetGuestChat() { if (auth && authValid) dropGuestChatId(win); }
    if (auth && authValid) markSignedTab(win); else guestWindowOpens(win);
    var destroyed = false, listeners = [], memoryListeners = [], controllers = new Set(), observer = null;
    var consentNeeded = false, listConsent = false, selectedThread = "", ownedThreads = [], pendingTurn = null, pendingChoice = null, profileEpoch = 0, threadEpoch = 0;
    function listen(node, type, fn, list, capture) {
      if (capture) node.addEventListener(type, fn, capture); else node.addEventListener(type, fn); // capture: true, or listener options
      (list || listeners).push(function () { if (capture) node.removeEventListener(type, fn, capture); else node.removeEventListener(type, fn); });
    }
    var pageOrigin = "";
    try { pageOrigin = (win.location && win.location.origin) || ""; } catch (e) { /* no location */ }
    var popUrl = auth ? null : popoutUrl(cfg, pageOrigin);
    var host = doc.createElement("div");
    host.setAttribute("data-vc-widget", VERSION);
    var shadow = host.attachShadow({ mode: "open" });
    var style = doc.createElement("style");
    style.textContent = css(cfg);
    shadow.appendChild(style);

    var wrap = el(doc, "div", "root");
    wrap.style.setProperty("--c", cfg.color);
    wrap.style.setProperty("--ct", contrastText(cfg.color));
    // mount trusts nothing it was handed: exactly "dark" or "auto" is non-light, exactly "page" is non-float (parseConfig is where trimming and case happen)
    var theme = cfg.theme === "dark" || cfg.theme === "auto" ? cfg.theme : "light";
    var layout = cfg.layout === "page" ? "page" : "float";
    wrap.setAttribute("data-theme", theme);
    wrap.setAttribute("data-layout", layout);
    if (!auth) wrap.setAttribute("data-guest", "");
    var carryNow = env && typeof env.now === "function" ? env.now : Date.now;
    function carryWho() { try { return direct && direct.tokens && typeof direct.tokens.who === "function" ? String(direct.tokens.who() || "") : ""; } catch (e) { return ""; } }
    function carryPath() { try { return String((win.location || {}).pathname || ""); } catch (e) { return ""; } } // R37-12: same page only
    var page = layout === "page"; // T-073: one page, open from mount and filling the viewport: nothing to open, close, move or resize
    var sideBySide = !page && cfg.sideBySide !== false && (pageOrigin === PATHLYNKS_SITE || pageOrigin === VIDYSEA_SITE);

    // 22 Dec (seen live): with the site's filter window open, a press or the focus in the chat closed that window, because the site listens on the whole
    // document. Side by side these events end at the chat's own element, after the chat has handled them; the press itself still works.
    function pageSwitchedOff() { try { return win.getComputedStyle(doc.body).pointerEvents === "none"; } catch (e) { return false; } } // the site does this behind an open window
    if (sideBySide) {
      host.style.setProperty("pointer-events", "auto");
      ["pointerdown", "mousedown", "touchstart", "click", "focusin", "wheel", "touchmove"].forEach(function (type) {
        listen(host, type, function (ev) { ev.stopPropagation(); }, null, { passive: true });
      });
      // Such a window also pulls the focus back when it goes elsewhere. Only that one event is held, and only on the way into the chat.
      if (typeof win.addEventListener === "function") listen(win, "focusout", function (ev) {
        var t = ev.target;
        if (ev.relatedTarget === host && (pageSwitchedOff() || (t && typeof t.closest === "function" && t.closest('[role="dialog"],[role="alertdialog"]')))) ev.stopPropagation();
      }, null, true);
    }

    var bubble = el(doc, "button", "bubble");
    bubble.type = "button";
    bubble.setAttribute("aria-label", chromeFor(pageLang(doc)).openChat + ": " + cfg.title);
    bubble.setAttribute("aria-expanded", "false");
    bubble.setAttribute("aria-controls", "vc-panel");
    bubble.appendChild(launcherLogo(doc));
    if (page) bubble.hidden = true;

    var panel = el(doc, "section", "panel");
    panel.id = "vc-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", cfg.title);
    panel.hidden = true;

    var head = el(doc, "div", "head");
    var mark = el(doc, "span", "mark"); // a decorative round mark, not a logo: the title beside it is the partner's own
    mark.setAttribute("aria-hidden", "true");
    mark.appendChild(bubbleIcon(doc, ICON_GUIDE));
    head.appendChild(mark);
    head.appendChild(el(doc, "h2", "", cfg.title));
    // T-068: Past chats and What I remember open sheets under the header. Signed-in only: an anonymous visitor has neither.
    var chatsBtn = null, memBtn = null, draftBtn = null;
    function sheetButton(label, path, controls) {
      var b = el(doc, "button", "hbtn");
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.setAttribute("title", label);
      b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-controls", controls);
      b.appendChild(bubbleIcon(doc, path));
      head.appendChild(b);
      return b;
    }
    if (auth) {
      chatsBtn = sheetButton("Past chats", ICON_CHATS, "vc-sessions");
      memBtn = sheetButton("What I remember", ICON_SAVED, "vc-facts");
      draftBtn = sheetButton(DRAFT_TEXT.en.title, ICON_DRAFT, "vc-draft"); // 23 Dec: the student's own application draft
    }
    // Chat | Voice toggle: shown only when voice can be used here (voiceAvailable); both modes share the one log below.
    var modes = el(doc, "div", "modes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Conversation mode");
    var modeChat = el(doc, "button", "mode", "Chat");
    var modeVoice = el(doc, "button", "mode", "Voice");
    modeChat.type = "button";
    modeVoice.type = "button";
    modeChat.setAttribute("aria-label", "Chat mode");
    modeVoice.setAttribute("aria-label", "Voice mode");
    modeChat.setAttribute("aria-pressed", "true");
    modeVoice.setAttribute("aria-pressed", "false");
    modes.appendChild(modeChat);
    modes.appendChild(modeVoice);
    modes.hidden = !voiceAvailable(cfg);
    head.appendChild(modes);
    // "full": the header also carries the sheet buttons or the Chat | Voice toggle. At phone width the mark then gives its room to the title.
    function fitHead() { head.className = auth || !modes.hidden ? "head full" : "head"; }
    fitHead();
    var pop = el(doc, "button", "pop", "\u2197");
    pop.type = "button";
    pop.setAttribute("aria-label", "Open in a new window");
    pop.hidden = !popUrl;
    head.appendChild(pop);
    var close = el(doc, "button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close chat");
    head.appendChild(close);
    if (page) close.hidden = true;

    var log = el(doc, "div", "log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-label", "Conversation");
    var typing = el(doc, "div", "typing");
    typing.setAttribute("role", "status");
    typing.setAttribute("aria-live", "off"); // 28 Dec: the status line below speaks the wait, once per change
    typing.setAttribute("aria-label", "The counsellor is typing");
    typing.hidden = true;
    typing.appendChild(el(doc, "i"));
    typing.appendChild(el(doc, "i"));
    typing.appendChild(el(doc, "i"));
    var typingText = el(doc, "span", "tt"); // what is being waited for, in words; set by setBusy, empty while idle
    typing.appendChild(typingText);
    log.appendChild(typing); // always the last child; messages are inserted before it

    var status = el(doc, "p", "status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    // 30 Nov: the visible "3,950 / 4,000" is aria-hidden and follows every keystroke; the screen-reader text is a second polite region that
    // changes only when the count crosses a threshold (200 left, 100 left, the limit), so typing is not read out letter by letter.
    var count = el(doc, "p", "count"); count.hidden = true; count.setAttribute("aria-hidden", "true");
    var countLive = el(doc, "p", "countlive"); countLive.setAttribute("role", "status"); countLive.setAttribute("aria-live", "polite");
    var form = el(doc, "form");
    form.setAttribute("autocomplete", "off");
    var input = el(doc, "textarea");
    input.rows = 1;
    input.maxLength = MAX_TEXT;
    input.setAttribute("maxlength", String(MAX_TEXT)); // the attribute itself, so the limit is visible to any host page or test, not only the property
    input.setAttribute("aria-label", "Your message");
    input.placeholder = "Type your question";
    var sendBtn = el(doc, "button", "send", "Send");
    sendBtn.type = "submit";
    form.appendChild(input);
    form.appendChild(sendBtn);

    var foot = el(doc, "div", "foot");
    var footTop = el(doc, "span", "", chromeFor(pageLang(doc)).footTop); foot.appendChild(footTop);
    foot.appendChild(el(doc, "span", "help", FOOTER_HELP));

    // ---- 28 Dec: "Ask a human counsellor", the student's side. Signed-in only. The server's own texts are used wherever it sends them; HO_TEXT holds only what it does not.
    // Nothing is stored (no storage, cookie, address or console); what the student typed and the request key live in this closure and go with hoReset.
    // The form and the request card are built only from answers read when the entry is pressed, and only when the preview and the list carry the same owner tag
    // (the server's short tag of the signed-in student). The host session can change under the page; words read for one student are never shown or sent for another.
    var hoRow = null, hoEntry = null, hoLine = null, hoCard = null, hoNote = null, hoForm = false, hoCrisis = "", hoData = null, hoOwner = "", hoKey = "", hoPending = "", hoLast = "", hoSaid = "", hoSureAt = -1;
    var hoSending = false, hoActing = false, hoEpoch = 0, hoAsked = -1, hoOpenSeq = 0, hoPressSeq = 0;
    if (auth && authValid) {
      hoRow = el(doc, "div", "horow"); hoRow.hidden = true;
      hoEntry = el(doc, "button", "holink", HO_TEXT.en.entry); hoEntry.type = "button";
      hoLine = el(doc, "span", "holine");
      hoRow.appendChild(hoEntry); hoRow.appendChild(hoLine);
      foot.insertBefore(hoRow, foot.children[0] || null);
    }
    var HO_OWNER_RE = /^[0-9a-f]{16}$/;
    // 28 Dec: the page's student may change while the window is closed. The card, its line and what is said about it are in sight only in the opening in which the server
    // named the same student (hoSureAt); an answer that comes back later, or before that, is kept out of sight.
    function hoSure() { return hoSureAt === (closings | 0); }
    function hoSay(text) { hoSaid = text; status.textContent = text; } // the widget's own live region
    function hoUnsay() { if (hoSaid && status.textContent === hoSaid) status.textContent = ""; hoSaid = ""; } // only our own words; the chat's stay
    function hoTell(text) { if (hoSure()) hoSay(text); } // for what a slow call brings back
    function hoSight() { if (hoCard) hoCard.hidden = !hoSure(); if (hoLine) hoLine.textContent = hoSure() ? hoLast : ""; }
    function hoWords(lang) { return HO_TEXT[lang || (hoData && hoData.lang) || "en"] || HO_TEXT.en; }
    function hoTextsOk(t) {
      return !!t && typeof t === "object" && ["title", "whatIsShared", "notShared", "editHint", "removeLabel", "confirmLabel", "cancelLabel", "replyHeading", "helpedAsk", "helpedYes", "helpedNo", "helpedThanks", "withdrawLabel"].every(function (k) { return typeof t[k] === "string"; }) &&
        !!t.partLabels && typeof t.partLabels === "object" && !!t.status && typeof t.status === "object";
    }
    // The answer of a preview, with the language it was asked in kept beside its texts; null when it is not a usable "yes, here".
    function hoParse(b, lang) {
      if (!b || typeof b !== "object" || b.enabled !== true || !Array.isArray(b.parts) || !hoTextsOk(b.texts) || typeof b.owner !== "string" || !HO_OWNER_RE.test(b.owner)) return null;
      return { owner: b.owner, lang: lang, texts: b.texts, parts: b.parts.filter(function (p) { return p && typeof p.key === "string" && typeof p.value === "string" && p.maxLength > 0; }) };
    }
    function hoRemoveCard() { if (hoCard && hoCard.parentNode) hoCard.parentNode.removeChild(hoCard); hoCard = null; hoNote = null; hoForm = false; if (hoRow) hoRow.className = "horow"; }
    // Sign-out, another student, a token change or a closed window: no word of the first student stays.
    function hoReset(hideEntry) {
      ++hoEpoch; hoRemoveCard(); hoUnsay(); hoKey = ""; hoCrisis = ""; hoSending = false; hoActing = false;
      if (hideEntry !== false) { hoData = null; hoOwner = ""; hoPending = ""; hoLast = ""; hoSureAt = -1; hoAsked = -1; if (hoLine) hoLine.textContent = ""; if (hoRow) hoRow.hidden = true; }
    }
    // The signed-in account is not the one the words belong to: everything of the first goes, one plain line is said, and the entry is read again for the one signed in now.
    function hoChanged() {
      var w = hoWords(draftLang());
      hoReset(true); hoPending = w.changed; hoSay(w.changed); if (!panel.hidden) hoCheck(); // found while closed: the next opening asks and says it
    }
    function hoNewKey() {
      var out = "", bytes = null;
      try { if (win.crypto && win.crypto.getRandomValues) { bytes = new Uint8Array(24); win.crypto.getRandomValues(bytes); } } catch (e) { bytes = null; }
      for (var i = 0; i < 24; i++) out += GUEST_CHAT_ALPHABET.charAt((bytes ? bytes[i] : Math.floor(Math.random() * 64)) % 64);
      return out;
    }
    function hoPath(p, lang) { return p + (p.indexOf("?") < 0 ? "?" : "&") + "lang=" + encodeURIComponent(lang); }
    // One call. A 401/403 (sign-out, another student) clears everything here and answers null. A 404 "not_available" (or, for a read, any 404) means the feature is not here: same.
    // An action's 404 "not_found" (an unknown request) is answered to the caller, which reads the list again.
    async function hoCall(path, method, body, action) {
      var epoch = hoEpoch, r = await resource(path, method, body, undefined, true);
      if (epoch !== hoEpoch || destroyed) return null;
      if (r.status === 401 || r.status === 403) { hoReset(true); return null; }
      if (r.status === 404 && !(action && r.body && r.body.error === "not_found")) { hoReset(true); return null; }
      return r;
    }
    function hoErrorLine(r, lang) {
      var w = hoWords(lang);
      return r.status === 429 ? w.busy : r.status === 409 ? w.conflict : r.status === 0 ? w.offline : w.later;
    }
    // The line beside the entry follows what the student's last known request is.
    function hoSetLine(req) {
      if (!hoLine) return;
      hoLast = req && typeof req.statusText === "string" && (req.status === "sent" || req.status === "seen" || (req.status === "replied" && req.canMarkHelped)) ? req.statusText : "";
      hoLine.textContent = hoSure() ? hoLast : "";
    }
    // Asked when the panel opens, at most once per opening; never awaited by the chat. It decides whether the entry shows. It never builds a form and never shows a request.
    function hoCheck() {
      if (!hoRow || destroyed || hoAsked === (closings | 0)) return;
      hoAsked = closings | 0;
      hoSureAt = -1; hoSight(); if (!hoPending) hoUnsay();
      var epoch = hoEpoch, seq = ++hoOpenSeq, lang = draftLang(), opening = hoAsked;
      resource(hoPath("/handover/preview", lang), "GET", undefined, undefined, true).then(function (r) {
        if (destroyed || epoch !== hoEpoch || seq !== hoOpenSeq) return; // an answer from an earlier opening or a reset
        if (r.status === 401 || r.status === 403 || r.status === 404) { hoReset(true); hoAsked = opening; return; }
        if (!r.ok) { hoRow.hidden = true; return; } // no answer or busy: no entry for this opening; an open form is kept, out of sight, for the next
        var data = r.status === 200 ? hoParse(r.body, lang) : null;
        if (!data) { hoReset(true); hoAsked = opening; return; } // feature off, or an answer without a valid owner: not here
        var known = hoOwner || (hoData && hoData.owner) || "";
        if (known && known !== data.owner) { hoReset(true); hoAsked = opening; }
        hoSureAt = opening; hoSight();
        if (!hoCard) hoData = data; // texts and parts under an open card are never replaced
        hoEntry.textContent = hoWords(hoData ? hoData.lang : lang).entry; hoEntry.setAttribute("lang", hoData ? hoData.lang : lang);
        hoRow.hidden = false;
        if (hoPending && hoSure()) { hoLine.textContent = hoPending; hoPending = ""; }
      }, function () { if (!destroyed && epoch === hoEpoch && seq === hoOpenSeq) hoRow.hidden = true; });
    }
    function hoAdd(node) { hoRemoveCard(); hoCard = node; node.hidden = !hoSure(); hoRow.className = "horow hoopen"; log.insertBefore(node, typing); log.scrollTop = log.scrollHeight; } // the card says the status itself: the line beside the entry waits until it is closed
    // Focus the card; one taller than the chat window opens at its title, so what will be shared is read before "send".
    function hoLook() {
      if (hoCard.hidden) return;
      hoCard.focus({ preventScroll: true });
      var a = hoCard.getBoundingClientRect(), b = log.getBoundingClientRect();
      if (a.height > b.height) log.scrollTop += a.top - b.top;
    }
    function hoCardBase(data) {
      var c = el(doc, "div", "uicard hocard"); c.setAttribute("role", "group"); c.setAttribute("aria-label", data.texts.title); c.setAttribute("tabindex", "-1"); c.setAttribute("lang", data.lang);
      if (hoCrisis) c.appendChild(el(doc, "p", "hocrisis", hoCrisis)); // plain text, read out once by the log it sits in
      return c;
    }
    function hoPartLabel(data, key) { var l = data.texts.partLabels[key]; return typeof l === "string" ? l : key; }
    function hoShowForm(data) {
      var c = hoCardBase(data), t = data.texts;
      c.appendChild(el(doc, "p", "uitext h5", t.title));
      c.appendChild(el(doc, "p", "uitext", t.whatIsShared));
      c.appendChild(el(doc, "p", "uitext caption", t.editHint));
      var boxes = [];
      var parts = data.parts.length ? data.parts : [{ key: "question", value: "", maxLength: 400 }];
      parts.forEach(function (p, i) {
        var id = "vc-ho-" + i, label = el(doc, "label", "holabel", hoPartLabel(data, p.key)); label.setAttribute("for", id);
        var box = el(doc, "textarea"); box.id = id; box.rows = 2; box.value = p.value; box.maxLength = p.maxLength; box.setAttribute("maxlength", String(p.maxLength)); box.setAttribute("aria-label", hoPartLabel(data, p.key));
        var skip = el(doc, "input"); skip.setAttribute("type", "checkbox"); skip.setAttribute("aria-label", t.removeLabel + ": " + hoPartLabel(data, p.key));
        var skipWrap = el(doc, "label", "hoskip"); skipWrap.appendChild(skip); skipWrap.appendChild(el(doc, "span", "", t.removeLabel));
        listen(skip, "change", function () { box.disabled = !!skip.checked; });
        c.appendChild(label); c.appendChild(box); c.appendChild(skipWrap);
        boxes.push({ key: p.key, box: box, skip: skip });
      });
      c.appendChild(el(doc, "p", "uitext caption", t.notShared));
      var note = el(doc, "p", "honote"); note.setAttribute("role", "status"); c.appendChild(note);
      var row = el(doc, "div", "savebtns"), send = el(doc, "button", "uibtn primary", t.confirmLabel), cancel = el(doc, "button", "uibtn", t.cancelLabel);
      send.type = "button"; cancel.type = "button";
      listen(send, "click", function () { hoSend(send, boxes, note, data); });
      listen(cancel, "click", function () { hoReset(false); if (hoEntry) hoEntry.focus(); });
      row.appendChild(send); row.appendChild(cancel); c.appendChild(row);
      hoAdd(c); hoNote = note; hoForm = true; hoOwner = data.owner; hoSetLine(null); hoLook();
    }
    // lead: one plain line above the status (already_open, or "this changed, here is the current state").
    function hoShowRequest(req, data, lead) {
      var c = hoCardBase(data), t = data.texts, id = req && req.requestId;
      if (lead) c.appendChild(el(doc, "p", "uitext", lead));
      var st = el(doc, "p", "uitext h5", typeof req.statusText === "string" && req.statusText ? req.statusText : String(t.status[req.status] || ""));
      c.appendChild(st);
      if (req.reply && typeof req.reply.text === "string") {
        c.appendChild(el(doc, "p", "uitext caption", t.replyHeading));
        c.appendChild(el(doc, "p", "uitext horeply", req.reply.text)); // plain text: a link in a reply stays text
      }
      var note = el(doc, "p", "honote"); note.setAttribute("role", "status"); c.appendChild(note);
      var epoch = hoEpoch;
      // Re-read the list once after a refused move and show what is true now, with one line.
      async function reread() {
        var l = await hoCall(hoPath("/handover/requests", data.lang), "GET");
        if (!l || epoch !== hoEpoch) return;
        if (l.ok && l.body && typeof l.body.owner === "string" && l.body.owner !== data.owner) { hoChanged(); return; }
        var list = l.ok && l.body && Array.isArray(l.body.requests) ? l.body.requests : null;
        var fresh = list && list.filter(function (x) { return x && x.requestId === id; })[0];
        if (fresh) { hoShowRequest(fresh, data, hoWords(data.lang).conflict); hoTell(hoWords(data.lang).conflict); return; }
        note.textContent = hoErrorLine({ status: 409 }, data.lang); note.setAttribute("data-error", "1"); hoTell(note.textContent);
      }
      function act(btn, path, body, after) {
        listen(btn, "click", async function () {
          if (hoActing || epoch !== hoEpoch || !validId(id) || c.hidden) return;
          hoActing = true;
          try {
            var o = await draftOwner();
            if (epoch !== hoEpoch || destroyed) return;
            if (!o) { hoReset(true); return; }
            var r = o.ok ? await hoCall(path, "POST", body, true) : { ok: false, status: o.status || 0 };
            if (!r || epoch !== hoEpoch) return;
            if (!r.ok && (r.status === 409 || r.status === 404)) { hoActing = false; await reread(); return; }
            if (!r.ok || !r.body || !r.body.request) { note.textContent = hoErrorLine(r, data.lang); note.setAttribute("data-error", "1"); hoTell(note.textContent); return; }
            after(r.body);
          } finally { if (epoch === hoEpoch) hoActing = false; }
        });
      }
      var row = el(doc, "div", "savebtns");
      if (req.canWithdraw) {
        var w = el(doc, "button", "uibtn", t.withdrawLabel); w.type = "button";
        act(w, "/handover/requests/" + encodeURIComponent(id) + "/withdraw?lang=" + encodeURIComponent(data.lang), {}, function (b) { hoShowRequest(b.request, data); });
        row.appendChild(w);
      }
      if (req.canMarkHelped) {
        c.insertBefore(el(doc, "p", "uitext", t.helpedAsk), note);
        [[t.helpedYes, true], [t.helpedNo, false]].forEach(function (a) {
          var b = el(doc, "button", "uibtn", a[0]); b.type = "button";
          act(b, "/handover/requests/" + encodeURIComponent(id) + "/helped?lang=" + encodeURIComponent(data.lang), { helped: a[1] }, function (r) {
            hoShowRequest(r.request, data, typeof r.thanks === "string" ? r.thanks : t.helpedThanks);
          });
          row.appendChild(b);
        });
      }
      var close = el(doc, "button", "uibtn", hoWords(data.lang).close); close.type = "button";
      listen(close, "click", function () { hoReset(false); if (hoEntry) hoEntry.focus(); });
      row.appendChild(close);
      c.appendChild(row);
      hoAdd(c); hoNote = note; hoOwner = data.owner; hoSetLine(req); hoLook(); hoUnsay(); // the log the card sits in reads it out
    }
    async function hoSend(sendBtn, boxes, note, data) {
      if (hoSending || destroyed || !hoCard || hoCard.hidden) return;
      var epoch = hoEpoch, parts = [];
      boxes.forEach(function (b) { var v = String(b.box.value || "").trim(); if (!b.skip.checked && v) parts.push({ key: b.key, value: v.slice(0, Number(b.box.maxLength) > 0 ? Number(b.box.maxLength) : 4000) }); });
      if (!parts.length) { note.textContent = hoWords(data.lang).keepOne; return; }
      hoSending = true; sendBtn.disabled = true; note.textContent = hoWords(data.lang).sending; note.removeAttribute("data-error");
      if (!hoKey) hoKey = hoNewKey();
      var key = hoKey;
      try {
        var o = await draftOwner(); // another student may have signed in on the site meanwhile
        if (epoch !== hoEpoch || destroyed) return;
        if (!o) { hoReset(true); return; }
        var r = o.ok ? await hoCall("/handover/requests", "POST", { requestKey: key, owner: data.owner, lang: data.lang, parts: parts }, true) : { ok: false, status: o.status || 0 };
        if (!r || epoch !== hoEpoch) return;
        var b = r.body;
        if (r.status === 409 && b && b.error === "owner_changed") { hoChanged(); return; }
        if (r.ok && b && b.request && typeof b.request === "object") {
          hoKey = ""; hoCrisis = typeof b.crisisMessage === "string" ? b.crisisMessage : "";
          var already = b.outcome === "already_open" && typeof b.message === "string" ? b.message : "";
          var masked = Array.isArray(b.maskedKeys) && b.maskedKeys.length ? hoWords(data.lang).masked + " " + b.maskedKeys.map(function (k) { return hoPartLabel(data, k); }).join(", ") : "";
          hoShowRequest(b.request, data, already);
          if (masked) hoCard.insertBefore(el(doc, "p", "uitext caption homask", masked), hoNote);
          return;
        }
        note.textContent = hoErrorLine(r, data.lang); note.setAttribute("data-error", "1"); hoTell(note.textContent);
      } finally { if (epoch === hoEpoch) { hoSending = false; sendBtn.disabled = false; } }
    }
    // The entry. Every press: confirm the login, read the preview again, then the list; build from these two fresh answers only, and only when both name the same owner.
    // A form with typed, unsent text is kept (and focused) when the owner is still the same.
    async function hoOpenEntry() {
      if (!hoRow || destroyed || hoSending || hoActing) return;
      var epoch = hoEpoch, seq = ++hoPressSeq, lang = draftLang(), at = closings | 0;
      function stale() { return destroyed || epoch !== hoEpoch || seq !== hoPressSeq || at !== (closings | 0); } // a press belongs to the opening it was made in
      hoSay(hoWords(lang).checking);
      if (direct) { // a token held for the first student must not read for the next one
        var who = await renewOwner();
        if (stale()) return;
        if (who === "drop") { hoSay(hoWords(lang).offline); hoLine.textContent = hoWords(lang).offline; return; }
        if (who !== "ok") { hoChanged(); return; }
      }
      var p = await hoCall(hoPath("/handover/preview", lang), "GET");
      if (!p || stale()) return;
      var data = p.ok && p.status === 200 ? hoParse(p.body, lang) : null;
      if (!p.ok) { var line = hoErrorLine(p, lang); hoSay(line); hoLine.textContent = line; return; }
      if (!data) { hoReset(true); return; } // no valid owner or not enabled: the feature is not here
      var known = hoOwner || (hoData && hoData.owner) || "";
      if (known && known !== data.owner) hoReset(true); // another student: nothing of the first stays
      if (destroyed || seq !== hoPressSeq) return;
      hoSureAt = at; epoch = hoEpoch; // after a reset for another student the press goes on with the new state
      if (hoForm && hoCard && hoCard.parentNode) { hoUnsay(); hoSight(); hoLook(); return; } // typed, unsent text of the same student
      var l = await hoCall(hoPath("/handover/requests", lang), "GET");
      if (!l || stale()) return;
      hoUnsay();
      var lb = l.ok ? l.body : null;
      if (!lb || typeof lb.owner !== "string" || !Array.isArray(lb.requests)) { var m = hoErrorLine(l.ok ? { status: 500 } : l, lang); hoSay(m); hoLine.textContent = m; return; }
      if (lb.owner !== data.owner) { hoChanged(); return; }
      hoData = data; hoOwner = data.owner; hoEntry.textContent = hoWords(lang).entry; hoRow.hidden = false;
      var latest = null;
      lb.requests.forEach(function (x) { if (x && typeof x === "object" && validId(x.requestId) && (!latest || String(x.createdAt || "") > String(latest.createdAt || ""))) latest = x; });
      if (latest && (latest.status === "sent" || latest.status === "seen" || (latest.status === "replied" && latest.canMarkHelped))) hoShowRequest(latest, data);
      else hoShowForm(data);
    }
    if (hoEntry) listen(hoEntry, "click", function () { hoOpenEntry(); });

    // 28 Dec: on a phone, side by side, the student makes the chat half or full height (CSS shows it at phone width only)
    var sizer = null;
    if (sideBySide && !page) {
      sizer = el(doc, "button", "sizer");
      sizer.type = "button";
      sizer.setAttribute("aria-expanded", "true");
      sizer.setAttribute("aria-controls", "vc-panel");
      panel.appendChild(sizer);
    }
    panel.appendChild(head);
    var sessions = el(doc, "div", "sessions"), threadSelect = el(doc, "select"), newChat = el(doc, "button", "", "New chat");
    sessions.id = "vc-sessions";
    threadSelect.setAttribute("aria-label", "Chat history"); newChat.type = "button";
    newChat.setAttribute("aria-label", "Start new chat");
    sessions.appendChild(threadSelect); sessions.appendChild(newChat); sessions.hidden = true; // a sheet: the Past chats button opens it, and it opens by itself when the chats cannot be loaded
    panel.appendChild(sessions);
    var memory = el(doc, "div", "memory"); memory.id = "vc-memory"; memory.setAttribute("aria-label", "Your memory"); memory.hidden = !auth;
    panel.appendChild(memory);
    // One sheet at a time. factsBox is the What I remember list inside the memory box. Its header button names it in aria-controls,
    // so it is there under the same id before the memory has loaded, during a chat switch and after every rebuild by refreshProfile.
    var chatsOpen = false, memOpen = false, factsBox = null, askOpen = true, askHeadNow = null, askBodyNow = null, askTouched = false; // askOpen: the Save to your profile? drop-down, in memory only; askHeadNow: its header button in the current build
    function factsSheet(note) {
      factsBox = el(doc, "div", "facts"); factsBox.id = "vc-facts"; factsBox.hidden = !memOpen;
      factsBox.appendChild(el(doc, "strong", "", ui().memory));
      if (note) factsBox.appendChild(el(doc, "p", "", note));
      return factsBox;
    }
    if (auth) memory.appendChild(factsSheet("Not loaded yet."));
    var draftOpen = false, draftBox = null; // filled by drawDraft at the first opening
    if (auth) { draftBox = el(doc, "div", "draft"); draftBox.id = "vc-draft"; draftBox.setAttribute("role", "region"); draftBox.hidden = true; panel.appendChild(draftBox); }
    function setSheets(chats, mem, draft) {
      chatsOpen = !!chats; memOpen = !!mem; draftOpen = !!draft;
      if (draftBox) { draftBox.hidden = !draftOpen; draftBtn.setAttribute("aria-expanded", draftOpen ? "true" : "false"); wrap.setAttribute("data-draft", draftOpen ? "open" : ""); }
      sessions.hidden = !auth || !chatsOpen;
      if (factsBox) factsBox.hidden = !memOpen;
      if (chatsBtn) chatsBtn.setAttribute("aria-expanded", chatsOpen ? "true" : "false");
      if (memBtn) memBtn.setAttribute("aria-expanded", memOpen ? "true" : "false");
      if (memOpen) fitPicture();
    }
    panel.appendChild(log);
    panel.appendChild(status);
    panel.appendChild(count);
    panel.appendChild(countLive);
    panel.appendChild(form);
    panel.appendChild(foot);
    var grip = null, gripTL = null;
    if (!page) {
      grip = el(doc, "div", "grip");
      grip.setAttribute("aria-hidden", "true"); // pointer-only resize handle; the panel is fully usable at its default size from the keyboard
      panel.appendChild(grip);
      gripTL = el(doc, "div", "grip-tl"); // the panel opens bottom-right, so up-and-left is the side with room to grow
      gripTL.setAttribute("aria-hidden", "true");
      panel.appendChild(gripTL);
    }
    panel.setAttribute("data-mode", "chat");
    wrap.appendChild(panel);
    // 1 Dec (Umesh): the greeting. A button that opens the chat, plus a dismiss button; floating layout only, never with data-vc-greet="false".
    var nudge = null, nudgeTimers = [], openedNote = false;
    if (!page && cfg.greet !== false) {
      nudge = el(doc, "div", "nudge"); nudge.hidden = true;
      var nudgeOpen = el(doc, "button", "nudge-open", chromeFor(pageLang(doc)).nudge); nudgeOpen.type = "button";
      var nudgeX = el(doc, "button", "nudge-x", "×"); nudgeX.type = "button"; nudgeX.setAttribute("aria-label", chromeFor(pageLang(doc)).dismiss);
      nudge.appendChild(nudgeOpen); nudge.appendChild(nudgeX);
      wrap.appendChild(nudge);
    }
    wrap.appendChild(bubble);
    shadow.appendChild(wrap);

    var meCount = 0, busy = false, dead = !!auth && !authValid, waitTimer = null, greeted = false, readOnlyChat = false;
    var storedLoad = false; // 29 Dec (S-24): true while the lines of a stored chat are drawn; they never choose the control language
    var hist = []; // the one in-memory history both modes share: {node, cls, text}; never stored, never sent to the pop-out window

    // 28 Dec (stitch, Home): the starter row under the guest welcome. A press asks that question as if typed; nothing is sent by opening.
    var starterRow = null;
    function dropStarters() { if (starterRow && starterRow.parentNode) starterRow.parentNode.removeChild(starterRow); starterRow = null; }
    function showStarters() {
      var hindi = isHindi(pageLang(doc)), row = el(doc, "div", "starters");
      row.setAttribute("role", "group"); row.setAttribute("aria-label", STARTERS_LABEL[hindi ? "hi" : "en"]);
      starterChoices(pageOrigin, hindi).forEach(function (q) {
        var b = el(doc, "button", "starter", q);
        b.type = "button";
        b.addEventListener("click", function () { if (busy || dead || waitTimer || destroyed) return; input.value = q; submit(true); if (!input.disabled) input.focus(); });
        row.appendChild(b);
      });
      starterRow = row;
      log.insertBefore(row, typing);
    }
    function add(cls, text) {
      if (destroyed) return el(doc, "div");
      if (landingMenu && cls!=="note") removeLanding();
      if (starterRow && cls === "me") dropStarters(); // 28 Dec: any first question, typed or pressed, ends the starters
      if (freshChoice && cls!=="note") retireFreshChoice();
      if (cls === "crisis" && draftOpen) setSheets(chatsOpen, memOpen); // the helpline is never behind the application draft; its edits stay
      var d = el(doc, "div", "m " + cls);
      if (cls === "me") meCount += 1;
      d.textContent = text; // never innerHTML
      log.insertBefore(d, typing);
      hist.push({ node: d, cls: cls, text: text, stored: storedLoad });
      log.scrollTop = log.scrollHeight;
      return d;
    }
    function setLine(node, text) {
      node.textContent = text; // textContent only, as everywhere else
      for (var i = 0; i < hist.length; i++) if (hist[i].node === node) hist[i].text = text;
    }
    // why: the words beside the typing dots (LOOKING_TEXT while an answer is on its way); any other wait says WAIT_TEXT.
    function setBusy(b, why) {
      busy = b;
      if (!b) checkingPortal = false;
      typingText.textContent = b ? why || WAIT_TEXT : "";
      typingText.setAttribute("lang", "en");
      typing.hidden = !b;
      refreshControls();
      if (b) status.textContent = typingText.textContent; // 28 Dec: the status line is the one live region that speaks the wait; the typing card is silent
      if (b) log.scrollTop = log.scrollHeight;
    }
    // 28 Dec (stream): a host that drops the stream (the PathLynks proxy) gets no early line from VC, so after SLOW_MS the waiting words say so honestly.
    // One change only (the typing card is a status region, so a screen reader hears it once). A line from VC itself makes this unnecessary.
    function slowWait(hasLead, typed) {
      var lang = /[\u0900-\u097f]/.test(typed) ? "hi" : (String(typed).match(HINGLISH_WORDS) || []).length >= 1 ? "hi-Latn" : "en";
      var t = setTimeout(function () { if (busy && !destroyed && !hasLead()) { typingText.textContent = SLOW_TEXTS[lang]; typingText.setAttribute("lang", lang === "hi" ? "hi" : "en"); status.textContent = SLOW_TEXTS[lang]; } }, SLOW_MS);
      return function () { clearTimeout(t); };
    }
    // A lead line (the log announces it) replaces the waiting words, so nothing is said twice.
    function quietWait() { if (busy) { typingText.textContent = ""; status.textContent = ""; } }
    function refreshControls() {
      var off = busy || dead || destroyed || !!waitTimer;
      threadSelect.disabled = off; newChat.disabled = off;
      if (draftBtn) nameDraft();
      sendBtn.disabled = off || readOnlyChat;
      modeVoice.disabled = readOnlyChat;
      input.readOnly = readOnlyChat;
      applyChrome();
      input.disabled = dead || destroyed;
      if (!dead && !busy && !waitTimer) status.textContent = "";
    }
    // 28 Dec (T-048): Hindi when the page is Hindi or the student writes Devanagari; Hinglish and English keep the English controls. A guest follows the last question (guestHindi).
    // Signed in: the last line the student wrote that says a language (lineLang), else the page language.
    function studentHindi() {
      for (var i = (hist ? hist.length : 0) - 1; i >= 0; i--) {
        if (hist[i].cls !== "me" || hist[i].stored) continue; // 29 Dec (S-24): a stored chat's old lines do not pick the labels; the page does until the student writes here
        var kind = lineLang(hist[i].text);
        if (kind) return kind === "hi";
      }
      return isHindi(pageLang(doc));
    }
    function ui() { return CHROME_TEXT[(auth ? studentHindi() : guestHindi) ? "hi" : "en"]; }
    function applyChrome() {
      var C = ui(), lg = C === CHROME_TEXT.hi ? "hi" : "en";
      function name(n, text) { if (n) { n.setAttribute("aria-label", text); if (n.getAttribute("title")) n.setAttribute("title", text); } }
      name(chatsBtn, C.chats); name(memBtn, C.memory);
      modes.setAttribute("aria-label", C.mode); modeChat.textContent = C.chat; modeVoice.textContent = C.voice; name(modeChat, C.chatMode); name(modeVoice, C.voiceMode);
      name(pop, C.pop); name(close, C.close); name(log, C.log); name(typing, C.typing);
      newChat.textContent = C.newChat; name(newChat, C.startNew); name(threadSelect, C.history); name(memory, C.yourMemory);
      input.placeholder = readOnlyChat ? C.readOnly : C.placeholder;
      input.setAttribute("aria-label", C.message); input.setAttribute("lang", lg); sendBtn.setAttribute("lang", lg);
      sendBtn.textContent = auth && pendingTurn ? C.retry : C.send;
      footTop.textContent = C.footTop; // the footer's first line follows the controls (the helpline line below it is never changed)
    }
    applyChrome();
    // A chip: a link (new tab, no opener) only for an http(s) address that sanitizeUrl accepted; plain text otherwise.
    function chip(text, href) {
      var c = el(doc, href ? "a" : "span", "chip", text);
      if (href) {
        c.href = href;
        c.target = "_blank";
        c.rel = "noopener noreferrer";
      }
      return c;
    }
    function chipRow(cls, label, chips) {
      var box = el(doc, "div", cls);
      box.appendChild(el(doc, "span", "lbl", label));
      chips.forEach(function (c) { box.appendChild(c); });
      return box;
    }
    // Owner direction (29 Nov 2026): the Sources list is closed by default (it took too much room) and opens when the visitor clicks it.
    // A native <details> keeps it keyboard and screen-reader accessible with no script.
    function linksBlock(sources, lang) {
      if (!sources.length) return null;
      var box = el(doc, "details", "src");
      var label = el(doc, "summary", "lbl", (lang === "hi" ? "स्रोत" : "Sources") + " (" + sources.length + ")");
      if (lang) label.setAttribute("lang", lang);
      box.appendChild(label);
      var row = el(doc, "div", "srclist");
      sources.forEach(function (s) { row.appendChild(chip(s.title, s.href)); });
      box.appendChild(row);
      return box;
    }
    // 25 Dec (T-19): a site that sets no sign-in page still has its own "Log in" link; a guest's button goes to that same page. No such link, no button.
    function signInPath() {
      if (signInPathOk(cfg.signInUrl)) return cfg.signInUrl;
      try { var a = doc.querySelector('a[href="/login"], a[href="/signin"]'), p = a ? a.getAttribute("href") : ""; return p === "/login" || p === "/signin" ? p : ""; } catch (e) { return ""; }
    }
    function addSignIn(bubbleEl, lang) {
      var path = !auth && cfg.signinInvite !== false ? signInPath() : "";
      if (path) { // guests only, never with the invitation off; the link opens the host's own sign-in page in this tab
        var signIn = el(doc, "a", "signin", lang === "hi" ? "साइन इन करें" : "Sign in");
        signIn.setAttribute("lang", lang);
        signIn.href = path;
        var row = el(doc, "div", "signinrow"); // a block of its own: the button starts a new line below the text in every bubble type, never inline at the end of it
        row.appendChild(signIn);
        bubbleEl.appendChild(row);
      }
    }
    // 1 Dec live (Umesh): "(/signin)" in a reply was plain text. A page the reply names in brackets that is ALSO one of the reply's own sources
    // becomes a button under the text (same tab, the path on this site), and the bracket is taken out of the text. Nothing else is linked.
    // Review 1 Dec: only a source on THIS page's own host counts, so a web source (scribd.com/signin) can never label a button for a host page.
    var pageHost = "";
    try { pageHost = pageOrigin ? new URL(pageOrigin).host : ""; } catch (e) { pageHost = ""; }
    function pageButtons(m, sources, carded) {
      var found = [], removed = false;
      carded = carded || [];
      if (!pageHost) return { text: m, buttons: found };
      var text = String(m || "").replace(/ ?\(((?:https?:\/\/[^\s()]+)|(?:\/[^\s()]*))\)/g, function (whole, ref) {
        if (found.length >= 4) return whole;
        var hit = null;
        for (var i = 0; i < sources.length && !hit; i += 1) {
          var h = sources[i].href;
          if (!h) continue;
          var path = "";
          try { var u = new URL(h); if (u.host !== pageHost) continue; path = u.pathname + u.search; } catch (e) { continue; }
          if (h === ref || path === ref) hit = { title: sources[i].title, path: path };
        }
        if (!hit || !signInPathOk(hit.path)) return whole;
        if (carded.indexOf(hit.path) >= 0) { removed = true; return ""; }
        if (!found.some(function (f) { return f.path === hit.path; })) found.push(hit);
        return "";
      });
      // 6 Dec live (Umesh): tool lines printed bare addresses ("University Finder: ... https://dev-new.vidysea.com/search?q=universities").
      // A bare https address of a reply source on this page's own host leaves the text the same way and becomes the same button. A
      // trailing full stop or comma stays in the text. Any other address (another site, not a source, past the cap) stays text.
      // A page a card under the answer already opens (carded) leaves the text too, but gets no button and takes no button slot.
      // 8 Dec live (dev-new, c8): "are described at <address>." read "described at." once the address became a button. When the address is
      // the object of a word like "at", "on" or "visit", the page's name (the source title, as on its button) takes its place in the text.
      var needsObject = /(?:^|[^A-Za-z0-9_])(?:at|on|to|via|visit|see|from)[ \t]*$/i;
      function inPlace(lead, before, title) { var name = String(title || "").trim().slice(0, 60); return name && needsObject.test(before + lead) ? lead + name : ""; }
      text = text.replace(/(^|[ \t])(https:\/\/[^\s()<>"']+?)(?=[.,;:!?]?(?:\s|$))/gm, function (whole, lead, ref, offset, all) {
        var before = all.slice(0, offset), want;
        try { want = new URL(ref); } catch (e) { return whole; }
        if (want.host !== pageHost) { // 24 Dec: a source on another site leaves the text only when a card under the reply opens exactly this address
          var other = carded.indexOf(ref) >= 0 && sources.filter(function (s) { return s.href === ref; })[0];
          if (!other) return whole;
          removed = true; return inPlace(lead, before, other.title);
        }
        if (want.hash || want.username || want.password) return whole;
        var path = want.pathname + want.search, hit = null;
        for (var i = 0; i < sources.length && !hit; i += 1) {
          var h = sources[i].href;
          if (!h) continue;
          try { var u = new URL(h); if (u.host === pageHost && !u.hash && u.pathname + u.search === path) hit = { title: sources[i].title, path: path }; } catch (e) { continue; }
        }
        if (!hit || !signInPathOk(hit.path)) return whole;
        if (carded.indexOf(hit.path) >= 0 || found.some(function (f) { return f.path === hit.path; })) { removed = true; return inPlace(lead, before, hit.title); }
        if (found.length >= 4) return whole;
        found.push(hit);
        return inPlace(lead, before, hit.title);
      });
      // r36 (13 Dec, PathLynks r35): the guest invite printed a bare site path ("Career Library is free to use: /career-library"). A bare path
      // of a reply source on this page's own host leaves the text the same way and becomes the same button. After a colon the colon goes
      // too and the sentence ends with a full stop ("।" after Devanagari); after "at", "on" or "visit" the page's name takes its place.
      text = text.replace(/(:?)(^|[ \t]+)(\/[A-Za-z0-9][^\s()<>"'\\]*?)(?=([.,;:!?\u0964]?)(?:\s|$))/gm, function (whole, colon, lead, ref, punct, offset, all) {
        if (colon && !lead) return whole;
        // Review r36b: the colon rule is for a path that ends its line; a path inside a sentence keeps the words around it.
        var atEnd = /^[.,;:!?\u0964]?[ \t\r]*(?:\n|$)/.test(all.slice(offset + whole.length));
        if (colon && !atEnd) return whole;
        var before = all.slice(0, offset), path = ref, hit = null;
        for (var i = 0; i < sources.length && !hit; i += 1) {
          var h = sources[i].href;
          if (!h) continue;
          try { var u = new URL(h); if (u.host === pageHost && !u.hash && u.pathname + u.search === path) hit = { title: sources[i].title, path: path }; } catch (e) { continue; }
        }
        if (!hit || !signInPathOk(hit.path)) return whole;
        var dup = carded.indexOf(hit.path) >= 0 || found.some(function (f) { return f.path === hit.path; });
        if (!dup && found.length >= 4) return whole;
        if (dup) removed = true; else found.push(hit);
        if (colon) return punct ? "" : (/[\u0900-\u097f]\s*$/.test(before) ? "\u0964" : ".");
        return atEnd ? inPlace(lead, before, hit.title) : lead + String(hit.title || "").trim().slice(0, 60);
      });
      // 30 Dec (w21 S-25): an address that left its own line leaves two empty lines behind; they are one again, and none stays at the end.
      return { text: found.length || removed ? (/```/.test(text) ? text.replace(/^\s+/, "") : text.replace(/^\s+/, "").replace(/(\r?\n)[ \t]*(?:\r?\n[ \t]*){2,}/g, "$1$1").replace(/(?:\r?\n[ \t]*){2,}$/, "")) : text, buttons: found };
    }
    function uiOpenPaths(ui) { // what the reply's card buttons open: a path on this page's host, a full address on another
      var out = [];
      (function walk(n) {
        if (!n || typeof n !== "object") return;
        if (n.open) { try { var u = new URL(n.open); out.push(u.host === pageHost ? u.pathname + u.search : String(n.open)); } catch (e) { /* not a page here */ } }
        (n.kids || []).forEach(walk);
      })(ui);
      return out;
    }
    function addPageButtons(bubbleEl, buttons) {
      if (!buttons.length) return;
      var row = el(doc, "div", "pagebtns");
      buttons.forEach(function (b) {
        var a = el(doc, "a", "pagebtn", b.title.slice(0, 60));
        a.href = b.path;
        a.addEventListener("click", markReopen); // a page of this site (signInPathOk paths only)
        row.appendChild(a);
      });
      bubbleEl.appendChild(row);
    }
    function markReopen(ev) {
      if (ev && (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || (typeof ev.button === "number" && ev.button !== 0))) return;
      tabWrite(win, REOPEN_KEY, String(Date.now()));
    }
    // 3 Dec: a guest's chat read back from the server by this tab's chat id (key mode only: the page key opens the read-back route). Each turn is drawn as a
    // plain question and answer and becomes context for the next question, as a live turn would. Any failure = nothing drawn (returns 0).
    var guestCrisis = false;
    async function restoreGuest() {
      var id = peekGuestChatId(win);
      if (!id || cfg.mode !== "key" || tabRead(win, NO_RESTORE_KEY) === "1") return 0;
      var url;
      try {
        var u = new URL(cfg.turnUrl);
        if (!/\/turns$/.test(u.pathname)) return 0;
        u.pathname = u.pathname.replace(/\/turns$/, "/history");
        u.search = "";
        url = u.href;
      } catch (e) { return 0; }
      var f = fetchImpl || (root.fetch && root.fetch.bind(root));
      var res, body;
      try {
        res = await f(url, { method: "POST", headers: { "content-type": "application/json", "X-VC-Key": cfg.key }, body: JSON.stringify({ chatId: id }), credentials: "omit", redirect: "error", cache: "no-store" });
        if (!res || !res.ok) return 0;
        body = await res.json();
      } catch (e) { return 0; }
      // Review A: a read-back that arrives after the visitor already asked is dropped (it would land below the new question and scramble the context).
      if (destroyed || guestAsked || !body || !Array.isArray(body.turns)) return 0;
      var n = 0;
      var list = body.turns.slice(-GUEST_HISTORY_MAX);
      guestCrisis = !!list.length && !!list[list.length - 1] && list[list.length - 1].state === "escalated"; // not drawn, but the chat's own turn stays away
      // vidyax retest (3 Dec): each answer is drawn as the live reply was (page buttons, links, a note as a note) from its state and sources, and only an
      // answer counts as context; an unanswered turn keeps its question with an empty answer, the newest one only, as live turns do.
      list.forEach(function (t, i) {
        if (!t || typeof t.q !== "string" || typeof t.a !== "string" || !t.q || t.state === "escalated") return;
        var question = t.q.slice(0, MAX_TEXT), automatic = question === OUTCOME_TURN_TEXT; // 22 Dec: the chat's own turn about the page; nobody typed it
        if (automatic) { /* its answer is drawn, its text is not */ }
        else { var ql = lineLang(question); if (ql) guestHindi = ql === "hi"; }
        if (!automatic) add("me", question);
        var r = normalizeReply({ state: t.state, message: t.a.slice(0, 8000), sources: t.sources, claims: [] });
        if (t.a || r.state !== "ok") showReply(r);
        var answered = !!t.a && typeof t.state === "string" && (r.state === "ok" || (r.state === "no_sourced_answer" && r.sources.some(function (s) { return s.href && !s.page; })));
        if (automatic) { if (answered) joinOutcome(t.a); }
        else if (answered) guestTurns.push({ q: cut(t.q, CONTEXT_Q_MAX), a: cut(t.a, CONTEXT_A_MAX) });
        else if (i === list.length - 1 && r.state === "no_sourced_answer") guestTurns.push({ q: cut(t.q, CONTEXT_Q_MAX), a: "" });
        n += 1;
      });
      guestTurns = guestTurns.slice(-CONTEXT_TURNS);
      if (n) refreshControls();
      return n;
    }
    // Unit C1: draw a checked A2UI tree (normalizeUi). Text only through textContent. vc_open: a link; this site's own pages open in the same
    // tab, any other site in a new tab with no opener. vc_ask: sends its text as the visitor's next question.
    function askNow(text, chipPressed) { // as if the visitor typed it; a draft in the box stays
      if (busy || dead || destroyed || waitTimer) return;
      var draft = input.value;
      input.value = text;
      var p = submit(false, chipPressed === true ? { chip: true } : undefined);
      if (!input.value) input.value = draft;
      updateCount();
      return p;
    }
    // A card button opens only an address on this page's own site (same host, https); anything else gets no link at all.
    // A platform host (UI_HOSTS) that is not this page's host opens in a new tab.
    function openLink(cls, label, href) {
      var same = false, ok = false;
      try { var u = new URL(href); ok = u.protocol === "https:" && !u.username && !u.password && !u.port && UI_HOSTS.indexOf(u.hostname) >= 0; same = ok && !!pageHost && u.host === pageHost; } catch (e) { same = false; ok = false; }
      if (!same && !ok) return null;
      // 28 Dec: the page is already open, so there is nothing to open
      if (same) { try { var here = carryPath().replace(/(.)\/+$/, "$1"), there = new URL(href).pathname.replace(/(.)\/+$/, "$1"); if (here && here === there) return null; } catch (e) { /* keep the link */ } }
      var a = el(doc, "a", cls, label);
      a.href = href;
      if (same) a.addEventListener("click", markReopen);
      else { a.target = "_blank"; a.rel = "noopener noreferrer"; }
      return a;
    }
    function uiNode(n, guestLines) {
      if (n.t === "Text") return el(doc, "p", "uitext " + n.v, n.text);
      if (n.t === "ToolCard") {
        var tc = el(doc, "div", "uicard tool");
        tc.appendChild(el(doc, "p", "uitext h5", n.label));
        // Some guest answers already describe the tool on a line of its own.
        // Keep the full description whenever any qualification or wording differs.
        if (!guestLines || guestLines.indexOf(n.label + ": " + n.purpose) < 0) {
          tc.appendChild(el(doc, "p", "uitext body", n.purpose));
        }
        var tl = openLink("uibtn primary", n.openLabel, n.open);
        if (tl) tc.appendChild(tl);
        return tc;
      }
      if (n.t === "Chips") {
        var cr = el(doc, "div", "uichips");
        n.items.forEach(function (c) {
          var cb = el(doc, "button", "uibtn chip", c.label);
          cb.type = "button";
          cb.addEventListener("click", function (ev) { if (cb.disabled || busy || dead || destroyed || waitTimer) return; var m0 = meCount, p = askNow(c.ask, !!ev && ev.isTrusted === true); if (meCount > m0) cb.disabled = true; return Promise.resolve(p).then(function () { if (meCount > m0) cb.disabled = true; }); });
          cr.appendChild(cb);
        });
        return cr;
      }
      if (n.t === "StepList") {
        var ol = el(doc, "ol", "uisteps");
        n.steps.forEach(function (t) { ol.appendChild(el(doc, "li", "uitext body", t)); });
        return ol;
      }
      if (n.t === "ConfirmCard") {
        if (n.act && ACTIONS[n.act.id].site && !mayAct(n.act.id)) return el(doc, "div"); // not here: no card with a button that is missing
        var cf = el(doc, "div", "uicard confirm");
        cf.appendChild(el(doc, "p", "uitext h5", n.title));
        var lines = n.fields;
        if (!n.open && !n.ask && n.act) { // an action card shows only what will be sent
          lines = ACTIONS[n.act.id].lines(n.act.inputs, /[\u0900-\u097f]/.test(n.title));
        }
        lines.forEach(function (f) { cf.appendChild(el(doc, "p", "uitext body", f.label + ": " + f.value)); });
        var tick = null;
        if (n.tick) {
          var tb = tickBox("uitick", n.tick);
          tick = tb.box;
          cf.appendChild(tb.label);
        }
        if (n.open) { var ol2 = openLink("uibtn primary", n.label, n.open); if (ol2) cf.appendChild(ol2); }
        else if (n.ask) {
          var ab = el(doc, "button", "uibtn primary", n.label);
          ab.type = "button";
          ab.addEventListener("click", function () { if (tick && !tick.checked) return; return askNow(n.ask); });
          cf.appendChild(ab);
        } else addAct(cf, n.label, n.act.id, n.act.inputs, function () { return !!tick && !!tick.checked; }, /[\u0900-\u097f]/.test(n.title) ? "hi" : "en");
        return cf;
      }
      if (n.t === "Button") {
        var cls = "uibtn" + (n.primary ? " primary" : "");
        if (n.open) {
          var a = el(doc, "a", cls, n.label);
          a.href = n.open;
          var same = false;
          try { same = !!pageHost && new URL(n.open).host === pageHost; } catch (e) { same = false; }
          if (!same) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
          else a.addEventListener("click", markReopen);
          return a;
        }
        var b = el(doc, "button", cls, n.label);
        b.type = "button";
        b.addEventListener("click", function () { return askNow(n.ask); });
        return b;
      }
      var box = el(doc, "div", n.t === "Card" ? "uicard" : n.t === "Row" ? "uirow" : "uicol");
      n.kids.forEach(function (k) { box.appendChild(uiNode(k, guestLines)); });
      return box;
    }
    function chipsOnly(ui) { return !!ui && (ui.t === "Chips" || (!!ui.kids && ui.kids.length > 0 && ui.kids.every(chipsOnly))); }
    function addUi(bubbleEl, ui, guestMessage) {
      if (!ui || !bubbleEl) return;
      var wrap = el(doc, "div", "uisurf");
      wrap.appendChild(uiNode(ui, guestMessage ? guestMessage.split(/\r?\n/) : null));
      bubbleEl.appendChild(wrap);
    }
    // B2-1 step 1: the provisional lead line, drawn before the typing card, and taken out again when the answer (or an error) arrives. It is not kept
    // in the history. Links: https only (normalizeLead); this site's own pages open in the same tab, any other site in a new tab, as every button does.
    function addLead(lead) {
      if (destroyed) return null;
      var d = el(doc, "div", "m bot lead");
      d.appendChild(el(doc, "p", "leadtext", lead.text));
      lead.tools.forEach(function (t) { d.appendChild(uiNode({ t: "Button", label: t.label, open: t.href, primary: false })); });
      log.insertBefore(d, typing);
      log.scrollTop = log.scrollHeight;
      return d;
    }
    function removeLead(node) {
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }
    function addHelpline(m) { add("crisis", (m || "It sounds like you may be going through a hard time.") + "\n" + HELP); showEnd(); }
    // 28 Dec: the newest answer is read from its first line. One that fits stays with its end in view; one taller than the chat window opens at its top.
    // late: something added under an answer already on screen; it never moves a student who is reading elsewhere in the chat.
    function showEnd(late) {
      if (late && !logAtBottom) return;
      log.scrollTop = log.scrollHeight;
      var i = hist.length - 1, first = i < 0 ? null : hist[i].node;
      for (; i >= 0 && hist[i].cls !== "me"; i--) first = hist[i].node;
      if (i < 0) first = hist.length ? hist[hist.length - 1].node : null; // no question in this chat yet: only the newest line counts
      if (!first || !first.getBoundingClientRect || !log.getBoundingClientRect) return;
      var a = first.getBoundingClientRect(), b = log.getBoundingClientRect();
      if (b.height > 0 && a.height > 0 && a.top < b.top) log.scrollTop += a.top - b.top - 8;
    }
    function showReply(r, evidence) {
      var m = withoutCardLines(r.message, r.ui);
      // Live and restored guest turns use the question's language, even when a cited title is in English.
      var lang = auth ? null : guestHindi ? "hi" : "en";
      var pages = { text: m, buttons: [] };
      if (r.state === "ok" || r.state === "no_sourced_answer") {
        // a page a card under the answer already opens gets no second button (its bare address still leaves the text)
        pages = pageButtons(m, r.sources, uiOpenPaths(r.ui)); m = pages.text;
      }
      else m = r.message;
      if (r.state === "escalated") { addHelpline(m); return; }
      var bubbleEl, claimSlot;
      // r36 review: the engine's page-only source (a bare path made a link) is not a source of the answer, so it is never listed.
      var listed = r.sources.filter(function (s) { return !s.page; });
      var links = linksBlock(r.state === "no_sourced_answer" ? listed.filter(function (s) { return s.href; }) : listed, lang);
      // 30 Dec (w16, S-grader): the "own knowledge" note stands directly under the reply text, before the page buttons, cards and chips, so it is not read as one more answer option.
      // The real Sources fold stays at the end; a reply with real sources has no such note.
      function addBasis() {
        if (links || !r.modelKnowledge || r.state === "sign_in_required") return;
        var basis = el(doc, "details", "src basis");
        // 28 Dec: two graders read the bare "Sources" with nothing to count as an empty line; the label now says what the answer rests on
        // 29 Dec (S-HI): the label follows the reply's own script and the student's last line, in Hindi, Hinglish or English (a signed-in chat has no fixed page language).
        var bl10 = lang === "hi" || /[\u0900-\u097f]/.test(m) ? "hi" : lastSaidHinglish() || hinglishCount(m) >= 2 ? "hi-Latn" : subjectLang() === "hi" ? "hi" : "en";
        var heading = el(doc, "summary", "lbl", bl10 === "hi" ? "सामान्य जानकारी पर आधारित (कृपया जाँच लें)" : bl10 === "hi-Latn" ? "Yeh aam jaankari hai, ek baar check kar lein" : "Based on general knowledge (please check)");
        var bl = el(doc, "div", "srclist");
        var note = el(doc, "span", "basisnote", bl10 === "hi" ? "यह जवाब मेरी अपनी जानकारी पर आधारित है। मुझे कोई प्रासंगिक स्रोत नहीं मिला।" : bl10 === "hi-Latn" ? "Yeh jawab meri apni jaankari se hai; mujhe is par koi source nahi mila." : "From my own knowledge: I did not find a relevant source.");
        if (lang || bl10 !== "en") {
          heading.setAttribute("lang", lang || bl10);
          note.setAttribute("lang", lang || bl10);
        }
        basis.appendChild(heading);
        bl.appendChild(note);
        basis.appendChild(bl);
        bubbleEl.appendChild(basis);
      }
      // PL-23 (1 Dec): a web-grounded answer (no knowledge-base claim, but real links) is an answer, not a "could not find" note
      var webAnswer = r.state === "no_sourced_answer" && !!m && r.sources.some(function (s) { return s.href && !s.page; });
      if (r.state === "no_sourced_answer" && !webAnswer) {
        bubbleEl = add("note", m || (lang === "hi" ? "मुझे इस सवाल का जवाब किसी स्रोत में नहीं मिला। किसी काउंसलर से पूछें या सवाल दूसरे शब्दों में लिखें।" : "I could not find a sourced answer to that. Please ask a counsellor, or try rephrasing."));
        if (!m && lang) bubbleEl.setAttribute("lang", lang);
        // 29 Dec (S-24): a comparison shown as a general-knowledge note is a real table too
        if (m) drawShaped(bubbleEl, m);
        addBasis();
        addPageButtons(bubbleEl, pages.buttons);
        // 25 Dec (T-05): the note told the student to sign in and gave no button
        if (r.signInSuggested === true) addSignIn(bubbleEl, lang);
      }
      else if (r.state === "sign_in_required") {
        // 29 Dec (T-04): this very note is already in the chat, so only its first sentence (it says to sign in) and the button come again.
        // 30 Dec (T-04): and its last one, "Until then, ask me anything general ...": without it the short note only refused.
        // Guests only. A sentence ends at a dot after a whole word with a new sentence behind it, so "e.g. with" does not end it.
        if (!auth && m && hist.some(function (h) { return h.cls === "note" && h.text === m; })) {
          var firstLine = (/^[\s\S]*?(?:[^.\s]{2,}\.(?=\s+[^a-z\s])|।(?=\s))/.exec(m) || [m])[0];
          var meanwhile = /^(?:[^]*[.।?!]\s+|[^]*\n\s*|\s*)((?:Until then|Tab tak|तब तक)[,\s][^]*)$/.exec(m.slice(firstLine.length));
          if (/sign in|साइन इन/i.test(firstLine)) m = firstLine + (meanwhile ? " " + meanwhile[1] : "");
        }
        bubbleEl = add("note", m || (lang === "hi" ? "आगे बढ़ने के लिए साइन इन करें।" : "Please sign in to continue with this question."));
        if (!m && lang) bubbleEl.setAttribute("lang", lang);
        addSignIn(bubbleEl, lang);
      }
      else {
        var ranking = evidence && evidence.ranking, liveRecord=evidence && evidence.liveRecord;
        var neutral = liveRecord ? "Ask again to check your current records." : "Career categories are checked live. Ask again to see your current matches.";
        bubbleEl = add("bot", ranking || liveRecord ? neutral : m || "(no reply)");
        // The graph often builds the message from the claims. Render that paragraph
        // once, with its references. Keep add()'s full history text and live evidence intact.
        if (!evidence && r.state === "ok" && r.claims.length &&
            r.claims.every(function (c) { return !c.unverified && c.text.trim(); })) {
          var paragraph = r.claims.map(function (c) { return c.text; }).join(" ");
          if (m === paragraph || m.indexOf(paragraph + "\n\n") === 0) {
            bubbleEl.textContent = "";
            claimSlot = el(doc, "div");
            bubbleEl.appendChild(claimSlot);
            if (m.length > paragraph.length) {
              var restText = m.slice(paragraph.length), restBox = el(doc, "div");
              bubbleEl.appendChild(drawShaped(restBox, restText) ? restBox : el(doc, "span", "", restText));
            }
          }
        }
        // 28 Dec: a two-country comparison block of official figures becomes one table (the saved history text stays the engine's text)
        if (!evidence && !claimSlot && !ranking && !liveRecord) drawShaped(bubbleEl, m);
        if (!(evidence && r.state === "ok")) addBasis();
        if (evidence && r.state === "ok") {
          var localLine = el(doc,"div","",m);
          bubbleEl.textContent = "";
          bubbleEl.appendChild(localLine);
          addBasis();
          try {
            if (ranking || liveRecord) {
              evidenceLines.push({line:localLine,original:neutral});
              if (evidence.recordKind) {
                var records=verifiedRows(evidence.table,evidence.recordKind,m);
                if (records) showRecordTable(localLine,records,m);
              }
              if (liveRecord && evidence.scope && evidence.scope.shortlist) recentEvidence=evidence.scope;
              if (liveRecord && evidence.check) offerEvidence(evidence.check,evidence.text,bubbleEl,localLine,evidence.epoch,true);
            }
            else if (evidence.shortlist) offerShortlist(evidence.scope,localLine);
            else if (evidence.match) offerMatches(evidence, bubbleEl, localLine);
            else offerEvidence(evidence.check, evidence.text, bubbleEl, localLine, evidence.epoch);
          }
          catch(e) { clearEvidence(); }
        }
        addPageButtons(bubbleEl, pages.buttons);
        // 30 Nov "help, then tell": a guest answer that also invites sign-in gets the same button, under the same guards
        if ((r.state === "ok" || webAnswer) && r.signInSuggested === true) addSignIn(bubbleEl, lang);
      }
      // Unit C1: cards only on an answer (never on a crisis, sign-in or error reply; escalated returned above)
      // 28 Dec: a sign-in reply may carry question chips and nothing else; anything with a card in it is still not drawn
      if (r.state === "ok" || r.state === "no_sourced_answer" || (r.state === "sign_in_required" && chipsOnly(r.ui))) addUi(bubbleEl, r.ui, m);
      if (r.state === "ok" && r.claims.length) {
        var ul = el(doc, "ul", claimSlot ? "claims answer" : "claims");
        ul.setAttribute("role", "list"); // list-style:none drops the list role in some browsers
        r.claims.forEach(function (c) {
          var li = el(doc, "li", c.unverified ? "uv" : "");
          li.appendChild(el(doc, "span", "ct", c.text));
          if (c.unverified) {
            var flag = el(doc, "span", "flag", lang === "hi" ? "पुष्टि नहीं हुई" : "Not verified");
            if (lang) flag.setAttribute("lang", lang);
            li.appendChild(flag);
          }
          var own = (c.refs || []).map(function (i) { return r.sources[i]; }).filter(Boolean);
          if (own.length) {
            var refs = el(doc, "span", "refs");
            own.forEach(function (s) { refs.appendChild(chip(s.title, s.href)); });
            li.appendChild(refs);
          }
          ul.appendChild(li);
        });
        (claimSlot || bubbleEl).appendChild(ul);
      }
      if (links) bubbleEl.appendChild(links);
      if (auth && r.profile && r.profile.length) { // signed-in only: an anonymous visitor has no profile, whatever a reply carries
        bubbleEl.appendChild(chipRow("used", "From your profile", r.profile.map(function (f) { return chip(factName(f.key) + ": " + f.value + (f.from ? " · " + f.from : "")); })));
      }
      showEnd();
      return bubbleEl;
    }
    // 5 Dec 2026 (Umesh: "search krna chaiyee frontend mai"): a live reply's page action opens the site's own search. Only this page's own site and
    // its /search path. On the search page the address changes with no reload (the page re-runs its search); on another page the chat is marked to
    // reopen and the page goes there, unless the visitor has typed into a form on the page (then the card's Open button stays for them to press).
    // Any non-empty text field or text editor on the page counts as the visitor's work (a React-controlled field keeps value == defaultValue, so a
    // "changed since load" test would miss it). A prefilled field also stops the page change: the safe side, the card's Open button stays.
    // Not covered: fields inside the site's own shadow roots or iframes (document.querySelectorAll does not reach them).
    function pageHasTypedText() {
      try {
        if (!doc.querySelectorAll) return false;
        var f = doc.querySelectorAll("input, textarea, [contenteditable]");
        // 7 Dec: the site's search box holding the words already in the page's own address (?q=) is not unsaved text.
        var shown = "";
        try { if (win.location.pathname === "/search") shown = String(new URLSearchParams(win.location.search || "").get("q") || "").trim(); } catch (e) { shown = ""; }
        for (var i = 0; i < f.length; i++) {
          var n = f[i], tag = String(n.tagName || "").toLowerCase();
          if (tag !== "input" && tag !== "textarea") {
            var ce = String((n.getAttribute && n.getAttribute("contenteditable")) || "").toLowerCase();
            if (ce !== "false" && String(n.textContent || "").trim() !== "") return true;
            continue;
          }
          var t = String(n.type || "").toLowerCase();
          if (t === "hidden" || t === "submit" || t === "button" || t === "reset" || t === "checkbox" || t === "radio" || t === "file" || t === "range" || t === "color" || t === "image") continue;
          if (typeof n.value === "string" && n.value.trim() !== "" && n.value.trim() !== shown) return true;
        }
      } catch (e) { return true; }
      return false;
    }
    // T-055. Only a live signed-in command and a matching typed action may move the page.
    // These selectors refer to the host's fixed panels. No host content is copied into chat.
    var portalPages = [
      { origin: PATHLYNKS_SITE, path: "/career-quest/know-yourself", id: "tour-ky-psychometric", label: "Assessments", noun: /^(?:assessments?|know yourself|असेसमेंट(?:्स)?)$/i },
      { origin: VIDYSEA_SITE, path: "/student/journey-details?section=shortlisted", id: "shortlist-scope", label: "Shortlist", noun: /^(?:shortlist|shortlisted programmes?|शॉर्टलिस्ट)$/i }
    ];
    var portalTimer;
    var subjectsPage = {origin:portalPages[0].origin,path:"/career-quest/career-selection",label:"Subject Selection"};
    function wantsSubjects(text) {
      var t = String(text||"").trim().replace(/\s+/g," ").replace(/^(?:hi|hello|hey|ok|okay|so|and)[,!. ]+/i,"")
        .replace(/^(?:please|pls|plz|कृपया) /i,"").replace(/ (?:please|pls|plz|bhai|yaar|sir|mam)[.!?।]*$/i,"");
      var ss="(?:subject selection|सब्जेक्ट सिलेक्शन|विषय चयन)", mine="(?:(?:mera|meri|mere|apna|apni|apne|मेरा|मेरे|अपना|अपने) )?";
      // 24 Dec: the same wishes the engine reads as this page (catalog.ts START_SUBJECT_SELECTION and SUBJECT_WISH). The signed reply must name it too.
      if (new RegExp("^(?:(?:(?:i (?:want|need|would like) to |i['’]d like to |let(?:['’]?s| us) |(?:(?:can|could) you )?help me (?:to )?)?(?:start|begin|do|try) (?:with )?|(?:(?:can|could) you )?help me (?:with|in) |i (?:want|need) (?:(?:some )?help (?:with|in) )?)?(?:my |the )?"+ss+
          "|(?:(?:mujhe|mere ko|merko|मुझे|मेरे को) )?"+mine+ss+" (?:kar(?:na|ni) hai|kar(?:wa|a) do|kar(?:wa|a)o|(?:start|shuru) (?:karo|kar do|karna hai|karte hain)|करना है|करवा दो|करा दो|शुरू (?:करो|कर दो|करना है)|(?:me|mein|में) (?:(?:meri|मेरी) )?(?:help|madad|मदद) (?:karo|kar do|chahiye|करो|कर दो|चाहिए))"+
          "|(?:(?:mujhe|mere ko|merko|मुझे|मेरे को) )?"+mine+"(?:subjects?(?: combination)?|streams?|विषय|सब्जेक्ट(?:्स)?|स्ट्रीम) (?:(?:choose|select|pick|चूज़|सेलेक्ट|सिलेक्ट) (?:kar(?:na|ne|ni) (?:hai|hain)|करन(?:ा|े|ी) (?:है|हैं))|chun(?:na|ne|ni) (?:hai|hain)|चुनन(?:ा|े|ी) (?:है|हैं))"+
          "|(?:(?:(?:can|could) you )?help me (?:to )?|i (?:want|need) to )(?:choose|select|pick) (?:my |the )?subjects)[.!?।]*$","i").test(t)) return true;
      return /^(?:(?:(?:can|could) you (?:please )?)?(?:open|go to|take me to) (?:my |the )?subject selection|i (?:want|need) to (?:start|begin|do) (?:my )?subject selection|(?:mujhe|mere ko|merko|मुझे|मेरे को) (?:subject selection|सब्जेक्ट सिलेक्शन|विषय चयन) (?:karna hai|करना है))[.!?।]*$/i.test(t);
    }
    // 26 Dec: the note says only what the reply above it does not (the page state), in the language of the chat. "Subject Selection" and "Got it" are the site's own words.
    var SUBJECT_NOTES = {
      en: {check:"Checking the page.", form:"The form is open on the page.", covered:"Press Got it on the page to start.",
        empty:"No subjects are listed for this board. Check with your school admin.", open:"Subject Selection is open.", fail:"Could not open Subject Selection. On this Career Selection page, open the subjects section."},
      "hi-Latn": {check:"Page check ho raha hai.", form:"Page par form khul gaya hai.", covered:"Shuru karne ke liye page par Got it dabaiye.",
        empty:"Is board ke liye koi subjects listed nahi hain. Apne school admin se poochiye.", open:"Subject Selection khula hua hai.", fail:"Subject Selection nahi khul paya. Is Career Selection page par subjects wala hissa kholiye."},
      hi: {check:"\u092a\u0947\u091c \u091c\u093e\u0901\u091a\u093e \u091c\u093e \u0930\u0939\u093e \u0939\u0948\u0964", form:"\u092a\u0947\u091c \u092a\u0930 \u092b\u093c\u0949\u0930\u094d\u092e \u0916\u0941\u0932 \u0917\u092f\u093e \u0939\u0948\u0964",
        covered:"\u0936\u0941\u0930\u0942 \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u092a\u0947\u091c \u092a\u0930 Got it \u0926\u092c\u093e\u0907\u090f\u0964",
        empty:"\u0907\u0938 \u092c\u094b\u0930\u094d\u0921 \u0915\u0947 \u0932\u093f\u090f \u0915\u094b\u0908 \u0935\u093f\u0937\u092f \u0938\u0942\u091a\u0940 \u092e\u0947\u0902 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u0905\u092a\u0928\u0947 \u0938\u094d\u0915\u0942\u0932 \u090f\u0921\u092e\u093f\u0928 \u0938\u0947 \u092a\u0942\u091b\u093f\u090f\u0964",
        open:"Subject Selection \u0916\u0941\u0932\u093e \u0939\u0941\u0906 \u0939\u0948\u0964",
        fail:"Subject Selection \u0928\u0939\u0940\u0902 \u0916\u0941\u0932 \u092a\u093e\u092f\u093e\u0964 \u0907\u0938 Career Selection \u092a\u0947\u091c \u092a\u0930 \u0935\u093f\u0937\u092f\u094b\u0902 \u0935\u093e\u0932\u093e \u0939\u093f\u0938\u094d\u0938\u093e \u0916\u094b\u0932\u093f\u090f\u0964"}
    };
    function lastSaidHinglish() { // the student's own last line, two or more Hinglish words
      for (var i = hist.length - 1; i >= 0; i--) { if (hist[i].cls !== "me") continue; return hinglishCount(hist[i].text) >= 2; }
      return false;
    }
    function subjectLang() { // the student's own last line first, else the chat as the page lines read it (draftLang)
      for (var i = hist.length - 1; i >= 0; i--) {
        if (hist[i].cls !== "me") continue;
        var said = String(hist[i].text || "");
        if (/[\u0900-\u097f]/.test(said)) return "hi";
        if ((said.match(HINGLISH_WORDS) || []).length >= 1) return "hi-Latn";
        break;
      }
      return draftLang();
    }
    // 28 Dec (signed, S-SUB1, S-SUB2): a note that says what the reply above it already says is not shown twice. The reply's words are checked, never the page's.
    var SUBJECT_OPENED = "|\\bopened\\s+subject\\s+selection|\\bsubject\\s+selection\\s+(?:is\\s+open|khol\\s+(?:diya|di)|khul\\s+gaya|khola)|(?:\\u0935\\u093f\\u0937\\u092f\\s+\\u091a\\u092f\\u0928|subject\\s+selection)[^\\u0964.\\n]{0,30}(?:\\u0916\\u094b\\u0932|\\u0916\\u0941\\u0932)";
    var SUBJECT_SAID = {covered:new RegExp("\\bgot it\\b|\\u0926\\u092c\\u093e\\u0907\\u090f"+SUBJECT_OPENED,"i"), form:new RegExp("\\bform\\b[^.!?\\n]{0,40}\\b(?:open|opened|khul|khula)\\b|\\bopen(?:ed)?\\b[^.!?\\n]{0,40}\\bform\\b|\\u092b\\u093c?\\u0949\\u0930\\u094d\\u092e[^\\u0964.\\n]{0,30}\\u0916\\u0941\\u0932"+SUBJECT_OPENED,"i")};
    function subjectNote(note, T, kind) {
      var said = false;
      for (var i = hist.length - 1; i >= 0 && hist[i].cls !== "me"; i--) if (hist[i].cls === "bot" && SUBJECT_SAID[kind] && SUBJECT_SAID[kind].test(hist[i].text)) said = true;
      if (!said) { setLine(note, T[kind]); return; }
      for (var j = 0; j < hist.length; j++) if (hist[j].node === note) { hist.splice(j, 1); break; }
      if (note.parentNode) note.parentNode.removeChild(note);
    }
    function checkSubjectTab() {
      if (!auth || !authValid || destroyed || panel.hidden || readOnlyChat || !portalHere(subjectsPage) || !ownsSelectedThread()) return;
      var epoch=threadEpoch, generation=scopeVersion, tries=0, covers=0, clicked=false, T=SUBJECT_NOTES[subjectLang()], note=add("note",T.check);
      clearTimeout(portalTimer);
      function inspect() {
        if (destroyed || dead || epoch!==threadEpoch || generation!==scopeVersion || panel.hidden || !note.parentNode || consentNeeded ||
            listConsent || readOnlyChat || !portalHere(subjectsPage) || !ownsSelectedThread()) return;
        try {
          var buttons=doc.querySelectorAll('main nav[aria-label="Selection navigation"] button[type="button"]');
          var targets=Array.prototype.filter.call(buttons,function(b){return b.textContent.trim()==="Subject Selection";});
          var active=Array.prototype.filter.call(buttons,function(b){return b.getAttribute("aria-current")==="step";});
          var target=targets.length===1 && targets[0];
          if (target && !clicked && active.length===1 && active[0].textContent.trim()==="Career Selection" &&
              portalVisible(target) && !input.value.trim() && !pageHasTypedText()) {
            clicked=true;
            target.click();
          }
          var mounted=target && target.getAttribute("aria-current")==="step" &&
            Array.prototype.some.call(doc.querySelectorAll("main h2"),function(h){return h.textContent.trim()==="Select Your Subjects" && portalVisible(h);});
          // 25 Dec: PathLynks now keeps this step behind one "Add subjects" button on the Career Selection page. It only opens the form; nothing is saved.
          var adds=buttons.length ? [] : Array.prototype.filter.call(doc.querySelectorAll("main button"),function(b){return /^Add subjects$/i.test(b.textContent.trim()) && portalVisible(b);});
          var formOpen=function(){return Array.prototype.some.call(doc.querySelectorAll("main h2"),function(h){return h.textContent.trim()==="Add Your Board & Subjects" && portalVisible(h);});};
          if (adds.length===1 && !clicked && !formOpen() && !input.value.trim() && !pageHasTypedText()) {
            clicked=true;
            adds[0].click();
          }
          if (formOpen()) {
            // The site's own first-visit message can lie over the form. It stays the student's to close.
            var covered=Array.prototype.some.call(doc.querySelectorAll("h2"),function(h){return h.textContent.trim()==="Why Career Selection is Important?" && portalVisible(h);});
            subjectNote(note,T,covered ? "covered" : "form");
            // Stay with it while the message covers the form (about 60 s, slower), so the note follows the student closing it. Never click it for them.
            if (covered && ++covers<=60) portalTimer=setTimeout(inspect,1000);
            return;
          }
          if (mounted) {
            var empty=Array.prototype.some.call(doc.querySelectorAll("main p"),function(n){
              return /^No subjects found(?: for this board\.)?$/.test(n.textContent.trim()) && portalVisible(n);
            });
            setLine(note,empty ? T.empty : T.open);
            return;
          }
        } catch (ignore) { /* unrecognised portal, leave the choice to the student */ }
        if (++tries<24) portalTimer=setTimeout(inspect,250);
        else setLine(note,T.fail);
      }
      inspect();
    }
    // T-055.9. Only a live signed reply can suggest a native switch. Neither
    // the source nor the destination accepts a URL, credential or student ID.
    var activityPage = {origin:portalPages[0].origin,path:"/career-quest/profile-building",label:"Profile Building"};
    var activityHints = {
      next:"Check your current step in Profile Building.",
      form:"Review your activity in Profile Building before saving.",
      log:"Check your log book in Profile Building."
    };
    var journey, journeyTimer, liveActivity;
    function resetJourney() {
      clearTimeout(journeyTimer);
      if (journey && journey.card && journey.card.parentNode) journey.card.parentNode.removeChild(journey.card);
      if (liveActivity && liveActivity.line) liveActivity.line.textContent = liveActivity.fallback;
      journey = liveActivity = null;
    }
    function journeyCurrent(j) {
      return j && j===journey && !destroyed && !dead && auth && authValid && !readOnlyChat && !doc.hidden &&
        !panel.hidden && !listConsent && !consentNeeded && scopeVersion===j.version && j.epoch===threadEpoch &&
        selectedThread===j.thread && ownsSelectedThread() && pageOrigin===win.location.origin &&
        win.location.pathname===j.path && win.location.search===j.search && !win.location.hash;
    }
    function journeyScope() {
      return {thread:selectedThread,epoch:threadEpoch,version:scopeVersion,path:win.location.pathname,search:win.location.search};
    }
    function journeyDraft() {
      if (input.value.trim() || pageHasTypedText()) return true;
      try {
        return Array.prototype.some.call(doc.querySelectorAll('input[type="file"]'),function(n){return !!(n.files && n.files.length);});
      } catch (ignore) {return true;}
    }
    function plainRequest(s) {
      return s.trim().toLowerCase().replace(/\s+/g," ").replace(/[.!?]+$/,"")
        .replace(/^(?:(?:can|could|would) you )?(?:please |pls |plz )?/,"");
    }
    // Match the whole request and the exact typed destination. A response
    // naming the right portal alone cannot grant a switch for a different task.
    function requestedSwitch(q,vy) {
      var site=vy?"vidysea":"pathlynks";
      if (q.length>220) return;
      if (["switch to ","go to ","open ","take me to ","switch back to ","go back to ","take me back to "].some(function(x){return q===x+site;}) ||
          [" kholo"," par chalo"," pe chalo"," pe le chalo"].some(function(x){return q===site+x;}))
        return vy?"vy_dashboard":"pl_dashboard";
      if (vy && /\bvidysea\b/.test(q) && /\bshortlist(?:ed)?\b/.test(q) && ownShortlistRequest(q)) return "vy_shortlist";
      if (!vy && /^(?:which|what) (?:pathlynks assessments have i completed|assessments have i completed on pathlynks)$/.test(q))
        return "pl_assessments";
      var parts=/^(?:open|take me to|go to|show(?: me)?|list|check|what is|what are) (?:my |the )?(.+)$/.exec(q) ||
        /^(?:(?:meri|mera|mere) )?(.+) (?:kholo|open karo|dikhao|batao|kya hai)$/.exec(q);
      if (!parts) return;
      var words=parts[1], suffix=" on "+site;
      var noun=words.startsWith(site+" ")?words.slice(site.length+1):words.endsWith(suffix)?words.slice(0,-suffix.length):"";
      var pages=vy?{
        vy_shortlist:/^(?:shortlist|shortlisted (?:universities|programmes|programs|courses)|saved universities)$/,
        vy_journey:/^journey maps?$/, vy_applications:/^(?:university |college )?applications?$/,
        vy_scholarships:/^(?:saved )?scholarships?$/, vy_search:/^(?:university search|university finder|universities)$/,
        vy_dashboard:/^dashboard$/
      }:{
        pl_assessments:/^(?:completed )?assessments?$/, pl_activities:/^(?:next activity|activities|activity upload form|profile building|log ?book)$/,
        pl_subjects:/^subject selection$/, pl_matches:/^(?:career )?matches$/, pl_dashboard:/^dashboard$/
      };
      return Object.keys(pages).find(function(key){return pages[key].test(noun);});
    }
    // Text in Hindi script passes here: the server has checked its words.
    var GOING_WORDS=/\b(?:back|return|send|redirect|head|navigate|go(?:ing)?|take|bring|switch|move|open|visit|leave|exit|site|website|platform|portal|[wv]ap[ai]s|laut\w*|chal\w*|jaa?na|jaa?o|jaa?u|jaa?ye|le ?jaa?\w*|khol\w*|bhej\w*|ja[iy]+e|bahar)\b|path ?lynks|vidysea|[\u0900-\u097F]/;
    function switchCard(ui,question) {
      if (!Array.isArray(ui) || ui.length!==2) return;
      var c=ui[0], u=ui[1], cs=c && c.createSurface, uc=u && u.updateComponents;
      if (!cs || !uc || c.version!=="v0.9" || u.version!=="v0.9" ||
          !keysOnly(c,["version","createSurface"]) || !keysOnly(u,["version","updateComponents"]) ||
          cs.surfaceId!=="vc_switch" || uc.surfaceId!==cs.surfaceId || !keysOnly(cs,["surfaceId","catalogId"]) ||
          typeof cs.catalogId!=="string" || !UI_CATALOG.test(cs.catalogId) || !keysOnly(uc,["surfaceId","components"])) return;
      var a=uc.components;
      if (!Array.isArray(a) || a.length!==5 || a.some(function(n){return !n || typeof n!=="object";})) return;
      var act=a[3].action, ev=act && act.event, ctx=ev && ev.context;
      if (!ctx || !keysOnly(act,["event"]) || !keysOnly(ev,["name","context"]) || ev.name!=="vc_switch" ||
          !keysOnly(ctx,["destination"]) || typeof ctx.destination!=="string" ||
          !keysOnly(a[0],["id","component","child"]) || a[0].id!=="root" || a[0].component!=="Card" || a[0].child!=="actions" ||
          !keysOnly(a[1],["id","component","children"]) || a[1].id!=="actions" || a[1].component!=="Column" ||
          !Array.isArray(a[1].children) || a[1].children.length!==2 || a[1].children[0]!=="ack" || a[1].children[1]!=="go" ||
          !keysOnly(a[2],["id","component","value","label"]) || a[2].id!=="ack" || a[2].component!=="CheckBox" || a[2].value!==false ||
          !keysOnly(a[3],["id","component","action","child","variant"]) || a[3].id!=="go" || a[3].component!=="Button" ||
          a[3].child!=="caption" || a[3].variant!=="primary" || !keysOnly(a[4],["id","component","text"]) ||
          a[4].id!=="caption" || a[4].component!=="Text") return;
      var vy=pageOrigin===portalPages[0].origin, site=vy?"Vidysea":"PathLynks", q=plainRequest(question);
      // G6 part 2 (15 Dec): a programme search asked on PathLynks may get Vidysea's university search without naming Vidysea. Only that one
      // destination, only on the PathLynks page and only when the question asks for no other switch; never for someone else's search.
      // 22 Dec: side by side the server has already settled whose search it is, so "my dad's budget is 10 lakh" does not refuse the search card; and on
      // the Vidysea page "add Heidelberg to my PathLynks universities" may get the PathLynks dashboard; "take me back" in any words gets the other
      // site's front page, on PathLynks only for a text with a word of going or a site's name. Every other destination shows the student's own records and keeps all the checks.
      var asked=requestedSwitch(q,vy), search=vy && ctx.destination==="vy_search";
      var implicit=asked===undefined && (search || (sideBySide && (vy?ctx.destination==="vy_dashboard" && GOING_WORDS.test(q):ctx.destination==="pl_dashboard"))), settled=sideBySide && implicit && search;
      if ((!vy && pageOrigin!==portalPages[1].origin) ||
          (!implicit && asked!==ctx.destination) ||
          (!implicit && !(vy?/\bvidysea\b/:/\bpathlynks\b/).test(q)) ||
          !settled && (/\b(?!(?:master|bachelor|doctor|what|who|where|that|there|here|it|let)['’]s\b)\w+['’]s\b/.test(q) ||
          /\b(?:someone|another|his|her|their|friend|dost|son|daughter|beta|beti|brother|bhai|sister|behen|cousin|mom|mother|mummy|dad|father|papa|parents?|uncle|aunt|wife|husband|child|kid)\b/.test(q)) ||
          a[2].label!=="I want to continue on "+site+"." || a[4].text!=="Switch to "+site) return;
      return {vy:vy,carry:search || (vy && ctx.destination==="vy_dashboard"),label:a[2].label,caption:a[4].text};
    }
    // The one tick-box drawing: an unchecked checkbox in a label (the switch card, the ConfirmCard and the application draft use it).
    function tickBox(cls,text) {
      var label=el(doc,"label",cls), box=el(doc,"input","");
      box.type="checkbox"; box.checked=false;
      label.appendChild(box); label.appendChild(doc.createTextNode(" "+text));
      return {label:label,box:box};
    }
    // 23 Dec: the two test sites share one parent domain. The press leaves the random one-time code of the switch card (nothing else) in a cookie there for five
    // minutes; the chat on Vidysea hands it in once and gets what the two were at. No account is named or linked by it. Approved by Umesh on 23 Dec.
    function switchCookie(value, age) { doc.cookie = "vc_switch=" + value + "; domain=.vidysea.com; path=/; max-age=" + age + "; secure; samesite=lax"; }
    // 23 Dec review: a code left by a student who is now signed out, or is another student, is not handed to the next one.
    function forgetSwitch() { heldSwitch = null; if (sideBySide) try { switchCookie("", 0); } catch (e) { /* no cookies */ } }
    // The press on a switch to Vidysea, on the card or on the site's own button: the code goes into the cookie and the server is told. Not waited for.
    // `armed:false` = this account left nothing, so the code is of no use, or belongs to a student who was signed in before: it goes at once.
    function leaveSwitch(card) {
      if (/^[A-Za-z0-9_-]{32}$/.test(String(card.code || ""))) try { switchCookie(card.code, 300); } catch (e) { /* no cookies: the linked account still gets it */ }
      resource('/arrival/arm', 'POST', {}).then(function (r) { if (r.ok && r.body && r.body.armed === false) forgetSwitch(); }).catch(function () { /* the button is there */ });
    }
    // 30 Dec (S-27): an ordinary PathLynks reply in a study talk brings a code too, for a press on the site's own switch button. Only the newest one is held, in
    // memory, for this student and this chat, for five minutes. Clearing the chat, signing out or a reply about distress ends it. A good reply without a code
    // changes nothing here: VC left the older note as it is (a switch card's own, too), or ended it, and then its code opens nothing.
    // Known limit: behind the PathLynks proxy the page can't see at the press that another student signed in in another tab since the last reply; that student could
    // then be offered the topic (closed words, no name) of the first one.
    var heldSwitch = null, HELD_SWITCH_MS = 300000;
    function holdSwitch(body) {
      if (!sideBySide || pageOrigin !== portalPages[0].origin) return;
      if (typeof body.switchCode === "string" && /^[A-Za-z0-9_-]{32}$/.test(body.switchCode)) heldSwitch = {code:body.switchCode,at:profileNow(),thread:selectedThread,epoch:threadEpoch,who:carryWho()};
      else if (body.state !== "ok" && body.state !== "no_sourced_answer") heldSwitch = null;
    }
    function pressedSwitch(ev) {
      var held = heldSwitch, t = ev.target, age = held ? profileNow() - held.at : -1;
      if (!held || age < 0 || age >= HELD_SWITCH_MS || held.thread !== selectedThread || held.epoch !== threadEpoch || held.who !== carryWho() ||
          destroyed || dead || !signedPortal() || listConsent || consentNeeded || !win.location || win.location.origin !== pageOrigin) return;
      if (t && typeof t.closest === "function" && t.closest('button[type="button"][title="Explore Further Studies on Vidysea"]')) leaveSwitch(held);
    }
    // The code stays until the server has answered, so a busy moment only means the next page tries again. Bounded: the chat never waits long for it.
    function bringArrival() {
      var m = null;
      if (!sideBySide || arrivalSearch || pageOrigin !== portalPages[1].origin) return Promise.resolve();
      try { m = /(?:^|;\s*)vc_switch=([A-Za-z0-9_-]{32})(?:;|$)/.exec(String(doc.cookie || "")); } catch (e) { /* no cookies: no code */ }
      if (!m) return Promise.resolve();
      var got = resource('/arrival/arm', 'POST', {code:m[1]}).then(function (r) {
        if (!r.ok) return;
        forgetSwitch();
        if (destroyed || arrivalSearch || !r.body) return;
        arrivalSearch = arrivalNote(r.body.arrival);
        if (!arrivalSearch || !arrivalReady || busy) return;
        // It came after the wait below: the same new chat as in time, unless the student has begun something here.
        if (arrivalNeedsChat() && openedAt === threadEpoch + "|" + hist.length && !input.value.trim() && !voiceActive()) return newThread().then(function () { offerArrival(true); });
        offerArrival(true);
      }).catch(function () { /* nothing was brought along */ });
      return Promise.race([got, new Promise(function (done) { setTimeout(done, 5000); })]);
    }
    function offerSwitch(j,card,bubbleEl) {
      var wrap=el(doc,"div","uicard"), tb=tickBox("uitext",card.label), label=tb.label, box=tb.box;
      var go=el(doc,"button","uibtn primary",card.caption), note=el(doc,"p","uitext caption","");
      go.type="button"; go.disabled=true;
      wrap.appendChild(label); wrap.appendChild(go); wrap.appendChild(note); bubbleEl.appendChild(wrap);
      j.card=wrap;
      var pressing=false;
      box.addEventListener("change",function(){go.disabled=pressing || !box.checked;});
      go.addEventListener("click",async function(){
        if (pressing || busy || !box.checked || go.disabled || !journeyCurrent(j) || !wrap.parentNode) return;
        go.disabled=pressing=true;
        try {
          if (!await refreshProfile() || !await refreshThreads() || busy || !box.checked || !journeyCurrent(j)) {
            note.textContent="Reopen this chat to verify your account."; return;
          }
          if (journeyDraft()) {note.textContent="Finish your draft before switching.";return;}
          var nativeButton=card.vy ?
            oneVisible(doc,'button[type="button"][title="Explore Further Studies on Vidysea"]',/^Explore Further Studies(?:Further Studies)?$/) :
            oneVisible(doc,'header button[type="button"][title="Switch to Career Guidance (PathLynks)"]',/^Career Guidance$/);
          if (nativeButton && !nativeButton.form && journeyCurrent(j)) {
            // 22 Dec: the student pressed, so Vidysea may open this search by itself. Not waited for; without it Vidysea shows a button instead.
            // 23 Dec: a plain "take me to Vidysea" carries the topic of the talk the same way, and the one-time code brings it over.
            if (sideBySide && card.carry) leaveSwitch(card);
            nativeButton.click();
            note.textContent=card.vy ? "Choose Continue in the Further Studies window." : "Follow the Career Guidance prompt on Vidysea.";
            box.disabled=true;
            return;
          }
          note.textContent=card.vy?"Choose Explore Further Studies on PathLynks.":"Choose Career Guidance on Vidysea.";
        } catch (ignore) { note.textContent="Use the switch at the top of this page."; }
        finally { if (!box.disabled) {pressing=false;go.disabled=!box.checked;} }
      });
      log.scrollTop=log.scrollHeight;
    }
    function activityIntent(text) {
      var q=plainRequest(text).replace(/ on pathlynks$/,"");
      if (/^(?:what(?:'s| is) my next activity|which activity is next for me|(?:open|show(?: me)?|check) my next activity|meri (?:agli|next) activity (?:kya hai|batao|dikhao|kholo))$/.test(q)) return "next";
      if (/^(?:open (?:my |the )?(?:activity upload|activity log|upload activity) form|(?:upload|log|add) my (?:next )?activity|meri (?:next |agli )?activity (?:upload|log|add) (?:kar do|karo))$/.test(q)) return "form";
      if (/^(?:(?:open|show(?: me)?) my (?:activity log|log ?book|saved activities)|meri log ?book (?:kholo|dikhao))$/.test(q)) return "log";
    }
    function activityMap() { return oneVisible(doc,'main [data-tour-id="tour-pb-map"]'); }
    function activitySnapshot(k) {
      var map=activityMap();
      if (!map) return null;
      var marker=oneVisible(map,"span",/^You are here$/), card=marker && marker.parentNode;
      var heading=card && oneVisible(card,"h3"), title=heading && heading.textContent.trim();
      var button=k==="form" && title ? oneVisible(card,'button[type="button"]',/^Log what you did$/)
        : k==="logged" && title ? oneVisible(card,'button[type="button"]',/^Mark this stop done$/)
        : k==="log" ? oneVisible(map,'button[type="button"]',/^Log book\s*\d+$/) : null;
      return {map:map,marker:marker,card:card,heading:heading,title:title,button:button};
    }
    function sameStation(before,now) {
      return before && now && before.map===now.map && before.marker===now.marker &&
        before.card===now.card && before.heading===now.heading && before.title===now.title && before.button===now.button;
    }
    function needsActivityChoice(text,k) {
      // A question may read an already visible title, but navigation and
      // opening a sheet require an explicit "open" instruction or a press.
      if (k==="next" && portalHere(activityPage)) return false;
      var q=plainRequest(text).replace(/ on pathlynks$/,"");
      return !(/^open /.test(q) || / kholo$/.test(q) || k==="form");
    }
    function offerActivity(j,k,bubbleEl) {
      var here=portalHere(activityPage);
      var label=here?(k==="log"?"Open log book":"Open activity form"):"Open Profile Building";
      var go=el(doc,"button","uibtn primary",label);
      j.card=go;go.type="button";bubbleEl.appendChild(go);
      go.addEventListener("click",async function(){
        if (go.disabled || busy || !go.parentNode || !journeyCurrent(j) || journeyDraft()) return;
        go.disabled=true;
        try {
          // This fresh press, not the tab marker, chooses the current station.
          var selected=here?activitySnapshot(k):null;
          if (!await refreshProfile() || !await refreshThreads() || busy || !journeyCurrent(j) || journeyDraft()) return;
          if (here) j.station=selected;
          await openActivity(j,k,bubbleEl);
        } catch (ignore) {if (journeyCurrent(j)) add("note","Check Profile Building and try again.");}
        finally { if (go.parentNode) go.parentNode.removeChild(go); }
      });
      log.scrollTop=log.scrollHeight;
    }
    // QuestLogSheet keeps its dialog mounted while Saving. Observe the student's
    // own press, never the note, reflection, link or file. No write or retry.
    function activityPress(ev) {
      var j=liveActivity;
      if (!j || j.sheet!==ev.currentTarget || !ev.isTrusted || ev.defaultPrevented || j.kind) return;
      try {
        var dlg=j.sheet, button=oneVisible(dlg,'button[type="button"]',/^Log it$/);
        if (!button || button.form || (ev.target!==button && !button.contains(ev.target))) return;
        var kind=oneVisible(dlg,'button[aria-pressed="true"] > b'), stop=oneVisible(dlg,"p > b");
        if (!journeyCurrent(j) || !portalHere(activityPage) || !sameStation(j.station,activitySnapshot("form")) ||
            oneVisible(doc,'[role="dialog"][aria-modal="true"]')!==dlg || !oneVisible(dlg,"h3",/^Log what you did$/) ||
            !stop || stop.textContent.trim()!==j.station.title || !kind || !kind.textContent.trim()) return;
        dlg.removeEventListener("click",activityPress,true);
        j.kind=kind.textContent.trim();
        j.fallback="I couldn't verify the save. Check your log book before trying again.";
        j.line.textContent="Checking this stop in PathLynks.";
        journeyTimer=setTimeout(function(){if (liveActivity===j) resetJourney();},30000);
      } catch (ignore) { resetJourney(); }
    }
    async function confirmActivity(j) {
      // A long-open form may outlive the account or thread that opened it.
      var owned=false;
      try {owned=await refreshThreads();} catch (ignore) {}
      if (liveActivity!==j) return;
      if (!owned || activityChanged()) {resetJourney();return;}
      clearTimeout(journeyTimer);
      j.fallback="Check the current step in Profile Building.";
      j.line.textContent="PathLynks now shows an activity on this stop.";
    }
    function activitySaveChanged(j) {
      // Only the same card's transition to "Mark this stop done" reflects a
      // completed log in the host's reloaded list. Saved alone can mask a GET failure.
      var logged=sameStation(j.station,activitySnapshot("logged"));
      if (j.received) return !logged;
      if (!logged && !sameStation(j.station,activitySnapshot("form"))) return true;
      var dlg=oneVisible(doc,'[role="dialog"][aria-modal="true"]');
      if (dlg!==j.sheet) return true;
      if (!j.kind) return logged || !oneVisible(dlg,"h3",/^Log what you did$/);
      if (visibleControls(dlg,'[role="alert"]').length) return true;
      if (oneVisible(dlg,"h3",/^Saving$/)) return false;
      if (!oneVisible(dlg,"h3",/^Saved$/)) return true;
      var labels=visibleControls(dlg,"p > b");
      if (labels.length!==2 || labels[0].textContent.trim()!==j.kind || labels[1].textContent.trim()!==j.station.title) return true;
      if (logged) {
        j.received=true;
        j.sheet=j.kind=null;
        confirmActivity(j);
      } else j.line.textContent=j.fallback;
      return false;
    }
    function activityChanged() {
      try {
        if (liveActivity && (liveActivity.sheet || liveActivity.received))
          return !journeyCurrent(liveActivity) || !portalHere(activityPage) || activitySaveChanged(liveActivity);
        return liveActivity && (!journeyCurrent(liveActivity) || !sameStation(liveActivity.station,activitySnapshot("next")) ||
          !portalVisible(liveActivity.heading) || "Your next activity is "+liveActivity.heading.textContent.trim()+"."!==liveActivity.line.textContent);
      } catch (ignore) {return true;}
    }
    function inspectActivity(j,k) {
      var tries=0, clicked=false, note=add("note","Checking Profile Building."), sheet='[role="dialog"][aria-modal="true"]';
      function inspect() {
        if (!journeyCurrent(j) || !portalHere(activityPage) || !note.parentNode) return;
        try {
          var current=activitySnapshot(k);
          if (!clicked && (j.station || k!=="next") && !sameStation(j.station,current)) {
            note.textContent="Ask again on your current plan.";return;
          }
          if (current) {
            j.map=current.map;
            var name=current.heading;
            if (k==="next" && name) {
              var title=name.textContent;
              if (title.trim() && title.length<=160 && !/[<>@\\\p{C}]|https?:|www\.|:\/\//iu.test(title)) {
                // Only this visible line. Never update hist, session storage or the server transcript.
                j.station=current; j.line=note; j.heading=name; j.fallback="Check the current step in Profile Building.";
                liveActivity=j;
                note.textContent="Your next activity is "+title.trim()+".";
                return;
              }
            }
            var btn=current.button;
            if (!clicked && k!=="next") {
              if (!btn || btn.form || journeyDraft() || visibleControls(doc,sheet).length || !journeyCurrent(j)) {
                note.textContent="Check the current step in Profile Building.";return;
              }
              clicked=true;
              btn.click();
            }
            if (clicked) {
              var dlg=oneVisible(doc,sheet);
              if (dlg && k==="form" && oneVisible(dlg,"h3",/^Log what you did$/) && visibleControls(dlg,"textarea").length) {
                note.textContent="The activity form is open. Review the type and duration, then choose Log it yourself.";
                if (observer && sameStation(j.station,current)) {
                  j.sheet=dlg;j.line=note;j.fallback="Check the current step in Profile Building.";
                  liveActivity=j;
                  dlg.addEventListener("click",activityPress,true);
                }
                return;
              }
              if (dlg && k==="log" && oneVisible(dlg,"h3#rs-title",/^Log book$/)) {
                note.textContent="Your log book is open."; return;
              }
            }
          }
        } catch (ignore) { /* Unknown markup cannot authorise another action. */ }
        if (++tries<24) journeyTimer=setTimeout(inspect,250);
        else note.textContent="I couldn't verify this step. Check Profile Building.";
      }
      inspect();
    }
    // Only the action code and an expiring, thread-bound digest survive a
    // navigation. No message, account ID or title is stored. The destination
    // also requires the current owned thread's matching last question/reply.
    async function activityMarker(prefix) {
      try {
        var bytes=new TextEncoder().encode(prefix+"|"+selectedThread);
        var hash=new Uint8Array(await win.crypto.subtle.digest("SHA-256",bytes));
        return prefix+Array.prototype.map.call(hash,function(b){return b.toString(16).padStart(2,"0");}).join("");
      } catch (ignore) {return "";}
    }
    async function openActivity(j,k,bubbleEl) {
      if (portalHere(activityPage)) return inspectActivity(j,k);
      var prefix=String(Date.now())+({next:"n",form:"f",log:"l"})[k];
      var marker=await activityMarker(prefix);
      if (!journeyCurrent(j)) return;
      if (journeyDraft()) {add("note","I stayed here to protect your draft.");return;}
      if (marker && typeof win.location.assign==="function" && tabWrite(win,REOPEN_KEY,marker)) {
        try {win.location.assign(activityPage.origin+activityPage.path);hostLeaving=true;return;}
        catch (ignore) {tabRemove(win,REOPEN_KEY);}
      }
      portalFallback(bubbleEl,activityPage,"Open Profile Building and ask me again.");
    }
    function requestedPortal(text) {
      var words = String(text || "").trim().replace(/\s+/g, " ")
        .replace(/^(?:hi|hello|hey|ok|okay|so|and)[,!.\s]+/i, "").replace(/^(?:please|pls|plz|कृपया) /i, "")
        .replace(/[?.!।]+$/, "").replace(/ (?:please|pls|plz|bhai|yaar|sir|mam)$/i, "");
      var command = /^(?:(?:can|could) you (?:please )?|i want to )?(?:open|take me to|go to) (.+)$/i.exec(words) ||
        /^(.+) (?:khol(?:o|iye| do| dijiye)|open kar(?:o|iye| do)|खोलो|खोलिए|खोलिये|खोल (?:दो|दीजिए|दीजिये)|ओपन (?:करो|कीजिए|कर दो))$/i.exec(words);
      if (!command) return null;
      if (/^my (?:shortlist|saved (?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?))(?: page| list| on vidysea)?$/i.test(command[1])) {
        return portalPages.find(function (p) { return p.id === "shortlist-scope"; });
      }
      var noun = command[1].replace(/^(?:my|the|mera|meri|mere|apna|apni|apne|मेरे|मेरी|मेरा|अपने|अपनी|अपना) /i,"").replace(/ (?:(?:ka |wala )?page|पेज)$/i,"");
      return portalPages.find(function (p) { return p.noun.test(noun); });
    }
    function portalHere(p) {
      var loc = win.location || {};
      return loc.origin === p.origin && loc.pathname + (loc.search || "") === p.path && !loc.hash;
    }
    function portalFallback(bubbleEl, p, message) {
      var line = el(doc, "p", "uitext caption", message + " ");
      var link = el(doc, "a", "pagebtn", "Open " + p.label);
      link.href = p.origin + p.path;
      link.addEventListener("click", function (ev) {
        if (!ev.defaultPrevented && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey && !ev.button)
          tabWrite(win, REOPEN_KEY, String(Date.now()) + "p");
      });
      line.appendChild(link); bubbleEl.appendChild(line);
    }
    // T-055.6. The API decides whether an owner read is permitted. Only the
    // signed-in UI can supplement missing fields, with fixed vocabulary,
    // from a mounted Know Yourself panel. No report text, URL or student ID
    // is sent to VC, cached, or copied into the chat transcript. (22 Dec: the
    // side-by-side page state is separate: readPageSnapshot sends only what a
    // search, compare or shortlist page shows, and never reads this panel.)
    // An ongoing conversation may show several checked answers. Keep only
    // DOM references and the original server lines for revocation, never a
    // copy of the displayed values for another turn, thread or history.
    var recentEvidence, pendingEvidence, evidenceLines = [], scopeVersion = 0;
    function retireEvidenceControl() {
      var held = recentEvidence;
      if (!held || held.retired) return;
      held.retired = true;
      clearTimeout(held.timer);
      if (held.control && held.control.parentNode) held.control.parentNode.removeChild(held.control);
      if (held.control) held.line.textContent = held.match ? held.original :
        held.line.textContent.replace(held.prompt, "Check the Learning Style report in Know Yourself.");
      held.control = held.openReport = null;
    }
    function clearEvidence() {
      resetJourney();
      ++scopeVersion;
      pendingEvidence = null;
      clearShown();
    }
    function clearShown() { // takes back the account answers on screen; a turn on its way keeps its scope
      retireEvidenceControl();
      recentEvidence = null;
      evidenceLines.forEach(function(row) { row.line.textContent = row.original; });
      evidenceLines = [];
    }
    function ownsSelectedThread() {
      return ownedThreads.some(function(t) { return t.threadId === selectedThread && !t.readOnlySite; });
    }
    function evidenceInScope(held) {
      var p = portalPages[held && held.shortlist ? 1 : 0];
      try {
        if (held && held.shortlist) {
          var section=shortlistSection(doc,held.panel);
          if (!section || section.grid!==held.grid || section.count!==held.count) return false;
        }
        return held && !destroyed && !dead && authValid && !panel.hidden && !readOnlyChat &&
          !consentNeeded && !listConsent && held.epoch === threadEpoch && selectedThread === held.ownerThread &&
          ownsSelectedThread() && portalHere(p) && doc.getElementById(p.id) === held.panel && portalVisible(held.panel);
      } catch (e) { return false; }
    }
    // A2UI v0.9 basic catalogue. A column of equal-width rows of text
    // renders as a native, accessible table. No markup or action from a
    // portal label is interpreted. Live results stay in this bubble only.
    // Only a fresh, owner-checked answer supplies rows. The visible message
    // remains the complete fallback for older clients and unknown formats.
    function rankingMessage(message) {
      return typeof message==="string" && /^(?:I can verify \d+ of the \d+ requested career categories on PathLynks\.|Your career categories in PathLynks order)\s/.test(message);
    }
    function verifiedRows(table,kind,message) {
      if (!table || table.kind!==kind || !keysOnly(table,["kind","rows"]) ||
          !Array.isArray(table.rows) || !table.rows.length || table.rows.length>10) return;
      var lines=message.split("\n"), title=lines[0], ranks=kind==="categories", seen=[], rows=[];
      if (ranks) {
        var partial=/^I can verify ([1-9]) of the (10|[1-9]) requested career categories on PathLynks\.$/.exec(title);
        if (partial ? +partial[1]!==table.rows.length || +partial[2]<=+partial[1] : title!=="Your career categories in PathLynks order") return;
      } else if (kind!=="shortlist" || !/^(?:Your shortlisted programmes on Vidysea:|Vidysea par aapki shortlist:|Vidysea \u092a\u0930 \u0906\u092a\u0915\u0940 \u0936\u0949\u0930\u094d\u091f\u0932\u093f\u0938\u094d\u091f:)$/.test(title)) return;
      function label(x) {
        return typeof x==="string" && x.length>0 && x.length<=160 && x.trim()===x &&
          !/[\p{C}\u2028\u2029<>@\\]|\/\/|www\.|(?:https?|data|mailto|javascript|file):|\.\.\.$|\u2026$/iu.test(x);
      }
      for (var i=0;i<table.rows.length;i++) {
        var pair=table.rows[i];
        if (!Array.isArray(pair) || pair.length!==2 || !label(pair[0]) || !label(pair[1])) return;
        var name=pair[0], detail=pair[1];
        if (ranks) {
          if (lines[i+1]!==String(i+1)+". "+name+" ("+detail+")" || seen.indexOf(name.toLowerCase())!==-1) return;
          seen.push(name.toLowerCase());
          var score=/^fit score (\d{1,3}(?:\.\d{1,20})?)$/.exec(detail);
          var band=/^fit band: (low|moderate|high|very high)$/i.exec(detail);
          if (score ? Number(score[1])>100 : !band && detail!=="fit score unavailable") return;
          rows.push([String(i+1),name,score?score[1]:band?band[1]:"Not shown"]);
        } else {
          if (lines[i+1]!=="- "+name+" at "+detail) return;
          rows.push([detail,name]);
        }
      }
      var rest=lines.slice(rows.length+1).join("\n").trim();
      if (/^(?:\d+\. |- )/m.test(rest)) return;
      return {title:title.replace(/:$/,""),headers:ranks?["Rank","Career category","Fit"]:
        /[\u0900-\u097f]/.test(title)?["\u0935\u093f\u0936\u094d\u0935\u0935\u093f\u0926\u094d\u092f\u093e\u0932\u092f","\u0915\u094b\u0930\u094d\u0938"]:["University","Programme"],rows:rows,note:rest};
    }
    // 28 Dec: the engine's two-country block (packages/engine catalog.ts PAIR_LEAD, pairFeeLines): a lead line ending in ":" then exactly two "Name: text" lines,
    // once per group, with the same two names each time. Any other shape returns null and the text stays plain.
    var PAIR_LEADS = [
      "First-year living money each student visa asks you to show (a minimum; fees are extra):",
      "Pehle saal ka rehne ka kharcha jo student visa ke liye dikhana hota hai (minimum hai, fees alag):",
      "पहले साल के रहने का खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है (यह न्यूनतम है, फीस अलग):"
    ];
    function nfc(t) { t = String(t); return t.normalize ? t.normalize("NFC") : t; }
    function pairNamed(line) {
      var m = /^([^:\d\n]{1,40}): (\S.*)$/.exec(line || "");
      return m && m[1].trim() ? { name: m[1].trim(), text: m[2] } : null;
    }
    function parsePairBlock(text) {
      var lines = String(text).split(/\r?\n/), start = -1, i;
      for (i = 0; i < lines.length; i++) if (PAIR_LEADS.indexOf(nfc(lines[i]).replace(/\s+$/, "")) >= 0) { start = i; break; }
      if (start < 0) return null;
      var items = [], names = null, pos = start;
      while (pos < lines.length) {
        var a = /:\s*$/.test(lines[pos]) ? pairNamed(lines[pos + 1]) : null, b = a ? pairNamed(lines[pos + 2]) : null;
        if (a && b) {
          if (!names) names = [a.name, b.name];
          if (a.name !== names[0] || b.name !== names[1] || names[0] === names[1]) return null;
          items.push({ head: lines[pos].replace(/\s+$/, ""), a: a.text, b: b.text });
          pos += 3;
        } else if (!items.length) return null;
        else { items.push({ note: lines[pos] }); pos += 1; }
      }
      var end = items.length;
      while (end > 0 && items[end - 1].note !== undefined) end -= 1; // lines after the last group stay as text below
      for (i = 0; i < end; i++) if (items[i].note !== undefined && !items[i].note.trim()) return null; // a gap inside the block: not the engine's shape
      var after = items.slice(end).map(function (n) { return n.note; }).join("\n").replace(/^\s+|\s+$/g, "");
      return { before: lines.slice(0, start).join("\n").replace(/^\s+|\s+$/g, ""), names: names, items: items.slice(0, end), after: after, lang: PAIR_LEADS.indexOf(nfc(lines[start]).replace(/\s+$/, "")) };
    }
    // 29 Dec (score v14: five answers marked down as a wall of figures): the answer, its caveats and the question stay open; the working behind it (which page each figure was read on,
    // the rupee-rate note, the parts of a total, the small print of one step) sits in a closed fold the student opens with one press. Nothing is dropped, and a shape not known stays plain text.
    var FOLD_WORDS = {
      from: ["Where these figures are from", "Ye aankde kahan se hain", "ये आंकड़े कहाँ से हैं"],
      sum: ["How this adds up: living cost and fees", "Poora hisaab: rehne ka kharcha aur fees", "पूरा हिसाब: रहने का खर्च और फीस"],
      parts: ["Living and fees, one by one", "Rehna aur fees, alag-alag", "रहना और फीस, अलग-अलग"]
    };
    var RATE_NOTE = /^\((?:Rupee amounts are rounded|Rupaye |रुपये )[^()]*\)\s*$/;
    var READ_ON = /\s*\(([^()]*(?:, checked \d| ko dekha$| को देखा$)[^()]*)\)\s*$/;
    var BUDGET_LEFT = /^(?:Your ₹[\d.]+ lakh budget, after |₹[\d.]+ lakh mein se |₹[\d.]+ लाख में से )/;
    // A caution is never put behind a press: a text with one of these words stays open.
    var NEVER_FOLD = /helpline|emergency|unsafe|danger|suicid|self.?harm|scam|fraud|dhokha|thagi|khatra|(?:call|dial) \d|हेल्पलाइन|आपात|असुरक्षित|खतरा|ख़तरा|धोखा|ठगी|आत्महत्या/i;
    function foldBox(title, lang) {
      var box = el(doc, "details", "src fold"), sum = el(doc, "summary", "lbl", title);
      if (lang) sum.setAttribute("lang", lang);
      box.appendChild(sum);
      return box;
    }
    function drawPairTable(box, p) {
      box.textContent = "";
      if (p.before) box.appendChild(el(doc, "div", "pairbefore", p.before));
      var after = p.after ? p.after.split("\n") : [], rate = after.filter(function (l) { return RATE_NOTE.test(nfc(l)); });
      var left = p.items.filter(function (it) { return it.head && BUDGET_LEFT.test(nfc(it.head)); });
      var lang = ["en", "hi-Latn", "hi"][p.lang], fold = null, shown = p.items;
      if (left.length === 1) { // the student named a budget: what it leaves for fees is the answer; the two official groups it is worked out from are the working
        shown = left.concat(p.items.filter(function (it) { return it.note !== undefined; }));
        fold = foldBox(FOLD_WORDS.sum[p.lang], lang);
        fold.appendChild(pairTable(p.names, p.items.filter(function (it) { return it.head && it !== left[0]; })));
      } else {
        var read = p.names.map(function () { return []; });
        var bare = p.items.map(function (it) {
          if (it.note !== undefined) return it;
          var cells = [it.a, it.b].map(function (t, i) { var m = READ_ON.exec(t); if (!m || !m.index) return t; read[i].push(m[1]); return t.slice(0, m.index); });
          return { head: it.head, a: cells[0], b: cells[1] };
        });
        if (read[0].length && read[1].length) {
          shown = bare;
          fold = foldBox(FOLD_WORDS.from[p.lang], lang);
          p.names.forEach(function (n, i) { fold.appendChild(el(doc, "div", "foldline", n + ": " + read[i].join("; "))); });
        }
      }
      if (fold) {
        rate.forEach(function (l) { fold.appendChild(el(doc, "div", "foldline", l)); });
        after = after.filter(function (l) { return rate.indexOf(l) < 0; });
      }
      box.appendChild(pairTable(p.names, shown));
      var rest = after.join("\n").replace(/^\s+|\s+$/g, "");
      if (rest) box.appendChild(el(doc, "div", "pairafter", rest));
      if (fold) box.appendChild(fold);
    }
    // One place's yearly cost (packages/engine catalog.ts STUDY_BUDGETS): the total on the first line, its parts, the rate note, then the question.
    function foldCost(text) {
      var lines = String(text).split(/\r?\n/), at = -1, i;
      for (i = 0; i < lines.length; i++) {
        if (PAIR_LEADS.indexOf(nfc(lines[i]).replace(/\s+$/, "")) >= 0) return null;
        if (at < 0 && RATE_NOTE.test(nfc(lines[i]))) at = i;
      }
      if (at < 3 || lines[0].indexOf("₹") < 0 || lines[1].trim() || !lines[2].trim()) return null;
      // every line that folds must be a cost part (an amount of money in it) and no caution; anything else and the text stays as it is
      if (!lines.slice(2, at).every(function (x) { return !x.trim() || (/[€£$₹]\s?\d/.test(x) && !NEVER_FOLD.test(nfc(x))); })) return null;
      var l = /^\(Rupee /.test(lines[at]) ? 0 : /^\(Rupaye /.test(lines[at]) ? 1 : 2;
      return [{ text: lines[0] }, { title: FOLD_WORDS.parts[l], lang: ["en", "hi-Latn", "hi"][l], text: lines.slice(2, at + 1).join("\n") }, { text: lines.slice(at + 1).join("\n") }];
    }
    // 30 Dec (w20): the UK-or-Canada MBA answer (packages/engine catalog.ts mbaTableLines). Its lead (before the header) already says both totals and the question, so the
    // header, the two groups of three rows and the rupee-rate note fold under one closed line; the caution sentence and any closing line stay open. Any other shape stays plain.
    var MBA_HEADS = [
      "What a full-time MBA costs an international student (2026/27 fees):",
      "Ek international student ke liye full-time MBA ka kharcha (2026/27 ki fees):",
      "अंतरराष्ट्रीय छात्र के लिए फुल-टाइम MBA का खर्च (2026/27 की फीस):"
    ];
    var MBA_RATE_TAIL = /\s*(\((?:Rupee amounts are rounded|Rupaye |रुपये )[^()]*\))\s*$/;
    var MBA_TOTAL = /^- (?:Total|Kul|कुल): (?:about|lagbhag|लगभग) (₹[\d.]+(?:–[\d.]+)? (?:lakh|लाख))/;
    function foldMba(text) {
      var lines = String(text).split(/\r?\n/), h = -1, i, l;
      for (i = 0; i < lines.length; i++) { l = MBA_HEADS.indexOf(nfc(lines[i]).replace(/\s+$/, "")); if (l >= 0) { h = i; break; } }
      if (h < 1 || h + 9 >= lines.length) return null;
      var rows = lines.slice(h + 1, h + 9).map(nfc), bullet = function (x) { return /^- \S/.test(x); };
      if (bullet(rows[0]) || !bullet(rows[1]) || !bullet(rows[2]) || !bullet(rows[3]) || bullet(rows[4]) || !bullet(rows[5]) || !bullet(rows[6]) || !bullet(rows[7])) return null;
      var uk = MBA_TOTAL.exec(rows[3]), ca = MBA_TOTAL.exec(rows[7]), tail = MBA_RATE_TAIL.exec(nfc(lines[h + 9]));
      if (!uk || !ca || !tail) return null; // 31 Dec (T-23): the rate note may now be the whole last line (no sentence of its own before it)
      var lead = lines.slice(0, h).join("\n").replace(/^\s+|\s+$/g, ""), leadN = nfc(lead);
      // the lead must already say both totals (a range counts when both its ends stand there on their own); a table with no verdict stays open
      var ends = /^₹([\d.]+)–([\d.]+) (\S+)$/.exec(uk[1]), says = function (sum) { return leadN.indexOf(sum) >= 0; };
      if (!(says(uk[1]) || (ends && says("₹" + ends[1] + " " + ends[3]) && says("₹" + ends[2] + " " + ends[3]))) || !says(ca[1])) return null;
      var inside = lines.slice(h, h + 9).concat([tail[1]]).join("\n");
      if (NEVER_FOLD.test(nfc(inside))) return null;
      var after = [nfc(lines[h + 9]).slice(0, tail.index)].concat(lines.slice(h + 10)).join("\n").replace(/^\s+|\s+$/g, "");
      return after ? [{ text: lead }, { title: FOLD_WORDS.parts[l], lang: ["en", "hi-Latn", "hi"][l], text: inside }, { text: after }] : [{ text: lead }, { title: FOLD_WORDS.parts[l], lang: ["en", "hi-Latn", "hi"][l], text: inside }];
    }
    // 30 Dec (w21, S-31): the openers under an essay outline (packages/engine lang.ts DRAFT_LINES.openers) say the same five points again: they open on a press, the outline and the ask stay open.
    var OPENER_HEADS = ["Openers to finish in your own words:", "In shuruaaton ko apne shabdon mein poora kijiye:", "इन शुरुआतों को अपने शब्दों में पूरा कीजिए:"];
    function foldOpeners(text) {
      var lines = String(text).split(/\r?\n/), at = -1, end, l = -1;
      for (var i = 0; i < lines.length && at < 0; i++) { l = OPENER_HEADS.map(nfc).indexOf(nfc(lines[i]).replace(/\s+$/, "")); if (l >= 0) at = i; }
      if (at < 1) return null;
      for (end = at + 1; end < lines.length && /^- \S/.test(lines[end]); ) end += 1;
      if (end - at < 3 || NEVER_FOLD.test(nfc(lines.slice(at, end).join("\n")))) return null;
      return [{ text: lines.slice(0, at).join("\n") }, { title: lines[at].replace(/:\s*$/, ""), lang: ["en", "hi-Latn", "hi"][l], text: lines.slice(at + 1, end).join("\n") }, { text: lines.slice(end).join("\n") }];
    }
    // A numbered step that ends in ":" with two or more indented "- " lines under it: the step keeps its place and name, its lines open on a press.
    // Three or more long "1. Name: text" steps make a wall on a phone: each long one shows its name and opens on a press, the first stands open.
    function foldSteps(text) {
      var lines = String(text).split(/\r?\n/), out = [], open = [], i = 0, folds = 0, LONG = /^(\d{1,2}\. [^:]{2,60}):\s+(\S.*)$/;
      var many = lines.filter(function (l) { return l.length > 160 && LONG.test(l); }).length >= 3;
      while (i < lines.length) {
        var end = i + 1;
        if (/^\d{1,2}\. \S.*:\s*$/.test(lines[i])) while (end < lines.length && /^ {2,}- \S/.test(lines[end])) end += 1;
        var warns = NEVER_FOLD.test(nfc(lines.slice(i, end).join("\n")));
        if (end - i > 2 && !warns) {
          if (open.length) out.push({ text: open.join("\n") });
          out.push({ title: lines[i].replace(/:\s*$/, ""), text: lines.slice(i + 1, end).map(function (l) { return l.replace(/^ +/, ""); }).join("\n"), step: true });
          open = []; folds += 1; i = end;
        } else if (many && !warns && end === i + 1 && lines[i].length > 160 && LONG.test(lines[i])) {
          var one = LONG.exec(lines[i]);
          if (open.length) out.push({ text: open.join("\n") });
          out.push({ title: one[1], text: one[2], step: true, open: !folds });
          open = []; folds += 1; i = end;
        } else { open.push(lines[i]); i += 1; }
      }
      if (open.length) out.push({ text: open.join("\n") });
      return folds ? out : null;
    }
    // Draws a reply text that has a two-country table or a part to fold. False = nothing drawn, the plain text stays as it is.
    function drawShaped(box, text) {
      var pair = parsePairBlock(text);
      if (pair) { drawPairTable(box, pair); return true; }
      var parts = foldMba(text) || foldCost(text) || foldOpeners(text) || foldSteps(text);
      if (!parts) return false;
      box.textContent = "";
      parts.forEach(function (p) {
        var t = p.text.replace(/^\s*\n|\s+$/g, "");
        if (!t) return;
        if (!p.title) { box.appendChild(el(doc, "div", "pairbefore", t)); return; }
        var f = foldBox(p.title, p.lang);
        if (p.step) f.className += " step";
        if (p.open) f.open = true;
        f.appendChild(el(doc, "div", "foldtext", t));
        box.appendChild(f);
      });
      return true;
    }
    // The tools a reply offers stood there twice: a text line (name, purpose, address) and the card with the same name and purpose. The card stays. Only when EVERY tool line of the
    // block has its card (name, purpose and address the same); the text sent back as context is the engine's own (guestTurns keeps r.message).
    var TOOL_HEADS = /^(?:You can also use these on (?:Vidysea|PathLynks):|Aap (?:Vidysea|PathLynks) par ye tools bhi use kar sakte hain:|आप (?:Vidysea|PathLynks) पर ये टूल भी इस्तेमाल कर सकते हैं:)\s*$/;
    function withoutCardLines(text, ui) {
      var cards = [], after = / \((?:after sign-in|sign-in ke baad|साइन-इन के बाद)\)\s*$/;
      function addr(u) { try { return new URL(u).href; } catch (e) { return u; } }
      (function walk(n) { if (!n || typeof n !== "object") return; if (n.t === "ToolCard") cards.push(nfc(n.label + ": " + n.purpose).replace(after, "") + " " + addr(n.open)); (n.kids || []).forEach(walk); })(ui);
      if (!cards.length || !text) return text;
      var lines = String(text).split(/\r?\n/), h = 0;
      while (h < lines.length && !TOOL_HEADS.test(nfc(lines[h]))) h += 1;
      var e = h + 1;
      while (e < lines.length && / https:\/\/\S+/.test(lines[e])) {
        var url = / (https:\/\/\S+)/.exec(lines[e])[1];
        if (cards.indexOf(nfc(lines[e]).replace(" " + url, "").replace(after, "").replace(/\s+$/, "") + " " + addr(url)) < 0) return text;
        e += 1;
      }
      if (e <= h + 1) return text;
      var top = lines.slice(0, h).join("\n").replace(/\s+$/, ""), rest = lines.slice(e).join("\n").replace(/^\s+/, "");
      return top && rest ? top + "\n\n" + rest : top || rest || text;
    }
    function pairTable(names, items) {
      var table = el(doc, "table", "vc-records vc-pair"), top = el(doc, "tr");
      names.forEach(function (n) { var th = el(doc, "th", "", n); th.setAttribute("scope", "col"); top.appendChild(th); });
      table.appendChild(top);
      items.forEach(function (it) {
        var tr = el(doc, "tr"), cell;
        if (it.note !== undefined) { cell = el(doc, "td", "", it.note); cell.setAttribute("colspan", "2"); tr.appendChild(cell); table.appendChild(tr); return; }
        cell = el(doc, "th", "", it.head); cell.setAttribute("colspan", "2"); cell.setAttribute("scope", "colgroup"); tr.appendChild(cell); table.appendChild(tr);
        var row = el(doc, "tr");
        row.appendChild(el(doc, "td", "", it.a)); row.appendChild(el(doc, "td", "", it.b));
        table.appendChild(row);
      });
      return table;
    }
    function showRecordTable(line, result, fallback) {
      if (!result || !result.rows.length) { line.textContent=fallback; return; }
      var children=[], components=[{id:"root",component:"Column",children:children}];
      [result.headers].concat(result.rows).forEach(function(cells,i){
        var rowId="r"+i, ids=[];
        children.push(rowId);
        components.push({id:rowId,component:"Row",children:ids});
        cells.forEach(function(value,j){
          var id=rowId+"c"+j;
          ids.push(id);
          components.push({id:id,component:"Text",text:value});
        });
      });
      var ui=normalizeUi([
        {version:"v0.9",createSurface:{surfaceId:"records",catalogId:SCHEME+"a2ui.org/specification/v0_9/catalogs/basic/catalog.json"}},
        {version:"v0.9",updateComponents:{surfaceId:"records",components:components}}
      ]);
      if (!ui || !ui.kids.every(function(r){return r.kids.length===result.headers.length;})) {
        line.textContent=fallback;
        return;
      }
      var table=el(doc,"table","vc-records");
      if (result.headers.length===3) table.className+=" vc-ranks";
      table.appendChild(el(doc,"caption","",result.title));
      ui.kids.forEach(function(row,i){
        var tr=el(doc,"tr");
        row.kids.forEach(function(cell){
          var td=el(doc,i?"td":"th","",cell.text);
          if (!i) td.setAttribute("scope","col");
          tr.appendChild(td);
        });
        table.appendChild(tr);
      });
      line.textContent="";
      line.appendChild(table);
      if (result.note) line.appendChild(el(doc,"p","uitext caption",result.note));
    }
    // The API already selected and authorized the shortlist. This check
    // rejects a misrouted reply. It grants no DOM read, click or tool call.
    function signedShortlistScope(text) {
      // Match OWN_PROGRAMME_UNIVERSITIES in the engine on the raw request.
      // This allows only a signed result, never a read of the visible page.
      var programmeAttributes=/^(?:please\s+)?(?:(?:which|what)\s+(?:programmes|programs|courses)\s+are\s+(?:on|in)\s+my\s+shortlist[?.!,]\s*(?:please\s+)?(?:show(?:\s+me)?|list)\s+their\s+(?:names\s+and\s+)?universities|(?:show(?:\s+me)?|list)\s+(?:the\s+names\s+of\s+)?my\s+shortlisted\s+(?:programmes|programs|courses)\s+and\s+their\s+universities)[.!?]?$/i.test(text.trim());
      var q=plainRequest(programmeAttributes ? text.replace(/\btheir\b/i,"the") : text).replace(/\u2019/g,"'");
      if (/\b(?:not|never|don't|dont|mat|nahi|nahin|someone|another|friend|his|her|their|dost|classmate)\b|\bfor (?!me\b|my\b)|\b(?!what's\b|where's\b|vidysea's\b)[\p{L}]+['\u2019]s\b/iu.test(q)) return false;
      if (ownShortlistRequest(text,true)) return true;
      return /\b(?:my|meri|mera|mere)\s+(?:vidysea\s+)?(?:short\s?list(?:ed)?\b|(?:saved|bookmarked)\s+(?:programmes?|programs?|universit(?:y|ies)|courses?|colleges?)\b)/i.test(q);
    }
    function ownShortlistRequest(text,allowFollowup) {
      if (text.length>220) return false;
      var s=plainRequest(text).replace(/।$/,""), item="(?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?)";
      var hindiItem="(?:kaun|kon) ?s[iae] "+item;
      if (allowFollowup && /^(?:which (?:university|universities|college|colleges|programme|programmes)|(?:kaun|kon) ?si university)$/.test(s)) return true;
      return new RegExp("^(?:(?:show|compare|list|check|tell|view)(?: me)? my (?:vidysea )?(?:shortlist|shortlisted "+item+")|(?:which|what)(?: "+item+")? (?:have i (?:already )?shortlisted|did i shortlist)|(?:what|which) "+item+" (?:is|are) (?:in|on) my (?:vidysea )?shortlist|(?:what(?:'s| is) (?:in |on )?|(?:what|which) (?:is|are) )my (?:vidysea )?(?:shortlist|shortlisted "+item+"))(?: on vidysea)?$").test(s) ||
        new RegExp("^(?:(?:maine|mene) (?:vidysea (?:par|pe) )?"+hindiItem+" shortlist (?:ki|kiya|kiye)(?: hai| hain)?|meri (?:vidysea )?shortlist (?:dikhao|batao|(?:mein|me) "+hindiItem+" (?:hai|hain)))$").test(s) ||
        /^(?:(?:मैंने (?:vidysea पर )?कौन ?(?:सी|सा|से) (?:यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|कोर्स) शॉर्टलिस्ट (?:की|किया|किए)|मेरी (?:vidysea )?शॉर्टलिस्ट में कौन ?(?:सी|सा|से) (?:यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|कोर्स)) (?:है|हैं)|मेरी शॉर्टलिस्ट दिखाओ)$/u.test(s);
    }
    function currentShortlistPanel(text) {
      var p=portalPages[1];
      if (!auth || !selectedThread || !portalHere(p) || !ownShortlistRequest(text,true)) return null;
      try {
        var panelNode=doc.getElementById(p.id), section=panelNode && shortlistSection(doc,panelNode);
        if (!section) return null;
        var scope={shortlist:true,panel:panelNode,grid:section.grid,count:section.count,epoch:threadEpoch,ownerThread:selectedThread};
        return evidenceInScope(scope)?scope:null;
      } catch (e) { return null; }
    }
    function offerShortlist(scope,line) {
      if (!evidenceInScope(scope)) return;
      var result=visibleShortlist(doc,scope);
      if (!result) return;
      var original=line.textContent;
      evidenceLines.push({line:line,original:original});
      recentEvidence=scope;
      showRecordTable(line,result,original);
    }
    function currentAssessmentPanel(text) {
      var p = portalPages[0];
      if (!selectedThread || !portalHere(p) || typeof doc.getElementById !== "function") return null;
      try {
        var scope = {ownerThread:selectedThread,epoch:threadEpoch,panel:doc.getElementById(p.id)};
        if (!evidenceInScope(scope)) return null;
        if (/\bpeople like me\b/i.test(text)) scope.target = matchTarget("people",scope.panel);
        else if (/\bcareer (?:categor(?:y|ies)|areas)\b/i.test(text)) scope.target = matchTarget("categories",scope.panel);
        return scope;
      } catch (e) { return null; }
    }
    function joinLabels(a) {
      return a.length > 1 ? a.slice(0,-1).join(", ") + " and " + a[a.length-1] : a[0];
    }
    // Only the mounted Know Yourself section belongs to this read. The
    // profile recommendations and saved career picks use different rankings.
    function matchTarget(kind, box) {
      var main = box.closest("main"), target;
      if (kind === "categories") target = doc.getElementById("tour-ky-mirrors");
      else {
        var buttons = doc.querySelectorAll('main button[type="button"][aria-label^="See people who share your traits."]');
        if (buttons.length === 1) target = buttons[0];
      }
      return main && portalVisible(target) && target.closest("main") === main ? target : null;
    }
    function visibleCategories(box, question) {
      var buttons = box.querySelectorAll('button[type="button"][aria-label^="Explore "][aria-label$=" careers"]');
      if (buttons.length !== 3) return;
      var labels = [], numbers = ["one","two","three","four","five","six","seven","eight","nine","ten"];
      for (var i=0;i<buttons.length;i++) {
        var b = buttons[i], m = /^Explore ([\p{L}\p{M}\d &(),.'’\/-]{2,100}) careers$/u.exec(b.getAttribute("aria-label"));
        if (!m || !portalVisible(b) || b.innerText.trim().split(/\n/)[0].trim().toLowerCase() !== m[1].toLowerCase()) return;
        // In this three-mirror layout rank one is in the centre.
        var pos = b.style.left === "50%" ? 0 : b.style.left === "1%" ? 1 : b.style.right === "1%" ? 2 : -1;
        if (pos < 0 || labels[pos] || labels.indexOf(m[1]) !== -1) return;
        labels[pos] = m[1];
      }
      var n = /\b(10|[1-9]|one|two|three|four|five|six|seven|eight|nine|ten)\s+career\b/i.exec(question);
      var limit = n ? Number(n[1]) || numbers.indexOf(n[1].toLowerCase())+1 : 3;
      return {title:"Your top career categories in Know Yourself",headers:["Rank","Career category"],
        rows:labels.slice(0,limit).map(function(label,index){return [String(index+1),label];}),
        note:(limit>3 ? "Only three are shown here." : "")+(/\bscores?\b/i.test(question) ? " Fit scores aren't shown here." : "")};
    }
    function visiblePeople() {
      var panels = doc.querySelectorAll('[role="dialog"][aria-labelledby="ky-plm-title"]');
      if (panels.length !== 1 || !portalVisible(panels[0])) return;
      var people = panels[0].querySelectorAll('ul li button[type="button"][aria-label$=" key traits. Open details"]');
      var lines = [], names = [];
      for (var i=0; i<people.length && lines.length<3; i++) {
        var item = people[i];
        if (!portalVisible(item)) continue;
        var m = /^([\p{L}\p{M} .’'\-]{2,65})(?:, new)?, (High|Moderate|Low) match\. Shares ([1-9]) of ([1-9]) key traits\. Open details$/u.exec(item.getAttribute("aria-label"));
        if (!m || +m[3]>+m[4] || names.indexOf(m[1])>=0) return;
        var parts = item.innerText.split(/\n+/).map(function(v){return v.trim();});
        var at = parts.indexOf(m[2]+" match");
        if (parts[0] !== m[1] || at < 1) return;
        // The drawer lists the shared chips first, then secondary traits.
        var shared = parts.slice(at+1,at+1+Math.min(+m[3],3));
        if (shared.length !== Math.min(+m[3],3) || !shared.every(function(t){return /^[\p{L}\p{M} &'’\/-]{2,45}$/u.test(t);})) return;
        names.push(m[1]);
        lines.push([m[1]+" ("+m[3]+" of "+m[4]+")",joinLabels(shared)]);
      }
      if (lines.length) return {title:"People Like Me",headers:["Match","Shared traits"],rows:lines};
    }
    // The engine reads a list ask without its greeting and its thank-you or "please" (withoutCourtesy in portal-index.ts), so the table check does
    // too. Keep the two word lists the same. No lookbehind here: an old Safari cannot parse it.
    function withoutCourtesy(text) {
      var thanks="(?:many\\s+)?(?:thanks|thank\\s+you|thankyou|thx|shukriya|dhanyavaa?d|धन्यवाद|शुक्रिया)(?:\\s+(?:so\\s+much|very\\s+much|a\\s+lot|in\\s+advance))?";
      return text.replace(new RegExp("^\\s*(?:(?:hi|hello|hey|namaste|नमस्ते|ok|okay|"+thanks+")(?:\\s+(?:there|again))?[\\s,.!]+)+(?=\\S)","iu"),"")
        .replace(new RegExp("(\\S)(?:[\\s,.!?।]+(?:"+thanks+"|please|pls|plz))+[\\s.!।]*$","iu"),"$1");
    }
    function ownMatchRequest(kind,text) {
      if (!text || text.length>300) return false;
      return matchAsk(kind,text) || matchAsk(kind,withoutCourtesy(text));
    }
    function matchAsk(kind,text) {
      var q=text.trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g," ").replace(/[?.!]+$/,"")
        .replace(/^(?:please )?(?:(?:can|could|would) you (?:please )?)?(?:(?:(?:show|tell|give|list|name|check)(?: me)?|(?:what|which|who) (?:are|is)|what's) )?/,"");
      if (kind==="categories") return /^(?:my|mere|meri) (?:(?:top|best|ranked) )?(?:(?:10|[1-9]|one|two|three|four|five|six|seven|eight|nine|ten) )?career (?:categories|category|areas)(?: (?:on pathlynks|based on my (?:pathlynks )?(?:assessments?|assessment results|results)|kya (?:hai|hain)|dikhao|batao))?(?:[?,.]? (?:please )?(?:list them |rank them )?(?:in order )?(?:(?:with|and) (?:my |their )?fit scores?|by fit score))?$/.test(q);
      return kind==="people" && /\b(?:my|mere|meri|top|best|closest)\b/.test(q) &&
        /^(?:(?:my|mere|meri|the) )?(?:(?:top|best|closest) )?(?:3 |three )?(?:(?:matches|people) (?:in|from|on) )?people like me(?: (?:matches|results|profiles))?(?: on pathlynks)?(?:,? (?:and why(?: do they match me)?|kaun hain|dikhao|batao))?(?:[?.] use the traits from my results)?$/.test(q);
    }
    function offerMatches(e, bubbleEl, line) {
      var kind = e.match, scope = e.scope, target = scope.target;
      var people = kind === "people";
      var missing = people ? "I can’t verify your People Like Me matches yet." : "I can’t verify a ranked list of your career categories yet.";
      if (!ownMatchRequest(kind,e.text) || !target || !evidenceInScope(scope) ||
          line.textContent.split("\n")[0].replace(/'/g,"’") !== missing ||
          target !== matchTarget(kind,scope.panel) ||
          /\b(?:another|their friend|someone|student|friend|his|her|classmate)\b|[\p{L}]+['’]s\s+(?:people|career|results?)/iu.test(e.text)) return;
      var held = {match:kind,line:line,original:line.textContent,ownerThread:selectedThread,epoch:threadEpoch,panel:scope.panel};
      recentEvidence=held;
      evidenceLines.push({line:line,original:held.original});
      function active() {
        return recentEvidence===held && !held.retired && line.parentNode && evidenceInScope(held) && target===matchTarget(kind,held.panel);
      }
      if (!people) {
        showRecordTable(line,visibleCategories(target,e.text),held.original);
        return;
      }
      function readList(left) {
        if (recentEvidence!==held || held.retired) return;
        try {
          if (!active()) return clearEvidence();
          var result = visiblePeople();
          if (result || !left) {
            if (held.control.parentNode) held.control.parentNode.removeChild(held.control);
            held.control=null;
            showRecordTable(line,result,held.original);
          } else held.timer=setTimeout(function(){readList(left-1);},200);
        } catch (err) { clearEvidence(); }
      }
      var button=el(doc,"button","pagebtn","Show my People Like Me matches");
      button.type="button"; held.control=button;
      line.textContent="Open People Like Me to check your matches. New matches will be marked as seen.";
      function showPeople() {
        try {
          if (!active() || button!==held.control || button.disabled) return;
          button.disabled=true;held.openReport=null;
          if (!doc.querySelectorAll('[role="dialog"][aria-labelledby="ky-plm-title"]').length) target.click();
          readList(35);
        } catch(err) { clearEvidence(); }
      }
      button.addEventListener("click",async function(){
        if (!active() || button.disabled || button!==held.control) return;
        if (await refreshProfile() && active() && await refreshThreads() && active()) showPeople();
      });
      bubbleEl.appendChild(button);
      if (/^(?:please )?show my people like me matches(?: and why)?[.!?]*$/i.test(e.text)) held.openReport=showPeople;
    }
    function doneRows(box) {
      var names = [], controls = [];
      ["Learning Style","Personality","Multiple Intelligence","Aptitude","Career Interest","Emotional Intelligence","Career Motivators & Values"].forEach(function(name) {
        var buttons = box.querySelectorAll('button[type="button"][aria-label="View ' + name + ' report"]');
        Array.prototype.forEach.call(buttons, function(b) {
          var row = b.previousElementSibling;
          if (!portalVisible(b) || !row || row.tagName !== "BUTTON" || !row.disabled || row.hidden ||
              !row.children || row.children.length !== 3 || row.children[1].tagName !== "SPAN" || row.children[2].tagName !== "SPAN") return;
          if (!portalVisible(row.children[1]) || !portalVisible(row.children[2]) ||
              row.children[1].textContent.trim() !== name || row.children[2].textContent.trim() !== "Done") return;
          if (names.indexOf(name) < 0) names.push(name);
          if (name === "Learning Style") controls.push(b);
        });
      });
      return {names:names,button:controls.length === 1 ? controls[0] : null};
    }
    function visibleStyles() {
      // The same-origin report snapshot displays only its high-preference
      // traits as diamond headings. Ignore legends and detailed-report copy.
      var frames = doc.querySelectorAll('[role="dialog"][aria-label="Learning Style report"] iframe[title="Learning Style report"]');
      if (frames.length !== 1 || !portalVisible(frames[0])) return [];
      var report = frames[0].contentDocument;
      if (!report || report.location.origin !== pageOrigin || report.location.pathname !== "/view-this-assessment-report") return [];
      var styles = [], identified = false, unknown = false;
      var headings = report.querySelectorAll("main h2");
      if (headings.length > 80) return [];
      Array.prototype.forEach.call(headings, function(h) {
        if (!portalVisible(h)) return;
        var title = h.textContent.trim();
        if (title === "Your Learning Style Report") identified = true;
        if (!/^🔹/.test(title) || !h.closest(".report-container")) return;
        var m = /^🔹\s*(Visual|Auditory|Read\/Write|Reading\/Writing|Kinesthetic)\s*:\s*$/.exec(title);
        if (!m) { unknown = true; return; }
        var label = m[1] === "Read/Write" ? "Reading/Writing" : m[1];
        if (styles.indexOf(label) < 0) styles.push(label);
      });
      return identified && !unknown ? styles : [];
    }
    function styleAdvice(styles, biology) {
      var suggestions = biology ? {
        "Visual":"draw the four chambers of the heart and colour-code the blood flow. Hide your diagram, redraw it from memory and check the arrows",
        "Auditory":"explain the route blood takes through the heart aloud, then check the sequence against your textbook",
        "Reading/Writing":"write the steps of blood flow through the heart and reproduce them without notes",
        "Kinesthetic":"arrange cards for the heart chambers and blood vessels in blood-flow order, shuffle them and repeat"
      } : {
        "Visual":"turn the topic into a labelled diagram and redraw it from memory",
        "Auditory":"explain one concept aloud and check what you missed",
        "Reading/Writing":"write a short summary from memory, then check your notes",
        "Kinesthetic":"practise one example hands-on and repeat it independently"
      };
      return "Your Learning Style report highlights " + joinLabels(styles) + ". " +
        styles.map(function(s){ return (biology ? "For biology, " : "Try this. ") + suggestions[s] + "."; }).join(" ");
    }
    function offerEvidence(check, question, bubbleEl, line, epoch, alreadyTracked) {
      var p = portalPages[0];
      if (!check || typeof check !== "object" || Object.keys(check).sort().join(",") !== "biology,learning,names" ||
          typeof check.names !== "boolean" || typeof check.learning !== "boolean" || typeof check.biology !== "boolean" ||
          (!check.names && !check.learning) || (check.biology && !check.learning) ||
          pageOrigin !== p.origin || !portalHere(p) || !auth || !authValid || readOnlyChat || consentNeeded || listConsent ||
          dead || destroyed || panel.hidden || epoch !== threadEpoch || !line || !bubbleEl || !selectedThread) return;
      if (!/\b(my|i|mere|meri|mera)\b|मेरे|मेरी/i.test(question) ||
          /\b(?:another|friend|their|his|her|someone|classmate)\b|[\p{L}]+['’]s\s+(?:assessment|learning|results?|report)/iu.test(question)) return;
      var box = doc.getElementById(p.id);
      if (!box || !portalVisible(box) || !box.querySelectorAll) return;
      if (recentEvidence && !evidenceInScope(recentEvidence)) return clearEvidence();
      var held = {line:line, original:line.textContent, panel:box, ownerThread:selectedThread, epoch:epoch,
        prompt:"Select “Check my Learning Style report” to use the result shown in Know Yourself."};
      if (!alreadyTracked) evidenceLines.push({line:line, original:held.original});
      recentEvidence = held;
      function current() {
        return recentEvidence === held && !held.retired && line.parentNode && evidenceInScope(held);
      }
      function paint(wait) {
        if (recentEvidence !== held || held.retired) return;
        try {
          if (!current()) { clearEvidence(); return; }
          var seen = doneRows(box);
          var summary = /^- (\d+) assessments? completed(?:, \d+ started and not finished)?$/m.exec(held.original);
          if (check.names && summary && Number(summary[1]) !== seen.names.length) return clearEvidence();
          var styles = check.learning && seen.button ? visibleStyles() : [];
          var next = held.original.split("\n").map(function(part) {
            if (check.names && seen.names.length && UNVERIFIED_NAMES.indexOf(part) >= 0)
              return "Marked Done in Know Yourself: " + joinLabels(seen.names) + ".";
            if (styles.length && UNVERIFIED_STYLE.indexOf(part) >= 0) return styleAdvice(styles, check.biology);
            if (check.learning && seen.button && UNVERIFIED_STYLE.indexOf(part) >= 0)
              return held.prompt;
            if ((styles.length || (check.learning && seen.button)) &&
                (part.indexOf("While you check, ") === 0 || part === "Open your Learning Style report in Know Yourself so I can suggest a biology exercise based on your result.")) return "";
            return part;
          }).filter(Boolean).join("\n");
          line.textContent = next;
          if (held.control && held.control.parentNode) held.control.parentNode.removeChild(held.control);
          held.control = held.openReport = null;
          if (check.learning && seen.button && !styles.length) {
            var button = el(doc,"button","pagebtn",wait ? "Checking your report…" : "Check my Learning Style report");
            button.type = "button"; button.disabled = !!wait;
            function openReport() {
              if (!current() || button !== held.control || button.disabled) return;
              var live = doneRows(box).button;
              if (!live || live !== seen.button) return;
              try { live.click(); paint(60); } catch(e) { clearEvidence(); }
            }
            button.addEventListener("click",openReport);
            if (!wait && line.textContent.indexOf(held.prompt) >= 0) held.openReport = openReport;
            held.control = button;
            bubbleEl.appendChild(button);
            if (wait) held.timer = setTimeout(function(){ paint(wait-1); },250);
          }
          showEnd(true);
        } catch(e) { clearEvidence(); }
      }
      paint(0);
    }
    var reportHint, reportWatch, reportPanel;
    function clearReportHint() {
      if (reportWatch) reportWatch.disconnect();
      if (reportHint && reportHint.parentNode) reportHint.parentNode.removeChild(reportHint);
      reportHint = reportWatch = reportPanel = null;
    }
    function showReportControls(p, box, note) {
      if (p.id !== "tour-ky-psychometric" || !box.querySelectorAll || panel.hidden) return;
      // The host mounts its Pending and Done tabs separately. Only match fixed button
      // selectors in this panel. Keep the changing hint out of history and replies.
      var hint = el(doc,"p","uitext caption");
      hint.setAttribute("aria-live","polite");
      note.appendChild(hint);
      reportHint = hint; reportPanel = box;
      function refresh() {
        if (reportHint !== hint) return;
        try {
          if (destroyed || panel.hidden || dead || readOnlyChat || !portalHere(p) ||
              doc.getElementById(p.id) !== box || !portalVisible(box)) { clearReportHint(); return; }
          var names = ["Learning Style", "Personality", "Multiple Intelligence"].filter(function (name) {
            var matches = box.querySelectorAll('button[type="button"][aria-label="View ' + name + ' report"]');
            return Array.prototype.some.call(matches, portalVisible);
          });
          hint.textContent = names.length ? "Visible report buttons for " + names.join(", ") + "." :
            "When the panel loads, check the Done tab for report buttons.";
        } catch (e) { clearReportHint(); }
      }
      if (typeof win.MutationObserver === "function") {
        reportWatch = new win.MutationObserver(refresh);
        reportWatch.observe(box, { childList:true, subtree:true, attributes:true,
          attributeFilter:["hidden","inert","aria-hidden","aria-disabled","disabled","aria-label","type","class","style"] });
      }
      refresh();
    }
    function verifyPortal(p) {
      if (destroyed || !auth || !authValid || dead || readOnlyChat || !p) return;
      if (p===subjectsPage) return checkSubjectTab();
      clearReportHint();
      clearTimeout(portalTimer);
      var epoch = threadEpoch, attempts = 0;
      var note = add("note", "Checking " + p.label + "…");
      function check() {
        if (destroyed || epoch !== threadEpoch || !note.parentNode) return;
        if (portalHere(p)) {
          try {
            var box = doc.getElementById(p.id);
            if (portalVisible(box)) {
              setLine(note, p.label + " is visible on this page.");
              showReportControls(p, box, note);
              return;
            }
          } catch (e) { /* The host has not exposed a visible panel. */ }
          if (++attempts < 16) { portalTimer = setTimeout(check, 250); return; }
        }
        setLine(note, "I could not verify the " + p.label + " panel.");
        portalFallback(note, p, "Try opening it manually.");
      }
      check();
    }
    function openPortal(p, bubbleEl) {
      if (!auth || !authValid || readOnlyChat || dead || p.origin !== pageOrigin || win.location.origin !== p.origin) return false;
      if (portalHere(p)) { verifyPortal(p); return false; }
      if (input.value.trim() || pageHasTypedText()) {
        portalFallback(bubbleEl, p, "I stayed here to protect your draft.");
        return false;
      }
      var marker = String(Date.now()) + (p===subjectsPage?"u":"p"), epoch = threadEpoch;
      if (typeof win.location.assign === "function" && tabWrite(win, REOPEN_KEY, marker)) {
        try {
          win.location.assign(p.origin + p.path);
          hostLeaving = true;
          var pending = el(doc, "p", "uitext caption", "Opening " + p.label + "…");
          bubbleEl.appendChild(pending);
          // A browser may cancel a navigation without throwing. A real remount consumes the marker.
          clearTimeout(portalTimer);
          portalTimer = setTimeout(function () {
            if (destroyed || tabRead(win, REOPEN_KEY) !== marker) return;
            tabRemove(win, REOPEN_KEY);
            if (epoch !== threadEpoch || !pending.parentNode) return;
            pending.parentNode.removeChild(pending);
            if (portalHere(p)) verifyPortal(p);
            else portalFallback(bubbleEl, p, "I could not verify the page change.");
          }, 4000);
          return true;
        } catch (e) { tabRemove(win, REOPEN_KEY); }
      }
      portalFallback(bubbleEl, p, "I could not open the page automatically.");
      return false;
    }
    function runHostAction(h, bubbleEl, message, requestText, composerAction) {
      if (destroyed) return false;
      if (panel.hidden) { // review (5 Dec): a reply that lands after the chat was closed never moves the page
        if (sideBySide && searchAddress(h.url)) searchButton(h, bubbleEl); // 22 Dec: the button waits in the reply for when the chat is opened again
        return false;
      }
      var u;
      try { u = new URL(h.url); } catch (e) { return false; }
      if (u.protocol !== "https:" || !pageOrigin || u.origin !== pageOrigin || u.username !== "" || u.password !== "") return false;
      if (auth && pageOrigin===subjectsPage.origin && h.url===subjectsPage.origin+"/subject-selection" && wantsSubjects(requestText)) {
        if (!composerAction || listConsent || consentNeeded || !ownsSelectedThread()) return false;
        return openPortal(subjectsPage,bubbleEl);
      }
      var requested = requestedPortal(requestText);
      var protectedPage = portalPages.find(function (p) { return p.path === u.pathname + u.search; });
      if (requested || protectedPage) {
        if (!requested || requested !== protectedPage || h.url !== requested.origin + requested.path) return false;
        return openPortal(requested, bubbleEl);
      }
      // 7 Dec (Umesh: the tool must open): besides the search, only the pages of VC's own catalog, exact path and query, no hash.
      var isSearch = u.pathname === "/search";
      if (!isSearch && (u.hash !== "" || OPEN_PAGES.indexOf(u.pathname + u.search) < 0)) return false;
      if (sideBySide && isSearch) return openSearch(h, bubbleEl);
      if (sideBySide && mustAsk()) return false; // the reply's own Open button stays
      var loc = win.location || {};
      var here = "";
      try { here = String(loc.pathname || ""); } catch (e) { here = ""; }
      var done = false;
      if (!isSearch && here + String(loc.search || "") === u.pathname + u.search) return false; // the student is already on that page
      if (isSearch && here === "/search" && win.history && typeof win.history.pushState === "function") {
        try { win.history.pushState(null, "", u.pathname + u.search); done = true; } catch (e) { done = false; }
      } else if (typeof loc.assign === "function" && !pageHasTypedText() && (auth || peekGuestChatId(win))) {
        // A guest's turns come back on the new page only through the guest chat id; without it (or without the reopen marker) the page stays.
        // SS-2 (5 Dec): an "s" after the time says the chat itself opened the search, so the new page redraws the "Opened on the site" line (no text stored).
        if (tabWrite(win, REOPEN_KEY, String(Date.now()) + (isSearch ? "s" : ""))) {
          if (!panel.hidden) halfForMove();
          try { loc.assign(u.href); done = true; hostLeaving = true; } catch (e) { done = false; tabRemove(win, REOPEN_KEY); }
        }
      }
      if (done && bubbleEl) bubbleEl.appendChild(el(doc, "p", "uitext caption opened", pageLinesOf(message || "").opened + h.label));
      return done;
    }
    // ---- side by side (22 Dec 2026) ----
    // On the two test sites the chat is a counsellor beside the site's own pages: it opens the site's search, waits until the page shows its results,
    // and then ONE turn says what the page shows. It makes no search of its own there, and a page with no result gets a fixed line, never a summary.
    var SIDE_MS = { poll: 400, inTab: 30000, afterLoad: 90000, say: 8000, hold: 3000, notMoved: 1500 };
    if (env && env.sideMs) SIDE_MS = Object.assign({}, SIDE_MS, env.sideMs);
    function herePath() { try { return String((win.location || {}).pathname || ""); } catch (e) { return ""; } }
    function hereSearch() { try { return String((win.location || {}).search || ""); } catch (e) { return ""; } }
    function wordsOf(search) { try { return String(new URLSearchParams(search).get("q") || "").trim(); } catch (e) { return ""; } }
    function pageNow() { return sideBySide ? readPageSnapshot(doc, win) : null; }
    function later(fn, ms) { var t = setTimeout(fn, ms); if (t && typeof t.unref === "function") t.unref(); return t; }
    function voiceActive() { return !!voiceCtl && typeof voiceCtl.state === "function" && voiceCtl.state() !== "idle"; }
    // The language of the newest line in the chat: these lines are drawn here, without a reply to follow.
    // 31 Dec (w24): Devanagari is Hindi; two or more Hinglish words (or the student's own last line in Hinglish) is Hinglish; else English.
    function pageLinesOf(text) {
      if (/[ऀ-ॿ]/.test(text)) return PAGE_LINES.hi;
      return hinglishCount(text) >= 2 || lastSaidHinglish() ? PAGE_LINES["hi-Latn"] : PAGE_LINES.en;
    }
    function sideText() {
      for (var i = hist.length - 1; i >= 0; i--) if (hist[i].cls === "bot" || hist[i].cls === "me" || hist[i].cls === "note") return pageLinesOf(hist[i].text || "");
      return guestHindi ? PAGE_LINES.hi : PAGE_LINES.en;
    }
    // The page holds work of the student's: text in a field, or something typed or chosen on this page. A click alone is not work: a student who looked
    // around must still get the search. "Touched" is the looser question the outcome turn asks: did the student go on by themselves?
    var typedOn = null, touched = false, askedOn = null;
    function fromStudent(ev) {
      var t = ev && ev.target;
      return !!ev && ev.isTrusted === true && t !== host && !(t && typeof host.contains === "function" && host.contains(t));
    }
    function pageInUse() { return pageHasTypedText() || (typedOn !== null && typedOn === herePath()); }
    if (sideBySide && typeof doc.addEventListener === "function") {
      ["input", "change"].forEach(function (type) { listen(doc, type, function (ev) { if (fromStudent(ev)) { typedOn = herePath(); touched = true; } }, null, true); });
      ["click", "keydown"].forEach(function (type) { listen(doc, type, function (ev) { if (fromStudent(ev)) { touched = true; if (type === "click") pressedSwitch(ev); } }, null, true); });
    }
    // The one check of an address the chat may open as a search: this page's own origin, then exactly the shared path rule. Returns the path or "".
    function searchAddress(url) {
      var path = typeof url === "string" && pageOrigin && url.indexOf(pageOrigin + "/") === 0 ? url.slice(pageOrigin.length) : "";
      return SITE_SEARCH_PATH_RE.test(path) ? path : "";
    }
    // The page never moves by itself over work in progress, a voice call, a draft in the chat, or after the student went to another page.
    function mustAsk() {
      return (herePath() !== "/search" && pageInUse()) || voiceActive() || input.value.trim() !== "" || (askedOn !== null && askedOn !== herePath());
    }
    function searchButton(h, bubbleEl, line) {
      if (!bubbleEl) return;
      dropRow(bubbleEl.vcOpenRow);
      var T = sideText(), row = el(doc, "div", "pagebtns openrow"), b = el(doc, "button", "pagebtn", T.openBtn);
      if (line) row.appendChild(el(doc, "p", "uitext caption", line));
      b.type = "button";
      b.addEventListener("click", function () {
        if (destroyed || dead || !row.parentNode) return;
        dropRow(row);
        moveToSearch(h, bubbleEl, true);
      });
      row.appendChild(b); bubbleEl.appendChild(row); bubbleEl.vcOpenRow = row;
      showEnd(true);
    }
    function dropRow(n) { if (n && n.parentNode) n.parentNode.removeChild(n); }
    function openSearch(h, bubbleEl) {
      if (!searchAddress(h.url)) return false;
      if (mustAsk()) { searchButton(h, bubbleEl); return false; }
      return moveToSearch(h, bubbleEl, false);
    }
    function chatNow() { return (auth ? selectedThread : peekGuestChatId(win)) || ""; }
    // Leaves the marks the next page needs: open again (REOPEN_KEY), and read the outcome of this search once, in this tab and this chat only.
    function markMove(path, tries) {
      if (!(auth || peekGuestChatId(win)) || !tabWrite(win, REOPEN_KEY, String(Date.now()) + "s")) return false;
      if (!panel.hidden) halfForMove(); // 28 Dec: the next page opens the chat at half height, so the result is in view
      if (chatNow()) tabWrite(win, OUTCOME_KEY, JSON.stringify({ t: Date.now(), path: path, chat: chatNow(), n: tries || 0 }));
      return true;
    }
    function unmarkMove() { tabRemove(win, REOPEN_KEY); tabRemove(win, OUTCOME_KEY); }
    function moveToSearch(h, bubbleEl, pressed) {
      var path = searchAddress(h.url), loc = win.location || {}, before = herePath() + hereSearch(), T = sideText(), target = path, kept = [], done = false;
      if (!path) return false;
      stopOutcome(); clearOutcomeLine(); touched = false;
      if (herePath() === "/search" && win.history && typeof win.history.pushState === "function") {
        // Seen live: the changed address alone makes the site search again in this tab, and the chat stays as it is.
        var k = keptFilters(hereSearch(), path), was = pageLook(pageNow());
        target = path + k.query; kept = k.names;
        if (target === before) { done = true; was = ""; } // already the open search: nothing to move, only to read
        else { try { win.history.pushState({}, "", target); done = true; } catch (e) { done = false; } }
        if (done && herePath() + hereSearch() === target) watchPage({ words: wordsOf(hereSearch()), limit: SIDE_MS.inTab, was: was, tries: 0 });
      } else if (typeof loc.assign === "function") {
        // A guest's turns come back on the new page only through the chat id of this tab; without it only the student's own press moves the page.
        if (!markMove(path, 0) && !pressed) { searchButton(h, bubbleEl); return false; }
        try { loc.assign(pageOrigin + path); done = true; hostLeaving = true; } catch (e) { done = false; unmarkMove(); }
      }
      var said = [];
      if (done && bubbleEl) {
        if (!h.said) said.push(el(doc, "p", "uitext caption opened", T.opened + h.label)); // said: the line above already names this search
        if (kept.length) said.push(el(doc, "p", "uitext caption kept", T.kept + kept.join("; ")));
        said.forEach(function (n) { bubbleEl.appendChild(n); });
      }
      // a phone shows the chat or the page, not both; 28 Dec: at half height both are in view, so the chat stays open there
      if (done && !hostLeaving && narrow() && !(!panel.hidden && halfForMove())) { if (!panel.hidden) shut(); showOpenedNote(h.said || T.opened + h.label); }
      // A slow or blocked page change: say so and give the button. The marks stay, so a page that comes late still gets its outcome.
      if (target !== before) moveTimer = later(function () {
        if (destroyed || herePath() + hereSearch() !== before) return;
        said.forEach(dropRow);
        searchButton(h, bubbleEl, T.notMoved); noteOutcome(T.notMoved);
      }, SIDE_MS.notMoved);
      return done;
    }
    // The watch over one search the chat opened: one timer, one page, at most one turn.
    var outcome = null, outcomeTimer = null, moveTimer = null, outcomeLine = null;
    function stopOutcome() { clearTimeout(outcomeTimer); clearTimeout(moveTimer); outcomeTimer = moveTimer = null; outcome = null; }
    function clearOutcomeLine() { dropRow(outcomeLine); outcomeLine = null; }
    // A line of the window itself (not a reply, not in the history either mode shares): text, a button, or both.
    function sayOutcome(text, label, press) {
      clearOutcomeLine();
      var d = el(doc, "div", "m note outcome", text || "");
      if (label) {
        var row = el(doc, "div", "pagebtns"), b = el(doc, "button", "pagebtn", label);
        b.type = "button"; b.addEventListener("click", function () { if (!destroyed && !dead && !busy && !waitTimer && d.parentNode) press(); });
        row.appendChild(b); d.appendChild(row);
      }
      log.insertBefore(d, typing); showEnd(true);
      outcomeLine = d;
    }
    // The page is read again with every question, so what the last search showed is not told after it, also when a slow page change still comes.
    // A crisis in a voice call ends the watch the same way.
    function newQuestion() { stopOutcome(); clearOutcomeLine(); askedOn = herePath(); if (sideBySide) tabRemove(win, OUTCOME_KEY); }
    function pageLook(p) { return p ? JSON.stringify([p.state, p.shown || 0, p.rows || []]) : ""; }
    function sameSearch(o) { return herePath() === "/search" && wordsOf(hereSearch()) === o.words; }
    // o: {words, limit, was, tries}. was = how the page looked before the move: for about half a second the OLD results are still there.
    function watchPage(o) {
      stopOutcome();
      outcome = o; o.from = Date.now(); o.key = ""; o.seen = 0;
      outcomeTimer = later(lookAtPage, SIDE_MS.poll);
    }
    function lookAtPage() {
      var o = outcome;
      if (!o || destroyed) return;
      if (!sameSearch(o)) { stopOutcome(); clearOutcomeLine(); return; } // the student went on; nothing to say about this search any more
      var now = Date.now(), p = pageNow() || { state: "loading" };
      if (o.was && (p.state === "loading" || pageLook(p) !== o.was)) { o.was = ""; o.key = ""; }
      var key = p.state + ":" + (p.shown || 0);
      if (key !== o.key) { o.key = key; o.since = now; o.seen = 0; }
      o.seen += 1;
      // Cards arrive one by one, and a results column appears before its first card: the same picture twice, and an empty one for longer.
      var settled = !o.was && p.state !== "loading" && o.seen >= 2 && (p.state !== "empty" || now - o.since >= SIDE_MS.hold);
      if (settled && p.state === "empty" && doc.hidden) { o.from = now; outcomeTimer = later(lookAtPage, SIDE_MS.poll); return; } // nobody is looking: told, with its ways on, when the tab is back
      var over = now - o.from >= o.limit;
      if (settled && (!busy || over)) { pageSettled(o, p); return; } // busy: the turn that opened the search is still finishing
      if (over) {
        if (!o.was && p.rows && p.rows.length) { p.state = "ready"; p.more = true; pageSettled(o, p); return; }
        stopOutcome();
        sayOutcome(sideText().loading, sideText().againBtn, function () { if (sameSearch(o)) { clearOutcomeLine(); watchPage({ words: o.words, limit: SIDE_MS.inTab, was: "", tries: o.tries }); } else clearOutcomeLine(); });
        return;
      }
      if (now - o.from >= SIDE_MS.say && !o.said) { o.said = true; sayOutcome(sideText().loading); }
      outcomeTimer = later(lookAtPage, SIDE_MS.poll);
    }
    function pageSettled(o, p) {
      var T = sideText();
      stopOutcome(); clearOutcomeLine();
      if (p.state === "empty" || p.state === "error") { // nothing on the page: a fixed line and at most two more tries
        var fixedLine = function () { sayOutcome(T[p.state], o.tries < 2 ? T.retryBtn : "", function () { retrySearch(o); }); noteOutcome(T[p.state]); };
        // Nothing found: the server says the same line with ways on (no budget, another country), also after a click on the page: there is nothing there to be busy with.
        // A failed page starts no turn.
        if (p.state === "empty" && panel.hidden) { outcome = o; o.held = true; noteOutcome(T.empty); return; } // a phone, or a closed chat: told, with its ways on, when the student opens it
        if (p.state === "empty" && mayTell(true)) tellOutcome(o, p, fixedLine); else fixedLine();
        return;
      }
      if (panel.hidden) { outcome = o; o.held = true; noteOutcome(p.state === "ready" ? T.shows(p.shown) : T.ready); return; } // said when the student opens the chat
      if (mayTell(false)) tellOutcome(o, p); else offerTell(o);
    }
    // The newest reply is a crisis reply. Notes, errors and the student's own lines after it are no reply, so they do not hide it: nothing starts by itself.
    function crisisNewest() {
      for (var i = hist.length - 1; i >= 0; i--) {
        if (hist[i].cls === "crisis" || /14416|Tele-MANAS/i.test(hist[i].text || "")) return true;
        if (hist[i].cls === "bot") return false;
      }
      return false;
    }
    function mayTell(opened) {
      return !busy && !dead && !waitTimer && !readOnlyChat && !panel.hidden && !doc.hidden && !input.value.trim() && !voiceActive() && (opened || !touched) &&
        !(guestCrisis && !guestAsked) && !crisisNewest() && (!auth || (authValid && !!selectedThread && !pendingTurn));
    }
    // The one automatic turn: the fixed text, marked, with what the page shows. It never touches the box, and a failure leaves only the button (or `failed`).
    async function tellOutcome(o, p, failed) {
      var chat = chatNow(), ok = false;
      stopOutcome(); clearOutcomeLine();
      try { ok = await submit(false, { text: OUTCOME_TURN_TEXT, silent: true, outcome: true, page: p }) === true; } catch (e) { ok = false; }
      if (!ok && !destroyed && !dead && chat === chatNow() && sameSearch(o)) (failed || offerTell)(o);
    }
    function offerTell(o) {
      sayOutcome("", sideText().tellBtn, function () {
        var p = sameSearch(o) ? pageNow() : null;
        if (voiceActive()) return;
        clearOutcomeLine();
        if (!p) return;
        if (p.state === "ready" || p.state === "unreadable") tellOutcome(o, p);
        else watchPage({ words: o.words, limit: SIDE_MS.inTab, was: "", tries: o.tries });
      });
    }
    // The chat never presses Compare. After a reply that names two or more universities of the page it points, once for a search, to the button on their cards.
    var comparePointed = null;
    function pointToCompare(bubbleEl, r, p) {
      if (!sideBySide || !bubbleEl || r.state !== "ok" || r.hostAction || !p || p.at !== "search" || p.state !== "ready" || !p.rows || herePath() !== "/search") return;
      var left = String(r.message || ""), named = 0, words = wordsOf(hereSearch());
      if (comparePointed === words || /compare|तुलना/i.test(left)) return;
      p.rows.map(function (x) { return x.name; }).sort(function (a, b) { return b.length - a.length; }).forEach(function (n) { if (left.indexOf(n) >= 0) { named += 1; left = left.split(n).join(" "); } });
      if (named < 2 || !says(doc, "[data-search-university-card] button", /^\+?\s*Compare$/i)) return;
      comparePointed = words;
      bubbleEl.appendChild(el(doc, "p", "uitext caption", pageLinesOf(r.message).compare));
      showEnd(true);
    }
    // The chat was closed when the page settled (a phone, or the student closed it): opening it is asking.
    function tellHeld() {
      var o = outcome, p = o && sameSearch(o) ? pageNow() : null;
      stopOutcome();
      if (!p) return;
      if (p.state !== "ready" && p.state !== "unreadable") watchPage({ words: o.words, limit: SIDE_MS.inTab, was: "", tries: o.tries });
      else if (mayTell(true)) tellOutcome(o, p);
      else offerTell(o);
    }
    // The site's own Retry when it shows one; otherwise the same search is loaded once more.
    function retrySearch(o) {
      if (o.tries >= 2 || !sameSearch(o)) return;
      var own = searchRetry(doc), again = { words: o.words, limit: SIDE_MS.inTab, was: "", tries: o.tries + 1 }, path = herePath() + hereSearch();
      clearOutcomeLine(); touched = false;
      if (own) { again.was = pageLook(pageNow()); own.click(); watchPage(again); return; }
      markMove(path, again.tries);
      try { win.location.assign(pageOrigin + path); } catch (e) { unmarkMove(); sayOutcome(sideText().error); }
    }
    // The page the chat opened, after a full load. The mark is taken out first, whatever it holds, so it counts once and in this tab only.
    var outcomeMark = null;
    function takeOutcomeMark() {
      var raw = tabRead(win, OUTCOME_KEY), n = null;
      if (raw === null) return null;
      tabRemove(win, OUTCOME_KEY);
      try { n = raw.length <= 2000 ? JSON.parse(raw) : null; } catch (e) { n = null; }
      if (!n || typeof n !== "object" || typeof n.t !== "number" || typeof n.path !== "string" || typeof n.chat !== "string" || !n.chat) return null;
      var age = Date.now() - n.t;
      if (!(age >= 0 && age < OUTCOME_MAX_MS) || herePath() !== "/search" || n.path.indexOf("/search?") !== 0 || wordsOf(n.path.slice(7)) !== wordsOf(hereSearch())) return null;
      return { chat: n.chat, tries: n.n === 1 || n.n === 2 ? n.n : 0 };
    }
    function resumeOutcome() {
      var m = outcomeMark;
      outcomeMark = null;
      if (m && !destroyed && !dead && m.chat === chatNow()) watchPage({ words: wordsOf(hereSearch()), limit: SIDE_MS.afterLoad, was: "", tries: m.tries });
    }
    function narrow() { return !page && !!nudge && vp().w > 0 && vp().w <= 480; }
    // The note above the button follows the page while the chat stays closed; a note the student dismissed stays away.
    function noteOutcome(line) { if (panel.hidden && nudge && openedNote && !nudge.hidden) showOpenedNote(line); }
    function joinOutcome(answer) { var last = guestTurns[guestTurns.length - 1]; if (last) last.a = joinAnswer(last.a, answer); }
    // 6 Dec: programme cards from the site's OWN search API under a fresh site-search reply (read-only). Closed map: page origin -> API origin.
    var hostLeaving = false;
    // Built from host names (no URL literal in this file: a source rule forbids them); the map is still closed.
    var SCHEME = "https:" + "//", SEARCH_API = {};
    SEARCH_API[SCHEME + "dev-new.vidysea.com"] = SCHEME + "devapinew.vidysea.com";
    function cardStr(v, max) { return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : ""; }
    // No fee on a card: the search data gives no period and its fee fields disagree (one course: 500, 1500 and 586.4 EUR; seen 6 Dec). The View page has it.
    function cardLink(c, u) {
      var cid = c && typeof c.course_id === "string" ? c.course_id : "", cs = c && typeof c.course_slug === "string" ? c.course_slug : "";
      if (/^[a-f0-9]{24}$/.test(cid) && /^[A-Za-z0-9-]{1,200}$/.test(cs)) return pageOrigin + "/course/" + cid + "/" + cs;
      var uid = typeof u.id === "string" ? u.id : "", us = typeof u.slug === "string" ? u.slug : "";
      if (/^[a-f0-9]{24}$/.test(uid) && /^[A-Za-z0-9-]{1,200}$/.test(us)) return pageOrigin + "/university/" + uid + "/" + us;
      return "";
    }
    // D-178: Save on a programme card. The student presses Save, then confirms; only then does this browser send ONE call to the site's own favourites
    // route, with the student's own site login, as the site's script does. VC's server never sees the login. Signed-in windows on the dev site only, and
    // off unless the page was opened with ?vc_save=1, until the first real press has been checked.
    var saveOn = false;
    try { saveOn = authValid && Object.prototype.hasOwnProperty.call(SEARCH_API, pageOrigin) && new URLSearchParams(win.location.search || "").get("vc_save") === "1"; } catch (e) { saveOn = false; }
    // 15 Dec 2026 (G1): the first real Shortlist press was checked on the dev site (200, the programme then showed on the shortlist page), so the
    // Shortlist action needs only a signed-in window on the dev site. Save keeps the vc_save=1 gate until its own press is checked.
    var actOn = false;
    try { actOn = authValid && Object.prototype.hasOwnProperty.call(SEARCH_API, pageOrigin); } catch (e) { actOn = false; }
    // An action with a site of its own runs on that site only (side by side), for a signed-in student whose login the site hands to this chat; the others
    // where Shortlist does.
    function mayAct(id) {
      var t = own(ACTIONS, id) ? ACTIONS[id] : null;
      return !!t && (t.site ? authValid && sideBySide && pageOrigin === t.site && !!auth && typeof auth.getHeaders === "function" : actOn);
    }
    // The closed fields of the call, from the search data: ids are 24 hex characters, names are the card's own short text.
    function saveItem(c, u, cname, uname) {
      var hex = /^[a-f0-9]{24}$/, cid = typeof c.course_id === "string" && hex.test(c.course_id) ? c.course_id : "", uid = typeof u.id === "string" && hex.test(u.id) ? u.id : "";
      if (cid) {
        var item = { item_type: "course", item_id: cid, item_name: cname };
        if (uid) item.university_id = uid;
        if (uname) item.university_name = uname;
        return item;
      }
      // A card titled with a course never saves the university instead.
      return uid && uname && cname === uname ? { item_type: "university", item_id: uid, item_name: uname } : null;
    }
    // Read at the confirm press only, used for that one call and never kept. Two different logins at once, or anything but a token, is no login.
    function siteLogin() {
      var found = [];
      try {
        String(doc.cookie || "").split(";").forEach(function (part) {
          var v = part.trim();
          if (v.indexOf("access_token=") === 0) { v = v.slice(13); if (v && found.indexOf(v) < 0) found.push(v); }
        });
      } catch (e) { return ""; }
      return found.length === 1 && loginOk(found[0]) ? found[0] : "";
    }
    function loginOk(v) { return typeof v === "string" && v.length <= 8192 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v); }
    // PathLynks hands its login to this chat through authenticated.getHeaders, and only while it is still this student's (the site checks that itself). The
    // same rule: asked for at the press, used for that one call to the site, never kept. This file reads no browser storage for it.
    async function hostLogin() {
      var timer = null;
      try {
        var given = await Promise.race([auth.getHeaders(), new Promise(function (resolve) { timer = setTimeout(function () { resolve(null); }, 10000); })]);
        var m = /^Bearer (\S+)$/i.exec(new Headers(given || {}).get("authorization") || "");
        return m && loginOk(m[1]) ? m[1] : "";
      } catch (e) { return ""; }
      finally { clearTimeout(timer); }
    }
    // The site's status code, 0 for no answer, 401 when there is no usable login.
    async function sendSave(item) { return sendCall("/api/v1/student/favourites/", item); }
    // One call from this browser to the site's own API (closed origin map) with the student's own login, read now and used only for this call: it goes to
    // that API in the Authorization header and nowhere else (never to VC, never logged, never kept).
    // to: an action's own origin and login reader; without it the Vidysea API and login. No item: a read; the answer is then the body, or null.
    async function sendCall(path, item, to) {
      var timer = null;
      try {
        var f = fetchImpl || (root.fetch && root.fetch.bind(root)), login = to ? await to.login() : siteLogin();
        if (!login) return 401;
        var ctl = typeof AbortController === "function" ? new AbortController() : null;
        var late = new Promise(function (resolve) { timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, 10000); });
        var init = { method: item ? "POST" : "GET", credentials: "omit", redirect: "error", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + login } };
        if (item) init.body = JSON.stringify(item);
        if (ctl) init.signal = ctl.signal;
        var res = await Promise.race([f((to ? to.origin : SEARCH_API[pageOrigin]) + path, init), late]);
        if (!item) return res && res.status === 200 ? await Promise.race([res.json(), late]) : null;
        return res && typeof res.status === "number" ? res.status : 0;
      } catch (e) { return 0; } // the error is dropped: it may name the request
      finally { if (timer) clearTimeout(timer); }
    }
    function addSave(card, item, hi) {
      function button(label, fn) { var b = el(doc, "button", "uibtn", label); b.setAttribute("type", "button"); b.addEventListener("click", fn); return b; }
      // The status line stays in place (a screen reader announces a change of text, not a new node); only the buttons are rebuilt.
      var row = el(doc, "div", "saverow"), say = el(doc, "p", "uitext caption", ""), btns = el(doc, "div", "savebtns");
      say.setAttribute("role", "status");
      row.appendChild(say); row.appendChild(btns); card.appendChild(row);
      function show(text, list, focus) {
        say.textContent = text;
        while (btns.children.length) btns.removeChild(btns.children[0]);
        list.forEach(function (b) { btns.appendChild(b); });
        if (focus && list.length) { try { list[0].focus(); } catch (e) { /* nothing */ } }
      }
      function saveBtn() { return button(hi ? "सेव करें" : "Save", confirm); }
      function cancel() { show("", [saveBtn()], true); }
      function confirm() {
        show(hi ? "“" + item.item_name + "” को Vidysea के पसंदीदा में सेव करें?" : 'Save "' + item.item_name + '" to your favourites on Vidysea?',
          [button(hi ? "हाँ, सेव करें" : "Yes, save", run), button(hi ? "रहने दें" : "Cancel", cancel)], true);
      }
      var busy = false;
      async function run() {
        if (busy || destroyed) return;
        busy = true;
        show(hi ? "सेव हो रहा है..." : "Saving...", []);
        var status = await sendSave(item);
        busy = false;
        if (destroyed) return;
        if (status >= 200 && status < 300) show(hi ? "पसंदीदा में सेव हो गया।" : "Saved to your favourites.", []);
        else if (status === 409) show(hi ? "यह पहले से पसंदीदा में है।" : "Already in your favourites.", []);
        else if (status === 401) show(hi ? "साइट पर साइन इन करके फिर कोशिश करें।" : "Sign in on the site, then try again.", [saveBtn()]);
        // No answer, or the site failed: the save may have gone through.
        else if (status === 0 || status >= 500) show(hi ? "साइट से जवाब नहीं आया। अपने पसंदीदा में देख लें कि सेव हुआ या नहीं।" : "The site did not answer. Check your favourites to see if it was saved.", [saveBtn()]);
        else show(hi ? "यहाँ सेव नहीं हो सका। View से पेज खोलकर वहाँ सेव करें।" : "Could not save here. Open View and save it on the page.", [saveBtn()]);
      }
      show("", [saveBtn()]);
    }
    // Unit C1: a button that runs one action of the table (ACTIONS) when pressed, and never before. The status line stays in place; the answer is
    // 2xx "done" (for the shortlist once the list shows it), 409 "already there", 401 or no login the sign-in line, anything else "could not do this here" with the page link.
    var ACT_TEXT = {
      "shortlist.add": {
        en: { label: "Shortlist", busy: "Adding to your shortlist...", done: "Shortlisted", dup: "Already in your shortlist.", signin: "Sign in on the site to do this.", fail: "Could not do this here. It was not added.", unsure: "Could not do this here: the site did not answer. Open your list to see if it was added.", unseen: "The site answered, but this is not showing on your list yet. Open your list to check.", page: "Open the page", tick: "I want to add this to my shortlist" },
        hi: { label: "शॉर्टलिस्ट करें", busy: "शॉर्टलिस्ट में जोड़ा जा रहा है...", done: "शॉर्टलिस्ट हो गया", dup: "यह पहले से आपकी शॉर्टलिस्ट में है।", signin: "यह करने के लिए साइट पर साइन इन करें।", fail: "यहाँ यह नहीं हो सका। इसे जोड़ा नहीं गया।", unsure: "यहाँ यह नहीं हो सका: साइट से जवाब नहीं आया। जुड़ा या नहीं, यह अपनी सूची खोलकर देख लें।", unseen: "साइट से जवाब आया, पर यह अभी आपकी सूची में नहीं दिख रहा। अपनी सूची खोलकर देख लें।", page: "पेज खोलें", tick: "ठीक है, इसे मेरी शॉर्टलिस्ट में जोड़ दीजिए" }
      }
    };
    ACT_TEXT["pl.university.add"] = {
      en: { label: "Add", busy: "Adding to your universities...", done: "Added", after: "Added. Your roadmap has to be built again.", reload: "Reload the page", full: "The site did not add it. You can have up to 8.", signin: "Sign in on the site to do this.", unsure: "The site did not answer. Open your list to see if it was added.", fail: "Could not do this here.", page: "Open your list", tick: "I want to add this university" },
      hi: { label: "जोड़ें", busy: "आपकी यूनिवर्सिटी सूची में जोड़ा जा रहा है...", done: "जुड़ गया", after: "जुड़ गया। आपका रोडमैप फिर से बनाना होगा।", reload: "पेज दोबारा लोड करें", full: "साइट ने इसे नहीं जोड़ा। आप ज़्यादा से ज़्यादा 8 रख सकते हैं।", signin: "यह करने के लिए साइट पर साइन इन करें।", unsure: "साइट से जवाब नहीं आया। अपनी सूची खोलकर देख लें कि यह जुड़ा या नहीं।", fail: "यहाँ यह नहीं हो सका।", page: "अपनी सूची खोलें", tick: "ठीक है, इस विश्वविद्यालय को मेरी सूची में जोड़ दीजिए" }
    };
    function raiseHostAction(id, status) {
      try {
        var C = win.CustomEvent || root.CustomEvent, d = doc.dispatchEvent ? doc : win.dispatchEvent ? win : null;
        if (d && typeof C === "function") d.dispatchEvent(new C("vc:host-action", { bubbles: true, detail: { id: id, ok: status >= 200 && status < 300, status: status } }));
      } catch (e) { /* the signal is optional */ }
    }
    function addAct(card, label, id, inputs, allowed, lang) {
      if (!mayAct(id)) return; // a signed-in window on the action's own test site (G1, 15 Dec; 22 Dec)
      var t = own(ACTIONS, id) ? ACTIONS[id] : null, say = el(doc, "p", "uitext caption", "");
      if (!t || !actionOk({ type: "act", id: id, inputs: inputs })) return;
      var text = ACT_TEXT[id][lang] || ACT_TEXT[id].en;
      say.setAttribute("role", "status");
      if (!allowed) { var tbx = tickBox("uitick", text.tick), tbox = tbx.box; card.appendChild(tbx.label); allowed = function () { return !!tbox.checked; }; }
      var btn = el(doc, "button", "uibtn primary", label), row = el(doc, "div", "actrow"), pageLink = null, working = false, finished = false;
      function link(label, path) { var a = el(doc, "a", "uibtn", label); a.href = pageOrigin + path; a.addEventListener("click", markReopen); row.appendChild(a); return a; }
      btn.type = "button";
      row.appendChild(btn); row.appendChild(say); card.appendChild(row);
      btn.addEventListener("click", async function () {
        if (working || finished || destroyed || (allowed && !allowed())) return;
        working = true; say.textContent = text.busy;
        var body = {}, status;
        if (t.site) {
          // Another tab may have signed in as someone else: first make sure this chat still belongs to whoever is signed in on the site now.
          if (await samePortalOwner(readOnlyChat, true)) status = destroyed ? 0 : await sendCall(t.path, t.body(inputs), { origin: t.site, login: hostLogin });
          else status = ownerBusy ? (lastListStatus === 429 ? 429 : 0) : 401;
        } else {
          t.fields.forEach(function (f) { body[f] = inputs[f]; });
          status = Object.prototype.hasOwnProperty.call(SEARCH_API, pageOrigin) ? await sendCall(t.path, body) : 0;
        }
        var added = status >= 200 && status < 300, seen = !added || !t.listed || t.listed(await sendCall(t.path), inputs);
        working = false;
        if (destroyed) return;
        var says = t.says && !added ? t.says(status) : "";
        if (!seen) { // the site took it: no second press, and no word that it is there
          finished = true; btn.disabled = true; say.textContent = text.unseen;
          if (!pageLink) pageLink = link(text.page, t.page);
        }
        else if (added) {
          finished = true; btn.textContent = text.done; btn.disabled = true; say.textContent = text.after || "";
          if (pageLink && text.reload) { row.removeChild(pageLink); pageLink = null; }
          if (text.reload) link(text.reload, herePath() + hereSearch());
        }
        else if (says && says !== "signin") {
          say.textContent = text[says];
          if (!pageLink) pageLink = link(text.page, t.page);
        }
        else if (status === 409) { finished = true; say.textContent = text.dup; btn.disabled = true; }
        else if (status === 401 || says) { finished = true; row.removeChild(btn); say.textContent = text.signin; addSignIn(row); }
        else {
          say.textContent = status === 0 || status >= 500 ? text.unsure : text.fail;
          if (!pageLink && pageOrigin) pageLink = link(text.page, t.page);
        }
        raiseHostAction(id, status);
      });
    }
    function programmeCardsFor(data) {
      var cards = [];
      if (!data || typeof data !== "object") return cards;
      var list = Array.isArray(data.universities) ? data.universities : [];
      for (var i = 0; i < list.length && cards.length < 3; i++) {
        var u = list[i];
        if (!u || typeof u !== "object" || Array.isArray(u)) continue;
        var c = Array.isArray(u.courses) ? u.courses[0] : null;
        if (!c || typeof c !== "object" || Array.isArray(c)) c = {};
        var uname = cardStr(u.name, 120), cname = cardStr(c.course_name, 120) || uname;
        if (!cname) continue;
        var where = [cardStr(u.city, 60), cardStr(u.country, 60)].filter(Boolean).join(", ");
        var cid = typeof c.course_id === "string" ? c.course_id : "", uid = typeof u.id === "string" ? u.id : "";
        cards.push({ title: cname, sub: [uname, where].filter(Boolean).join(" · "), href: cardLink(c, u), save: saveItem(c, u, cname, uname),
          short: HEX24.test(cid) && HEX24.test(uid) && uname ? { programme_id: cid, university_id: uid, programme_name: cname, university_name: uname } : null });
      }
      return cards;
    }
    async function showProgrammeCards(h, bubbleEl, message) {
      try {
        if (destroyed || panel.hidden || !bubbleEl || !pageOrigin || !Object.prototype.hasOwnProperty.call(SEARCH_API, pageOrigin)) return;
        var u = new URL(h.url);
        if (u.protocol !== "https:" || u.origin !== pageOrigin || u.username !== "" || u.password !== "" || u.pathname !== "/search") return;
        var p = u.searchParams, qs = p.getAll("q"), cs = p.getAll("countries"), ds = p.getAll("degree_level");
        if (qs.length !== 1 || cs.length !== 1 || ds.length > 1) return;
        if (!/^[A-Za-z0-9 .&,'-]{1,120}$/.test(qs[0]) || !/^[A-Za-z .'-]{2,60}$/.test(cs[0])) return;
        if (ds.length && ["Bachelor", "Master", "Doctorate"].indexOf(ds[0]) < 0) return;
        var filters = { countries: [cs[0]] };
        if (ds.length) filters.degree_level = [ds[0]];
        var f = fetchImpl || (root.fetch && root.fetch.bind(root));
        if (typeof f !== "function") return;
        var ctl = typeof AbortController === "function" ? new AbortController() : null;
        var giveUp = null, late = new Promise(function (resolve) { giveUp = resolve; });
        var timer = setTimeout(function () { if (ctl) ctl.abort(); giveUp(null); }, 8000);
        var res, body;
        try {
          var init = { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_question: qs[0], cache_enabled: true, filters: filters, page: 1, scope: "worldwide" }) };
          if (ctl) init.signal = ctl.signal;
          // Review 6 Dec: a redirect to another host would carry the query there; refuse it, as the other widget calls do.
          init.redirect = "error"; init.cache = "no-store";
          // Without AbortController the 8 s limit still holds: the request loses a race against a timer.
          res = await Promise.race([f(SEARCH_API[pageOrigin] + "/api/v1/exploration/college_results_v2", init), late]);
          if (!res || !res.ok) return;
          body = await res.json();
        } finally { clearTimeout(timer); }
        if (destroyed || panel.hidden || !body || typeof body !== "object") return;
        var data = body.data;
        var cards = programmeCardsFor(data);
        if (!cards.length) return;
        var hi = /[ऀ-ॿ]/.test(message || ""), lang = hi ? "hi" : "en";
        var wrap = el(doc, "div", "uisurf progs");
        wrap.appendChild(el(doc, "p", "uitext h5", hi ? "Vidysea खोज से" : "From Vidysea search"));
        cards.forEach(function (c) {
          var card = el(doc, "div", "uicard prog");
          card.appendChild(el(doc, "p", "uitext h5", c.title));
          if (c.sub) card.appendChild(el(doc, "p", "uitext caption", c.sub));
          if (c.href) {
            var a = el(doc, "a", "uibtn", "View");
            a.href = c.href;
            a.addEventListener("click", markReopen);
            card.appendChild(a);
          }
          if (c.short) addAct(card, ACT_TEXT["shortlist.add"][lang].label, "shortlist.add", c.short, null, lang);
          if (saveOn && c.save) addSave(card, c.save, hi);
          wrap.appendChild(card);
        });
        var total = data.total;
        if (typeof total === "number" && isFinite(total) && total > 0 && Math.floor(total) === total) {
          var here = "";
          try { here = String((win.location || {}).pathname || ""); } catch (e) { here = ""; }
          if (here === "/search") wrap.appendChild(el(doc, "p", "uitext caption", "Shown on this page"));
          else {
            var all = el(doc, "a", "uibtn", "See all " + total + " on the site");
            all.href = u.href;
            all.addEventListener("click", markReopen);
            wrap.appendChild(all);
          }
        }
        bubbleEl.appendChild(wrap);
        showEnd(true);
      } catch (e) {
        try { if (root.console && root.console.warn) root.console.warn("VC: programme cards unavailable"); } catch (e2) { /* nothing */ }
      }
    }
    // A fresh reply's page action, then its cards (skipped when the page is leaving).
    function afterHostAction(h, bubbleEl, message, requestText, composerAction) {
      hostLeaving = false;
      runHostAction(h, bubbleEl, message, requestText, composerAction);
      if (!hostLeaving && !sideBySide) showProgrammeCards(h, bubbleEl, message); // 22 Dec: side by side the site's own page shows the results
    }
    // SS-2 (vidysea-69, 5 Dec): after the chat moved the page to /search, the line was drawn on the page that was left and lost. On the new page the
    // line is drawn again under the newest reply, from this page's own address (q holds only the closed-list label VC built). Plain words only.
    // Side by side q holds the student's own words over the chat, in any script: any text without control characters, drawn as text only.
    function openedWords() { var q = herePath() === "/search" ? wordsOf(hereSearch()) : ""; return q.length <= 200 && NO_CTL.test(q) ? q : ""; }
    function showOpenedHere() {
      if (destroyed) return false;
      var path = "", search = "";
      try { path = String((win.location || {}).pathname || ""); search = String((win.location || {}).search || ""); } catch (e) { return false; }
      if (path !== "/search") return false;
      var q = "";
      try { q = String(new URLSearchParams(search).get("q") || "").trim(); } catch (e) { return false; }
      if (sideBySide) q = openedWords();
      else if (q.length > 120 || !/^[A-Za-z0-9 .&,'-]+$/.test(q)) q = "";
      if (!q) return false;
      for (var i = hist.length - 1; i >= 0; i--) {
        var h = hist[i];
        if (h.cls === "me") return false; // the newest line is a question: no reply to put it under
        if (h.cls === "bot" || h.cls === "note") {
          var line = pageLinesOf(h.text || "").opened + q;
          h.node.appendChild(el(doc, "p", "uitext caption opened", line));
          // G4 (15 Dec): the cards were skipped when the reply moved the page; draw them here once, from this page's own search address.
          if (pageOrigin && !sideBySide) showProgrammeCards({ url: pageOrigin + "/search" + search }, h.node, h.text);
          return line; // SS-4: the same line is the note above the button on a narrow screen
        }
      }
      return false;
    }
    var COUNT_FROM = 3800, countBand = 0;
    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
    function updateCount() {
      var n = input.value.length;
      if (n < COUNT_FROM) { count.hidden = true; count.textContent = ""; countLive.textContent = ""; countBand = 0; return; }
      count.hidden = false; count.textContent = fmt(n) + " / " + fmt(MAX_TEXT);
      var band = n >= MAX_TEXT ? 3 : n >= MAX_TEXT - 100 ? 2 : 1;
      if (band === countBand) return;
      countBand = band;
      countLive.textContent = band === 3 ? "Character limit reached: " + fmt(MAX_TEXT) + "." : (band === 2 ? "100" : "200") + " characters left.";
    }
    var TOO_LONG_TEXT = "Your message is too long. Please shorten it to " + fmt(MAX_TEXT) + " characters.";
    // A failed send gives the visitor's words back, unless they have already started typing something else.
    function restoreDraft(text) { if (!input.value.trim()) { input.value = text; updateCount(); } }
    var waitingText = ""; // the message that goes out by itself when the wait ends
    function startWait(seconds, text, then) { // then: the message goes out by itself when the time is up, so the box stays free
      var left = seconds;
      waitingText = then ? text : "";
      if (!then && !input.value.trim()) input.value = text; // give the visitor's message back so it can be re-sent (a draft typed meanwhile stays)
      function tick() {
        if (destroyed) return;
        if (left <= 0) {
          clearInterval(waitTimer);
          waitTimer = null;
          waitingText = "";
          status.setAttribute("aria-live", "polite");
          refreshControls();
          input.focus();
          if (then) then();
          return;
        }
        if (left < seconds) status.setAttribute("aria-live", "off"); // a screen reader hears the wait once, not every second
        // 30 Dec (w19, T-04): the line says why (many messages in a short time) and what happens to the text (kept here, sent by itself); Hindi when the chat is Hindi.
        status.textContent = (then ? ui().waitSaved : ui().waitAgain).replace("{n}", String(left));
        left -= 1;
      }
      waitTimer = setInterval(tick, 1000);
      tick();
      refreshControls();
    }


    // Authenticated resources are rooted at an explicit host proxy. No browser identity is accepted.
    async function hostFetch(url, init) {
      if (destroyed || !authValid || !(url === authBase + '/profile' || url.indexOf(authBase + '/') === 0)) throw new Error('Unavailable');
      var extra = {};
      if (auth.getHeaders) { try { extra = await auth.getHeaders(); } catch (e) { if (destroyed) throw e; throw signedOutError(); } } // the host's own login hook refused: no session there
      if (destroyed || (init.signal && init.signal.aborted)) throw new Error('Cancelled');
      var headers = {'content-type':'application/json'};
      if (typeof Headers === 'function') new Headers(extra || {}).forEach(function (v,k) { headers[k] = v; });
      else Object.assign(headers, extra || {});
      var transport = auth.transport || fetchImpl || (root.fetch && root.fetch.bind(root));
      var answer = await transport(url, Object.assign({}, init, {headers:headers, credentials:'same-origin', redirect:'manual'}));
      if (answer && (answer.type === 'opaqueredirect' || (answer.status >= 300 && answer.status < 400))) throw signedOutError(); // sent to a login page: signed out, not a dropped connection
      return answer;
    }
    // VC's own voice session route takes an empty body and answers without a thread id (the proxy adds one); the window adds the open thread's id.
    async function directVoiceSession(thread, signal) {
      var res = await direct.call(direct.voicePath(thread), {method:'POST', signal:signal});
      if (res.status !== 201 && res.status !== 200) return res;
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      return {ok:res.ok, status:res.status, headers:res.headers, json:async function () {
        if (!data || typeof data !== 'object') throw new Error('no json');
        return Object.assign({}, data, {threadId:thread});
      }};
    }
    // onLead (a turn, 26 Dec): asks VC for the early line first. Only a window that calls VC itself reads a stream; a site's own route answers in one piece.
    async function resource(path, method, body, onLead, outside) {
      var res = null, streamed = false;
      if (!authValid || destroyed) return {ok:false,status:0};
      if (method && method !== 'GET') dropReads(path); // a write (turn, decision, new chat) makes every earlier list read stale
      var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 130000);
      controllers.add(ctl);
      try {
        var req = {method:method || 'GET', signal:ctl.signal, body:body === undefined ? undefined : JSON.stringify(body)};
        if (direct && onLead) req.stream = true;
        res = await (direct ? direct.call(path, req, method==='POST' && signedPortal(), outside) : hostFetch(authBase + path, req));
        var data;
        if (req.stream && isEventStream(res)) {
          streamed = true;
          var got = await readTurnStream(res, onLead, ctl.signal);
          data = got.body;
          res = {ok:got.ok, status:got.status, headers:null};
        }
        var rejected = res.status === 401 || res.status === 403;
        if (rejected) { clearEvidence(); clearReportHint(); forgetGuestChat(); forgetSwitch(); }
        try { if (!streamed) data = await res.json(); }
        catch (parseError) {
          if (rejected) return {ok:false,status:res.status};
          throw parseError;
        }
        if (destroyed || ctl.signal.aborted) return {ok:false,status:0,noAnswer:!destroyed};
        // 30 Nov: VC answers a student it treats as a minor without guardian consent 403 consent_required on the thread list, the profile and the decisions; flagged so callers can say so
        var waitMs = 0;
        if (res.status === 429 || res.status === 503) { // Retry-After in seconds; read only to pace our own re-reads
          try { var ra = res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('retry-after')) : NaN; if (ra > 0 && ra < 3600) waitMs = Math.round(ra * 1000); } catch (ignore) {}
        }
        return {ok:res.ok, status:res.status, body:data, retryAfterMs:waitMs, consent:res.status === 403 && !!data && data.error === 'consent_required', noAnswer:res.status >= 500};
      } catch (e) {
        if (e && e.signedOut) { clearEvidence(); forgetGuestChat(); forgetSwitch(); }
        // noAnswer: the site or VC gave no usable answer (network error, timeout, 5xx, a token route that did not answer). That says nothing about who is signed in.
        // A 200 whose body is not JSON (a login page) is an answer and stays a failed login.
        var arrived = !!res && typeof res.status === 'number';
        return {ok:false,status:e && e.signedOut ? 401 : 0,timedOut:!!ctl.signal.aborted,noAnswer:!(e && e.signedOut) && (arrived && !streamed ? res.status >= 500 : true)};
      }
      finally { clearTimeout(timer); controllers.delete(ctl); if (method && method !== 'GET') dropReads(path); }
    }
    // 29 Dec (S-29, 60 calls a minute): a memory decision changes the profile only. Who owns the chat and which chats there are did not change, so the
    // thread list read a second ago still stands; every other write (turn, new chat) drops both lists as before.
    function dropReads(path) {
      if (/^\/profile\/facts\/[^/]+\/decision$/.test(String(path))) delete listCache['/profile'];
      else listCache = {};
    }
    // 19 Dec (live): the widget spent the API's 30 reads a minute on its own list and profile reads, so a real turn got 429. A good GET /threads or /profile
    // is reused for FRESH_MS and concurrent calls share one request. Every write (turn, decision, new chat) and every 401/403 drops the lot, so the check
    // after a turn always reads again. A failed read is never kept.
    var listCache = {}, freshMs = (env && typeof env.freshMs === 'number') ? env.freshMs : 5000;
    var shortRetryMs = 15000;
    var retryCapMs = (env && typeof env.retryAfterCapMs === 'number') ? env.retryAfterCapMs : shortRetryMs;
    var coolUntil = 0, lastListStatus = 0, lastRetryAfterMs = 0;
    var BUSY_TEXT = "Lots of questions at once \u2014 please wait a few seconds and try again.";
    // The login re-check got no answer (connection dropped): chat and draft stay, nothing is sent. Not the busy text.
    var DROP_TEXT = {
      en:"The connection dropped, so I could not check your login. Your chat and your message are kept. Please try again in a moment.",
      "hi-Latn":"Connection toot gaya, isliye aapka login check nahi ho paya. Aapki chat aur aapka message bachi hui hai. Thodi der mein phir koshish karein.",
      hi:"\u0915\u0928\u0947\u0915\u094d\u0936\u0928 \u091f\u0942\u091f \u0917\u092f\u093e, \u0907\u0938\u0932\u093f\u090f \u0906\u092a\u0915\u093e \u0932\u0949\u0917\u093f\u0928 \u091c\u093e\u0901\u091a\u093e \u0928\u0939\u0940\u0902 \u091c\u093e \u0938\u0915\u093e\u0964 \u0906\u092a\u0915\u0940 \u091a\u0948\u091f \u0914\u0930 \u0938\u0902\u0926\u0947\u0936 \u0938\u0941\u0930\u0915\u094d\u0937\u093f\u0924 \u0939\u0948\u0902\u0964 \u0915\u0943\u092a\u092f\u093e \u0925\u094b\u0921\u093c\u0940 \u0926\u0947\u0930 \u092c\u093e\u0926 \u092b\u093f\u0930 \u0915\u094b\u0936\u093f\u0936 \u0915\u0930\u0947\u0902\u0964"
    };
    function quiet(r) { return !!r && !r.ok && (r.status === 429 || r.status >= 500 || r.noAnswer === true); } // proves nothing about the login
    var NOT_SENT_TEXT = {
      en:"Your message was not sent. It is still in the box. Please press Send again.",
      "hi-Latn":"Aapka message nahi gaya. Woh box mein hi hai. Kripya Send phir se dabayein.",
      hi:"\u0906\u092a\u0915\u093e \u0938\u0902\u0926\u0947\u0936 \u0928\u0939\u0940\u0902 \u0917\u092f\u093e\u0964 \u0935\u0939 \u092c\u0949\u0915\u094d\u0938 \u092e\u0947\u0902 \u0939\u0940 \u0939\u0948\u0964 \u0915\u0943\u092a\u092f\u093e \u092d\u0947\u091c\u0947\u0902 \u092b\u093f\u0930 \u0938\u0947 \u0926\u092c\u093e\u090f\u0901\u0964"
    };
    function typedLang() { // the language of the draft in the box, else of the chat
      var typed = String(input.value || "");
      return /[\u0900-\u097f]/.test(typed) ? "hi" : (typed.match(HINGLISH_WORDS) || []).length >= 1 ? "hi-Latn" : draftLang();
    }
    function ownerSay() {
      if (lastListStatus === 429) return BUSY_TEXT;
      return DROP_TEXT[typedLang()] || DROP_TEXT.en;
    }
    function copyRes(r) { return r && r.body !== undefined && r.body !== null ? Object.assign({}, r, {body:JSON.parse(JSON.stringify(r.body))}) : Object.assign({}, r); }
    // 29 Dec: the cached lists belong to the login that read them. When the login the host hands over changes (another student on the same tab), every cached read is dropped
    // before the next one is looked at, so one student's list or profile is never drawn for another.
    var cacheOwner = null;
    async function loginNow() {
      try {
        if (direct) return carryWho();
        var extra = auth && auth.getHeaders ? await auth.getHeaders() : null, pairs = [];
        if (extra && typeof extra.forEach === 'function') extra.forEach(function (v, k) { pairs.push(String(k).toLowerCase() + '=' + v); });
        else if (extra && typeof extra === 'object') Object.keys(extra).forEach(function (k) { pairs.push(k.toLowerCase() + '=' + extra[k]); });
        return pairs.sort().join('&');
      } catch (e) { return '\u0000unknown' + profileNow(); } // a refused login hook is no known owner: nothing cached is kept for it
    }
    async function cachedGet(path, force) {
      var who = await loginNow();
      if (who !== cacheOwner) { listCache = {}; cacheOwner = who; }
      return cachedRead(path, force);
    }
    function cachedRead(path, force) {
      var c = listCache[path], t = profileNow();
      // 29 Dec: a forced read may join a request of the same list that is still in flight, never reuse a finished one: an owner check is a true read.
      if (force && c && c.pending) return c.pending.then(copyRes);
      if (!force && c) {
        if (c.pending) return c.pending.then(copyRes);
        if (c.res && t >= c.at && t - c.at < freshMs) return Promise.resolve(copyRes(c.res));
      }
      var e = {pending:null,res:null,at:0};
      listCache[path] = e;
      e.pending = resource(path).then(function (r) {
        e.pending = null;
        if (r.ok && listCache[path] === e) { e.res = r; e.at = profileNow(); }
        else if (listCache[path] === e) delete listCache[path];
        if (r.status === 429) coolUntil = profileNow() + Math.min(retryCapMs, r.retryAfterMs || 3000);
        if (r.status === 401 || r.status === 403) listCache = {};
        return r;
      });
      return e.pending.then(copyRes);
    }
    function validId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id); }
    function clearHistory() {
      stopOutcome(); clearOutcomeLine();
      removeLanding();
      clearEvidence();
      clearReportHint();
      hist.forEach(function (h) { if (h.node.parentNode) h.node.parentNode.removeChild(h.node); });
      hist = []; liveLine = {user:null,assistant:null}; liveText = {user:"",assistant:""}; lastBot = null; crisisLine = null; crisisHasMsg = false;
    }
    function drawThreads() {
      threadSelect.textContent = '';
      ownedThreads.forEach(function (t,i) {
        var day = t.lastActivityAt ? String(t.lastActivityAt).slice(0,10) : '';
        var name = (typeof t.title === 'string') ? t.title.replace(/\s+/g,' ').trim().slice(0,80) : '';
        var option = el(doc,'option','', name ? name + (day ? ' · ' + day : '') : 'Chat ' + (i+1) + (day ? ' · ' + day : ''));
        option.value = t.threadId; threadSelect.appendChild(option);
      });
      threadSelect.value = selectedThread;
    }
    var listRetryMs = (env && Array.isArray(env.listRetryMs)) ? env.listRetryMs : [1500, 4000], busyList = false;
    function listBusy(r) { return !!r && !r.ok && (r.status === 429 || r.status >= 500) && authValid; } // worth a short retry
    function listQuiet(r) { return quiet(r) && authValid; }
    // The token route is asked again once after listRetryMs[0] when it gave no answer. 'ok' | 'out' (signed out / refused: revoke) | 'drop' (no answer: keep everything).
    // No answer must not hold a chat on screen for ever: the first no-answer of a row is remembered, a good owner proof clears it, and checks that
    // still get no answer 2 minutes after the first are "not proven" (the callers revoke as for a refusal).
    var noAnswerAt = null, noAnswerTimer = null, NO_ANSWER_MS = (env && typeof env.noAnswerMs === 'number') ? env.noAnswerMs : 120000;
    function ownerProven() { noAnswerAt = null; clearTimeout(noAnswerTimer); noAnswerTimer = null; }
    // An idle window asks nothing by itself, so the check is asked again when the 2 minutes are over (and later if a turn is running or the list was busy).
    function askOwnerLater(ms) {
      clearTimeout(noAnswerTimer);
      noAnswerTimer = setTimeout(async function () {
        noAnswerTimer = null;
        if (destroyed || noAnswerAt === null || !signedPortal()) return;
        var wait = busy || checkingPortal;
        if (!wait && selectedThread) await refreshThreads(true, true);
        else if (!wait && direct && await renewOwner() === 'out') revokePortal(); // a new chat with only a typed draft
        if (!destroyed && noAnswerAt !== null && !noAnswerTimer) askOwnerLater(Math.min(NO_ANSWER_MS, wait ? 5000 : 30000)); // twice a minute at most, so a busy list (429) is not made worse
      }, ms);
      if (noAnswerTimer && typeof noAnswerTimer.unref === 'function') noAnswerTimer.unref();
    }
    function noAnswerStale() {
      var t = profileNow();
      if (noAnswerAt === null || t < noAnswerAt) { noAnswerAt = t; askOwnerLater(NO_ANSWER_MS); return false; }
      return t - noAnswerAt >= NO_ANSWER_MS;
    }
    async function renewOwner() {
      for (var tries = 0; ; tries++) {
        try { await direct.tokens.renew(); ownerProven(); return 'ok'; }
        catch (err) {
          if (destroyed || (err && err.signedOut)) return 'out';
          if (tries >= 1) return noAnswerStale() ? 'out' : 'drop';
          await new Promise(function (done) { setTimeout(done, listRetryMs.length ? listRetryMs[0] : 0); });
          if (destroyed) return 'out';
        }
      }
    }
    function dropped() { busyList = true; lastListStatus = 0; return false; }
    async function refreshThreads(single, force, startup) {
      busyList = false; // every owner check starts clean
      var passive=signedPortal() && !!selectedThread && !busy;
      if (passive && direct) {
        var who = await renewOwner();
        if (who === 'out') return revokePortal();
        if (who === 'drop') return dropped();
      }
      // r37 P0 (R37-1): a busy list (429 or 5xx) says nothing about who is signed in. Retry it briefly;
      // ownership is still proven only by a good list, so a list that stays busy never sends a turn.
      var r = await cachedGet('/threads', !!force);
      for (var lr=0; !destroyed && !single && (listBusy(r) || (!direct && r.noAnswer && !r.timedOut && r.status === 0 && lr === 0)) && lr<listRetryMs.length; lr++) { // a dropped connection on the proxy list gets one more try
        // Startup can show a notice and wait out the full quota window in ready.
        if (startup && r.status === 429 && r.retryAfterMs > shortRetryMs) break;
        // a 429 is paced by the server's Retry-After (bounded); retrying it at once only deepens the storm
        var pause = r.status === 429 ? Math.max(listRetryMs[lr], Math.min(retryCapMs, r.retryAfterMs || 0)) : listRetryMs[lr];
        await new Promise(function (done) { setTimeout(done, pause); });
        r = await cachedGet('/threads', true);
      }
      lastListStatus = r.status; lastRetryAfterMs = r.retryAfterMs || 0;
      busyList = !destroyed && listQuiet(r);
      if (r.ok && r.body && Array.isArray(r.body.threads)) ownerProven();
      else if (busyList && r.status !== 429 && noAnswerStale()) busyList = false; // a 429 is an answer (wait), so it never starts the clock
      if (!destroyed) listConsent = !!r.consent; // each list answer sets it, so a later non-consent failure clears it
      if (destroyed || !r.ok || !r.body || !Array.isArray(r.body.threads)) return passive && !busyList ? revokePortal() : false; // a 429, a 5xx or no answer only says wait: nothing is revoked
      ownedThreads = r.body.threads.slice(0,50).filter(function (t) { return t && validId(t.threadId); });
      // G6 part 2B: a one-time note from the server, only on Vidysea, with the closed-list search the student asked for on PathLynks.
      if (!arrivalSearch && pageOrigin===portalPages[1].origin) arrivalSearch=arrivalNote(r.body.arrival);
      if (passive && !readOnlyChat && !ownsSelectedThread()) { revokePortal(); return true; }
      if (selectedThread && !ownsSelectedThread()) clearEvidence();
      drawThreads();
      // G6 2B: a note picked up by a later list read (after the opening steps) is still offered once.
      if (arrivalReady && arrivalSearch && !busy) offerArrival(true);
      return true;
    }
    // t057 run8 C6: the API decides a candidate only from the thread that proposed it (profile-facts requireCandidateThread -> 409 memory_changed); a threadless candidate never matches
    // 29 Dec (S-28): a candidate proposed in ANOTHER chat of the same student is decided from here too: the decision carries the chat that proposed it, and the API
    // still checks that this chat is the student's own and that it is the one the candidate came from. Only a candidate with no usable chat id has no way to be decided.
    function foreignCandidate(item) {
      var p = item.pendingChange;
      return !!(p && (typeof p.threadId !== 'string' || !validId(p.threadId)));
    }
    function candidateFor(item) {
      var p = item.pendingChange;
      if (foreignCandidate(item)) return null;
      if (!item.readOnly && validId(item.factId) && p && validId(p.candidateId) && typeof p.version === 'string' && p.version.length > 0 && p.version.length <= 128 && typeof p.value === 'string' && p.value.length > 0 && p.value.length <= 1000) {
        return {factId:item.factId,key:item.key,value:p.value,oldValue:item.status === 'confirmed' ? item.value : null,candidateId:p.candidateId,expectedVersion:p.version,threadId:p.threadId};
      }
      return null;
    }
    function fitPicture() { // a label wider than its node (WWWWWWWWWWWWWW) is squeezed to the node; every label gets its measured length, so the attribute set does not depend on the text
      if (typeof memory.querySelectorAll !== "function") return;
      Array.prototype.forEach.call(memory.querySelectorAll(".map .node text"), function (t) {
        if (typeof t.getComputedTextLength !== "function") return;
        var len = t.getComputedTextLength();
        if (len > 0) t.setAttribute("textLength", String(Math.min(Math.round(len * 10) / 10, 86)));
      });
    }
    // 30 Nov: the one calm note for a student who needs a guardian's consent. It sits in the memory box (always on screen when signed in), once, in place of the asks and the facts list.
    function showConsentNote() {
      pendingChoice = null;
      memoryListeners.splice(0).forEach(function (off) { off(); });
      memory.textContent = '';
      var asks = el(doc,'div','asks'), note = el(doc,'p','warn consent',CONSENT_TEXT);
      note.setAttribute('role','status'); // announced to a screen reader when it appears
      asks.appendChild(note);
      memory.appendChild(asks); memory.appendChild(factsSheet());
    }
    // Compare the existing profile panel with its replacement. Keep only
    // references to the displayed nodes, never a second copy of their values.
    var accountLines, profileCheckedAt, checkingPortal=false;
    // 24 Dec (live, Vidysea dev): the first question after a finished "Shortlist" press failed its own account check. The API keeps the account details for
    // a minute and only a turn reads them again, so the added programme first shows in the check after that turn, and it was taken for another account.
    // Vidysea sends the same list twice, as "shortlist" and as "favourites", so both lines may grow.
    // True only when the student's own list got longer and nothing else moved: every other account line is the same, and every programme that
    // was listed is still there (a full list may push out one old row for each new one). This proves no owner: the login and chat-list checks still do.
    function onlyShortlistGrew(was, now) {
      function others(rows) { return rows.filter(function (n) { return rows.lists.shortlist !== n && rows.lists.favourites !== n; }).map(function (n) { return n.textContent; }); }
      function listed(rows, key) {
        var out = {rows:[], hidden:0};
        if (!rows.lists[key]) return out;
        out.rows = rows.lists[key].textContent.slice(factName(key).length + 2).replace(/ \(account\)$/, "").split("; ").filter(function (part) {
          var more = /^\+(\d+) more$/.exec(part);
          if (more) out.hidden = Number(more[1]);
          return !more && part !== "more not shown";
        });
        return out;
      }
      if (was.lists.twice || now.lists.twice) return false; // two lines with one name: never guess which is which
      function text(rows, key) { return rows.lists[key] ? rows.lists[key].textContent : ""; }
      // 29 Dec (live, S-26): a long list is cut by its letters too, so its last row may end in "..." and one long new row can push out more than one old row.
      function letters(rows) { return rows.reduce(function (n, row) { return n + row.length + 2; }, 0); }
      function grew(key) {
        var old = listed(was, key), cur = listed(now, key), left = cur.rows.slice(), kept = 0, gone = [];
        old.rows.forEach(function (row) { var at = left.indexOf(row); if (at >= 0) { left.splice(at, 1); kept++; } else gone.push(row); });
        // a cut only ever takes rows from the end of the list: a row that went from anywhere else was taken off, so the list did not only grow
        if (!gone.every(function (row, i) { return old.rows[old.rows.length - gone.length + i] === row; })) return false;
        // the first row that went may still be there, only cut shorter: then it is the last row of the list on show now (it never counts as proof: kept stays)
        var last = cur.rows[cur.rows.length - 1], stem = last && /\.\.\.$/.test(last) ? last.slice(0, -3) : "";
        if (stem && gone.length && left[left.length - 1] === last && gone[0].indexOf(stem) === 0) { left.pop(); gone.shift(); }
        var added = cur.rows.length + cur.hidden - old.rows.length - old.hidden;
        if (added <= 0 || gone.length > cur.hidden || (old.rows.length && !kept)) return false;
        if (gone.length <= added) return true;
        // more rows went than came: pushed out by new rows that are at least as long
        return left.length <= added && letters(gone) <= letters(left) + 24;
      }
      var same = others(was), keys = ["shortlist", "favourites"], moved = keys.filter(function (key) { return text(was, key) !== text(now, key); });
      // something that was there before must still say who this is: another account line, or old rows in every list that moved
      if (JSON.stringify(same) !== JSON.stringify(others(now)) || (!same.length && !moved.every(function (key) { return listed(was, key).rows.length; }))) return false;
      return moved.length > 0 && moved.every(grew);
    }
    var profileNow = env && typeof env.now === "function" ? env.now : Date.now;
    async function refreshProfile(decision) {
      if (readOnlyChat) return false;
      var epoch = ++profileEpoch, thread = selectedThread;
      var passive=signedPortal() && !!thread && !busy;
      var guarded=checkingPortal || passive;
      ownerBusy=false;
      if (passive && !await samePortalOwner()) return ownerBusy ? false : revokePortal();
      var r = await cachedGet('/profile', !!decision); // a memory decision is compared with a profile read right now
      if (!destroyed && quiet(r)) { busyList = r.status === 429 || !noAnswerStale(); lastListStatus = r.status; } // busy or no answer, not a login problem
      // t057 run8 C6: the API returns 20 minus the live Vidysea/Pathlynks facts per page and a nextCursor; a proposal on a later page was never shown
      var more = r.ok && r.body && r.body.memory && Array.isArray(r.body.memory.items) ? r.body.memory.nextCursor : undefined;
      for (var pg = 0; typeof more === 'string' && more && pg < 5; pg++) {
        var nx = await resource('/profile?cursor=' + encodeURIComponent(more));
        if (!nx.ok || !nx.body || !nx.body.memory || !Array.isArray(nx.body.memory.items)) {
          if (guarded) return passive && !quiet(nx) ? revokePortal() : false;
          break;
        }
        r.body.memory.items = r.body.memory.items.concat(nx.body.memory.items);
        more = nx.body.memory.nextCursor;
      }
      if (destroyed || epoch !== profileEpoch || thread !== selectedThread) return false;
      // A partial profile may be useful for ordinary display, never for
      // authorizing a stale draft or a displayed memory change.
      if (guarded) {
        var items=r.body && r.body.memory && r.body.memory.items;
        consentNeeded=!!r.consent;
        if (!r.ok || !Array.isArray(items) || more!==undefined || items.some(function(item){
          return !item || typeof item.key!=="string" || !item.key || typeof item.value!=="string" ||
            typeof item.readOnly!=="boolean" || (!item.readOnly && !validId(item.factId));
        }) || !await samePortalOwner()) return passive && !(quiet(r) && busyList) && !ownerBusy ? revokePortal() : false;
        if (destroyed || epoch!==profileEpoch || thread!==selectedThread) return false;
        if (decision && !sameDecision(items,decision)) return false;
      }
      pendingChoice = null;
      consentNeeded = !!r.consent; // per resource: only the profile answer decides whether the memory poll runs
      if (r.consent) { clearEvidence(); accountLines=undefined; showConsentNote(); return false; }
      var previousLines=accountLines;
      accountLines=[];accountLines.lists={};
      memoryListeners.splice(0).forEach(function (off) { off(); });
      // T-068: two parts. asks holds the "Should I remember this?" cards and is always on screen; facts is the "What I remember" list, a sheet the header button opens.
      var hadFocus = host.shadowRoot && host.shadowRoot.activeElement, onHead = !!hadFocus && hadFocus === askHeadNow; // 3 Dec: a rebuild must not drop focus from the drop-down header
      askHeadNow = null; askBodyNow = null;
      // 29 Dec: a busy phone reports a scroll late; the card then landed while the widget still held the older place and left the newest line 60 px below the edge.
      if (!panel.hidden && log.scrollHeight - log.scrollTop - (log.clientHeight || 0) < 40) logAtBottom = true;
      memory.textContent = '';
      var asks = el(doc,'div','asks'), facts = factsSheet(), rows = 0;
      memory.appendChild(asks); memory.appendChild(facts);
      if (!r.ok || !r.body || !r.body.memory || !Array.isArray(r.body.memory.items)) {
        clearEvidence();accountLines=undefined;
        asks.appendChild(el(doc,'p','warn','Memory unavailable. Please refresh before making a decision.')); keepLogEnd(); return false;
      }
      var choices = [], valid = [], firstRow = null, askCard = null, askHead = null, askBody = null, askCount = null, askN = 0;
      r.body.memory.items.slice(0,100).forEach(function (item) {
        if (!item || typeof item.key !== 'string' || typeof item.value !== 'string') return;
        var row = el(doc,'div','fact');
        row.appendChild(el(doc,'p','',factName(item.key.slice(0,128)) + ': ' + item.value.slice(0,1000) + (item.readOnly ? ' (account)' : item.status === 'proposed' ? ' (awaiting confirmation)' : '')));
        if (item.readOnly) { accountLines.push(row.children[0]); if (item.key === 'shortlist' || item.key === 'favourites') { if (accountLines.lists[item.key]) accountLines.lists.twice = true; accountLines.lists[item.key] = row.children[0]; } }
        var choice = candidateFor(item);
        function button(parent, label, action, payload, what) {
          var btn = el(doc,'button','',label); btn.type='button';
          btn.setAttribute('aria-label',label + ' ' + what);
          listen(btn,'click',function () { decideMemory(payload,action); },memoryListeners); parent.appendChild(btn);
        }
        // 1 Dec (Umesh: the repeated "Should I remember this?" cards were irritating): ONE small card for every pending item, a plain label
        // ("target country: Canada") and two buttons, Save and Don't save. Don't save is a recorded no, so the same item is not asked again.
        // 3 Dec (Umesh: the fixed card above the conversation was irritating): the card is a drop-down. Its header is a button with the count
        // and an arrow; a click folds the rows away and the header line stays. Folded or open is kept over every rebuild (askOpen), and the
        // card goes by itself once nothing is pending.
        function ask(text) {
          if (!askCard) {
            askCard = el(doc,'div','ask'); askHead = el(doc,'button','ask-head'); askHead.type = 'button';
            askHead.appendChild(el(doc,'strong','',ui().askTitle));
            askCount = el(doc,'span','ask-n','0'); askHead.appendChild(askCount);
            var arrow = el(doc,'span','ask-arrow'); arrow.setAttribute('aria-hidden','true'); askHead.appendChild(arrow);
            askBody = el(doc,'div','ask-body'); askBody.id = 'vc-ask-body'; askHead.setAttribute('aria-controls','vc-ask-body');
            var head = askHead, body = askBody;
            var show = function () { head.setAttribute('aria-expanded', askOpen ? 'true' : 'false'); body.hidden = !askOpen; };
            listen(head,'click',function () { askOpen = !askOpen; askTouched = true; show(); },memoryListeners);
            askCard.appendChild(askHead); askCard.appendChild(askBody); asks.appendChild(askCard); show();
          }
          askN++; askCount.textContent = String(askN); askHead.setAttribute('aria-label',ui().askAria.replace('{n}',String(askN)).replace('{items}',askN === 1 ? ui().item : ui().items));
          var line = el(doc,'div','ask-row'); line.appendChild(el(doc,'p','',text));
          askBody.appendChild(line); return line;
        }
        var label = plainKey(item.key.slice(0,128));
        if (choice && selectedThread) {
          var line = ask(label + ': ' + (choice.oldValue === null ? choice.value : choice.oldValue + ' → ' + choice.value));
          button(line,ui().save,'confirm',choice,ui().changeTo + label); button(line,ui().dontSave,'reject',choice,ui().changeTo + label); choices.push(choice);
        } else if (!item.readOnly && foreignCandidate(item)) {
          row.appendChild(el(doc,'p','',ui().otherChat));
        } else if (!item.readOnly && item.status === 'proposed' && validId(item.factId)) {
          button(ask(label + ': ' + item.value.slice(0,1000)),ui().save,'confirm',{factId:item.factId,value:item.value,threadId:selectedThread,shown:item},label);
        }
        if (!item.readOnly && validId(item.factId)) {
          var edit = el(doc,'input'); edit.type='text'; edit.maxLength=1000; edit.value=item.value;
          edit.setAttribute('aria-label',ui().correctValue + label);
          var correct = el(doc,'button','',ui().correct); correct.type='button'; correct.setAttribute('aria-label',ui().correct + ' ' + label);
          listen(correct,'click',function () {
            var value=edit.value.trim();
            if (value && value.length <= 1000) decideMemory({factId:item.factId,value:value,threadId:selectedThread,shown:item},'correct');
          },memoryListeners);
          row.appendChild(edit); row.appendChild(correct);
          button(row,ui().forget,'erase',{factId:item.factId,threadId:selectedThread,shown:item},label); // Forget erases the saved fact itself, so its label names the fact, not a pending change
        }
        facts.appendChild(row); rows++; valid.push(item); if (!firstRow) firstRow = row;
      });
      if (previousLines && (previousLines.length!==accountLines.length || previousLines.some(function(n,i){
        return n.textContent!==accountLines[i].textContent;
      }))) { if (busy && onlyShortlistGrew(previousLines,accountLines)) clearShown(); else clearEvidence(); }
      if (!rows) facts.appendChild(el(doc,'p','',ui().nothing));
      else { var pic = memoryPicture(doc, valid); facts.insertBefore(pic.svg, firstRow); if (pic.note) facts.insertBefore(pic.note, firstRow); if (memOpen) fitPicture(); }
      if (choices.length === 1) pendingChoice = choices[0];
      if (askCard) pressSaveWording(); // 30 Dec (w16, S-29): the card is there, so the question says Save too
      restoreSaveWording(!!askCard); // 30 Dec (w16, X7): an older line, or all of them once the card is gone, gets the API's own words back
      if (!askCard) { askOpen = true; askTouched = false; } // nothing pending: the next new item arrives open
      // 14 Dec (live, Vidysea dev): the card is published some seconds after the reply and sits above the conversation. On a short panel an
      // open card left the reply a strip of about 100 px, so a NEW card arrives folded there (its header still shows the count). With room
      // to spare it still arrives open (3 Dec).
      // 14 Dec, second live check (Vidysea dev, a 674 px tall window): a card built while the panel was closed arrived open on reveal and left
      // the reply about 110 px. The fold now runs on every rebuild and on reveal, until the student opens or folds the card themselves.
      askHeadNow = askHead; askBodyNow = askBody;
      foldAskIfCramped();
      keepLogEnd();
      if (onHead && askHead && askHead.focus) { var nowFocus = host.shadowRoot && host.shadowRoot.activeElement; if (!nowFocus || nowFocus === hadFocus) askHead.focus(); }
      listStale = false;
      return true;
    }
    // 14 Dec (live, Vidysea dev): the memory box grows above the conversation after the reply has landed. The conversation gets shorter but
    // keeps its scroll position, so the newest reply slid out of view under the save card. A conversation that was at its newest line stays there.
    function foldAskIfCramped() { if (askHeadNow && askBodyNow && !askTouched && askOpen && !panel.hidden && log.clientHeight && log.clientHeight < 160) { askOpen = false; askHeadNow.setAttribute('aria-expanded','false'); askBodyNow.hidden = true; } }
    function keepLogEnd() { if (logAtBottom && !panel.hidden) log.scrollTop = log.scrollHeight; }
    // 23 Dec (live: nine quick messages gave "Lots of questions at once"): the saved details are read after a message only when they can have changed or when something
    // on screen rests on them: the answer speaks of saving, a save card or the list is open, a page action or a shown account record needs them, or no good read is
    // here yet, or the account check of this very answer failed. Who owns the chat is checked by the chat list before and after every message as before.
    // listStale: a message went by without a read; opening the list reads.
    var listStale = false, SAVE_SAID = /\bsaved?\b|yaad rakh|याद रख|सेव|\bremember\b|^I couldn't verify/i;
    function detailsMayDiffer(r, reply, action) {
      var b = r.ok && r.body;
      return !b || (b.state !== 'ok' && b.state !== 'no_sourced_answer') || accountLines === undefined || memOpen || !!askHeadNow || !!pendingChoice || !!recentEvidence || !!action ||
        own(b,'ui') || own(b,'activityCheck') || own(b,'liveRecord') || !reply || SAVE_SAID.test(String(reply.message || ''));
    }
    // t057 run8 C6: the server publishes a proposed fact some seconds AFTER the reply (detached extraction), so the refresh right after the turn misses it.
    var profilePollTimers = [], profilePollMs = (env && Array.isArray(env.profilePollMs)) ? env.profilePollMs : [8000]; // 19 Dec: two follow-up reads, not four; 23 Dec: one (the API allows 30 reads a minute)
    function pollProfileAfterTurn() {
      var thread = selectedThread;
      profilePollTimers.splice(0).forEach(clearTimeout);
      if (consentNeeded) return; // memory cannot be read until the guardian consents; polling it would only repeat the 403
      profilePollMs.forEach(function (ms) {
        profilePollTimers.push(setTimeout(function () {
          if (destroyed || busy || thread !== selectedThread) return;
          var pc = listCache['/profile'];
          if (profileNow() < coolUntil || (pc && (pc.pending || (pc.res && profileNow() >= pc.at && profileNow() - pc.at < freshMs)))) return; // just read, or the API said wait
          var ae = host.shadowRoot && host.shadowRoot.activeElement;   // never rebuild the panel under a visitor who is typing a correction
          // 3 Dec: the drop-down header keeps focus after a fold. That must not stop a new item (or the count) from arriving: the rebuild
          // goes ahead and refreshProfile puts focus back on the new header.
          if (ae && ae !== askHeadNow && memory.contains && memory.contains(ae)) return;
          refreshProfile();
        }, ms));
      });
    }
    // 22 Dec: does the last answer ask something of its own ("Do you want to compare costs next? Tell me yes and I will start.")? A typed yes then belongs
    // to that, never to the save card. Only the API's own save lines (REMEMBER_LINES in the engine's lang.ts) mean the card: the question under a list, or
    // the one that names this very value. A plain statement asks nothing, so a yes below it is for the card.
    var SAVE_ASK = /^(?:Press Save, or say yes or no\.|\u201c\u0938\u0947\u0935 \u0915\u0930\u0947\u0902\u201d \u0926\u092c\u093e\u0907\u090f, \u092f\u093e \u0939\u093e\u0901 \u092f\u093e \u0928\u0939\u0940\u0902 \u0932\u093f\u0916\u093f\u090f\u0964|Save dabaiye, ya haan ya nahi likhiye\.|Should I save this to your profile\? Say yes or no\.|क्या मैं इसे आपकी प्रोफ़ाइल में सेव कर दूँ\? हाँ या नहीं लिखिए।|Kya main ise aapki profile mein save kar doon\? Haan ya nahi likhiye\.)$/;
    var SAVE_ITEM_ASK = /^(?:Should I (?:remember|change) [\s\S]+\? Please confirm or say no\.|To change [\s\S]+, press Save on the card\.|क्या मैं "[\s\S]+ (?:याद रखूँ|कर दूँ)\? हाँ या नहीं लिखिए।|"[\s\S]+ करने के लिए कार्ड पर Save दबाइए।|Kya main "[\s\S]+ (?:yaad rakhoon|kar doon)\? Haan ya nahi likhiye\.|"[\s\S]+ karne ke liye card par Save dabaiye\.)$/;
    // 30 Dec (w16, S-29): where the save card is on screen, the API's save question says both ways ("Press Save, or say yes or no."). The API's own words stay as they are (a
    // client with no card keeps them); only the newest answer's last paragraph is changed here, only when its node holds exactly that text, and a typed yes still belongs to the card.
    var SAVE_PRESS = {
      'Should I save this to your profile? Say yes or no.': 'Press Save, or say yes or no.',
      '\u0915\u094d\u092f\u093e \u092e\u0948\u0902 \u0907\u0938\u0947 \u0906\u092a\u0915\u0940 \u092a\u094d\u0930\u094b\u092b\u093c\u093e\u0907\u0932 \u092e\u0947\u0902 \u0938\u0947\u0935 \u0915\u0930 \u0926\u0942\u0901? \u0939\u093e\u0901 \u092f\u093e \u0928\u0939\u0940\u0902 \u0932\u093f\u0916\u093f\u090f\u0964': '\u201c\u0938\u0947\u0935 \u0915\u0930\u0947\u0902\u201d \u0926\u092c\u093e\u0907\u090f, \u092f\u093e \u0939\u093e\u0901 \u092f\u093e \u0928\u0939\u0940\u0902 \u0932\u093f\u0916\u093f\u090f\u0964',
      'Kya main ise aapki profile mein save kar doon? Haan ya nahi likhiye.': 'Save dabaiye, ya haan ya nahi likhiye.'
    };
    function pressSaveWording() {
      for (var i = hist.length - 1; i >= 0; i--) {
        var row = hist[i];
        if (row.cls !== 'bot') continue;
        var text = String(row.text || ''), paras = text.split('\n\n'), at = paras.length - 1;
        if (at > 0 && /^\((?:Already saved|\u092a\u0939\u0932\u0947 \u0938\u0947 \u0938\u0947\u0935|Pehle se save): [^\n]*\)$/.test(paras[at])) at--;
        if (!Object.prototype.hasOwnProperty.call(SAVE_PRESS, paras[at]) || row.node.textContent !== text) return;
        paras[at] = SAVE_PRESS[paras[at]];
        setLine(row.node, paras.join('\n\n'));
        return;
      }
    }
    // 30 Dec (w16, X7): the card is gone (pressed, declined, replaced): a line the wording above changed reads as the API wrote it. `keepNewest` = a card is on screen, so the newest answer keeps "Press Save".
    function restoreSaveWording(keepNewest) {
      var newest = true;
      for (var i = hist.length - 1; i >= 0; i--) {
        var row = hist[i];
        if (row.cls !== 'bot') continue;
        var first = newest; newest = false;
        if (first && keepNewest) continue;
        var text = String(row.text || ''), paras = text.split('\n\n'), at = paras.length - 1;
        if (!row.node || at < 0) continue;
        if (at > 0 && /^\((?:Already saved|\u092a\u0939\u0932\u0947 \u0938\u0947 \u0938\u0947\u0935|Pehle se save): [^\n]*\)$/.test(paras[at])) at--;
        var was = null;
        for (var k in SAVE_PRESS) if (Object.prototype.hasOwnProperty.call(SAVE_PRESS, k) && SAVE_PRESS[k] === paras[at]) was = k;
        if (was === null || row.node.textContent !== text) continue;
        paras[at] = was;
        setLine(row.node, paras.join('\n\n'));
      }
    }
    function answerAsksElse(value) {
      for (var i = hist.length - 1; i >= 0; i--) {
        if (hist[i].cls !== 'bot') continue;
        var paras = String(hist[i].text || '').trim().split(/\n\s*\n/);
        // 30 Dec (w14): the saved part of a message with something new is one last line "(Already saved: ...)" under the save question
        if (paras.length > 1 && /^\((?:Already saved|पहले से सेव|Pehle se save): [^\n]*\)$/.test(paras[paras.length - 1])) paras.pop();
        var tail = paras.pop();
        if (SAVE_ASK.test(tail)) return false;
        if (SAVE_ITEM_ASK.test(tail)) return tail.indexOf(value) < 0;
        tail = tail.replace(/^(?:yes|haan|हाँ|हां)\s*[,.!।:–—-]\s*/i, '');
        return /[?\uff1f](?=["'\u201d\u2019)\]*_]*(?:\s|$))/.test(tail) || /\bSave\b/.test(tail) || /(?:^|[^A-Za-z\u0900-\u0963])(?:yes|haan|हाँ|हां)(?![A-Za-z\u0900-\u0963])/i.test(tail);
      }
      return false;
    }
    // ---- 23 Dec (row 23): My application draft -----------------------------------------------------------------
    // The student's own facts and words, on a sheet under the header like What I remember. Only what the student changed is held here (this page's
    // memory, never storage), so every other line follows the server; "Saved" is said only for a version the server answered with. Nothing here submits.
    // draftWork: draft id -> line or document -> {v: the edit, was: what the server held when it was made}. An id the server does not have is a new draft.
    var draftBody = null, draftTitle = null, draftBar = null, draftSave = null, draftNote = null, draftListeners = [], draftCtl = {};
    var draftLoaded = null, draftFailed = "", draftAt = "", draftWork = Object.create(null), draftFresh = false, draftBad = [];
    var draftBusy = false, draftNext = null, draftSent = "", draftAsking = false, draftOlder = false, draftEpoch = 0;
    // draftMark: whose list this is, as the server marked it (no name, no id). draftHold: the sheet waits for that mark, so nothing on it is shown.
    var draftMark = "", draftHold = false;
    // 28 Dec: the view of the open draft against the UTS form: null = the sheet; else {id, state: "loading"|"ready"|"failed", view, copy: section id whose text is shown}.
    var draftForm = null;
    function draftLang() { // of the newest line in the chat, as the page lines do
      for (var i = hist.length - 1; i >= 0; i--) {
        if (hist[i].cls !== "bot" && hist[i].cls !== "me") continue;
        var said = String(hist[i].text || "");
        if (/[\u0900-\u097f]/.test(said)) return "hi";
        if ((said.match(HINGLISH_WORDS) || []).length >= (hist[i].cls === "me" ? 1 : 2)) return "hi-Latn";
        if (/[A-Za-z]{2}/.test(said)) return "en";
      }
      return isHindi(pageLang(doc)) ? "hi" : "en";
    }
    function draftText() { return DRAFT_TEXT[draftLang()]; }
    function fillIn(s, parts) { return s.replace(/\{(\w+)\}/g, function (all, k) { return parts[k] === undefined ? all : String(parts[k]); }); }
    function plainText(s) { return String(s).replace(/\r\n?/g, "\n"); }
    function draftSay(text) { if (draftNote) draftNote.textContent = text; }
    function cleanDraft(d) {
      if (!d || typeof d !== "object" || !validId(d.draftId) || !(d.revision > 0) || !Array.isArray(d.versions)) return null;
      return {draftId:d.draftId,revision:d.revision,updatedAt:d.updatedAt,sheet:cleanSheet(d),versions:d.versions.filter(function (v) { return v && v.version > 0; })};
    }
    function cleanSheet(s) { // line or document -> {v, from}
      var out = Object.create(null);
      (s && Array.isArray(s.lines) ? s.lines : []).forEach(function (l) { if (l && typeof l.value === "string" && l.value) out[l.key] = {v:plainText(l.value),from:l.from}; });
      (s && Array.isArray(s.documents) ? s.documents : []).forEach(function (d) { if (d && (d.status === "ready" || d.status === "missing")) out[d.name] = {v:d.status}; });
      return out;
    }
    function draftById(id) { return (draftLoaded && draftLoaded.drafts.filter(function (d) { return d.draftId === id; })[0]) || null; }
    function draftNow() { return draftById(draftAt); }
    function draftRow(key) {
      var d = draftNow(), held = (d ? d.sheet : draftLoaded ? draftLoaded.start : {})[key], edits = draftWork[draftAt];
      return {had:held ? held.v : "",from:held && held.from,edit:(edits && edits[key]) || null};
    }
    function draftValue(key) { var r = draftRow(key); return r.edit ? r.edit.v.trim() : r.had; }
    function draftEdited(id) { return !!draftWork[id] && Object.keys(draftWork[id]).length > 0; }
    function draftEdit(key, value) {
      var r = draftRow(key), edits = draftWork[draftAt] || (draftWork[draftAt] = Object.create(null));
      if (value === r.had) delete edits[key]; else edits[key] = {v:value,was:r.edit ? r.edit.was : r.had};
      draftBad = draftBad.filter(function (k) { return k !== key; });
      if (!draftBusy) draftSay("");
    }
    function settleDraft(saved) { // an edit the server now holds is no longer an edit
      Object.keys(draftWork[draftAt] || {}).forEach(function (key) {
        var r = draftRow(key);
        if (r.edit.v.trim() === r.had) delete draftWork[draftAt][key]; else if (saved) r.edit.was = r.had;
      });
    }
    function draftSheet() { // what stands on the screen, in the order of the API
      var out = {lines:[],documents:[]};
      DRAFT_ROWS.forEach(function (r) { var v = draftValue(r[0]); if (v) out.lines.push({key:r[0],value:v}); });
      DRAFT_DOCS.forEach(function (d) { var v = draftValue(d); if (v) out.documents.push({name:d,status:v}); });
      return out;
    }
    function listDraft(d) { draftLoaded.drafts = [d].concat(draftLoaded.drafts.filter(function (x) { return x.draftId !== d.draftId; })); } // the newest first
    function takeDraft(d) { // the server's copy takes the place of the one shown; a draft with edits of its own keeps them
      listDraft(d);
      if (draftAt !== d.draftId) { if (draftWork[draftAt] && !draftEdited(d.draftId)) draftWork[d.draftId] = draftWork[draftAt]; delete draftWork[draftAt]; draftAt = d.draftId; }
      draftFresh = false;
    }
    function markOf(body) { return typeof body.owner === "string" && /^[a-f0-9]{32}$/.test(body.owner) ? body.owner : ""; }
    // Is this answer for the student whose words are on the sheet? In token mode the token was checked. A site's own route answers for whoever is signed in there now, so only an equal mark proves it.
    function sameStudent(body) {
      var mark = markOf(body);
      return mark && draftMark ? mark === draftMark : !!direct || (!draftLoaded && !Object.keys(draftWork).length);
    }
    function takeList(body) {
      if (!sameStudent(body)) draftForget();
      draftMark = markOf(body); draftHold = false;
      draftLoaded = {enabled:body.enabled !== false,drafts:body.drafts.map(cleanDraft).filter(Boolean),start:cleanSheet(body.start)};
    }
    // "Not there" and "not yours" can both mean that another student signed in on this page. Then nothing of the first stays and the own drafts are shown.
    // Answers true for that, false for the same student, null when the list could not be read.
    async function otherLogin(r) {
      var epoch = draftEpoch; r = r || await resource('/drafts');
      if (destroyed || epoch !== draftEpoch || !r.ok || !r.body || !Array.isArray(r.body.drafts)) return null;
      if (sameStudent(r.body)) return false;
      takeList(r.body); draftAt = draftLoaded.drafts.length ? draftLoaded.drafts[0].draftId : "";
      return true;
    }
    function draftGone() { // deleted somewhere else: what stands on the sheet stays, as a draft that is not saved yet
      var sheet = draftSheet(), edits = draftWork[draftAt] = Object.create(null), id = draftAt;
      sheet.lines.forEach(function (l) { edits[l.key] = {v:l.value,was:""}; });
      sheet.documents.forEach(function (d) { edits[d.name] = {v:d.status,was:""}; });
      Object.keys(draftLoaded.start).forEach(function (k) { if (!edits[k]) edits[k] = {v:"",was:""}; }); // and nothing the student had not put there joins it
      draftLoaded.drafts = draftLoaded.drafts.filter(function (d) { return d.draftId !== id; });
    }
    // The login check a saved detail gets, before anything is read or saved for "the student": another one may have signed in on the site meanwhile.
    // Answers like resource(); null when the owner changed and all of it was cleared. A list that could not be read says nothing about the login.
    async function draftOwner() {
      if (!signedPortal() || (!direct && !selectedThread)) return {ok:true}; // the token names its student with no chat too; a site's own route answers for the login it has
      var thread = selectedThread, r;
      if (direct) { try { await direct.tokens.renew(); return destroyed ? null : {ok:true}; } catch (err) { r = {ok:false,status:err && err.signedOut ? 401 : 0}; } }
      else r = await cachedGet('/threads', true);
      if (destroyed) return null;
      var listed = r.ok && r.body && Array.isArray(r.body.threads);
      if (listed && r.body.threads.some(function (t) { return t && t.threadId === thread; })) return {ok:true};
      return draftDenied(listed ? {status:403} : r) ? null : {ok:false,status:r.ok ? 0 : r.status,consent:r.consent};
    }
    function draftDenied(r) {
      if (r.ok || r.consent || (r.status !== 401 && r.status !== 403) || !signedPortal()) return false;
      revokePortal(); return true;
    }
    function draftWhy(r, other) { return r.consent ? CONSENT_TEXT : r.status === 429 ? draftText().busy : r.status === 401 || r.status === 403 ? draftText().signIn : other; }
    function draftForget() { // the student may be another one: no word of the first stays
      draftLoaded = null; draftForm = null; draftFailed = draftAt = draftSent = draftMark = ""; draftWork = Object.create(null); draftFresh = draftAsking = draftOlder = draftHold = false; draftBad = [];
    }
    function draftReset() {
      ++draftEpoch; draftForget(); draftBusy = false; draftNext = null;
      draftListeners.splice(0).forEach(function (off) { off(); }); draftCtl = {};
      if (draftBody) { draftBody.textContent = ""; draftSay(""); }
      setSheets(chatsOpen, memOpen);
    }
    // want: the draft to show. asked: the student opened it, so a failure is said; else a quiet look after a reply about the draft.
    async function loadDraft(want, asked) {
      if (destroyed || !draftOpen) return false;
      if (draftBusy) { draftNext = {want:want}; return false; }
      var epoch = ++draftEpoch;
      if (asked) { draftFailed = ""; draftHold = !direct && !!draftLoaded; drawDraft(); }
      var r = await draftOwner();
      if (r && r.ok && epoch === draftEpoch) r = await resource('/drafts');
      if (!r || destroyed || epoch !== draftEpoch || draftDenied(r)) return false;
      if (!r.ok || !r.body || !Array.isArray(r.body.drafts)) {
        if (!draftLoaded || draftHold) { draftFailed = draftWhy(r, draftText().failed); drawDraft(); } else if (asked) draftSay(draftWhy(r, draftText().failed));
        return false;
      }
      var same = sameStudent(r.body), before = same ? draftNow() : null;
      if (!same) draftSay(Object.keys(draftWork).some(draftEdited) ? draftText().otherLogin : "");
      else if (before && draftEdited(draftAt) && !r.body.drafts.some(function (d) { return d && d.draftId === draftAt; })) { draftGone(); draftSay(draftText().gone); }
      takeList(r.body);
      var list = draftLoaded.drafts;
      if (want && draftById(want)) { draftAt = want; draftFresh = false; }
      else if (!draftNow() && !draftEdited(draftAt) && !draftFresh) draftAt = list.length ? list[0].draftId : "";
      settleDraft(false);
      var now = draftNow();
      if (before && now && (before.draftId !== now.draftId || before.revision !== now.revision)) draftSay(""); // "Saved, version 3" is not true of version 4
      drawDraft();
      return true;
    }
    async function pickDraft(id) {
      if (draftBusy) return;
      var epoch = ++draftEpoch;
      draftAt = id; draftFresh = !id; draftBad = []; draftAsking = draftOlder = false; settleDraft(false); draftSay(""); drawDraft(); draftBox.scrollTop = 0;
      if (!draftNow()) return;
      var r = await draftOwner();
      if (r && r.ok && epoch === draftEpoch) r = await resource('/drafts/' + encodeURIComponent(id));
      if (!r || destroyed || epoch !== draftEpoch || draftDenied(r)) return;
      var d = r.ok && r.body && cleanDraft(r.body.draft);
      if (d && d.draftId === id) draftLoaded.drafts = draftLoaded.drafts.map(function (x) { return x.draftId === id ? d : x; });
      else if (r.status === 404) {
        var other = await otherLogin();
        if (destroyed || epoch !== draftEpoch) return;
        if (!other) draftGone();
        draftSay(other ? draftText().otherLogin : draftText().gone);
      } else return; // the copy from the list stays; a save is still checked against the server's version
      settleDraft(false); drawDraft();
    }
    // One write at a time. work() answers {says, done}, or like resource() when it failed; other: the line for a failure with no words of its own.
    async function draftWrite(says, other, back, work) {
      if (destroyed || draftBusy || !draftLoaded) return false;
      var epoch = ++draftEpoch, act = shadow.activeElement;
      draftBad = []; draftBusy = true; draftSay(says); draftControls();
      var r = await draftOwner();
      if (r && r.ok && epoch === draftEpoch) r = await work();
      if (!r || destroyed || epoch !== draftEpoch || draftDenied(r)) return false;
      draftBusy = false; draftSay(r.says || draftWhy(r, other)); drawDraft();
      if (act && !shadow.activeElement) { var to = draftCtl[back] || (act === draftSave ? draftSave : draftTitle); if (to && to.focus) to.focus(); } // a control that was switched off lost the focus
      if (draftNext) { var next = draftNext; draftNext = null; loadDraft(next.want, false); }
      return !!r.done;
    }
    function saveDraft() {
      var T = draftText(), now = draftNow(), sheet = draftSheet();
      if (draftBusy || !draftLoaded) return;
      if (now ? !draftEdited(draftAt) : !sheet.lines.length && !sheet.documents.length) { draftSay(now ? fillIn(T.same, {n:now.revision}) : T.nothing); return; }
      return draftWrite(T.saving, T.notSaved, "", async function () {
        var epoch = draftEpoch, r;
        if (!now && draftSent) { // the answer to the first save was lost: look whether that draft is there before a second one is made
          r = await resource('/drafts');
          if (epoch !== draftEpoch || !r.ok || !r.body || !Array.isArray(r.body.drafts)) return r;
          if (await otherLogin(r)) return {says:T.otherLogin};
          var twin = r.body.drafts.filter(function (d) { return d && !draftById(d.draftId) && sentSheet(d) === draftSent; }).map(cleanDraft)[0];
          if (twin) { takeDraft(twin); settleDraft(true); now = twin; draftSent = ""; if (!draftEdited(draftAt)) return savedDraft(); }
        }
        if (!draftMark && !direct) return {status:0}; // nobody could say whose words these are
        var body = now ? {draftId:now.draftId,revision:now.revision,lines:sheet.lines,documents:sheet.documents} : {revision:0,lines:sheet.lines,documents:sheet.documents};
        if (draftMark) body.owner = draftMark;
        r = await resource('/drafts','POST',body);
        if (epoch !== draftEpoch) return r;
        if (!now) draftSent = !r.ok && (r.status === 0 || r.status >= 500) ? sentSheet(sheet) : "";
        var why = r.body && r.body.error, d = cleanDraft(r.body && r.body.draft);
        if (r.ok && d) { takeDraft(d); settleDraft(true); return savedDraft(); }
        if (r.ok) return {status:0};
        if (why === "helpline") { addHelpline(typeof r.body.message === "string" ? r.body.message : ""); draftBtn.focus(); return {says:T.helped}; }
        if (why === "another_student") {
          var other = await otherLogin();
          if (epoch !== draftEpoch) return r;
          if (other === null) { draftForget(); draftFailed = T.failed; }
          return {says:other === false ? T.notSaved : T.otherLogin};
        }
        if (d && d.draftId !== draftAt && (why === "same_target" || why === "changed_elsewhere")) { listDraft(d); return {says:T.twin}; } // both keep their own words
        if (why === "changed_elsewhere" && d) { takeDraft(d); settleDraft(false); return draftEdited(draftAt) ? {says:T.changed} : savedDraft(); } // the second: this very save had arrived before
        if (r.status === 404 && now) { draftGone(); return {says:T.gone}; }
        if (why === "not_kept_here" && Array.isArray(r.body.keys)) { draftBad = r.body.keys; return {says:T.personal}; }
        if (why === "draft_limit" || why === "memory_off") return {says:why === "memory_off" ? T.off : fillIn(T.full, {max:DRAFTS_MAX})};
        return r;
      });
    }
    function savedDraft() { return {done:true,says:fillIn(draftText().saved, {n:draftNow().revision})}; }
    function sentSheet(s) { return JSON.stringify([(s.lines || []).map(function (l) { return [l.key,plainText(l.value)]; }), (s.documents || []).map(function (d) { return [d.name,d.status]; })]); }
    function bringBack(version) {
      var T = draftText(), now = draftNow();
      if (draftBusy || !now) return;
      if (draftEdited(draftAt)) { draftSay(T.editsFirst); return; }
      return draftWrite(T.saving, T.backFailed, "older", async function () {
        var epoch = draftEpoch, r = await resource('/drafts/' + encodeURIComponent(now.draftId) + '/restore', 'POST', {revision:now.revision,version:version});
        if (epoch !== draftEpoch) return r;
        var d = cleanDraft(r.body && r.body.draft);
        if (d) takeDraft(d);
        if (d && !r.ok) return {says:T.backMoved};
        return r.ok && d ? {done:true,says:fillIn(T.backDone, {from:version,n:d.revision})} : r.body && r.body.error === "memory_off" ? {says:T.off} : r;
      });
    }
    function deleteDraft() {
      var T = draftText(), now = draftNow();
      if (draftBusy || !now) return;
      return draftWrite("", T.delFailed, "", async function () {
        var epoch = draftEpoch, r = await resource('/drafts/' + encodeURIComponent(now.draftId) + '/delete', 'POST', {});
        if (epoch !== draftEpoch) return r;
        if (!r.ok && r.status !== 404) return r;
        if (r.status === 404 && await otherLogin()) return {says:T.otherLogin};
        if (epoch !== draftEpoch) return r;
        delete draftWork[now.draftId]; draftAsking = draftOlder = false;
        draftLoaded.drafts = draftLoaded.drafts.filter(function (d) { return d.draftId !== now.draftId; });
        draftAt = draftLoaded.drafts.length ? draftLoaded.drafts[0].draftId : "";
        return {done:true,says:T.deleted};
      });
    }
    // 28 Dec (unit "form"): the draft by section of the UTS form. Read only: the server maps it, nothing is saved or sent from here.
    async function openUtsForm() {
      var id = draftAt, epoch = draftEpoch; if (!id) return;
      draftForm = {id:id,state:"loading",view:null,copy:""}; drawDraft(); if (draftTitle) draftTitle.focus();
      var r = await resource('/drafts/' + encodeURIComponent(id)); // the read of one draft also carries utsForm
      if (destroyed || epoch !== draftEpoch || !draftForm || draftForm.id !== id) return;
      var u = r.ok && r.body ? r.body.utsForm : null;
      if (u && (u.mapped === true || u.mapped === false) && u.form) { draftForm.state = "ready"; draftForm.view = u; } else draftForm.state = r.ok && r.body && r.body.draft ? "unavailable" : "failed"; // a draft sent without the view is not a failed read
      drawDraft(); if (draftTitle) draftTitle.focus();
    }
    function drawUtsForm(put, button) {
      var lang = draftLang(), F = FORM_TEXT[lang], v = draftForm.view;
      draftTitle.textContent = F.title; draftBox.setAttribute("aria-label", F.title);
      button(draftBody, "formback", F.back, function () { draftForm = null; drawDraft(); if (draftTitle) draftTitle.focus(); });
      if (draftForm.state === "loading") { put(draftBody, "p", "", F.loading); return; }
      if (draftForm.state === "unavailable") { put(draftBody, "p", "", F.notYet); return; }
      if (draftForm.state === "failed" || !v) { put(draftBody, "p", "", F.failed); button(draftBody, "formagain", F.again, function () { openUtsForm(); }); return; }
      if (!v.mapped) { put(draftBody, "p", "dbad", v.message ? (v.message[lang] || v.message.en) : F.notYet); return; }
      var c = v.counts || {};
      put(draftBody, "p", "dcount", fillIn(F.count, {filled:c.filled,total:c.total,check:c.check,missing:c.missing,yours:c.yours}));
      var link = put(draftBody, "p", "dsmall");
      var formUrl = httpUrl(v.form.formUrl); // only the university's own site is ever linked as the official form
      if (formUrl && formUrl.protocol === "https:" && formUrl.hostname === "www.uts.edu.au" && !formUrl.port && !formUrl.username && !formUrl.password) {
        var a = put(link, "a", "", F.official + " (" + v.form.version + ")"); a.href = formUrl.href; a.target = "_blank"; a.rel = "noopener noreferrer";
      }
      put(draftBody, "p", "dsmall", F.safe);
      v.sections.forEach(function (s) {
        var part = put(draftBody, "div", "dsec"); put(part, "strong", "", s.part + ". " + (s.label[lang] || s.label.en));
        s.fields.forEach(function (x) {
          var row = put(part, "div", "dline"); put(row, "span", x.status === "filled" ? "dtag" : "dtag flag", (F.status[x.status] || x.status) + (x.from ? " \u00b7 " + F.from[x.from] : "") + ": " + (x.label[lang] || x.label.en));
          if (x.value) put(row, "p", "", x.value);
          if (x.own) put(row, "p", "dsmall", fillIn(F.own, {v:x.own}));
          if (x.note) put(row, "p", "dsmall", x.note[lang] || x.note.en);
        });
        if (s.documents.length) put(part, "p", "dsmall", F.papers + ": " + s.documents.map(function (d) { return (DRAFT_DOCS.indexOf(d.name) >= 0 ? DRAFT_TEXT[lang].docs[DRAFT_DOCS.indexOf(d.name)] : d.name) + " " + (F.docs[d.status] || d.status); }).join(", "));
        var text = s.fields.filter(function (x) { return (x.status === "filled" || x.status === "check") && x.value; }).map(function (x) { return (x.label[lang] || x.label.en) + ": " + x.value; }).join("\n");
        var cb = button(part, "copy-" + s.id, F.copy, function () { copySection(s.id, text); }); cb.setAttribute("aria-label", F.copy + ": " + (s.label[lang] || s.label.en));
        if (draftForm.copy === s.id) {
          if (!text) put(part, "p", "dsmall", F.none);
          else if (draftForm.copied) put(part, "p", "dsmall", F.copied);
          else { put(part, "p", "dsmall", F.copyHere); var ta = put(part, "textarea", ""); ta.readOnly = true; ta.value = text; ta.rows = 3; }
        }
      });
    }
    async function copySection(id, text) {
      var ok = false; draftForm.copy = id; draftForm.copied = false;
      try { if (text && typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
      if (destroyed || !draftForm) return;
      draftForm.copied = ok; drawDraft();
    }
    function draftControls() { // off while a write is on its way; the lines stay open for typing
      if (draftSave) { draftSave.disabled = draftBusy; draftSave.textContent = draftText().save; }
      Object.keys(draftCtl).forEach(function (k) { var n = draftCtl[k]; if (n.tagName === "BUTTON" || n.tagName === "SELECT") n.disabled = draftBusy; });
    }
    function draftWhen(iso) { // the student's own clock
      var d = new Date(iso);
      function two(n) { return (n < 10 ? "0" : "") + n; }
      return isNaN(d.getTime()) ? "" : " · " + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes());
    }
    function draftName(id) {
      var T = draftText(), d = draftById(id), edits = draftWork[id] || {}, held = d ? d.sheet : draftLoaded.start;
      var name = ["course", "university"].map(function (k) { return edits[k] ? edits[k].v.trim() : held[k] ? held[k].v : ""; }).filter(Boolean).join(", ").slice(0, 60);
      return d ? (name || T.unnamed) + " · " + fillIn(T.version, {n:d.revision}) + draftWhen(d.updatedAt) : (name ? name + " · " : "") + T.freshName;
    }
    function drawDraft() {
      if (!draftBox || destroyed) return;
      var T = draftText(), act = shadow.activeElement, kept = "", caret = null, top = draftBox.scrollTop, now = draftNow(), canEdit = !!draftLoaded && draftLoaded.enabled;
      if (draftForm && (!now || draftForm.id !== draftAt)) draftForm = null; // another draft, or none: back to the sheet
      if (!draftBody) {
        draftTitle = el(doc, "strong", ""); draftTitle.setAttribute("tabindex", "-1");
        draftBody = el(doc, "div", "dbody"); draftBar = el(doc, "div", "dbar"); draftSave = el(doc, "button", "dsave"); draftSave.type = "button";
        draftNote = el(doc, "p", "dnote"); draftNote.setAttribute("role", "status"); draftNote.setAttribute("aria-live", "polite");
        draftBar.appendChild(draftNote); [draftTitle, draftBody, draftBar].forEach(function (n) { draftBox.appendChild(n); });
        listen(draftSave, "click", function () { saveDraft(); });
      }
      Object.keys(draftCtl).forEach(function (k) { if (act && draftCtl[k] === act) { kept = k; try { caret = [act.selectionStart, act.selectionEnd]; } catch (e) { /* not a text box */ } } });
      draftListeners.splice(0).forEach(function (off) { off(); }); draftCtl = {};
      draftBox.setAttribute("lang", draftLang()); draftBox.setAttribute("aria-label", T.title); draftTitle.textContent = T.title; draftBody.textContent = "";
      draftBar.hidden = !draftLoaded || draftHold || (!canEdit && !now) || !!draftForm;
      if (canEdit && !draftSave.parentNode) draftBar.insertBefore(draftSave, draftNote); else if (!canEdit && draftSave.parentNode) draftBar.removeChild(draftSave);
      function put(parent, tag, cls, text) { var n = el(doc, tag, cls, text); parent.appendChild(n); return n; }
      function button(parent, name, text, fn) { var b = put(parent, "button", "", text); b.type = "button"; draftCtl[name] = b; listen(b, "click", fn, draftListeners); return b; }
      if (!draftLoaded || draftHold) {
        put(draftBody, "p", "", draftFailed || T.loading);
        if (draftFailed) button(draftBody, "again", T.again, function () { loadDraft("", true); });
      } else if (!canEdit && !now) put(draftBody, "p", "", T.off);
      else if (draftForm) drawUtsForm(put, button);
      else {
        put(draftBody, "p", "", T.about); put(draftBody, "p", "dsmall", T.form);
        if (!canEdit) put(draftBody, "p", "", T.off);
        var ids = draftLoaded.drafts.map(function (d) { return d.draftId; }), pickRow = put(draftBody, "div", "drow");
        Object.keys(draftWork).concat(draftAt).forEach(function (id) { if (ids.indexOf(id) < 0 && (id === draftAt || draftEdited(id))) ids.push(id); });
        if (draftLoaded.drafts.length) {
          var pick = put(pickRow, "select", ""); pick.setAttribute("aria-label", T.pick); draftCtl.pick = pick;
          ids.forEach(function (id) { put(pick, "option", "", draftName(id)).value = id; });
          pick.value = draftAt; listen(pick, "change", function () { pickDraft(pick.value); }, draftListeners);
          if (canEdit && now && draftLoaded.drafts.length < DRAFTS_MAX) button(pickRow, "fresh", T.fresh, function () { pickDraft(""); var f = draftCtl.course; if (f && f.focus) f.focus(); });
        } else put(pickRow, "p", "", T.freshName);
        var count = put(draftBody, "p", "dcount"), undo = null;
        var tally = function () {
          var core = DRAFT_ROWS.filter(function (r) { return r[2]; });
          count.textContent = fillIn(T.count, {filled:core.filter(function (r) { return draftValue(r[0]); }).length,total:core.length});
          if (undo) undo.hidden = !draftEdited(draftAt);
        };
        DRAFT_ROWS.forEach(function (r, i) {
          var key = r[0], first = draftRow(key), wide = r[1] > 300, line = put(draftBody, "div", "dline"), label = put(line, "label", "", T.rows[i]), tag = put(line, "span"), f = put(line, wide ? "textarea" : "input");
          f.id = "vc-d-" + key; tag.id = f.id + "-n"; label.setAttribute("for", f.id); f.setAttribute("aria-describedby", tag.id); f.setAttribute("autocomplete", "off");
          if (wide) f.rows = r[1] > 600 ? 4 : 2; else f.type = "text";
          f.maxLength = r[1]; f.value = first.edit ? first.edit.v : first.had; f.readOnly = !canEdit; draftCtl[key] = f;
          var mark = function () {
            var row = draftRow(key), gap = !row.edit && !row.had && r[2];
            tag.className = gap ? "dtag flag" : "dtag";
            tag.textContent = row.edit ? T.edited : row.had ? (row.from === "saved" ? T.fromSaved : row.from === "chat" ? T.fromChat : T.fromTyped) : gap ? T.missing : T.optional;
          };
          mark();
          if (now && first.edit && first.had !== first.edit.was) put(line, "p", "dsmall", fillIn(T.theirs, {value:first.had || T.missing}));
          var bad = null;
          if (draftBad.indexOf(key) >= 0) { bad = put(line, "p", "dbad", T.personalLine); bad.id = f.id + "-b"; f.setAttribute("aria-invalid", "true"); f.setAttribute("aria-describedby", tag.id + " " + bad.id); }
          listen(f, "input", function () { if (!canEdit) return; draftEdit(key, plainText(f.value)); if (bad) { bad.hidden = true; f.setAttribute("aria-invalid", "false"); } mark(); tally(); }, draftListeners);
        });
        put(draftBody, "strong", "", T.papers); put(draftBody, "p", "dsmall", T.papersNote);
        DRAFT_DOCS.forEach(function (key, i) {
          var line = put(draftBody, "div", "ddoc"), tb = tickBox("", T.docs[i]), f = tb.box, label = line.appendChild(tb.label), tag = put(line, "span");
          f.id = "vc-d-" + key; tag.id = f.id + "-n"; label.setAttribute("for", f.id); f.setAttribute("aria-describedby", tag.id); f.checked = draftValue(key) === "ready"; f.disabled = !canEdit; draftCtl[key] = f;
          var mark = function () { var v = draftValue(key); tag.className = v === "missing" ? "dtag flag" : "dtag"; tag.textContent = (v === "ready" ? T.ready : v === "missing" ? T.missing : T.unmarked) + (draftRow(key).edit ? " · " + T.edited : ""); };
          mark(); listen(f, "change", function () { draftEdit(key, f.checked ? "ready" : "missing"); mark(); tally(); }, draftListeners);
        });
        var acts = put(draftBody, "div", "drow");
        if (canEdit) undo = button(acts, "undo", T.undo, function () { delete draftWork[draftAt]; draftBad = []; draftSay(""); drawDraft(); draftTitle.focus(); });
        tally();
        if (now) button(acts, "utsform", FORM_TEXT[draftLang()].open, function () { openUtsForm(); }); // 28 Dec
        if (now && canEdit) {
          var older = button(acts, "older", T.versions, function () { draftOlder = !draftOlder; drawDraft(); }); older.setAttribute("aria-expanded", draftOlder ? "true" : "false");
          var box = put(draftBody, "div", "dvers"), earlier = now.versions.filter(function (v) { return v.version !== now.revision; }); box.id = "vc-draft-versions"; box.hidden = !draftOlder; older.setAttribute("aria-controls", box.id);
          if (draftOlder && !earlier.length) put(box, "p", "", T.noVersions);
          if (draftOlder) earlier.forEach(function (v) {
            var row = put(box, "div", "drow"), name = fillIn(T.version, {n:v.version}); put(row, "span", "", name + draftWhen(v.savedAt));
            button(row, "back" + v.version, T.back, function () { bringBack(v.version); }).setAttribute("aria-label", T.back + ": " + name);
          });
        }
        if (now && !draftAsking) button(acts, "del", T.del, function () { draftAsking = true; drawDraft(); if (draftCtl.keep.focus) draftCtl.keep.focus(); });
        if (now && draftAsking) {
          var sure = put(draftBody, "div", "dsure"); put(sure, "p", "", T.delAsk);
          button(sure, "yes", T.delYes, function () { deleteDraft(); });
          button(sure, "keep", T.delNo, function () { draftAsking = false; drawDraft(); if (draftCtl.del.focus) draftCtl.del.focus(); });
        }
      }
      draftControls(); draftBox.scrollTop = top;
      if (kept && draftCtl[kept]) { draftCtl[kept].focus({preventScroll:true}); if (caret) { try { draftCtl[kept].setSelectionRange(caret[0], caret[1]); } catch (e) { /* not a text box */ } } }
    }
    // 27 Dec (S-25): the header stays in the language of the page, as its other buttons do; the sheet itself follows the chat.
    function nameDraft() { var lang = isHindi(pageLang(doc)) ? "hi" : "en", T = DRAFT_TEXT[lang]; draftBtn.setAttribute("aria-label", T.title); draftBtn.setAttribute("title", T.title); draftBtn.setAttribute("lang", lang); }
    // The live reply about the draft opens it; an open sheet follows what the chat has just saved.
    function offerDraft(bubbleEl, about) {
      var id = about && validId(about.draftId) ? about.draftId : "", row = el(doc, "div", "pagebtns"), b = el(doc, "button", "uibtn", draftText().open);
      b.type = "button"; b.setAttribute("lang", draftLang());
      listen(b, "click", function () { if (destroyed) return; setSheets(false, false, true); loadDraft(id, true); if (draftTitle) draftTitle.focus(); });
      row.appendChild(b); bubbleEl.appendChild(row);
      if (id && about.form === "uts") { // 28 Dec: the reply was about the UTS form: its button opens the draft and the form view
        var fb = el(doc, "button", "uibtn", FORM_TEXT[draftLang()].open); fb.type = "button"; fb.setAttribute("lang", draftLang());
        listen(fb, "click", async function () { if (destroyed) return; setSheets(false, false, true); await loadDraft(id, true); if (!destroyed && draftAt === id) openUtsForm(); });
        row.appendChild(fb);
      }
      if (draftOpen) loadDraft("", false);
    }
    // 30 Dec (w14): after the server confirmed a save, one line with the label and the value only, as the API's own "Saved. {label}: {value}." says it.
    function savedAs(choice) {
      var key = choice.key || (choice.shown && choice.shown.key), v = typeof choice.value === 'string' ? choice.value.trim() : '', cut = Array.from(v);
      return key && v ? ' ' + factName(key) + ': ' + (cut.length > 120 ? cut.slice(0, 120).join('') + '\u2026' : v) + (/[.!?\u0964\u2026]$/.test(v) || cut.length > 120 ? '' : ui() === CHROME_TEXT.hi ? '\u0964' : '.') : '';
    }
    async function decideMemory(choice, action) {
      if (destroyed || busy || !choice || typeof choice.threadId !== 'string' || !validId(choice.threadId) || !selectedThread) return false;
      var thread = selectedThread;
      setBusy(true); if (voiceCtl) voiceCtl.stop();
      if (signedPortal() && !await prepareIdleChat(input.value.trim(),choice)) {
        if (!destroyed) setBusy(false);
        return false;
      }
      var body = {action:action,threadId:choice.threadId}; // 29 Dec: the chat that proposed it (this chat for most)
      if (action !== 'erase') body.value = choice.value;
      if (choice.candidateId) { body.candidateId = choice.candidateId; body.expectedVersion = choice.expectedVersion; }
      var r = await resource('/profile/facts/' + encodeURIComponent(choice.factId) + '/decision', 'POST', body);
      if (destroyed || thread !== selectedThread) return false;
      pendingChoice = null;
      if (checkingPortal && (r.status===401 || r.status===403)) { revokePortal(); setBusy(false); return false; }
      var refreshed = await refreshProfile();
      if (destroyed) return false;
      if (checkingPortal && !refreshed) { revokePortal(); setBusy(false); return false; }
      setBusy(false);
      if (r.consent) {
        showConsentNote(); // the note, not "Memory could not be updated": retrying cannot fix a missing consent
      } else if (r.status === 409) {
        status.textContent = ui().memChanged;
      } else if (!r.ok) status.textContent = ui().memFail;
      else {
        var readBack = action === 'reject' ? ui().rejected : action === 'erase' ? ui().forgotten : ui().updated + savedAs(choice); // 28 Dec (S-29): says what is now saved
        add('note', readBack);
        if (memOpen) status.textContent = readBack; // 29 Dec: with the memory sheet open the log is covered, so the same line shows on the status line too
      }
      return r.ok;
    }
    function showReadOnlyChat(site, refused) {
      clearEvidence();
      readOnlyChat = true;
      pendingTurn = null; pendingChoice = null; ++profileEpoch;
      if (mode === 'voice') setMode('chat');
      memoryListeners.splice(0).forEach(function (off) { off(); });
      memory.textContent = ''; memory.appendChild(factsSheet("Open a local chat to review memory."));
      var original = site === 'Vidysea' || site === 'PathLynks' ? site : 'the site where you started it';
      add('note', (refused ? 'Your message was not sent. ' : '') + 'Continue this conversation on ' + original + '. Choose New chat to start a separate conversation here.');
    }

    // SSO currently delivers a landing page without a verified destination.
    // Only fixed local shortcuts are offered. No referrer, token or old turn
    // is used as identity or permission, and no personal fact changes sites.
    var landingMenu;
    function removeLanding() {
      if (landingMenu && landingMenu.parentNode) landingMenu.parentNode.removeChild(landingMenu);
      landingMenu=null;
    }
    // G6 part 2B (15 Dec): after a switch from PathLynks, one fixed line and one button. The search opens only on the press,
    // only on this Vidysea origin, and only for a path of the closed shape; the label is shown as text, never as markup.
    var arrivalSearch=null, arrivalReady=false, arrivalOffered=false; // one card per page load
    var openedAt=""; // the chat as the start left it
    // 22 Dec: the newest chat is the PathLynks one and can only be read here. 30 Dec (S-27): a talk the student pressed the switch in goes on in a new chat too, not
    // under an old one about something else; that one stays in the list. Never after a crisis line in the newest chat.
    function arrivalNeedsChat() {
      return sideBySide && !!arrivalSearch && (readOnlyChat || (arrivalSearch.talk && arrivalSearch.pressed && hist.some(function (row) { return row.cls === "me"; }))) && !crisisNewest();
    }
    function arrivalNote(a) {
      if (!a || typeof a!=="object" || typeof a.label!=="string" || typeof a.path!=="string") return null;
      if (!/^[A-Za-z][A-Za-z0-9 .&'()-]{0,159}$/.test(a.label) || !SITE_SEARCH_PATH_RE.test(a.path)) return null;
      return {label:a.label,path:a.path,armed:a.armed===true && a.talk!==true,talk:a.talk===true,pressed:a.armed===true};
    }
    // 22 Dec: the student pressed the switch on PathLynks for exactly this search, so it opens by itself, with one line. The same move and the
    // same watch as a search opened from a question.
    function openArrival(note) {
      var line=sideText().arrival+note.label, node=add("note",line);
      moveToSearch({url:portalPages[1].origin+note.path,label:note.label,said:line},node,false);
      if (panel.hidden && nudge) showOpenedNote(line);
    }
    function offerArrival(replace) {
      var vy=portalPages[1], note=arrivalSearch;
      if (!note || arrivalOffered || !auth || !authValid || dead || destroyed || pendingTurn || readOnlyChat || listConsent || consentNeeded ||
          !win.location || pageOrigin!==vy.origin) return false;
      if (crisisNewest()) return false; // never under a crisis reply
      if (landingMenu && !replace) return false;
      if (landingMenu) removeLanding(); // a later note takes the welcome menu's place, only once every guard has passed
      arrivalSearch=null; arrivalOffered=true;
      if (note.armed && sideBySide && !pageInUse() && !mustAsk()) { openArrival(note); return true; }
      var card=el(doc,"div","uicard"), words=sideText(), about=note.talk?words.talked.replace("{what}",function(){return note.label;}):"You asked on PathLynks about "+note.label+".";
      card.appendChild(el(doc,"p","uitext",about));
      if (note.talk) {
        var on=el(doc,"button","pagebtn",words.goOn);
        on.type="button";
        on.addEventListener("click",function(){
          if (busy || pendingTurn || dead || destroyed || !authValid || readOnlyChat || landingMenu!==card || !ownsSelectedThread() || input.value.trim()) return;
          removeLanding();
          input.value=words.goOnAsk.replace("{what}",function(){return note.label;});
          submitAuthenticated(true);
        });
        card.appendChild(on);
      }
      var btn=el(doc,"button","pagebtn","Open university search"), pressed=false;
      btn.type="button";
      btn.addEventListener("click",function(){
        if (pressed || destroyed || dead || !authValid || landingMenu!==card || pageOrigin!==win.location.origin) return;
        pressed=true;
        try { win.location.assign(vy.origin+note.path); } catch (ignore) {}
        removeLanding();
      });
      card.appendChild(btn);
      landingMenu=card;
      log.insertBefore(card,typing);
      log.scrollTop=log.scrollHeight;
      // The student pressed the switch, so the chat comes along; without a press, or over typed work, only the line shows.
      if (note.talk && panel.hidden) { if (note.pressed && !pageInUse()) { if (narrow()) showOpenedNote(about); else reveal(false); } else if (nudge) showOpenedNote(about); }
      return true;
    }
    function offerLanding() {
      if (landingMenu || !auth || !authValid || dead || destroyed || readOnlyChat ||
          listConsent || consentNeeded || pendingTurn || !ownsSelectedThread() || !win.location) return;
      var pl=portalPages[0],vy=portalPages[1],isPl=pageOrigin===pl.origin;
      var landing={origin:isPl?pl.origin:vy.origin,path:isPl?"/dashboard":"/student/journey-details"};
      if (pageOrigin!==landing.origin || !portalHere(landing)) return;
      var latest=hist[hist.length-1];
      if (latest && (latest.cls==="crisis" || /14416|Tele-MANAS/i.test(latest.text))) return;
      var menu=el(doc,"div","uicard"), prompt=el(doc,"p","uitext","Where would you like to go on "+(isPl?"PathLynks":"Vidysea")+"?");
      var id=selectedThread,epoch=threadEpoch,pressing=false;
      menu.appendChild(prompt);
      var choices=isPl?[["Open assessments",pl],["Open Subject Selection","Open my Subject Selection."],
        ["Check next activity","What is my next activity on PathLynks?"]].concat(sideBySide?[["Add my Vidysea shortlist here","Add my Vidysea shortlist here"]]:[]):
        [["Open shortlist",vy],["Open applications","/student/journey-details?section=applications"],
         ["Open journey maps","/student/journey-details?section=journey"]];
      choices.forEach(function(choice) {
        var btn=el(doc,"button","pagebtn",choice[0]);
        btn.type="button";
        btn.addEventListener("click",async function(){
          var v=scopeVersion;
          function current() {
            return landingMenu===menu && menu.parentNode===log && !busy && !pendingTurn && !destroyed &&
              !dead && authValid && !panel.hidden && !doc.hidden && !readOnlyChat && !consentNeeded &&
              !listConsent && !waitTimer && epoch===threadEpoch && v===scopeVersion &&
              selectedThread===id && ownsSelectedThread() && portalHere(landing);
          }
          if (pressing || !current()) return;
          pressing=true;
          try {
            if (journeyDraft()) {prompt.textContent="Finish your draft before leaving this page.";return;}
            if (!await refreshProfile() || !current() || !await refreshThreads() || !current() || journeyDraft()) {
              prompt.textContent="Check your account and drafts before continuing.";return;
            }
            var dest=choice[1];
            if (dest===pl || dest===vy) {
              if(openPortal(dest,menu)) removeLanding();
            } else if (isPl) {
              input.value=dest;
              await submitAuthenticated(true);
            } else {
              win.location.assign(vy.origin+dest);
              removeLanding();
            }
          } catch (ignore) {prompt.textContent="Open this section from the portal menu.";}
          finally {pressing=false;}
        });
        menu.appendChild(btn);
      });
      landingMenu=menu;
      log.insertBefore(menu,typing);
      log.scrollTop=log.scrollHeight;
    }
    // 14 Dec: a reloaded records answer is stored as one neutral line (rows are never stored), which read as "ask again" and looked like missing
    // data. Each such turn that is still showing the stored line gets a short fixed line in the student's script and a button that sends the
    // same question again (a fresh live read; nothing is replayed on load).
    var LIVE_LINES={
      en:{shortlist:"Your shortlist is read live from your account.",categories:"Your career categories are read live from your account.",records:"Your records are read live from your account.",again:"Show again"},
      "hi-Latn":{shortlist:"Aapki shortlist aapke account se live padhi jaati hai.",categories:"Aapki career categories aapke account se live padhi jaati hain.",records:"Aapke records aapke account se live padhe jaate hain.",again:"Phir dikhao"},
      hi:{shortlist:"\u0906\u092a\u0915\u0940 \u0936\u0949\u0930\u094d\u091f\u0932\u093f\u0938\u094d\u091f \u0906\u092a\u0915\u0947 \u0916\u093e\u0924\u0947 \u0938\u0947 \u0932\u093e\u0907\u0935 \u092a\u0922\u093c\u0940 \u091c\u093e\u0924\u0940 \u0939\u0948\u0964",
        categories:"\u0906\u092a\u0915\u0940 \u0915\u0930\u093f\u092f\u0930 \u0915\u0948\u091f\u0947\u0917\u0930\u0940 \u0906\u092a\u0915\u0947 \u0916\u093e\u0924\u0947 \u0938\u0947 \u0932\u093e\u0907\u0935 \u092a\u0922\u093c\u0940 \u091c\u093e\u0924\u0940 \u0939\u0948\u0902\u0964",
        records:"\u0906\u092a\u0915\u0947 \u0930\u093f\u0915\u0949\u0930\u094d\u0921 \u0906\u092a\u0915\u0947 \u0916\u093e\u0924\u0947 \u0938\u0947 \u0932\u093e\u0907\u0935 \u092a\u0922\u093c\u0947 \u091c\u093e\u0924\u0947 \u0939\u0948\u0902\u0964",
        again:"\u092b\u093f\u0930 \u0926\u093f\u0916\u093e\u090f\u0901"}
    };
    function replayRecordButtons() {
      if (!auth || !authValid || readOnlyChat || !ownsSelectedThread()) return;
      hist.forEach(function (a,i) {
        var q=hist[i-1];
        if (freshChoice && freshChoice.parentNode===a.node) return; // offerFreshRead already gave this turn its own button
        if (!q || q.cls!=="me" || a.cls!=="bot" || !/^(?:Your portal records|Career categories) are checked live\./.test(a.text) || /14416|Tele-MANAS/i.test(a.text)) return;
        var lang=/[\u0900-\u097f]/.test(q.text)?"hi":/(?:^|[^\p{L}])(?:mujhe|meri|mera|mere|dikhao|batao|kya|hai|hain)(?![\p{L}])/iu.test(q.text)?"hi-Latn":"en";
        var kind=/^Career categories/.test(a.text)?"categories":(/shortlist|\u0936\u0949\u0930\u094d\u091f\u0932\u093f\u0938\u094d\u091f/i.test(q.text)?"shortlist":"records");
        var line=LIVE_LINES[lang][kind], question=q.text;
        a.node.textContent=line;a.text=line;
        var btn=el(doc,"button","pagebtn",LIVE_LINES[lang].again);
        btn.type="button";
        btn.addEventListener("click",async function(){
          if (btn.disabled || busy || pendingTurn || dead || destroyed || !authValid || readOnlyChat || !ownsSelectedThread() || input.value.trim()) return;
          btn.disabled=true;
          try {input.value=question;await submitAuthenticated(true);} finally {btn.disabled=false;}
        });
        a.node.appendChild(btn);
      });
      log.scrollTop=log.scrollHeight;
    }
    var freshChoice;
    function retireFreshChoice() {
      if (freshChoice && freshChoice.parentNode) freshChoice.parentNode.removeChild(freshChoice);
      freshChoice=null;
    }
    // A restored conversation can offer a *new* read. Never run a stored
    // action, reuse saved answer data or send the previous question again.
    function offerFreshRead() {
      if (!auth || !authValid || readOnlyChat || !ownsSelectedThread() || hist.length<2) return;
      var q=hist[hist.length-2], a=hist[hist.length-1];
      if (q.cls!=="me" || a.cls!=="bot" || q.text.length>300 || /14416|Tele-MANAS/i.test(a.text)) return;
      var page, caption, question;
      if (portalHere(portalPages[1]) && (ownShortlistRequest(q.text,true) || requestedPortal(q.text)===portalPages[1]) &&
          (/^Your portal records are checked live\./.test(a.text) ||
           (a.text.indexOf("Shortlisted")>=0 && /(?:shortlist|शॉर्टलिस्ट)/i.test(a.text)))) {
        page=portalPages[1];caption="Check my shortlist";question="Show my shortlisted programmes.";
      } else if (portalHere(portalPages[0])) {
        page=portalPages[0];
        if (ownMatchRequest("categories",q.text) && /^(?:Career categories are checked live\.|I can['’]t verify a ranked list of your career categories yet\.)/.test(a.text)) {
          caption="Check my career categories";question="What are my top 10 career categories?";
        } else if (/^which assessments have i completed,? and how should i use my learning style to study biology$/i.test(plainRequest(q.text)) &&
                   /^(?:Your portal records are checked live\.|I can['\u2019]t verify the names of your completed assessments yet\.)/.test(a.text)) {
          caption="Check my assessments and learning style";
          question="Which assessments have I completed, and how should I use my learning style to study biology?";
        } else if ((/^(?:which assessments have i completed(?:\? name them)?|(?:show(?: me)?|list) my completed assessments)$/.test(plainRequest(q.text)) ||
                    requestedPortal(q.text)===page) && /(?:^Your portal records are checked live\.|Know Yourself|I can['’]t verify the names of your completed assessments)/.test(a.text)) {
          caption="Check my completed assessments";question="Which assessments have I completed? Name them.";
        }
      }
      if (!question) return;
      // A prior unavailable record may have been resolved in the student's
      // browser. Do not present that fallback as a fresh result after reload.
      // Preserve any sources and navigation controls outside the message text.
      var neutral="Check the current "+(page===portalPages[1]?"shortlist on Vidysea.":"results on PathLynks.");
      if (/^(?:I can['\u2019]t (?:read your Vidysea records from the chat yet|verify (?:a ranked list of your career categories|the names of your completed assessments) yet)\.|Your portal records are checked live\.|Career categories are checked live\.)/.test(a.text)) {
        if (a.node.firstChild && a.node.firstChild.nodeType===3) a.node.firstChild.nodeValue=neutral;
        else if (!a.node.firstChild) a.node.textContent=neutral;
        a.text=neutral;
      }
      var thread=selectedThread, epoch=threadEpoch, version;
      var btn=el(doc,"button","pagebtn",caption);
      btn.type="button";
      function current() {
        return !busy && !pendingTurn && !dead && !destroyed && authValid && !panel.hidden && !waitTimer &&
          !readOnlyChat && !listConsent && !consentNeeded && !input.value.trim() && portalHere(page) &&
          epoch===threadEpoch && version===scopeVersion && thread===selectedThread && ownsSelectedThread() &&
          freshChoice===btn && a.node.parentNode && btn.parentNode===a.node;
      }
      btn.addEventListener("click",async function(){
        if (btn.disabled) return;
        version=scopeVersion;
        if (!current()) return;
        btn.disabled=true;
        try {
          if (!await refreshProfile() || !current() || !await refreshThreads() || !current()) return;
          var scope=page===portalPages[1] ? currentShortlistPanel(question) : currentAssessmentPanel(question);
          if (!scope) {btn.textContent="Wait for the page, then try again";return;}
          retireFreshChoice();
          input.value=question;
          await submitAuthenticated(true,true);
        } finally {if(btn.parentNode)btn.disabled=false;}
      });
      retireFreshChoice();freshChoice=btn;
      a.node.appendChild(btn);
      log.scrollTop=log.scrollHeight;
    }
    async function selectThread(id) {
      if (destroyed || busy || !ownedThreads.some(function (t) { return t.threadId === id; })) return false;
      if (signedPortal() && (selectedThread || direct)) {
        setBusy(true);
        if (!await prepareThreadChange() || !ownedThreads.some(function(t){return t.threadId===id;})) {
          if (!destroyed) setBusy(false);
          return false;
        }
      }
      retireFreshChoice();
      if (voiceCtl) voiceCtl.stop();
      var epoch = ++threadEpoch; ++profileEpoch; pendingChoice = null; listCache = {}; // a read started for the thread being left must not answer for the new one
      selectedThread = id; readOnlyChat = false; threadSelect.value = id; pendingTurn = null; input.value = ''; clearHistory();
      memoryListeners.splice(0).forEach(function (off) { off(); }); memory.textContent = ''; memory.appendChild(factsSheet("Not loaded yet."));
      setBusy(true);
      var r = await resource('/threads/' + encodeURIComponent(id));
      if (destroyed || epoch !== threadEpoch) return false;
      otherSiteThread = r.ok && r.body && r.body.threadId === id && r.body.readOnlySite ? id : "";
      if (checkingPortal && !await samePortalOwner(!!(r.body && r.body.readOnlySite))) {
        if (ownerBusy) { ownerBusy=false; busyList=false; selectedThread=''; threadSelect.value=''; if(!destroyed){setBusy(false);add('err',ownerSay());} return false; } // a 429 or no-answer list proves nothing about the login
        revokePortal(); if(!destroyed)setBusy(false); return false;
      }
      if (!r.ok || !r.body || r.body.threadId !== id || !Array.isArray(r.body.turns)) {
        selectedThread = ''; setBusy(false); status.textContent = 'History unavailable. Select a chat to retry.'; setSheets(true, false); return false;
      }
      // SS-1 (5 Dec): keep the NEWEST 200 shown turns. The API returns every turn oldest first, so slicing before the sort drew
      // only the oldest 200 and a long thread reopened without its latest answer.
      r.body.turns.filter(function (t) {
        return t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text &&
          !own(t,"liveRecord") && !own(t,"liveTable") &&
          t.status !== 'pending' && t.publicationState !== 'pending' && t.published !== false;
      }).sort(function (a,b) { return String(a.at).localeCompare(String(b.at)); }).slice(-200).forEach(function (t) {
        storedLoad = true; try {
        if (t.role === 'user') { if (t.text !== OUTCOME_TURN_TEXT) add('me',t.text.slice(0,8000)); } // the chat's own turn about the page is never drawn as the student's
        else showReply(normalizeReply({state:'ok',message:t.text,claims:t.claims,sources:t.sources,profileFactsUsed:t.profileFactsUsed,answerBasis:t.answerBasis}));
        } finally { storedLoad = false; }
      });
      if (r.body.readOnlySite) showReadOnlyChat(r.body.readOnlySite, false);
      else if (await refreshProfile() && !destroyed && epoch===threadEpoch) {
        profileCheckedAt=profileNow();
        offerFreshRead();
        replayRecordButtons();
      } else if (checkingPortal) { revokePortal(); if(!destroyed)setBusy(false); return false; }
      if (destroyed || epoch !== threadEpoch) return false;
      setBusy(false); return true;
    }
    async function newThread() {
      if (destroyed || busy) return false;
      if (voiceCtl) voiceCtl.stop();
      if (signedPortal() && (selectedThread || direct)) {
        setBusy(true);
        if (!await prepareThreadChange()) {
          if (!destroyed) setBusy(false);
          return false;
        }
      }
      var priorDraft = input.value;
      input.value = '';
      setBusy(true);
      var r = await resource('/threads','POST',{});
      if (destroyed) return false;
      if (signedPortal() && (r.status===401 || r.status===403 || r.status===404)) { revokePortal(); setBusy(false); return false; }
      if (!r.ok || !r.body || !validId(r.body.threadId)) { setBusy(false); if (!input.value) input.value = priorDraft; status.textContent = 'Could not start a chat. Please retry.'; setSheets(true, false); return false; }
      var meta = {threadId:r.body.threadId};
      if (!ownedThreads.some(function (t) {return t.threadId===meta.threadId;})) ownedThreads.unshift(meta);
      if (readOnlyChat && !input.value) { input.value = priorDraft; updateCount(); }
      readOnlyChat = false;
      listCache = {}; selectedThread = meta.threadId; ++threadEpoch; pendingTurn = null; pendingChoice = null; clearHistory(); drawThreads();
      if (await refreshProfile()) profileCheckedAt=profileNow();
      else if (checkingPortal) { revokePortal(); if(!destroyed)setBusy(false); return false; }
      if (destroyed) return false;
      setBusy(false); // after the profile read, so a Send pressed meanwhile cannot start a second turn ahead of the one that is waiting for this chat
      return true;
    }
    function signedPortal() {
      return authValid && (pageOrigin===portalPages[0].origin || pageOrigin===portalPages[1].origin);
    }
    async function prepareThreadChange() {
      // No thread can be used for proof after an initial list/history
      // failure. Validate the host login before even creating a new one.
      if (direct && (!selectedThread || !needsPortalCheck())) {
        checkingPortal=true;
        var who = await renewOwner();
        if (who === 'drop' && !destroyed) { lastListStatus = 0; add('err',ownerSay()); return false; }
        if (who !== 'ok') return revokePortal();
        if (destroyed || listConsent || consentNeeded) return revokePortal();
        return true;
      }
      if (!direct && !needsPortalCheck()) {
        // A proxy authenticates each request against the host's current
        // session. A recently opened thread can already have changed owners.
        checkingPortal=true;
        return await samePortalOwner(readOnlyChat) || (ownerBusyNote() ? false : revokePortal());
      }
      if (!readOnlyChat) return prepareIdleChat(input.value.trim());
      checkingPortal=true;
      if (!await samePortalOwner(true)) return ownerBusyNote() ? false : revokePortal();
      return true;
    }
    // The owner check failed only because the list answered 429: say so calmly and keep the chat and the draft. True = handled (the caller returns false, no revoke).
    function ownerBusyNote() {
      if (!ownerBusy || destroyed) return false;
      ownerBusy = false; busyList = false; add('err',ownerSay());
      return true;
    }
    function needsPortalCheck() {
      // Direct bearer tokens remain valid after a user changes in the host.
      // The proxy instead authenticates the current host session on each call.
      return signedPortal() && (pendingTurn || profileCheckedAt===undefined ||
        profileNow()<profileCheckedAt || profileNow()-profileCheckedAt>=60000);
    }
    // Keep only the opaque thread binding for a later same-owner check.
    // The old student's UI, memory controls and draft must not survive it.
    var sendSaid = false, closings = 0; // sendSaid: a refused Send already has its line; closings: how often the panel was closed
    function revokePortal() {
      sendSaid = true;
      if (destroyed) return false;
      ownerProven(); ++profileEpoch; listCache = {};
      profileCheckedAt=undefined;
      profilePollTimers.splice(0).forEach(clearTimeout);
      clearHistory(); forgetGuestChat(); forgetSwitch(); retireFreshChoice();
      accountLines=undefined; pendingChoice=null; pendingTurn=null;
      memoryListeners.splice(0).forEach(function(off){off();});
      memory.textContent=''; ownedThreads=[]; drawThreads(); draftReset(); hoReset(true);
      input.value='';updateCount();
      if (consentNeeded || listConsent) showConsentNote();
      else if (busyList) { busyList=false; add('err',ui().chatBusy); }
      else add('err',ui().cantVerify);
      return false;
    }
    // A busy list or profile (429/5xx) is not a login problem: keep the chat and the draft, say so calmly, send nothing.
    function failOrBusy() {
      if (destroyed) return false;
      if (busyList && !consentNeeded && !listConsent) { busyList=false; sendSaid=true; add('err',ownerSay()); return false; } // a busy (429) list, a 5xx or no answer: calm line, nothing revoked
      return revokePortal();
    }
    function sameDecision(items,choice) {
      var matches=items.filter(function(item){return item.factId===choice.factId && !item.readOnly;});
      if (matches.length!==1) return false;
      var next=matches[0], shown=choice.shown;
      if (shown) return next.key===shown.key && next.status===shown.status && next.value===shown.value &&
        JSON.stringify(next.pendingChange)===JSON.stringify(shown.pendingChange);
      var candidate=candidateFor(next);
      return !!candidate && candidate.candidateId===choice.candidateId && candidate.expectedVersion===choice.expectedVersion &&
        candidate.value===choice.value && candidate.oldValue===choice.oldValue && candidate.key===choice.key;
    }
    var ownerBusy = false; // the last samePortalOwner failed only because the list answered 429, 5xx or not at all (ownerSay says which)
    // The thread list says which chats are this login's; that one of them belongs to the other site is said only by the chat itself when it is read.
    var otherSiteThread = "";
    async function samePortalOwner(readOnly, fresh) { // fresh: a list read now, not one from the freshness window
      ownerBusy = false; busyList = false; // every owner check starts clean
      if (destroyed || !signedPortal()) return false;
      if (direct) {
        var who = await renewOwner();
        if (who === 'drop') { ownerBusy = true; dropped(); return false; }
        if (who !== 'ok') return false;
      } else if (!await refreshThreads(false, !!fresh)) { ownerBusy = busyList && !listConsent; return false; }
      return !destroyed && !listConsent && (readOnly ?
        ownedThreads.some(function(t){return t.threadId===selectedThread && (!!t.readOnlySite || t.threadId===otherSiteThread);}) :
        !readOnlyChat && ownsSelectedThread());
    }
    // T-055.13. The signed profile cache can expire while this panel stays
    // open. A new list of read-only fields invalidates the OLD evidence.
    // Establish the baseline before a turn, so a change after sending still
    // invalidates its reply. Never resubmit a turn or a memory decision.
    async function prepareIdleChat(text,decision,submittedScope) {
      clearEvidence();
      pendingEvidence=submittedScope || null;
      checkingPortal=true;
      var scope = scopeVersion, thread = selectedThread, epoch = threadEpoch;
      function current() {
        return !destroyed && !dead && !panel.hidden && !readOnlyChat && authValid &&
          scope===scopeVersion && thread===selectedThread && epoch===threadEpoch &&
          input.value.trim()===text;
      }
      if (direct) {
        var who = await renewOwner();
        if (who === 'out') return revokePortal();
        if (who === 'drop') { dropped(); return failOrBusy(); }
      }
      if (!current()) return false;
      if (!await refreshThreads(false, true) || !ownsSelectedThread()) return failOrBusy(); // always a list read now: ownership may have been revoked inside the freshness window
      if (!current()) return false;
      // No evidence from the old snapshot remains. refreshProfile rebinds
      // the account rows only after the same local thread has been verified.
      accountLines=undefined;
      if (!await refreshProfile(decision)) return failOrBusy();
      if (!current()) return false;
      profileCheckedAt=profileNow();
      return true;
    }
    // o (22 Dec, side by side): {text, silent, outcome, page}, the chat's own turn about the page that just opened. It never reads or writes the
    // box, draws no question, keeps no Retry, and answers true only when a reply was drawn; every failure is the caller's to show.
    async function submitAuthenticated(fromComposer,restoredRead,o) {
      var silent = !!(o && o.silent), text = silent ? o.text : input.value.trim(), answered = false;
      if (!text || busy || dead || destroyed || readOnlyChat || (silent && !selectedThread)) return;
      if (text.length > MAX_TEXT) { add('err', ui().tooLong.replace('{n}', fmt(MAX_TEXT))); return; } // never sent, never cleared: the server would answer 400
      // Bind at Send, before a reply can arrive on a different panel or
      // account. Suggested questions from cards do not authorise a UI read.
      var submittedScope = fromComposer === true ? currentAssessmentPanel(text) || currentShortlistPanel(text) : null;
      // 30 Nov: with no open chat (the list failed to load, or the student needs a guardian's consent to see past chats) the first Send starts one;
      // before, this returned silently and Send looked dead. newThread keeps the draft on failure and says "Could not start a chat".
      if (!silent) newQuestion();
      if (!selectedThread) {
        // `text` stays the message that was sent; anything typed while the chat was being created is a new draft and stays in the box
        await newThread();
        if (destroyed) return;
        if (!selectedThread) { // newThread restored the box only when it was empty; a draft typed meanwhile must not hide the sent message
          var meanwhile = input.value.trim();
          if (meanwhile && meanwhile !== text) input.value = text + '\n' + input.value;
          return;
        }
        if (dead) return;
      }
      var answer = pendingChoice && !answerAsksElse(pendingChoice.value) ? yesNo(text) : '';
      if (answer) {
        if (answer === 'unsure') { add('note',ui().yesNo); return; }
        var decided = await decideMemory(pendingChoice,answer);
        if (decided && input.value.trim() === text) input.value = '';
        return;
      }
      if (signedPortal()) {
        setBusy(true);
        // A freshly created local thread may not appear in the next list
        // yet. Its owner binding is current, but the host login may not be.
        var draftAtSend=input.value, sendThread=selectedThread, sendEpoch=threadEpoch, sendClosings=closings, readyToSend;
        var sameSend=function () { return !dead && !sendSaid && selectedThread===sendThread && threadEpoch===sendEpoch && !consentNeeded && !listConsent && !readOnlyChat; };
        sendSaid=false;
        // 23 Dec (live, S-31): a background read or a page change during the check only moves the evidence scope. The check is made once more, with no evidence held,
        // before the Send is given up; a closed panel, an edited draft, another chat or a refused login still cancels it at once.
        for (var tries=0; tries<2; tries++) {
          var sendVersion=scopeVersion;
          if (needsPortalCheck()) readyToSend=await prepareIdleChat(draftAtSend.trim(),null,submittedScope);
          else {
            checkingPortal=true;
            pendingEvidence=submittedScope;
            readyToSend=await samePortalOwner();
            if (!readyToSend) failOrBusy();
            else readyToSend=sendVersion===scopeVersion && !panel.hidden && input.value===draftAtSend && !consentNeeded;
          }
          if (destroyed) return;
          if (readyToSend || silent || !authValid || panel.hidden || closings!==sendClosings || input.value!==draftAtSend || !sameSend()) break;
          submittedScope=null;
        }
        // Another chat, or a panel closed and opened again, since Send: the message is not for this one.
        if (readyToSend && !silent && (selectedThread!==sendThread || threadEpoch!==sendEpoch || closings!==sendClosings)) readyToSend=false;
        if (!readyToSend) {
          pendingEvidence=null;
          setBusy(false);
          if (!silent && !panel.hidden && sameSend() && input.value.trim()) add('note',NOT_SENT_TEXT[typedLang()]);
          return;
        }
      }
      // The same intentional transport Retry keeps its id and bubble; changing text starts a new attempt.
      if (!silent && (!pendingTurn || pendingTurn.text !== text || pendingTurn.threadId !== selectedThread)) {
        pendingTurn = {text:text,threadId:selectedThread,id:(root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'turn-' + Date.now() + '-' + Math.random().toString(36).slice(2))};
        add('me',text);
      }
      var turn = silent ? {text:text,threadId:selectedThread,id:(root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'turn-' + Date.now() + '-' + Math.random().toString(36).slice(2))} : pendingTurn;
      resetJourney();
      // G3 (15 Dec): drop an earlier answer's stale hold BEFORE this turn notes its scope. clearEvidence bumps scopeVersion; done after,
      // it failed this turn's own account checks ("I couldn't verify this account") on the first ask after the shortlist or page changed.
      if (recentEvidence && !evidenceInScope(recentEvidence)) clearEvidence();
      else retireEvidenceControl();
      var composerAction = fromComposer === true && !turn.attempted, actionScope = scopeVersion;
      var actionOwner = composerAction && win.location && (pageOrigin===portalPages[0].origin || pageOrigin===portalPages[1].origin) ? journeyScope() : null;
      // 22 Dec: a chip the student pressed stands for typed words for ONE thing only, the switch card. Records, activities and sheets still need typed words.
      var switchOwner = actionOwner || (sideBySide && o && o.chip === true && !turn.attempted && win.location ? journeyScope() : null);
      if (actionOwner && portalHere(activityPage) && activityIntent(turn.text)) {
        try {actionOwner.station=activitySnapshot(activityIntent(turn.text));} catch (ignore) {actionOwner=null;}
      }
      pendingEvidence = !turn.attempted ? submittedScope : null;
      turn.attempted = true;
      if (turn.freshOnRetry) { turn.id = (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'turn-' + Date.now() + '-' + Math.random().toString(36).slice(2)); delete turn.freshOnRetry; }
      if (!silent && input.value.trim() === text) { input.value = ''; updateCount(); } // not a draft typed while the chat was being created
      setBusy(true, LOOKING_TEXT);
      // D-177: the guest chat id goes with every signed-in turn until a reply says guestChatCarried (then it is removed).
      var turnBody = {text:text,clientTurnId:turn.id}, carryId = peekGuestChatId(win);
      if (carryId) turnBody.guestChatId = carryId;
      addPage(turnBody, silent ? o : {page:pageNow()});
      var leadEl = null, r, stopSlow = slowWait(function () { return !!leadEl; }, text);
      try {
        r = await resource('/threads/' + encodeURIComponent(selectedThread) + '/turns','POST',turnBody, silent ? undefined : function (lead) {
          if (!leadEl && turn.threadId === selectedThread) { leadEl = addLead(lead); quietWait(); } // another chat may be open by now
        });
      } finally { stopSlow(); removeLead(leadEl); }
      if (signedPortal() && r.ok && r.body && r.body.state==="ok" && own(r.body,"liveRecord")) checkingPortal=true;
      if (checkingPortal && (r.status===401 || r.status===403 || r.status===404 ||
          (r.ok && r.body && r.body.state!=="escalated" && !await samePortalOwner()))) {
        if (r.ok && ownerBusy && !destroyed) { // the reply is held back (nothing unverified is shown); Retry replays the same turn
          ownerBusy=false; busyList=false; clearEvidence(); if (!silent) { restoreDraft(text); add('err',ownerSay()); } setBusy(false); return;
        }
        revokePortal(); if(!destroyed)setBusy(false); return;
      }
      // G5: the id is dropped only when the server says it is done with it: carried, or "none" (it holds no rows for this tenant). A crisis turn, a timeout or an error never drops it.
      if (carryId && r.ok && r.body && (r.body.guestChatCarried === true || r.body.guestChatNone === true)) dropGuestChatId(win);
      if (destroyed || turn.threadId !== selectedThread) return;
      if (r.ok && r.body && typeof r.body === 'object') {
        // Reject a malformed or misrouted marker before normalizeReply can
        // default an unknown state to ok or add a private message to history.
        if (own(r.body,"liveRecord")) {
          var marker=r.body.liveRecord;
          var recordSite=signedPortal() && (marker==="linked" || marker==="preference" ||
            (pageOrigin===portalPages[1].origin ? marker==="shortlist" || marker==="vidysea_list" :
              marker==="assessment" || marker==="activity"));
          if (!recordSite || r.body.state!=="ok" || !composerAction || panel.hidden || readOnlyChat ||
              r.body.hostAction || r.body.signInSuggested || r.body.matchCheck || r.body.shortlistCheck ||
              r.body.activityCheck || (r.body.assessmentCheck && marker!=="assessment")) {
            clearEvidence();
            actionOwner=null;
            r={ok:true,body:r.body.state==="escalated"?{state:"escalated"}:
              {state:"ok",message:"I couldn't verify this result. Please ask again."}};
          }
        }
        // A table cannot authorize a read or a navigation. Require the matching
        // signed operation, then use the normal account checks below. An invalid
        // envelope must not become an ordinary message in retained history.
        if (own(r.body,"liveTable")) {
          actionOwner=null;
          var expectedTable=pageOrigin===portalPages[0].origin && ownMatchRequest("categories",turn.text) &&
              !r.body.liveRecord && rankingMessage(r.body.message) ||
            pageOrigin===portalPages[1].origin && r.body.liveRecord==="shortlist" && signedShortlistScope(turn.text);
          if (r.body.state!=="ok" || !expectedTable || !composerAction || panel.hidden || readOnlyChat ||
              r.body.hostAction || r.body.shortlistCheck || r.body.assessmentCheck || r.body.matchCheck || r.body.activityCheck) {
            clearEvidence();
            r={ok:true,body:r.body.state==="escalated" ? {state:"escalated"} :
              {state:"ok",message:"I couldn't verify this result. Please ask again."}};
          }
        }
        var signedReply = normalizeReply(r.body);
        if (recentEvidence && ((r.body.state !== "ok" && r.body.state !== "no_sourced_answer") || !evidenceInScope(recentEvidence))) clearEvidence();
        var fresh = pendingEvidence && pendingEvidence === submittedScope && evidenceInScope(submittedScope) &&
          r.body.state === "ok" && !("hostAction" in r.body);
        var shortlist=fresh && composerAction && submittedScope.shortlist && r.body.shortlistCheck==="visible" &&
          !("assessmentCheck" in r.body) && !("matchCheck" in r.body) && !("activityCheck" in r.body) &&
          actionScope===scopeVersion && await refreshProfile() && await refreshThreads() &&
          actionScope===scopeVersion && pendingEvidence===submittedScope && evidenceInScope(submittedScope);
        var check = fresh && !submittedScope.shortlist && !("shortlistCheck" in r.body) && !("matchCheck" in r.body) && r.body.assessmentCheck;
        var match = fresh && !submittedScope.shortlist && !("shortlistCheck" in r.body) && !("assessmentCheck" in r.body) && r.body.matchCheck;
        // Re-check after the POST. A tab may still display the same controls
        // while the signed session behind them has already changed.
        var proofRequired=!!(match || check || (restoredRead && signedReply.state==="ok"));
        var proofCurrent=proofRequired && fresh && actionScope===scopeVersion &&
          await refreshProfile() && await refreshThreads() && actionScope===scopeVersion &&
          pendingEvidence===submittedScope && evidenceInScope(submittedScope);
        if (proofRequired && !proofCurrent) {
          clearEvidence();
          actionOwner=null;
          match=check=shortlist=false;
          signedReply=normalizeReply({state:"ok",message:"I couldn't verify this account. Please reopen your chat."});
        }
        // Backend rankings are fresh account data too. Keep only the neutral
        // server history text in hist, even off the Know Yourself page.
        var ranking = pageOrigin===portalPages[0].origin && ownMatchRequest("categories",turn.text) &&
          !("matchCheck" in r.body) && !("assessmentCheck" in r.body) && r.body.state==="ok" &&
          rankingMessage(signedReply.message);
        if (ranking && !(composerAction && !panel.hidden && !readOnlyChat && !("hostAction" in r.body) &&
            actionScope===scopeVersion && await refreshProfile() && await refreshThreads() &&
            ownsSelectedThread() && actionScope===scopeVersion && !listConsent && !consentNeeded)) {
          ranking=false;
          signedReply=normalizeReply({state:"ok",message:"I couldn't verify this account. Please reopen your chat."});
        }
        if (destroyed || turn.threadId!==selectedThread) return;
        pendingEvidence = null;
        // A new account may have taken over while the model was responding.
        // Never put a positive portal result in hist, including older server replies.
        var liveRecord=(!proofRequired || proofCurrent) && (pageOrigin===portalPages[0].origin || pageOrigin===portalPages[1].origin) &&
          signedReply.state==="ok" && (restoredRead || r.body.liveRecord ||
            turn.text.trim().toLowerCase()==="what can vc read from my account here?" ||
            /^Your PathLynks assessments?:/i.test(signedReply.message) ||
            /^(?:Your shortlisted programmes on Vidysea:|Vidysea par aapki shortlist:|Vidysea पर आपकी शॉर्टलिस्ट:|Your next activity is |(?:Vidysea shortlisted programmes|Vidysea journey maps|PathLynks assessment status)\n)/.test(signedReply.message));
        if (liveRecord && !proofCurrent && !(composerAction && !panel.hidden && !readOnlyChat && !signedReply.hostAction &&
            actionScope===scopeVersion && await refreshProfile() && await refreshThreads() &&
            actionScope===scopeVersion && turn.threadId===selectedThread && ownsSelectedThread() &&
            authValid && !panel.hidden && !readOnlyChat && !listConsent && !consentNeeded)) {
          clearEvidence();
          actionOwner=null;
          liveRecord=shortlist=check=match=false;
          signedReply=normalizeReply({state:"ok",message:"I couldn't verify this account. Please reopen your chat."});
        }
        if (destroyed || turn.threadId!==selectedThread) return;
        var evidence=shortlist || check || match ? {shortlist:shortlist,check:check,match:match,text:turn.text,scope:submittedScope,epoch:submittedScope.epoch} : undefined;
        if (liveRecord && !shortlist && !match)
          evidence={liveRecord:true,scope:submittedScope,check:check,text:turn.text,epoch:submittedScope && submittedScope.epoch};
        else if (ranking) evidence={ranking:true};
        // Table data is never an instruction. It cannot grant a page read,
        // alter navigation, enter history, or bypass a failed ownership check.
        if (evidence && r.body.liveTable) {
          if (ranking && !r.body.liveRecord) evidence.recordKind="categories";
          else if (liveRecord && pageOrigin===portalPages[1].origin && r.body.liveRecord==="shortlist")
            evidence.recordKind="shortlist";
          if (evidence.recordKind) evidence.table=r.body.liveTable;
        }
        var signedEl = showReply(signedReply,evidence); answered = true; if (!silent) pendingTurn = null;
        holdSwitch(signedReply.message===r.body.message ? r.body : {}); // an answer that could not be verified ends the older code too
        if (!evidence) pointToCompare(signedEl, signedReply, turnBody.page);
        if (!evidence && own(r.body,"applicationDraft") && signedReply.state==="ok" && signedReply.message===r.body.message) offerDraft(signedEl, r.body.applicationDraft);
        // 5 Dec (Umesh, signed in: "search krna chaiyee frontend mai"): the same page action as a guest's, for this live reply only.
        if (!silent && (signedReply.state === 'ok' || signedReply.state === 'no_sourced_answer') && signedReply.hostAction) {
          var subjectAction = composerAction && r.body.state==="ok" && actionScope===scopeVersion && wantsSubjects(turn.text) &&
            signedReply.hostAction.url===subjectsPage.origin+"/subject-selection" && await refreshProfile() && await refreshThreads() && actionScope===scopeVersion;
          afterHostAction(signedReply.hostAction, signedEl, signedReply.message, turn.text, subjectAction);
        }
      } else if (silent) {
        clearEvidence();
      } else {
        clearEvidence();
        restoreDraft(text);
        if (r.status === 409 && r.body && r.body.error === 'turn_in_progress') {
          // The server is still running this same turn (e.g. the host proxy cut the wait early). Keep the SAME id: once it finishes, Retry is
          // replayed idempotently by the API. A fresh id here would start a second concurrent turn.
          add('err',ui().stillWorking);
        } else if (r.status === 409 && r.body && r.body.error === 'thread_on_other_site') {
          if (input.value.trim() !== text) { input.value = text + '\n' + input.value; updateCount(); }
          showReadOnlyChat(null, true);
          setBusy(false); input.focus(); return;
        } else if (r.status === 409) {
          // A stale published answer must not be replayed or automatically regenerated.
          // A deliberate subsequent Retry gets a new key only when server says the snapshot changed.
          if (r.body && r.body.retryWithNewTurn === true && /^(memory_changed|policy_changed|stale_memory|stale_response)$/.test(r.body.error || '')) pendingTurn.freshOnRetry = true;
          add('err',ui().stateChanged);
        } else if (r.status === 429) {
          add('err',ui().busy); // calm busy note; restoreDraft above already put the student's text back
        } else add('err',r.status === 401 || r.status === 403 ? ui().signAgain : ui().noReply);
      }
      // The student may type the precise action instead of pressing the
      // button. A general question, model output or replay cannot open it.
      var request = check && check.learning && recentEvidence && recentEvidence.openReport &&
        /^(?:please\s+)?check\s+my\s+learning\s+style\s+report(?:\s+and\s+(?:tell\s+me\s+)?how\s+(?:i\s+should|should\s+i|can\s+i)\s+use\s+it\s+to\s+study\s+biology)?[?.!]*$/i.test(turn.text)
        ? recentEvidence.openReport : null;
      var turnBusy = r.status === 429;
      if (turnBusy) coolUntil = Math.max(coolUntil, profileNow() + Math.min(retryCapMs, r.retryAfterMs || 3000)); // no read of ours while the API says wait
      var needDetails = detailsMayDiffer(r, signedReply, request);
      if (!needDetails) listStale = true;
      var profileOK = turnBusy ? false : !needDetails || await refreshProfile();
      if (checkingPortal && !profileOK && !turnBusy && !(busyList && !consentNeeded)) { // a busy (429) profile read is not a failed login: the answer already shown stays
        revokePortal();
        if (!destroyed) {
          if (signedReply && signedReply.state==="escalated") showReply(normalizeReply({state:"escalated"}));
          setBusy(false);
        }
        return;
      }
      if (switchOwner && profileOK && actionScope===scopeVersion && signedEl && r.ok && r.body.state==="ok" &&
          !("hostAction" in r.body) && !("shortlistCheck" in r.body) && !("assessmentCheck" in r.body) && !("matchCheck" in r.body)) {
        var switchUi=!("activityCheck" in r.body) && switchCard(r.body.ui,turn.text);
        var activity=!!actionOwner && !("ui" in r.body) && pageOrigin===activityPage.origin && typeof r.body.activityCheck==="string" &&
          activityIntent(turn.text)===r.body.activityCheck && r.body.message===activityHints[r.body.activityCheck] && r.body.activityCheck;
        if ((switchUi || activity) && await refreshThreads() && actionScope===scopeVersion) {
          journey=switchOwner;
          if (journeyCurrent(switchOwner)) {
            if (switchUi) { switchUi.code=r.body.switchCode; offerSwitch(switchOwner,switchUi,signedEl); }
            else if (needsActivityChoice(turn.text,activity)) offerActivity(actionOwner,activity,signedEl);
            else await openActivity(actionOwner,activity,signedEl);
          }
        }
      }
      if (match === "people" && recentEvidence && recentEvidence.match==="people") request=recentEvidence.openReport;
      if (request && profileOK && recentEvidence && request === recentEvidence.openReport &&
          await refreshThreads() && recentEvidence && request === recentEvidence.openReport &&
          !doc.querySelectorAll('[role="dialog"][aria-label="Learning Style report"]').length) request();
      pollProfileAfterTurn();
      if (destroyed) return;
      setBusy(false); if (!silent) input.focus();
      return answered;
    }
    function destroy() {
      if (destroyed) return;
      clearEvidence();
      stopOutcome();
      destroyed = true; ++threadEpoch; ++profileEpoch; clearTimeout(noAnswerTimer); forgetGuestChat();
      layoutDock(); // the page gets its width back
      layoutRoom(); // and its bottom room
      clearTimeout(portalTimer);
      if (direct) direct.tokens.clear();
      controllers.forEach(function (c) { c.abort(); }); controllers.clear();
      if (voiceCtl) voiceCtl.stop(); voiceCtl = null;
      if (waitTimer) clearInterval(waitTimer); waitTimer = null;
      if (nudgeTimers.length) nudgeTimers.splice(0).forEach(function (t) { clearTimeout(t); });
      profilePollTimers.splice(0).forEach(clearTimeout);
      listeners.splice(0).concat(memoryListeners.splice(0)).forEach(function (off) { off(); });
      if (observer) observer.disconnect();
      clearHistory(); selectedThread = ''; ownedThreads = []; pendingTurn = null; pendingChoice = null; guestTurns = [];
      // R37-12 (16 Dec): the host page may destroy this chat and mount a new one when its own state changes (a layout claims the page,
      // the sign-in settles). An open panel and the unsent text are held in this page's memory only (never storage) for the next mount.
      try { win[CARRY_KEY] = page || tabRead(win, NO_RESTORE_KEY) === "1" ? null : { at: carryNow(), open: !panel.hidden, draft: waitingText && input.value.trim() ? waitingText + "\n" + input.value : input.value.trim() ? input.value : waitingText, sheet: Object.keys(draftWork).some(draftEdited) ? { at: draftAt, work: draftWork } : null, auth: !!auth, path: carryPath(), who: carryWho() }; var held = win[CARRY_KEY];
        if (held && typeof setTimeout === "function") { var drop = setTimeout(function () { if (win[CARRY_KEY] === held) win[CARRY_KEY] = null; }, CARRY_MS); if (drop && typeof drop.unref === "function") drop.unref(); } } catch (e) { /* frozen window */ }
      draftReset(); hoReset(true); input.value = ''; memory.textContent = ''; factsBox = null; threadSelect.textContent = ''; status.textContent = '';
      if (host.parentNode) host.parentNode.removeChild(host);
      root.__vcWidgetMounted = false;
    }

    var guestTurns = []; // unit 3: the last guest turns {q, a}, in this page's memory only
    // History can omit failed or denied turns. Only a complete live question
    // immediately before a score target can establish which test it means.
    var liveScoreContext = false;
    var guestAsked = false; // 3 Dec review A: the visitor sent a question on this page (a late read-back is then dropped)
    var AUTO_RESEND_MAX_S = 60;
    async function submit(fromComposer, o) { // o: the chat's own turn about the page (see submitAuthenticated)
      if (auth) return submitAuthenticated(fromComposer, false, o);
      var silent = !!(o && o.silent), again = !!(o && o.again), text = silent || again ? o.text : input.value.trim(); // again: the same message after a short wait
      if (!text || busy || dead || waitTimer) return;
      if (text.length > MAX_TEXT) { add("err", ui().tooLong.replace("{n}", fmt(MAX_TEXT))); return; } // the API rejects over 4000 with a 400; keep the text in the box
      if (!silent && !again) {
        var tl = lineLang(text); if (tl) guestHindi = tl === "hi";
        newQuestion();
        add("me", text);
        input.value = ""; updateCount();
      }
      var shows = silent ? o : { page: pageNow() };
      setBusy(true, LOOKING_TEXT);
      status.textContent = ui().waiting;
      var r;
      var ctl = typeof AbortController === "function" ? new AbortController() : null;
      if (ctl) controllers.add(ctl);
      var target = /^(?:(?:and |aur )?(?:(?:what|which|how many) (?:is )?(?:the )?)?(?:minimum |target |overall |min )?(?:scores?|bands?)(?: (?:(?:is|are) (?:enough|required|needed)|(?:do i|will i) need|should i (?:get|target|aim for)|to aim for|to target|required|needed))?|(?:kitn[aei] |minimum )?(?:score|bands?)(?: kitn[aei])? (?:chahiye|chahie|lagega|chahiye h(?:ai|ain))|(?:कितन[ेीा] |न्यूनतम )?(?:स्कोर|बैंड)(?: कितन[ेीा])? (?:चाहिए|ज़रूरी है|जरूरी है))[?!.।]*$/i.test(text.normalize("NFKC").replace(/\s+/g," "));
      var gap = target && !liveScoreContext && (guestAsked || guestTurns.length || hist.slice(0,-1).some(function (row) {return row.cls === "me";}));
      var context = target ? (liveScoreContext ? guestTurns.slice(-1) : []) : guestTurns.slice();
      if (!silent) { liveScoreContext = false; guestAsked = true; }
      var leadEl = null;
      try { r = await send(gap ? Object.assign({},cfg,{signinInvite:false}) : cfg, text, fetchImpl, ctl && ctl.signal, win.location && win.location.pathname, context, guestChatId(win), function (lead) { if (!leadEl) { leadEl = addLead(lead); quietWait(); } }, shows); } finally { if (ctl) controllers.delete(ctl); removeLead(leadEl); if (!destroyed) setBusy(false); }
      if (destroyed || (silent && r.kind !== "reply")) return false;
      if (r.kind === "reply") {
        var shownEl = showReply(r);
        pointToCompare(shownEl, r, shows.page);
        // Unit 3: memory only (never localStorage or sessionStorage; gone on reload). An answered turn is kept; a crisis turn clears it.
        if (r.state === "escalated") { guestTurns = []; tabWrite(win, NO_RESTORE_KEY, "1"); }
        // PL-03 (vidyax R4, 1 Dec): a web answer (no_sourced_answer with linked web sources, shown as an answer) is context too.
        // F12 browser (Vidysea retest of 1017ecc5, 4 Dec): an answer from the model's own knowledge (no sources) is an answer too; the no-answer note never has that basis.
        else if (silent) { if (r.state === "ok" && r.message) joinOutcome(r.message); } // the fixed text is never a context question; its answer belongs to the search turn
        else if (r.state === "ok" || (r.state === "no_sourced_answer" && !!r.message && (r.modelKnowledge || (r.sources || []).some(function (s) { return s && s.href && !s.page; })))) {
          guestTurns.push({ q: cut(text, CONTEXT_Q_MAX), a: cut(r.message || "", CONTEXT_A_MAX) });
          guestTurns = guestTurns.slice(-CONTEXT_TURNS);
          liveScoreContext = text.length <= CONTEXT_Q_MAX && !!guestTurns[guestTurns.length-1].a.trim();
        }
        // vidysea-cb (1 Dec): an unanswered turn still names the topic a follow-up points at ("How long is it valid for?"), so its question is kept with an empty answer; the note is not.
        // Two blind reviews: at most one unanswered turn is kept (the newest), so unanswered turns never push an answered list out of the window.
        else if (r.state === "no_sourced_answer") { guestTurns = guestTurns.filter(function (t) { return t.a !== ""; }); guestTurns.push({ q: cut(text, CONTEXT_Q_MAX), a: "" }); guestTurns = guestTurns.slice(-CONTEXT_TURNS); }
        // 31 Dec (T-04): the server never heard that its sign-in reply had been given, so the third ask got the second reply again. The reply is kept under a fixed marker (never the question), the newest one only.
        else if (r.state === "sign_in_required" && r.message) { guestTurns = guestTurns.filter(function (t) { return t.q !== SIGN_IN_TURN_TEXT; }); guestTurns.push({ q: SIGN_IN_TURN_TEXT, a: cut(r.message, CONTEXT_A_MAX) }); guestTurns = guestTurns.slice(-CONTEXT_TURNS); }
        // 5 Dec: the page action runs once, for this live reply only (never for a reply drawn from history), after the context above is kept.
        if (silent) return true;
        if ((r.state === "ok" || r.state === "no_sourced_answer") && r.hostAction) afterHostAction(r.hostAction, shownEl, r.message);
      }
      else if (r.kind === "unavailable") {
        restoreDraft(text);
        dead = true;
        add("err", ui().unavailable);
        status.textContent = ui().chatDown;
        refreshControls();
      } else if (r.kind === "rate" && !again && r.wait <= AUTO_RESEND_MAX_S) {
        // 24 Dec (T-03): the guest limit is per network address, so a school lab reaches it on a first question. The message goes once more by itself.
        startWait(r.wait, text, function () { submit(false, { text: text, again: true }); });
      } else if (r.kind === "rate") {
        add("err", ui().tooFast.replace("{n}", String(r.wait)));
        startWait(r.wait, text);
      } else if (r.kind === "network") { restoreDraft(text); add("err", ui().network); }
      // 30 Nov (owner): errors stay short; the footer shows the Tele-MANAS line under every chat, so the error does not repeat it.
      else { restoreDraft(text); add("err", r.status === 413 ? ui().tooLong413 : ui().wrong); }
      if (!dead && !waitTimer) input.focus();
    }

    // ---- floater: drag, resize, mode, pop-out ----------------------------------------------------------------
    var geom = null; // {left, top, width, height} in px once the visitor has moved or resized; until then the CSS placement applies
    function vp() {
      var de = doc.documentElement || {};
      // the layout viewport: innerWidth/Height include a page scrollbar that a fixed panel must not slide under, so the smaller of the two wins
      function least(a, b) { return a && b ? Math.min(a, b) : a || b || 0; }
      return { w: least(win.innerWidth, de.clientWidth), h: least(win.innerHeight, de.clientHeight) };
    }
    function applyGeom(g) {
      geom = g;
      layoutDock(); // a place or a size the student chose wins over the column
      if (panel.style.maxHeight) panel.style.maxHeight = "";
      panel.style.left = g.left + "px";
      panel.style.top = g.top + "px";
      panel.style.width = g.width + "px";
      panel.style.height = g.height + "px";
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
    function pin() { // freeze the current on-screen rectangle as explicit numbers (first drag or resize)
      if (!geom) applyGeom(shownRect());
      return geom;
    }
    function shownRect() {
      var r = panel.getBoundingClientRect(), v = vp();
      return clampRect({ left: r.left, top: r.top, width: r.width, height: r.height }, v.w, v.h);
    }
    function isControl(n) {
      while (n && n !== head) { if (n.tagName === "BUTTON") return true; n = n.parentNode; }
      return false;
    }
    // One pointer gesture: onMove(dx, dy, startGeom, viewport) returns the new rectangle. Pointer capture keeps a fast drag attached to the handle.
    function gesture(handle, accept, onMove) {
      var cur = null;
      function end(ev) {
        if (!cur || (ev && ev.pointerId !== undefined && ev.pointerId !== cur.id)) return;
        cur = null;
        try { handle.releasePointerCapture(ev && ev.pointerId); } catch (e) { /* already released */ }
      }
      listen(handle, "pointerdown", function (ev) {
        if (ev.button > 0 || ev.isPrimary === false || !accept(ev)) return;
        // As a column beside the page a press alone changes nothing: the first real move makes a window of it again, small enough to move about.
        var g = dockStyle ? shownRect() : pin();
        if (dockStyle && handle === head) g.height = Math.min(g.height, 560);
        cur = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, g: { left: g.left, top: g.top, width: g.width, height: g.height } };
        try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* capture unsupported: moves still arrive while over the handle */ }
      });
      listen(handle, "pointermove", function (ev) {
        if (!cur || ev.pointerId !== cur.id) return;
        if (ev.buttons === 0) { end(ev); return; } // the button was released where no pointerup reached us (outside the window)
        if (dockStyle && Math.abs(ev.clientX - cur.x) + Math.abs(ev.clientY - cur.y) < 6) return;
        var v = vp();
        applyGeom(clampRect(onMove(ev.clientX - cur.x, ev.clientY - cur.y, cur.g, v), v.w, v.h));
      });
      listen(handle, "pointerup", end);
      listen(handle, "pointercancel", end);
      listen(handle, "lostpointercapture", end);
    }
    if (!page) gesture(head, function (ev) { return !isControl(ev.target); }, function (dx, dy, g) {
      return { left: g.left + dx, top: g.top + dy, width: g.width, height: g.height };
    });
    if (!page) gesture(grip, function () { return true; }, function (dx, dy, g, v) {
      // keep the top-left corner fixed: cap the size at the viewport edge first, so clampRect does not slide the panel
      return { left: g.left, top: g.top, width: Math.max(Math.min(g.width + dx, v.w - g.left), MIN_W), height: Math.max(Math.min(g.height + dy, v.h - g.top), MIN_H) };
    });
    if (!page) gesture(gripTL, function () { return true; }, function (dx, dy, g) {
      // keep the bottom-right corner fixed: the size is capped by the room above/left of it and floored at MIN_W x MIN_H
      var right = g.left + g.width, bottom = g.top + g.height;
      var w = Math.max(Math.min(g.width - dx, right), MIN_W), h = Math.max(Math.min(g.height - dy, bottom), MIN_H);
      return { left: right - w, top: bottom - h, width: w, height: h };
    });
    if (!page && win.addEventListener) {
      listen(win, "resize", function () {
        if (!geom) return; // never dragged: the CSS placement already fits
        var v = vp();
        applyGeom(clampRect(geom, v.w, v.h));
      });
    }

    // 22 Dec (side by side): from 1280 px the open chat is a column at the right, below the site's fixed header, and the page gives up that width. (Tried
    // live: a margin on html does not make this site narrower, a width does.) One style element on the page holds all of it: taking it out undoes all.
    var DOCK_FROM = 1280, DOCK_W = 360, COMPARE_BTN = "button[data-search-compare-fab]", dockStyle = null, dockTop = -1;
    function layoutDock() {
      var on = sideBySide && !destroyed && !panel.hidden && !geom && win.innerWidth >= DOCK_FROM;
      if (on && (!dockStyle || dockStyle.isConnected === false)) {
        dockStyle = doc.createElement("style");
        dockStyle.setAttribute("data-vc-dock", "");
        dockStyle.textContent = "html{width:calc(100% - " + DOCK_W + "px)!important;min-width:0!important}" + COMPARE_BTN + "{translate:-" + DOCK_W + "px 0!important}";
        (doc.head || doc.documentElement).appendChild(dockStyle);
        wrap.className = "root docked";
      } else if (!on && dockStyle) {
        if (dockStyle.parentNode) dockStyle.parentNode.removeChild(dockStyle);
        dockStyle = null; dockTop = -1;
        wrap.className = "root"; panel.style.top = "";
      }
      if (!on) return;
      var end = headerEnd(vp().w - DOCK_W / 2), top = end > 0 ? end + 4 : end;
      if (top >= 0 && top !== dockTop) { dockTop = top; panel.style.top = top + "px"; }
    }
    if (sideBySide && win.addEventListener) listen(win, "resize", function () { layoutDock(); layoutRoom(); });
    // 28 Dec (phone, side by side): the chat can be half or full height. Half leaves the page above it to scroll and tap, and the page gets room under it to scroll
    // to its own bottom. The student's choice (tap, arrow keys or drag on the handle) is kept in this tab like open and closed; a size the chat set itself ("auto", when it
    // opened a page) is half and never overrides a choice. Nothing here moves on a desktop: the handle is not drawn there and no rule of data-size applies.
    var phoneSize = "full", sizeByHand = false, roomStyle = null, sizerDrag = null, sizerDragged = false;
    (function () {
      var kept = sizer ? tabRead(win, SIZE_KEY) : null;
      if (kept === "half" || kept === "full") { phoneSize = kept; sizeByHand = true; }
      else if (kept === "auto") phoneSize = "half";
    })();
    function paintSize() {
      if (!sizer) return;
      var hi = !!guestHindi && !auth;
      panel.setAttribute("data-size", phoneSize);
      sizer.setAttribute("aria-expanded", phoneSize === "full" ? "true" : "false");
      sizer.setAttribute("aria-label", hi ? "चैट की ऊँचाई" : "Chat height");
      if (hi) sizer.setAttribute("lang", "hi"); else sizer.removeAttribute && sizer.removeAttribute("lang");
      layoutRoom();
    }
    function dropGeom() { // a frozen place from touching the header: the handle's size wins on a phone
      geom = null;
      ["left", "top", "width", "height", "right", "bottom"].forEach(function (k) { panel.style[k] = ""; });
      layoutDock();
    }
    function setSize(size, hand) {
      if (destroyed || !sizer || (size !== "half" && size !== "full")) return;
      if (hand) sizeByHand = true;
      phoneSize = size;
      if (geom && narrow()) dropGeom();
      tabWrite(win, SIZE_KEY, sizeByHand ? size : "auto");
      paintSize();
      queueLift();
    }
    // The chat is opening a page or a search of the site: on a phone it goes to half height so the result is in view, unless the student chose a size. Returns whether
    // the open chat may stay open (half height); a student's full height still gives way to the page, as before.
    function halfForMove() {
      if (!sizer || !narrow()) return false;
      if (!sizeByHand) setSize("half", false);
      return phoneSize === "half";
    }
    function sizerToggle() { setSize(phoneSize === "full" ? "half" : "full", true); }
    if (sizer) {
      listen(sizer, "click", function () { if (sizerDragged) { sizerDragged = false; return; } sizerToggle(); });
      listen(sizer, "keydown", function (ev) {
        if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); setSize(ev.key === "ArrowUp" ? "full" : "half", true); }
      });
      listen(sizer, "pointerdown", function (ev) {
        if (ev.button > 0 || ev.isPrimary === false) return;
        sizerDragged = false; sizerDrag = { id: ev.pointerId, y: ev.clientY };
        try { sizer.setPointerCapture(ev.pointerId); } catch (e) { /* capture unsupported */ }
      });
      listen(sizer, "pointerup", function (ev) {
        var d = sizerDrag; sizerDrag = null;
        if (!d || (ev.pointerId !== undefined && ev.pointerId !== d.id)) return;
        var dy = ev.clientY - d.y;
        if (Math.abs(dy) < 24) return;
        sizerDragged = true; setSize(dy < 0 ? "full" : "half", true); // a drag up makes it bigger, down smaller
        setTimeout(function () { sizerDragged = false; }, 300); // a browser that sends no click after a drag must not swallow the next key press
      });
      listen(sizer, "pointercancel", function () { sizerDrag = null; });
      paintSize();
    }
    function layoutRoom() {
      var on = !!sizer && sideBySide && !destroyed && !panel.hidden && phoneSize === "half" && !geom && narrow();
      if (!on) {
        if (roomStyle) { if (roomStyle.parentNode) roomStyle.parentNode.removeChild(roomStyle); roomStyle = null; }
        return;
      }
      if (keyboardPx()) return; // the chat is lifted over the keyboard: keep the room measured before
      var n = Math.ceil(vp().h - panel.getBoundingClientRect().top);
      if (!(n > 0)) return;
      if (!roomStyle || roomStyle.isConnected === false) {
        roomStyle = doc.createElement("style");
        roomStyle.setAttribute("data-vc-room", "");
        (doc.head || doc.documentElement).appendChild(roomStyle);
      }
      roomStyle.textContent = "html{padding-bottom:" + n + "px!important}";
    }
    // The lower edge of the site's fixed header at this x: 0 for none, -1 when it cannot be measured now (behind an open window of the site).
    function headerEnd(x) {
      if (!canLift || pageSwitchedOff()) return -1;
      var end = 0;
      [12, 36].forEach(function (y) {
        (doc.elementsFromPoint(x, y) || []).forEach(function (n) {
          for (var e = n; e && e !== host && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
            var cs = win.getComputedStyle(e), r = e.getBoundingClientRect();
            if ((cs.position === "fixed" || cs.position === "sticky") && r.top <= 24 && r.height <= 160 && r.width >= win.innerWidth / 2 && cs.visibility !== "hidden" && Number(cs.opacity) !== 0) end = Math.max(end, r.bottom);
          }
        });
      });
      return Math.ceil(end);
    }

    var mode = "chat", voiceOk = voiceAvailable(cfg);
    function setMode(m) {
      if (destroyed || (m !== "chat" && m !== "voice")) return;
      if (m === "voice" && (!voiceOk || readOnlyChat || (auth && (!selectedThread || busy || dead)))) return;
      mode = m;
      panel.setAttribute("data-mode", m);
      modeChat.setAttribute("aria-pressed", m === "chat" ? "true" : "false");
      modeVoice.setAttribute("aria-pressed", m === "voice" ? "true" : "false");
      if (m === "chat" && voiceCtl && voiceCtl.state() !== "idle") voiceCtl.stop(); // leaving Voice ends the call and releases the mic
      if (m === "voice" && !micBtn && !busy && !waitTimer && !dead) status.textContent = "Voice is loading...";
    }
    function voiceFailed() { // the voice add-on did not load: Voice is not offered, Chat carries on
      voiceOk = false;
      modes.hidden = true;
      fitHead();
      setMode("chat");
    }
    listen(modeChat, "click", function () { setMode("chat"); });
    listen(modeVoice, "click", function () { setMode("voice"); });
    listen(pop, "click", function () {
      // a new window with no opener: the chat so far is NOT handed over (no storage, no URL, no postMessage); the pop-out starts a fresh conversation.
      if (popUrl && typeof win.open === "function") win.open(popUrl, "_blank", POPOUT_FEATURES);
    });

    var everRevealed = false, logAtBottom = true;
    listen(log, "scroll", function () { if (!panel.hidden) logAtBottom = log.scrollHeight - log.scrollTop - (log.clientHeight || 0) < 40; });
    function open() { reveal(true); }
    function reveal(takeFocus) {
      if (destroyed) return;
      if (geom) { var v0 = vp(); applyGeom(clampRect(geom, v0.w, v0.h)); }
      panel.hidden = false;
      if (sideBySide) { layoutDock(); layoutRoom(); queueLift(); }
      foldAskIfCramped();
      // PL-65: history drawn while the panel was hidden had no height to scroll to; the first open, or a log left at the bottom, shows the latest
      // message. A student who scrolled up to older messages and closed the panel is not jumped down on reopen.
      if (!everRevealed || logAtBottom) log.scrollTop = log.scrollHeight;
      everRevealed = true;
      hideNudge();
      hoCheck(); // 28 Dec: one read of the handover preview per opening; the chat does not wait for it
      bubble.setAttribute("aria-expanded", "true");
      bubble.setAttribute("aria-label", chromeFor(pageLang(doc)).closeChat + ": " + cfg.title);
      if (!greeted && !auth) {
        greeted = true;
        var w = add("bot", chromeFor(pageLang(doc)).greetTitle + "\n" + chromeFor(pageLang(doc)).greetBody); // one history line, drawn as the welcome card: a title, then the AI and can-make-mistakes notice
        w.className += " welcome";
        w.textContent = "";
        w.appendChild(el(doc, "strong", "wt", chromeFor(pageLang(doc)).greetTitle));
        w.appendChild(el(doc, "span", "", chromeFor(pageLang(doc)).greetBody));
        showStarters();
      }
      if (takeFocus) { if (!input.disabled) input.focus(); else close.focus(); }
      if (outcome && outcome.held) tellHeld();
    }
    // pc-voice V3: the mic button. Added only when the add-on has loaded (voice.js) and the config allows voice; the text chat works either way.
    var voiceCtl = null, micBtn = null, liveLine = { user: null, assistant: null }, liveText = { user: "", assistant: "" }, lastBot = null, crisisLine = null, crisisHasMsg = false;
    function attachVoice(lib, deps) {
      if (destroyed || (auth && !authValid) || micBtn || !lib || typeof lib.create !== "function" || !voiceAvailable(cfg)) return false;
      micBtn = el(doc, "button", "mic");
      micBtn.type = "button";
      micBtn.setAttribute("aria-pressed", "false");
      micBtn.setAttribute("aria-label", chromeFor(pageLang(doc)).mic);
      var ns = "http://www.w3.org/2000/svg";
      var svg = doc.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      var pth = doc.createElementNS(ns, "path");
      pth.setAttribute("d", "M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z");
      svg.appendChild(pth);
      micBtn.appendChild(svg);
      form.insertBefore(micBtn, sendBtn);
      // 28 Dec: the newer voice.js reports what the call is doing (activity) and can be told to stop talking (interrupt); an older one has neither, and then there is no line and no button
      var stopBtn = null, VA = VOICE_ACTIVITY_TEXT[isHindi(pageLang(doc)) ? "hi" : "en"];
      if (typeof lib.create === "function") {
        stopBtn = el(doc, "button", "stoptalk", VA.stop);
        stopBtn.type = "button";
        stopBtn.hidden = true;
        form.insertBefore(stopBtn, micBtn);
        listen(stopBtn, "click", function () { if (voiceCtl && typeof voiceCtl.interrupt === "function") voiceCtl.interrupt(); });
      }
      // a keyboard user who just pressed Stop talking keeps their place: the focus goes to the mic when the button goes away
      function hideStop() {
        if (!stopBtn || stopBtn.hidden) return;
        var held = shadow.activeElement === stopBtn;
        stopBtn.hidden = true;
        if (held) micBtn.focus();
      }
      var on = {
        activity: function (a) {
          if (destroyed || !voiceCtl || typeof voiceCtl.interrupt !== "function") return;
          if (VA[a] && a !== "stop") status.textContent = VA[a]; // the status line already has its room and is read out politely
          if (a === "speaking") stopBtn.hidden = false; else hideStop();
        },
        state: function (s) {
          if (destroyed) return;
          if (s === "idle") hideStop();
          var active = s !== "idle";
          micBtn.setAttribute("aria-pressed", active ? "true" : "false");
          micBtn.setAttribute("aria-label", active ? "Stop voice conversation" : "Start voice conversation");
          if (s === "connecting") status.textContent = "Starting voice...";
          else if (s === "listening") status.textContent = "Listening. Speak now; tap the mic to stop.";
          else if (!busy && !waitTimer && !dead) status.textContent = "";
        },
        transcript: function (t) {
          if (destroyed) return;
          var line = liveLine[t.role];
          // t057 run8: partials are delta chunks (the provider sends only the newest words), so the live line appends them; the final line replaces it
          var text = t.final ? t.text : (line && liveText[t.role] ? (liveText[t.role] + " " + t.text).trim() : String(t.text).trim());
          liveText[t.role] = t.final ? "" : text;
          if (!line) {
            line = add(t.role === "user" ? "me" : "bot", text);
            liveLine[t.role] = line;
            if (t.role === "assistant") lastBot = line;
          } else {
            setLine(line, text);
          }
          if (t.final) liveLine[t.role] = null;
          log.scrollTop = log.scrollHeight;
        },
        sources: function (list) {
          var box = lastBot && list.length ? linksBlock(list) : null;
          if (box) lastBot.appendChild(box);
        },
        confirm: function () {
          // a spoken answer to a confirm prompt gets no final line from the server (voice.ts confirm path), so the next prompt closes it
          liveLine.user = null; liveText.user = "";
          if (auth) refreshProfile();
        },
        crisis: function (c) { var t = c.message ? c.message + "\n" + c.help : c.help; if (crisisLine && !crisisHasMsg) setLine(crisisLine, t); else crisisLine = add("crisis", t); crisisHasMsg = !!c.message; newQuestion(); },
        error: function (e) {
          if (auth && e && /^(memory_changed|policy_changed|stale_memory|stale_response)$/.test(e.code || '')) {
            if (voiceCtl) voiceCtl.stop();
            setMode("chat");
            refreshProfile();
          }
          var n = voiceErrorNotice(e, pageLang(doc)); add(n.kind, n.text);
        },
        fallback: function (d) {
          add("note", voiceFallbackText(d, pageLang(doc)));
          setMode("chat");
          if (!input.disabled) input.focus();
        },
        ended: function () {
          if (auth) { refreshProfile(); refreshThreads(); }
          liveLine.user = liveLine.assistant = null; liveText.user = liveText.assistant = ""; crisisLine = null; crisisHasMsg = false;
          if (!busy && !waitTimer && !dead) status.textContent = "Voice ended.";
          hideStop();
          setMode("chat"); // 28 Dec: a call that ends by itself leaves no empty voice screen; any error sentence is already a line in the log
        }
      };
      Object.keys(on).forEach(function (name) {
        var callback = on[name]; on[name] = function (arg) { if (!destroyed) callback(arg); };
      });
      var voiceDeps = Object.assign({ cfg: cfg, on: on }, deps || {});
      if (auth) {
        voiceDeps.cfg = cfg; voiceDeps.on = on;
        voiceDeps.fetch = async function (url, init) {
          if (!selectedThread || readOnlyChat || destroyed || url !== cfg.voiceProxy) throw new Error("Voice session unavailable");
          var ctl = new AbortController(); controllers.add(ctl);
          try {
            if (direct) return await directVoiceSession(selectedThread, ctl.signal);
            return await hostFetch(url, Object.assign({}, init, {signal: ctl.signal, body: JSON.stringify({threadId: selectedThread})}));
          } finally { controllers.delete(ctl); }
        };
      }
      voiceCtl = lib.create(voiceDeps);
      listen(micBtn, "click", function () {
        if (destroyed || readOnlyChat || (auth && (!selectedThread || busy || dead))) return;
        if (voiceCtl.state() === "idle") voiceCtl.start(); else voiceCtl.stop();
      });
      return true;
    }
    function shut() {
      if (destroyed || page) return;
      ++closings;
      clearEvidence();
      clearReportHint();
      if (voiceCtl) voiceCtl.stop(); // closing the panel ends the call and releases the mic
      panel.hidden = true;
      if (sideBySide) { layoutDock(); layoutRoom(); queueLift(); }
      bubble.setAttribute("aria-expanded", "false");
      bubble.setAttribute("aria-label", chromeFor(pageLang(doc)).openChat + ": " + cfg.title);
      bubble.focus();
    }

    function hideNudge() {
      nudgeTimers.splice(0).forEach(function (t) { clearTimeout(t); });
      if (!nudge || nudge.hidden) return;
      var ae = host.shadowRoot && host.shadowRoot.activeElement; // review: focus on the greeting goes to the launcher, never lost to the page
      nudge.hidden = true;
      if (ae && (ae === nudgeOpen || ae === nudgeX) && panel.hidden) bubble.focus();
    }
    if (nudge && typeof setTimeout === "function") { // a host sandbox without timers gets no greeting, never an error
      listen(nudgeOpen, "click", open);
      listen(nudgeX, "click", hideNudge);
      var nudgeMs = (env && Array.isArray(env.nudgeMs)) ? env.nudgeMs : [1500, 8000]; // [show after, then hide after]
      nudgeTimers.push(setTimeout(function () {
        if (destroyed || !panel.hidden || openedNote) return; // SS-4: the "Opened on the site" note is never replaced by the greeting
        nudge.hidden = false;
        nudgeTimers.push(setTimeout(hideNudge, nudgeMs[1]));
      }, nudgeMs[0]));
    }
    listen(bubble, "click", function () { if (panel.hidden) open(); else shut(); });
    listen(close, "click", shut);
    listen(form, "submit", function (ev) { ev.preventDefault(); submit(true); });
    listen(input, "input", updateCount);
    listen(input, "keydown", function (ev) {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); submit(true); }
    });
    // 28 Dec (stitch): Escape closes an open sheet first and gives focus back to the button that opened it; a second Escape closes the chat as before.
    function closeSheetOnEscape(ev) {
      if (!(chatsOpen || memOpen || draftOpen)) return false;
      var opener = memOpen ? memBtn : chatsOpen ? chatsBtn : draftBtn;
      setSheets(false, false, false);
      ev.stopPropagation();
      var gone = opener === chatsBtn && page && win.innerWidth >= 900; // the Past chats button is hidden on a wide page: focus goes to the message box
      if (!gone && opener && typeof opener.focus === "function") opener.focus(); else if (!input.disabled) input.focus();
      return true;
    }
    // 28 Dec (stitch): on a wide page the history list stands at the side (CSS), so the select becomes a real list; the same 900 px as the CSS, read from the window width on mount and on resize.
    if (page && auth && typeof win.addEventListener === "function") {
      var applyWide = function () { if (win.innerWidth >= 900) threadSelect.setAttribute("size", "8"); else threadSelect.removeAttribute("size"); };
      applyWide();
      listen(win, "resize", applyWide); // removed with the others on destroy
    }
    listen(shadow, "keydown", function (ev) {
      if (ev.key === "Escape" && (ev.isComposing || ev.keyCode === 229)) return; // an input method (Hindi typing) uses Escape to cancel its own text
      if (ev.key === "Escape" && closeSheetOnEscape(ev)) return;
      if (ev.key === "Escape" && !page && !panel.hidden) { ev.stopPropagation(); shut(); }
    });

    listen(threadSelect, 'change', function () { selectThread(threadSelect.value); });
    listen(newChat, 'click', function () { newThread(); });
    if (chatsBtn) listen(chatsBtn, 'click', function () { setSheets(!chatsOpen, false); });
    if (memBtn) listen(memBtn, 'click', function () { setSheets(false, !memOpen); if (memOpen && listStale && !busy) refreshProfile(); });
    if (draftBtn) listen(draftBtn, 'click', function () { setSheets(false, false, !draftOpen); if (draftOpen) loadDraft("", true); });
    // 29 Nov review pass: the page's own bottom bar (a cookie banner) and the launcher must not cover each other. When a visible fixed or
    // sticky page element sits under the launcher's corner and touches the viewport bottom, the launcher and panel rise above it; when it
    // goes (the banner is accepted), they drop back. Only geometry is read; nothing on the page is changed.
    var liftQueued = false, liftPx = -1;
    var canLift = !page && typeof doc.elementsFromPoint === 'function' && typeof win.getComputedStyle === 'function' && typeof win.addEventListener === 'function';
    function liftAboveBottomBars() {
      liftQueued = false;
      if (destroyed || !canLift) return;
      var w = win.innerWidth, h = win.innerHeight, top = h;
      // a bar or a floating card near the bottom edge (within 48 px), shorter than half the viewport, visible
      function low(r, cs) { return r.bottom >= h - 48 && r.height > 0 && r.height < h * 0.5 && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0; }
      [[w - 40, h - 20], [w - 40, h - 52], [w - 84, h - 32]].forEach(function (pt) {
        (doc.elementsFromPoint(pt[0], pt[1]) || []).forEach(function (n) {
          var cand = null; // the nearest low element on the way up: a banner inside a full-screen fixed layer is that layer's child
          for (var e = n; e && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
            if (e === host) return;
            var cs = win.getComputedStyle(e), r = e.getBoundingClientRect();
            if (!cand && low(r, cs)) cand = r;
            if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
            if (low(r, cs)) top = Math.min(top, r.top);
            else if (cand) top = Math.min(top, cand.top);
            return;
          }
        });
      });
      var lift = top < h ? Math.ceil(h - top) + 8 : 0;
      if (sideBySide) lift = aboveCompare(lift);
      if (lift !== liftPx) { liftPx = lift; wrap.style.setProperty('--lift', lift + 'px'); }
      if (sideBySide) { layoutDock(); fitPanel(lift); }
    }
    // 22 Dec (side by side): nothing of the site's own that floats is covered. compareBox: the site's Compare button, when it is drawn.
    function compareBox() {
      var n = null;
      try { n = doc.querySelector ? doc.querySelector(COMPARE_BTN) : null; } catch (e) { n = null; }
      return n && onPage(n) ? n.getBoundingClientRect() : null;
    }
    // The round button normally sits below Compare and touches nothing. A banner that lifts it onto Compare sends it above both.
    function aboveCompare(lift) {
      var c = dockStyle ? null : compareBox(), edge = win.innerWidth <= 480 ? 12 : 16, right = vp().w - edge, bottom = win.innerHeight - edge - lift;
      return c && c.right > right - 56 && c.left < right && c.bottom > bottom - 56 && c.top < bottom ? Math.ceil(win.innerHeight - c.top) + 8 : lift;
    }
    // The height of the keyboard on a phone or a tablet, while the student types in the chat: the browser lays it over the page without a resize.
    function keyboardPx() {
      var vv = win.visualViewport, ae = shadow.activeElement;
      if (!vv || vv.scale > 1.01 || !ae || !/^(?:INPUT|TEXTAREA)$/.test(ae.tagName)) return 0;
      var px = Math.round(win.innerHeight - vv.offsetTop - vv.height);
      return px > 100 ? px : 0; // less is the browser's own bar
    }
    // Below 1280 px the open panel has its own --lift: above Compare and above any fixed bar of the site (up to 80 px high) in the lower half, and not over
    // the site's header; or on top of the keyboard. A window too low for that keeps the panel where it was.
    var panelLift = "", panelMax = "";
    function fitPanel(lift) {
      var h = win.innerHeight, base = win.innerWidth <= 480 ? 80 : 84, up = lift, max = "", key;
      var atBottom = log.scrollHeight - log.scrollTop - (log.clientHeight || 0) < 40; // 28 Dec: read before the box changes size
      if (!panel.hidden && !geom && !dockStyle) {
        key = keyboardPx();
        if (key) { up = Math.max(0, key + 8 - base); max = Math.floor(win.visualViewport.height - 16) + "px"; }
        else {
          var r = panel.getBoundingClientRect(), c = compareBox(), mid = win.innerWidth / 2, end;
          var clear = function (b) { if (b.right > r.left && b.left < r.right) up = Math.max(up, Math.ceil(h - b.top) + 8 - base); };
          if (c) clear(c);
          for (var y = h - 20; y > h / 2; y -= 32) (doc.elementsFromPoint(mid, y) || []).forEach(function (n) {
            for (var e = n; e && e !== host && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
              var cs = win.getComputedStyle(e), b = e.getBoundingClientRect();
              if (cs.position === "fixed" && b.height > 0 && b.height <= 80 && b.top >= h / 2 && b.width >= mid && cs.visibility !== "hidden" && Number(cs.opacity) !== 0) clear(b);
            }
          });
          if (up > lift && up > h - base - 248) up = lift;
          end = up > 0 ? headerEnd((r.left + r.right) / 2) : 0;
          if (end > 0 && h - base - up - end - 4 >= 240) max = h - base - up - end - 4 + "px";
        }
      }
      var resized = panelLift !== up + "px" || panelMax !== max;
      if (panelLift !== up + "px") { panelLift = up + "px"; panel.style.setProperty("--lift", panelLift); }
      if (panelMax !== max || (max && panel.style.maxHeight !== max)) { panelMax = max; panel.style.maxHeight = max; }
      // the keyboard opening or closing changes the log's height: a reader at the newest message stays there, one who scrolled up is not moved
      if (resized && atBottom && !panel.hidden) log.scrollTop = log.scrollHeight;
    }
    function queueLift() {
      if (liftQueued || destroyed || !canLift) return;
      liftQueued = true;
      if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(liftAboveBottomBars);
      else if (typeof setTimeout === 'function') setTimeout(liftAboveBottomBars, 0);
      else liftAboveBottomBars();
    }
    if (canLift) {
      // a banner that slides in or appears on scroll is measured again when it settles
      listen(win, 'resize', queueLift); listen(win, 'scroll', queueLift);
      if (sideBySide && win.visualViewport && win.visualViewport.addEventListener) { listen(win.visualViewport, 'resize', queueLift); listen(win.visualViewport, 'scroll', queueLift); }
      if (typeof doc.addEventListener === 'function') { listen(doc, 'transitionend', queueLift); listen(doc, 'animationend', queueLift); }
    }
    (doc.body || doc.documentElement).appendChild(host);
    queueLift();
    if (auth) {
      listen(win, "pagehide", clearEvidence);
      listen(win, "popstate", clearEvidence);
      listen(win, "hashchange", clearEvidence);
    }
    if (typeof win.MutationObserver === 'function') {
      observer = new win.MutationObserver(function (changes) {
        function changedRows(held) {
          return held && held.shortlist && changes && changes.some(function(change) {
            return change.target===held.grid || held.grid.contains(change.target);
          });
        }
        if (changedRows(pendingEvidence) || changedRows(recentEvidence)) clearEvidence();
        if (activityChanged()) resetJourney();
        if (reportPanel && (!reportPanel.isConnected || !portalHere(portalPages[0]))) clearReportHint();
        if ((pendingEvidence && !evidenceInScope(pendingEvidence)) ||
            (recentEvidence && !evidenceInScope(recentEvidence))) clearEvidence();
        if (!host.isConnected) destroy(); else queueLift();
      });
      observer.observe(doc.documentElement, {childList:true,subtree:true,attributes:true,characterData:true,
        attributeFilter:['class','style','hidden','id','inert','disabled','aria-hidden','aria-disabled']});
    }
    if (page) reveal(false);
    // 3 Dec: the page before this one was left by an Open in the chat: open again. A guest's turns are read back first (the welcome card waits for that read
    // and shows only when nothing came back); a signed-in chat loads its own newest thread below, as on every mount.
    var reopenAt = tabRead(win, REOPEN_KEY);
    if (reopenAt !== null) tabRemove(win, REOPEN_KEY);
    var reopenM = /^(\d{1,16})([spu]?)$/.exec(reopenAt || "");
    var activityArrival = /^(\d{13})([nfl])[a-f0-9]{64}$/.exec(reopenAt || "");
    if (activityArrival && auth && authValid && portalHere(activityPage) &&
        Date.now()>=Number(activityArrival[1]) && Date.now()-Number(activityArrival[1])<=30000) reopenM=activityArrival;
    else activityArrival=null;
    var reopenAge = reopenM ? Date.now() - Number(reopenM[1]) : -1;
    var reopen = reopenAge >= 0 && reopenAge <= REOPEN_MAX_MS;
    var reopenPortal = reopen && reopenM[2] === "p";
    var reopenSubjects = reopen && reopenM[2] === "u";
    if (reopenSubjects && (!auth || !portalHere(subjectsPage) || reopenAge>30000)) reopenSubjects=reopen=false;
    if (reopenPortal && !auth) reopen = false;
    var reopenSearch = reopen && !!reopenM && reopenM[2] === "s"; // SS-2: the chat itself opened the site search
    // SS-4 (6 Dec): on a phone the open chat covers the results the chat just opened. There the chat stays closed (its turns are still read back)
    // and the "Opened on the site" line shows as a note above the button; tapping the button or the note opens the chat. Needs the note element.
    var onSearch = false;
    try { onSearch = String((win.location || {}).pathname || "") === "/search"; } catch (e) { onSearch = false; }
    // 22 Dec: side by side that holds for every page an Open in the chat led to, not only the search. The account pages the chat checks after it
    // opens them (assessments, shortlist, subjects, activity) still open the chat: their check needs the open window.
    var keepClosed = narrow() && ((reopenSearch && onSearch) || (sideBySide && reopen && !activityArrival && (reopenSearch || reopenM[2] === ""))) && !(sizer && phoneSize === "half"); // 28 Dec: half height leaves the result in view
    if (sideBySide) outcomeMark = takeOutcomeMark();
    function openedLine() {
      var line = reopenSearch && showOpenedHere();
      if (line || !keepClosed) return line;
      if (!(reopenSearch && onSearch)) return sideText().openedPage;
      return sideBySide && !hist.length && openedWords() ? sideText().opened + openedWords() : false; // a chat with no line yet (a search handed over from PathLynks)
    }
    function showOpenedNote(line) {
      if (destroyed || !panel.hidden) return;
      // Review (6 Dec): no note to show (no label, or the newest line is a question): open the chat as before, never leave nothing.
      if (!line || !nudge) { reveal(false); return; }
      openedNote = true;
      nudgeTimers.splice(0).forEach(function (t) { clearTimeout(t); });
      nudgeOpen.textContent = line;
      nudgeOpen.setAttribute("aria-label", line + ". " + (/[ऀ-ॿ]/.test(line) ? "चैट खोलें" : "Open chat"));
      nudge.hidden = false;
    }
    if (reopen && !page && !dead) {
      if (auth) { if (!keepClosed) reveal(false); }
      else {
        greeted = true;
        if (!keepClosed) reveal(false);
        restoreGuest().then(function (n) {
          if (!destroyed && !n && !hist.length) { greeted = false; reveal(false); }
          else if (n && (reopenSearch || keepClosed)) { var line = openedLine(); if (keepClosed) showOpenedNote(line); }
          resumeOutcome();
        }, function () { /* never thrown: restoreGuest catches */ });
      }
    } else if (sideBySide && !auth && !dead && peekGuestChatId(win)) {
      // 22 Dec: the visitor moves between the site's pages with the chat beside them. Their turns come back on every page (never after a crisis reply:
      // restoreGuest checks that), quietly: the chat stays closed.
      restoreGuest().then(function (n) { if (n) greeted = true; resumeOutcome(); }, function () { /* never thrown */ });
    }
    // R37-12: take what the chat before this one left (one use). It comes back only within CARRY_MS, never from a signed-in chat into a
    // guest one (sign-out drops it), and only for the floating layout. The student still presses Send; nothing is sent by itself.
    var carried = null, carriedDraft = "", carriedOpen = false, carriedSheet = null;
    try { carried = win[CARRY_KEY] || null; win[CARRY_KEY] = null; } catch (e) { carried = null; }
    if (carried && !page && !dead && carryNow() - carried.at >= 0 && carryNow() - carried.at <= CARRY_MS && !(carried.auth && !auth) && carried.path === carryPath()) {
      if (typeof carried.draft === "string" && carried.draft.trim() && carried.draft.length <= MAX_TEXT) carriedDraft = carried.draft;
      if (carriedDraft && !auth) { input.value = carriedDraft; updateCount(); carriedDraft = ""; }
      if (carried.auth && carried.sheet) carriedSheet = carried.sheet; // unsaved lines of the application draft, for the same student only
      if (carried.open && carried.auth) carriedOpen = true; // review 2: a signed-in chat reopens only for the same student (checked after ready)
      else if (carried.open && panel.hidden && !keepClosed) reveal(false); // review A: no focus steal (a phone keyboard); keepClosed wins
    }
    refreshControls();
    var ready = (async function () {
      if (!auth || !authValid) return false;
      arrivalReady=true; // G6 2B: from here a captured note may be offered by any later quiet list read (busy blocks the first)
      setBusy(true);
      var loaded = await refreshThreads(false, false, true);
      // 19 Dec (live): a 429 on the first list left a signed-in student with no chats and, by the host's next move, in guest mode. A 429 says nothing
      // about the login: say so calmly, wait as told (bounded) and read the list up to two more times. Only a real 401/403 ends signed-in mode.
      for (var sr = 0; !destroyed && !loaded && lastListStatus === 429 && sr < 2; sr++) {
        if (sr === 0) add('note', ui().busy);
        var longWait = lastRetryAfterMs > shortRetryMs;
        if (lastRetryAfterMs > 60000) break;
        var delay = longWait ? lastRetryAfterMs : Math.min(retryCapMs, lastRetryAfterMs || 3000);
        await new Promise(function (done) { setTimeout(done, delay); });
        if (destroyed) return false;
        loaded = await refreshThreads(true);
        if (longWait) break;
      }
      if (loaded) await bringArrival();
      if (destroyed) return false;
      setBusy(false);
      if (!loaded && keepClosed) reveal(false);
      if (!loaded && listConsent) { showConsentNote(); return false; } // no thread yet: the first Send starts one
      if (!loaded) { status.textContent = 'Could not load your chats. Please refresh or start a new chat.'; setSheets(true, false); return false; }
      if (!ownedThreads.length && reopenPortal) {
        arrivalReady=true; offerArrival();
        verifyPortal(portalPages.find(function (p) { return p.origin === pageOrigin; }));
        return true; // A read-only page check must never create a chat.
      }
      if (!ownedThreads.length) {
        if (keepClosed) reveal(false);
        var created=await newThread();
        arrivalReady=true;
        if (created && !offerArrival() && !reopen) offerLanding();
        return created;
      }
      var shown = await selectThread(ownedThreads[0].threadId);
      if (shown && arrivalNeedsChat()) await newThread();
      if (destroyed) return false;
      arrivalReady=true; openedAt=threadEpoch+"|"+hist.length;
      if (shown && !offerArrival() && !reopen) offerLanding();
      if (shown && activityArrival && ownsSelectedThread() && hist.length>=2) {
        var k=({n:"next",f:"form",l:"log"})[activityArrival[2]], last=hist[hist.length-1], ask=hist[hist.length-2];
        var arrived=journeyScope();
        if (last.cls==="bot" && last.text===activityHints[k] && ask.cls==="me" && activityIntent(ask.text)===k &&
            await activityMarker(activityArrival[1]+activityArrival[2])===reopenAt && await refreshProfile() &&
            await refreshThreads() && scopeVersion===arrived.version && !busy && !journey) {
          journey=arrived;
          if (journeyCurrent(arrived)) {
            if (k==="next") inspectActivity(arrived,k);
            else offerActivity(arrived,k,last.node);
          }
        }
      }
      if (shown && reopenSubjects) {
        var questions=hist.filter(function(row){return row.cls==="me";});
        var arrivalScope=scopeVersion;
        if (questions.length && wantsSubjects(questions[questions.length-1].text) &&
            await refreshProfile() && await refreshThreads() && arrivalScope===scopeVersion) checkSubjectTab();
      }
      if (shown && reopenPortal) verifyPortal(portalPages.find(function (p) { return p.origin === pageOrigin; }));
      if (shown && (reopenSearch || keepClosed) && !page) { var line = openedLine(); if (keepClosed) showOpenedNote(line); } else if (keepClosed) reveal(false); // SS-2: after the newest turns are drawn (SS-1)
      if (shown) resumeOutcome();
      return shown;
    })();
    // R37-12: a signed-in chat loads its thread first (which empties the box); the carried text goes back after that, into an empty box only.
    // Reviews A+B: a signed-in draft goes back only to the same student (the token's student id on both sides); unknown either side = dropped.
    if (carriedDraft || carriedOpen || carriedSheet) ready.then(function () {
      var same = !carried.auth || (!!carried.who && carryWho() === carried.who);
      if (same && carriedSheet && !destroyed && !draftLoaded && !Object.keys(draftWork).length) { draftWork = carriedSheet.work; draftAt = carriedSheet.at; }
      if (same && carriedOpen && !destroyed && panel.hidden && !keepClosed) reveal(false);
      if (same && carriedDraft && !destroyed && !dead && !input.value) { input.value = carriedDraft; updateCount(); }
      carriedDraft = ""; carriedOpen = false; carriedSheet = null;
    }, function () { carriedDraft = ""; carriedOpen = false; carriedSheet = null; });
    return {
      host: host, open: open, close: shut, attachVoice: attachVoice, setMode: setMode, voiceFailed: voiceFailed,
      ready: ready, destroy: destroy, refreshProfile: refreshProfile, refreshThreads: refreshThreads, selectThread: selectThread, newThread: newThread,
      mode: function () { return mode; }, pageInUse: pageInUse,
      history: function () { return hist.map(function (h) { return { kind: h.cls, text: h.text }; }); }
    };
  }

  // ---- bootstrap --------------------------------------------------------------------------------------------

  function init(scriptEl) {
    var doc = root.document;
    if (!doc || root.__vcWidgetMounted) return null;
    // 00050 (PL-35, vidysea-53): a host page loaded inside a frame (a report modal, a tool iframe) would mount a second chat. The widget mounts
    // only in the top window unless the host sets data-vc-allow-frame="true". Comparing self and top is allowed across origins.
    var framed = false;
    try { framed = root.self !== root.top; } catch (e) { framed = true; }
    if (framed && !(scriptEl && scriptEl.dataset && scriptEl.dataset.vcAllowFrame === "true")) return null;
    var cfg = parseConfig(scriptEl && scriptEl.dataset ? scriptEl.dataset : {}, scriptEl && scriptEl.src);
    if (root.console) cfg.warnings.forEach(function (w) { root.console.warn("vc-widget: " + w); });
    if (!cfg.ok) {
      if (root.console) root.console.error("vc-widget: " + cfg.errors.join("; "));
      return null;
    }
    if (cfg.mode === "open" && root.console) root.console.warn("vc-widget: no data-vc-key or data-vc-proxy set; sending without a partner key.");
    root.__vcWidgetMounted = true;
    var go = function () {
      var handle = mount(cfg, doc);
      if (!voiceAvailable(cfg)) return;
      if (root.VCWidgetVoice) { handle.attachVoice(root.VCWidgetVoice); return; }
      var url = voiceScriptUrl(scriptEl && scriptEl.src);
      if (!url) return;
      var s = doc.createElement("script");
      s.src = url;
      s.async = true;
      s.onload = function () { if (root.VCWidgetVoice) handle.attachVoice(root.VCWidgetVoice); };
      s.onerror = function () { handle.voiceFailed(); if (root.console) root.console.warn("vc-widget: the voice add-on did not load; text chat only."); };
      (doc.head || doc.documentElement).appendChild(s);
    };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", go); else go();
    return cfg;
  }

  var api = {
    VERSION: VERSION, HELP: HELP, FOOTER: FOOTER, UNAVAILABLE_TEXT: UNAVAILABLE_TEXT, VOICE_RENDERED: VOICE_RENDERED,
    MIN_W: MIN_W, MIN_H: MIN_H, THEME: THEME, clampRect: clampRect, popoutUrl: popoutUrl,
    SITE_SEARCH_PATH_RE: SITE_SEARCH_PATH_RE, OUTCOME_TURN_TEXT: OUTCOME_TURN_TEXT, SIGN_IN_TURN_TEXT: SIGN_IN_TURN_TEXT, PAGE_STATE_MAX_CHARS: PAGE_STATE_MAX_CHARS, readPageSnapshot: readPageSnapshot,
    parseConfig: parseConfig, buildRequest: buildRequest, parseRetryAfter: parseRetryAfter, sanitizeUrl: sanitizeUrl,
    DRAFT_ROWS: DRAFT_ROWS, DRAFT_DOCS: DRAFT_DOCS, DRAFTS_MAX: DRAFTS_MAX, DRAFT_TEXT: DRAFT_TEXT, // compared with the API's own list by a test
    GUEST_CHAT_KEY: GUEST_CHAT_KEY, guestChatId: guestChatId, peekGuestChatId: peekGuestChatId, dropGuestChatId: dropGuestChatId,
    normalizeReply: normalizeReply, send: send, contrastText: contrastText, mount: mount, init: init,
    createTokenSession: createTokenSession, createDirectClient: createDirectClient,
    voiceAvailable: voiceAvailable, voiceScriptUrl: voiceScriptUrl, voiceFallbackText: voiceFallbackText, voiceErrorNotice: voiceErrorNotice
  };

  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (root && root.document) {
    root.VCWidget = api;
    if (root.document.currentScript && root.document.currentScript.getAttribute("data-vc-manual") !== "true") init(root.document.currentScript);
  }
})(typeof window !== "undefined" ? window : globalThis);
