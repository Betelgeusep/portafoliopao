import { useState, useEffect, useRef, useCallback } from "react";

interface Props {
  src: string;
  title: string;
}

type PDFLib = typeof import("pdfjs-dist");
type PDFDoc = Awaited<ReturnType<PDFLib["getDocument"]>["promise"]>;

export default function PDFSlideViewer({ src, title }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [pdf, setPdf] = useState<PDFDoc | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"loading" | "rendering" | "ready" | "error">("loading");

  // Lazy-load pdfjs only in the browser
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        // Worker served from public/ — no bundler resolution needed
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const doc = await (pdfjsLib.getDocument as any)(src).promise;
        if (cancelled) return;
        setPdf(doc);
        setTotal(doc.numPages);
      } catch (e) {
        console.error("[PDFSlideViewer] load error", e);
        if (!cancelled) setStatus("error");
      }
    })();
    return () => { cancelled = true; };
  }, [src]);

  const renderPage = useCallback(
    async (pageNum: number, doc: PDFDoc) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      setStatus("rendering");
      try {
        const pdfPage = await doc.getPage(pageNum);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const containerW = canvas.parentElement?.clientWidth ?? 480;
        const baseVp = pdfPage.getViewport({ scale: 1 });
        const scale = containerW / baseVp.width;
        const vp = pdfPage.getViewport({ scale });

        canvas.width = vp.width;
        canvas.height = vp.height;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const task = (pdfPage.render as any)({ canvasContext: ctx, viewport: vp });
        renderTaskRef.current = task;
        await task.promise;
        setStatus("ready");
      } catch (err: unknown) {
        // RenderingCancelledException is expected when navigating fast
        if (err instanceof Error && err.name !== "RenderingCancelledException") {
          console.error("[PDFSlideViewer] render error", err);
          setStatus("error");
        }
      }
    },
    []
  );

  useEffect(() => {
    if (pdf) renderPage(page, pdf);
  }, [pdf, page, renderPage]);

  const prev = () => setPage((p) => Math.max(1, p - 1));
  const next = () => setPage((p) => Math.min(total, p + 1));
  const pct = total > 1 ? ((page - 1) / (total - 1)) * 100 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Canvas area */}
      <div
        style={{
          flex: 1,
          minHeight: 220,
          background: "#070f14",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {(status === "loading" || status === "rendering") && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: "#070f14",
              zIndex: 10,
            }}
          >
            <div
              style={{
                width: 24,
                height: 24,
                border: "2px solid #38bdf8",
                borderTopColor: "transparent",
                borderRadius: "50%",
                animation: "spin 0.7s linear infinite",
              }}
            />
            <p style={{ color: "#f3f3f398", fontSize: 11 }}>
              {status === "loading" ? "Loading…" : `Page ${page}…`}
            </p>
          </div>
        )}

        {status === "error" && (
          <div style={{ textAlign: "center", padding: 16 }}>
            <p style={{ color: "#ef4444", fontSize: 13, marginBottom: 8 }}>
              Could not load PDF
            </p>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#38bdf8", fontSize: 12, textDecoration: "underline" }}
            >
              Open directly ↗
            </a>
          </div>
        )}

        <canvas
          ref={canvasRef}
          style={{
            display: status === "error" ? "none" : "block",
            width: "100%",
            height: "auto",
          }}
          aria-label={`${title} — page ${page} of ${total}`}
        />
      </div>

      {/* Nav bar */}
      {status !== "error" && total > 0 && (
        <div
          style={{
            background: "#0b0b0b",
            borderTop: "1px solid rgba(255,255,255,0.06)",
            padding: "10px 16px",
          }}
        >
          {/* Progress */}
          <div
            style={{
              height: 2,
              background: "rgba(255,255,255,0.06)",
              borderRadius: 2,
              marginBottom: 10,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${pct}%`,
                background: "#38bdf8",
                borderRadius: 2,
                transition: "width 0.2s ease",
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <button
              onClick={prev}
              disabled={page === 1}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 12,
                padding: "5px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.1)",
                background: "none",
                color: page === 1 ? "rgba(255,255,255,0.2)" : "#f3f3f3",
                cursor: page === 1 ? "default" : "pointer",
              }}
            >
              ← Prev
            </button>

            <span style={{ color: "#f3f3f398", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
              {page} / {total}
            </span>

            <button
              onClick={next}
              disabled={page === total}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 12,
                padding: "5px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.1)",
                background: "none",
                color: page === total ? "rgba(255,255,255,0.2)" : "#f3f3f3",
                cursor: page === total ? "default" : "pointer",
              }}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
