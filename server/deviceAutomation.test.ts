import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { executeAetherBrainTurn } from "./aetherBrain.ts";
import {
  isAllowedAutomationUrl,
  parseDeviceAutomationCommand,
  resolveKnownMobileApp,
} from "./deviceAutomation.ts";
import { deleteManagedItem, readManagedFileForDownload } from "./fileAutomation.ts";
import { deleteIdeProject, readIdeFile } from "./ideWorkspace.ts";
import { analyzeScreenContext } from "./screenUnderstanding.ts";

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
  assert.equal(
    ytMulti.steps?.map((s) => s.code).join("->"),
    "OPEN_APP->NAVIGATE_UI->FILL_FIELD->SEARCH_AND_OPEN"
  );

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

  try {
    assert.equal(res.ok, true);
    assert.ok(res.deviceAutomation);
    assert.equal(res.deviceAutomation.actionType, "workspace_build");
    assert.ok(res.deviceAutomation.projectId);
    assert.match(res.deviceAutomation.previewUrl || "", /^\/api\/ide\/projects\/.+\/preview\/index\.html$/);
    assert.match(res.deviceAutomation.vscodeUri || "", /^vscode:\/\/file\//);
    assert.equal(res.deviceAutomation.steps?.every((s) => s.status === "completed"), true);
  } finally {
    if (res.deviceAutomation?.projectId) {
      deleteIdeProject(res.deviceAutomation.projectId);
    }
  }
});

test("Automation 3.0 handles Instagram DP change with attached photo preview, follow-up photo binding, and confirmation gating", () => {
  const withoutPhoto = parseDeviceAutomationCommand(
    "Instagram kholo aur meri DP change karke ye selected photo laga do."
  );
  assert.ok(withoutPhoto);
  assert.equal(withoutPhoto.actionType, "profile_update");
  assert.equal(withoutPhoto.appId, "instagram");
  assert.equal(withoutPhoto.safetyRisk, "confirm_profile");
  assert.equal(withoutPhoto.requiresConfirmation, true);
  assert.equal(withoutPhoto.executionStatus, "requires_user_action");
  assert.equal(
    withoutPhoto.steps?.map((s) => s.code).join("->"),
    "OPEN_APP->NAVIGATE_UI->NAVIGATE_UI->SELECT_MEDIA->PREVIEW->CONFIRM->EXECUTE_ACTION"
  );

  const samplePngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
  const withPhoto = parseDeviceAutomationCommand(
    "Instagram kholo aur meri DP change karke ye selected photo laga do.",
    {
      attachments: [
        {
          id: "img-1",
          name: "avatar.png",
          mimeType: "image/png",
          size: 68,
          dataBase64: samplePngBase64,
        },
      ],
    }
  );
  assert.ok(withPhoto);
  assert.equal(withPhoto.actionType, "profile_update");
  assert.equal(withPhoto.executionStatus, "awaiting_confirmation");
  assert.equal(withPhoto.selectedMedia?.length, 1);
  assert.equal(withPhoto.selectedMedia?.[0].name, "avatar.png");
  assert.match(withPhoto.selectedMedia?.[0].previewDataUrl || "", /^data:image\/png;base64,/);

  // Follow-up photo attachment updates the waiting DP workflow
  const followPhoto = parseDeviceAutomationCommand("Ye selected photo laga do", {
    history: [
      { role: "user", content: "Instagram kholo aur meri DP change karke ye selected photo laga do." },
      {
        role: "assistant",
        content: withoutPhoto.confirmationReply,
        deviceAutomation: withoutPhoto as unknown as Record<string, unknown>,
      },
    ],
    attachments: [
      {
        id: "img-2",
        name: "portrait.jpg",
        mimeType: "image/jpeg",
        size: 68,
        dataBase64: samplePngBase64,
      },
    ],
  });
  assert.ok(followPhoto);
  assert.equal(followPhoto.actionType, "profile_update");
  assert.equal(followPhoto.executionStatus, "awaiting_confirmation");
  assert.equal(followPhoto.selectedMedia?.[0].name, "portrait.jpg");
});

