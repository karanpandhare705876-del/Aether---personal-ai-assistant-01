import assert from "node:assert/strict";
import test from "node:test";
import type { DeviceAutomationActionMeta } from "../types/aether.ts";
import {
  clearAutomationExecutionHistory,
  executeDeviceAutomation,
  executeDeviceAutomationAsync,
  isAllowedSafeLaunchUrl,
  type AetherAndroidBridgeApi,
} from "./mobileAutomation.ts";

function installMockWindow(options: {
  androidBridge?: AetherAndroidBridgeApi;
  windowOpenReturns?: unknown;
  clickRecorder?: string[];
}) {
  const winObj: Record<string, unknown> = {
    AetherAndroid: options.androidBridge,
    open: () => options.windowOpenReturns ?? null,
  };
  (globalThis as unknown as { window?: unknown }).window = winObj;

  if (options.clickRecorder) {
    (globalThis as unknown as { document?: unknown }).document = {
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
      createElement: () => {
        const el = {
          href: "",
          rel: "",
          style: {} as Record<string, string>,
          click: () => {
            options.clickRecorder?.push(el.href);
          },
        };
        return el;
      },
    };
  }
}

function uninstallMockGlobals() {
  delete (globalThis as unknown as { window?: unknown }).window;
  delete (globalThis as unknown as { document?: unknown }).document;
}

test("isAllowedSafeLaunchUrl blocks unsafe schemes and permits safe web/protocol links", () => {
  assert.equal(isAllowedSafeLaunchUrl("https://instagram.com"), true);
  assert.equal(isAllowedSafeLaunchUrl("tel:+919876543210"), true);
  assert.equal(isAllowedSafeLaunchUrl("sms:+919876543210?body=Hi"), true);
  assert.equal(isAllowedSafeLaunchUrl("mailto:alice@example.com"), true);
  assert.equal(isAllowedSafeLaunchUrl("geo:0,0?q=Pune"), true);
  assert.equal(isAllowedSafeLaunchUrl("javascript:alert(1)"), false);
  assert.equal(isAllowedSafeLaunchUrl("data:text/html,<h1>x</h1>"), false);
  assert.equal(isAllowedSafeLaunchUrl("file:///etc/hosts"), false);
});

test("executeDeviceAutomation prevents repeat triggers and enforces confirmation gates", () => {
  clearAutomationExecutionHistory();
  const opened: string[] = [];
  installMockWindow({ clickRecorder: opened });

  const smsCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    actionType: "send_sms",
    targetName: "SMS +919876543210",
    label: "Send SMS to +919876543210",
    webUrl: "sms:+919876543210?body=Hello",
    deepLinkUrl: "sms:+919876543210?body=Hello",
    requiresConfirmation: true,
    supportsWeb: true,
    supportsAndroidNative: true,
  };

  // Automatic SSE stream attempt must hold at awaiting_confirmation
  const autoAttempt = executeDeviceAutomation(smsCmd, {
    userInitiated: false,
    executionKey: "msg-sms-1",
  });
  assert.equal(autoAttempt.status, "awaiting_confirmation");
  assert.equal(opened.length, 0);

  // Explicit Confirm & Run triggers once
  const firstConfirm = executeDeviceAutomation(smsCmd, {
    userInitiated: true,
    executionKey: "msg-sms-1",
  });
  assert.equal(firstConfirm.status, "executed");
  assert.equal(firstConfirm.alreadyExecuted, undefined);
  assert.deepEqual(opened, ["sms:+919876543210?body=Hello"]);

  // Duplicate Confirm click on same message is blocked by repeat guard
  const secondConfirm = executeDeviceAutomation(smsCmd, {
    userInitiated: true,
    executionKey: "msg-sms-1",
  });
  assert.equal(secondConfirm.status, "executed");
  assert.equal(secondConfirm.alreadyExecuted, true);
  assert.equal(opened.length, 1);

  clearAutomationExecutionHistory();
  uninstallMockGlobals();
});

