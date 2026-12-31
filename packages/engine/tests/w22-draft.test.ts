// 31 Dec 2026 (w22, S-31): which asks are about the application sheet and which about the essay, and how a told project line is cut. Made-up data only.
import test from "node:test";
import assert from "node:assert/strict";
import { applicationAskNamesNoEssay } from "../src/student/classify.js";
import { toldParts } from "../src/student/lang.js";

test("w22 draft: an application ask with no essay in it is the sheet", () => {
  for (const q of ["Help me draft my application for a masters in computer science at TU Munich. Draft only, do not submit anything.", "write me an application for TU Munich", "draft my application, no essay", "fill my application form without an SOP", "TU Munich ke liye meri application bana do",
    "mera application form bhar do, essay nahi chahiye", "टीयू म्यूनिख के लिए मेरा आवेदन तैयार करो", "मेरा आवेदन भर दो, निबंध नहीं"]) assert.equal(applicationAskNamesNoEssay(q), true, q);
});
test("w22 draft: an ask that names or means the essay keeps the model's reading", () => {
  for (const q of ["write the statement of purpose for my application", "write about myself for the application", "my story for the application", "tell why this university in my application", "help me write why i chose this course for the form", "fill my form with why I want this course",
    "apply ke liye meri kahani likho", "application ke liye mere baare mein likho", "application ke liye mere bare mein likho", "application ke liye khud ke bare mein", "apply to TUM: write about my achievements", "application: describe my robotics project", "help me write my application to TU Munich", "write the text of my application", "avedan patra likho", "आवेदन के लिए मेरा निबंध लिखो", "आवेदन के लिए मेरी कहानी लिखो", "आवेदन में लिखो कि मैं यह कोर्स क्यों करना चाहता हूँ", "what is my next step?"]) assert.equal(applicationAskNamesNoEssay(q), false, q);
});
test("w22 draft: a told line is never cut at an abbreviation's stop", () => {
  for (const [v, name] of [["B.Tech. mini project on IoT", "B.Tech. mini project on IoT"], ["Dr. Rao's lab assistant", "Dr. Rao's lab assistant"], ["St. Mary's robotics club, we met every Friday after the last class", "St. Mary's robotics club"], ["Rs. 5 lakh fund drive", "Rs. 5 lakh fund drive"],
    ["Drone project. The battery died after two minutes of flight", "Drone project"], ["robot, drone and app", "robot, drone and app"], ["drone project, line follower robot", "drone project"], ["...", ""], ["- , -", ""]] as const) assert.equal(toldParts(v).name, name, v);
});
test("w22 draft: only a told change asks what was learnt from the change", () => {
  for (const v of ["drone building project, The battery died after 2 minutes, so I used a lighter frame", "app, the login was slow for everyone, then we changed the server", "robot, motor garam ho raha tha isliye chhota gear lagaya", "ड्रोन, बैटरी जल्दी ख़त्म होती थी इसलिए फ्रेम बदल दिया", "ड्रोन, बैटरी जल्दी ख़त्म होती थी तो मोटर बदली"]) assert.equal(toldParts(v).change, true, v);
  for (const v of ["robot, so many people came to see it at the fair", "climate club, a change awareness drive in five villages", "app, used by forty students of my school daily", "quiz team, and then the state round in Pune last year", "robot, we have not changed anything in it so far", "रोबोट, हमने इसमें अब तक कुछ भी नहीं बदला है"]) assert.equal(toldParts(v).change, false, v);
});
