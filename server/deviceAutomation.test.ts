import assert from "node:assert/strict";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import {
  isAllowedAutomationUrl,
  parseDeviceAutomationCommand,
  resolveKnownMobileApp,
} from "./deviceAutomation.ts";

test("resolveKnownMobileApp matches exact aliases and fuzzy typos like 'ingarram' / 'engarram'", () => {
  assert.equal(resolveKnownMobileApp("Instagram")?.packageName, "com.instagram.android");
  assert.equal(resolveKnownMobileApp("ingarram")?.packageName, "com.instagram.android");
  assert.equal(resolveKnownMobileApp("engarram")?.packageName, "com.instagram.android");
  assert.equal(resolveKnownMobileApp("instgram")?.packageName, "com.instagram.android");
  assert.equal(resolveKnownMobileApp("whatsap")?.packageName, "com.whatsapp");
  assert.equal(resolveKnownMobileApp("yt")?.packageName, "com.google.android.youtube");

  // Reserved non-app workspace / conceptual words must never trigger app launches
  assert.equal(resolveKnownMobileApp("plugins"), null);
  assert.equal(resolveKnownMobileApp("settings"), null);
  assert.equal(resolveKnownMobileApp("hologram"), null);
  assert.equal(resolveKnownMobileApp("file"), null);
  assert.equal(resolveKnownMobileApp("chatbot"), null);
});

test("parseDeviceAutomationCommand handles Hinglish, Hindi, and English app/search/maps commands", () => {
  const insta = parseDeviceAutomationCommand("ingarram open karo");
  assert.ok(insta);
  assert.equal(insta.isCommand, true);
  assert.equal(insta.actionType, "open_app");
  assert.equal(insta.targetName, "Instagram");
  assert.equal(insta.packageName, "com.instagram.android");
  assert.equal(insta.webUrl, "https://www.instagram.com/");
  assert.equal(insta.supportsWeb, true);
  assert.equal(insta.requiresConfirmation, false);

  const yt = parseDeviceAutomationCommand("YouTube par lofi music chalao");
  assert.ok(yt);
  assert.equal(yt.actionType, "search_in_app");
  assert.equal(yt.targetName, "YouTube");
  assert.equal(yt.webUrl, "https://www.youtube.com/results?search_query=lofi%20music");

  const maps = parseDeviceAutomationCommand("Maps par Pune station dikhao");
  assert.ok(maps);
  assert.equal(maps.actionType, "open_maps");
  assert.equal(maps.targetName, "Google Maps");
  assert.equal(maps.webUrl, "https://www.google.com/maps/search/?api=1&query=Pune%20station");
  assert.equal(maps.deepLinkUrl, "geo:0,0?q=Pune%20station");
});

test("parseDeviceAutomationCommand handles native hardware, settings, clock, and accessibility commands", () => {
  const torchOn = parseDeviceAutomationCommand("flashlight on karo");
  assert.ok(torchOn);
  assert.equal(torchOn.actionType, "flashlight");
  assert.equal(torchOn.flashlightOn, true);
  assert.equal(torchOn.supportsWeb, false);
  assert.equal(torchOn.supportsAndroidNative, true);

  const volUp = parseDeviceAutomationCommand("volume up");
  assert.ok(volUp);
  assert.equal(volUp.actionType, "volume");
  assert.equal(volUp.volumeDirection, "up");

  const wifi = parseDeviceAutomationCommand("Wi-Fi settings open karo");
  assert.ok(wifi);
  assert.equal(wifi.actionType, "device_setting");
  assert.equal(wifi.settingTarget, "wifi");

  const alarm = parseDeviceAutomationCommand("set alarm for 7:30 am");
  assert.ok(alarm);
  assert.equal(alarm.actionType, "set_alarm");
  assert.equal(alarm.alarmHour, 7);
  assert.equal(alarm.alarmMinute, 30);

  const timer = parseDeviceAutomationCommand("set timer for 5 minutes");
  assert.ok(timer);
  assert.equal(timer.actionType, "set_timer");
  assert.equal(timer.timerSeconds, 300);

  const scroll = parseDeviceAutomationCommand("scroll down");
  assert.ok(scroll);
  assert.equal(scroll.actionType, "accessibility");
  assert.equal(scroll.accessibilityAction, "scroll_down");
  assert.equal(scroll.requiresAccessibility, true);

  const back = parseDeviceAutomationCommand("go back");
  assert.ok(back);
  assert.equal(back.actionType, "accessibility");
  assert.equal(back.accessibilityAction, "back");
});