test("Automation 3.0 handles YouTube tutorial playback, named Gmail compose with follow-ups, and UI gestures", () => {
  const yt = parseDeviceAutomationCommand(
    "YouTube kholo aur Minecraft tutorials search karke chalao."
  );
  assert.ok(yt);
  assert.equal(yt.actionType, "search_in_app");
  assert.equal(yt.appId, "youtube");
  assert.equal(yt.query, "Minecraft tutorials");
  assert.equal(yt.webUrl, "https://www.youtube.com/results?search_query=Minecraft%20tutorials");
  assert.equal(
    yt.steps?.map((s) => s.code).join("->"),
    "OPEN_APP->NAVIGATE_UI->FILL_FIELD->SEARCH_AND_OPEN"
  );

  const gmailNamed = parseDeviceAutomationCommand(
    "Gmail kholo aur Rahul ko email likhkar bhejo."
  );
  assert.ok(gmailNamed);
  assert.equal(gmailNamed.actionType, "send_email");
  assert.equal(gmailNamed.appId, "gmail");
  assert.equal(gmailNamed.recipientName, "Rahul");
  assert.equal(gmailNamed.requiresConfirmation, true);
  assert.equal(gmailNamed.requiresDisambiguation, true);
  assert.equal(gmailNamed.ambiguousCandidates?.[0].handle, "rahul@gmail.com");

  const gmailFollow = parseDeviceAutomationCommand(
    "rahul.dev@gmail.com ko subject Sprint Demo aur body Slides ready hain",
    {
      history: [
        { role: "user", content: "Gmail kholo aur Rahul ko email likhkar bhejo." },
        {
          role: "assistant",
          content: gmailNamed.confirmationReply,
          deviceAutomation: gmailNamed as unknown as Record<string, unknown>,
        },
      ],
    }
  );
  assert.ok(gmailFollow);
  assert.equal(gmailFollow.actionType, "send_email");
  assert.equal(gmailFollow.recipientHandle, "rahul.dev@gmail.com");
  assert.equal(gmailFollow.subjectText, "Sprint Demo");
  assert.equal(gmailFollow.messageText, "Slides ready hain");
  assert.match(gmailFollow.webUrl || "", /mail\.google\.com/);

  const swipeLeft = parseDeviceAutomationCommand("swipe left");
  assert.ok(swipeLeft);
  assert.equal(swipeLeft.actionType, "ui_interaction");
  assert.equal(swipeLeft.accessibilityAction, "swipe_left");

  const typeInto = parseDeviceAutomationCommand('type "Minecraft" into search bar');
  assert.ok(typeInto);
  assert.equal(typeInto.actionType, "ui_interaction");
  assert.equal(typeInto.accessibilityAction, "type_into");
  assert.equal(typeInto.inputText, "Minecraft");
  assert.equal(typeInto.fieldHint, "search bar");
  assert.equal(typeInto.accessibilityTargetText, "search bar::Minecraft");

  const inspectCmd = parseDeviceAutomationCommand("analyze screen");
  assert.ok(inspectCmd);
  assert.equal(inspectCmd.actionType, "ui_interaction");
  assert.equal(inspectCmd.accessibilityAction, "inspect_screen");
});

test("executeAetherBrainTurn generates, tests, auto-fixes, snapshots, and prepares ZIP export for 3D racing game", async () => {
  const res = await executeAetherBrainTurn({
    messages: [
      {
        role: "user",
        content: "VS Code kholo aur ek complete playable 3D racing game banao.",
      },
    ],
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
    webSearch: false,
  });

  const projectId = res.deviceAutomation?.projectId;
  try {
    assert.equal(res.ok, true);
    assert.ok(res.deviceAutomation);
    assert.equal(res.deviceAutomation.actionType, "workspace_build");
    assert.equal(res.deviceAutomation.projectKind, "game-3d");
    assert.ok(projectId);
    assert.ok(res.deviceAutomation.snapshotId);
    assert.match(
      res.deviceAutomation.exportZipUrl || "",
      /^\/api\/ide\/projects\/.+\/export\.zip$/
    );
    assert.equal(res.deviceAutomation.verificationReport?.diagnosticsOk, true);
    assert.equal(res.deviceAutomation.verificationReport?.testsOk, true);
    assert.equal(res.deviceAutomation.steps?.every((s) => s.status === "completed"), true);

    const physicsFile = readIdeFile(projectId, "physics.mjs");
    assert.match(physicsFile.content, /stepVehiclePhysics/);
    const game3dFile = readIdeFile(projectId, "game3d.js");
    assert.match(game3dFile.content, /\/api\/ide\/vendor\/three\.module\.js/);
  } finally {
    if (projectId) {
      deleteIdeProject(projectId);
    }
  }
});