test("executeDeviceAutomation reports accurate Android bridge success, failure, and disconnected accessibility", () => {
  clearAutomationExecutionHistory();
  let accEnabled = false;
  let launchShouldSucceed = true;
  let flashShouldSucceed = true;

  installMockWindow({
    androidBridge: {
      launchApp: () => launchShouldSucceed,
      openUrl: () => true,
      toggleFlashlight: () => flashShouldSucceed,
      isAccessibilityEnabled: () => accEnabled,
      performAccessibilityAction: () => true,
      getCapabilities: () => "{}",
    },
  });

  const appCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    actionType: "open_app",
    targetName: "Instagram",
    label: "Open Instagram",
    packageName: "com.instagram.android",
    webUrl: "https://www.instagram.com/",
    requiresConfirmation: false,
    supportsWeb: true,
    supportsAndroidNative: true,
  };

  assert.equal(
    executeDeviceAutomation(appCmd, { executionKey: "app-ok" }).status,
    "executed"
  );

  launchShouldSucceed = false;
  const appFail = executeDeviceAutomation(appCmd, { executionKey: "app-fail" });
  assert.equal(appFail.status, "failed");
  assert.match(appFail.note, /could not be launched/i);

  const torchCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    actionType: "flashlight",
    targetName: "Flashlight",
    label: "Turn Flashlight ON",
    flashlightOn: true,
    requiresConfirmation: false,
    supportsWeb: false,
    supportsAndroidNative: true,
  };
  flashShouldSucceed = false;
  const torchFail = executeDeviceAutomation(torchCmd, { executionKey: "torch-fail" });
  assert.equal(torchFail.status, "failed");

  const scrollCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    actionType: "accessibility",
    targetName: "Screen Control",
    label: "Scroll Screen Down",
    accessibilityAction: "scroll_down",
    requiresAccessibility: true,
    requiresConfirmation: false,
    supportsWeb: false,
    supportsAndroidNative: true,
  };

  const accDisconnected = executeDeviceAutomation(scrollCmd, { executionKey: "acc-1" });
  assert.equal(accDisconnected.status, "android_required");
  assert.match(accDisconnected.note, /disconnected/i);

  accEnabled = true;
  const accConnected = executeDeviceAutomation(scrollCmd, { executionKey: "acc-2" });
  assert.equal(accConnected.status, "executed");

  clearAutomationExecutionHistory();
  uninstallMockGlobals();
});

test("executeDeviceAutomation blocks unsafe URL schemes at runtime", () => {
  clearAutomationExecutionHistory();
  installMockWindow({ windowOpenReturns: {} });

  const evilCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    actionType: "open_app",
    targetName: "Bad",
    label: "Bad",
    webUrl: "javascript:alert(1)",
    requiresConfirmation: false,
    supportsWeb: true,
    supportsAndroidNative: false,
  };
  const res = executeDeviceAutomation(evilCmd, { userInitiated: true, executionKey: "bad-url" });
  assert.equal(res.status, "failed");
  assert.match(res.note, /unsafe URL/i);

  clearAutomationExecutionHistory();
  uninstallMockGlobals();
});

