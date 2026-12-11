'use client';

import * as React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';
import { Toaster as Sonner } from 'sonner';

const Toaster = ({ ...props }) => {
  return (
    <Sonner
      theme="light"
      position="top-right"
      visibleToasts={1}
      expand={false}
      closeButton
      duration={3000}
      icons={{
        success: <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />,
        warning: <AlertTriangle className="size-4 shrink-0 text-amber-600" />,
        error: <XCircle className="size-4 shrink-0 text-red-600" />,
        info: <Info className="size-4 shrink-0 text-blue-600" />,
      }}
      className="group toaster"
      toastOptions={{
        classNames: {
          toast:
            'group toast w-[360px] max-w-[calc(100vw-2rem)] rounded-lg border px-4 py-3 shadow-md font-sans text-sm font-medium flex items-start gap-2.5 ' +
            'data-[type=success]:bg-emerald-50! data-[type=success]:border-emerald-300! data-[type=success]:text-emerald-900! ' +
            'data-[type=warning]:bg-amber-50! data-[type=warning]:border-amber-300! data-[type=warning]:text-amber-900! ' +
            'data-[type=error]:bg-red-50! data-[type=error]:border-red-300! data-[type=error]:text-red-900! ' +
            'data-[type=info]:bg-blue-50! data-[type=info]:border-blue-300! data-[type=info]:text-blue-900! ' +
            'data-[type=default]:bg-white! data-[type=default]:border-zinc-200! data-[type=default]:text-zinc-900!',
          title: 'text-sm font-medium leading-snug',
          description: 'text-xs opacity-90 leading-snug mt-0.5',
          closeButton:
            'bg-white! border-zinc-200! text-zinc-500! hover:bg-zinc-100! hover:text-zinc-800!',
          actionButton:
            'rounded-md! bg-primary! text-primary-foreground! text-xs! font-medium!',
          cancelButton:
            'rounded-md! bg-secondary! text-secondary-foreground! text-xs! font-medium!',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