test("parseDeviceAutomationCommand enforces confirmation on sensitive actions and rejects unsafe URLs or false positives", () => {
  const callCmd = parseDeviceAutomationCommand("call +919876543210");
  assert.ok(callCmd);
  assert.equal(callCmd.actionType, "dial_call");
  assert.equal(callCmd.requiresConfirmation, true);
  assert.equal(callCmd.webUrl, "tel:+919876543210");

  const waCmd = parseDeviceAutomationCommand("whatsapp par 9876543210 ko hello bhejo");
  assert.ok(waCmd);
  assert.equal(waCmd.actionType, "send_whatsapp_message");
  assert.equal(waCmd.requiresConfirmation, true);
  assert.equal(waCmd.webUrl, "https://wa.me/9876543210?text=hello");

  const tapCmd = parseDeviceAutomationCommand("tap Submit button");
  assert.ok(tapCmd);
  assert.equal(tapCmd.actionType, "accessibility");
  assert.equal(tapCmd.accessibilityAction, "click_text");
  assert.equal(tapCmd.accessibilityTargetText, "Submit");
  assert.equal(tapCmd.requiresConfirmation, true);

  // False-positive protection
  assert.equal(parseDeviceAutomationCommand("What is Instagram algorithm?"), null);
  assert.equal(parseDeviceAutomationCommand("open plugins"), null);
  assert.equal(parseDeviceAutomationCommand("open hologram"), null);
  assert.equal(parseDeviceAutomationCommand("What is 25 * 48?"), null);
  assert.equal(parseDeviceAutomationCommand("Explain Python open file function"), null);

  // Unsafe URL schemes and local/private targets must be blocked
  assert.equal(isAllowedAutomationUrl("https://www.instagram.com/"), true);
  assert.equal(isAllowedAutomationUrl("tel:+919876543210"), true);
  assert.equal(isAllowedAutomationUrl("sms:+919876543210?body=hello"), true);
  assert.equal(isAllowedAutomationUrl("mailto:alice@example.com"), true);
  assert.equal(isAllowedAutomationUrl("geo:0,0?q=Pune"), true);
  assert.equal(isAllowedAutomationUrl("javascript:alert(1)"), false);
  assert.equal(isAllowedAutomationUrl("data:text/html,<script>"), false);
  assert.equal(isAllowedAutomationUrl("file:///etc/passwd"), false);
  assert.equal(isAllowedAutomationUrl("vbscript:msgbox(1)"), false);
  assert.equal(parseDeviceAutomationCommand("open javascript:alert(1)"), null);
  assert.equal(parseDeviceAutomationCommand("open file:///etc/passwd"), null);
  assert.equal(parseDeviceAutomationCommand("open http://localhost:3000"), null);

  // Invalid phone numbers rejected
  assert.equal(parseDeviceAutomationCommand("call 123"), null);
  assert.equal(parseDeviceAutomationCommand("call 00000000"), null);
  assert.equal(parseDeviceAutomationCommand("whatsapp par 11111111 ko hi bhejo"), null);
});

test("parseDeviceAutomationCommand supports SMS, Email, and direct safe websites with confirmation gating", () => {
  const smsEn = parseDeviceAutomationCommand("sms +919876543210 I am running late");
  assert.ok(smsEn);
  assert.equal(smsEn.actionType, "send_sms");
  assert.equal(smsEn.requiresConfirmation, true);
  assert.equal(smsEn.phoneNumber, "+919876543210");
  assert.equal(smsEn.webUrl, "sms:+919876543210?body=I%20am%20running%20late");

  const smsHi = parseDeviceAutomationCommand("9876543210 ko sms bhejo meeting at 5");
  assert.ok(smsHi);
  assert.equal(smsHi.actionType, "send_sms");
  assert.equal(smsHi.requiresConfirmation, true);
  assert.equal(smsHi.webUrl, "sms:9876543210?body=meeting%20at%205");

  const emailEn = parseDeviceAutomationCommand(
    "email alice@example.com subject Project Update body All systems ready"
  );
  assert.ok(emailEn);
  assert.equal(emailEn.actionType, "send_email");
  assert.equal(emailEn.requiresConfirmation, true);
  assert.equal(
    emailEn.webUrl,
    "mailto:alice@example.com?subject=Project%20Update&body=All%20systems%20ready"
  );

  const emailHi = parseDeviceAutomationCommand("alice@example.com ko email bhejo hello");
  assert.ok(emailHi);
  assert.equal(emailHi.actionType, "send_email");
  assert.equal(emailHi.requiresConfirmation, true);
  assert.equal(emailHi.webUrl, "mailto:alice@example.com?body=hello");

  const siteCmd = parseDeviceAutomationCommand("wikipedia.org kholo");
  assert.ok(siteCmd);
  assert.equal(siteCmd.actionType, "open_app");
  assert.equal(siteCmd.webUrl, "https://wikipedia.org/");
  assert.equal(siteCmd.supportsWeb, true);
  assert.equal(siteCmd.requiresConfirmation, false);
});

