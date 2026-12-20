"use client";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertCircle, ShieldAlert, Trash2 } from "lucide-react";

interface DeleteConfirmDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
    title?: string;
    description?: string;
    loading?: boolean;
    error?: string | null;
    errorDetail?: string | null;
}

export function DeleteConfirmDialog({
    open,
    onOpenChange,
    onConfirm,
    title = "Confirm Deletion",
    description = "Are you sure you want to permanently delete this item? This action cannot be undone.",
    loading = false,
    error = null,
    errorDetail = null,
}: DeleteConfirmDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[400px] rounded-[2rem] p-0 overflow-hidden border-none shadow-2xl">
                <DialogHeader className="p-8 bg-rose-50/50 dark:bg-rose-950/20 border-b relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                        <Trash2 className="h-24 w-24 -rotate-12" />
                    </div>
                    <div className="flex items-center gap-3 mb-2">
                        <div className="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-lg shadow-rose-500/20">
                            <AlertCircle className="h-5 w-5" />
                        </div>
                        <div>
                            <DialogTitle className="text-xl font-black uppercase tracking-tight text-rose-600">
                                {title}
                            </DialogTitle>
                            <DialogDescription className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                Permanent Action
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="p-8 space-y-4">
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-400 leading-relaxed">
                        {description}
                    </p>
                    {error && (
                        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 flex items-start gap-3 animate-in fade-in duration-200">
                            <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="space-y-1.5 text-xs leading-relaxed min-w-0 flex-1">
                                <p className="font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                    Unable to Delete
                                </p>
                                <p>{error}</p>
                                {errorDetail && (
                                    <details className="pt-1">
                                        <summary className="cursor-pointer text-[11px] font-semibold text-amber-700/80 dark:text-amber-300/80 hover:underline select-none">
                                            Technical Details (for Developer)
                                        </summary>
                                        <pre className="mt-1.5 p-2 rounded-lg bg-black/5 dark:bg-black/30 text-[10px] font-mono whitespace-pre-wrap break-all">
                                            {errorDetail}
                                        </pre>
                                    </details>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="p-6 bg-slate-50/50 dark:bg-slate-900/50 border-t flex sm:justify-end gap-3">
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => onOpenChange(false)}
                        className="rounded-xl font-bold px-6"
                        disabled={loading}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            onConfirm();
                        }}
                        disabled={loading}
                        className="rounded-xl font-bold px-8 bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-500/20 gap-2"
                    >
                        {loading ? (
                            <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <Trash2 className="h-4 w-4" />
                        )}
                        Delete
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
