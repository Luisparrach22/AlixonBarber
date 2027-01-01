import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';

interface ButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'secondary';
  // Solo en el secundario: el principal lleva siempre la flecha
  icon?: IconName;
  // Con href es un enlace
  href?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
}

export function Button({
  children,
  variant = 'primary',
  icon,
  href,
  type = 'button',
  disabled = false,
  loading = false,
  onClick,
}: ButtonProps) {
  let style = 'h-12 justify-center gap-2.5 border-[1.5px] border-ink bg-surface text-button-m';
  if (variant === 'primary') {
    const color = disabled ? 'bg-accent-disabled text-on-dark' : 'bg-accent text-ink';
    style = `h-15 justify-between pr-4.5 pl-5.5 text-button-l italic ${color}`;
  }
  const className = `flex w-full shrink-0 items-center rounded-base ${style}`;

  const content = (
    <>
      {variant === 'secondary' && icon && <Icon name={icon} className="size-4.5" />}
      {children}
      {variant === 'primary' && <Icon name="arrow-right" className="size-7" />}
    </>
  );

  if (href) {
    return (
      <a href={href} className={className}>
        {content}
      </a>
    );
  }
  return (
    <button
      type={type}
      className={`${className} ${loading ? 'animate-pulse motion-reduce:animate-none' : ''}`}
      disabled={disabled || loading}
      aria-busy={loading}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