test("executeDeviceAutomation runs multi-step messaging safely, guards duplicates, and stops downstream steps on failure", () => {
  clearAutomationExecutionHistory();
  const openedTabs: string[] = [];
  installMockWindow({
    windowOpenReturns: { opener: {} },
  });
  (globalThis as unknown as { window: { open: (url: string) => unknown } }).window.open = (
    url: string
  ) => {
    openedTabs.push(url);
    return { opener: {} };
  };

  const instaMulti: DeviceAutomationActionMeta = {
    isCommand: true,
    workflowId: "wf-ig-test",
    appId: "instagram",
    actionType: "prepare_message",
    targetName: "Instagram",
    label: "Instagram -> Rahul",
    packageName: "com.instagram.android",
    webUrl: "https://www.instagram.com/direct/inbox/",
    recipientName: "Rahul",
    messageText: "Hello bro",
    requiresConfirmation: true,
    requiresDisambiguation: true,
    supportsWeb: true,
    supportsAndroidNative: true,
    steps: [
      { id: "s1", code: "OPEN_APP", title: "Open Instagram", actionKind: "open_app", status: "pending" },
      { id: "s2", code: "OPEN_MESSAGES", title: "Direct Messages", actionKind: "open_messages", status: "pending" },
      { id: "s3", code: "FIND_RECIPIENT", title: "Find Rahul", actionKind: "find_recipient", status: "awaiting_confirmation" },
      { id: "s4", code: "PREPARE_MESSAGE", title: "Prepare Hello bro", actionKind: "prepare_message", status: "pending" },
      { id: "s5", code: "CONFIRM", title: "Confirm", actionKind: "confirm", requiresConfirmation: true, status: "awaiting_confirmation" },
      { id: "s6", code: "SEND_MESSAGE", title: "Send DM", actionKind: "send_message", status: "pending" },
    ],
  };

  // Automatic turn holds before sending
  const pre = executeDeviceAutomation(instaMulti, { userInitiated: false, executionKey: "wf-ig-1" });
  assert.equal(pre.status, "awaiting_confirmation");
  assert.equal(openedTabs.length, 0);

  // Confirm without disambiguation handle still holds cleanly
  const unverified = executeDeviceAutomation(instaMulti, { userInitiated: true, executionKey: "wf-ig-1" });
  assert.equal(unverified.status, "awaiting_confirmation");
  assert.equal(openedTabs.length, 0);

  // Confirm with exact @handle runs safely and marks SEND_MESSAGE honestly as requires_user_action
  const confirmed = executeDeviceAutomation(instaMulti, {
    userInitiated: true,
    executionKey: "wf-ig-1",
    selectedHandle: "@rahul_dev",
  });
  assert.equal(confirmed.status, "requires_user_action");
  assert.equal(openedTabs.length, 1);
  assert.equal(confirmed.steps?.find((s) => s.code === "OPEN_APP")?.status, "completed");
  assert.equal(confirmed.steps?.find((s) => s.code === "CONFIRM")?.status, "completed");
  assert.equal(confirmed.steps?.find((s) => s.code === "SEND_MESSAGE")?.status, "requires_user_action");

  // Duplicate Confirm & Send prevented
  const duplicate = executeDeviceAutomation(instaMulti, {
    userInitiated: true,
    executionKey: "wf-ig-1",
    selectedHandle: "@rahul_dev",
  });
  assert.equal(duplicate.alreadyExecuted, true);
  assert.equal(openedTabs.length, 1);

  // Android failure on Step 1 must STOP workflow and leave remaining steps pending (never completed)
  uninstallMockGlobals();
  clearAutomationExecutionHistory();
  installMockWindow({
    androidBridge: {
      launchApp: () => false,
      openUrl: () => true,
      getCapabilities: () => "{}",
    },
  });
  const failStop = executeDeviceAutomation(instaMulti, {
    userInitiated: true,
    executionKey: "wf-ig-fail",
    selectedHandle: "@rahul_dev",
  });
  assert.equal(failStop.status, "failed");
  assert.equal(failStop.steps?.[0].status, "failed");
  assert.equal(failStop.steps?.[1].status, "pending");
  assert.equal(failStop.steps?.[5].status, "pending");

  // Cancel transition
  const cancelled = executeDeviceAutomation(instaMulti, { cancelled: true, executionKey: "wf-ig-cancel" });
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.steps?.every((s) => s.status === "cancelled"), true);

  clearAutomationExecutionHistory();
  uninstallMockGlobals();
});

test("isAllowedSafeLaunchUrl permits relative IDE export.zip and managed file download endpoints", () => {
  assert.equal(isAllowedSafeLaunchUrl("/api/ide/projects/race3d/export.zip"), true);
  assert.equal(
    isAllowedSafeLaunchUrl("/api/automation/files/download?folder=Trips&file=pic.png"),
    true
  );
  assert.equal(isAllowedSafeLaunchUrl("/api/arbitrary/evil"), false);
});

