'use client';

import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';

import styles from './Tooltip.module.css';

import type { ReactNode } from 'react';


/** Put once near the root: tooltips opened in a row share one delay. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <BaseTooltip.Provider delay={500} closeDelay={0}>
      {children}
    </BaseTooltip.Provider>
  );
}

/**
 * Short hint on hover or keyboard focus. Use it for icon buttons. It is a visual
 * hint only: the button still needs its own `aria-label`.
 *
 * The trigger is a wrapper span, so the hint also shows on disabled buttons
 * (a disabled button gets no pointer events).
 */
export function Tooltip({
  content,
  side = 'bottom',
  children,
}: {
  content: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={<span className={styles.anchor} />}>{children}</BaseTooltip.Trigger>
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner className={styles.positioner} side={side} sideOffset={6}>
          <BaseTooltip.Popup className={styles.popup}>{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
