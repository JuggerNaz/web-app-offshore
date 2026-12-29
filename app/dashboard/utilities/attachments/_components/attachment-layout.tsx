"use client";

import { AttachmentHub } from "./attachment-hub";
import { AttachmentSlideOver } from "./attachment-slide-over";
import { Toaster } from "@/components/ui/sonner";

export function AttachmentLayout() {
    return (
        <div className="flex flex-1 h-full min-h-0 w-full overflow-hidden bg-slate-50 dark:bg-slate-950">
            {/* Main Scrollable Content */}
            <div className="flex-1 h-full min-w-0 overflow-y-auto scroll-smooth">
                <AttachmentHub />
            </div>

            {/* Slide Over Panel for Add / Edit */}
            <AttachmentSlideOver />

            <Toaster />
        </div>
    );
}
