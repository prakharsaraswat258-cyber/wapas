"use client";

import { useEffect, useState, useTransition } from "react";
import { setEmailOn } from "@/app/alerts/actions";
import { IphoneHint } from "@/components/alerts/AlertsPrompt";
import { clearInstallPrompt, useInstallPrompt } from "@/components/alerts/installPrompt";
import { isStandalone, usePushAlerts } from "@/components/alerts/usePushAlerts";
import { isIos } from "@/lib/alerts/platform";

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4">
      <span className="font-bold text-ink">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 shrink-0 rounded-pill transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal ${
          checked ? "bg-teal" : "bg-stone"
        } ${disabled ? "opacity-60" : ""}`}
      >
        <span
          className={`absolute top-0.5 size-6 rounded-pill bg-white transition-[left] ${checked ? "left-[22px]" : "left-0.5"}`}
        />
      </span>
    </label>
  );
}

/** Android: the browser's own install offer if it made one, otherwise the menu hint. */
function InstallRow() {
  const offer = useInstallPrompt();
  const [where, setWhere] = useState<"loading" | "installed" | "ios" | "other">("loading");

  useEffect(() => {
    // Only the browser knows these, and only after it has hydrated.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWhere(isStandalone() ? "installed" : isIos(navigator.userAgent, navigator.maxTouchPoints) ? "ios" : "other");
  }, []);

  if (where === "loading" || where === "installed" || where === "ios") return null;

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="font-bold text-ink">Add Wapas to your home screen</p>
      {offer ? (
        <button
          type="button"
          onClick={() => {
            void offer.prompt().finally(clearInstallPrompt);
          }}
          className="mt-2 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
        >
          Add to home screen
        </button>
      ) : (
        <p className="mt-1 text-small text-stone">Open your browser&apos;s menu and tap &lsquo;Add to Home screen&rsquo; or &lsquo;Install app&rsquo;.</p>
      )}
    </div>
  );
}

/** B-4 Settings: alerts on this phone, and the email fallback. The inbox can't be turned off. */
export function AlertsSettings({ emailOn }: { emailOn: boolean }) {
  const { state, busy, error, enable, disable } = usePushAlerts();
  const [email, setEmail] = useState(emailOn);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function changeEmail(next: boolean) {
    setEmail(next);
    setEmailError(null);
    startSaving(async () => {
      const result = await setEmailOn(next);
      if (!result.ok) {
        setEmail(!next);
        setEmailError(result.error);
      }
    });
  }

  const canToggle = state === "on" || state === "off";

  return (
    <div>
      <h2 className="font-display text-h3 font-bold text-ink">Alerts</h2>
      <p className="mt-1 text-small text-stone">Everything also lands in your inbox.</p>

      <div className="mt-3">
        {state === "ios-install" ? (
          <IphoneHint />
        ) : (
          <Toggle
            label="Alerts on this phone"
            checked={state === "on"}
            disabled={!canToggle || busy}
            onChange={(next) => void (next ? enable() : disable())}
          />
        )}
        {state === "denied" && <p className="text-small text-stone">Alerts are blocked in your browser settings.</p>}
        {state === "unsupported" && (
          <p className="text-small text-stone">
            This browser can&apos;t show alerts.{email ? " We'll email you instead." : " Check your inbox here."}
          </p>
        )}
        {error && (
          <p role="alert" className="text-small text-alert">
            {error}
          </p>
        )}
      </div>

      <div className="mt-2">
        <Toggle label="Email me if I miss an alert" checked={email} disabled={saving} onChange={changeEmail} />
        {emailError && (
          <p role="alert" className="text-small text-alert">
            {emailError}
          </p>
        )}
      </div>

      <InstallRow />
    </div>
  );
}
