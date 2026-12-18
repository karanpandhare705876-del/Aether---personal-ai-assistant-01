import assert from "node:assert/strict";
import test from "node:test";
import type { DeviceAutomationActionMeta } from "../types/aether.ts";
import {
  clearAutomationExecutionHistory,
  executeDeviceAutomation,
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

