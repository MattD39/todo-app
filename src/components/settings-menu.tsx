"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { signOut, signOutEverywhere } from "@/app/login/actions";
import { clearSavedChat } from "./chat-store";
import { ConfirmDialog } from "./confirm-dialog";
import { RecentlyDeletedRow, RecentlyDeletedScreen, useRecentlyDeleted, type ConfirmRequest } from "./recently-deleted";
import { CategoriesRow, CategoriesScreen, useCategories } from "./categories-settings";
import { ChangePasswordScreen } from "./change-password";
import {
  NotificationsRow,
  NotificationsScreen,
  turnOffNotificationsHere,
  useThisDevice,
} from "./notifications-settings";
import { useNotificationChoices } from "./notification-choices-panel";
import { isTimeWheelOpen } from "./time-wheel";
import { useBackdropClose } from "./use-backdrop-close";
import { reopened, useModalDialog } from "./use-modal-dialog";
import { useSwipeToClose } from "./use-swipe-to-close";
import { startSettingsLoad } from "./settings-load";
import type { SettingsLoad } from "@/app/settings-actions";

// The gear button in each screen's header, and the settings sheet it opens.
// The sheet holds a row each for Notifications, Categories and Recently
// deleted (each opens its own screen in the sheet), and last your account
// (Change password, Sign out, Sign out of all devices).
export function SettingsButton({ email }: { email: string }) {
  // While the sheet is open: everything it shows, loading in one request
  // that starts with the tap (settings-load.ts). null = closed.
  const [load, setLoad] = useState<Promise<SettingsLoad> | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => setLoad(startSettingsLoad())}
        aria-label="Settings"
        aria-haspopup="dialog"
        className="grid size-9 flex-none place-items-center rounded-[10px] bg-sunk text-muted"
      >
        <GearIcon />
      </button>
      {load && <SettingsSheet email={email} load={load} onClose={() => setLoad(null)} />}
    </>
  );
}

// Same size as the gear, so the header doesn't shift while a screen loads.
export function SettingsButtonPlaceholder() {
  return <span aria-hidden className="size-9 flex-none" />;
}