test("executeDeviceAutomation handles profile_update Android security-gate halt, Accessibility navigation, and honest web fallback", () => {
  clearAutomationExecutionHistory();
  let dumpJson = JSON.stringify({
    packageName: "com.instagram.android",
    hasPasswordField: false,
    hasOtpOrCaptcha: true,
    hasSensitiveGate: true,
    nodes: [{ text: "Enter OTP", isPassword: false }],
  });
  const performedActions: string[] = [];

  installMockWindow({
    androidBridge: {
      launchApp: () => true,
      openUrl: () => true,
      isAccessibilityEnabled: () => true,
      performAccessibilityAction: (action, target) => {
        performedActions.push(`${action}:${target}`);
        return true;
      },
      dumpScreenHierarchy: () => dumpJson,
      getCapabilities: () => "{}",
    },
  });

  const dpCmd: DeviceAutomationActionMeta = {
    isCommand: true,
    workflowId: "wf-dp-1",
    appId: "instagram",
    actionType: "profile_update",
    safetyRisk: "confirm_profile",
    targetName: "Instagram",
    label: "Change Instagram Profile Photo (DP)",
    packageName: "com.instagram.android",
    webUrl: "https://www.instagram.com/accounts/edit/",
    selectedMedia: [{ name: "avatar.png", mimeType: "image/png" }],
    requiresConfirmation: true,
    supportsWeb: true,
    supportsAndroidNative: true,
    steps: [
      { id: "1", code: "OPEN_APP", title: "Open Instagram", actionKind: "open_app", status: "pending" },
      { id: "2", code: "NAVIGATE_UI", title: "Profile", actionKind: "navigate_ui", accessibilityAction: "click_text", accessibilityTargetText: "Profile", status: "pending" },
      { id: "3", code: "SELECT_MEDIA", title: "Photo", actionKind: "select_media", status: "pending" },
      { id: "4", code: "CONFIRM", title: "Confirm", actionKind: "confirm", requiresConfirmation: true, status: "awaiting_confirmation" },
    ],
  };

  // Security gate (OTP/Password) must halt immediately without clicking
  const halted = executeDeviceAutomation(dpCmd, {
    userInitiated: true,
    executionKey: "dp-gate",
  });
  assert.equal(halted.status, "requires_user_action");
  assert.match(halted.note, /login|OTP|CAPTCHA|security/i);
  assert.equal(performedActions.length, 0);

  // Clean screen proceeds with Accessibility UI navigation
  dumpJson = JSON.stringify({
    packageName: "com.instagram.android",
    hasPasswordField: false,
    hasOtpOrCaptcha: false,
    hasSensitiveGate: false,
    nodes: [{ text: "Profile", clickable: true }],
  });
  const okAndroid = executeDeviceAutomation(dpCmd, {
    userInitiated: true,
    executionKey: "dp-ok",
  });
  assert.equal(okAndroid.status, "requires_user_action");
  assert.equal(performedActions.includes("click_text:Profile"), true);
  assert.equal(okAndroid.steps?.[0].status, "completed");

  // Web mode opens Edit Profile honestly without faking silent upload
  uninstallMockGlobals();
  clearAutomationExecutionHistory();
  installMockWindow({ windowOpenReturns: { opener: {} } });
  const webDp = executeDeviceAutomation(dpCmd, {
    userInitiated: true,
    executionKey: "dp-web",
  });
  assert.equal(webDp.status, "requires_user_action");
  assert.match(webDp.note, /Edit Profile/i);

  clearAutomationExecutionHistory();
  uninstallMockGlobals();
});