test("executeAetherBrainTurn creates real managed folder, organizes attached photos, provides download links, and gates deletion", async () => {
  const folderName = `Test_Trip_${Date.now().toString(36)}`;
  const samplePngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

  try {
    const res = await executeAetherBrainTurn({
      messages: [
        {
          role: "user",
          content: `Mere phone mein "${folderName}" folder banao aur selected photos usmein organize karo.`,
          attachments: [
            {
              name: "sunset.png",
              mimeType: "image/png",
              dataBase64: samplePngBase64,
            },
          ],
        },
      ],
      modelRouterPref: { mode: "auto", operatingMode: "offline" },
      webSearch: false,
    });

    assert.equal(res.ok, true);
    assert.ok(res.deviceAutomation);
    assert.equal(res.deviceAutomation.actionType, "file_management");
    assert.equal(res.deviceAutomation.targetFolderName, folderName);
    assert.equal(res.deviceAutomation.organizedFiles?.length, 1);
    const saved = res.deviceAutomation.organizedFiles?.[0];
    assert.ok(saved);
    assert.equal(saved.name, "sunset.png");
    assert.match(saved.downloadUrl, /\/api\/automation\/files\/download\?/);

    const readBack = readManagedFileForDownload(folderName, "sunset.png");
    assert.equal(readBack.safeName, "sunset.png");
    assert.equal(fs.statSync(readBack.filePath).size > 0, true);
    assert.equal(res.deviceAutomation.steps?.every((s) => s.status === "completed"), true);

    const deleteCmd = parseDeviceAutomationCommand(`Delete folder "${folderName}"`);
    assert.ok(deleteCmd);
    assert.equal(deleteCmd.actionType, "file_management");
    assert.equal(deleteCmd.safetyRisk, "confirm_delete");
    assert.equal(deleteCmd.requiresConfirmation, true);
    assert.equal(deleteCmd.executionStatus, "awaiting_confirmation");
  } finally {
    try {
      deleteManagedItem({ folderName });
    } catch {
      // Ignore cleanup errors if folder was never created
    }
  }
});

test("analyzeScreenContext extracts UI targets on normal screens and halts strictly on password, OTP, or CAPTCHA gates", () => {
  const safeHierarchy = JSON.stringify({
    packageName: "com.instagram.android",
    nodeCount: 3,
    hasPasswordField: false,
    hasOtpOrCaptcha: false,
    hasSensitiveGate: false,
    nodes: [
      { text: "Profile", clickable: true, editable: false, scrollable: false, isPassword: false, bounds: "[0,1800][200,1920]" },
      { text: "Edit profile", clickable: true, editable: false, scrollable: false, isPassword: false, bounds: "[40,500][400,580]" },
      { hint: "Bio", clickable: false, editable: true, scrollable: false, isPassword: false, bounds: "[40,650][900,760]" },
    ],
  });

  const safeResult = analyzeScreenContext({
    hierarchyJson: safeHierarchy,
    currentGoal: "Edit profile",
  });
  assert.equal(safeResult.blockedBySecurityGate, false);
  assert.equal(safeResult.recommendedNextAction?.action, "click_text");
  assert.equal(safeResult.recommendedNextAction?.target, "Edit profile");

  const otpHierarchy = JSON.stringify({
    packageName: "com.instagram.android",
    nodeCount: 2,
    hasPasswordField: false,
    hasOtpOrCaptcha: true,
    hasSensitiveGate: true,
    nodes: [
      { text: "Enter 6-digit OTP verification code", clickable: false, editable: true, scrollable: false, isPassword: false },
      { text: "Verify", clickable: true, editable: false, scrollable: false, isPassword: false },
    ],
  });

  const blockedResult = analyzeScreenContext({
    hierarchyJson: otpHierarchy,
    currentGoal: "Change profile photo",
  });
  assert.equal(blockedResult.blockedBySecurityGate, true);
  assert.equal(blockedResult.recommendedNextAction?.action, "user_assist");
  assert.match(blockedResult.securityGateReason || "", /OTP|CAPTCHA|security/i);
});

