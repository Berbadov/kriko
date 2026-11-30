import type { ReactNode } from 'react';

import { Icon, type IconName } from './Icon';

/**
 * A secondary action: the phone's icon, a tooltip on hover and focus, and an
 * accessible name in the interface language. The hit area never drops under
 * 32 px; `touch` lifts it to 44 px where a finger is likely.
 */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onClick?: () => void;
  pressed?: boolean;
  disabled?: boolean;
  touch?: boolean;
  size?: number;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`icon-button tip${props.touch ? ' touch' : ''}${props.className ? ` ${props.className}` : ''}`}
      data-tip={props.label}
      aria-label={props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={props.size ?? 18} />
      {props.children}
    </button>
  );
}