function SettingsSheet({ email, load, onClose }: { email: string; load: Promise<SettingsLoad>; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const signOutForm = useRef<HTMLFormElement>(null);
  // Which "are you sure?" is open: plain Sign out, or Sign out of all devices.
  const [confirming, setConfirming] = useState<"this" | "all" | null>(null);
  const [signingOutAll, startSignOutAll] = useTransition();
  const [signOutAllError, setSignOutAllError] = useState<string | null>(null);
  // An "are you sure?" asked by Recently deleted (Delete forever, Empty bin)
  // or by Categories (Delete a category).
  const [binConfirm, setBinConfirm] = useState<ConfirmRequest | null>(null);
  const bin = useRecentlyDeleted(setBinConfirm, load);
  const categories = useCategories(setBinConfirm, load);
  // This device's notifications and your notification choices: checked and
  // loaded when Settings opens, so the row can say "On" or "Off".
  const device = useThisDevice(load);
  const notificationChoices = useNotificationChoices(load);
  // Which screen the sheet shows: Settings, Notifications, Categories,
  // Recently deleted or Change password. `cameBackFrom`: returned from one,
  // so focus goes back to its row.
  const [view, setView] = useState<"settings" | "notifications" | "bin" | "categories" | "password">("settings");
  const [cameBackFrom, setCameBackFrom] = useState<"notifications" | "bin" | "categories" | "password" | null>(null);
  const passwordRowRef = useRef<HTMLButtonElement>(null);
  const backdropClose = useBackdropClose(onClose);
  // Swipe down to close (iPhone), on any screen. On every screen the header
  // stays put and only the part below it scrolls.
  const panelRef = useRef<HTMLDivElement>(null);
  const settingsScrollRef = useRef<HTMLDivElement>(null);
  const binScrollRef = useRef<HTMLDivElement>(null);
  const categoriesScrollRef = useRef<HTMLDivElement>(null);
  const passwordScrollRef = useRef<HTMLDivElement>(null);
  const notificationsScrollRef = useRef<HTMLDivElement>(null);
  useSwipeToClose(
    panelRef,
    view === "notifications"
      ? notificationsScrollRef
      : view === "bin"
      ? binScrollRef
      : view === "categories"
        ? categoriesScrollRef
        : view === "password"
          ? passwordScrollRef
          : settingsScrollRef,
    onClose,
    view,
  );

  function openNotifications() {
    device.clearNote();
    setView("notifications");
  }
  function openBin() {
    bin.clearNote();
    setView("bin");
  }
  function openCategories() {
    categories.clearNote();
    categories.stopRenaming();
    setView("categories");
  }
  function backToSettings() {
    setCameBackFrom(view === "settings" ? null : view);
    setView("settings");
  }

  useModalDialog(dialogRef);
  // Back from Change password: focus its row again (like Categories does).
  useEffect(() => {
    if (view === "settings" && cameBackFrom === "password") passwordRowRef.current?.focus();
  }, [view, cameBackFrom]);

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby="settings-title"
        onClose={(e) => {
          if (reopened(e)) return;
          onClose();
        }}
        // Escape on Notifications, Recently deleted, Categories or Change
        // password goes back to Settings first.
        onCancel={(e) => {
          // Escape with a time wheel open only closes the wheel.
          if (isTimeWheelOpen()) {
            e.preventDefault();
            return;
          }
          if (view !== "settings") {
            e.preventDefault();
            backToSettings();
          }
        }}
        // A tap on the dimmed area (outside the panel) closes it.
        {...backdropClose}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-[rgba(10,16,12,.45)]"
      >
        {view === "notifications" ? (
          // A fixed-height panel like Categories: header at the top, the rest scrolls.
          <div
            ref={panelRef}
            className="absolute inset-x-0 bottom-0 mx-auto flex h-[92%] w-full max-w-[40rem] flex-col overflow-hidden rounded-t-[18px] bg-bg text-ink"
          >
            <NotificationsScreen
              device={device}
              prefs={notificationChoices}
              onBack={backToSettings}
              onClose={onClose}
              scrollRef={notificationsScrollRef}
            />
          </div>
        ) : view === "bin" ? (
          // A fixed-height panel: header at the top, the list scrolls in the
          // middle, and the Restore all / Empty bin bar stays at the bottom.
          <div
            ref={panelRef}
            className="absolute inset-x-0 bottom-0 mx-auto flex h-[92%] w-full max-w-[40rem] flex-col overflow-hidden rounded-t-[18px] bg-bg text-ink"
          >
            <RecentlyDeletedScreen bin={bin} onBack={backToSettings} onClose={onClose} scrollRef={binScrollRef} />
          </div>
        ) : view === "categories" ? (
          // Same shape: header at the top, the rest scrolls.
          <div
            ref={panelRef}
            className="absolute inset-x-0 bottom-0 mx-auto flex h-[92%] w-full max-w-[40rem] flex-col overflow-hidden rounded-t-[18px] bg-bg text-ink"
          >
            <CategoriesScreen
              categories={categories}
              onBack={backToSettings}
              onClose={onClose}
              scrollRef={categoriesScrollRef}
            />
          </div>
        ) : view === "password" ? (
          // Same shape again.
          <div
            ref={panelRef}
            className="absolute inset-x-0 bottom-0 mx-auto flex h-[92%] w-full max-w-[40rem] flex-col overflow-hidden rounded-t-[18px] bg-bg text-ink"
          >
            <ChangePasswordScreen email={email} onBack={backToSettings} onClose={onClose} scrollRef={passwordScrollRef} />
          </div>
        ) : (
          // As tall as its contents (up to 92% of the screen). The header
          // stays pinned at the top; only the part below it scrolls, so Close
          // is always in reach.
          <div
            ref={panelRef}
            className="sheet-in absolute inset-x-0 bottom-0 mx-auto flex max-h-[92%] w-full max-w-[40rem] flex-col overflow-hidden rounded-t-[18px] bg-bg text-ink"
          >
            {/* The header is the handle: swiping down from it closes the sheet. */}
            <div data-sheet-handle className="flex-none px-[max(1rem,env(safe-area-inset-left,0px))] pt-2.5 pb-1.5">
              <div className="mx-auto mb-2.5 h-1 w-10 rounded bg-line" aria-hidden />
              <div className="flex items-center justify-between gap-2">
                <h2 id="settings-title" className="font-display text-[1.2rem] font-bold">
                  Settings
                </h2>
                <button type="button" onClick={onClose} className="p-1.5 text-muted">
                  Close
                </button>
              </div>
            </div>

            {/* pt-1.5 (moved from the header's padding): room for the first row's focus
                outline (2 px, 2 px out), which the scrolling area would cut off. */}
            <div
              ref={settingsScrollRef}
              className="min-h-0 overflow-y-auto overscroll-contain px-[max(1rem,env(safe-area-inset-left,0px))] pt-1.5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
            >
              <NotificationsRow
                device={device}
                onOpen={openNotifications}
                focusOnMount={cameBackFrom === "notifications"}
              />

              <CategoriesRow categories={categories} onOpen={openCategories} focusOnMount={cameBackFrom === "categories"} />
              <RecentlyDeletedRow bin={bin} onOpen={openBin} focusOnMount={cameBackFrom === "bin"} />

              {/* Account last (step 3d): signing out is rarely needed, so it sits
                  below the everyday settings. */}
              <section aria-labelledby="account-heading" className="mt-3.5 rounded-[14px] border border-line bg-surface p-4">
                <h3
                  id="account-heading"
                  className="font-mono text-[0.74rem] font-medium tracking-[0.08em] text-muted uppercase"
                >
                  Account
                </h3>
                <p className="mt-1.5 text-[0.95rem]">
                  Signed in as <b className="[overflow-wrap:anywhere]">{email}</b>
                </p>
                <button
                  ref={passwordRowRef}
                  type="button"
                  onClick={() => setView("password")}
                  className="mt-3.5 flex w-full items-center gap-2 rounded-xl border border-line bg-bg p-3 text-left font-bold"
                >
                  <span className="flex-1">Change password</span>
                  <span aria-hidden className="text-[1.2rem] leading-none text-muted">
                    ›
                  </span>
                </button>
                {/* The same sign-out form as before; the button asks "are you sure?"
                  first, and a yes submits it. The server then sends you to /login. */}
                <form ref={signOutForm} action={signOut}>
                  <SignOutButton onClick={() => setConfirming("this")} />
                </form>
                <button
                  type="button"
                  onClick={() => {
                    setSignOutAllError(null);
                    setConfirming("all");
                  }}
                  disabled={signingOutAll}
                  className="mt-2.5 w-full rounded-xl border border-line bg-bg p-3 font-bold text-high disabled:opacity-50"
                >
                  {signingOutAll ? "Signing out everywhere…" : "Sign out of all devices"}
                </button>
                {signOutAllError && (
                  <p role="alert" className="mt-2 text-[0.9rem] text-high">
                    {signOutAllError}
                  </p>
                )}
              </section>
            </div>
          </div>
        )}
      </dialog>

      {/* Kept outside the sheet's <dialog>: React passes a nested dialog's
          "close" up to the outer one, which would shut the whole sheet. */}
      {confirming === "this" && (
        <ConfirmDialog
          title="Sign out?"
          confirmLabel="Sign out"
          onConfirm={() => {
            setConfirming(null);
            clearSavedChat(); // the next person on this device shouldn't see it
            // Nor get your notifications. (Waits at most 3 seconds.)
            turnOffNotificationsHere().finally(() => signOutForm.current?.requestSubmit());
          }}
          onCancel={() => setConfirming(null)}
        >
          You&apos;ll need your email and password to sign back in.
        </ConfirmDialog>
      )}
      {confirming === "all" && (
        <ConfirmDialog
          title="Sign out everywhere?"
          confirmLabel="Sign out everywhere"
          onConfirm={() => {
            setConfirming(null);
            clearSavedChat(); // as with plain Sign out
            startSignOutAll(async () => {
              await turnOffNotificationsHere();
              // On success the server sends you to /login, so this only
              // comes back when it failed (and you're still signed in).
              const { error } = await signOutEverywhere();
              setSignOutAllError(error);
            });
          }}
          onCancel={() => setConfirming(null)}
        >
          This signs you out here and on every other device, like your phone and computer. Other devices may take up to
          an hour to be signed out. Notifications stop on all of them. You&apos;ll also need to connect Claude to your tasks
          again.
        </ConfirmDialog>
      )}
      {binConfirm && (
        <ConfirmDialog
          title={binConfirm.title}
          confirmLabel={binConfirm.confirmLabel}
          onConfirm={() => {
            setBinConfirm(null);
            binConfirm.onConfirm();
          }}
          onCancel={() => setBinConfirm(null)}
        >
          {binConfirm.body}
        </ConfirmDialog>
      )}
    </>
  );
}

// Inside the form so it can tell when the form is busy sending.
function SignOutButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="mt-3.5 w-full rounded-xl border border-line bg-bg p-3 font-bold text-high disabled:opacity-50"
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}

function GearIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-5"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