test("executeDeviceAutomationAsync handles screen analysis, IDE verify-fix, and file organize + confirmed delete", async () => {
  clearAutomationExecutionHistory();
  const originalFetch = globalThis.fetch;
  const fetchCalls: Array<{ url: string; method: string; body?: string }> = [];

  installMockWindow({
    androidBridge: {
      launchApp: () => true,
      openUrl: () => true,
      isAccessibilityEnabled: () => true,
      performAccessibilityAction: () => true,
      dumpScreenHierarchy: () =>
        JSON.stringify({
          packageName: "com.instagram.android",
          hasSensitiveGate: false,
          nodes: [{ text: "Edit profile", clickable: true }],
        }),
      createMediaFolder: () => true,
      getCapabilities: () => "{}",
    },
  });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method || "GET";
    fetchCalls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });

    if (url.includes("/api/automation/screen/analyze")) {
      return new Response(
        JSON.stringify({
          ok: true,
          screenSummary: "Instagram screen analyzed: 1 interactive element detected.",
          blockedBySecurityGate: false,
          interactiveTargets: [{ label: "Edit profile", kind: "button" }],
          recommendedNextAction: {
            action: "click_text",
            target: "Edit profile",
            reason: 'Found matching UI element "Edit profile" for active goal.',
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/ide/projects/race3d/verify-fix")) {
      return new Response(
        JSON.stringify({
          ok: true,
          report: {
            ok: true,
            diagnosticsOk: true,
            testsOk: true,
            diagnosticsSummary: "2 clean files",
            testOutput: "2/2 passed",
            securityFindingsCount: 0,
            fixesApplied: [],
            snapshotId: "snap-1",
            exportZipUrl: "/api/ide/projects/race3d/export.zip",
            previewUrl: "/api/ide/projects/race3d/preview/index.html",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/automation/files/organize")) {
      return new Response(
        JSON.stringify({
          ok: true,
          folder: "TripPhotos",
          savedFiles: [
            {
              folder: "TripPhotos",
              name: "sunset.png",
              sizeBytes: 68,
              mimeType: "image/png",
              downloadUrl: "/api/automation/files/download?folder=TripPhotos&file=sunset.png",
            },
          ],
          errors: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.endsWith("/api/automation/files") && method === "DELETE") {
      return new Response(JSON.stringify({ ok: true, deleted: "TripPhotos" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Not mocked" }), { status: 404 });
  }) as typeof fetch;

  try {
    // 1. UI Screen inspect
    const inspectOutcome = await executeDeviceAutomationAsync(
      {
        isCommand: true,
        actionType: "ui_interaction",
        targetName: "Screen Inspector",
        label: "Inspect screen",
        accessibilityAction: "inspect_screen",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
      },
      { userInitiated: true, executionKey: "inspect-1" }
    );
    assert.equal(inspectOutcome.status, "executed");
    assert.equal(inspectOutcome.screenAnalysis?.recommendedNextAction?.target, "Edit profile");

    // 2. IDE Verify & Auto-Fix
    const verifyOutcome = await executeDeviceAutomationAsync(
      {
        isCommand: true,
        actionType: "workspace_build",
        targetName: "AETHER IDE",
        label: "Build 3D Game",
        projectId: "race3d",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: false,
      },
      { userInitiated: true, verifyAndFix: true, executionKey: "verify-1" }
    );
    assert.equal(verifyOutcome.status, "executed");
    assert.equal(verifyOutcome.verificationReport?.testsOk, true);
    assert.equal(verifyOutcome.snapshotId, "snap-1");

    // 3. Organize Photos into Folder
    const orgOutcome = await executeDeviceAutomationAsync(
      {
        isCommand: true,
        actionType: "file_management",
        targetName: "Folder: TripPhotos",
        label: "Organize Photos",
        targetFolderName: "TripPhotos",
        selectedMedia: [
          { name: "sunset.png", mimeType: "image/png", dataBase64: "AAAA" },
        ],
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
      },
      { userInitiated: true, executionKey: "org-1" }
    );
    assert.equal(orgOutcome.status, "executed");
    assert.equal(orgOutcome.organizedFiles?.length, 1);

    // 4. Delete Folder requires confirmation and sends confirmed: true
    const delOutcome = await executeDeviceAutomationAsync(
      {
        isCommand: true,
        actionType: "file_management",
        safetyRisk: "confirm_delete",
        targetName: "TripPhotos",
        label: "Delete TripPhotos",
        targetFolderName: "TripPhotos",
        requiresConfirmation: true,
        supportsWeb: true,
        supportsAndroidNative: false,
      },
      { userInitiated: true, executionKey: "del-1" }
    );
    assert.equal(delOutcome.status, "executed");
    const delReq = fetchCalls.find((c) => c.method === "DELETE");
    assert.ok(delReq);
    assert.match(delReq.body || "", /"confirmed":true/);
  } finally {
    globalThis.fetch = originalFetch;
    clearAutomationExecutionHistory();
    uninstallMockGlobals();
  }
});

test("executeDeviceAutomation Direct Action Mode executes Android message send without repeated prompts while halting on delete and OTP gates", () => {
  const calls: string[] = [];
  let hasOtp = false;
  installMockWindow({
    androidBridge: {
      launchApp: () => {
        calls.push("launchApp");
        return true;
      },
      openUrl: () => {
        calls.push("openUrl");
        return true;
      },
      isAccessibilityEnabled: () => true,
      dumpScreenHierarchy: () => JSON.stringify({ hasOtpOrCaptcha: hasOtp }),
      performAccessibilityAction: (action, target) => {
        calls.push(`${action}:${target}`);
        return true;
      },
    },
  });

  try {
    const msgCmd: DeviceAutomationActionMeta = {
      isCommand: true,
      workflowId: "wf-direct-ig",
      appId: "instagram",
      actionType: "prepare_message",
      targetName: "Instagram",
      label: "Instagram -> Sagar jagtap",
      packageName: "com.instagram.android",
      webUrl: "https://www.instagram.com/direct/inbox/",
      recipientName: "Sagar jagtap",
      messageText: "hi",
      requiresConfirmation: true,
      requiresDisambiguation: true,
      supportsWeb: true,
      supportsAndroidNative: true,
      steps: [
        { id: "d1", code: "OPEN_APP", title: "Open Instagram", actionKind: "open_app", status: "pending" },
        { id: "d2", code: "OPEN_MESSAGES", title: "Direct Messages", actionKind: "open_messages", status: "pending" },
        { id: "d3", code: "SEND_MESSAGE", title: "Send DM", actionKind: "send_message", status: "pending" },
      ],
    };

    // 1. Direct Action OFF still gates confirmation
    const gated = executeDeviceAutomation(msgCmd, { executionKey: "direct-off" });
    assert.equal(gated.status, "awaiting_confirmation");

    // 2. Direct Action ON executes end-to-end on Android when no security gate is present
    const sent = executeDeviceAutomation(msgCmd, {
      directAction: true,
      executionKey: "direct-on",
    });
    assert.equal(sent.status, "executed");
    assert.ok(calls.includes("type_into:Message::hi"));
    assert.ok(calls.includes("click_text:Send"));

    // 3. Direct Action ON still pauses when OTP/login gate is detected
    hasOtp = true;
    const otpPaused = executeDeviceAutomation(
      { ...msgCmd, workflowId: "wf-direct-otp" },
      { directAction: true, executionKey: "direct-otp" }
    );
    assert.equal(otpPaused.status, "requires_user_action");

    // 4. Direct Action ON NEVER bypasses confirm_delete
    const delBlocked = executeDeviceAutomation(
      {
        isCommand: true,
        workflowId: "wf-direct-del",
        actionType: "file_management",
        safetyRisk: "confirm_delete",
        targetName: "Photos",
        label: "Delete Photos",
        requiresConfirmation: true,
        supportsWeb: true,
        supportsAndroidNative: false,
      },
      { directAction: true, executionKey: "direct-del" }
    );
    assert.equal(delBlocked.status, "awaiting_confirmation");
  } finally {
    clearAutomationExecutionHistory();
    uninstallMockGlobals();
  }
});

test("executeDeviceAutomation runs multi-step Jarvis routines (hardware volume/flashlight + app launches) on Android", () => {
  const calls: string[] = [];
  installMockWindow({
    androidBridge: {
      toggleFlashlight: (on) => {
        calls.push(`flash:${on}`);
        return true;
      },
      adjustVolume: (dir) => {
        calls.push(`vol:${dir}`);
        return true;
      },
      launchApp: (pkg) => {
        calls.push(`launch:${pkg}`);
        return true;
      },
      openUrl: (url) => {
        calls.push(`url:${url}`);
        return true;
      },
    },
  });

  try {
    const focusRes = executeDeviceAutomation(
      {
        isCommand: true,
        workflowId: "wf-jarvis-focus",
        appId: "vscode",
        actionType: "open_app",
        targetName: "Focus / Work Mode",
        label: "Jarvis Routine: Focus Mode",
        webUrl: "https://github.com/",
        requiresConfirmation: false,
        supportsWeb: true,
        supportsAndroidNative: true,
        steps: [
          {
            id: "f1",
            code: "MUTE_VOLUME",
            title: "Mute volume",
            actionKind: "native_hardware",
            accessibilityAction: "volume:mute",
            status: "pending",
          },
          {
            id: "f2",
            code: "OPEN_IDE",
            title: "Open IDE",
            actionKind: "open_app",
            targetUrl: "#chatbot/ide",
            status: "pending",
          },
          {
            id: "f3",
            code: "OPEN_GITHUB",
            title: "Open GitHub",
            actionKind: "open_app",
            targetUrl: "https://github.com/",
            packageName: "com.github.android",
            status: "pending",
          },
        ],
      },
      { executionKey: "jarvis-focus-1" }
    );
    assert.equal(focusRes.status, "executed");
    assert.deepEqual(calls, ["vol:mute", "url:#chatbot/ide", "launch:com.github.android"]);
  } finally {
    clearAutomationExecutionHistory();
    uninstallMockGlobals();
  }
});



