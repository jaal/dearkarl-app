import { useEffect, useState } from "react";
import { getAnalyticsObjection, setAnalyticsObjection } from "./server";

/**
 * The account page's objection switch (GDPR art. 21): ticked, the server
 * sends PostHog no events about this account and asks it to delete the ones
 * already sent (privacy notice §9 and §11). Unticked is the default.
 */
export function ServiceStatistics() {
  const [objected, setObjected] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getAnalyticsObjection().then((v) => {
      if (v === null) setError("Couldn't load this setting. Reload the page to try again.");
      else setObjected(v);
    });
  }, []);

  const toggle = async (next: boolean) => {
    setError("");
    setSaving(true);
    const saved = await setAnalyticsObjection(next);
    setSaving(false);
    if (saved === null) setError("Couldn't save that. Please try again.");
    else setObjected(saved);
  };

  return (
    <>
      <h2>Service statistics</h2>
      <label className="optin" style={{ marginTop: 0 }}>
        <input
          type="checkbox"
          name="service-statistics"
          checked={objected ?? false}
          disabled={objected === null || saving}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span className="optin-t">
          Don't send service statistics about my account.
          <span className="optin-d">
            Our server stops telling PostHog the steps of your account, like a
            mail saved or Claude reading your folder, and asks it to delete
            what was already sent.{" "}
            <a href="/privacy#en-9">What these are (privacy notice §9)</a>
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
    </>
  );
}