test("parseDeviceAutomationCommand and executeAetherBrainTurn handle 'Open ingarram and massage sagar jagat' and voice-typo messaging", async () => {
  const cmd = parseDeviceAutomationCommand("Open ingarram and massage sagar jagat");
  assert.ok(cmd);
  assert.equal(cmd.isCommand, true);
  assert.equal(cmd.appId, "instagram");
  assert.equal(cmd.actionType, "prepare_message");
  assert.equal(cmd.targetName, "Instagram");
  assert.equal(cmd.recipientName, "sagar jagat");
  assert.equal(cmd.messageText, undefined);
  assert.equal(cmd.requiresConfirmation, true);
  assert.equal(cmd.requiresDisambiguation, true);
  assert.equal(cmd.executionStatus, "requires_user_action");
  assert.equal(cmd.webUrl, "https://www.instagram.com/direct/inbox/");

  const follow = parseDeviceAutomationCommand("say Hello bhai", {
    history: [
      { role: "user", content: "Open ingarram and massage sagar jagat" },
      { role: "assistant", content: cmd.confirmationReply, deviceAutomation: cmd },
    ],
  });
  assert.ok(follow);
  assert.equal(follow.appId, "instagram");
  assert.equal(follow.recipientName, "sagar jagat");
  assert.equal(follow.messageText, "Hello bhai");
  assert.equal(follow.executionStatus, "awaiting_confirmation");

  const withBody = parseDeviceAutomationCommand(
    "Open instagram and message Sagar Jagat saying Hello bro"
  );
  assert.ok(withBody);
  assert.equal(withBody.appId, "instagram");
  assert.equal(withBody.recipientName, "Sagar Jagat");
  assert.equal(withBody.messageText, "Hello bro");

  const dmHandle = parseDeviceAutomationCommand("Open Instagram and dm @sagar_jagat: Hey");
  assert.ok(dmHandle);
  assert.equal(dmHandle.actionType, "prepare_message");
  assert.equal(dmHandle.recipientHandle, "sagar_jagat");
  assert.equal(dmHandle.messageText, "Hey");

  const directMsg = parseDeviceAutomationCommand("massage sagar jagat on ingarram");
  assert.ok(directMsg);
  assert.equal(directMsg.appId, "instagram");
  assert.equal(directMsg.recipientName, "sagar jagat");

  const hiMsg = parseDeviceAutomationCommand(
    "ingarram open karo or Sagar jagtap ko masage Karo hi"
  );
  assert.ok(hiMsg);
  assert.equal(hiMsg.appId, "instagram");
  assert.equal(hiMsg.actionType, "prepare_message");
  assert.equal(hiMsg.recipientName, "Sagar jagtap");
  assert.equal(hiMsg.messageText, "hi");

  const turn = await executeAetherBrainTurn({
    messages: [{ role: "user", content: "Open ingarram and massage sagar jagat" }],
    modelRouterPref: { mode: "auto", operatingMode: "offline" },
    webSearch: false,
  });
  assert.equal(turn.ok, true);
  assert.equal(turn.inferenceStatus, "deterministic");
  assert.equal(turn.deviceAutomation?.appId, "instagram");
  assert.equal(turn.deviceAutomation?.recipientName, "sagar jagat");
  assert.equal(/I don't have enough verified information/i.test(turn.reply), false);
  assert.match(turn.reply, /Instagram/i);
  assert.match(turn.reply, /sagar jagat/i);
});

test("Jarvis routines and trusted contacts auto-resolve saved handles without disambiguation", async () => {
  const { upsertTrustedContact, deleteTrustedContact } = await import("./trustedContacts.ts");
  const saved = upsertTrustedContact({
    name: "Sagar Jagtap",
    appId: "instagram",
    handle: "@sagar_jagtap_real",
    autoTrust: true,
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;

  try {
    const resolved = parseDeviceAutomationCommand(
      "ingarram open karo or Sagar jagtap ko masage Karo hi"
    );
    assert.ok(resolved);
    assert.equal(resolved.appId, "instagram");
    assert.equal(resolved.recipientHandle, "sagar_jagtap_real");
    assert.equal(resolved.requiresDisambiguation, false);
    assert.equal(resolved.messageText, "hi");
  } finally {
    deleteTrustedContact(saved.contact.id);
  }

  const morning = parseDeviceAutomationCommand("Good morning");
  assert.ok(morning);
  assert.equal(morning.targetName, "Good Morning Routine");
  assert.equal(morning.steps?.length, 3);

  const focus = parseDeviceAutomationCommand("Focus mode on karo");
  assert.ok(focus);
  assert.equal(focus.targetName, "Focus / Work Mode");
  assert.equal(focus.steps?.length, 3);

  const chill = parseDeviceAutomationCommand("chill mode");
  assert.ok(chill);
  assert.equal(chill.targetName, "Chill / Music Mode");
  assert.equal(chill.steps?.length, 2);

  const night = parseDeviceAutomationCommand("Good night jarvis");
  assert.ok(night);
  assert.equal(night.targetName, "Night Mode");
  assert.equal(night.volumeDirection, "mute");
  assert.equal(night.flashlightOn, false);
});

test("splitRecipientAndTrailingMessage splits trailing greetings and saved trusted-contact prefixes cleanly", async () => {
  const noContact = parseDeviceAutomationCommand("Open ingarram and massage sagar jagat hi");
  assert.ok(noContact);
  assert.equal(noContact.appId, "instagram");
  assert.equal(noContact.recipientName, "sagar jagat");
  assert.equal(noContact.messageText, "hi");

  const multiGreeting = parseDeviceAutomationCommand("Open instagram and message Sagar Jagat hello bro");
  assert.ok(multiGreeting);
  assert.equal(multiGreeting.recipientName, "Sagar Jagat");
  assert.equal(multiGreeting.messageText, "hello bro");

  const { upsertTrustedContact, deleteTrustedContact } = await import("./trustedContacts.ts");
  const saved = upsertTrustedContact({
    name: "Sagar Jagtap",
    appId: "instagram",
    handle: "@sagar_jagtap_official",
    autoTrust: true,
  });
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  try {
    const withPrefix = parseDeviceAutomationCommand(
      "Open ingarram and massage sagar jagtap how are you doing"
    );
    assert.ok(withPrefix);
    assert.equal(withPrefix.appId, "instagram");
    assert.equal(withPrefix.recipientName, "Sagar Jagtap");
    assert.equal(withPrefix.recipientHandle, "sagar_jagtap_official");
    assert.equal(withPrefix.requiresDisambiguation, false);
    assert.equal(withPrefix.messageText, "how are you doing");

    const followSend = parseDeviceAutomationCommand("Sent massage", {
      history: [
        { role: "user", content: "Open ingarram and massage sagar jagtap how are you doing" },
        {
          role: "assistant",
          content: withPrefix.confirmationReply,
          deviceAutomation: withPrefix as unknown as Record<string, unknown>,
        },
      ],
    });
    assert.ok(followSend);
    assert.equal(followSend.appId, "instagram");
    assert.equal(followSend.recipientHandle, "sagar_jagtap_official");
    assert.equal(followSend.messageText, "how are you doing");
  } finally {
    deleteTrustedContact(saved.contact.id);
  }
});



