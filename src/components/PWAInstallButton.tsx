import { useEffect, useState } from "react";
import { Download, Share, X, Check } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  const isSafari = ua.includes("safari") && !ua.includes("crios") && !ua.includes("fxios");
  return isIos && isSafari;
}

export default function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (installed) {
    if (compact) return null;
    return (
      <div className="pwa-installed-chip" role="status">
        <Check size={14} /> Installed on this device
      </div>
    );
  }

  const ios = isIosSafari();
  if (!deferredPrompt && !ios && compact) return null;

  async function handleInstall() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (ios) {
      setShowIosGuide(true);
    }
  }

  return (
    <>
      <button
        type="button"
        className={compact ? "pwa-install-btn compact" : "yarn-button yarn-button-primary"}
        onClick={() => void handleInstall()}
        disabled={!deferredPrompt && !ios}
        title={
          deferredPrompt
            ? "Install Loopi Studio on your device"
            : ios
            ? "How to add Loopi Studio to your Home Screen"
            : "Open in Chrome/Edge on Android or desktop to install"
        }
      >
        {ios ? <Share size={15} /> : <Download size={15} />}
        <span>{compact ? "Install" : "Install Loopi Studio App"}</span>
      </button>

      {showIosGuide && (
        <div className="yarn-modal-backdrop" onMouseDown={() => setShowIosGuide(false)}>
          <div className="yarn-modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="yarn-modal-heading">
              <div>
                <span className="yarn-eyebrow">HOME SCREEN APP</span>
                <h2>Install on iPad / iPhone</h2>
              </div>
              <button type="button" onClick={() => setShowIosGuide(false)} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <p style={{ lineHeight: 1.7, fontSize: 14, color: "var(--muted)" }}>
              1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.<br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
              3. Tap <strong>Add</strong> to launch Loopi Studio full-screen!
            </p>
            <div className="yarn-modal-actions">
              <button type="button" className="yarn-button yarn-button-primary" onClick={() => setShowIosGuide(false)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
