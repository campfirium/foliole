import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as React from 'react';

import { appFloatingSurfaceClassName } from './FloatingSurface';
import { NativeEscapeLayer } from './NativeEscapeLayer';

import { cn } from '@/shared/lib/utils';

const AppDialog = DialogPrimitive.Root;
const AppDialogTrigger = DialogPrimitive.Trigger;
const AppDialogPortal = DialogPrimitive.Portal;
const AppDialogClose = DialogPrimitive.Close;

const AppDialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-modal-overlay bg-[rgb(var(--role-ink-rgb)/0.1)]', className)}
    {...props}
  />
));
AppDialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type AppDialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  layout?: 'bare' | 'task' | 'notice';
  placement?: 'center' | 'bottom' | 'fullscreen';
  /** Off only for a dialog that registers its own Escape layer. */
  escapeLayer?: boolean;
};

const AppDialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  AppDialogContentProps
>(({ children, className, escapeLayer = true, layout = 'bare', placement = 'center', onOpenAutoFocus, ...props }, ref) => {
  const contentRef = React.useRef<React.ElementRef<typeof DialogPrimitive.Content> | null>(null);
  const setContentRef = React.useCallback(
    (node: React.ElementRef<typeof DialogPrimitive.Content> | null) => {
      contentRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        (ref as React.MutableRefObject<React.ElementRef<typeof DialogPrimitive.Content> | null>).current = node;
      }
    },
    [ref]
  );

  function handleOpenAutoFocus(event: Event) {
    onOpenAutoFocus?.(event);
    if (event.defaultPrevented) {
      return;
    }
    event.preventDefault();
    contentRef.current?.focus({ preventScroll: true });
  }

  return (
    <DialogPrimitive.Content
      ref={setContentRef}
      className={cn(
        appFloatingSurfaceClassName('panel'),
        'fixed z-modal text-foreground outline-none',
        placement === 'center' && [
          'left-1/2 top-1/2',
          layout === 'notice' ? '[transform:translate(-50%,-50%)]' : '-translate-x-1/2 -translate-y-1/2'
        ],
        placement === 'bottom' && 'inset-x-0 bottom-0',
        placement === 'fullscreen' && 'inset-0',
        layout !== 'bare' && [
          'flex flex-col overflow-hidden !bg-canvas p-0',
          '[&>[data-app-dialog-title]]:m-0 [&>[data-app-dialog-title]]:flex [&>[data-app-dialog-title]]:min-h-14 [&>[data-app-dialog-title]]:shrink-0 [&>[data-app-dialog-title]]:items-center',
          '[&>[data-app-dialog-title]]:border-b [&>[data-app-dialog-title]]:border-[var(--app-floating-divider-color)] [&>[data-app-dialog-title]]:bg-[var(--app-floating-surface-bg)] [&>[data-app-dialog-title]]:px-6 [&>[data-app-dialog-title]]:py-3',
          '[&>[data-app-dialog-body]]:m-0 [&>[data-app-dialog-body]]:min-h-0 [&>[data-app-dialog-body]]:px-6 [&>[data-app-dialog-body]]:py-6',
          '[&>[data-app-dialog-actions]]:m-0 [&>[data-app-dialog-actions]]:flex [&>[data-app-dialog-actions]]:min-h-14 [&>[data-app-dialog-actions]]:shrink-0',
          '[&>[data-app-dialog-actions]]:items-center [&>[data-app-dialog-actions]]:justify-end [&>[data-app-dialog-actions]]:gap-2 [&>[data-app-dialog-actions]]:border-t',
          '[&>[data-app-dialog-actions]]:border-[var(--app-floating-divider-color)] [&>[data-app-dialog-actions]]:bg-canvas [&>[data-app-dialog-actions]]:px-6 [&>[data-app-dialog-actions]]:py-2'
        ],
        layout === 'notice' && [
          'w-dialog-notice max-h-[calc(100vh-2rem)] supports-[height:100dvh]:max-h-[calc(100dvh-2rem)]',
          '[&>[data-app-dialog-body]]:overflow-y-auto'
        ],
        className
      )}
      onOpenAutoFocus={handleOpenAutoFocus}
      tabIndex={-1}
      {...props}
    >
      {escapeLayer ? <NativeEscapeLayer surfaceRef={contentRef} /> : null}
      {children}
    </DialogPrimitive.Content>
  );
});
AppDialogContent.displayName = DialogPrimitive.Content.displayName;

const AppDialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    data-app-dialog-title="true"
    className={cn('text-ui-md font-normal text-foreground', className)}
    {...props}
  />
));
AppDialogTitle.displayName = DialogPrimitive.Title.displayName;

const AppDialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-ui-md leading-6 text-foreground/68', className)}
    {...props}
  />
));
AppDialogDescription.displayName = DialogPrimitive.Description.displayName;

const AppDialogBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('mt-dialog-section-gap min-h-0', className)} data-app-dialog-body="true" {...props} />
  )
);
AppDialogBody.displayName = 'AppDialogBody';

const AppDialogActions = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('mt-dialog-section-gap flex shrink-0 items-center justify-end gap-2', className)} data-app-dialog-actions="true" {...props} />
  )
);
AppDialogActions.displayName = 'AppDialogActions';

export {
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogClose,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  AppDialogTrigger
};