test("executeAetherBrainTurn handles 'ingarram open karo' deterministically with deviceAutomation meta", async () => {
  let metaReceived: Record<string, unknown> | undefined;
  const result = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "ingarram open karo" }],
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
    webSearch: true,
    onMeta: (meta) => {
      metaReceived = meta as unknown as Record<string, unknown>;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.inferenceStatus, "deterministic");
  assert.ok(result.deviceAutomation);
  assert.equal(result.deviceAutomation.targetName, "Instagram");
  assert.equal(result.deviceAutomation.packageName, "com.instagram.android");
  assert.equal(result.deviceAutomation.webUrl, "https://www.instagram.com/");
  assert.ok(metaReceived?.deviceAutomation);
  assert.ok(/Instagram/i.test(result.reply));
  assert.equal(/Missing GEMINI_API_KEY|No active Generative LLM/i.test(result.reply), false);
});

test("executeAetherBrainTurn emits confirmation-gated metadata for SMS and email across unified Central Brain", async () => {
  const smsTurn = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "sms +919876543210 hello" }],
    modelRouterPref: { mode: "auto", operatingMode: "auto" },
    webSearch: false,
  });
  assert.equal(smsTurn.ok, true);
  assert.equal(smsTurn.deviceAutomation?.actionType, "send_sms");
  assert.equal(smsTurn.deviceAutomation?.requiresConfirmation, true);

  const mapsTurn = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Maps par Pune station dikhao" }],
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
    webSearch: false,
  });
  assert.equal(mapsTurn.ok, true);
  assert.equal(mapsTurn.deviceAutomation?.actionType, "open_maps");
  assert.equal(
    mapsTurn.deviceAutomation?.webUrl,
    "https://www.google.com/maps/search/?api=1&query=Pune%20station"
  );
});

test("parseDeviceAutomationCommand handles multi-step Instagram, WhatsApp, Telegram, Gmail, YouTube, and Maps commands", () => {
  const dmList = parseDeviceAutomationCommand("Instagram open karo aur latest messages dikhao.");
  assert.ok(dmList);
  assert.equal(dmList.actionType, "open_messages");
  assert.equal(dmList.webUrl, "https://www.instagram.com/direct/inbox/");
  assert.equal(dmList.steps?.map((s) => s.code).join("->"), "OPEN_APP->OPEN_MESSAGES");

  const openChat = parseDeviceAutomationCommand("Instagram par Rahul ki chat kholo.");
  assert.ok(openChat);
  assert.equal(openChat.actionType, "open_chat");
  assert.equal(openChat.recipientName, "Rahul");
  assert.equal(openChat.requiresDisambiguation, true);
  assert.ok((openChat.ambiguousCandidates?.length ?? 0) >= 2);

  const instaSend = parseDeviceAutomationCommand(
    "Instagram kholo aur Rahul ko message bhejo: Hello bro."
  );
  assert.ok(instaSend);
  assert.equal(instaSend.actionType, "prepare_message");
  assert.equal(instaSend.recipientName, "Rahul");
  assert.equal(instaSend.messageText, "Hello bro");
  assert.equal(instaSend.requiresConfirmation, true);
  assert.equal(instaSend.requiresDisambiguation, true);
  assert.equal(
    instaSend.steps?.map((s) => s.code).join("->"),
    "OPEN_APP->OPEN_MESSAGES->FIND_RECIPIENT->PREPARE_MESSAGE->CONFIRM->SEND_MESSAGE"
  );

  const instaExact = parseDeviceAutomationCommand(
    "Instagram kholo, @rahul_dev ki chat open karo aur Hello bro bhejo."
  );
  assert.ok(instaExact);
  assert.equal(instaExact.recipientHandle, "rahul_dev");
  assert.equal(instaExact.requiresDisambiguation, false);
  assert.equal(instaExact.messageText, "Hello bro");
  assert.equal(instaExact.requiresConfirmation, true);

  const waMulti = parseDeviceAutomationCommand(
    "WhatsApp kholo aur 9876543210 ko message bhejo: Hello."
  );
  assert.ok(waMulti);
  assert.equal(waMulti.actionType, "send_whatsapp_message");
  assert.equal(waMulti.requiresConfirmation, true);
  assert.equal(waMulti.webUrl, "https://wa.me/9876543210?text=Hello");

  const tgMulti = parseDeviceAutomationCommand(
    "Telegram kholo aur @rahul_dev ko message bhejo: Hi"
  );
  assert.ok(tgMulti);
  assert.equal(tgMulti.appId, "telegram");
  assert.equal(tgMulti.webUrl, "https://t.me/rahul_dev");
  assert.equal(tgMulti.requiresConfirmation, true);

  const gmailMulti = parseDeviceAutomationCommand(
    "Gmail kholo aur alice@example.com ko email bhejo subject Status body Ready"
  );
  assert.ok(gmailMulti);
  assert.equal(gmailMulti.actionType, "send_email");
  assert.match(gmailMulti.webUrl || "", /mail\.google\.com/);
  assert.match(gmailMulti.deepLinkUrl || "", /^mailto:alice@example\.com/);

  const ytMulti = parseDeviceAutomationCommand("YouTube kholo aur lofi music chalao.");
  assert.ok(ytMulti);
  assert.equal(ytMulti.actionType, "search_in_app");
  assert.equal(ytMulti.steps?.map((s) => s.code).join("->"), "OPEN_APP->SEARCH_AND_OPEN");

  const mapsMulti = parseDeviceAutomationCommand("Maps kholo aur Pune railway station dikhao.");
  assert.ok(mapsMulti);
  assert.equal(mapsMulti.actionType, "open_maps");
  assert.equal(mapsMulti.steps?.map((s) => s.code).join("->"), "OPEN_APP->OPEN_LOCATION");
});

