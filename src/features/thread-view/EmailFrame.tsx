import { ImageOff } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import type { Theme } from "@/features/theme/useTheme";
import { LinkWarning } from "@/components/LinkWarning";
import {
  checkLink,
  emailDocument,
  hasOwnColors,
  hasRemoteContent,
  isExternalLink,
  type LinkCheck,
  type Look,
} from "@/lib/emailHtml";
import { composeMailto } from "@/lib/mailto";
import { openExternal } from "@/lib/openExternal";
import { loadsRemoteImages } from "./remoteImages";

const MIN_SCALE = 0.6;

export function EmailFrame({ html, theme }: { html: string; theme: Theme }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [allowRemote, setAllowRemote] = useState(loadsRemoteImages);
  const [height, setHeight] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  const [suspicious, setSuspicious] = useState<LinkCheck | null>(null);
  const blocked = !allowRemote && hasRemoteContent(html);
  const look: Look = theme === "light" ? "light" : hasOwnColors(html) ? "inverted" : "dark";

  const handleLoad = () => {
    const doc = frame.current!.contentDocument!;
    doc.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      const rect = frame.current!.getBoundingClientRect();
      frame.current!.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + event.clientX,
          clientY: rect.top + event.clientY,
        }),
      );
    });
    doc.addEventListener("keydown", (event) => {
      const forwarded = new KeyboardEvent("keydown", {
        key: event.key,
        code: event.code,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        bubbles: true,
        cancelable: true,
      });
      frame.current!.dispatchEvent(forwarded);
      if (forwarded.defaultPrevented) event.preventDefault();
    });
    const { body, documentElement } = doc;
    const fit = () => {
      const needed = documentElement.clientWidth / body.scrollWidth;
      const scale = needed >= MIN_SCALE ? Math.min(1, needed) : 1;
      body.style.transform = scale < 1 ? `scale(${scale})` : "";
      documentElement.style.overflowX = needed < MIN_SCALE ? "auto" : "";
      setHeight(Math.ceil(body.scrollHeight * scale));
    };
    fit();
    new ResizeObserver(fit).observe(body);
    const linkAt = (target: EventTarget | null) => {
      const link = (target as Element).closest<HTMLAnchorElement>("a[href]");
      return link && isExternalLink(link.href) ? link : null;
    };
    doc.addEventListener("mouseover", (event) => setHovered(linkAt(event.target)?.href ?? null));
    documentElement.addEventListener("mouseleave", () => setHovered(null));
    doc.addEventListener("click", (event) => {
      if (!(event.target as Element).closest("a[href]")) return;
      event.preventDefault();
      const link = linkAt(event.target);
      if (!link) return;
      if (link.protocol === "mailto:") return composeMailto(link.href);
      const suspicious = checkLink(link);
      if (suspicious) setSuspicious(suspicious);
      else openExternal(link.href);
    });
  };

  return (
    <div className="email-frame">
      {blocked && (
        <div className="email-frame__notice">
          <ImageOff size={14} />
          <span>Remote images are hidden to protect your privacy.</span>
          <Button onClick={() => setAllowRemote(true)}>Show images</Button>
        </div>
      )}
      <div
        className={
          look === "light" ? "email-frame__page" : "email-frame__page email-frame__page--dark"
        }
      >
        <iframe
          ref={frame}
          title="Email content"
          sandbox="allow-same-origin allow-scripts"
          srcDoc={emailDocument(html, allowRemote, look)}
          style={{ height }}
          onLoad={handleLoad}
        />
      </div>
      {hovered && <div className="email-frame__link">{hovered}</div>}
      {suspicious && (
        <LinkWarning
          shown={suspicious.shown}
          host={suspicious.host}
          onOpen={() => {
            openExternal(suspicious.href);
            setSuspicious(null);
          }}
          onClose={() => setSuspicious(null)}
        />
      )}
    </div>
  );
}
