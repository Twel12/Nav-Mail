import { useState } from "react";
import { loadsRemoteImages, setLoadsRemoteImages } from "@/features/thread-view/remoteImages";
import { BlockedSenders } from "./BlockedSenders";
import { Choice, Row } from "./controls";

export function PrivacySection() {
  const [always, setAlways] = useState(loadsRemoteImages);

  const change = (value: "ask" | "always") => {
    setLoadsRemoteImages(value === "always");
    setAlways(value === "always");
  };

  return (
    <>
      <section>
        <h2 className="settings__section">Images</h2>
        <Row
          title="Remote images"
          detail="Images hosted elsewhere can tell senders when and where you opened their email."
        >
          <Choice
            label="Remote images"
            value={always ? "always" : "ask"}
            options={[
              ["ask", "Ask first"],
              ["always", "Always load"],
            ]}
            onChange={change}
          />
        </Row>
      </section>
      <BlockedSenders />
    </>
  );
}