test("parseDeviceAutomationCommand resolves context-aware follow-up edits, app switching, and cancellation", () => {
  const initial = parseDeviceAutomationCommand(
    "Instagram kholo aur Rahul ko message bhejo: Hello bro."
  );
  assert.ok(initial);
  const history = [
    { role: "user", content: "Instagram kholo aur Rahul ko message bhejo: Hello bro." },
    { role: "assistant", content: initial.confirmationReply, deviceAutomation: initial as unknown as Record<string, unknown> },
  ];

  // Edit text inside active draft
  const edited = parseDeviceAutomationCommand("Message mein Hello ki jagah Hi likho.", { history });
  assert.ok(edited);
  assert.equal(edited.appId, "instagram");
  assert.equal(edited.recipientName, "Rahul");
  assert.equal(edited.messageText, "Hi bro");

  // Switch app while keeping recipient + updated message
  const history2 = [
    ...history,
    { role: "user", content: "Message mein Hello ki jagah Hi likho." },
    { role: "assistant", content: edited.confirmationReply, deviceAutomation: edited as unknown as Record<string, unknown> },
  ];
  const switched = parseDeviceAutomationCommand("Nahi, WhatsApp par bhejo.", { history: history2 });
  assert.ok(switched);
  assert.equal(switched.appId, "whatsapp");
  assert.equal(switched.recipientName, "Rahul");
  assert.equal(switched.messageText, "Hi bro");

  // Contextual follow-up recipient without fabricating missing message
  const justApp = parseDeviceAutomationCommand("Instagram open karo.");
  assert.ok(justApp);
  const followRec = parseDeviceAutomationCommand("Ab Rahul ko message bhejo.", {
    history: [
      { role: "user", content: "Instagram open karo." },
      { role: "assistant", content: justApp.confirmationReply, deviceAutomation: justApp as unknown as Record<string, unknown> },
    ],
  });
  assert.ok(followRec);
  assert.equal(followRec.appId, "instagram");
  assert.equal(followRec.recipientName, "Rahul");
  assert.equal(followRec.messageText, undefined);
  assert.equal(followRec.executionStatus, "requires_user_action");

  // Cancel active workflow
  const cancelled = parseDeviceAutomationCommand("Cancel karo.", { history: history2 });
  assert.ok(cancelled);
  assert.equal(cancelled.actionType, "cancel_workflow");
  assert.equal(cancelled.executionStatus, "cancelled");
  assert.equal(cancelled.requiresConfirmation, false);
});

test("executeAetherBrainTurn builds real playable 2D Canvas game for 'Open vs code and make 2d gama'", async () => {
  const res = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Open vs code and make 2d gama" }],
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
    webSearch: false,
  });

  assert.equal(res.ok, true);
  assert.ok(res.deviceAutomation);
  assert.equal(res.deviceAutomation.actionType, "workspace_build");
  assert.ok(res.deviceAutomation.projectId);
  assert.match(res.deviceAutomation.previewUrl || "", /^\/api\/ide\/projects\/.+\/preview\/index\.html$/);
  assert.match(res.deviceAutomation.vscodeUri || "", /^vscode:\/\/file\//);
  assert.equal(res.deviceAutomation.steps?.every((s) => s.status === "completed"), true);
});

