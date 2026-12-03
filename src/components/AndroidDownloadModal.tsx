import React, { useEffect, useState } from 'react';
import {
  Download,
  Smartphone,
  Share2,
  CheckCircle2,
  X,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  ANDROID_APK_URL,
  APP_VERSION_LABEL,
  HAS_EXTERNAL_APK_URL,
} from '../config/constants';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AndroidDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ApkAvailability = 'checking' | 'ready' | 'pwa-only';

export const AndroidDownloadModal: React.FC<AndroidDownloadModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [apkStatus, setApkStatus] = useState<ApkAvailability>(
    HAS_EXTERNAL_APK_URL ? 'ready' : 'checking',
  );
  const [showOwnerSetup, setShowOwnerSetup] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (HAS_EXTERNAL_APK_URL) {
      setApkStatus('ready');
      return;
    }

    let cancelled = false;
    setApkStatus('checking');

    fetch(ANDROID_APK_URL, { method: 'HEAD' })
      .then((res) => {
        if (cancelled) return;
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        // Vite/SPA servers return 200 text/html for missing paths — require non-HTML binary APK
        if (res.ok && !contentType.includes('text/html')) {
          setApkStatus('ready');
        } else {
          setApkStatus('pwa-only');
        }
      })
      .catch(() => {
        if (!cancelled) setApkStatus('pwa-only');
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePwaInstall = async () => {
    const accepted = await install();
    if (accepted) {
      setInstallFeedback('PitchRoll was added to your phone as a fullscreen app!');
    } else {
      setInstallFeedback(
        'Install prompt was dismissed — you can install anytime from your browser menu.',
      );
    }
  };

  return (
    <div
      data-testid="android-download-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="android-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4"
    >
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-[#1f1611] border border-[#d9a66b]/45 p-5 sm:p-6 text-[#fffbeb] shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close download modal"
          className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#2f221a] text-[#fde68a] hover:bg-[#3f2e23] transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f97316] text-[#1a110b] shadow-md">
            <Smartphone className="h-6 w-6" />
          </div>
          <div>
            <h2 id="android-modal-title" className="text-xl font-extrabold tracking-tight text-white">
              Get PitchRoll Free
            </h2>
            <p className="text-xs font-medium text-[#fdba74]">
              {APP_VERSION_LABEL} · 100% Free Download
            </p>
          </div>
        </div>

        <p className="mt-3.5 text-sm leading-relaxed text-[#f5e6d3]/90">
          Install PitchRoll on your Android phone for fullscreen AR play with zero browser bars,
          offline launch, and direct front-camera pitch tracking.
        </p>

        <div className="mt-4 flex flex-col gap-3">
          {/* Case 1: Real hosted APK file is live -> Direct Free APK Download button */}
          {apkStatus === 'ready' && (
            <>
              <a
                href={ANDROID_APK_URL}
                download="PitchRoll-Android.apk"
                target={HAS_EXTERNAL_APK_URL ? '_blank' : undefined}
                rel={HAS_EXTERNAL_APK_URL ? 'noopener noreferrer' : undefined}
                className="flex min-h-[50px] w-full items-center justify-between rounded-xl bg-[#22c55e] px-4 py-3 text-sm font-extrabold text-[#052e16] hover:bg-[#4ade80] active:scale-[0.99] transition-all shadow-lg"
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Download className="h-5 w-5 shrink-0" />
                  Download Android APK (Free)
                </span>
                <span className="rounded-md bg-[#052e16]/15 px-2 py-0.5 text-[11px] font-bold">
                  .APK
                </span>
              </a>

              <div className="rounded-xl bg-[#2a1f18] border border-[#d9a66b]/25 p-3.5 text-xs leading-relaxed text-[#f5e6d3]/90">
                <div className="flex items-center gap-1.5 font-bold text-[#fde68a]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#4ade80]" />
                  Quick Android APK Install Steps
                </div>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>Tap <strong>Download Android APK (Free)</strong> above.</li>
                  <li>Open the downloaded <strong>PitchRoll-Android.apk</strong> file.</li>
                  <li>If prompted, enable <strong>Allow from this source</strong> and tap <strong>Install</strong>.</li>
                </ol>
              </div>
            </>
          )}

          {/* Instant 1-Tap Android WebAPK / PWA Install (works right now for free on Android Chrome) */}
          {isInstalled ? (
            <div className="flex items-center gap-2 rounded-xl bg-[#163122] border border-[#22c55e]/40 px-4 py-3 text-sm font-semibold text-[#86efac]">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              PitchRoll is already installed on this device
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={handlePwaInstall}
              className={`flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-sm font-extrabold transition-all cursor-pointer shadow-lg active:scale-[0.99] ${
                apkStatus === 'ready'
                  ? 'bg-[#2f221a] border border-[#d9a66b]/45 text-[#fef3c7] hover:bg-[#3f2e23]'
                  : 'bg-[#f97316] text-[#1a110b] hover:bg-[#fb923c]'
              }`}
            >
              <Download className="h-5 w-5 shrink-0" />
              {apkStatus === 'ready'
                ? 'Or Install Instant Web App (1-Tap)'
                : 'Install Free Android App (1-Tap)'}
            </button>
          ) : isIOS ? (
            <div className="rounded-xl bg-[#2a1f18] border border-[#d9a66b]/30 p-4 text-xs leading-relaxed text-[#f5e6d3]/90">
              <div className="flex items-center gap-2 font-bold text-[#fde68a]">
                <Share2 className="h-4 w-4 shrink-0" />
                Install Free on iPhone / iPad
              </div>
              <ol className="mt-2 list-decimal space-y-1 pl-4">
                <li>Tap the <strong>Share</strong> button in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              </ol>
            </div>
          ) : (
            <div className="rounded-xl bg-[#2a1f18] border border-[#d9a66b]/30 p-4 text-xs leading-relaxed text-[#f5e6d3]/90">
              <div className="flex items-center gap-2 font-bold text-[#fde68a]">
                <Smartphone className="h-4 w-4 shrink-0 text-[#fb923c]" />
                Install Free on Android Chrome (No Store Needed)
              </div>
              <ol className="mt-2 list-decimal space-y-1 pl-4">
                <li>Open this page in <strong>Chrome</strong> on your Android phone.</li>
                <li>Tap the <strong>⋮ Menu</strong> button in the top-right corner.</li>
                <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) for a real fullscreen Android app icon.</li>
              </ol>
            </div>
          )}

          {installFeedback && (
            <p className="text-xs text-[#86efac] font-semibold">{installFeedback}</p>
          )}
        </div>

        {/* Subtle collapsible setup note when direct .apk file has not been attached yet */}
        {apkStatus !== 'ready' && (
          <div className="mt-4 border-t border-[#d9a66b]/20 pt-3">
            <button
              type="button"
              onClick={() => setShowOwnerSetup((prev) => !prev)}
              aria-expanded={showOwnerSetup}
              className="flex w-full items-center justify-between text-xs font-semibold text-[#d6bfa8]/80 hover:text-[#fef3c7] transition-colors cursor-pointer"
            >
              <span>Want a direct downloadable .APK file?</span>
              {showOwnerSetup ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showOwnerSetup && (
              <div className="mt-2.5 rounded-xl bg-[#140e0b] border border-[#d9a66b]/25 p-3 text-[11px] leading-relaxed text-[#e7d4bf]/85 space-y-1.5">
                <p>
                  Build a free native Android APK using <strong>PWABuilder.com</strong> (paste your
                  live URL) or the included <strong>GitHub Actions</strong> workflow.
                </p>
                <p>
                  Then drop the file at{' '}
                  <code className="text-[#fdba74]">public/downloads/pitchroll-android.apk</code> or
                  set <code className="text-[#fdba74]">VITE_ANDROID_APK_URL</code> (e.g. a free
                  GitHub Releases link) — the green direct APK download button activates
                  automatically.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
