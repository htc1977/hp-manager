import type { ButtonHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';

const variants = {
  primary: 'bg-accent text-white enabled:hover:bg-accent/90',
  secondary:
    'border border-line bg-secondary text-on-secondary enabled:hover:bg-[color-mix(in_srgb,var(--color-on-secondary)_8%,var(--color-secondary))]',
  ghost: 'text-text hover:bg-paper',
} as const;

export function Button({
  className,
  variant = 'primary',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return (
    <button
      type={type}
      className={twMerge(
        'inline-flex min-h-(--control-height) items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-disabled disabled:text-on-disabled',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
