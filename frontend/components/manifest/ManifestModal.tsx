"use client";

import { ContentManifest } from "@stellarveriphy/shared/types";
import { useEffect, useRef, useState } from "react";

import { jsonToXml } from "@/utils/manifestConverter";

import { FormatToggle } from "./FormatToggle";
import { ManifestPreview } from "./ManifestPreview";

interface ManifestModalProps {
  manifest: ContentManifest;
  isOpen: boolean;
  onClose: () => void;
}

export function ManifestModal({ manifest, isOpen, onClose }: ManifestModalProps) {
  const [format, setFormat] = useState<"json" | "xml">("json");
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    openerRef.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof opener.focus === "function") {
        opener.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const downloadManifest = () => {
    const content =
      format === "json"
        ? JSON.stringify(manifest, null, 2)
        : jsonToXml(manifest as unknown as Parameters<typeof jsonToXml>[0], "manifest");

    const filename = `manifest.${format}`;
    const blob = new Blob([content], {
      type: format === "json" ? "application/json" : "application/xml",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 motion-safe:animate-fade-in motion-reduce:animate-none">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manifest-modal-title"
        tabIndex={-1}
        className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-auto focus:outline-none motion-safe:animate-scale-in motion-reduce:animate-none"
      >
        <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex justify-between items-center">
          <h2 id="manifest-modal-title" className="text-2xl font-bold">
            Manifest
          </h2>
          <button
            onClick={onClose}
            aria-label="Close manifest dialog"
            className="text-gray-500 hover:text-gray-700 text-2xl"
          >
            ×
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex justify-between items-center">
            <FormatToggle format={format} onChange={setFormat} />
            <button
              onClick={downloadManifest}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors motion-reduce:transition-none font-medium"
            >
              Download
            </button>
          </div>

          <ManifestPreview
            content={
              format === "json"
                ? JSON.stringify(manifest, null, 2)
                : jsonToXml(manifest as unknown as Parameters<typeof jsonToXml>[0], "manifest")
            }
            format={format}
          />
        </div>
      </div>
    </div>
  );
}
